import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(readFileSync(new URL('../../src/lib/tts-request-quota.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

test('TTS request quota is scoped per organization and resets after one minute', async () => {
  let clock = Date.parse('2026-11-20T00:00:00Z');
  const rows = new Map();
  class ClockDate extends Date {
    constructor(value) { super(value === undefined ? clock : value); }
  }
  const prisma = { ttsRequestQuota: {
    async createMany({ data }) {
      for (const row of data) if (!rows.has(row.orgId)) rows.set(row.orgId, { windowStart: row.windowStart, count: row.count });
    },
    async updateMany({ where, data }) {
      const row = rows.get(where.orgId);
      if (!row) return { count: 0 };
      if (where.windowStart.lte && row.windowStart > where.windowStart.lte) return { count: 0 };
      if (where.windowStart.gt && row.windowStart <= where.windowStart.gt) return { count: 0 };
      if (where.count && row.count >= where.count.lt) return { count: 0 };
      row.windowStart = data.windowStart ?? row.windowStart;
      row.count = data.count?.increment ? row.count + data.count.increment : data.count;
      return { count: 1 };
    },
  } };
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => ({ prisma }), Date: ClockDate });
  const results = await Promise.all(Array.from({ length: 20 }, () => exports.reserveTtsRequest('org-a')));
  assert.equal(results.filter(Boolean).length, 12);
  assert.equal(await exports.reserveTtsRequest('org-b'), true);
  clock += 60_001;
  assert.equal(await exports.reserveTtsRequest('org-a'), true);
});
