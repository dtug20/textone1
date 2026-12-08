import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';

const source = readFileSync(new URL('../../src/app/api/realtime/lan-tts/route.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

function harness() {
  const state = { userId: null, orgId: null, voice: null, allow: true, calls: [], failUpdate: false };
  const wav = Buffer.alloc(46);
  wav.write('RIFF');
  wav.writeUInt32LE(38, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(2, 40);
  const prisma = {
    voice: { findFirst: async options => { state.calls.push(['voice', options]); return state.voice; } },
    generation: {
      create: async options => { state.calls.push(['create', options]); return { id: 'generation-1' }; },
      update: async options => {
        state.calls.push(['update', options]);
        if (state.failUpdate) throw new Error('update failed');
      },
      delete: async options => { state.calls.push(['delete', options]); },
    },
  };
  const imports = {
    zod: { z },
    '@clerk/nextjs/server': { auth: async () => ({ userId: state.userId, orgId: state.orgId }) },
    '@/lib/db': { prisma },
    '@/lib/env': { env: { CHATTERBOX_API_KEY: 'worker-secret', FAST_TTS_API_URL: 'https://tts.test', FAST_TTS_VOICE_ID: 'voice' } },
    '@/lib/r2': {
      uploadAudio: async options => { state.calls.push(['upload', options]); },
      deleteAudio: async key => { state.calls.push(['deleteAudio', key]); },
    },
    '@/lib/language-detection': { detectLanguage: () => 'vi' },
    '@/features/text-to-speech/data/constants': { TEXT_MAX_LENGTH: 5000 },
    '@/lib/tts-request-quota': { reserveTtsRequest: async orgId => { state.calls.push(['quota', orgId]); return state.allow; } },
  };
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => imports[name], Buffer, Date, Response, URL, Set, AbortSignal, process: { env: { FAST_TTS_API_URL: 'https://tts.test' } }, fetch: async (_url, options) => { state.calls.push(['fetch', options]); return new Response(wav); } });
  const post = (payload, origin = 'https://app.test') => exports.POST(new Request('https://app.test/api/realtime/lan-tts', {
    method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(payload),
  }));
  return { state, post };
}

test('LAN TTS refuses unauthenticated and cross-origin requests before touching resources', async () => {
  const h = harness();
  assert.equal((await h.post({ text: 'Hello', voiceId: 'voice' })).status, 401);
  h.state.userId = 'user'; h.state.orgId = 'org-1';
  assert.equal((await h.post({ text: 'Hello', voiceId: 'voice' }, 'https://attacker.test')).status, 403);
  assert.equal(h.state.calls.length, 0);
});

test('LAN TTS scopes voice and generation to the authenticated organization', async () => {
  const h = harness();
  h.state.userId = 'user'; h.state.orgId = 'org-1';
  assert.equal((await h.post({ text: 'Hello', voiceId: 'other-voice', orgId: 'org-2' })).status, 404);
  const voiceQuery = h.state.calls.find(([name]) => name === 'voice')[1].where;
  assert.equal(voiceQuery.id, 'other-voice');
  assert.equal(voiceQuery.OR[1].orgId, 'org-1');
  assert.equal(h.state.calls.some(([name]) => name === 'fetch'), false);

  h.state.voice = { id: 'voice', name: 'Voice', language: 'vi-VN' };
  const response = await h.post({ text: 'Hello', voiceId: 'voice', orgId: 'org-2' });
  assert.equal(response.status, 200);
  assert.equal(h.state.calls.find(([name]) => name === 'quota')[1], 'org-1');
  assert.equal(h.state.calls.find(([name]) => name === 'create')[1].data.orgId, 'org-1');
  assert.match(h.state.calls.find(([name]) => name === 'upload')[1].key, /\/org-1\//);
  assert.equal(h.state.calls.find(([name]) => name === 'fetch')[1].headers['x-api-key'], 'worker-secret');
});

test('LAN TTS rate limit rejects work before contacting synthesis', async () => {
  const h = harness();
  h.state.userId = 'user'; h.state.orgId = 'org-1'; h.state.voice = { id: 'voice', name: 'Voice', language: 'vi-VN' }; h.state.allow = false;
  const response = await h.post({ text: 'Hello', voiceId: 'voice' });
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '60');
  assert.equal(h.state.calls.some(([name]) => name === 'fetch' || name === 'create'), false);
});

test('LAN TTS refuses voices without an explicit Piper mapping', async () => {
  const h = harness();
  h.state.userId = 'user'; h.state.orgId = 'org-1'; h.state.voice = { id: 'different-voice', name: 'Different', language: 'vi-VN' };
  assert.equal((await h.post({ text: 'Hello', voiceId: 'different-voice' })).status, 409);
  assert.equal(h.state.calls.some(([name]) => name === 'quota' || name === 'fetch'), false);
});

test('LAN TTS keeps the mapped voice language and cleans up a failed storage update', async () => {
  const h = harness();
  h.state.userId = 'user'; h.state.orgId = 'org-1';
  h.state.voice = { id: 'voice', name: 'Voice', language: 'en-US' };
  h.state.failUpdate = true;
  assert.equal((await h.post({ text: 'Hello', voiceId: 'voice' })).status, 500);
  assert.equal(JSON.parse(h.state.calls.find(([name]) => name === 'fetch')[1].body).language, 'en');
  assert.equal(h.state.calls.find(([name]) => name === 'create')[1].data.engine, 'piper-lan');
  assert.equal(h.state.calls.find(([name]) => name === 'delete')[1].where.id, 'generation-1');
  assert.equal(h.state.calls.find(([name]) => name === 'deleteAudio')[1], 'generations/orgs/org-1/generation-1');
});

test('LAN TTS is no longer exempted from Clerk proxy protection', () => {
  const proxy = readFileSync(new URL('../../src/proxy.ts', import.meta.url), 'utf8');
  const pattern = proxy.match(/if \((\/\^.*?\/)\.test\(req.nextUrl.pathname\)\)/)?.[1];
  assert.ok(pattern);
  assert.equal(new RegExp(pattern.slice(1, -1)).test('/api/realtime/lan-tts'), false);
});
