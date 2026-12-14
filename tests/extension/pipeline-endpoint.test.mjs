import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const {
  PUBLIC_PIPELINE_WS,
  pipelineEndpoint,
  pipelinePermission,
  resolvePipelineEndpoint,
} = createRequire(import.meta.url)('../../extension/sessions/pipeline-endpoint.js');

test('private pipeline accepts TLS, direct LAN gateway, or loopback but rejects arbitrary cleartext and credentials', () => {
  assert.equal(pipelineEndpoint('ws://localhost:18802/stream').hostname, 'localhost');
  assert.equal(pipelineEndpoint('ws://192.168.1.198:18802/stream').host, '192.168.1.198:18802');
  assert.equal(pipelinePermission('ws://localhost:18802/stream'), 'http://localhost:18802/*');
  assert.equal(pipelinePermission('ws://192.168.1.198:18802/stream'), 'http://192.168.1.198:18802/*');
  assert.equal(pipelinePermission('wss://voice.example.com/stream'), 'https://voice.example.com/*');
  for (const value of ['ws://192.168.1.198/stream', 'http://localhost:18802', 'wss://user:secret@voice.example.com', 'ws://localhost.evil.com']) {
    assert.throws(() => pipelineEndpoint(value));
  }
});

test('public WSS server endpoint is used directly without probing localhost or LAN hosts', async () => {
  const probed = [];
  const url = await resolvePipelineEndpoint({
    serverEndpoint: 'wss://dtug20--textone-pipeline-serve.modal.run/stream',
    fetchImpl: async (target) => { probed.push(target); return { ok: true, status: 200 }; },
  });
  assert.equal(url.href, PUBLIC_PIPELINE_WS);
  assert.deepEqual(probed, []);
});

test('unreachable local ws:// endpoint falls back cleanly to public cloud pipeline', async () => {
  const probed = [];
  const url = await resolvePipelineEndpoint({
    serverEndpoint: 'ws://192.168.1.198:18802/stream',
    fetchImpl: async (target) => { probed.push(target); throw new Error('ECONNREFUSED'); },
  });
  assert.deepEqual(probed, ['http://192.168.1.198:18802/health']);
  assert.equal(url.href, PUBLIC_PIPELINE_WS);
});

test('missing server endpoint defaults to public cloud pipeline', async () => {
  const url = await resolvePipelineEndpoint({ serverEndpoint: '' });
  assert.equal(url.href, PUBLIC_PIPELINE_WS);
});
