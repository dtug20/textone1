"""Align known Vietnamese text to existing WAVs and build a local listening test."""

from __future__ import annotations

import argparse
import html
import json
import random
import re
import sys
import time
import unicodedata
from math import gcd
from pathlib import Path

import numpy as np
import parselmouth
import soundfile as sf
import torch
from scipy.signal import resample_poly
from torch import nn
from transformers import Wav2Vec2CTCTokenizer, Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from services.prosody.pitch import raised_pitch, rms

MODEL = Path("tmp/prosody-aligner-vi")
REVISION = "50a30dadb3ec98a0d4cdb1eb1ea315aff538f7c2"
OUTPUT = Path("tmp/prosody-model-probe/local-pitch")
CASES = [
    ("a", Path("tmp/prosody-indextts-validation"), "middle_happy", ("hành trình", "hai người bạn")),
    ("b", Path("tmp/prosody-indextts-followup"), "journey_plain", ("bắt đầu", "rất thú vị")),
]
GENTLE_CASES = [
    ("a", Path("tmp/prosody-piper-gentle"), "tickets", ("đặt vé sớm",), "Piper · VAIS-1000"),
    ("b", Path("tmp/prosody-piper-gentle"), "idea", ("rất mới",), "Piper · VAIS-1000"),
    ("c", Path("tmp/prosody-vieneu-clone-probe"), "baseline", ("rất thú vị",), "VieNeu · giọng clone"),
    ("d", Path("tmp/prosody-vieneu-clone-probe-followup"), "baseline", ("ý tưởng rất hay",), "VieNeu · giọng clone"),
]


class VietnameseCTC(Wav2Vec2ForCTC):
    """The published checkpoint has three feature blocks before its CTC head."""

    def __init__(self, config):
        super().__init__(config)
        width = config.hidden_size
        self.feature_transform = nn.Sequential()
        for number in range(1, 4):
            self.feature_transform.add_module(f"linear{number}", nn.Linear(width, width))
            self.feature_transform.add_module(f"bn{number}", nn.BatchNorm1d(width))
            self.feature_transform.add_module(f"activation{number}", nn.LeakyReLU())

    def frame_logits(self, samples):
        features = self.wav2vec2(samples).last_hidden_state[0]
        return self.lm_head(self.feature_transform(features))


def ctc_path(scores: np.ndarray, tokens: list[int], blank: int) -> np.ndarray:
    """Find the highest scoring path through the known transcript and CTC blanks."""
    labels = np.full(2 * len(tokens) + 1, blank, dtype=np.int32)
    labels[1::2] = tokens
    can_skip = np.zeros(len(labels), dtype=bool)
    can_skip[2:] = (labels[2:] != blank) & (labels[2:] != labels[:-2])
    back = np.zeros((len(scores), len(labels)), dtype=np.int8)
    states = np.arange(len(labels))
    previous = np.full(len(labels), -np.inf)
    previous[0] = 0.0
    for frame, row in enumerate(scores):
        prev_one = np.r_[-np.inf, previous[:-1]]
        prev_two = np.r_[-np.inf, -np.inf, previous[:-2]]
        choices = np.stack([previous, prev_one, np.where(can_skip, prev_two, -np.inf)])
        back[frame] = choices.argmax(axis=0)
        previous = choices[back[frame], states] + row[labels]
    state = len(labels) - 2 + int(previous[-1] >= previous[-2])
    if not np.isfinite(previous[state]):
        raise ValueError("Transcript cannot be aligned to this clip")
    path = np.empty(len(scores), dtype=np.int32)
    for frame in range(len(scores) - 1, -1, -1):
        path[frame] = state
        state -= back[frame, state]
    return path


def align(model, extractor, tokenizer, signal, sample_rate, text):
    words = re.findall(r"[^\W_]+", unicodedata.normalize("NFC", text.casefold()))
    transcript = tokenizer.word_delimiter_token.join(words)
    ids = tokenizer.convert_tokens_to_ids(list(transcript))
    if not ids or tokenizer.unk_token_id in ids:
        raise ValueError("Transcript contains unsupported characters")
    divisor = gcd(sample_rate, 16000)
    mono = resample_poly(signal, 16000 // divisor, sample_rate // divisor)
    samples = extractor(mono, sampling_rate=16000, return_tensors="pt").input_values
    with torch.inference_mode():
        logits = model.frame_logits(samples)
        greedy = tokenizer.decode(logits.argmax(dim=-1))
        scores = logits.log_softmax(dim=-1).cpu().numpy()
    path = ctc_path(scores, ids, model.config.pad_token_id)
    frame_seconds = model.config.inputs_to_logits_ratio / 16000
    labels = np.full(len(scores), model.config.pad_token_id)
    active = path % 2 == 1
    labels[active] = np.asarray(ids)[path[active] // 2]
    words_with_times = []
    offset = 0
    for word in words:
        frames = np.flatnonzero((2 * offset + 1 <= path) & (path < 2 * (offset + len(word))))
        score_frames = frames[active[frames]]
        words_with_times.append({
            "word": word,
            "start": float(frames[0] * frame_seconds),
            "end": float((frames[-1] + 1) * frame_seconds),
            "mean_token_probability": float(np.exp(scores[score_frames, labels[score_frames]]).mean()),
        })
        offset += len(word) + 1
    return words_with_times, greedy


def phrase_occurrences(words, phrase):
    parts = phrase.split()
    return [
        (words[i]["start"], words[i + len(parts) - 1]["end"])
        for i in range(len(words) - len(parts) + 1)
        if [word["word"] for word in words[i : i + len(parts)]] == parts
    ]


def pitch_contour(signal, sample_rate):
    return parselmouth.Sound(signal, sampling_frequency=sample_rate).to_pitch(
        time_step=0.01, pitch_floor=75, pitch_ceiling=550,
    )


def measured_pitch_delta(before, after, sample_rate, start, end):
    plain, edited = pitch_contour(before, sample_rate), pitch_contour(after, sample_rate)
    a, b = plain.selected_array["frequency"], edited.selected_array["frequency"]
    mask = (plain.xs() >= start) & (plain.xs() < end) & (a > 0) & (b > 0)
    return round(float(np.median(12 * np.log2(b[mask] / a[mask]))), 2) if mask.any() else None


def write_page(results, output_dir, compare_strength):
    groups = []
    for case in results:
        title = html.escape(case["text"])
        items = []
        for name, item in sorted(case["clips"].items()):
            label = html.escape(item["label"])
            items.append(
                f'<li><strong>Bản {name}</strong><audio controls preload="none" src="{case["id"]}-{name}.wav"></audio>'
                f'<details><summary>Xem cách chỉnh</summary>{label}</details></li>'
            )
        phrases = " / ".join(html.escape(region["phrase"]) for region in case["regions"])
        voice = f" · {html.escape(case['voice'])}" if case.get("voice") else ""
        groups.append(f"<section><h2>{case['id'].upper()}. {title}</h2><p>Cụm cần nghe · {phrases}{voice}</p><ol>{''.join(items)}</ol></section>")
    page = """<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nghe thử điểm nhấn trong câu</title><style>
body{font:16px/1.55 system-ui,sans-serif;background:#f4f8f7;color:#16342f;margin:32px auto;padding:0 18px;max-width:780px}
h1{font-size:1.6rem}h2{font-size:1.18rem}
section{background:#fff;border:1px solid #d3e2df;border-radius:12px;padding:12px 20px;margin:22px 0}
ol{list-style:none;padding:0}li+li{border-top:1px solid #e0e9e7;margin-top:12px;padding-top:12px}
audio{display:block;width:100%;margin:4px 0 8px}summary{cursor:pointer}
</style></head><body><h1>Nghe thử điểm nhấn trong câu</h1>"""
    directions = (
        "Với mỗi câu, chọn bản có điểm nhấn rõ mà vẫn tự nhiên. Bạn cũng có thể chọn “không rõ khác biệt”. Chú ý nếu có chữ nghe gằn hoặc sai dấu."
        if compare_strength else
        "Nghe từng bản, đoán cụm nào nổi bật hơn và lưu ý nếu có tiếng vỡ hoặc sai dấu."
    )
    instructions = f"<p>{directions} Mở “Xem cách chỉnh” sau khi nghe để đối chiếu.</p>"
    (output_dir / "index.html").write_text(page + instructions + "".join(groups) + "</body></html>", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--compare-strength", action="store_true", help="Compare 0, +1 and +2 semitones")
    mode.add_argument("--gentle-strength", action="store_true", help="Compare 0, +0.5 and +1 on higher-pitched voices")
    args = parser.parse_args()
    output_dir = OUTPUT / "strength" if args.compare_strength else OUTPUT
    strength_steps = (1, 2) if args.compare_strength else ()
    cases = [(*case, None) for case in CASES]
    if args.gentle_strength:
        output_dir = OUTPUT / "gentle"
        strength_steps = (0.5, 1)
        cases = GENTLE_CASES
    torch.set_num_threads(4)
    output_dir.mkdir(parents=True, exist_ok=True)
    tokenizer = Wav2Vec2CTCTokenizer.from_pretrained(MODEL, local_files_only=True)
    extractor = Wav2Vec2FeatureExtractor.from_pretrained(MODEL, local_files_only=True)
    model, info = VietnameseCTC.from_pretrained(MODEL, local_files_only=True, output_loading_info=True)
    if any(info.values()):
        raise ValueError(f"Checkpoint did not load completely: {info}")
    model.eval()
    results = []
    repeat_check = None
    rng = random.Random(20261202)
    for case_id, root, name, targets, voice in cases:
        if args.compare_strength:
            targets = (targets[0] if case_id == "a" else targets[-1],)
        metadata = json.loads((root / "report.json").read_text(encoding="utf-8"))
        text = next(row["text"] for row in metadata["cases"] if row["name"] == name)
        source = root / "output" / f"{name}.wav"
        if voice and not source.exists():
            source = root / f"{name}.wav"
        signal, rate = sf.read(source)
        if signal.ndim != 1:
            raise ValueError("This probe expects mono speech")
        started = time.perf_counter()
        words, greedy = align(model, extractor, tokenizer, signal, rate, text)
        result = {"id": case_id, "text": text, "source": source.as_posix(), "greedy_ctc": greedy,
                  "alignment_seconds": round(time.perf_counter() - started, 3), "words": words, "regions": []}
        if voice:
            result["voice"] = voice
            contour = pitch_contour(signal, rate)
            frequency = contour.selected_array["frequency"]
            voiced = frequency > 0
            result["source_median_f0_hz"] = round(float(np.median(frequency[voiced])), 1)
        versions = [("Bản gốc", signal, None)]
        for phrase in targets:
            matches = phrase_occurrences(words, phrase)
            if len(matches) != 1:
                raise ValueError(f"Expected unique probe phrase: {phrase}")
            start, end = matches[0]
            first, last = round(start * rate), round(end * rate)
            if strength_steps:
                measured = {}
                for step in strength_steps:
                    pitched = raised_pitch(signal, rate, start, end, pitch_step=step)
                    measured[step] = measured_pitch_delta(signal, pitched, rate, start, end)
                    step_label = str(step).replace(".", ",")
                    versions.append((f"Nâng tối đa {step_label} bán âm ở “{phrase}”", pitched, (first, last)))
                region = {"phrase": phrase, "start": start, "end": end, "measured_pitch_by_setting": measured}
                if voice:
                    selected = frequency[voiced & (contour.xs() >= start) & (contour.xs() < end)]
                    region["source_p10_f0_hz"], region["source_p90_f0_hz"] = (
                        round(float(value), 1) for value in np.percentile(selected, [10, 90])
                    )
                result["regions"].append(region)
                continue
            gain = signal.copy()
            gain[first:last] *= 1 + (10 ** (1.5 / 20) - 1) * np.minimum(
                1, np.minimum(np.arange(last - first), np.arange(last - first)[::-1]) / (0.02 * rate),
            )
            pitched = raised_pitch(signal, rate, start, end)
            result["regions"].append({
                "phrase": phrase, "start": start, "end": end,
                "median_pitch_change_semitones": measured_pitch_delta(signal, pitched, rate, start, end),
            })
            versions.extend([
                (f"Tăng âm lượng cụm “{phrase}” thêm 1,5 dB", gain, (first, last)),
                (f"Chỉnh cao độ cụm “{phrase}” tối đa 2 bán âm", pitched, (first, last)),
            ])
        rng.shuffle(versions)
        target_rms = min(rms(samples) for _, samples, _ in versions)
        target_rms *= min(1.0, 0.97 / max(
            float(np.max(np.abs(samples))) * target_rms / rms(samples) for _, samples, _ in versions
        ))
        result["clips"] = {}
        for letter, (label, samples, region) in zip("ABCDE"[:len(versions)], versions, strict=True):
            if region:
                first, last = region
                assert np.array_equal(signal[:first], samples[:first])
                assert np.array_equal(signal[last:], samples[last:])
            equalized = samples * (target_rms / rms(samples))
            output = output_dir / f"{case_id}-{letter}.wav"
            sf.write(output, equalized, rate, subtype="PCM_16")
            saved, saved_rate = sf.read(output)
            assert saved_rate == rate and len(saved) == len(signal)
            _, decoded = align(model, extractor, tokenizer, saved, rate, text)
            result["clips"][letter] = {"label": label, "rms_dbfs": round(20 * np.log10(rms(saved)), 3),
                                       "greedy_ctc": decoded, "same_ctc_decoding": decoded == greedy}
        results.append(result)

        if case_id == "b" and not strength_steps:
            gap = np.zeros(round(0.3 * rate))
            repeated = np.concatenate([signal, gap, signal])
            repeated_words, repeated_greedy = align(model, extractor, tokenizer, repeated, rate, f"{text} {text}")
            phrase = targets[-1]
            first, second = phrase_occurrences(repeated_words, phrase)
            expected_offset = (len(signal) + len(gap)) / rate
            assert np.allclose(np.subtract(second, first), expected_offset, atol=0.04, rtol=0)
            corrected = raised_pitch(repeated, rate, *second)
            assert np.array_equal(repeated[:round(second[0] * rate)], corrected[:round(second[0] * rate)])
            repeat_check = {"phrase": phrase, "first": first, "second": second,
                            "expected_offset": expected_offset, "greedy_ctc": repeated_greedy}

    (output_dir / "report.json").write_text(
        json.dumps({"aligner_revision": REVISION, "cases": results, "repeated_phrase": repeat_check},
                   ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    write_page(results, output_dir, bool(strength_steps))
    print(output_dir / "index.html")


if __name__ == "__main__":
    main()
