import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const privateDir = resolve(
  rootDir,
  process.env.PRIVATE_DIR ?? '../replay-policy-simulator-private',
);
const zipPath = resolve(privateDir, 'replay.zip');

const status = execFileSync('git', ['status', '--porcelain'], {
  cwd: rootDir,
  encoding: 'utf8',
}).trim();

if (status.length > 0) {
  console.error('Refusing to package: working tree has uncommitted changes.');
  console.error(status);
  process.exit(1);
}

const trackedFiles = execFileSync('git', ['ls-files'], {
  cwd: rootDir,
  encoding: 'utf8',
})
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line.length > 0);

const BINARY_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.ico']);
const todoMarker = `${'TODO'}(author)`;
const filesWithTodo = [];
for (const relPath of trackedFiles) {
  if (relPath === 'scripts/package.mjs') continue;
  const dotIdx = relPath.lastIndexOf('.');
  if (dotIdx !== -1 && BINARY_EXTENSIONS.has(relPath.slice(dotIdx).toLowerCase())) continue;
  const content = readFileSync(resolve(rootDir, relPath), 'utf8');
  if (content.includes(todoMarker)) {
    filesWithTodo.push(relPath);
  }
}

const allowTodoAuthor = process.argv.includes('--allow-todo-author');
if (filesWithTodo.length > 0) {
  if (!allowTodoAuthor) {
    console.error(`Refusing to package: ${todoMarker} remains in: ${filesWithTodo.join(', ')}`);
    process.exit(1);
  }
  console.warn(
    `WARNING: Packaging pre-review archive with ${todoMarker} in: ${filesWithTodo.join(', ')}. Replace it, commit, and re-run "npm run package" before submission.`,
  );
}

mkdirSync(privateDir, { recursive: true });
execFileSync('git', ['archive', '--format=zip', '--prefix=replay/', '-o', zipPath, 'HEAD'], {
  cwd: rootDir,
  stdio: 'inherit',
});

const zipEntriesRaw = execFileSync('unzip', ['-Z1', zipPath], {
  cwd: rootDir,
  encoding: 'utf8',
});
const entries = zipEntriesRaw
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line.length > 0);
const fileEntries = entries.filter((entry) => !entry.endsWith('/'));

const zipBytes = readFileSync(zipPath);
const sha256 = createHash('sha256').update(zipBytes).digest('hex');

console.log('--- ZIP ARCHIVE LISTING ---');
for (const entry of entries) {
  console.log(entry);
}
console.log('---------------------------');
console.log(`Output: ${zipPath}`);
console.log(`File count: ${fileEntries.length}`);
console.log(`SHA-256: ${sha256}`);
