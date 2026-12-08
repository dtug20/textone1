"""Local CPU probe of VieNeu v3 Turbo inline cues with a public sample voice."""

from __future__ import annotations

import json
import os
import sys
import time
import argparse
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--clone", action="store_true", help="Use the public WAV sample with a torch fallback for fbank")
    parser.add_argument("--followup", action="store_true", help="Use a second sentence for punctuation repeatability")
    args = parser.parse_args()
    cache = Path("tmp/vieneu-models").resolve()
    cache.mkdir(parents=True, exist_ok=True)
    os.environ["HF_HOME"] = str(cache)
    os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"
    # Windows Application Control blocks some native wheels in the new venv.
    # Import the already working NumPy from the existing local test venv, then
    # leave that venv available for the SDK's torchaudio fbank fallback.
    torch_site = Path("tmp/viterbox-venv/Lib/site-packages").resolve(strict=True)
    sys.path.insert(0, str(torch_site))
    import numpy as np
    import soxr  # noqa: F401 - keep the working native extension in sys.modules
    sys.path.remove(str(torch_site))
    if args.clone:
        sys.path.append(str(torch_site))

    import soundfile as sf
    from vieneu import Vieneu

    output_name = "prosody-vieneu-clone-probe" if args.clone else "prosody-vieneu-probe"
    if args.followup:
        output_name += "-followup"
    output = (Path("tmp") / output_name).resolve()
    output.mkdir(parents=True, exist_ok=True)
    start = time.perf_counter()
    tts = Vieneu(backend="onnx", precision="int8", threads=4)
    load_s = round(time.perf_counter() - start, 2)
    voice = "Adam"
    reference = Path("tmp/viterbox-local/wavs/00c3bca9-4885-4b2e-8139-10e09df6143c.wav").resolve(strict=True) if args.clone else None
    cases = [
        ("baseline", "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị."),
        ("comma", "Hôm nay chúng ta sẽ bắt đầu một hành trình, rất thú vị."),
        ("cue_laugh", "Hôm nay chúng ta sẽ bắt đầu một hành trình [cười] rất thú vị."),
        ("cue_happy", "Hôm nay chúng ta sẽ bắt đầu một hành trình [vui vẻ] rất thú vị."),
    ]
    if args.followup:
        cases = [
            ("baseline", "Bạn vừa đưa ra một ý tưởng rất hay."),
            ("comma", "Bạn vừa đưa ra một ý tưởng, rất hay."),
        ]
    report = {"model": "pnnbao-ump/VieNeu-TTS-v3-Turbo", "sdk": "vieneu==3.3.0",
              "backend": "onnx-int8-cpu", "voice": voice if not args.clone else "public-reference-wav",
              "reference": str(reference) if reference else None, "load_s": load_s, "cases": []}
    for name, text in cases:
        started = time.perf_counter()
        wav = tts.infer(text, ref_audio=str(reference), denoise=False, apply_watermark=False) if reference else tts.infer(text, voice=voice, apply_watermark=False)
        wav = np.asarray(wav, dtype=np.float32)
        path = output / f"{name}.wav"
        sf.write(path, wav, tts.sample_rate, subtype="PCM_16")
        item = {"name": name, "text": text, "file": str(path),
                "duration_s": round(len(wav) / tts.sample_rate, 3),
                "generation_s": round(time.perf_counter() - started, 2)}
        report["cases"].append(item)
        print(json.dumps(item, ensure_ascii=True), flush=True)
    (output / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
