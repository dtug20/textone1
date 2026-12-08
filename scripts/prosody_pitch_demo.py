"""Loopback demo for editing pitch and pauses in existing Vietnamese WAVs."""

from contextlib import asynccontextmanager
from io import BytesIO
from pathlib import Path
import re
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
import numpy as np
from pydantic import BaseModel, Field
import soundfile as sf
import torch
from transformers import Wav2Vec2CTCTokenizer, Wav2Vec2FeatureExtractor

from scripts.prosody_local_pitch_probe import MODEL, VietnameseCTC, align
from services.prosody.pitch import raised_pitch, rms


ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = Path(__file__).parent / "prosody_pitch_demo.html"
SENTENCES = {
    "journey": ("Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.", "rất thú vị", "Hôm nay", ""),
    "idea": ("Bạn vừa đưa ra một ý tưởng rất hay.", "rất hay", "ý tưởng", "-followup"),
}
VOICES = {"stock": "prosody-vieneu-probe", "clone": "prosody-vieneu-clone-probe"}
WORD = re.compile(r"[^\W_]+")


@asynccontextmanager
async def lifespan(app: FastAPI):
    torch.set_num_threads(4)
    directory = ROOT / MODEL
    tokenizer = Wav2Vec2CTCTokenizer.from_pretrained(directory, local_files_only=True)
    extractor = Wav2Vec2FeatureExtractor.from_pretrained(directory, local_files_only=True)
    model, info = VietnameseCTC.from_pretrained(directory, local_files_only=True, output_loading_info=True)
    if any(info.values()):
        raise RuntimeError(f"Incomplete alignment checkpoint: {info}")
    model.eval()
    samples = {}
    for sentence, (text, _, _, suffix) in SENTENCES.items():
        for voice, folder in VOICES.items():
            path = ROOT / "tmp" / f"{folder}{suffix}" / "baseline.wav"
            signal, rate = sf.read(path)
            if signal.ndim != 1:
                raise RuntimeError(f"Demo fixture must be mono: {path}")
            words, greedy = align(model, extractor, tokenizer, signal, rate, text)
            expected = [word["word"] for word in words]
            if WORD.findall(greedy.casefold()) != expected:
                raise RuntimeError(f"Demo fixture transcript did not match: {voice}/{sentence}: {greedy}")
            samples[sentence, voice] = (path, signal, rate, words)
    del model
    app.state.samples = samples
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
HOST = "127.0.0.1:18807"


@app.middleware("http")
async def local_only(request: Request, call_next):
    if request.client is None or request.client.host != "127.0.0.1" or request.headers.get("host") != HOST:
        return JSONResponse({"detail": "Trang thử chỉ mở trên máy này."}, status_code=403)
    if request.method == "POST" and request.headers.get("origin") != f"http://{HOST}":
        return JSONResponse({"detail": "Yêu cầu không đến từ trang thử."}, status_code=403)
    if request.method == "POST":
        size = request.headers.get("content-length", "")
        if not size.isascii() or not size.isdecimal() or len(size) > 4 or int(size) > 1024:
            return JSONResponse({"detail": "Yêu cầu quá lớn hoặc thiếu độ dài."}, status_code=413)
    return await call_next(request)


class SampleRequest(BaseModel):
    sentence: Literal["journey", "idea"]
    voice: Literal["stock", "clone"]


class PitchRequest(SampleRequest):
    start: int = Field(ge=0, le=300, strict=True)
    end: int = Field(ge=0, le=300, strict=True)
    level: Literal[1, 2]


class PauseRequest(SampleRequest):
    position: int = Field(ge=0, le=300, strict=True)
    milliseconds: Literal[250, 500]


@app.get("/")
def page():
    return FileResponse(TEMPLATES, media_type="text/html")


@app.get("/sentences")
def sentences():
    return {
        key: {"text": text, "phrase": phrase, "pauseAt": text.index(anchor) + len(anchor)}
        for key, (text, phrase, anchor, _) in SENTENCES.items()
    }


@app.get("/original/{sentence}/{voice}")
def original(sentence: str, voice: str):
    sample = app.state.samples.get((sentence, voice))
    if sample is None:
        raise HTTPException(404, "Không tìm thấy mẫu.")
    return FileResponse(sample[0], media_type="audio/wav")


def wav_response(signal, rate, headers):
    output = BytesIO()
    sf.write(output, signal, rate, format="WAV", subtype="PCM_16")
    return Response(output.getvalue(), media_type="audio/wav", headers={
        **headers, "cache-control": "no-store",
    })


@app.post("/pitch")
def pitch(payload: PitchRequest):
    _, signal, rate, words = app.state.samples[payload.sentence, payload.voice]
    text = SENTENCES[payload.sentence][0]
    spans = list(WORD.finditer(text))
    start, end = payload.start, payload.end
    if not 0 <= start < end <= len(text):
        raise HTTPException(422, "Hãy bôi đen cụm cần nhấn.")
    chosen = [i for i, span in enumerate(spans) if span.start() < end and span.end() > start]
    if not chosen or spans[chosen[0]].start() < start or spans[chosen[-1]].end() > end:
        raise HTTPException(422, "Hãy chọn cả từ, ví dụ “rất thú vị”.")
    if len(chosen) == len(spans):
        raise HTTPException(422, "Hãy thử một cụm ngắn hơn cả câu.")

    first, last = words[chosen[0]]["start"], words[chosen[-1]]["end"]
    if not 0 <= first < last <= len(signal) / rate or last - first < 0.08:
        raise HTTPException(422, "Chưa có mốc đủ rõ cho cụm này.")
    try:
        edited = raised_pitch(signal, rate, first, last, pitch_step=payload.level)
    except ValueError as error:
        raise HTTPException(422, "Không tạo được bản nhấn cho vùng này.") from error
    edited_rms = rms(edited)
    if not np.isfinite(edited).all() or edited_rms == 0:
        raise HTTPException(422, "Không tạo được bản nhấn cho vùng này.")
    gain = min(rms(signal) / edited_rms, 0.98 / np.max(np.abs(edited)))
    return wav_response(edited * gain, rate, {
        "x-pitch-start": f"{first:.2f}", "x-pitch-end": f"{last:.2f}",
    })


@app.post("/pause")
def pause(payload: PauseRequest):
    _, signal, rate, words = app.state.samples[payload.sentence, payload.voice]
    spans = list(WORD.finditer(SENTENCES[payload.sentence][0]))
    index = next((i for i, (left, right) in enumerate(zip(spans, spans[1:]))
                  if left.end() <= payload.position <= right.start()), None)
    if index is None:
        raise HTTPException(422, "Hãy đặt con trỏ giữa hai từ để thêm khoảng nghỉ.")

    left = round(words[index]["end"] * rate)
    right = round(words[index + 1]["start"] * rate)
    half_window = round(0.006 * rate)
    if not 0 <= left < right <= len(signal) or right - left < 2 * half_window:
        raise HTTPException(422, "Chỗ này chưa có khoảng lặng rõ. Hãy chọn vị trí khác.")

    # CTC gives approximate word boundaries. Search for the quietest short
    # window within that gap before touching the waveform.
    candidates = range(left + half_window, right - half_window + 1, max(1, round(rate * 0.002)))
    cut = min(candidates, key=lambda point: rms(signal[point - half_window : point + half_window]))
    nearby = signal[max(0, left - round(0.12 * rate)) : min(len(signal), right + round(0.12 * rate))]
    if rms(signal[cut - half_window : cut + half_window]) > 0.2 * rms(nearby):
        raise HTTPException(422, "Chỗ này vẫn có tiếng nói. Hãy chọn vị trí khác.")

    increment = round(rate * payload.milliseconds / 1000)
    edited = np.concatenate((signal[:cut], np.zeros(increment), signal[cut:]))
    edge = round(0.003 * rate)
    ramp = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, edge))
    edited[cut - edge : cut] *= ramp[::-1]
    edited[cut + increment : cut + increment + edge] *= ramp
    return wav_response(edited, rate, {"x-pause-at": f"{cut / rate:.3f}", "x-pause-samples": str(increment)})
