"""Build a local blind listening page from two IndexTTS2 emotion probe runs."""

from __future__ import annotations

import argparse
from collections.abc import Iterable
from html import escape
import json
from pathlib import Path
from random import Random
from shutil import copyfile

import numpy as np
import soundfile as sf

from prosody_emotion_calibrate import HOLDOUT_TEXTS


EMOTIONS = {"default": "Mặc định", "happy": "Vui", "sad": "Buồn"}
REFERENCE_METHODS = {"fixed": "Preset Vui 1,0", "reference": "Mẫu audio cảm xúc"}
SENTENCE_IDS = ("meeting", "recording")
PAGE = """<!doctype html>
<html lang="vi"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>
* {{ box-sizing: border-box; }}
body {{ margin: 0; background: #f0f4f4; color: #152c31; font: 16px/1.55 system-ui, sans-serif; }}
main {{ width: min(780px, 100% - 32px); margin: 3rem auto; }}
h1 {{ margin-bottom: .5rem; line-height: 1.15; }}
section {{ margin-top: 1rem; padding: 1.3rem; background: white; border: 1px solid #d5e1df; border-radius: 14px; }}
h2 {{ margin-top: 0; font-size: 1.1rem; }}
blockquote {{ margin: 1rem 0; padding-left: .8rem; border-left: 3px solid #407d74; }}
.clip {{ display: flex; align-items: center; flex-wrap: wrap; gap: .65rem 1rem; margin: .75rem 0; }}
.clip strong {{ min-width: 4rem; }}
audio {{ width: min(340px, 100%); }}
summary {{ cursor: pointer; color: #235d55; }}
</style>
<main>
<h1>{title}</h1>
<p>{instructions}</p>
{groups}
<section aria-labelledby="reference-title">
<h2 id="reference-title">Giọng mẫu để đối chiếu</h2>
{references}
</section>
</main>
<script>
document.addEventListener('play', event => {{
  if (event.target.tagName !== 'AUDIO') return;
  for (const audio of document.querySelectorAll('audio')) {{
    if (audio !== event.target) audio.pause();
  }}
}}, true);
</script>
</html>
"""


def read_clip(path: Path) -> tuple[np.ndarray, int, float, float]:
    audio, rate = sf.read(path, dtype="float32")
    rms = float(np.sqrt(np.mean(np.square(audio, dtype=np.float64))))
    if not np.isfinite(rms) or rms <= 0:
        raise ValueError(f"Invalid audio in {path}")
    return audio, rate, rms, float(np.max(np.abs(audio)))


def common_rms_target(levels: Iterable[tuple[float, float]]) -> float:
    # Match whole-clip RMS with headroom for the largest peak after scaling.
    target = 10 ** (-23 / 20)
    peak_limit = 10 ** (-1 / 20)
    return min(target, min(peak_limit * rms / peak for rms, peak in levels))


def build_page(roots: list[Path], output: Path) -> None:
    reports = [json.loads((root / "report.json").read_text(encoding="utf-8")) for root in roots]
    experiment = reports[0]["experiment"]
    if any(report["experiment"] != experiment for report in reports):
        raise ValueError("Both reports must use the same experiment")
    if experiment == "emotion-reference":
        if reports[0]["emotion_reference"] != reports[1]["emotion_reference"]:
            raise ValueError("Both reports must use the same emotion reference and strength")
        sentence_ids = HOLDOUT_TEXTS
        labels = REFERENCE_METHODS
        title = "So sánh hai cách tạo giọng vui"
        instructions = (
            "Mỗi nhóm có cùng câu và cùng giọng mẫu. Hãy ghi bản nào nghe vui hơn, "
            "bản nào tự nhiên và giống giọng mẫu hơn. Có thể ghi “không rõ” nếu hai bản nghe gần như nhau."
        )
        metric_label = "method"
    elif experiment == "whole-sentence-listening":
        sentence_ids = SENTENCE_IDS
        labels = EMOTIONS
        title = "Nghe thử cảm xúc toàn câu"
        instructions = (
            "Mỗi nhóm có cùng câu và cùng giọng mẫu. Hãy nghe ba bản rồi ghi lại bản nào nghe vui, "
            "bản nào nghe buồn và bản nào giữ giọng, đọc rõ nhất. Bạn có thể ghi “không rõ” "
            "nếu hai bản nghe giống nhau. Nhãn được xáo riêng cho từng nhóm."
        )
        metric_label = "emotion"
    else:
        raise ValueError(f"Unsupported listening experiment: {experiment}")

    groups = []
    references = {}
    for voice, root, report in zip("AB", roots, reports, strict=True):
        references[voice] = Path(report["reference"]).resolve(strict=True)
        cases = {case["name"]: case for case in report["cases"]}
        for sentence_id in sentence_ids:
            clips = []
            for label in labels:
                name = f"{sentence_id}_{label}"
                case = cases[name]
                audio, rate, rms, peak = read_clip(root / "output" / f"{name}.wav")
                clips.append((label, case, audio, rate, rms, peak))
            if len({case["text"] for _, case, *_ in clips}) != 1:
                raise ValueError(f"Mismatched text for voice {voice}, sentence {sentence_id}")
            groups.append((voice, clips[0][1]["text"], clips))

    target_rms = common_rms_target((rms, peak) for _, _, clips in groups for *_, rms, peak in clips)
    clips_dir = output / "audio"
    clips_dir.mkdir(parents=True, exist_ok=True)
    reference_players = []
    for voice, reference in references.items():
        filename = f"reference-{voice.lower()}.wav"
        copyfile(reference, clips_dir / filename)
        reference_players.append(
            f'<div class="clip"><strong>Giọng {voice}</strong><audio controls preload="none" '
            f'aria-label="Giọng mẫu {voice}" src="audio/{filename}"></audio></div>'
        )
    rng = Random(4271)
    sections = []
    metrics = []
    for number, (voice, sentence, clips) in enumerate(groups, start=1):
        if experiment == "emotion-reference":
            # Give each method one first position per voice and per sentence.
            if number in (2, 3):
                clips.reverse()
        else:
            rng.shuffle(clips)
        players = []
        answers = []
        for slot, (label, case, audio, rate, rms, _) in enumerate(clips, start=1):
            filename = f"{number}-{slot}.wav"
            gain = target_rms / rms
            sf.write(clips_dir / filename, audio * gain, rate, subtype="PCM_16")
            players.append(
                f'<div class="clip"><strong>Bản {slot}</strong><audio controls preload="none" '
                f'aria-label="Nhóm {number}, bản {slot}" src="audio/{filename}"></audio></div>'
            )
            answers.append(f"Bản {slot} – {labels[label]}")
            metrics.append({"group": number, "voice": voice, "slot": slot, metric_label: label,
                            "gain_db": round(20 * np.log10(gain), 2), **case})
        sections.append(
            f'<section aria-labelledby="group-{number}">'
            f'<h2 id="group-{number}">Nhóm {number} · Giọng {voice}</h2>'
            f'<blockquote>{escape(sentence)}</blockquote>{"".join(players)}'
            f'<details><summary>Xem nhãn sau khi nghe</summary><p>{"<br>".join(answers)}</p></details>'
            '</section>'
        )

    (output / "index.html").write_text(
        PAGE.format(title=title, instructions=instructions, groups="\n".join(sections),
                    references="\n".join(reference_players)),
        encoding="utf-8",
    )
    (output.parent / f"{output.name}-metrics.json").write_text(
        json.dumps({"target_rms_dbfs": round(20 * np.log10(target_rms), 2), "cases": metrics},
                   ensure_ascii=False, indent=2), encoding="utf-8",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("roots", type=Path, nargs=2, help="Two probe roots in voice A, B order")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    build_page(args.roots, args.output)
