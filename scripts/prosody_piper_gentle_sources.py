"""Create the two local Piper WAV sources used by the gentle pitch probe."""

import hashlib
import json
import wave
from pathlib import Path

from piper import PiperVoice


def main():
    model = Path("tmp/local-host-models/vi_VN-vais1000-medium.onnx")
    root = Path("tmp/prosody-piper-gentle")
    output = root / "output"
    output.mkdir(parents=True, exist_ok=True)
    voice = PiperVoice.load(model)
    sentences = {
        "tickets": "Chị nhớ đặt vé sớm, kẻo hết chỗ.",
        "idea": "Hôm nay lớp mình có một ý tưởng rất mới.",
    }
    cases = []
    for name, text in sentences.items():
        audio = output / f"{name}.wav"
        with wave.open(str(audio), "wb") as stream:
            voice.synthesize_wav(text, stream)
        cases.append({"name": name, "text": text})
    with model.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    report = {"model": model.name, "sha256": digest, "cases": cases}
    (root / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
