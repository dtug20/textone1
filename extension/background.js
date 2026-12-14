import { controlSource } from './content/source-control.js';
import { collectYouTubeCaptions } from './content/youtube-captions.js';
import { debugLog, devSink, isDevInstall } from './lib/debug-log.js';

const DEFAULT_SERVER = 'https://textone.id.vn';

let starting = false;
let operation = 0;
let sourceTabId = null;
let sourceMode = null;

function normalizeServerOrigin(raw) {
  try {
    const parsed = new URL(String(raw || DEFAULT_SERVER));
    if (parsed.protocol === 'https:' && parsed.hostname === 'www.textone.id.vn') {
      return DEFAULT_SERVER;
    }
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return parsed.origin;
    }
  } catch { /* Fall back to default public server. */ }
  return DEFAULT_SERVER;
}

function youtubeId(url) {
  try {
    const parsed = new URL(url);
    const value = parsed.hostname === 'youtu.be' ? parsed.pathname.slice(1) : parsed.hostname.endsWith('youtube.com') && parsed.pathname === '/watch' ? parsed.searchParams.get('v') : '';
    return /^[A-Za-z0-9_-]{11}$/.test(value || '') ? value : '';
  } catch { return ''; }
}

async function source(tabId, action, data = {}) {
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: controlSource, args: [action, data] });
  if (result?.error) throw new Error(result.error);
  return result || {};
}

function sessionLanguages(token) {
  try {
    const encoded = token.split('.')[0].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(encoded));
    return { source: claims.source, target: claims.target, mode: claims.mode, cloneVoice: Boolean(claims.cloneVoice), expires: claims.expires };
  } catch { return {}; }
}

async function captions(tabId, token) {
  const languages = sessionLanguages(token);
  if (languages.mode !== 'dub' || !languages.source || !languages.target) {
    await debugLog('captions:skipped', { reason: 'Mã phiên không ở chế độ thuyết minh', mode: languages.mode, source: languages.source, target: languages.target });
    return null;
  }
  const started = Date.now();
  let result;
  try {
    [{ result }] = await chrome.scripting.executeScript({
      target: { tabId }, world: 'MAIN', func: collectYouTubeCaptions,
      args: [languages.source, languages.target],
    });
  } catch (error) {
    await debugLog('captions:inject-failed', { error: error.message });
    return null;
  }
  await debugLog('captions:collected', {
    ms: Date.now() - started, cues: result?.cues?.length || 0, reason: result?.reason || '',
    sourceLabel: result?.sourceLabel || '', duration: result?.duration, trace: result?.trace || [],
    first: result?.cues?.slice(0, 3).map(cue => ({ start: cue.start, duration: cue.duration, text: cue.text, translatedText: cue.translatedText, needsTranslation: cue.needsTranslation })) || [],
  });
  return result?.cues?.length ? result : null;
}

async function sendToOffscreen(payload, { retry = false } = {}) {
  for (let attempt = 0; attempt < (retry ? 10 : 1); attempt++) {
    try {
      return await chrome.runtime.sendMessage({ ...payload, target: 'offscreen' });
    } catch (error) {
      if (!retry || !/receiving end does not exist|message port closed/i.test(String(error?.message || ''))) {
        throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 60));
    }
  }
  return { ok: false };
}

async function startSession(message) {
  if (starting) throw new Error('Đang khởi động phiên.');
  starting = true;
  const currentOperation = ++operation;
  try {
    const [tab] = message.tabId ? [await chrome.tabs.get(message.tabId)] : await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:/.test(tab.url || '')) throw new Error('Mở tab YouTube hoặc trang có âm thanh trước.');
    const server = normalizeServerOrigin(message.server);
    const languages = sessionLanguages(message.token);
    if (languages.expires && languages.expires <= Date.now()) throw new Error('Mã phiên đã hết hạn. Tạo mã mới tại textone.id.vn/realtime rồi dán lại vào đây.');
    const cloneVoice = Boolean(message.cloneVoice ?? languages.cloneVoice);
    await debugLog('session:start', { tabId: tab.id, url: tab.url, server, mode: languages.mode, source: languages.source, target: languages.target, cloneVoice, expiresInSeconds: languages.expires ? Math.round((languages.expires - Date.now()) / 1000) : null });
    let createdOffscreen = false;
    if (!await chrome.offscreen.hasDocument()) {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['USER_MEDIA', 'AUDIO_PLAYBACK'],
        justification: 'Capture tab audio and play translated narration while popup is closed.',
      });
      createdOffscreen = true;
    }
    await sendToOffscreen({ type: 'stop' }, { retry: createdOffscreen }).catch(() => {});
    sourceTabId = tab.id;
    const startTab = async (sourceLabel = 'Âm thanh tab') => {
      sourceMode = 'tab';
      await debugLog('session:tab-fallback', { reason: sourceLabel });
      const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id });
      if (currentOperation !== operation) return { ok: true };
      const result = await chrome.runtime.sendMessage({ ...message, server, cloneVoice, target: 'offscreen', input: 'tab', streamId, position: 0, sourceLabel });
      await debugLog('session:tab-started', { error: result?.error || '' });
      if (!result?.error) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/live-timeline.js'] });
      return result;
    };
    const videoId = youtubeId(tab.url || '');
    if (!videoId) return startTab();
    const captionData = await captions(tab.id, message.token).catch(async (error) => { await debugLog('captions:error', { error: error.message }); return null; });
    if (!captionData) return startTab('Âm thanh tab · YouTube không có phụ đề dịch phù hợp');
    sourceMode = 'youtube';
    // Capture a clean reference sample of the video's speaker BEFORE attaching
    // and pausing the player, so sentence #1 already uses the real cloned voice.
    let voiceSample = '';
    let sampleStreamId = '';
    if (cloneVoice) {
      const preStreamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }).catch(() => '');
      if (preStreamId) {
        const sampled = await sendToOffscreen({ type: 'sample-voice', streamId: preStreamId, volume: message.volume }, { retry: createdOffscreen }).catch(() => ({}));
        voiceSample = sampled?.voiceSample || '';
      }
      if (currentOperation !== operation) return { ok: true };
    }
    // A session that ended on a pipeline error leaves the player attached;
    // release it so a new Start does not fail with "Phiên cũ chưa dừng".
    await source(tab.id, 'detach').catch(() => {});
    const attached = await source(tab.id, 'attach', { readAhead: true, volume: message.volume });
    await debugLog('captions:attached', { time: attached.time, duration: attached.duration, paused: attached.paused, hasVoiceSample: Boolean(voiceSample) });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/native-playback-content.js'] });
    if (cloneVoice && !voiceSample) {
      sampleStreamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }).catch(() => '');
    }
    // A session that was just stopped keeps its server lease for a moment;
    // retry briefly instead of dropping to the slower tab-audio path.
    let result;
    for (let attempt = 1; attempt <= 4; attempt++) {
      result = await chrome.runtime.sendMessage({ ...message, server, cloneVoice, voiceSample, streamId: sampleStreamId, target: 'offscreen', input: 'captions', videoId, captions: captionData.cues, duration: captionData.duration, position: attached.time || 0, sourceLabel: captionData.sourceLabel });
      if (!result?.error || !/đang bận|busy/i.test(result.error) || attempt === 4 || currentOperation !== operation) break;
      await debugLog('captions:pipeline-busy', { attempt });
      await new Promise(resolve => setTimeout(resolve, 2500));
    }
    if (result?.error && /hết hạn|bị thay thế|hết hạn mức/i.test(result.error)) {
      // Tab audio uses the same session; falling back cannot succeed.
      await debugLog('captions:pipeline-failed', { error: result.error, fallback: false });
      throw new Error(result.error);
    }
    if (result?.error) {
      await debugLog('captions:pipeline-failed', { error: result.error });
      await chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
      await source(tab.id, 'detach', { resume: true }).catch(() => {});
      sourceMode = null;
      return startTab(`Âm thanh tab · pipeline phụ đề lỗi: ${result.error}`);
    }
    await debugLog('captions:pipeline-started', { cues: captionData.cues.length });
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content/native-ahead.js'] });
    return result;
  } catch (error) {
    await debugLog('session:error', { error: error.message });
    if (await chrome.offscreen.hasDocument()) await chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
    if (sourceTabId && sourceMode === 'youtube') await source(sourceTabId, 'detach').catch(() => {});
    sourceTabId = null; sourceMode = null;
    throw error;
  } finally { starting = false; }
}

async function stopSession() {
  operation++;
  if (await chrome.offscreen.hasDocument()) await chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
  const tabId = sourceTabId; const mode = sourceMode;
  sourceTabId = null; sourceMode = null;
  if (tabId && mode === 'youtube') await source(tabId, 'detach').catch(() => {});
  chrome.action.setBadgeText({ text: '' }).catch(() => {});
  return { ok: true };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !message || message.target !== 'background') return;
  if (message.type === 'state') {
    chrome.storage.session.set({ state: message.state }).catch(() => {});
    chrome.action.setBadgeText({ text: message.state?.active ? 'LIVE' : '' }).catch(() => {});
    reply({ ok: true });
    return;
  }
  if (message.type === 'debug-log') {
    void debugLog(String(message.event || 'offscreen'), message.data || {});
    reply({ ok: true });
    return;
  }
  (async () => {
    if (message.type === 'live-timeline') {
      if (sender.tab?.id !== sourceTabId) throw new Error('Tab không thuộc phiên.');
      if (!await chrome.offscreen.hasDocument()) return { inactive: true };
      return chrome.runtime.sendMessage({ target: 'offscreen', type: 'live-timeline', timeline: message.timeline }).catch(() => ({ inactive: true }));
    }
    if (message.type === 'native-next') {
      if (sender.tab?.id !== sourceTabId || sourceMode !== 'youtube') return { active: false };
      if (!await chrome.offscreen.hasDocument()) return { active: false };
      return chrome.runtime.sendMessage({ target: 'offscreen', type: 'next' }).catch(() => ({ active: false }));
    }
    if (message.type === 'native-status') {
      if (sender.tab?.id !== sourceTabId || sourceMode !== 'youtube') return { ok: false };
      const { state = {} } = await chrome.storage.session.get('state');
      const next = { ...state, ...message, active: state.active !== false };
      delete next.target; delete next.type;
      if (message.error || message.stage === 'prepared') await debugLog('player:status', { stage: message.stage, error: message.error || '' });
      if (await chrome.offscreen.hasDocument()) await chrome.runtime.sendMessage({ target: 'offscreen', type: 'native-status', status: next }).catch(() => {});
      await chrome.storage.session.set({ state: next });
      return { ok: true };
    }
    if (message.type === 'volume') {
      if (sourceMode === 'youtube' && sourceTabId) return chrome.tabs.sendMessage(sourceTabId, { target: 'native', type: 'volume', volume: message.volume }).catch(() => ({ ok: false }));
      if (await chrome.offscreen.hasDocument()) return chrome.runtime.sendMessage({ target: 'offscreen', type: 'volume', volume: message.volume }).catch(() => ({ ok: false }));
      return { ok: true };
    }
    if (message.type === 'clone-voice') {
      const cloneVoice = Boolean(message.cloneVoice);
      const streamId = cloneVoice && sourceMode === 'youtube' && sourceTabId
        ? await chrome.tabCapture.getMediaStreamId({ targetTabId: sourceTabId }).catch(() => '')
        : '';
      if (await chrome.offscreen.hasDocument()) {
        return chrome.runtime.sendMessage({ target: 'offscreen', type: 'clone-voice', cloneVoice, streamId }).catch(() => ({ ok: false }));
      }
      return { ok: true };
    }
    if (message.type === 'sync-session-token') {
      const token = String(message.token || '').trim();
      const server = normalizeServerOrigin(message.server);
      const languages = sessionLanguages(token);
      if (token && languages.expires && languages.expires > Date.now()) {
        await chrome.storage.session.set({ server, token, cloneVoice: Boolean(languages.cloneVoice) });
        await chrome.storage.local.set({ savedSession: { server, token, pipelineUrl: '', volume: 0.2, cloneVoice: Boolean(languages.cloneVoice), expires: languages.expires } });
        await debugLog('session:auto-synced', { server, mode: languages.mode, source: languages.source, target: languages.target, cloneVoice: Boolean(languages.cloneVoice), expiresInSeconds: Math.round((languages.expires - Date.now()) / 1000) });
      }
      return { ok: true };
    }
    if (message.type === 'stop') return stopSession();
    if (message.type !== 'start') throw new Error('Yêu cầu không hợp lệ.');
    return startSession(message);
  })().then(reply).catch((error) => reply({ error: error.message }));
  return true;
});

chrome.tabs.onRemoved.addListener((id) => {
  if (id === sourceTabId) {
    sourceTabId = null;
    sourceMode = null;
    chrome.action.setBadgeText({ text: '' }).catch(() => {});
    void chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
  }
});

// Optional local dev bridge: disabled by default so unpacked and store installs
// never spam localhost:18810 connection errors. Enable via
// `chrome.storage.local.set({ devBridgeEnabled: true })` during local debugging.
if (isDevInstall() && chrome.storage?.local) {
  chrome.storage.local.get('devBridgeEnabled').then(({ devBridgeEnabled }) => {
    if (devBridgeEnabled !== true) return;
    let loadedVersion = null;
    let polling = false;
    const runCommand = async (command) => {
      if (command.token) {
        const expires = sessionLanguages(command.token).expires || Date.now() + 15 * 60 * 1000;
        await chrome.storage.local.set({ savedSession: { server: normalizeServerOrigin(command.server), token: command.token, pipelineUrl: '', volume: 0.2, expires } });
      }
      const { savedSession } = await chrome.storage.local.get('savedSession');
      if (command.type === 'stop') return stopSession();
      if (command.type === 'collect') {
        const tabs = await chrome.tabs.query({ url: ['https://www.youtube.com/watch*', 'https://m.youtube.com/watch*'] });
        const tab = tabs.find(item => item.active) || tabs[0];
        if (!tab) return { error: 'Không có tab YouTube đang mở.' };
        const claims = btoa(JSON.stringify({ mode: 'dub', source: command.source || 'en', target: command.target || 'vi' })).replace(/=+$/, '');
        const data = await captions(tab.id, `${claims}.dev`);
        if (data) await debugLog('dev:cues', { url: tab.url, duration: data.duration, cues: data.cues });
        return data ? { ok: true } : { error: 'Không lấy được phụ đề' };
      }
      if (command.type !== 'start') return { error: 'Unknown command' };
      if (!savedSession?.token || savedSession.expires <= Date.now()) return { error: 'Chưa có mã phiên còn hạn. Dán mã vào popup và bấm Bắt đầu một lần.' };
      const tabs = await chrome.tabs.query({ url: ['https://www.youtube.com/watch*', 'https://m.youtube.com/watch*'] });
      const tab = tabs.find(item => item.active) || tabs[0];
      if (!tab) return { error: 'Không có tab YouTube đang mở.' };
      if (command.reloadTab) {
        await chrome.tabs.reload(tab.id);
        await new Promise(resolve => {
          const done = (id, info) => { if (id === tab.id && info.status === 'complete') { chrome.tabs.onUpdated.removeListener(done); resolve(); } };
          chrome.tabs.onUpdated.addListener(done);
          setTimeout(() => { chrome.tabs.onUpdated.removeListener(done); resolve(); }, 20000);
        });
        await new Promise(resolve => setTimeout(resolve, command.settleMs ?? 4000));
      }
      await stopSession().catch(() => {});
      return startSession({ type: 'start', server: savedSession.server, token: savedSession.token, pipelineUrl: savedSession.pipelineUrl || '', volume: savedSession.volume ?? 0.2, cloneVoice: Boolean(command.cloneVoice ?? savedSession.cloneVoice), tabId: tab.id });
    };
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        await chrome.runtime.getPlatformInfo();
        const response = await fetch(`${devSink}/state`, { cache: 'no-store' });
        if (!response.ok) return;
        const state = await response.json();
        if (loadedVersion === null) loadedVersion = state.version;
        else if (state.version !== loadedVersion) {
          await debugLog('dev:reload', { from: loadedVersion, to: state.version });
          chrome.runtime.reload();
          return;
        }
        const { devHandled } = await chrome.storage.local.get('devHandled');
        if (state.command?.id && state.command.id !== devHandled) {
          await chrome.storage.local.set({ devHandled: state.command.id });
          await debugLog('dev:command', { id: state.command.id, type: state.command.type, withToken: Boolean(state.command.token) });
          const result = await runCommand(state.command).catch(error => ({ error: error.message }));
          await debugLog('dev:command-result', { id: state.command.id, result: result?.error ? { error: result.error } : { ok: true } });
        }
      } catch { /* Dev server is not running. */ } finally { polling = false; }
    };
    setInterval(poll, 1500);
    void poll();
  }).catch(() => {});
}
