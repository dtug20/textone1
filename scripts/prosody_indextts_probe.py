"""Download a bounded IndexTTS2 Vietnamese probe and synthesize comparison WAVs.

Run from the repository root. Model files and generated audio stay under tmp/.
The reference WAV must be a public or otherwise authorized voice sample.
"""

from __future__ import annotations

import argparse
import gc
import json
import os
import random
import subprocess
import sys
import time
from types import MethodType
from pathlib import Path


MODEL_REPO = "dinhthuan/index-tts-2-vietnamese"
MODEL_REVISION = "4bbf2dea317dc2b6f1abfb526da373efc980745b"
MODEL_FILES = [
    "config.yaml", "gpt.pth", "s2mel.pth", "bpe.model", "vi_bpe.vocab",
    "pinyin.vocab", "feat1.pt", "feat2.pt", "wav2vec2bert_stats.pt",
]
AUX_FILES = {
    "facebook/w2v-bert-2.0": ["config.json", "preprocessor_config.json", "model.safetensors"],
    "amphion/MaskGCT": ["semantic_codec/model.safetensors"],
    "funasr/campplus": ["campplus_cn_common.bin"],
    "nvidia/bigvgan_v2_22khz_80band_256x": ["config.json", "bigvgan_generator.pt"],
}


def download(root: Path, source: Path) -> None:
    from huggingface_hub import HfApi, snapshot_download

    checkpoints = source / "checkpoints_vi"
    aux = source / "aux"
    root.mkdir(parents=True, exist_ok=True)
    snapshot_download(
        repo_id=MODEL_REPO,
        revision=MODEL_REVISION,
        local_dir=checkpoints,
        allow_patterns=MODEL_FILES,
        max_workers=2,
    )
    manifest = {"model": {"repo": MODEL_REPO, "revision": MODEL_REVISION}, "aux": {}}
    api = HfApi()
    for repo, files in AUX_FILES.items():
        revision = api.model_info(repo).sha
        local_dir = aux / repo.replace("/", "--")
        snapshot_download(
            repo_id=repo,
            revision=revision,
            local_dir=local_dir,
            allow_patterns=files,
            max_workers=2,
        )
        manifest["aux"][repo] = {"revision": revision, "files": files}
    (root / "model_manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(manifest, ensure_ascii=True), flush=True)


def synthesize(root: Path, source: Path, reference: Path, *, followup: bool = False,
               validation: bool = False) -> None:
    import numpy as np
    import soundfile as sf
    import torch

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA unavailable; this probe requires the local NVIDIA GPU")
    reference = reference.resolve(strict=True)
    reference_info = sf.info(reference)
    if reference_info.duration > 15 or reference_info.duration < 2:
        raise ValueError("Reference must be between 2 and 15 seconds")
    checkpoints = source / "checkpoints_vi"
    aux = source / "aux"
    aux_paths = {
        "w2v_bert": str(aux / "facebook--w2v-bert-2.0"),
        "semantic_codec": str(aux / "amphion--MaskGCT" / "semantic_codec" / "model.safetensors"),
        "campplus": str(aux / "funasr--campplus" / "campplus_cn_common.bin"),
        "bigvgan": str(aux / "nvidia--bigvgan_v2_22khz_80band_256x"),
    }
    required = [checkpoints / name for name in MODEL_FILES]
    required += [Path(value) for value in aux_paths.values()]
    missing = [str(path) for path in required if not path.exists()]
    if missing:
        raise FileNotFoundError("Missing model files: " + ", ".join(missing))

    sys.path.insert(0, str(source.resolve(strict=True)))
    from indextts.infer_v2 import IndexTTS2
    normalizer_mode = "upstream-wetext"
    if followup or validation:
        try:
            import wetext  # noqa: F401 - check whether the upstream normalizer can load
        except ImportError as exc:
            if "Application Control policy" not in str(exc):
                raise
            from indextts.utils.front import TextNormalizer

            # These fixed probe sentences contain only words and punctuation.
            # The public TextTokenizer accepts a normalizer-less path; keep its
            # SentencePiece and pre-tokenization steps, but skip the blocked
            # native text-normalization dependency for this local comparison.
            TextNormalizer.load = lambda self: None
            TextNormalizer.normalize = lambda self, text: text.strip()
            normalizer_mode = "identity-for-clean-vietnamese"
            print("Windows blocked kaldifst; using plain-text normalization for this probe", flush=True)

    torch.cuda.reset_peak_memory_stats()
    free_before, total = torch.cuda.mem_get_info()
    started = time.perf_counter()
    model = IndexTTS2(
        cfg_path=str(checkpoints / "config.yaml"),
        model_dir=str(checkpoints),
        use_fp16=True,
        use_cuda_kernel=False,
        use_deepspeed=False,
        use_qwen_emo=False,
        aux_paths=aux_paths,
    )
    # The fp32 Wav2Vec2-BERT reference encoder alone occupies roughly 2.3 GB.
    # Keep it on CPU on this 6 GB GPU, then move its small output back for the
    # semantic codec. This affects speed, not the generated speech model weights.
    model.semantic_model = model.semantic_model.to("cpu")
    model.semantic_mean = model.semantic_mean.to("cpu")
    model.semantic_std = model.semantic_std.to("cpu")

    @torch.no_grad()
    def cpu_reference_embedding(self, input_features, attention_mask):
        states = self.semantic_model(
            input_features=input_features.cpu(),
            attention_mask=attention_mask.cpu(),
            output_hidden_states=True,
        ).hidden_states[17]
        return ((states - self.semantic_mean) / self.semantic_std).to(self.device)

    model.get_emb = MethodType(cpu_reference_embedding, model)
    torch.cuda.empty_cache()
    load_seconds = round(time.perf_counter() - started, 2)
    print(json.dumps({"stage": "loaded", "seconds": load_seconds,
                      "vram_free_mib": round(torch.cuda.mem_get_info()[0] / 1048576),
                      "vram_total_mib": round(total / 1048576)}), flush=True)

    if validation:
        cases = [
            ("middle_plain", "Cuốn sách này kể về một hành trình rất thú vị của hai người bạn.", None),
            ("middle_happy", "Cuốn sách này kể về một hành trình rất thú vị của hai người bạn.", [1.0, 0, 0, 0, 0, 0, 0, 0]),
            ("idea_plain", "Bạn vừa đưa ra một ý tưởng rất hay.", None),
            ("idea_happy", "Bạn vừa đưa ra một ý tưởng rất hay.", [1.0, 0, 0, 0, 0, 0, 0, 0]),
        ]
    elif followup:
        sentence = "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị."
        surprised = [0, 0, 0, 0, 0, 0, 1.0, 0]
        cases = [
            ("journey_plain", sentence, None),
            ("prefix_plain", "Hôm nay chúng ta sẽ bắt đầu một hành trình", None),
            ("focus_plain", "rất thú vị.", None),
            ("focus_surprised", "rất thú vị.", surprised),
            ("journey_happy_strong", sentence, [1.0, 0, 0, 0, 0, 0, 0, 0]),
            ("journey_surprised", sentence, surprised),
        ]
    else:
        cases = [
            ("journey_plain", "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.", None),
            ("journey_happy", "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.", [0.65, 0, 0, 0, 0, 0, 0, 0]),
            ("idea_plain", "Bạn vừa đưa ra một ý tưởng rất hay.", None),
            ("idea_happy", "Bạn vừa đưa ra một ý tưởng rất hay.", [0.65, 0, 0, 0, 0, 0, 0, 0]),
        ]
    output_dir = root / "output"
    output_dir.mkdir(parents=True, exist_ok=True)
    report = {
        "model": MODEL_REPO, "model_revision": MODEL_REVISION,
        "source_revision": subprocess.check_output(
            ["git", "-C", str(source), "rev-parse", "HEAD"], text=True
        ).strip(),
        "reference": str(reference), "reference_seconds": round(reference_info.duration, 2),
        "gpu": torch.cuda.get_device_name(0), "vram_free_before_mib": round(free_before / 1048576),
        "load_seconds": load_seconds,
        "experiment": "whole-sentence-second-voice" if validation else (
            "focused-emotion-followup" if followup else "global-emotion"
        ),
        "normalizer": normalizer_mode,
        "cases": [],
    }
    for index, (name, sentence, emotion) in enumerate(cases):
        output = output_dir / f"{name}.wav"
        random.seed(42)
        np.random.seed(42)
        torch.manual_seed(42)
        torch.cuda.manual_seed_all(42)
        started = time.perf_counter()
        model.infer(
            spk_audio_prompt=str(reference), text=sentence, output_path=str(output),
            emo_vector=emotion, emo_alpha=1.0, use_random=False, verbose=False,
            max_mel_tokens=400,
        )
        torch.cuda.synchronize()
        if sf.info(output).duration > 12:
            raise RuntimeError(f"Generation {name} exceeded 12 seconds; inspect the WAV before use")
        entry = {"name": name, "text": sentence, "emotion_vector": emotion,
                 "seed": 42, "max_mel_tokens": 400,
                 "seconds": round(sf.info(output).duration, 3),
                 "generation_seconds": round(time.perf_counter() - started, 2),
                 "peak_vram_mib": round(torch.cuda.max_memory_allocated() / 1048576)}
        report["cases"].append(entry)
        if index == 0:
            # All cases reuse the same reference embedding cached by IndexTTS2.
            # Release the CPU encoder after the first case to avoid paging RAM.
            model.semantic_model = None
            gc.collect()
        (root / "report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        print(json.dumps(entry, ensure_ascii=True), flush=True)

    if followup:
        for name, focus_name in (("split_plain", "focus_plain"),
                                 ("split_surprised", "focus_surprised")):
            before, sr = sf.read(output_dir / "prefix_plain.wav", dtype="float32")
            focus, focus_sr = sf.read(output_dir / f"{focus_name}.wav", dtype="float32")
            if sr != focus_sr or before.ndim != 1 or focus.ndim != 1:
                raise RuntimeError("Cannot join audio with different sample rates or channels")
            fade = min(round(sr * 0.012), len(before), len(focus))
            before[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
            focus[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
            joined = np.concatenate([before, np.zeros(round(sr * 0.05), dtype=np.float32), focus])
            sf.write(output_dir / f"{name}.wav", joined, sr, subtype="PCM_16")
            entry = {"name": name, "text": "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.",
                     "source_segments": ["prefix_plain", focus_name],
                     "join_silence_ms": 50, "edge_fade_ms": 12,
                     "seconds": round(len(joined) / sr, 3)}
            report["cases"].append(entry)
        (root / "report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
        )


def analyze(root: Path) -> None:
    os.environ["HF_HOME"] = str(Path("tmp/prosody-models/whisper-cache").resolve(strict=True))
    os.environ["HF_HUB_OFFLINE"] = "1"
    import librosa
    import numpy as np
    import soundfile as sf
    import torch
    from transformers import pipeline

    from prosody_align_whisper import find_phrase

    report_path = root / "report.json"
    report = json.loads(report_path.read_text(encoding="utf-8"))
    recognizer = pipeline(
        "automatic-speech-recognition", model="openai/whisper-small",
        revision="973afd24965f72e36ca33b3055d56a652f456b4d",
        device=0 if torch.cuda.is_available() else -1,
        torch_dtype=torch.float16 if torch.cuda.is_available() else torch.float32,
    )
    for case in report["cases"]:
        audio, sample_rate = sf.read(root / "output" / f"{case['name']}.wav", dtype="float32")
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        mono = librosa.resample(audio, orig_sr=sample_rate, target_sr=16000)
        recognizer_input = {"raw": mono, "sampling_rate": 16000}
        generate_kwargs = {"language": "vietnamese", "task": "transcribe"}
        try:
            result = recognizer(
                recognizer_input, return_timestamps="word",
                generate_kwargs=generate_kwargs,
            )
        except RuntimeError as exc:
            if "token_timestamps" not in str(exc) and "expanded size of the tensor" not in str(exc):
                raise
            # Whisper occasionally fails while aligning words on short clips;
            # keep the transcript without inventing word boundaries or F0.
            result = recognizer(
                {"raw": mono, "sampling_rate": 16000},
                generate_kwargs=generate_kwargs,
            )
            case["alignment_error"] = str(exc)
        words = [
            {"word": chunk["text"].strip(), "start": round(float(chunk["timestamp"][0]), 3),
             "end": round(float(chunk["timestamp"][1]), 3)}
            for chunk in result.get("chunks", []) if None not in chunk["timestamp"]
        ]
        phrase = "rất hay" if "rất hay" in case["text"] else "rất thú vị"
        focus = find_phrase(words, phrase)
        case["asr_transcript"] = result["text"].strip()
        case["focus_estimate"] = focus
        case["rms_full"] = round(float(np.sqrt(np.mean(mono * mono))), 4)
        if focus:
            region = mono[round(focus["start"] * 16000):round(focus["end"] * 16000)]
            if len(region) >= 1600:
                rms = librosa.feature.rms(y=region, frame_length=1024, hop_length=160)[0]
                f0 = librosa.yin(region, fmin=75, fmax=450, sr=16000, frame_length=1024, hop_length=160)
                voiced = f0[rms[:len(f0)] > max(0.012, 0.2 * float(np.max(rms)))]
                case["rms_focus"] = round(float(np.sqrt(np.mean(region * region))), 4)
                if len(voiced):
                    case["f0_focus_median_hz"] = round(float(np.median(voiced)), 1)
        print(json.dumps({"name": case["name"], "asr": case["asr_transcript"],
                          "focus": focus, "f0": case.get("f0_focus_median_hz")},
                         ensure_ascii=True), flush=True)
    report["analysis_note"] = "Whisper word boundaries and YIN F0 are estimates, not listening scores."
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["download", "infer", "infer-followup", "infer-validation", "analyze"])
    parser.add_argument("--root", type=Path, default=Path("tmp/prosody-indextts-probe"))
    parser.add_argument("--source", type=Path, default=Path("tmp/index-tts-source"))
    parser.add_argument("--reference", type=Path,
                        default=Path("tmp/viterbox-local/wavs/00c3bca9-4885-4b2e-8139-10e09df6143c.wav"))
    args = parser.parse_args()
    if args.command == "download":
        download(args.root, args.source)
    elif args.command in ("infer", "infer-followup", "infer-validation"):
        synthesize(args.root, args.source, args.reference,
                   followup=args.command == "infer-followup",
                   validation=args.command == "infer-validation")
    else:
        analyze(args.root)


if __name__ == "__main__":
    main()
