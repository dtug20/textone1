import { PipelineSession } from './sessions/pipeline-session.js';
import { AheadSession } from './sessions/ahead-session.js';
import { encodeWav } from './audio/audio.js';

let pipelineSession = null;

async function stop() {
  if (pipelineSession) { const old = pipelineSession; pipelineSession = null; await old.stop(); }
}

async function start(message) {
  await stop();
  pipelineSession = ['youtube', 'captions'].includes(message.input) ? new AheadSession(message) : new PipelineSession(message);
  try { await pipelineSession.start(); } catch (error) { await stop(); throw error; }
}

async function captureVoiceSample(streamId, volume = 0.2) {
  if (!streamId || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined') {
    return { voiceSample: '' };
  }
  let stream = null;
  let context = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } },
      video: false,
    });
    context = new AudioContext({ sampleRate: 16000 });
    const source = context.createMediaStreamSource(stream);
    const monitor = context.createGain();
    monitor.gain.value = Number.isFinite(volume) ? volume : 0.2;
    source.connect(monitor).connect(context.destination);

    const collected = [];
    let totalSamples = 0;
    const targetSamples = 16000 * 3.8;
    const minSamples = 16000 * 1.0;

    await new Promise((resolve) => {
      let sawSpeech = false;
      const maxTimer = setTimeout(resolve, 6500);
      // If the tab is paused or completely silent, exit quickly so startup does not stall.
      const silentTimer = setTimeout(() => { if (!sawSpeech) resolve(); }, 1800);
      const processor = context.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        let sumSq = 0;
        for (let i = 0; i < input.length; i++) sumSq += input[i] * input[i];
        const rms = Math.sqrt(sumSq / input.length);
        if (rms >= 0.01) {
          sawSpeech = true;
          const copy = new Float32Array(input.length);
          copy.set(input);
          collected.push(copy);
          totalSamples += copy.length;
          if (totalSamples >= targetSamples) {
            clearTimeout(maxTimer);
            clearTimeout(silentTimer);
            resolve();
          }
        }
      };
      const silentOut = context.createGain();
      silentOut.gain.value = 0;
      source.connect(processor);
      processor.connect(silentOut).connect(context.destination);
    });

    if (totalSamples < minSamples) return { voiceSample: '' };
    const merged = new Float32Array(totalSamples);
    let offset = 0;
    for (const chunk of collected) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    const wavBuffer = encodeWav(merged, 16000);
    const bytes = new Uint8Array(wavBuffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return { voiceSample: btoa(binary) };
  } catch {
    return { voiceSample: '' };
  } finally {
    try { stream?.getTracks().forEach(t => t.stop()); } catch {}
    try { await context?.close(); } catch {}
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !message || message.target !== 'offscreen') return;
  if (message.type === 'live-timeline') {
    if (!pipelineSession) { reply({ inactive: true }); return; }
    pipelineSession.timeline(message.timeline || {}); reply({ ok: true }); return;
  }
  if (message.type === 'next') {
    reply(pipelineSession?.next?.() || { active: false }); return;
  }
  if (message.type === 'native-status') {
    pipelineSession?.status?.(message.status || {}); reply({ ok: true }); return;
  }
  if (message.type === 'volume') {
    if (pipelineSession?.monitor) pipelineSession.monitor.gain.value = message.volume;
    reply({ ok: true }); return;
  }
  if (message.type === 'clone-voice') {
    pipelineSession?.setCloneVoice?.(Boolean(message.cloneVoice), message.streamId);
    reply({ ok: true }); return;
  }
  if (message.type === 'sample-voice') {
    captureVoiceSample(message.streamId, message.volume).then(reply).catch(() => reply({ voiceSample: '' }));
    return true;
  }
  (message.type === 'start' ? start(message) : stop()).then(() => reply({ ok: true })).catch((error) => reply({ error: error.message }));
  return true;
});
