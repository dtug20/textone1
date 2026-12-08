"""The local installer must verify downloads and reuse its model cache."""

import hashlib
import http.server
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from types import SimpleNamespace

import numpy as np
import soundfile as sf

from scripts import voice_packs


class Handler(http.server.BaseHTTPRequestHandler):
    manifest = {}
    audio = b""
    audio_reads = 0

    def do_GET(self):
        if self.path == "/manifest":
            body = json.dumps(self.manifest).encode()
            content_type = "application/json"
        elif self.path == "/reference":
            type(self).audio_reads += 1
            body = self.audio
            content_type = "audio/wav"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_args):
        pass


class VoicePackInstallerTest(unittest.TestCase):
    def test_downloadable_installer_matches_source(self):
        repo = Path(__file__).resolve().parents[2]
        self.assertEqual(
            (repo / "public/voice_packs.py").read_bytes(),
            (repo / "scripts/voice_packs.py").read_bytes(),
        )

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        Handler.audio = b"RIFF" + b"\x00" * 4 + b"WAVE" + b"\x00" * 40
        Handler.audio_reads = 0
        Handler.manifest = {
            "schemaVersion": 1,
            "kind": "textone.voice-pack",
            "id": "sample-pack",
            "engine": voice_packs.ENGINE,
            "reference": {
                "path": "reference.wav",
                "url": "/reference",
                "sha256": hashlib.sha256(Handler.audio).hexdigest(),
                "sizeBytes": len(Handler.audio),
            },
        }
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f"http://127.0.0.1:{self.server.server_port}/manifest"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.temporary.cleanup()

    def test_second_install_reuses_voice_and_model(self):
        with patch.object(voice_packs, "install_model", return_value={}) as model_install:
            voice_packs.install_pack(self.url, self.root)
            voice_packs.install_pack(self.url, self.root)
        self.assertEqual(Handler.audio_reads, 1)
        self.assertEqual(model_install.call_count, 2)  # called, but its own registry skips network work
        self.assertEqual((self.root / "voices/sample-pack/reference.wav").read_bytes(), Handler.audio)

    def test_model_registry_reuses_local_code_and_checkpoint(self):
        destination = voice_packs.model_dir(self.root)
        code = destination / "code"
        checkpoint = destination / "checkpoint"
        code.mkdir(parents=True)
        checkpoint.mkdir()
        expected = {"engine": voice_packs.ENGINE, "codeDir": str(code), "checkpointDir": str(checkpoint)}
        (destination / "installation.json").write_text(json.dumps(expected), encoding="utf-8")
        self.assertEqual(voice_packs.install_model(self.root), expected)

    def test_checksum_mismatch_never_installs_voice(self):
        Handler.manifest["reference"]["sha256"] = "0" * 64
        with patch.object(voice_packs, "install_model", return_value={}):
            with self.assertRaisesRegex(ValueError, "checksum"):
                voice_packs.install_pack(self.url, self.root)
        self.assertFalse((self.root / "voices/sample-pack/reference.wav").exists())
        self.assertFalse((self.root / "voices/sample-pack/manifest.json").exists())

    def test_local_import_stays_private_and_is_reused(self):
        source = self.root / "my-recording.wav"
        samples = 0.1 * np.sin(2 * np.pi * 220 * np.arange(44100 * 4) / 44100)
        sf.write(source, samples, 44100, subtype="PCM_16")
        with patch.object(voice_packs, "install_model", return_value={}):
            first = voice_packs.import_local(source, self.root)
            second = voice_packs.import_local(source, self.root)
        self.assertEqual(first, second)
        self.assertTrue(first.startswith("local-"))
        destination = self.root / "voices" / first
        audio = sf.info(destination / "reference.wav")
        self.assertEqual((audio.samplerate, audio.channels), (24000, 1))
        manifest = json.loads((destination / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["license"], "private-local")
        self.assertNotIn("url", manifest["reference"])
        self.assertEqual(manifest["sourceSha256"], hashlib.sha256(source.read_bytes()).hexdigest())

    def test_auto_device_avoids_crowded_gpu(self):
        cuda = SimpleNamespace(is_available=lambda: True, mem_get_info=lambda: (2 * 1024**3, 6 * 1024**3))
        with patch.dict(sys.modules, {"torch": SimpleNamespace(cuda=cuda)}):
            self.assertEqual(voice_packs.choose_device("auto"), "cpu")
            self.assertEqual(voice_packs.choose_device("cuda"), "cuda")
        cuda.mem_get_info = lambda: (6 * 1024**3, 10 * 1024**3)
        with patch.dict(sys.modules, {"torch": SimpleNamespace(cuda=cuda)}):
            self.assertEqual(voice_packs.choose_device("auto"), "cuda")


class VoicePackSpeechRateTest(unittest.TestCase):
    def test_speech_rate_range(self):
        for value in ("0.8", "0.92", "1.0"):
            self.assertEqual(voice_packs.speech_rate_value(value), float(value))
        for value in ("0.79", "1.01", "nan", "inf"):
            with self.subTest(value=value), self.assertRaises(ValueError):
                voice_packs.speech_rate_value(value)

    def test_slow_rate_requires_ffmpeg_before_loading_the_model(self):
        with patch.object(voice_packs.shutil, "which", return_value=None):
            with self.assertRaisesRegex(ValueError, "FFmpeg on PATH"):
                voice_packs.synthesize("sample", "Xin chào", Path("test.wav"), "cpu", Path(), speech_rate=0.92)

    def test_filter_runs_before_the_pause_is_inserted(self):
        tts = SimpleNamespace(
            normalize_text=Mock(return_value="Xin chào. Bạn khỏe không?"),
            _split_text_to_sentences=Mock(return_value=["Xin chào.", "Bạn khỏe không?"]),
            vad_trim=lambda audio, *_args, **_kwargs: audio,
            apply_fade_in=lambda audio, *_args, **_kwargs: audio,
            apply_fade_out=lambda audio, *_args, **_kwargs: audio,
        )
        model = SimpleNamespace(
            sr=24000,
            prepare_conditionals=Mock(),
            _generate_single=Mock(side_effect=[np.ones(100), np.ones(200)]),
        )
        with patch.dict(sys.modules, {"viterbox": SimpleNamespace(tts=tts)}):
            with patch.object(voice_packs, "change_tempo", side_effect=[np.ones(110), np.ones(220)]) as tempo:
                audio = voice_packs.synthesize_with_tempo(model, "input", Path("voice.wav"), 650, 0.92, "ffmpeg")
        model.prepare_conditionals.assert_called_once_with("voice.wav", exaggeration=0.5)
        tts.normalize_text.assert_called_once_with("input", "vi")
        self.assertEqual([call.kwargs["text"] for call in model._generate_single.call_args_list],
                         ["Xin chào.", "Bạn khỏe không?"])
        self.assertEqual([call.args[1:] for call in tempo.call_args_list], [(24000, 0.92, "ffmpeg")] * 2)
        np.testing.assert_array_equal(audio, np.r_[np.ones(110), np.zeros(15600), np.ones(220)])


if __name__ == "__main__":
    unittest.main()
