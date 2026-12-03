"""Small same-origin browser UI for local prosody listening tests only."""

from html import escape


def render_demo(token: str) -> str:
    safe_token = escape(token, quote=True)
    return f"""<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Thử nhấn giọng local · TexTone</title>
<style>
:root{{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#17212e;background:#f3f6f8}}
*{{box-sizing:border-box}}body{{margin:0;padding:24px}}main{{max-width:760px;margin:0 auto}}
h1{{font-size:1.65rem;margin:0 0 8px}}p{{line-height:1.5;color:#566477}}.note{{background:#e8f4f2;padding:12px 16px;border-radius:12px}}
.card{{background:white;border:1px solid #d9e2e6;border-radius:16px;padding:20px;margin:18px 0;box-shadow:0 4px 16px #17212e08}}
label{{display:block;font-weight:600;margin:16px 0 6px}}input,select,textarea,button{{font:inherit}}
textarea,input[type=text],select{{width:100%;border:1px solid #c7d4da;border-radius:9px;padding:10px;background:white;color:#17212e}}
textarea{{min-height:96px;resize:vertical}}audio{{width:100%;margin-top:8px}}button{{border:0;border-radius:9px;padding:10px 15px;background:#176f79;color:white;cursor:pointer}}
button:disabled{{opacity:.55;cursor:wait}}.row{{display:flex;gap:12px;align-items:center;flex-wrap:wrap}}.row>*{{flex:1}}
.row button{{flex:none}}small{{color:#64748b}}#status{{min-height:28px;margin-top:12px}}a{{color:#176f79}}
</style></head><body><main>
<h1>Thử nhấn từ/cụm trên local</h1>
<p class="note">Đây là bản nghe thử xử lý WAV, chưa phải trang tạo giọng đầy đủ của web. Audio giữ nguyên câu; chỉ vùng bạn chọn được tăng âm lượng nhẹ.</p>
<section class="card"><h2>1. Chọn audio gốc</h2>
<div class="row"><button id="sample" type="button">Dùng mẫu có sẵn</button><input id="file" type="file" accept=".wav,audio/wav"></div>
<small>WAV tối đa 30 giây, 3 MB. Nếu nạp WAV khác, hãy sửa văn bản bên dưới cho đúng lời nói.</small>
<audio id="original" controls aria-label="Âm thanh gốc"></audio></section>
<section class="card"><h2>2. Chọn cụm cần nhấn</h2>
<label for="text">Văn bản được đọc</label><textarea id="text" maxlength="300">Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.</textarea>
<small>Bôi đen từ/cụm trong ô văn bản để điền nhanh, hoặc gõ trực tiếp vào ô bên dưới.</small>
<label for="phrase">Cụm cần nhấn (xuất hiện một lần)</label><input id="phrase" type="text" value="rất thú vị" maxlength="100">
<div class="row"><div><label for="language">Ngôn ngữ</label><select id="language"><option value="vi">Tiếng Việt</option><option value="en">English</option></select></div>
<div><label for="gain">Mức nhấn</label><select id="gain"><option value="0.75">Nhẹ · +0,75 dB</option><option value="1.5" selected>Vừa · +1,5 dB</option><option value="2.5">Mạnh · +2,5 dB</option></select></div></div>
<button id="run" type="button" style="margin-top:18px">Tạo bản đã nhấn</button><div id="status" role="status" aria-live="polite"></div>
<audio id="edited" controls aria-label="Âm thanh đã nhấn"></audio>
<p><a id="download" hidden download="tex-tone-nhan-giong.wav">Tải WAV đã chỉnh</a></p></section>
</main><script>
const token = "{safe_token}";
let sourceFile = null, originalUrl = null, editedUrl = null;
const el = id => document.getElementById(id);
function status(message) {{ el('status').textContent = message; }}
function showOriginal(blob) {{
  if (originalUrl) URL.revokeObjectURL(originalUrl);
  originalUrl = URL.createObjectURL(blob); el('original').src = originalUrl;
  sourceFile = blob; status('Đã tải audio gốc.');
}}
async function loadSample() {{
  const response = await fetch('/demo/sample.wav');
  if (!response.ok) throw new Error('Không tìm thấy WAV mẫu trên máy. Hãy chọn tệp WAV.');
  showOriginal(await response.blob());
}}
el('sample').addEventListener('click', () => loadSample().catch(e => status(e.message)));
el('file').addEventListener('change', event => {{
  const file = event.target.files?.[0]; if (file) showOriginal(file);
}});
el('text').addEventListener('select', event => {{
  const input = event.target, selected = input.value.slice(input.selectionStart, input.selectionEnd).trim();
  if (selected) el('phrase').value = selected;
}});
function fileToBase64(file) {{
  return new Promise((resolve, reject) => {{
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('Không đọc được WAV.'));
    reader.readAsDataURL(file);
  }});
}}
el('run').addEventListener('click', async () => {{
  const button = el('run'); button.disabled = true; status('Đang căn chỉnh và tạo bản nhấn...');
  try {{
    if (!sourceFile) throw new Error('Hãy chọn audio gốc trước.');
    if (sourceFile.size > 3000000) throw new Error('WAV vượt quá 3 MB.');
    const response = await fetch('/demo/emphasize', {{
      method: 'POST', headers: {{'Content-Type':'application/json','X-Demo-Token':token}},
      body: JSON.stringify({{audioBase64: await fileToBase64(sourceFile), text: el('text').value,
        phrase: el('phrase').value.trim(), language: el('language').value, gainDb: Number(el('gain').value)}}),
    }});
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || 'Không tạo được bản nhấn.');
    const bytes = Uint8Array.from(atob(data.audioBase64), c => c.charCodeAt(0));
    if (editedUrl) URL.revokeObjectURL(editedUrl);
    editedUrl = URL.createObjectURL(new Blob([bytes], {{type:'audio/wav'}}));
    el('edited').src = editedUrl; el('download').href = editedUrl; el('download').hidden = false;
    status(`Đã nhấn vùng ${{data.alignedStart}}–${{data.alignedEnd}} giây. Hãy nghe đối chiếu với bản gốc.`);
  }} catch (error) {{ status(error.message || String(error)); }}
  finally {{ button.disabled = false; }}
}});
loadSample().catch(e => status(e.message));
</script></body></html>"""
