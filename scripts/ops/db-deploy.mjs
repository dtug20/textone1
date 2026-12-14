import { spawnSync } from 'node:child_process';
import 'dotenv/config';

const url = process.env.DATABASE_URL ?? '';
let host = '';
try {
  host = new URL(url).hostname;
} catch {
  console.error('DATABASE_URL is missing or invalid.');
  process.exit(1);
}

const local = host === 'localhost' || host === '127.0.0.1' || host === '::1';
if (!local && process.env.ALLOW_PRODUCTION_MIGRATE !== '1') {
  console.error(`Refusing to migrate ${host}. This would change the deployed database. Set ALLOW_PRODUCTION_MIGRATE=1 to override.`);
  process.exit(1);
}

const result = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: process.env,
});
process.exit(result.status ?? 1);
