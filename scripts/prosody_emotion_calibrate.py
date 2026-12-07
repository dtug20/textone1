"""Fit a per-voice emotion profile from ratings of blinded IndexTTS2 clips."""

from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
from hashlib import sha256
from itertools import combinations
import json
from pathlib import Path
from statistics import median


CALIBRATION_TEXT = "Hôm nay chúng ta sẽ gặp lại nhau."
HOLDOUT_TEXTS = {
    "schedule": "Lịch làm việc sẽ được gửi vào chiều mai.",
    "document": "Tôi vừa đặt tài liệu lên bàn cạnh cửa sổ.",
}
FIXED_WEIGHTS = {"happy": 1.0, "sad": 0.8}
CANDIDATE_WEIGHTS = {
    "happy": (0.25, 0.50, 0.75, FIXED_WEIGHTS["happy"]),
    "sad": (0.25, 0.50, FIXED_WEIGHTS["sad"], 1.0),
}
EMOTION_INDEX = {"happy": 0, "sad": 2}
TARGET_LEVELS = {"light": 2, "medium": 3, "strong": 4}
LEVEL_BANDS = {"light": (1, 2), "medium": (2.5, 3.5), "strong": (4, 5)}
PERCEIVED_EMOTIONS = {*EMOTION_INDEX, "default", "unclear"}
MIN_RECOGNITION = 0.75
MIN_CLARITY = 0.75
MIN_SIMILARITY = 3


def emotion_vector(emotion: str, weight: float) -> list[float]:
    values = [0.0] * 8
    values[EMOTION_INDEX[emotion]] = weight
    return values


def calibration_cases() -> list[tuple[str, str, list[float]]]:
    return [
        (f"calibration_{emotion}_{round(weight * 100):03}",
         CALIBRATION_TEXT, emotion_vector(emotion, weight))
        for emotion, weights in CANDIDATE_WEIGHTS.items()
        for weight in weights
    ]


@dataclass(frozen=True)
class Candidate:
    weight: float
    intensity: float
    recognition: float
    clarity: float
    similarity: float

    @property
    def eligible(self) -> bool:
        return (
            self.recognition >= MIN_RECOGNITION
            and self.clarity >= MIN_CLARITY
            and self.similarity >= MIN_SIMILARITY
        )


def select_levels(candidates: list[Candidate]) -> dict[str, float]:
    eligible = sorted((item for item in candidates if item.eligible), key=lambda item: item.weight)
    best_levels = {}
    best_score = None
    for count in range(1, min(len(eligible), len(TARGET_LEVELS)) + 1):
        for clips in combinations(eligible, count):
            for levels in combinations(TARGET_LEVELS, count):
                matches = tuple(zip(levels, clips, strict=True))
                if any(not LEVEL_BANDS[level][0] <= clip.intensity <= LEVEL_BANDS[level][1]
                       for level, clip in matches):
                    continue
                score = (
                    -count,
                    sum(abs(clip.intensity - TARGET_LEVELS[level]) for level, clip in matches),
                    -sum(clip.similarity for clip in clips),
                    -sum(clip.recognition + clip.clarity for clip in clips),
                    sum(clip.weight for clip in clips),
                )
                if best_score is None or score < best_score:
                    best_score = score
                    best_levels = {level: clip.weight for level, clip in matches}
    return best_levels


def fit_profile(manifest: dict, responses: list[dict]) -> dict:
    if not responses:
        raise ValueError("Cần ít nhất một phiếu nghe đã hoàn thành.")
    clips = manifest["clips"]
    listeners = set()
    for response in responses:
        listener = response["listener"]
        if response["study"] != manifest["study"] or set(response["ratings"]) != clips.keys():
            raise ValueError("Phiếu nghe thiếu bản ghi hoặc thuộc bộ audio khác.")
        if not listener or listener in listeners:
            raise ValueError("Mỗi người nghe chỉ được gửi một phiếu cho bộ audio này.")
        listeners.add(listener)
        for rating in response["ratings"].values():
            if (rating["emotion"] not in PERCEIVED_EMOTIONS
                or type(rating["intensity"]) is not int or not 1 <= rating["intensity"] <= 5
                or type(rating["similarity"]) is not int or not 1 <= rating["similarity"] <= 5
                or type(rating["clear"]) is not bool):
                raise ValueError("Phiếu nghe chứa điểm ngoài thang đánh giá.")

    voices = {}
    for voice, reference_digest in manifest["reference_sha256"].items():
        emotions = {}
        for emotion in EMOTION_INDEX:
            candidates = []
            for clip_id, clip in clips.items():
                if clip["voice"] != voice or clip["emotion"] != emotion:
                    continue
                ratings = [response["ratings"][clip_id] for response in responses]
                recognized = [row["intensity"] for row in ratings if row["emotion"] == emotion]
                candidates.append(Candidate(
                    weight=clip["weight"],
                    intensity=median(recognized) if recognized else 0,
                    recognition=len(recognized) / len(ratings),
                    clarity=sum(row["clear"] for row in ratings) / len(ratings),
                    similarity=median(row["similarity"] for row in ratings),
                ))
            emotions[emotion] = {
                "levels": select_levels(candidates),
                "candidates": [asdict(candidate) for candidate in sorted(candidates, key=lambda item: item.weight)],
            }
        voices[voice] = {"reference_sha256": reference_digest, "emotions": emotions}
    return {"study": manifest["study"], "listeners": len(listeners), "voices": voices}


def holdout_cases(profile: dict, reference: Path) -> list[tuple[str, str, list[float]]]:
    reference_digest = sha256(reference.read_bytes()).hexdigest()
    try:
        voice = next(item for item in profile["voices"].values()
                     if item["reference_sha256"] == reference_digest)
    except StopIteration as exc:
        raise ValueError("Giọng mẫu này không có trong cấu hình đã hiệu chỉnh.") from exc

    cases = []
    for emotion, fixed in FIXED_WEIGHTS.items():
        weight = voice["emotions"][emotion]["levels"].get("medium")
        if weight is None or weight == fixed:
            continue
        if weight not in CANDIDATE_WEIGHTS[emotion]:
            raise ValueError(f"Trọng số đã chọn nằm ngoài tập hiệu chỉnh: {emotion}")
        for sentence_id, sentence in HOLDOUT_TEXTS.items():
            for mode, value in (("fixed", fixed), ("calibrated", weight)):
                cases.append((f"{sentence_id}_{emotion}_{mode}", sentence, emotion_vector(emotion, value)))
    return cases


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("ratings", type=Path, nargs="+")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    manifest = json.loads(args.manifest.read_text(encoding="utf-8"))
    responses = [json.loads(path.read_text(encoding="utf-8-sig")) for path in args.ratings]
    profile = fit_profile(manifest, responses)
    args.output.write_text(json.dumps(profile, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
