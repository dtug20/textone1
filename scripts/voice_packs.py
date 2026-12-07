"""Install TexTone voice packs and synthesize locally with a shared Viterbox model.

Set TEXTONE_HOME to choose the cache location; the default is ~/.textone.
Install Python dependencies from the pinned Viterbox checkout before synthesis.
"""

from __future__ import annotations

import argparse
import contextlib
import hashlib
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import urlopen


ENGINE = {
    "id": "viterbox",
    "codeRepository": "https://github.com/iamdinhthuan/viterbox-tts.git",
    "codeRevision": "ab17113687cb4fe327c2e1a870c09f570230ef35",
    "checkpointRepository": "dolly-vn/viterbox",
    "checkpointRevision": "6ddcc1430e2c1c67c5cf8e5c30b2c6952e6191db",
}


def cache_root() -> Path:
    return Path(os.environ.get("TEXTONE_HOME", str(Path.home() / ".textone"))).expanduser().resolve()


def read_json(url: str) -> dict:
    parsed = urlparse(url)
    if parsed.scheme != "https" and not (parsed.scheme == "http" and parsed.hostname in {"localhost", "127.0.0.1"}):
        raise ValueError("Manifest URL must use HTTPS (or local HTTP)")
    with urlopen(url, timeout=30) as response:
        return json.load(response)


def validate_manifest(manifest: dict) -> None:
    if manifest.get("schemaVersion") != 1 or manifest.get("kind") != "textone.voice-pack":
        raise ValueError("Unsupported voice pack manifest")
    if manifest.get("engine") != ENGINE:
        raise ValueError("This pack needs an unsupported model revision")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", manifest.get("id", "")):
        raise ValueError("Invalid voice pack ID")
    reference = manifest.get("reference")
    if not isinstance(reference, dict) or reference.get("path") != "reference.wav":
        raise ValueError("Invalid voice reference")
    if not re.fullmatch(r"[a-f0-9]{64}", reference.get("sha256", "")):
        raise ValueError("Missing SHA-256 checksum")
    if not isinstance(reference.get("sizeBytes"), int) or not 44 <= reference["sizeBytes"] <= 20 * 1024 * 1024:
        raise ValueError("Invalid voice file size")


def model_dir(root: Path) -> Path:
    return root / "models" / f"viterbox-{ENGINE['checkpointRevision'][:12]}"


def install_model(root: Path) -> dict:
    destination = model_dir(root)
    registry = destination / "installation.json"
    if registry.exists():
        installed = json.loads(registry.read_text(encoding="utf-8"))
        if Path(installed["codeDir"]).is_dir() and Path(installed["checkpointDir"]).is_dir():
            print("Model already installed; using cached copy.")
            return installed

    try:
        from huggingface_hub import snapshot_download
    except ImportError as exc:
        raise RuntimeError("Install huggingface_hub first: python -m pip install huggingface_hub") from exc

    destination.mkdir(parents=True, exist_ok=True)
    code = destination / "code"
    if not (code / ".git").exists():
        subprocess.run(["git", "clone", ENGINE["codeRepository"], str(code)], check=True)
    subprocess.run(["git", "-C", str(code), "checkout", "--detach", ENGINE["codeRevision"]], check=True)
    checkpoint = snapshot_download(
        repo_id=ENGINE["checkpointRepository"],
        revision=ENGINE["checkpointRevision"],
    )
    installed = {"engine": ENGINE, "codeDir": str(code), "checkpointDir": str(Path(checkpoint).resolve())}
    registry.write_text(json.dumps(installed, indent=2), encoding="utf-8")
    print(f"Model ready at {destination}")
    print(f'Before synthesis, run: python -m pip install -r "{code / "requirements.txt"}"')
    print(f'Then run: python -m pip install -e "{code}"')
    return installed


def install_pack(manifest_url: str, root: Path) -> None:
    manifest = read_json(manifest_url)
    validate_manifest(manifest)
    install_model(root)

    destination = root / "voices" / manifest["id"]
    destination.mkdir(parents=True, exist_ok=True)
    reference_path = destination / "reference.wav"
    expected = manifest["reference"]["sha256"]
    if reference_path.exists() and hashlib.sha256(reference_path.read_bytes()).hexdigest() == expected:
        print("Voice already installed; using cached copy.")
    else:
        reference_url = urljoin(manifest_url, manifest["reference"]["url"])
        if urlparse(reference_url).netloc != urlparse(manifest_url).netloc:
            raise ValueError("Voice file must be hosted by the manifest origin")
        with tempfile.NamedTemporaryFile(dir=destination, delete=False) as temporary:
            temporary_path = Path(temporary.name)
        digest = hashlib.sha256()
        size = 0
        try:
            with temporary_path.open("wb") as temporary:
                with urlopen(reference_url, timeout=120) as response:
                    while chunk := response.read(1024 * 1024):
                        size += len(chunk)
                        if size > manifest["reference"]["sizeBytes"]:
                            raise ValueError("Voice file is larger than its manifest")
                        digest.update(chunk)
                        temporary.write(chunk)
                if size != manifest["reference"]["sizeBytes"] or digest.hexdigest() != expected:
                    raise ValueError("Voice file checksum or size mismatch")
            os.replace(temporary_path, reference_path)
        finally:
            temporary_path.unlink(missing_ok=True)

    (destination / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Voice ready at {destination}")


def import_local(source: Path, root: Path, name: str | None = None) -> str:
    """Keep a private WAV in the local cache without uploading it anywhere."""
    try:
        import numpy as np
        import soundfile as sf
        from scipy.signal import resample_poly
    except ImportError as exc:
        raise RuntimeError("Install Viterbox dependencies before importing a WAV") from exc

    source = source.expanduser().resolve(strict=True)
    if source.stat().st_size > 20 * 1024 * 1024:
        raise ValueError("WAV must be 20 MB or smaller")
    info = sf.info(source)
    if info.format != "WAV" or not 3 <= info.duration <= 30 or info.channels not in (1, 2):
        raise ValueError("Use a 3–30 second mono or stereo WAV recording")
    if not 8000 <= info.samplerate <= 96000:
        raise ValueError("WAV sample rate must be between 8 and 96 kHz")

    original_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    pack_id = f"local-{original_hash[:16]}"
    destination = root / "voices" / pack_id
    reference = destination / "reference.wav"
    manifest_path = destination / "manifest.json"
    if manifest_path.exists() and reference.exists():
        existing = json.loads(manifest_path.read_text(encoding="utf-8"))
        if existing.get("sourceSha256") == original_hash and hashlib.sha256(reference.read_bytes()).hexdigest() == existing["reference"]["sha256"]:
            install_model(root)
            print(f"Voice already imported: {pack_id}")
            return pack_id

    audio, sample_rate = sf.read(source, dtype="float32", always_2d=True)
    mono = audio.mean(axis=1)
    peak = float(np.max(np.abs(mono)))
    if peak < 0.001:
        raise ValueError("WAV is silent or too quiet")
    divisor = math.gcd(sample_rate, 24000)
    prepared = resample_poly(mono, 24000 // divisor, sample_rate // divisor)
    prepared = prepared * (0.8 / float(np.max(np.abs(prepared))))

    install_model(root)
    destination.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=destination, suffix=".wav", delete=False) as temporary:
        temporary_path = Path(temporary.name)
    try:
        sf.write(temporary_path, prepared, 24000, subtype="PCM_16")
        reference_hash = hashlib.sha256(temporary_path.read_bytes()).hexdigest()
        manifest = {
            "schemaVersion": 1,
            "kind": "textone.voice-pack",
            "id": pack_id,
            "name": name or source.stem,
            "language": "vi-VN",
            "license": "private-local",
            "engine": ENGINE,
            "sourceSha256": original_hash,
            "reference": {
                "path": "reference.wav",
                "sha256": reference_hash,
                "sizeBytes": temporary_path.stat().st_size,
                "mediaType": "audio/wav",
            },
        }
        validate_manifest(manifest)
        os.replace(temporary_path, reference)
        manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    finally:
        temporary_path.unlink(missing_ok=True)
    print(f"Private voice imported: {pack_id}")
    print(f"Voice files: {destination}")
    return pack_id


def choose_device(requested: str) -> str:
    if requested != "auto":
        return requested
    import torch
    if torch.cuda.is_available():
        free_bytes, total_bytes = torch.cuda.mem_get_info()
        if total_bytes >= 8 * 1024**3 and free_bytes >= 5 * 1024**3:
            print("Using CUDA; enough GPU memory is available.")
            return "cuda"
        print("GPU has less than 8 GiB total or 5 GiB free; using CPU to avoid stalling.")
    else:
        print("CUDA is unavailable; using CPU.")
    return "cpu"


def speech_rate_value(value: str) -> float:
    rate = float(value)
    if not 0.8 <= rate <= 1.0:
        raise ValueError("Speech rate must be between 0.8 and 1.0")
    return rate


def change_tempo(audio, sample_rate: int, rate: float, ffmpeg: str):
    import numpy as np

    # atempo changes tempo without resampling the speaker's pitch.
    result = subprocess.run(
        [ffmpeg, "-hide_banner", "-loglevel", "error", "-f", "f32le", "-ar", str(sample_rate),
         "-ac", "1", "-i", "pipe:0", "-af", f"atempo={rate}", "-f", "f32le", "pipe:1"],
        input=audio.astype("<f4", copy=False).tobytes(),
        capture_output=True, check=True, timeout=60,
    )
    samples = np.frombuffer(result.stdout, dtype="<f4")
    if not samples.size:
        raise ValueError("FFmpeg returned no audio when adjusting the speech rate")
    # Match the original signal level without clipping.
    original_rms = np.linalg.norm(audio) / math.sqrt(audio.size)
    adjusted_rms = np.linalg.norm(samples) / math.sqrt(samples.size)
    if adjusted_rms > 0:
        samples = samples * min(original_rms / adjusted_rms, 0.98 / np.max(np.abs(samples)))
    return samples


def synthesize_with_tempo(model, text: str, reference: Path, pause_ms: int, rate: float, ffmpeg: str):
    import numpy as np
    from viterbox import tts

    # Use the pinned engine's segmentation and endpoint trimming. Its public
    # generate() only returns merged audio, so render each sentence here to
    # apply tempo before adding the requested gap.
    normalized = tts.normalize_text(text, "vi")
    sentences = tts._split_text_to_sentences(normalized) or [normalized]
    model.prepare_conditionals(str(reference), exaggeration=0.5)
    segments = []
    for sentence in sentences:
        audio = model._generate_single(
            text=sentence, language="vi", cfg_weight=0.5,
            temperature=0.8, top_p=0.95, repetition_penalty=1.2,
        )
        audio = tts.vad_trim(audio, model.sr, margin_s=0.05)
        if audio.size:
            slowed = change_tempo(audio, model.sr, rate, ffmpeg)
            faded = tts.apply_fade_out(slowed, model.sr, fade_duration=0.01)
            segments.append(tts.apply_fade_in(faded, model.sr, fade_duration=0.005))
    if not segments:
        return np.zeros(model.sr, dtype=np.float32)

    gap = np.zeros(model.sr * pause_ms // 1000, dtype=np.float32)
    joined = [segments[0]]
    for segment in segments[1:]:
        joined.extend((gap, segment))
    return tts.apply_fade_out(np.concatenate(joined), model.sr, fade_duration=0.015)


def synthesize(
    pack_id: str, text: str, output: Path, device: str, root: Path, pause_ms: int = 650,
    speech_rate: float = 1.0,
) -> None:
    speech_rate_value(str(speech_rate))
    ffmpeg = None
    if speech_rate != 1.0:
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            raise ValueError("--speech-rate needs FFmpeg on PATH. Use 1.0 to synthesize without FFmpeg.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", pack_id):
        raise ValueError("Invalid voice pack ID")
    voice_dir = root / "voices" / pack_id
    manifest = json.loads((voice_dir / "manifest.json").read_text(encoding="utf-8"))
    validate_manifest(manifest)
    reference = voice_dir / "reference.wav"
    if hashlib.sha256(reference.read_bytes()).hexdigest() != manifest["reference"]["sha256"]:
        raise ValueError("Voice file checksum mismatch")
    installed = json.loads((model_dir(root) / "installation.json").read_text(encoding="utf-8"))
    if installed["engine"] != ENGINE:
        raise ValueError("Installed model revision does not match this voice")
    os.environ["HF_HUB_OFFLINE"] = "1"
    sys.path.insert(0, installed["codeDir"])
    import soundfile as sf
    from viterbox import Viterbox

    selected_device = choose_device(device)
    model = Viterbox.from_local(installed["checkpointDir"], selected_device)
    print("Generating audio...")
    # Upstream prints Vietnamese sentences. Redirect these progress lines so a
    # legacy Windows console encoding cannot abort an otherwise valid run.
    with contextlib.redirect_stdout(io.StringIO()):
        if ffmpeg:
            audio = synthesize_with_tempo(model, text, reference, pause_ms, speech_rate, ffmpeg)
        else:
            generated = model.generate(
                text=text, language="vi", audio_prompt=str(reference),
                exaggeration=0.5, cfg_weight=0.5, temperature=0.8,
                top_p=0.95, repetition_penalty=1.2, split_sentences=True,
                sentence_pause_ms=pause_ms,
            )
            audio = generated.squeeze().detach().cpu().numpy()
    output.parent.mkdir(parents=True, exist_ok=True)
    sf.write(output, audio, model.sr)
    print(f"Audio saved to {output}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    install = commands.add_parser("install", help="Install a voice and its model if needed")
    install.add_argument("manifest_url")
    local = commands.add_parser("import-local", help="Import a private WAV from this computer")
    local.add_argument("wav", type=Path)
    local.add_argument("--name", help="Display name for this local voice")
    synth = commands.add_parser("synth", help="Synthesize offline with an installed voice")
    synth.add_argument("pack_id")
    synth.add_argument("--text", required=True)
    synth.add_argument("--output", type=Path, required=True)
    synth.add_argument("--device", choices=("auto", "cuda", "cpu"), default="auto")
    synth.add_argument("--pause-ms", type=int, choices=range(0, 2001), metavar="0-2000", default=650,
                       help="Pause between sentences in milliseconds (default: 650)")
    synth.add_argument("--speech-rate", type=speech_rate_value, default=1.0, metavar="0.8-1.0",
                       help="Slow the spoken audio without shifting pitch (default: 1.0; requires FFmpeg below 1.0)")
    args = parser.parse_args()
    if args.command == "install":
        install_pack(args.manifest_url, cache_root())
    elif args.command == "import-local":
        import_local(args.wav, cache_root(), args.name)
    else:
        try:
            synthesize(args.pack_id, args.text, args.output, args.device, cache_root(), args.pause_ms, args.speech_rate)
        except ValueError as exc:
            synth.error(str(exc))


if __name__ == "__main__":
    main()
