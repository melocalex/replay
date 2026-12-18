import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function resolveBuildId() {
  const fromEnv = process.env.BUILD_ID ?? process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.trim().slice(0, 7);
  }
  try {
    return execFileSync('git', ['rev-parse', '--short=7', 'HEAD'], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

rmSync(resolve(rootDir, 'dist'), { recursive: true, force: true });

execFileSync('npx', ['vite', 'build'], { cwd: rootDir, stdio: 'inherit' });
execFileSync('npx', ['tsc', '-p', 'tsconfig.server.json'], { cwd: rootDir, stdio: 'inherit' });

const buildId = resolveBuildId();
if (buildId) {
  const serverOutDir = resolve(rootDir, 'dist/backend');
  mkdirSync(serverOutDir, { recursive: true });
  writeFileSync(
    resolve(serverOutDir, 'build-info.json'),
    `${JSON.stringify({ buildId }, null, 2)}\n`,
    'utf8',
  );
}
