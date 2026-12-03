"""Compare one whole-utterance Viterbox output with a split emphasis candidate.

The split candidate regenerates the marked phrase with a different expression
setting, using the same reference voice for all pieces. It is a local listening
experiment, not evidence of exact word-level prosody control or web integration.
Keep reference and generated WAV files outside Git.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import random
import sys
import time
from pathlib import Path


def hash_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--viterbox-root", type=Path, required=True)
    parser.add_argument("--checkpoint-dir", type=Path, required=True)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--prefix", required=True, help="Text before the marked phrase")
    parser.add_argument("--emphasis", required=True, help="Marked phrase")
    parser.add_argument("--suffix", default="", help="Text after the marked phrase")
    parser.add_argument("--normal-expression", type=float, default=0.5)
    parser.add_argument("--focus-expression", type=float, default=1.0)
    parser.add_argument("--fade-ms", type=float, default=15.0)
    args = parser.parse_args()
    if not args.prefix.strip() or not args.emphasis.strip():
        parser.error("--prefix and --emphasis must contain speech text")
    if not (0 <= args.normal_expression <= 2 and 0 <= args.focus_expression <= 2):
        parser.error("Expression settings must be between 0 and 2")

    root = args.viterbox_root.resolve(strict=True)
    checkpoint = args.checkpoint_dir.resolve(strict=True)
    reference = args.reference.resolve(strict=True)
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)
    os.environ["HF_HUB_OFFLINE"] = "1"
    sys.path.insert(0, str(root))

    import numpy as np
    import soundfile as sf
    import torch
    from prosody_emphasis_spike import crossfade, rms
    from viterbox import Viterbox

    if not torch.cuda.is_available():
        raise RuntimeError("This local spike requires CUDA; no service was started")
    torch.cuda.reset_peak_memory_stats()
    started = time.perf_counter()
    model = Viterbox.from_local(checkpoint, "cuda")
    model_load_seconds = time.perf_counter() - started

    def generate(text: str, expression: float, name: str) -> tuple[np.ndarray, dict]:
        random.seed(42)
        np.random.seed(42)
        torch.manual_seed(42)
        torch.cuda.manual_seed_all(42)
        began = time.perf_counter()
        tensor = model.generate(
            text=text,
            language="vi",
            audio_prompt=str(reference),
            exaggeration=expression,
            cfg_weight=0.5,
            temperature=0.8,
            top_p=0.95,
            repetition_penalty=1.2,
            split_sentences=False,
        )
        torch.cuda.synchronize()
        audio = tensor.squeeze().detach().cpu().numpy().astype(np.float32)
        output = output_dir / f"{name}.wav"
        sf.write(output, audio, model.sr, subtype="PCM_16")
        return audio[:, None], {
            "text": text,
            "expression": expression,
            "file": str(output),
            "sha256": hash_file(output),
            "duration_seconds": round(len(audio) / model.sr, 3),
            "rms": round(rms(audio), 5),
            "generation_seconds": round(time.perf_counter() - began, 3),
        }

    parts = [args.prefix.strip(), args.emphasis.strip()]
    if args.suffix.strip():
        parts.append(args.suffix.strip())
    whole_text = " ".join(parts)
    _, whole = generate(whole_text, args.normal_expression, "whole")
    before_audio, before_entry = generate(parts[0], args.normal_expression, "part-1")
    normal_audio, normal_entry = generate(parts[1], args.normal_expression, "part-2-normal")
    focus_audio, focus_entry = generate(parts[1], args.focus_expression, "part-2-focus")
    suffix_audio = None
    suffix_entry = None
    if len(parts) == 3:
        suffix_audio, suffix_entry = generate(parts[2], args.normal_expression, "part-3")

    fade = round(args.fade_ms * model.sr / 1000)

    def join(name: str, emphasis_audio: np.ndarray) -> dict:
        combined = crossfade(before_audio, emphasis_audio, fade)
        if suffix_audio is not None:
            combined = crossfade(combined, suffix_audio, fade)
        peak = float(np.max(np.abs(combined)))
        safety_scale = min(1.0, 0.98 / peak) if peak else 1.0
        combined = combined * np.float32(safety_scale)
        joined_path = output_dir / f"{name}.wav"
        sf.write(joined_path, combined, model.sr, subtype="PCM_16")
        return {
            "file": str(joined_path),
            "sha256": hash_file(joined_path),
            "duration_seconds": round(len(combined) / model.sr, 3),
            "peak_before_safety_scale": peak,
            "safety_scale": safety_scale,
        }

    split_normal = join("split-normal", normal_audio)
    split_focus = join("split-focus", focus_audio)
    report = {
        "status": "local-listening-experiment-only",
        "model": "Viterbox",
        "checkpoint": str(checkpoint),
        "reference": str(reference),
        "reference_sha256": hash_file(reference),
        "whole": whole,
        "parts": [entry for entry in (before_entry, normal_entry, focus_entry, suffix_entry) if entry],
        "split_normal": split_normal,
        "split_focus": split_focus,
        "fade_ms": args.fade_ms,
        "model_load_seconds": round(model_load_seconds, 3),
        "peak_vram_mib": round(torch.cuda.max_memory_allocated() / 1048576, 1),
        "caveat": "Compare split-normal and split-focus to isolate the expression setting; both still need blind listening for emphasis, naturalness, and identity.",
    }
    report_path = output_dir / "report.json"
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    # Windows terminals can use cp1252 even when the report file is UTF-8.
    print(json.dumps({"report": str(report_path), "split_normal": split_normal, "split_focus": split_focus}, ensure_ascii=True))


if __name__ == "__main__":
    main()
