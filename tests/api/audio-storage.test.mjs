import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { z } from 'zod';
import storageClient from '../../src/lib/audio-storage-client.ts';

const { audioStorageEnvShape, createAudioStorageClient } = storageClient;
const credentials = {
  R2_BUCKET_NAME: 'textone-staging',
  R2_ACCESS_KEY_ID: 'example-key',
  R2_SECRET_ACCESS_KEY: 'example-secret',
};

test('the original R2 environment still produces an R2 URL signed for the auto region', async (t) => {
  const accountId = '0123456789abcdef0123456789abcdef';
  const config = z.object(audioStorageEnvShape(undefined)).parse({
    ...credentials,
    R2_ACCOUNT_ID: accountId,
  });
  const storage = createAudioStorageClient(config);
  t.after(() => storage.destroy());

  const command = new GetObjectCommand({ Bucket: config.R2_BUCKET_NAME, Key: 'voices/test.wav' });
  const url = new URL(await getSignedUrl(storage, command));

  assert.equal(url.hostname, `textone-staging.${accountId}.r2.cloudflarestorage.com`);
  assert.equal(url.pathname, '/voices/test.wav');
  assert.match(url.searchParams.get('X-Amz-Credential'), /\/auto\/s3\/aws4_request$/);
});

test('the configured S3 endpoint receives an upload, a signed read, and a delete', async (t) => {
  const requests = [];
  let stored = Buffer.alloc(0);
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    requests.push({ method: request.method, url, headers: request.headers });
    switch (request.method) {
      case 'PUT': {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        stored = Buffer.concat(chunks);
        response.end();
        break;
      }
      case 'GET':
        response.end(stored);
        break;
      case 'DELETE':
        stored = Buffer.alloc(0);
        response.writeHead(204).end();
        break;
      default:
        response.writeHead(405).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });

  const endpoint = `http://127.0.0.1:${server.address().port}/storage/v1/s3`;
  const schema = z.object(audioStorageEnvShape(endpoint));
  assert.equal(schema.safeParse({ ...credentials, S3_ENDPOINT: endpoint }).success, false);
  const config = schema.parse({ ...credentials, S3_ENDPOINT: endpoint, S3_REGION: 'ap-southeast-1' });
  const storage = createAudioStorageClient(config);
  t.after(() => storage.destroy());
  const object = { Bucket: config.R2_BUCKET_NAME, Key: 'voices/audio sample.wav' };
  const audio = Buffer.from('test audio bytes');

  await storage.send(new PutObjectCommand({ ...object, Body: audio, ContentType: 'audio/wav' }));
  const signed = await getSignedUrl(storage, new GetObjectCommand(object));
  const response = await fetch(signed);
  assert.ok(response.ok);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), audio);
  await storage.send(new DeleteObjectCommand(object));

  assert.deepEqual(requests.map(({ method }) => method), ['PUT', 'GET', 'DELETE']);
  for (const { url } of requests) {
    assert.equal(url.pathname, '/storage/v1/s3/textone-staging/voices/audio%20sample.wav');
  }
  assert.match(requests[0].headers.authorization, /\/ap-southeast-1\/s3\/aws4_request/);
  assert.equal(requests[0].headers['content-type'], 'audio/wav');
  assert.equal(requests[0].headers['x-amz-checksum-crc32'], undefined);
  assert.match(requests[1].url.searchParams.get('X-Amz-Credential'), /\/ap-southeast-1\/s3\/aws4_request$/);
  assert.equal(stored.length, 0);
});
