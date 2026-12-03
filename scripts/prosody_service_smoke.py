"""Call the authenticated prosody endpoint in-process with a cached model.

This uses only the local WAV and the dummy key below; no web app, R2, or Modal
service is started. Output stays under tmp/ and is not a subjective quality test.
"""

import base64
import hashlib
import os
import sys
from pathlib import Path

import soundfile as sf
from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
SOURCE = ROOT / "tmp/prosody-spike/viterbox-phrase-a/whole.wav"
TARGET = ROOT / "tmp/prosody-spike/service-emphasized.wav"
os.environ["PROSODY_API_KEY"] = "local-smoke-key"
os.environ.setdefault("PROSODY_DEVICE", "cuda")
os.environ["HF_HOME"] = str(ROOT / "tmp/prosody-models/whisper-cache")

from services.prosody.emphasis_service import app  # noqa: E402


def main():
    with TestClient(app) as client:
        response = client.post(
            "/emphasize",
            headers={"x-api-key": "local-smoke-key"},
            json={
                "audioBase64": base64.b64encode(SOURCE.read_bytes()).decode("ascii"),
                "text": "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.",
                "phrase": "rất thú vị",
                "language": "vi",
                "gainDb": 1.5,
            },
        )
    if response.status_code != 200:
        raise RuntimeError(f"Prosody service returned {response.status_code}: {response.text[:250]}")
    result = response.json()
    TARGET.write_bytes(base64.b64decode(result["audioBase64"], validate=True))
    original = sf.info(SOURCE)
    adjusted = sf.info(TARGET)
    if original.frames != adjusted.frames or original.samplerate != adjusted.samplerate:
        raise RuntimeError("Prosody service changed sample rate or duration")
    print({
        "output": str(TARGET),
        "sha256": hashlib.sha256(TARGET.read_bytes()).hexdigest(),
        "alignedStart": result["alignedStart"],
        "alignedEnd": result["alignedEnd"],
        "appliedGainDb": result["appliedGainDb"],
        "frames": adjusted.frames,
    })


if __name__ == "__main__":
    main()
