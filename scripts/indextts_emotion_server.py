"""Internal IndexTTS2 endpoint for TexTone's Vietnamese emotion presets."""

from __future__ import annotations

import base64
import binascii
from contextlib import asynccontextmanager
import hmac
import io
import logging
import os
from pathlib import Path
import random
import shutil
import subprocess
from tempfile import TemporaryDirectory
from threading import Lock
from typing import Literal
import warnings

from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field, ValidationError
import soundfile as sf
import numpy as np
from starlette.concurrency import run_in_threadpool

from prosody_emotion_calibrate import FIXED_WEIGHTS, emotion_vector
from prosody_indextts_probe import load_indextts_model


MAX_AUDIO_BYTES = 20 * 1024 * 1024
MAX_REQUEST_BYTES = 28 * 1024 * 1024
model_lock = Lock()
logger = logging.getLogger(__name__)


class GenerationRequest(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    emotion: Literal["happy", "sad"]
    voiceAudioBase64: str


@asynccontextmanager
async def lifespan(app: FastAPI):
    key = os.environ.get("EMOTIONAL_TTS_API_KEY", "").strip()
    ffmpeg = shutil.which(os.environ.get("EMOTIONAL_TTS_FFMPEG", "ffmpeg"))
    if not key or not ffmpeg:
        raise RuntimeError("Configure EMOTIONAL_TTS_API_KEY and an FFmpeg executable")
    source = Path(os.environ.get("INDEXTTS_SOURCE", "tmp/index-tts-source"))
    model, _ = await run_in_threadpool(load_indextts_model, source)
    app.state.model = model
    app.state.api_key = key.encode()
    app.state.ffmpeg = ffmpeg
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


def prepare_reference(ffmpeg: str, directory: Path, reference_bytes: bytes) -> Path:
    try:
        duration = sf.info(io.BytesIO(reference_bytes)).duration
    except sf.LibsndfileError:
        duration = None

    if duration is not None and duration <= 15:
        reference = directory / "reference.audio"
        reference.write_bytes(reference_bytes)
    else:
        reference = directory / "reference.wav"
        try:
            subprocess.run(
                [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin",
                 "-protocol_whitelist", "pipe", "-i", "pipe:0", "-t", "15",
                 "-vn", "-c:a", "pcm_s16le", str(reference)],
                input=reference_bytes, capture_output=True, check=True, timeout=15,
            )
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
            raise HTTPException(422, "Could not decode the voice sample") from exc
        duration = sf.info(reference).duration

    if duration < 2:
        raise HTTPException(422, "The voice sample must contain at least two seconds")
    return reference


def generate_wav(model, ffmpeg: str, text: str, emotion: str, reference_bytes: bytes) -> bytes:
    import torch

    if not model_lock.acquire(blocking=False):
        raise HTTPException(503, "Emotion synthesis is busy")
    try:
        with TemporaryDirectory(prefix="textone-emotion-") as directory:
            root = Path(directory)
            reference = prepare_reference(ffmpeg, root, reference_bytes)
            target = root / "speech.wav"
            random.seed(42)
            np.random.seed(42)
            torch.manual_seed(42)
            torch.cuda.manual_seed_all(42)
            with warnings.catch_warnings():
                warnings.filterwarnings("error", message="WARN: generation stopped due to exceeding", category=RuntimeWarning)
                try:
                    model.infer(
                        spk_audio_prompt=str(reference), text=text, output_path=str(target),
                        emo_vector=emotion_vector(emotion, FIXED_WEIGHTS[emotion]),
                        emo_alpha=1.0, use_random=False, verbose=False,
                        max_text_tokens_per_segment=60, max_mel_tokens=400,
                    )
                except RuntimeWarning as exc:
                    raise HTTPException(409, "Synthesis reached its length limit") from exc
            return target.read_bytes()
    finally:
        model_lock.release()


@app.get("/health")
async def health():
    return {"ready": True}


@app.post("/generate")
async def generate(request: Request):
    if not hmac.compare_digest(request.headers.get("x-api-key", "").encode(), app.state.api_key):
        raise HTTPException(401, "Unauthorized")

    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_REQUEST_BYTES:
            raise HTTPException(413, "Voice sample is too large")
        body.extend(chunk)

    try:
        payload = GenerationRequest.model_validate_json(body)
        reference = base64.b64decode(payload.voiceAudioBase64, validate=True)
    except (ValidationError, binascii.Error, ValueError) as exc:
        raise HTTPException(400, "Invalid synthesis request") from exc

    text = payload.text.strip()
    if not text or not reference:
        raise HTTPException(400, "Missing text or voice sample")
    if len(reference) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Voice sample is too large")

    try:
        audio = await run_in_threadpool(generate_wav, app.state.model, app.state.ffmpeg, text, payload.emotion, reference)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("IndexTTS2 generation failed (%s)", type(exc).__name__)
        raise HTTPException(500, "Emotion synthesis failed") from exc
    return Response(audio, media_type="audio/wav")
