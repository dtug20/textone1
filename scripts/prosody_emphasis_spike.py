"""Make a local emphasis candidate from a manually timed speech region.

This is an audio experiment, not word alignment or a web TTS backend. The
operator must identify the intended word/phrase boundaries in seconds first.
The default uses a smooth gain envelope and preserves the entire timing. Time
stretching is an explicit experimental option and can damage voiced syllables.

Example:
  python scripts/prosody_emphasis_spike.py --input input.wav \
    --output tmp/prosody-spike/emphasis.wav --start 0.7 --end 1.3
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import soundfile as sf


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def rms(samples: np.ndarray) -> float:
    if samples.size == 0:
        return 0.0
    values = samples.astype(np.float64)
    return float(np.sqrt(np.mean(values * values)))


def crossfade(left: np.ndarray, right: np.ndarray, count: int) -> np.ndarray:
    count = min(count, len(left), len(right))
    if count < 2:
        return np.concatenate((left, right), axis=0)
    weight = np.linspace(0.0, 1.0, count, dtype=np.float32)[:, None]
    middle = left[-count:] * (1.0 - weight) + right[:count] * weight
    return np.concatenate((left[:-count], middle, right[count:]), axis=0)


def emphasize_region(
    samples: np.ndarray,
    sample_rate: int,
    start_seconds: float,
    end_seconds: float,
    tempo: float,
    gain_db: float,
    fade_ms: float,
) -> tuple[np.ndarray, dict[str, float]]:
    """Return a new WAV signal and measurements for one manual time region."""
    if samples.ndim != 2 or samples.shape[1] < 1:
        raise ValueError("Expected audio shaped (frames, channels)")
    if not np.isfinite(samples).all():
        raise ValueError("Input audio contains non-finite samples")
    if not (0.5 <= tempo <= 1.0):
        raise ValueError("tempo must be between 0.5 and 1.0")
    if not (0.0 <= gain_db <= 6.0):
        raise ValueError("gain_db must be between 0 and 6")
    if not (0.0 <= fade_ms <= 50.0):
        raise ValueError("fade_ms must be between 0 and 50")
    if not (0 <= start_seconds < end_seconds <= len(samples) / sample_rate):
        raise ValueError("Time region must be inside the input audio")

    start = round(start_seconds * sample_rate)
    end = round(end_seconds * sample_rate)
    if end - start < 1024:
        raise ValueError("Time region is too short for this experiment")

    selected = samples[start:end]
    if tempo == 1.0:
        # A pure level candidate keeps the original pitch, timing and phase.
        stretched = selected.copy()
    else:
        import librosa

        # Time-stretch each channel separately; this is a research candidate
        # and may produce phase artifacts on short voiced syllables.
        stretched_channels = [
            librosa.effects.time_stretch(selected[:, channel], rate=tempo)
            for channel in range(samples.shape[1])
        ]
        stretched = np.stack(stretched_channels, axis=1).astype(np.float32)
    # Phase-vocoder stretching can lower the segment RMS. Match its original
    # RMS before applying the requested relative gain, so +dB really means a
    # measured increase rather than only multiplying an already quieter signal.
    original_rms = rms(selected)
    stretched_rms = rms(stretched)
    relative_gain = 10.0 ** (gain_db / 20.0)
    if original_rms > 1e-6 and stretched_rms > 1e-6:
        relative_gain *= original_rms / stretched_rms
    stretched *= np.float32(relative_gain)

    fade = round(fade_ms * sample_rate / 1000)
    if tempo == 1.0:
        # A gain envelope changes no sample position. Splicing with crossfade
        # here would unnecessarily shorten the utterance by two fade windows.
        output = samples.copy()
        envelope = np.full(len(selected), relative_gain, dtype=np.float32)
        fade = min(fade, len(selected) // 2)
        if fade >= 2:
            ramp = np.linspace(1.0, relative_gain, fade, dtype=np.float32)
            envelope[:fade] = ramp
            envelope[-fade:] = ramp[::-1]
        output[start:end] = selected * envelope[:, None]
    else:
        output = crossfade(samples[:start], stretched, fade)
        output = crossfade(output, samples[end:], fade)

    # Scale only when necessary to prevent integer WAV clipping. The scale is
    # reported because it also changes the original parts of the utterance.
    peak = float(np.max(np.abs(output)))
    scale = min(1.0, 0.98 / peak) if peak else 1.0
    output = output * np.float32(scale)
    measurements = {
        "input_region_seconds": len(selected) / sample_rate,
        "stretched_region_seconds": len(stretched) / sample_rate,
        "output_seconds": len(output) / sample_rate,
        "input_region_rms": rms(selected),
        "processed_region_rms": rms(stretched),
        "processed_region_rms_db_change": 20.0 * np.log10(max(rms(stretched), 1e-12) / max(original_rms, 1e-12)),
        "peak_before_safety_scale": peak,
        "safety_scale": scale,
    }
    return output, measurements


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--start", type=float, required=True, help="Region start in seconds")
    parser.add_argument("--end", type=float, required=True, help="Region end in seconds")
    parser.add_argument("--tempo", type=float, default=1.0, help="1.0 preserves timing; <1 is experimental and may distort speech")
    parser.add_argument("--gain-db", type=float, default=1.5, help="0–6 dB on the selected region")
    parser.add_argument("--fade-ms", type=float, default=15.0, help="0–50 ms at each join")
    args = parser.parse_args()

    source = args.input.resolve(strict=True)
    target = args.output.resolve()
    if source == target:
        parser.error("--output must differ from --input")
    audio, sample_rate = sf.read(source, dtype="float32", always_2d=True)
    result, measurements = emphasize_region(
        audio, sample_rate, args.start, args.end, args.tempo, args.gain_db, args.fade_ms
    )
    target.parent.mkdir(parents=True, exist_ok=True)
    sf.write(target, result, sample_rate, subtype="PCM_16")
    report = {
        "status": "time-region-experiment-only",
        "input": str(source),
        "input_sha256": sha256(source),
        "output": str(target),
        "output_sha256": sha256(target),
        "sample_rate": sample_rate,
        "channels": audio.shape[1],
        "manual_region_seconds": [args.start, args.end],
        "tempo": args.tempo,
        "gain_db": args.gain_db,
        "fade_ms": args.fade_ms,
        "measurements": measurements,
    }
    manifest = target.with_suffix(".json")
    manifest.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
