import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';

const code = ts.transpileModule(readFileSync(new URL('../../src/trpc/routers/generations.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function harness(language) {
  const requests = [];
  const voices = new Map([['voice-a', 'voices/a.wav'], ['voice-b', 'voices/b.wav']]);
  const procedure = { input() { return this; }, mutation(fn) { return fn; }, query(fn) { return fn; } };
  const imports = {
    '@sentry/node': { logger: { info() {}, error() {} } },
    zod: { z },
    '@trpc/server': { TRPCError: class extends Error {} },
    '@/lib/db': { prisma: {
      voice: { findUnique: async ({ where }) => voices.has(where.id) ? { id: where.id, name: where.id, r2ObjectKey: voices.get(where.id), language } : null },
      generation: { create: async () => ({ id: 'generation' }), update: async () => ({}) },
    } },
    '@/lib/env': { env: { CHATTERBOX_API_URL: 'https://chatterbox.test', VITERBOX_API_URL: 'https://viterbox.test', CHATTERBOX_API_KEY: 'worker-secret' } },
    '@/lib/r2': { uploadAudio: async () => {} },
    '@/lib/language-detection': { detectLanguage: () => language.startsWith('vi') ? 'vi' : 'en', isMixedLanguage: () => false },
    '@/features/text-to-speech/data/constants': { TEXT_MAX_LENGTH: 5000 },
    '@/features/text-to-speech/data/emphasis': {
      emphasisSchema: z.object({ start: z.number(), end: z.number(), gainDb: z.number() }),
      emphasesSchema: z.array(z.object({ start: z.number(), end: z.number(), gainDb: z.number() })),
      isWholePhrase: () => true,
      MAX_EMPHASIS_PHRASE_LENGTH: 100,
      MAX_EMPHASIS_SPANS: 6,
      MAX_EMPHASIS_TEXT_LENGTH: 300,
      MAX_EMPHASIS_WORDS: 12,
      punctuationPromptMultiple: text => text,
      sortEmphases: items => [...items],
    },
    '@/features/text-to-speech/data/emotion': { emotionSchema: z.enum(['default', 'happy', 'sad']) },
    '@/lib/emotional-tts': {},
    '@/lib/tts-request-quota': { reserveTtsRequest: async () => true },
    '@/lib/polar': {
      InsufficientCreditsError: class extends Error {},
      assertSufficientCredits: async () => ({ enforced: false, balance: Infinity }),
      recordCreditUsage: async () => {},
    },
    '@/features/billing/data/credits': {
      ttsTokensForText: text => text.trim().length * 3,
    },
    '../init': { createTRPCRouter: value => value, orgProcedure: procedure },
  };
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => imports[name], Buffer, Response, process: { env: { FAST_TTS_API_URL: 'https://piper.test' } }, fetch: async (url, init) => { requests.push({ url, body: JSON.parse(init.body) }); return new Response(Buffer.from('RIFF')); } });
  const create = voiceId => exports.generationsRouter.create({ input: { text: 'Sample text', voiceId, temperature: 0.8, topP: 0.95, topK: 1000, repetitionPenalty: 1.2 }, ctx: { orgId: 'org-1' } });
  return { requests, create };
}

for (const [language, endpoint] of [['en-US', 'https://chatterbox.test/generate'], ['vi-VN', 'https://viterbox.test/generate']]) {
  test(`selected ${language} voices reach the voice-aware backend`, async () => {
    const h = harness(language);
    await h.create('voice-a');
    await h.create('voice-b');
    assert.deepEqual(h.requests.map(request => request.url), [endpoint, endpoint]);
    assert.deepEqual(h.requests.map(request => request.body.voice_key), ['voices/a.wav', 'voices/b.wav']);
  });
}
