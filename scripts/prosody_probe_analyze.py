"""Transcribe controlled Viterbox variants and estimate focused phrase timing/F0.

Whisper boundaries and YIN pitch are approximate; listening is required.
"""

from __future__ import annotations

import json
import os
import argparse
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("tmp/prosody-model-probe"))
    parser.add_argument("--phrase", default="rất thú vị")
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    os.environ["HF_HOME"] = str(Path("tmp/prosody-models/whisper-cache").resolve(strict=True))
    os.environ["HF_HUB_OFFLINE"] = "1"
    import librosa
    import numpy as np
    import soundfile as sf
    import torch
    from transformers import pipeline

    from prosody_align_whisper import find_phrase

    report = json.loads((root / "report.json").read_text(encoding="utf-8"))
    recognizer = pipeline(
        "automatic-speech-recognition",
        model="openai/whisper-small",
        revision="973afd24965f72e36ca33b3055d56a652f456b4d",
        device=0 if torch.cuda.is_available() else -1,
        torch_dtype=torch.float16 if torch.cuda.is_available() else torch.float32,
    )
    for case in report["cases"]:
        audio, sample_rate = sf.read(case["file"], dtype="float32")
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        mono = librosa.resample(audio, orig_sr=sample_rate, target_sr=16000)
        result = recognizer(
            {"raw": mono, "sampling_rate": 16000},
            return_timestamps="word",
            generate_kwargs={"language": "vietnamese", "task": "transcribe"},
        )
        words = [
            {"word": chunk["text"].strip(), "start": round(float(chunk["timestamp"][0]), 3),
             "end": round(float(chunk["timestamp"][1]), 3)}
            for chunk in result.get("chunks", [])
            if None not in chunk["timestamp"]
        ]
        phrase = find_phrase(words, args.phrase)
        case["asr_transcript"] = result["text"]
        case["asr_says_vui_ve"] = "vui vẻ" in result["text"].lower()
        case["focus_estimate"] = phrase
        if phrase:
            region = mono[round(phrase["start"] * 16000):round(phrase["end"] * 16000)]
            if len(region) >= 1600:
                f0 = librosa.yin(region, fmin=75, fmax=450, sr=16000, frame_length=1024, hop_length=160)
                rms = librosa.feature.rms(y=region, frame_length=1024, hop_length=160)[0]
                voiced = f0[rms[:len(f0)] > max(0.012, 0.2 * float(np.max(rms)))]
                if len(voiced):
                    case["focus_f0_median_hz"] = round(float(np.median(voiced)), 1)
                    case["focus_f0_p10_hz"] = round(float(np.percentile(voiced, 10)), 1)
                    case["focus_f0_p90_hz"] = round(float(np.percentile(voiced, 90)), 1)
        print(json.dumps({
            "name": case["name"], "transcript": case["asr_transcript"],
            "focus": case["focus_estimate"], "f0_median": case.get("focus_f0_median_hz"),
        }, ensure_ascii=True), flush=True)
    report["analysis_note"] = "Whisper word times and YIN F0 are estimates, not listening scores or proof of emotion control."
    (root / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
