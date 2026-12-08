"""Prepare a local rating page and a separate answer key for the calibration run."""

from __future__ import annotations

import argparse
from hashlib import sha256
from html import escape
import json
from pathlib import Path
from random import Random
from shutil import copyfile

import soundfile as sf

from prosody_emotion_calibrate import EMOTION_INDEX, CALIBRATION_TEXT, calibration_cases
from prosody_emotion_listen import common_rms_target, read_clip


def build(roots: list[Path], output: Path) -> None:
    clips = {}
    samples = {}
    references = {}
    rng = Random(5206)
    for voice, root in zip("AB", roots, strict=True):
        report = json.loads((root / "report.json").read_text(encoding="utf-8"))
        if report["experiment"] != "emotion-calibration":
            raise ValueError(f"Unexpected report in {root}")
        references[voice] = Path(report["reference"]).resolve(strict=True)
        recorded = {case["name"]: case for case in report["cases"]}
        cases = calibration_cases()
        rng.shuffle(cases)
        for number, (name, text, vector) in enumerate(cases, start=1):
            if recorded[name]["text"] != text or recorded[name]["emotion_vector"] != vector:
                raise ValueError(f"Unexpected content or weight for {voice}/{name}")
            emotion = next(emotion for emotion, index in EMOTION_INDEX.items() if vector[index])
            path = root / "output" / f"{name}.wav"
            clip_id = f"{voice}{number:02}"
            clips[clip_id] = {"voice": voice, "emotion": emotion, "weight": vector[EMOTION_INDEX[emotion]],
                              "wav_sha256": sha256(path.read_bytes()).hexdigest()}
            samples[clip_id] = read_clip(path)

    references_sha256 = {voice: sha256(path.read_bytes()).hexdigest() for voice, path in references.items()}
    if len(set(references_sha256.values())) != len(references):
        raise ValueError("The calibration requires two distinct reference WAVs")
    manifest = {"reference_sha256": references_sha256, "clips": clips}
    study = sha256(json.dumps(manifest, sort_keys=True).encode()).hexdigest()[:16]
    manifest["study"] = study
    audio_path = output / "audio"
    audio_path.mkdir(parents=True, exist_ok=True)
    rms_target = common_rms_target((rms, peak) for _, _, rms, peak in samples.values())
    for clip_id, (audio, rate, rms, _) in samples.items():
        sf.write(audio_path / f"{clip_id}.wav", audio * (rms_target / rms), rate, subtype="PCM_16")
    for voice, reference in references.items():
        copyfile(reference, audio_path / f"reference-{voice}.wav")
    template = Path(__file__).with_name("prosody_emotion_calibration.html").read_text(encoding="utf-8")
    page = (template.replace("{{STUDY}}", study).replace("{{TEXT}}", escape(CALIBRATION_TEXT))
            .replace("{{CLIPS}}", json.dumps(list(clips))))
    (output / "index.html").write_text(page, encoding="utf-8")
    (output.parent / f"{output.name}-manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("roots", type=Path, nargs=2)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    build(args.roots, args.output)
