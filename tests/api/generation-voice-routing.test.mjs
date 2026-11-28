import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';

const source = readFileSync(new URL('../../src/trpc/routers/generations.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function createHarness(language) {
  const calls = [];
  const uploaded = [];
  const voiceKeys = new Map([
    ['voice-a', 'voices/orgs/org-1/voice-a'],
    ['voice-b', 'voices/orgs/org-1/voice-b'],
  ]);
  const procedure = { input() { return this; }, mutation(fn) { return fn; }, query(fn) { return fn; } };
  const imports = {
    '@sentry/node': { logger: { info() {}, error() {} } },
    zod: { z },
    '@trpc/server': { TRPCError: class extends Error {} },
    '@/lib/db': { prisma: {
      voice: { findUnique: async ({ where }) => voiceKeys.has(where.id)
        ? { id: where.id, name: where.id, r2ObjectKey: voiceKeys.get(where.id), language }
        : null },
      generation: { create: async () => ({ id: `generation-${uploaded.length}` }), update: async () => ({}) },
    } },
    '@/lib/env': { env: {
      CHATTERBOX_API_URL: 'https://chatterbox.test',
      VITERBOX_API_URL: 'https://viterbox.test',
      CHATTERBOX_API_KEY: 'worker-secret',
    } },
    '@/lib/r2': { uploadAudio: async ({ buffer }) => { uploaded.push(buffer.toString()); } },
    '@/lib/language-detection': {
      detectLanguage: () => language.startsWith('vi') ? 'vi' : 'en',
      isMixedLanguage: () => false,
    },
    '@/features/text-to-speech/data/constants': { TEXT_MAX_LENGTH: 5000 },
    '../init': { createTRPCRouter: value => value, orgProcedure: procedure },
  };
  const exports = {};
  vm.runInNewContext(code, {
    exports, require: name => {
      assert.ok(imports[name], `Unexpected import: ${name}`);
      return imports[name];
    },
    Buffer, Response, AbortSignal,
    process: { env: { FAST_TTS_API_URL: 'https://piper.test' } },
    fetch: async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ url: String(url), body, key: options.headers?.['x-api-key'] });
      if (String(url).endsWith('/synthesize')) {
        const wav = Buffer.alloc(44);
        wav.write('RIFF');
        return new Response(wav);
      }
      return new Response(Buffer.from(body.voice_key || 'default-piper-voice'));
    },
  });
  const create = voiceId => exports.generationsRouter.create({
    input: { text: 'A sample sentence.', voiceId, temperature: 0.8, topP: 0.95, topK: 1000, repetitionPenalty: 1.2 },
    ctx: { orgId: 'org-1' },
  });
  return { calls, uploaded, create };
}

for (const [language, endpoint] of [
  ['en-US', 'https://chatterbox.test/generate'],
  ['vi-VN', 'https://viterbox.test/generate'],
]) {
  test(`selected ${language} voice reaches voice-aware backend even when Piper is available`, async () => {
    const h = createHarness(language);
    await h.create('voice-a');
    await h.create('voice-b');
    assert.deepEqual(h.calls.map(call => call.url), [endpoint, endpoint]);
    assert.deepEqual(h.calls.map(call => call.body.voice_key), [
      'voices/orgs/org-1/voice-a', 'voices/orgs/org-1/voice-b',
    ]);
    assert.deepEqual(h.calls.map(call => call.key), ['worker-secret', 'worker-secret']);
    assert.notEqual(h.uploaded[0], h.uploaded[1]);
  });
}
