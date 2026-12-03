"""Generate controlled Viterbox variants to test native text/style steering.

This is a listening experiment, not a proof that a marker has word-level control.
Outputs stay under tmp/ and contain no private voice samples.
"""

from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--viterbox-root", type=Path, required=True)
    parser.add_argument("--checkpoint-dir", type=Path, required=True)
    parser.add_argument("--reference", type=Path, required=True)
    parser.add_argument("--output-dir", type=Path, required=True)
    parser.add_argument("--followup", action="store_true", help="Use a second sentence for punctuation repeatability")
    args = parser.parse_args()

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
    from viterbox import Viterbox
    from viterbox.tts import punc_norm

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA is required for this probe")

    model = Viterbox.from_local(checkpoint, "cuda")
    torch.cuda.reset_peak_memory_stats()
    base = "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị."
    cases = [
        ("baseline", base, 0.5),
        ("comma", "Hôm nay chúng ta sẽ bắt đầu một hành trình, rất thú vị.", 0.5),
        ("exclamation", "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị!", 0.5),
        ("tag_happy", "Hôm nay chúng ta sẽ bắt đầu một hành trình [vui vẻ] rất thú vị.", 0.5),
        ("global_expression", base, 1.0),
    ]
    if args.followup:
        cases = [
            ("baseline", "Bạn vừa đưa ra một ý tưởng rất hay.", 0.5),
            ("comma", "Bạn vừa đưa ra một ý tưởng, rất hay.", 0.5),
        ]
    report = {"model": "dolly-vn/viterbox", "reference": str(reference), "cases": []}
    for name, text, expression in cases:
        random.seed(42)
        np.random.seed(42)
        torch.manual_seed(42)
        torch.cuda.manual_seed_all(42)
        started = time.perf_counter()
        with torch.inference_mode():
            result = model.generate(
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
        audio = result.squeeze().detach().cpu().numpy().astype(np.float32)
        path = output_dir / f"{name}.wav"
        sf.write(path, audio, model.sr, subtype="PCM_16")
        report["cases"].append({
            "name": name,
            "text": text,
            "normalized_text": punc_norm(text),
            "exaggeration": expression,
            "file": str(path),
            "duration_s": round(len(audio) / model.sr, 3),
            "rms": round(float(np.sqrt(np.mean(audio * audio))), 5),
            "peak": round(float(np.max(np.abs(audio))), 5),
            "generation_s": round(time.perf_counter() - started, 3),
        })
        print(json.dumps(report["cases"][-1], ensure_ascii=True), flush=True)
    report["peak_vram_mib"] = round(torch.cuda.max_memory_allocated() / 1048576, 1)
    (output_dir / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
