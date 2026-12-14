import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const extensionDir = resolve(new URL('../../extension', import.meta.url).pathname);
const manifest = JSON.parse(readFileSync(join(extensionDir, 'manifest.json'), 'utf8'));

test('public extension manifest contains no local or private LAN host permissions or content matches', () => {
  const privateHost = /localhost|127\.0\.0\.1|192\.168\.|10\.\d+\.|172\.(1[6-9]|2\d|3[01])\./;
  for (const field of ['host_permissions', 'optional_host_permissions']) {
    for (const origin of manifest[field] || []) {
      assert.equal(privateHost.test(origin), false, `${field} should not include ${origin}`);
    }
  }
  for (const script of manifest.content_scripts || []) {
    for (const match of script.matches || []) {
      assert.equal(privateHost.test(match), false, `content_scripts.matches should not include ${match}`);
    }
    for (const js of script.js || []) {
      assert.ok(existsSync(join(extensionDir, js)), `missing content script ${js}`);
    }
  }
  assert.ok(manifest.host_permissions.includes('https://textone.id.vn/*'));
  assert.ok(manifest.host_permissions.includes('https://dtug20--textone-pipeline-serve.modal.run/*'));
});

test('public extension manifest declares required store icons and existing assets', () => {
  assert.equal(manifest.manifest_version, 3);
  for (const size of ['16', '32', '48', '128']) {
    const icon = manifest.icons?.[size];
    assert.ok(icon, `missing icon ${size}`);
    assert.ok(existsSync(join(extensionDir, icon)), `icon file does not exist: ${icon}`);
  }
  assert.ok(existsSync(join(extensionDir, manifest.background.service_worker)));
  assert.ok(existsSync(join(extensionDir, manifest.action.default_popup)));
});

