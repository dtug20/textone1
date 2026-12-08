"""Authenticated local/hosted audio emphasis service for short TTS outputs.

Run from the repository root with PROSODY_API_KEY set:
  python -m uvicorn services.prosody.emphasis_service:app --host 127.0.0.1 --port 18805

The service does not persist voice samples. It returns an error when the marked
phrase cannot be located uniquely in the recognized speech.
"""

from __future__ import annotations

import base64
import hmac
import io
import os
import re
import secrets
import unicodedata
from threading import Lock
from time import perf_counter
from typing import Literal
from pathlib import Path

import numpy as np
import soundfile as sf
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from pydantic import BaseModel, Field
from scipy.signal import resample_poly
from services.prosody.pitch import raised_pitch

MODEL_ID = "openai/whisper-small"
MODEL_REVISION = "973afd24965f72e36ca33b3055d56a652f456b4d"
MAX_WAV_BYTES = 3_000_000
MAX_AUDIO_SECONDS = 30.0
MAX_TEXT_CHARS = 300
_model = None
_model_lock = Lock()

app = FastAPI(title="TexTone prosody service", docs_url=None, redoc_url=None)


@app.middleware("http")
async def reject_unauthorized_or_oversized(request: Request, call_next):
    if request.url.path in ("/emphasize", "/demo/emphasize"):
        if request.url.path == "/emphasize":
            expected_key = os.environ.get("PROSODY_API_KEY")
            supplied_key = request.headers.get("x-api-key")
            if not expected_key or not supplied_key or not hmac.compare_digest(supplied_key, expected_key):
                return JSONResponse({"detail": "Unauthorized"}, status_code=401)
        else:
            demo_token = globals().get("_demo_token")
            supplied_token = request.headers.get("x-demo-token")
            if not demo_token or not supplied_token or not hmac.compare_digest(supplied_token, demo_token):
                return JSONResponse({"detail": "Invalid demo token"}, status_code=403)
            origin = request.headers.get("origin")
            if origin and origin != f"{request.url.scheme}://{request.headers.get('host')}":
                return JSONResponse({"detail": "Invalid origin"}, status_code=403)
        content_length = request.headers.get("content-length")
        if content_length and content_length.isdecimal() and int(content_length) > 4_200_000:
            return JSONResponse({"detail": "Audio is too large"}, status_code=413)
    return await call_next(request)


class EmphasisRequest(BaseModel):
    audioBase64: str
    text: str = Field(min_length=1, max_length=MAX_TEXT_CHARS)
    phrase: str = Field(min_length=1, max_length=100)
    language: Literal["vi", "en"]
    gainDb: Literal[0.75, 1.5, 2.5] = 1.5
    pitchSemitones: Literal[1, 2] | None = None


def _normalized_words(text: str) -> list[str]:
    normalized = unicodedata.normalize("NFC", text.casefold())
    return [item for part in normalized.split() if (item := re.sub(r"[^\w]", "", part))]


def _unique_phrase_times(chunks: list[dict], phrase: str, duration: float) -> tuple[float, float] | None:
    target = _normalized_words(phrase)
    if not target:
        return None

    words = []
    timestamps = []
    for chunk in chunks:
        parts = _normalized_words(chunk["text"])
        words.extend(parts)
        # Keep every spoken token in sequence even when its own timing is missing.
        timestamps.extend([chunk.get("timestamp") if len(parts) == 1 else None] * len(parts))

    matches = [
        index for index in range(len(words) - len(target) + 1)
        if words[index : index + len(target)] == target
    ]
    if len(matches) != 1:
        return None

    previous_start = previous_end = 0.0
    matched_times = timestamps[matches[0] : matches[0] + len(target)]
    for times in matched_times:
        if not times or len(times) != 2 or None in times:
            return None
        start, end = map(float, times)
        if not (previous_start <= start < end <= duration + 0.05 and previous_end <= end):
            return None
        previous_start, previous_end = start, end

    start = float(matched_times[0][0])
    return (start, min(duration, previous_end)) if start < duration else None


def _recognizer():
    global _model
    if _model is None:
        import torch
        from transformers import pipeline

        device = os.environ.get("PROSODY_DEVICE", "cpu").lower()
        if device not in ("cpu", "cuda"):
            raise RuntimeError("PROSODY_DEVICE must be cpu or cuda")
        if device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("CUDA is unavailable")
        _model = pipeline(
            "automatic-speech-recognition",
            model=MODEL_ID,
            revision=MODEL_REVISION,
            device=0 if device == "cuda" else -1,
            torch_dtype=torch.float16 if device == "cuda" else torch.float32,
        )
    return _model


def _apply_gain(audio: np.ndarray, sample_rate: int, start: float, end: float, requested_db: float) -> tuple[np.ndarray, float]:
    first = round(start * sample_rate)
    last = round(end * sample_rate)
    if last - first < round(0.06 * sample_rate):
        raise HTTPException(422, "Marked speech is too short to emphasize")
    selected = audio[first:last]
    peak = float(np.max(np.abs(selected)))
    if peak == 0:
        raise HTTPException(422, "Marked speech is silent")
    if float(np.max(np.abs(audio))) > 0.98:
        raise HTTPException(422, "Input audio is already too close to clipping")
    requested_gain = 10 ** (requested_db / 20)
    applied_gain = min(requested_gain, 0.98 / peak)
    if applied_gain <= 1.0:
        raise HTTPException(422, "No headroom to emphasize this region")
    result = audio.copy()
    envelope = np.full(len(selected), applied_gain, dtype=np.float32)
    fade = min(round(0.015 * sample_rate), len(selected) // 2)
    if fade >= 2:
        ramp = np.linspace(1.0, applied_gain, fade, dtype=np.float32)
        envelope[:fade] = ramp
        envelope[-fade:] = ramp[::-1]
    result[first:last] = selected * envelope[:, None]
    return result, 20 * np.log10(applied_gain)


@app.get("/health")
def health():
    return {"status": "ok", "modelLoaded": _model is not None}


@app.post("/emphasize")
def emphasize(payload: EmphasisRequest, x_api_key: str | None = Header(default=None)):
    expected_key = os.environ.get("PROSODY_API_KEY")
    if not expected_key or not x_api_key or not hmac.compare_digest(x_api_key, expected_key):
        raise HTTPException(401, "Unauthorized")
    phrase = payload.phrase.strip()
    if not 1 <= len(_normalized_words(phrase)) <= 12:
        raise HTTPException(422, "Choose a phrase of at most 12 words")
    if payload.text.count(phrase) != 1:
        raise HTTPException(422, "Marked phrase must occur exactly once in the text")
    if len(payload.audioBase64) > 4_100_000:
        raise HTTPException(413, "Audio is too large")
    try:
        raw = base64.b64decode(payload.audioBase64, validate=True)
        if len(raw) > MAX_WAV_BYTES:
            raise HTTPException(413, "Audio is too large")
        with sf.SoundFile(io.BytesIO(raw)) as source:
            if source.format != "WAV" or source.samplerate < 8000 or source.samplerate > 48000 or source.channels > 2:
                raise HTTPException(422, "Expected mono/stereo WAV at 8–48 kHz")
            if source.frames / source.samplerate > MAX_AUDIO_SECONDS:
                raise HTTPException(422, "Emphasis is limited to audio of at most 30 seconds")
            sample_rate = source.samplerate
            audio = source.read(dtype="float32", always_2d=True)
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(422, "Invalid WAV audio") from error
    if audio.size == 0 or not np.isfinite(audio).all():
        raise HTTPException(422, "Invalid WAV samples")
    if payload.pitchSemitones is not None and audio.shape[1] != 1:
        raise HTTPException(422, "Pitch emphasis requires mono WAV audio")

    mono = audio.mean(axis=1)
    if sample_rate != 16000:
        from math import gcd

        divisor = gcd(sample_rate, 16000)
        mono = resample_poly(mono, 16000 // divisor, sample_rate // divisor).astype(np.float32)
    waiting = perf_counter()
    with _model_lock:
        loading = perf_counter()
        recognize = _recognizer()
        aligning = perf_counter()
        try:
            recognized = recognize(
                {"raw": mono, "sampling_rate": 16000},
                return_timestamps="word",
                generate_kwargs={"language": "vietnamese" if payload.language == "vi" else "english", "task": "transcribe"},
            )
        except RuntimeError as error:
            if "expanded size of the tensor" not in str(error):
                raise
            raise HTTPException(422, "Could not align words in this audio") from error
    times = _unique_phrase_times(recognized.get("chunks", []), phrase, len(audio) / sample_rate)
    editing = perf_counter()
    if times is None:
        raise HTTPException(422, "Could not locate the selected phrase uniquely in the audio")
    if payload.pitchSemitones is None:
        processed, applied_db = _apply_gain(audio, sample_rate, *times, payload.gainDb)
        details = {"appliedGainDb": round(float(applied_db), 3)}
    else:
        if times[1] - times[0] < 0.08:
            raise HTTPException(422, "Marked speech is too short to emphasize")
        try:
            processed = raised_pitch(audio[:, 0], sample_rate, *times, pitch_step=payload.pitchSemitones)
        except ValueError as error:
            raise HTTPException(422, "The phrase does not have a usable pitch contour") from error
        if not np.isfinite(processed).all() or np.max(np.abs(processed)) >= 1:
            raise HTTPException(422, "The marked speech has insufficient headroom for pitch emphasis")
        details = {"pitchSemitones": payload.pitchSemitones}
    output = io.BytesIO()
    encoding = perf_counter()
    sf.write(output, processed, sample_rate, format="WAV", subtype="PCM_16")
    audio_base64 = base64.b64encode(output.getvalue()).decode("ascii")
    return {
        "audioBase64": audio_base64,
        "alignedStart": round(times[0], 3),
        "alignedEnd": round(times[1], 3),
        "alignmentModel": f"{MODEL_ID}@{MODEL_REVISION}",
        "timingMs": {
            "queued": round((loading - waiting) * 1000),
            "modelLoad": round((aligning - loading) * 1000),
            "alignment": round((editing - aligning) * 1000),
            "edit": round((encoding - editing) * 1000),
            "encode": round((perf_counter() - encoding) * 1000),
        },
        **details,
    }


if os.environ.get("PROSODY_DEMO") == "1":
    from services.prosody.demo_ui import render_demo

    _demo_token = secrets.token_urlsafe(32)
    _sample_path = Path(__file__).resolve().parents[2] / "tmp/prosody-spike/viterbox-phrase-a/whole.wav"

    def _local_only(request: Request) -> None:
        if request.client is None or request.client.host not in ("127.0.0.1", "::1"):
            raise HTTPException(403, "Local demo only")

    @app.get("/demo", response_class=HTMLResponse)
    def demo_page(request: Request):
        _local_only(request)
        return render_demo(_demo_token)

    @app.get("/demo/sample.wav")
    def demo_sample(request: Request):
        _local_only(request)
        if not _sample_path.is_file():
            raise HTTPException(404, "Sample WAV is not available")
        return FileResponse(_sample_path, media_type="audio/wav")

    @app.post("/demo/emphasize")
    def demo_emphasize(request: Request, payload: EmphasisRequest, x_demo_token: str | None = Header(default=None)):
        _local_only(request)
        if not x_demo_token or not hmac.compare_digest(x_demo_token, _demo_token):
            raise HTTPException(403, "Invalid demo token")
        origin = request.headers.get("origin")
        if origin and origin != f"{request.url.scheme}://{request.headers.get('host')}":
            raise HTTPException(403, "Invalid origin")
        return emphasize(payload, x_api_key=os.environ.get("PROSODY_API_KEY"))
