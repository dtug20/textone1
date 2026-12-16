import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as creditsModule from '../../src/features/billing/data/credits.ts';
import * as webhookModule from '../../src/app/api/polar/webhook/route.ts';

const {
  FREE_STARTER_CREDITS_DOLLARS,
  FREE_STARTER_CREDITS_TOKENS,
  TOKENS_PER_DOLLAR,
  TOKENS_PER_REALTIME_SESSION,
  TOKENS_PER_TTS_CHAR,
  TOPUP_PACKS,
  computeOrgCreditSummary,
  formatBalanceUsd,
  formatUsd,
  tokensToDollars,
  ttsTokensForText,
  usagePercentage,
} = creditsModule.default ?? creditsModule;
const { POST: webhookPost } = webhookModule.default ?? webhookModule;

test('credit math matches $0.003/char TTS and $1.00/session extension pricing', () => {
  assert.equal(TOKENS_PER_DOLLAR, 100_000);
  assert.equal(TOKENS_PER_TTS_CHAR, 300);
  assert.equal(TOKENS_PER_REALTIME_SESSION, 100_000);
  assert.equal(tokensToDollars(TOKENS_PER_REALTIME_SESSION), 1);
  assert.equal(ttsTokensForText('  Hello world  '), 3300);
  assert.equal(tokensToDollars(ttsTokensForText('a'.repeat(1000))), 3);
  assert.equal(formatUsd(5), '$5.00');
  assert.equal(formatUsd(0.0003), '$0.0003');
  assert.equal(formatBalanceUsd(10), '$10.00');
  assert.equal(formatBalanceUsd(9.997), '$9.997');
  assert.equal(formatBalanceUsd(9.9997), '$9.9997');
  assert.equal(formatBalanceUsd(0), '$0.00');
  assert.equal(usagePercentage(1_000_000, 100_000), 10);
  assert.equal(usagePercentage(0, 0), 0);
  assert.deepEqual(TOPUP_PACKS.map(p => [p.dollars, p.tokens]), [
    [1, 100_000],
    [5, 500_000],
    [10, 1_000_000],
    [25, 2_500_000],
  ]);
});

test('new accounts start with $15 free starter credit and deduct accurately before and after top-ups', () => {
  assert.equal(FREE_STARTER_CREDITS_DOLLARS, 15);
  assert.equal(FREE_STARTER_CREDITS_TOKENS, 1_500_000);
  assert.deepEqual(computeOrgCreditSummary(0, 0), {
    creditedUnits: 1_500_000,
    consumedUnits: 0,
    balance: 1_500_000,
  });
  assert.deepEqual(computeOrgCreditSummary(0, 300_000), {
    creditedUnits: 1_500_000,
    consumedUnits: 300_000,
    balance: 1_200_000,
  });
  // Spent $14 of starter credit, then topped up $5 => $6 left
  assert.deepEqual(computeOrgCreditSummary(500_000, 1_400_000), {
    creditedUnits: 2_000_000,
    consumedUnits: 1_400_000,
    balance: 600_000,
  });
  // Over-consumption clamps remaining balance to 0
  assert.deepEqual(computeOrgCreditSummary(0, 1_600_000), {
    creditedUnits: 1_500_000,
    consumedUnits: 1_600_000,
    balance: 0,
  });
});

function signWebhook(secret, id, timestamp, body) {
  const sig = createHmac('sha256', secret).update(`${id}.${timestamp}.${body}`).digest('base64');
  return `v1,${sig}`;
}

test('Polar webhook verifies Standard Webhooks signatures, deduplicates retries, and rejects tampering', async () => {
  const secret = 'whsec_test_polar_sandbox_secret_12345';
  const prevSecret = process.env.POLAR_WEBHOOK_SECRET;
  process.env.POLAR_WEBHOOK_SECRET = secret;
  try {
    const body = JSON.stringify({
      type: 'order.paid',
      timestamp: new Date().toISOString(),
      data: {
        id: 'order_123',
        customer_id: 'cust_123',
        total_amount: 500,
        currency: 'usd',
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const id = `msg_${Date.now()}`;
    const validReq = () => new Request('http://localhost:3000/api/polar/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'webhook-id': id,
        'webhook-timestamp': String(ts),
        'webhook-signature': signWebhook(secret, id, ts, body),
      },
      body,
    });

    const first = await webhookPost(validReq());
    assert.equal(first.status, 202);
    assert.deepEqual(await first.json(), { received: true });

    const retry = await webhookPost(validReq());
    assert.equal(retry.status, 202);
    assert.deepEqual(await retry.json(), { received: true, duplicate: true });

    const tampered = await webhookPost(new Request('http://localhost:3000/api/polar/webhook', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'webhook-id': `${id}_bad`,
        'webhook-timestamp': String(ts),
        'webhook-signature': 'v1,invalidSignature==',
      },
      body,
    }));
    assert.equal(tampered.status, 403);
  } finally {
    if (prevSecret === undefined) delete process.env.POLAR_WEBHOOK_SECRET;
    else process.env.POLAR_WEBHOOK_SECRET = prevSecret;
  }
});

test('Polar webhook and checkout return routes are exempted from Clerk auth redirects in proxy.ts', () => {
  const proxySource = readFileSync(new URL('../../src/proxy.ts', import.meta.url), 'utf8');
  assert.match(proxySource, /"\/api\/polar\/webhook"/);
  assert.match(proxySource, /"\/billing\/return\(\.\*\)"/);
});

