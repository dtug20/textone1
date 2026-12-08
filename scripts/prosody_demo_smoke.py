"""Exercise the local demo page, sample audio, token check, and real model."""

import base64
import os
import re
import sys
from pathlib import Path

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["PROSODY_DEMO"] = "1"
os.environ["PROSODY_API_KEY"] = "local-demo-smoke-key"
os.environ.setdefault("PROSODY_DEVICE", "cpu")
os.environ["HF_HOME"] = str(ROOT / "tmp/prosody-models/whisper-cache")

from services.prosody.emphasis_service import app  # noqa: E402


def main():
    with TestClient(app, base_url="http://127.0.0.1:18805", client=("127.0.0.1", 50000)) as client:
        page = client.get("/demo")
        if page.status_code != 200:
            raise RuntimeError(f"Demo page returned {page.status_code}")
        match = re.search(r'const token = "([^"]+)"', page.text)
        if not match:
            raise RuntimeError("Demo token is missing from the page")
        sample = client.get("/demo/sample.wav")
        if sample.status_code != 200:
            raise RuntimeError(f"Demo sample returned {sample.status_code}")
        payload = {
            "audioBase64": base64.b64encode(sample.content).decode("ascii"),
            "text": "Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.",
            "phrase": "rất thú vị",
            "language": "vi",
            "gainDb": 1.5,
        }
        denied = client.post("/demo/emphasize", json=payload)
        if denied.status_code != 403:
            raise RuntimeError("Demo accepted a request without its page token")
        response = client.post(
            "/demo/emphasize", json=payload,
            headers={"x-demo-token": match.group(1), "origin": "http://127.0.0.1:18805"},
        )
        if response.status_code != 200:
            raise RuntimeError(f"Demo request returned {response.status_code}: {response.text[:250]}")
        result = response.json()
        output = base64.b64decode(result["audioBase64"], validate=True)
        if not output.startswith(b"RIFF"):
            raise RuntimeError("Demo did not return a WAV")
        print({"page": page.status_code, "sample": sample.status_code,
               "unauthorized": denied.status_code, "editedBytes": len(output),
               "alignedStart": result["alignedStart"], "alignedEnd": result["alignedEnd"]})


if __name__ == "__main__":
    main()
