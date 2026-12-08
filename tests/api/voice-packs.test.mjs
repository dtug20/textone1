import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';

function loadModule(path, imports = {}, globals = {}) {
  const source = readFileSync(new URL(`../../src/${path}`, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => imports[name], Response, Request, Headers, URL, Buffer, AbortSignal, fetch, ...globals });
  return exports;
}

function loadRoute(path, imports, globals) {
  return loadModule(`app/api/voice-packs/${path}/route.ts`, imports, globals);
}

const voicePacks = loadModule('lib/voice-packs.ts');
const moderation = loadModule('lib/voice-pack-moderation.ts', { 'server-only': {} }, {
  process: { env: { VOICE_PACK_MODERATOR_USER_IDS: 'mod-1, mod-2' } },
});
const packContext = { params: Promise.resolve({ packId: 'pack' }) };
const post = (body) => new Request('https://app.test/api/voice-packs', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('removed packs cannot be downloaded or inspected', async () => {
  let signed = 0;
  const prisma = { voicePack: { findFirst: async ({ where }) => where.status === 'PUBLISHED' ? null : { id: 'pack' } } };
  const reference = loadRoute('[packId]/reference', {
    '@/lib/db': { prisma },
    '@/lib/r2': { getSignedAudioUrl: async () => { signed++; return 'https://r2.test/file'; } },
  });
  const manifest = loadRoute('[packId]/manifest', {
    '@/lib/db': { prisma },
    '@/lib/voice-packs': { voicePackManifest: () => ({}) },
  });
  const context = { params: Promise.resolve({ packId: 'pack' }) };
  assert.equal((await reference.GET(new Request('https://app.test/file'), context)).status, 404);
  assert.equal((await manifest.GET(new Request('https://app.test/file'), context)).status, 404);
  assert.equal(signed, 0);
});

test('only the publishing account can remove a pack', async () => {
  let updated = false;
  const prisma = { voicePack: { updateMany: async ({ where }) => {
    updated = where.ownerUserId === 'owner' && where.ownerOrgId === 'org-1';
    return { count: updated ? 1 : 0 };
  } } };
  let userId = 'other';
  const route = loadRoute('[packId]', {
    '@/lib/db': { prisma },
    '@clerk/nextjs/server': { auth: async () => ({ userId, orgId: 'org-1' }) },
  });
  const context = { params: Promise.resolve({ packId: 'pack' }) };
  assert.equal((await route.DELETE(new Request('https://app.test/file'), context)).status, 404);
  userId = 'owner';
  assert.equal((await route.DELETE(new Request('https://app.test/file'), context)).status, 204);
  assert.equal(updated, true);
});

test('a team member cannot publish a voice created by someone else', async () => {
  let sourceReads = 0;
  const route = loadRoute('', {
    'node:crypto': { createHash, randomUUID },
    zod: { z },
    '@clerk/nextjs/server': { auth: async () => ({ userId: 'member', orgId: 'org-1' }) },
    '@/lib/db': { prisma: { voice: { findFirst: async ({ where }) => {
      assert.equal(where.createdByUserId, 'member');
      return null;
    } } } },
    '@/lib/r2': { getSignedAudioUrl: async () => { sourceReads++; } },
    '@/lib/voice-packs': voicePacks,
  });
  const request = new Request('https://app.test/api/voice-packs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voiceId: 'team-voice', license: 'CC0-1.0', consent: true }),
  });
  assert.equal((await route.POST(request)).status, 404);
  assert.equal(sourceReads, 0);
});

function publicationHarness({ commitThenThrow = false } = {}) {
  const wav = Buffer.alloc(96);
  wav.write('RIFF', 0);
  wav.write('WAVE', 8);
  const packs = new Map();
  const objects = new Map();
  const uploads = [];
  const deleted = [];
  const voicePack = {
    findFirst: async () => [...packs.values()].find(pack => ['PUBLISHED', 'HIDDEN'].includes(pack.status)),
    findUnique: async ({ where }) => packs.get(where.id),
    create: async ({ data }) => {
      if ([...packs.values()].some(pack => pack.publicationKey === data.publicationKey)) {
        throw Object.assign(new Error('unique constraint'), { code: 'P2002' });
      }
      packs.set(data.id, data);
      if (commitThenThrow) throw new Error('connection lost after commit');
      return data;
    },
  };
  const route = loadRoute('', {
    'node:crypto': { createHash, randomUUID },
    zod: { z },
    'music-metadata': { parseBuffer: async () => ({ format: { duration: 2 } }) },
    '@clerk/nextjs/server': { auth: async () => ({ userId: 'owner', orgId: 'org' }) },
    '@/lib/db': { prisma: {
      voice: { findFirst: async () => ({ id: 'source', language: 'vi-VN', name: 'Giọng thử', r2ObjectKey: 'private' }) },
      voicePack,
      $transaction: async (fn, options) => {
        assert.equal(options.isolationLevel, 'Serializable');
        return fn({ voicePack });
      },
    } },
    '@/lib/r2': {
      getSignedAudioUrl: async () => 'https://r2.test/source',
      uploadAudio: async ({ key, buffer }) => { uploads.push(key); objects.set(key, buffer); },
      deleteAudio: async (key) => { deleted.push(key); objects.delete(key); },
    },
    '@/lib/voice-packs': voicePacks,
  }, { fetch: async () => new Response(wav) });
  return { route, wav, packs, objects, uploads, deleted };
}

const validPublication = { voiceId: 'source', license: 'CC0-1.0', consent: true };

test('requires a chosen license and an attribution line for CC BY', async () => {
  const { route, uploads } = publicationHarness();
  assert.equal((await route.POST(post({ ...validPublication, license: '' }))).status, 400);
  assert.equal((await route.POST(post({ ...validPublication, license: 'CC-BY-4.0', attribution: ' ' }))).status, 400);
  assert.equal((await route.POST(post({ ...validPublication, demoBase64: 'abcd' }))).status, 422);
  assert.equal(uploads.length, 0);
});

test('concurrent publication keeps one pack and both of its WAVs', async () => {
  const h = publicationHarness();
  const input = { ...validPublication, license: 'CC-BY-4.0', attribution: 'Người đọc', demoBase64: h.wav.toString('base64') };
  const responses = await Promise.all([h.route.POST(post(input)), h.route.POST(post(input))]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]);
  const [a, b] = await Promise.all(responses.map(r => r.json()));
  assert.equal(a.id, b.id);
  const winner = h.packs.get(a.id);
  assert.equal(winner.attribution, input.attribution);
  assert.equal(h.packs.size, 1);
  assert.deepEqual([...h.objects.keys()].sort(), [winner.r2ObjectKey, winner.demoR2ObjectKey].sort());
  assert.equal(h.deleted.length, 2);
  assert.ok(h.deleted.every(key => !key.includes(a.id)));
  assert.equal(voicePacks.voicePackManifest(winner).attribution, input.attribution);
  winner.status = 'HIDDEN';
  assert.equal((await h.route.POST(post(input))).status, 409);
  assert.equal(h.uploads.length, 4);
});

test('an ambiguous database response does not delete already-published WAVs', async () => {
  const h = publicationHarness({ commitThenThrow: true });
  const response = await h.route.POST(post(validPublication));
  assert.equal(response.status, 200);
  assert.equal(h.packs.size, 1);
  assert.equal(h.objects.size, 1);
  assert.equal(h.deleted.length, 0);
});

test('a published demo uses its own object and forwards audio byte ranges', async () => {
  let published = true;
  const route = loadRoute('[packId]/reference', {
    '@/lib/db': { prisma: { voicePack: { findFirst: async ({ where }) => published && where.status === 'PUBLISHED' ?
      { id: 'pack', r2ObjectKey: 'reference', demoR2ObjectKey: 'demo' } : null } } },
    '@/lib/r2': { getSignedAudioUrl: async (key) => `https://r2.test/${key}` },
  }, { fetch: async (url, options) => {
    assert.equal(url, 'https://r2.test/demo');
    assert.equal(options.headers.Range, 'bytes=0-1');
    return new Response('RI', { status: 206, headers: { 'Content-Range': 'bytes 0-1/96', 'Content-Length': '2' } });
  } });
  const demo = new Request('https://app.test/file?sample=demo', { headers: { Range: 'bytes=0-1' } });
  const response = await route.GET(demo, packContext);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('Content-Range'), 'bytes 0-1/96');
  assert.equal(await response.text(), 'RI');
  published = false;
  assert.equal((await route.GET(demo, packContext)).status, 404);
});

test('signed-in users can report a published pack once without joining an organization', async () => {
  let userId = null;
  const writes = new Map();
  const route = loadRoute('[packId]/report', {
    zod: { z },
    '@clerk/nextjs/server': { auth: async () => ({ userId, orgId: null }) },
    '@/lib/db': { prisma: {
      voicePack: { findFirst: async ({ where }) => where.status === 'PUBLISHED' ? { id: 'pack' } : null },
      voicePackReport: { createMany: async ({ data, skipDuplicates }) => {
        const key = `${data.packId}/${data.reporterUserId}`;
        assert.equal(skipDuplicates, true);
        if (!writes.has(key)) writes.set(key, data);
      } },
    } },
    '@/lib/voice-packs': voicePacks,
  });
  assert.equal((await route.POST(post({ reason: 'consent' }), packContext)).status, 401);
  userId = 'viewer';
  assert.equal((await route.POST(post({ reason: 'unknown' }), packContext)).status, 400);
  assert.equal((await route.POST(post({ reason: 'consent' }), packContext)).status, 204);
  assert.equal((await route.POST(post({ reason: 'consent' }), packContext)).status, 204);
  assert.equal(writes.size, 1);
  assert.equal(writes.get('pack/viewer').reason, 'consent');
});

test('only allowlisted moderators can hide a pack and retain the publication block', async () => {
  let userId = 'owner';
  let change;
  let resolved = 0;
  const route = loadRoute('[packId]/moderate', {
    zod: { z },
    '@clerk/nextjs/server': { auth: async () => ({ userId, orgId: 'any-org' }) },
    '@/lib/voice-pack-moderation': moderation,
    '@/lib/db': { prisma: { $transaction: async (fn) => fn({
      voicePack: {
        findUnique: async () => ({ ownerUserId: 'owner', ownerOrgId: 'org', sourceVoiceId: 'source' }),
        updateMany: async (options) => { change = options; },
      },
      voicePackReport: { updateMany: async () => { resolved++; } },
    }) } },
  });
  assert.equal((await route.POST(post({ action: 'hide' }), packContext)).status, 404);
  assert.equal(resolved, 0);
  userId = 'mod-2';
  assert.equal((await route.POST(post({ action: 'dismiss' }), packContext)).status, 204);
  assert.equal(change, undefined);
  assert.equal((await route.POST(post({ action: 'hide' }), packContext)).status, 204);
  assert.equal(change.where.sourceVoiceId, 'source');
  assert.equal(change.data.status, 'HIDDEN');
  assert.equal(change.data.publicationKey, undefined);
  assert.equal(resolved, 2);
});
