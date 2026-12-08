"""Build a local listening page for the controlled prosody model probe."""

from __future__ import annotations

import html
import json
import shutil
from pathlib import Path


ROOT = Path("tmp/prosody-model-probe").resolve(strict=True)
REPORT = json.loads((ROOT / "report.json").read_text(encoding="utf-8"))
LABELS = {
    "baseline": "Bản thường",
    "comma": "Thêm dấu phẩy trước ‘rất thú vị’",
    "exclamation": "Dấu chấm than cuối câu",
    "global_expression": "Tăng biểu cảm cho cả câu",
    "tag_happy": "Thẻ [vui vẻ] — lỗi: model đọc thành lời",
}


VIE_LABELS = {
    "baseline": "Bản thường",
    "comma": "Thêm dấu phẩy trước ‘rất thú vị’",
    "cue_laugh": "Thẻ [cười] — gây sai lời sau thẻ",
    "cue_happy": "Thẻ [vui vẻ] — bị đọc thành lời",
}
FOLLOWUP_LABELS = {
    "baseline": "Bản thường: ‘Bạn vừa đưa ra một ý tưởng rất hay.’",
    "comma": "Thêm dấu phẩy trước ‘rất hay’",
}


def card(case: dict, *, prefix: str = "", labels: dict = LABELS) -> str:
    name = html.escape(case["name"])
    label = html.escape(labels[case["name"]])
    transcript = html.escape(case.get("asr_transcript", ""))
    focus = case.get("focus_estimate")
    timing = f"Cụm cuối: {focus['start']:.2f}–{focus['end']:.2f} giây (Whisper ước lượng)" if focus else "Không căn được cụm cuối"
    return f"""<article class="card"><h2>{label}</h2>
      <audio controls preload="none" src="/{prefix}{name}.wav"></audio>
      <p><strong>Văn bản đưa vào:</strong> {html.escape(case['text'])}</p>
      <p class="small">Whisper nghe được: {transcript}</p>
      <p class="small">{html.escape(timing)} · Toàn câu: {case['duration_s']:.2f} giây</p>
    </article>"""


order = ["baseline", "comma", "exclamation", "global_expression", "tag_happy"]
cases = {case["name"]: case for case in REPORT["cases"]}
cards = "\n".join(card(cases[name]) for name in order)
vieneu_sections = []
for subfolder, title in (
    ("prosody-vieneu-probe", "VieNeu: giọng có sẵn Adam"),
    ("prosody-vieneu-clone-probe", "VieNeu: giọng clone từ WAV mẫu công khai"),
):
    source = ROOT.parent / subfolder
    report = json.loads((source / "report.json").read_text(encoding="utf-8"))
    destination = ROOT / subfolder
    destination.mkdir(exist_ok=True)
    by_name = {case["name"]: case for case in report["cases"]}
    for name in by_name:
        shutil.copyfile(source / f"{name}.wav", destination / f"{name}.wav")
    section_cards = "\n".join(card(by_name[name], prefix=f"{subfolder}/", labels=VIE_LABELS)
                              for name in ("baseline", "comma", "cue_laugh", "cue_happy"))
    vieneu_sections.append(f"<h2 class='section-title'>{html.escape(title)}</h2>{section_cards}")
vieneu_html = "\n".join(vieneu_sections)
followup_sections = []
for subfolder, title in (
    ("prosody-model-probe-followup", "Viterbox: câu thứ hai"),
    ("prosody-vieneu-probe-followup", "VieNeu giọng có sẵn: câu thứ hai"),
    ("prosody-vieneu-clone-probe-followup", "VieNeu giọng clone: câu thứ hai"),
):
    source = ROOT.parent / subfolder
    report = json.loads((source / "report.json").read_text(encoding="utf-8"))
    destination = ROOT / subfolder
    destination.mkdir(exist_ok=True)
    by_name = {case["name"]: case for case in report["cases"]}
    for name in by_name:
        shutil.copyfile(source / f"{name}.wav", destination / f"{name}.wav")
    section_cards = "\n".join(card(by_name[name], prefix=f"{subfolder}/", labels=FOLLOWUP_LABELS)
                              for name in ("baseline", "comma"))
    followup_sections.append(f"<h3>{html.escape(title)}</h3>{section_cards}")
followup_html = "\n".join(followup_sections)
index_source = ROOT.parent / "prosody-indextts-probe"
index_report = json.loads((index_source / "report.json").read_text(encoding="utf-8"))
index_destination = ROOT / "prosody-indextts-probe"
index_destination.mkdir(exist_ok=True)
index_labels = {
    "journey_plain": "Câu 1 · IndexTTS2 bình thường",
    "journey_happy": "Câu 1 · IndexTTS2 cảm xúc vui toàn câu",
    "idea_plain": "Câu 2 · IndexTTS2 bình thường",
    "idea_happy": "Câu 2 · IndexTTS2 cảm xúc vui toàn câu",
}
index_cards = []
for case in index_report["cases"]:
    name = case["name"]
    shutil.copyfile(index_source / "output" / f"{name}.wav", index_destination / f"{name}.wav")
    transcript = html.escape(case.get("asr_transcript", "Chưa có bản chép lời kiểm tra"))
    index_cards.append(f"""<article class="card"><h2>{html.escape(index_labels[name])}</h2>
    <audio controls preload="none" src="/prosody-indextts-probe/{name}.wav"></audio>
    <p><strong>Câu gốc:</strong> {html.escape(case['text'])}</p>
    <p class="small">Whisper chép: {transcript} · Thời lượng: {case['seconds']:.2f} giây · Tạo: {case['generation_seconds']:.2f} giây</p>
    </article>""")
index_html = "\n".join(index_cards)
followup_source = ROOT.parent / "prosody-indextts-followup"
followup_report = json.loads((followup_source / "report.json").read_text(encoding="utf-8"))
followup_destination = ROOT / "prosody-indextts-followup"
followup_destination.mkdir(exist_ok=True)
for source_file in (followup_source / "output").glob("*.wav"):
    shutil.copyfile(source_file, followup_destination / source_file.name)
followup_labels = {
    "journey_plain": "Cả câu · bình thường",
    "journey_happy_strong": "Cả câu · vui mức 1,0",
    "journey_surprised": "Cả câu · ngạc nhiên mức 1,0",
    "split_plain": "Tách cụm · cả hai đoạn bình thường",
    "split_surprised": "Tách cụm · chỉ ‘rất thú vị’ có cảm xúc ngạc nhiên",
    "focus_plain": "Nghe riêng cụm · bình thường",
    "focus_surprised": "Nghe riêng cụm · ngạc nhiên mức 1,0",
}
followup_by_name = {case["name"]: case for case in followup_report["cases"]}
followup_cards = []
for name in followup_labels:
    case = followup_by_name[name]
    transcript = html.escape(case.get("asr_transcript", "Chưa kiểm tra chép lời"))
    followup_cards.append(f"""<article class="card"><h2>{html.escape(followup_labels[name])}</h2>
      <audio controls preload="none" src="/prosody-indextts-followup/{name}.wav"></audio>
      <p class="small">Whisper chép: {transcript} · Thời lượng: {case['seconds']:.2f} giây</p>
    </article>""")
followup_index_html = "\n".join(followup_cards)
validation_source = ROOT.parent / "prosody-indextts-validation"
validation_report = json.loads((validation_source / "report.json").read_text(encoding="utf-8"))
validation_destination = ROOT / "prosody-indextts-validation"
validation_destination.mkdir(exist_ok=True)
validation_labels = {
    "middle_plain": "Câu mới, cụm ở giữa · bản thường",
    "middle_happy": "Câu mới, cụm ở giữa · vui toàn câu mức 1,0",
    "idea_plain": "Câu thứ hai · bản thường",
    "idea_happy": "Câu thứ hai · vui toàn câu mức 1,0",
}
validation_cards = []
for case in validation_report["cases"]:
    name = case["name"]
    shutil.copyfile(validation_source / "output" / f"{name}.wav", validation_destination / f"{name}.wav")
    transcript = html.escape(case.get("asr_transcript", "Chưa kiểm tra chép lời"))
    validation_cards.append(f"""<article class="card"><h2>{html.escape(validation_labels[name])}</h2>
      <audio controls preload="none" src="/prosody-indextts-validation/{name}.wav"></audio>
      <p><strong>Câu gốc:</strong> {html.escape(case['text'])}</p>
      <p class="small">Whisper chép: {transcript} · Thời lượng: {case['seconds']:.2f} giây</p>
    </article>""")
validation_html = "\n".join(validation_cards)
validation_page = f"""<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Nghe thử IndexTTS2 · giọng mẫu thứ hai</title>
<style>body{{font:16px/1.5 system-ui,sans-serif;color:#18313a;background:#f3f7f8;max-width:760px;margin:32px auto;padding:0 18px}}
.card{{background:white;border:1px solid #d6e0e2;border-radius:14px;padding:18px;margin:15px 0}}
h1{{font-size:1.5rem}}h2{{font-size:1.05rem;margin:0 0 12px}}audio{{width:100%}}p{{margin:10px 0 0}}.small{{font-size:.9rem;color:#48646a}}</style></head><body>
<h1>Nghe thử giọng mẫu thứ hai</h1>
<p>Hai câu dưới đây có bản thường và bản vui toàn câu. Hãy nghe theo từng cặp. Ở bản thường đầu tiên, Whisper tự động chép “Cuốn” thành “Quấn”; bạn có thể nghe trực tiếp để kiểm tra.</p>
{validation_html}
</body></html>"""
(validation_destination / "index.html").write_text(validation_page, encoding="utf-8")
page = f"""<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>So sánh ngữ điệu TTS</title>
<style>body{{font:16px/1.5 system-ui,sans-serif;color:#18313a;background:#f3f7f8;max-width:850px;margin:32px auto;padding:0 18px}}
.card{{background:white;border:1px solid #d6e0e2;border-radius:14px;padding:18px;margin:15px 0}}
h1{{font-size:1.6rem}}h2{{font-size:1.1rem;margin:0 0 12px}}.section-title{{font-size:1.35rem;margin-top:36px}}audio{{width:100%}}p{{margin:10px 0 0}}.small{{font-size:.9rem;color:#48646a}}
.note{{background:#e8f2f0;padding:14px;border-radius:10px}}</style></head><body>
<h1>Nghe thử cách model đổi ngữ điệu</h1>
<p class="note">Trong từng nhóm, hãy nghe bản thường rồi bản thêm dấu phẩy. Viterbox và VieNeu clone dùng cùng tệp giọng mẫu công khai; giọng có sẵn Adam của VieNeu là một giọng khác. Đây là bản thử kỹ thuật, chưa phải tính năng điều khiển cảm xúc theo từng cụm.</p>
<h2 class="section-title" id="indextts-followup">Bản thử tiếp: cảm xúc mạnh và chỉ áp lên cụm</h2>
<p class="note">Hãy so sánh ba bản <strong>cả câu</strong>, rồi hai bản <strong>tách cụm</strong>. Cặp tách cụm giữ nguyên đoạn trước; chỉ cách đọc “rất thú vị” thay đổi. Cách ghép có thể làm nhịp nói gượng, nên cần nghe cả độ rõ điểm nhấn lẫn độ tự nhiên. Hai tệp cuối cho nghe riêng cụm. Whisper chép sai một clip ngắn; bản chép tự động không thay thế việc nghe.</p>
{followup_index_html}
<h2 class="section-title" id="indextts-validation">Kiểm tra thêm: tạo nguyên câu với giọng mẫu thứ hai</h2>
<p class="note">Hai cặp dưới dùng cùng một WAV mẫu công khai dài 3,64 giây và seed 42. Hãy nghe bản thường trước bản vui. Đây là điều khiển cảm xúc của cả câu; cụm “rất thú vị” ở giữa câu đầu chưa được điều khiển riêng. Whisper nghe “Cuốn” thành “Quấn” trong bản thường đầu tiên, nên hãy chú ý độ rõ của từ đó và chất giọng khi nghe.</p>
{validation_html}
<h2 class="section-title" id="indextts">IndexTTS2 tiếng Việt: điều khiển cảm xúc bằng model</h2>
<p class="note">Hai câu dưới đây dùng cùng WAV tham chiếu công khai như Viterbox. Trong mỗi cặp, seed là 42; bản “vui” dùng vector cảm xúc 0,65 cho <strong>cả câu</strong>. Hãy nghe xem cảm xúc có rõ hơn mà vẫn giữ đúng lời và giống giọng không. Model chưa nhận đánh dấu riêng cụm “rất thú vị” hoặc “rất hay”.</p>
{index_html}
<h2 class="section-title">Viterbox: giọng clone</h2>
{cards}
{vieneu_html}
<h2 class="section-title">Câu thử thứ hai: dấu phẩy có lặp lại hiệu ứng không?</h2>
<p>“Bạn vừa đưa ra một ý tưởng rất hay.” Đối chiếu bản thường và bản thêm dấu phẩy của từng giọng.</p>
{followup_html}
<p class="small">Thời gian của từ do Whisper ước lượng; đánh giá cảm xúc và độ tự nhiên cần người nghe.</p>
</body></html>"""
(ROOT / "index.html").write_text(page, encoding="utf-8")
print(ROOT / "index.html")
