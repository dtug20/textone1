import { PUBLIC_PIPELINE_WS, pipelinePermission } from './sessions/pipeline-endpoint.js';

const DEFAULT_SERVER = 'https://textone.id.vn';
const $ = (id) => document.getElementById(id);

const saved = await chrome.storage.session.get(['server', 'token', 'volume', 'cloneVoice', 'state', 'pipelineUrl']);
// Session storage is wiped when the extension reloads; keep the short-lived
// session code until it expires so a reload does not require pasting it again.
const { savedSession } = await chrome.storage.local.get('savedSession');
if (!saved.token && savedSession?.token && savedSession.expires > Date.now()) {
  Object.assign(saved, {
    server: saved.server || savedSession.server,
    token: savedSession.token,
    pipelineUrl: saved.pipelineUrl || savedSession.pipelineUrl,
    cloneVoice: saved.cloneVoice ?? savedSession.cloneVoice,
  });
}

const server = saved.server?.startsWith('https://') || (saved.token && saved.server?.startsWith('http://localhost:'))
  ? saved.server
  : DEFAULT_SERVER;

if (saved.token) $('token').value = saved.token;
if ($('clone-voice')) $('clone-voice').checked = Boolean(saved.cloneVoice);
if (saved.volume !== undefined) $('volume').value = saved.volume;

const tokenExpiry = (token) => {
  try { return Number(JSON.parse(atob(token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/'))).expires) || 0; }
  catch { return 0; }
};

let lastState = saved.state;
let starting = false;

function showError(message) {
  $('error').textContent = message || '';
  $('error').hidden = !message;
}

function updateConnection() {
  const info = $('session-info');
  $('setup').href = `${server}/realtime`;
  const raw = $('token').value.trim();
  if (!raw) {
    info.hidden = true;
    info.classList.remove('expired');
    return;
  }
  try {
    const payload = raw.split('.')[0];
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    if (claims.cloneVoice !== undefined && saved.cloneVoice === undefined && $('clone-voice')) {
      $('clone-voice').checked = Boolean(claims.cloneVoice);
    }
    if (claims.expires <= Date.now()) {
      info.textContent = 'Mã phiên đã hết hạn. Hãy tạo mã mới.';
      info.classList.add('expired');
      info.hidden = false;
      return;
    }
    const languages = { en: 'Anh', vi: 'Việt' };
    const pair = claims.mode === 'dub'
      ? `${languages[claims.source] || claims.source} → ${languages[claims.target] || claims.target}`
      : `Chép lời · ${languages[claims.source] || claims.source}`;
    info.textContent = `${pair} · hết hạn ${new Date(claims.expires).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
    info.classList.remove('expired');
    info.hidden = false;
  } catch {
    info.textContent = 'Mã phiên không hợp lệ.';
    info.classList.add('expired');
    info.hidden = false;
  }
}

function render(state = {}) {
  lastState = state;
  const active = Boolean(state.active);
  const stages = {
    preparing: 'Đang kết nối…',
    buffering: 'Đang chuẩn bị bản dịch…',
    synthesizing: 'Đang tạo giọng đọc…',
    playing: 'Đang thuyết minh',
    prepared: 'Đã tạm dừng',
    listening: 'Đang nghe và dịch…',
  };

  $('badge').classList.toggle('live', active);
  $('indicator').classList.toggle('active', active);
  $('badge-text').textContent = starting ? 'Đang kết nối' : active ? 'Đang chạy' : 'Sẵn sàng';

  const statusText = starting
    ? 'Đang lấy mẫu giọng và kết nối…'
    : active
      ? (stages[state.stage] || 'Đang chạy')
      : '';
  $('status').textContent = statusText;
  $('status').hidden = !statusText;

  $('start').disabled = starting || active;
  $('stop').disabled = !active && !starting;
  $('token').disabled = active;

  const hasText = Boolean(state.translatedText || state.text);
  $('results-card').hidden = !hasText;
  $('translation').textContent = state.translatedText || state.text || '';
  $('transcript').textContent = state.translatedText && state.text && state.text !== state.translatedText ? state.text : '';
  $('transcript').hidden = !$('transcript').textContent;
  $('export').disabled = !state.segments?.length;

  const clonedLabel = state.timings?.clonedVoice || '';
  $('voice-tag').textContent = clonedLabel;
  $('voice-tag').hidden = !clonedLabel;

  showError([state.error, state.saveError].filter(Boolean).join(' · '));
}

updateConnection();
render(lastState);
$('volume-value').textContent = `${Math.round(Number($('volume').value) * 100)}%`;
$('token').addEventListener('input', updateConnection);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.state) render(changes.state.newValue);
});

$('volume').oninput = async () => {
  try {
    const volume = Number($('volume').value);
    $('volume-value').textContent = `${Math.round(volume * 100)}%`;
    await chrome.storage.session.set({ volume });
    if (lastState?.active) await chrome.runtime.sendMessage({ target: 'background', type: 'volume', volume });
  } catch { /* Ignore if background is idle. */ }
};

if ($('clone-voice')) {
  $('clone-voice').onchange = async () => {
    try {
      const cloneVoice = Boolean($('clone-voice').checked);
      saved.cloneVoice = cloneVoice;
      await chrome.storage.session.set({ cloneVoice });
      if (lastState?.active) await chrome.runtime.sendMessage({ target: 'background', type: 'clone-voice', cloneVoice });
    } catch { /* Ignore if background is idle. */ }
  };
}

$('start').onclick = async () => {
  starting = true;
  render(lastState);
  try {
    if (!server.startsWith('https://') && !server.startsWith('http://localhost:')) {
      throw new Error('Dùng HTTPS hoặc localhost.');
    }
    const token = $('token').value.trim();
    if (!token) throw new Error('Dán mã phiên từ trang Realtime trước khi bắt đầu.');
    const expiry = tokenExpiry(token);
    if (expiry && expiry <= Date.now()) {
      throw new Error('Mã phiên đã hết hạn. Bấm Tạo phiên ↗ để lấy mã mới.');
    }
    const rawPipelineUrl = saved.pipelineUrl || '';
    const pipelineUrl = server.startsWith('https://') && rawPipelineUrl.startsWith('ws://') ? '' : rawPipelineUrl;
    const cloneVoice = Boolean($('clone-voice')?.checked);
    const requiredOrigins = [...new Set([
      `${server}/*`,
      pipelinePermission(pipelineUrl || PUBLIC_PIPELINE_WS),
    ])];
    const hasAccess = await chrome.permissions.contains({ origins: requiredOrigins });
    if (!hasAccess) {
      const granted = await chrome.permissions.request({ origins: requiredOrigins });
      if (!granted) throw new Error('Chưa cấp quyền kết nối máy chủ.');
    }
    await chrome.storage.session.set({ server, token, pipelineUrl, cloneVoice });
    if (expiry > Date.now()) {
      await chrome.storage.local.set({
        savedSession: { server, token, pipelineUrl, volume: Number($('volume').value), cloneVoice, expires: expiry },
      });
    }
    const result = await chrome.runtime.sendMessage({
      target: 'background',
      type: 'start',
      server,
      token,
      pipelineUrl,
      volume: Number($('volume').value),
      cloneVoice,
    });
    if (result?.error) throw new Error(result.error);
    starting = false;
    render((await chrome.storage.session.get('state')).state);
  } catch (error) {
    starting = false;
    render(lastState);
    showError(error?.message || 'Không thể bắt đầu phiên.');
  }
};

$('stop').onclick = async () => {
  try {
    const result = await chrome.runtime.sendMessage({ target: 'background', type: 'stop' });
    starting = false;
    if (result?.error) showError(result.error);
  } catch (error) {
    starting = false;
    showError(error?.message || 'Không thể dừng phiên.');
  }
};

$('export').onclick = async () => {
  try {
    const { state } = await chrome.storage.session.get('state');
    const text = (state?.segments || [])
      .map((segment) => (segment.text === segment.translatedText ? segment.text : `${segment.text}\n${segment.translatedText}`))
      .join('\n\n');
    if (!text) return;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'textone-transcript.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    showError(error?.message || 'Không thể xuất tệp.');
  }
};
