#!/usr/bin/env node
/**
 * Idempotently provisions TexTone's prepaid token top-up catalog on Polar Sandbox:
 * - 1 Meter: "TexTone Credits" (event "credit_usage", sum of "tokens")
 * - 4 Meter Credit benefits (+100k, +500k, +1M, +2.5M tokens with rollover: true)
 * - 4 One-time USD top-up products ($1, $5, $10, $25)
 *
 * Pricing:
 *   $1.00 = 100,000 tokens
 *   Web TTS = 3 tokens / character ($0.00003 / char)
 *   Extension Realtime session = 100,000 tokens / session ($1.00 / session)
 */
import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPolar } from '@polar-sh/sdk/2026-10';

const accessToken = process.env.POLAR_ACCESS_TOKEN;
const environment = (process.env.POLAR_ENVIRONMENT || process.env.POLAR_SERVER || 'sandbox');

if (!accessToken) {
  console.error('POLAR_ACCESS_TOKEN is required in .env');
  process.exit(1);
}
if (environment !== 'sandbox') {
  console.error(`Refusing to run sandbox setup against environment="${environment}".`);
  process.exit(1);
}

const polar = createPolar({ accessToken, environment: 'sandbox' });

const PACKS = [
  { envKey: 'POLAR_TOPUP_1_PRODUCT_ID', dollars: 1, cents: 100, tokens: 100_000, name: 'TexTone Tokens — $1', benefitDesc: '100,000 TexTone tokens ($1)' },
  { envKey: 'POLAR_TOPUP_5_PRODUCT_ID', dollars: 5, cents: 500, tokens: 500_000, name: 'TexTone Tokens — $5', benefitDesc: '500,000 TexTone tokens ($5)' },
  { envKey: 'POLAR_TOPUP_10_PRODUCT_ID', dollars: 10, cents: 1000, tokens: 1_000_000, name: 'TexTone Tokens — $10', benefitDesc: '1,000,000 TexTone tokens ($10)' },
  { envKey: 'POLAR_TOPUP_25_PRODUCT_ID', dollars: 25, cents: 2500, tokens: 2_500_000, name: 'TexTone Tokens — $25', benefitDesc: '2,500,000 TexTone tokens ($25)' },
];

async function ensureCreditMeter() {
  const existing = await polar.meters.list({ limit: 50 });
  const found = existing.items.find((m) => m.name === 'TexTone Credits' && !m.archived_at);
  if (found) {
    console.log('Reusing meter:', found.id, found.name);
    return found;
  }
  const created = await polar.meters.create({
    name: 'TexTone Credits',
    filter: {
      conjunction: 'and',
      clauses: [{ property: 'name', operator: 'eq', value: 'credit_usage' }],
    },
    aggregation: {
      func: 'sum',
      property: 'tokens',
    },
  });
  console.log('Created meter:', created.id, created.name);
  return created;
}

async function ensureBenefit(meterId, pack) {
  const existing = await polar.benefits.list({ limit: 100 });
  const found = existing.items.find(
    (b) => b.type === 'meter_credit' && b.description === pack.benefitDesc,
  );
  if (found) {
    console.log('Reusing benefit:', found.id, found.description);
    return found;
  }
  const created = await polar.benefits.create({
    type: 'meter_credit',
    description: pack.benefitDesc,
    properties: {
      meter_id: meterId,
      units: pack.tokens,
      rollover: true,
    },
  });
  console.log('Created benefit:', created.id, created.description);
  return created;
}

async function ensureProduct(pack, benefitId) {
  const existing = await polar.products.list({ limit: 100, is_archived: false });
  let product = existing.items.find((p) => p.name === pack.name && !p.is_recurring);
  if (!product) {
    product = await polar.products.create({
      name: pack.name,
      description: `Prepaid ${pack.tokens.toLocaleString('en-US')} TexTone tokens (~${Math.floor(pack.tokens / 3).toLocaleString('en-US')} TTS characters or ${pack.dollars} extension session${pack.dollars > 1 ? 's' : ''}).`,
      recurring_interval: null,
      prices: [
        {
          amount_type: 'fixed',
          price_amount: pack.cents,
          price_currency: 'usd',
        },
      ],
      metadata: {
        pack_dollars: pack.dollars,
        tokens: pack.tokens,
      },
    });
    console.log('Created product:', product.id, product.name);
  } else {
    console.log('Reusing product:', product.id, product.name);
  }
  const hasBenefit = (product.benefits || []).some((b) => b.id === benefitId);
  if (!hasBenefit) {
    await polar.products.updateBenefits(product.id, { benefits: [benefitId] });
    console.log('Attached benefit', benefitId, 'to product', product.id);
  }
  return product;
}

function upsertEnvVars(updates) {
  const envPath = resolve(process.cwd(), '.env');
  let content = readFileSync(envPath, 'utf8');
  for (const [key, value] of Object.entries(updates)) {
    const regex = new RegExp(`^${key}=.*$`, 'm');
    if (regex.test(content)) {
      content = content.replace(regex, `${key}=${value}`);
    } else {
      if (!content.endsWith('\n')) content += '\n';
      content += `${key}=${value}\n`;
    }
  }
  writeFileSync(envPath, content, 'utf8');
}

const meter = await ensureCreditMeter();
const envUpdates = {
  POLAR_ENVIRONMENT: 'sandbox',
  POLAR_CREDIT_METER_ID: meter.id,
};

for (const pack of PACKS) {
  const benefit = await ensureBenefit(meter.id, pack);
  const product = await ensureProduct(pack, benefit.id);
  envUpdates[pack.envKey] = product.id;
}

upsertEnvVars(envUpdates);
console.log('Updated .env with Polar Sandbox catalog IDs:');
for (const [k, v] of Object.entries(envUpdates)) {
  console.log(`  ${k}=${v}`);
}

