import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Populated automatically by `git archive` via .gitattributes export-subst.
const ARCHIVE_COMMIT_SHORT = '$Format:%h$';

function loadBuildId(): string {
  const fromEnv = process.env.BUILD_ID ?? process.env.VERCEL_GIT_COMMIT_SHA;
  if (fromEnv && fromEnv.trim().length > 0) {
    return fromEnv.trim().slice(0, 7);
  }
  try {
    const dir = dirname(fileURLToPath(import.meta.url));
    const infoPath = resolve(dir, '..', 'build-info.json');
    if (existsSync(infoPath)) {
      const parsed = JSON.parse(readFileSync(infoPath, 'utf8')) as { buildId?: unknown };
      if (typeof parsed.buildId === 'string' && parsed.buildId.length > 0) {
        return parsed.buildId;
      }
    }
  } catch {
    // Ignore file read errors and fall through to archive or dev marker.
  }
  if (!ARCHIVE_COMMIT_SHORT.startsWith('$Format:')) {
    return ARCHIVE_COMMIT_SHORT.slice(0, 7);
  }
  return 'dev';
}

export const BUILD_ID = loadBuildId();
