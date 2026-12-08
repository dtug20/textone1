"""Locate a spoken phrase in a local WAV using Whisper word timestamps.

This uses a Transformers Whisper model on a NumPy waveform and requires no
audio decoding DLL. Word timestamps are estimates, not forced alignment or
ground truth. Verify boundaries by listening before using them for an edit.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly


def normalized_words(text: str) -> list[str]:
    return [word for word in (re.sub(r"[^\w]", "", part.casefold()) for part in text.split()) if word]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def find_phrase(words: list[dict], phrase: str) -> dict | None:
    target = normalized_words(phrase)
    spoken = [normalized_words(word["word"]) for word in words]
    if not target or any(len(part) != 1 for part in spoken):
        return None
    tokens = [part[0] for part in spoken]
    for index in range(len(tokens) - len(target) + 1):
        if tokens[index : index + len(target)] == target:
            selected = words[index : index + len(target)]
            if all(word["start"] < word["end"] for word in selected):
                return {
                    "text": phrase,
                    "start": selected[0]["start"],
                    "end": selected[-1]["end"],
                    "words": selected,
                }
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--model", default="openai/whisper-small")
    parser.add_argument("--revision", default="973afd24965f72e36ca33b3055d56a652f456b4d")
    parser.add_argument("--cache-dir", type=Path, default=Path("tmp/prosody-models/whisper-cache"))
    parser.add_argument("--phrase", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--device", choices=("cuda", "cpu"), default="cuda")
    args = parser.parse_args()

    cache = args.cache_dir.resolve()
    cache.mkdir(parents=True, exist_ok=True)
    os.environ["HF_HOME"] = str(cache)

    import torch
    from transformers import pipeline

    source = args.input.resolve(strict=True)
    audio, sample_rate = sf.read(source, dtype="float32", always_2d=True)
    mono = audio.mean(axis=1)
    duration = len(mono) / sample_rate
    if sample_rate != 16000:
        from math import gcd

        divisor = gcd(sample_rate, 16000)
        mono = resample_poly(mono, 16000 // divisor, sample_rate // divisor).astype(np.float32)
    if args.device == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA is unavailable; use --device cpu")
    recognizer = pipeline(
        "automatic-speech-recognition",
        model=args.model,
        revision=args.revision,
        device=0 if args.device == "cuda" else -1,
        torch_dtype=torch.float16 if args.device == "cuda" else torch.float32,
    )
    result = recognizer(
        {"raw": mono, "sampling_rate": 16000},
        return_timestamps="word",
        generate_kwargs={"language": "vietnamese", "task": "transcribe"},
    )
    words = [{
        "word": part["text"].strip(),
        "start": round(float(part["timestamp"][0]), 3),
        "end": round(float(part["timestamp"][1]), 3),
    } for part in result.get("chunks", []) if None not in part["timestamp"]]
    match = find_phrase(words, args.phrase)
    if match and not (0 <= match["start"] < match["end"] <= duration + 0.05):
        match = None
    report = {
        "status": "estimated-word-timestamps",
        "input": str(source),
        "input_sha256": sha256(source),
        "duration_seconds": round(duration, 3),
        "model": args.model,
        "revision": args.revision,
        "device": args.device,
        "requested_language": "vi",
        "transcript": result["text"],
        "words": words,
        "requested_phrase": args.phrase,
        "exact_phrase_match": match,
        "caveat": "Whisper timestamps require manual listening; an exact text match does not prove accurate boundaries.",
    }
    target = args.output.resolve()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"report": str(target), "transcript": report["transcript"], "match": match}, ensure_ascii=True))


if __name__ == "__main__":
    main()
