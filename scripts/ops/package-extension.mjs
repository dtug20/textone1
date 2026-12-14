#!/usr/bin/env node
/**
 * Validate and package extension/ for public Chrome Web Store distribution.
 * Usage: npm run extension:pack
 */
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(new URL('../..', import.meta.url).pathname);
const extensionDir = join(root, 'extension');
const manifestPath = join(extensionDir, 'manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const errors = [];
if (manifest.manifest_version !== 3) errors.push('manifest_version must be 3');
if (!manifest.version) errors.push('manifest.version is required');
if (!manifest.icons?.['128']) errors.push('icons.128 is required for Chrome Web Store');

const privateHostPattern = /localhost|127\.0\.0\.1|192\.168\.|10\.\d+\.|172\.(1[6-9]|2\d|3[01])\./;
for (const field of ['host_permissions', 'optional_host_permissions']) {
  for (const origin of manifest[field] || []) {
    if (privateHostPattern.test(origin)) {
      errors.push(`${field} must not contain local/private origin: ${origin}`);
    }
  }
}
for (const script of manifest.content_scripts || []) {
  for (const match of script.matches || []) {
    if (privateHostPattern.test(match)) {
      errors.push(`content_scripts.matches must not contain local/private origin: ${match}`);
    }
  }
  for (const js of script.js || []) {
    if (!existsSync(join(extensionDir, js))) errors.push(`Missing content script: ${js}`);
  }
}

const referencedFiles = [
  manifest.background?.service_worker,
  manifest.action?.default_popup,
  ...Object.values(manifest.icons || {}),
  ...Object.values(manifest.action?.default_icon || {}),
].filter(Boolean);
for (const rel of referencedFiles) {
  if (!existsSync(join(extensionDir, rel))) errors.push(`Missing manifest asset: ${rel}`);
}

if (errors.length) {
  console.error('Extension packaging validation failed:');
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

const distDir = join(root, 'dist');
mkdirSync(distDir, { recursive: true });
const outFile = join(distDir, `textone-extension-v${manifest.version}.zip`);
rmSync(outFile, { force: true });

execFileSync(
  'zip',
  ['-r', '-q', outFile, '.', '-x', '*.DS_Store', 'README.md'],
  { cwd: extensionDir, stdio: 'inherit' },
);

console.log(`Packaged TexTone v${manifest.version} -> ${outFile}`);

