import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { z } from 'zod';
import * as emphasisModule from '../../src/features/text-to-speech/data/emphasis.ts';
import * as emotionModule from '../../src/features/text-to-speech/data/emotion.ts';

const {
  emphasesSchema,
  emphasisSchema,
  isWholePhrase,
  MAX_EMPHASIS_PHRASE_LENGTH,
  MAX_EMPHASIS_SPANS,
  MAX_EMPHASIS_TEXT_LENGTH,
  MAX_EMPHASIS_WORDS,
  punctuationPrompt,
  punctuationPromptMultiple,
  shiftEmphasesForTextChange,
  sortEmphases,
  splitTextByEmphases,
  storedEmphases,
  storedEmphasis,
  validateEmphasisSpan,
} = emphasisModule.default ?? emphasisModule;
const { emotionSchema, EMOTIONAL_TEXT_MAX_LENGTH, storedEmotion } = emotionModule.default ?? emotionModule;

const code = ts.transpileModule(readFileSync(new URL('../../src/trpc/routers/generations.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function harness(language = 'en', { pitchEnabled = false, legacyService = false, emotionEnabled = false } = {}) {
  const requests = [];
  const saved = [];
  const uploaded = [];
  const procedure = { input() { return this; }, mutation(fn) { return fn; }, query(fn) { return fn; } };
  const imports = {
    zod: { z },
    '@trpc/server': { TRPCError: class extends Error {} },
    '@/lib/db': { prisma: {
      voice: { findUnique: async () => ({ id: 'voice', name: 'Demo', r2ObjectKey: 'voices/demo.wav', language: language === 'vi' ? 'vi-VN' : 'en-US' }) },
      generation: { create: async ({ data }) => { saved.push(data); return { id: 'generation' }; }, update: async () => ({}) },
    } },
    '@/lib/env': { prosodyPitchEnabled: pitchEnabled, env: {
      CHATTERBOX_API_URL: 'https://chatterbox.test', VITERBOX_API_URL: 'https://viterbox.test',
      CHATTERBOX_API_KEY: 'tts-key', PROSODY_API_URL: 'https://prosody.test/', PROSODY_API_KEY: 'prosody-key',
    } },
    '@/lib/r2': { uploadAudio: async ({ buffer }) => { uploaded.push(buffer); } },
    '@/lib/language-detection': { detectLanguage: () => language },
    '@/features/text-to-speech/data/constants': { TEXT_MAX_LENGTH: 5000 },
    '@/features/text-to-speech/data/emphasis': {
      emphasesSchema,
      emphasisSchema,
      isWholePhrase,
      MAX_EMPHASIS_PHRASE_LENGTH,
      MAX_EMPHASIS_SPANS,
      MAX_EMPHASIS_TEXT_LENGTH,
      MAX_EMPHASIS_WORDS,
      punctuationPrompt,
      punctuationPromptMultiple,
      sortEmphases,
    },
    '@/features/text-to-speech/data/emotion': { emotionSchema, EMOTIONAL_TEXT_MAX_LENGTH },
    '@/lib/emotional-tts': {
      emotionalTtsConfig: () => emotionEnabled ? { url: 'https://emotion.test/generate' } : null,
      generateEmotionalAudio: async (config, text, voiceKey, emotion) => {
        requests.push({ url: config.url, body: { text, voiceKey, emotion } });
        return Buffer.from('RIFF-EMOTIONAL');
      },
    },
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
  vm.runInNewContext(code, {
    exports, require: name => imports[name], Buffer, Response, AbortSignal,
    fetch: async (url, init) => {
      const body = JSON.parse(init.body);
      requests.push({ url, body, headers: init.headers });
      if (url.startsWith('https://prosody.test')) return new Response(JSON.stringify({
        audioBase64: Buffer.from('RIFF-EDITED').toString('base64'),
        alignedStart: 0.3, alignedEnd: 0.7, alignmentModel: 'whisper-small@test',
        ...(body.pitchSemitones && !legacyService ? { pitchSemitones: body.pitchSemitones } : { appliedGainDb: 1.5 }),
      }), { headers: { 'Content-Type': 'application/json' } });
      return new Response(Buffer.from('RIFF-ORIGINAL'));
    },
  });
  const create = input => exports.generationsRouter.create({ input: {
    text: 'Say hello now.', voiceId: 'voice', temperature: 0.8, topP: 0.95, topK: 1000,
    repetitionPenalty: 1.2, ...input,
  }, ctx: { orgId: 'org-1' } });
  return { requests, saved, uploaded, create };
}

test('one marked phrase is aligned, adjusted, and saved with its source voice', async () => {
  const h = harness();
  await h.create({ emphasis: { start: 4, end: 9, gainDb: 1.5, mode: 'gain' } });
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[0].body.voice_key, 'voices/demo.wav');
  assert.equal(h.requests[1].url, 'https://prosody.test/emphasize');
  assert.equal(h.requests[1].headers['x-api-key'], 'prosody-key');
  assert.equal(h.requests[1].body.phrase, 'hello');
  assert.equal(h.requests[1].body.audioBase64, Buffer.from('RIFF-ORIGINAL').toString('base64'));
  assert.equal(h.uploaded[0].toString(), 'RIFF-EDITED');
  assert.equal(h.saved[0].prosodySpec.emphasis.alignedStart, 0.3);
  assert.equal(h.saved[0].prosodySpec.emphasis.gainDb, 1.5);
});

test('repeated marked phrase is rejected before TTS consumes resources', async () => {
  const h = harness();
  await assert.rejects(h.create({ text: 'hello hello', emphasis: { start: 0, end: 5, gainDb: 1.5, mode: 'gain' } }));
  assert.equal(h.requests.length, 0);
});

test('a selection ending inside a word is rejected before synthesis', async () => {
  const h = harness('vi');
  await assert.rejects(h.create({ text: 'Hôm nay rất hay.', emphasis: { start: 8, end: 10, gainDb: 1.5, mode: 'punctuation' } }));
  assert.equal(h.requests.length, 0);
});

test('Vietnamese comma mode regenerates the whole sentence and stores the original text', async () => {
  const h = harness('vi');
  const original = 'Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.';
  const start = original.indexOf('rất thú vị');
  await h.create({ text: original, emphasis: { start, end: start + 'rất thú vị'.length, gainDb: 1.5, mode: 'punctuation' } });
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].url, 'https://viterbox.test/generate');
  assert.equal(h.requests[0].body.prompt, 'Hôm nay chúng ta sẽ bắt đầu một hành trình, rất thú vị.');
  assert.equal(h.requests[0].body.voice_key, 'voices/demo.wav');
  assert.equal(h.saved[0].text, original);
  assert.equal(h.saved[0].prosodySpec.emphasis.mode, 'punctuation');
  assert.equal(h.uploaded[0].toString(), 'RIFF-ORIGINAL');
});

test('comma mode rejects unsupported positions and English text before synthesis', async () => {
  const atStart = harness('vi');
  await assert.rejects(atStart.create({ text: 'Rất hay hôm nay.', emphasis: { start: 0, end: 7, gainDb: 1.5, mode: 'punctuation' } }));
  assert.equal(atStart.requests.length, 0);
  const english = harness('en');
  await assert.rejects(english.create({ emphasis: { start: 4, end: 9, gainDb: 1.5, mode: 'punctuation' } }));
  assert.equal(english.requests.length, 0);
});

test('saved legacy gain selections still load as gain mode', () => {
  assert.equal(storedEmphasis({ version: 1, emphasis: { start: 4, end: 9, gainDb: 1.5 } })?.mode, 'gain');
  assert.equal(punctuationPrompt('Hôm nay, rất hay.', 9), null);
});

test('pitch emphasis is applied once to the WAV and the selection opens from history', async () => {
  const h = harness('vi', { pitchEnabled: true });
  const emphasis = { start: 8, end: 15, mode: 'pitch', pitchSemitones: 1 };
  const text = 'Hôm nay rất hay.';
  await h.create({ text, emphasis });
  assert.equal(h.requests.length, 2);
  assert.equal(h.requests[0].body.prompt, text);
  assert.equal(h.requests[1].body.pitchSemitones, 1);
  assert.equal(h.requests[1].body.gainDb, undefined);
  assert.equal(h.uploaded[0].toString(), 'RIFF-EDITED');
  assert.deepEqual(storedEmphasis(h.saved[0].prosodySpec), emphasis);
});

test('pitch fails before synthesis when disabled and before storage with a legacy service', async () => {
  const input = { emphasis: { start: 4, end: 9, mode: 'pitch', pitchSemitones: 2 } };
  const disabled = harness();
  await assert.rejects(disabled.create(input));
  assert.equal(disabled.requests.length, 0);
  const legacy = harness('en', { pitchEnabled: true, legacyService: true });
  await assert.rejects(legacy.create(input));
  assert.equal(legacy.saved.length, 0);
  assert.equal(legacy.uploaded.length, 0);
});

test('emotion routes to IndexTTS2 with the selected voice and keeps phrase emphasis in history', async () => {
  const h = harness('vi', { pitchEnabled: true, emotionEnabled: true });
  const emphasis = { start: 8, end: 15, pitchSemitones: 1, mode: 'pitch' };
  await h.create({ text: 'Hôm nay rất hay.', emotion: 'happy', emphasis });
  assert.equal(h.requests[0].url, 'https://emotion.test/generate');
  assert.equal(h.requests[0].body.voiceKey, 'voices/demo.wav');
  assert.equal(h.requests[0].body.emotion, 'happy');
  assert.equal(h.requests[1].url, 'https://prosody.test/emphasize');
  assert.equal(h.saved[0].engine, 'indextts2');
  assert.equal(storedEmotion(h.saved[0].prosodySpec), 'happy');
  assert.deepEqual(storedEmphasis(h.saved[0].prosodySpec), emphasis);
  assert.equal(storedEmotion(null), 'default');
});

test('emotion requests fail before synthesis for unconfigured or unsupported text', async () => {
  for (const [h, text] of [
    [harness('vi'), 'Hôm nay rất hay.'],
    [harness('en', { emotionEnabled: true }), 'Hello.'],
    [harness('vi', { emotionEnabled: true }), 'Chào '.repeat(61)],
  ]) {
    await assert.rejects(h.create({ text, emotion: 'sad' }));
    assert.equal(h.requests.length, 0);
    assert.equal(h.saved.length, 0);
  }
});

test('multiple emphasis spans apply sequentially and reload from history', async () => {
  const h = harness('vi', { pitchEnabled: true });
  const text = 'Hôm nay thời tiết rất đẹp và không khí thật trong lành.';
  const firstStart = text.indexOf('rất đẹp');
  const secondStart = text.indexOf('trong lành');
  const emphases = [
    { start: secondStart, end: secondStart + 'trong lành'.length, mode: 'gain', gainDb: 2.5 },
    { start: firstStart, end: firstStart + 'rất đẹp'.length, mode: 'pitch', pitchSemitones: 2 },
  ];
  await h.create({ text, emphases });
  assert.equal(h.requests.length, 3);
  assert.equal(h.requests[0].url, 'https://viterbox.test/generate');
  assert.equal(h.requests[1].body.phrase, 'rất đẹp');
  assert.equal(h.requests[1].body.pitchSemitones, 2);
  assert.equal(h.requests[2].body.phrase, 'trong lành');
  assert.equal(h.requests[2].body.gainDb, 2.5);
  assert.equal(h.requests[2].body.audioBase64, Buffer.from('RIFF-EDITED').toString('base64'));
  const restored = storedEmphases(h.saved[0].prosodySpec);
  assert.equal(restored.length, 2);
  assert.deepEqual(restored[0], { start: firstStart, end: firstStart + 'rất đẹp'.length, mode: 'pitch', pitchSemitones: 2 });
  assert.deepEqual(restored[1], { start: secondStart, end: secondStart + 'trong lành'.length, mode: 'gain', gainDb: 2.5 });
});

test('multiple Vietnamese comma emphases insert commas right-to-left and combine with audio emphasis', async () => {
  const h = harness('vi', { pitchEnabled: true });
  const text = 'Hôm nay chúng ta bắt đầu hành trình rất thú vị và đầy cảm hứng.';
  const s1 = text.indexOf('bắt đầu');
  const s2 = text.indexOf('rất thú vị');
  const s3 = text.indexOf('đầy cảm hứng');
  await h.create({
    text,
    emphases: [
      { start: s1, end: s1 + 'bắt đầu'.length, mode: 'punctuation', gainDb: 1.5 },
      { start: s2, end: s2 + 'rất thú vị'.length, mode: 'punctuation', gainDb: 1.5 },
      { start: s3, end: s3 + 'đầy cảm hứng'.length, mode: 'pitch', pitchSemitones: 1 },
    ],
  });
  assert.equal(h.requests.length, 2);
  assert.equal(
    h.requests[0].body.prompt,
    'Hôm nay chúng ta, bắt đầu hành trình, rất thú vị và đầy cảm hứng.',
  );
  assert.equal(h.requests[1].body.phrase, 'đầy cảm hứng');
  assert.equal(h.saved[0].text, text);
  assert.equal(storedEmphases(h.saved[0].prosodySpec).length, 3);
});

test('overlapping emphasis spans are rejected before synthesis', async () => {
  const h = harness('vi');
  const text = 'Hôm nay trời rất đẹp và ấm áp.';
  await assert.rejects(h.create({
    text,
    emphases: [
      { start: 8, end: 16, mode: 'gain', gainDb: 1.5 },
      { start: 13, end: 20, mode: 'gain', gainDb: 1.5 },
    ],
  }));
  assert.equal(h.requests.length, 0);
});

test('emphasis helpers validate, shift on edit, and split text into highlight runs', () => {
  const text = 'Xin chào thế giới tuyệt vời hôm nay.';
  const first = validateEmphasisSpan(text, 9, 17, []);
  assert.equal(first.ok, true);
  const span1 = { start: first.start, end: first.end, mode: 'gain', gainDb: 1.5 };
  assert.equal(validateEmphasisSpan(text, 13, 20, [span1]).reason, 'overlap');

  const second = validateEmphasisSpan(text, 18, 28, [span1]);
  assert.equal(second.ok, true);
  const span2 = { start: second.start, end: second.end, mode: 'pitch', pitchSemitones: 1 };

  const segments = splitTextByEmphases(text, [span2, span1]);
  assert.deepEqual(
    segments.map(s => [s.text, Boolean(s.emphasis)]),
    [
      ['Xin chào ', false],
      ['thế giới', true],
      [' ', false],
      ['tuyệt vời', true],
      [' hôm nay.', false],
    ],
  );

  // Inserting text at the beginning shifts both spans without dropping them
  const shifted = shiftEmphasesForTextChange(text, `Ôi! ${text}`, [span1, span2]);
  assert.equal(shifted.length, 2);
  assert.equal(`Ôi! ${text}`.slice(shifted[0].start, shifted[0].end), 'thế giới');
  assert.equal(`Ôi! ${text}`.slice(shifted[1].start, shifted[1].end), 'tuyệt vời');

  // Editing inside the first span removes only the first span and keeps the second
  const edited = text.replace('thế giới', 'bạn');
  const afterInnerEdit = shiftEmphasesForTextChange(text, edited, [span1, span2]);
  assert.equal(afterInnerEdit.length, 1);
  assert.equal(edited.slice(afterInnerEdit[0].start, afterInnerEdit[0].end), 'tuyệt vời');
});
