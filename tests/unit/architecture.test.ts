import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function listSourceFiles(relDir: string): string[] {
  const fullDir = resolve(rootDir, relDir);
  const results: string[] = [];
  for (const entry of readdirSync(fullDir, { withFileTypes: true })) {
    const childRel = join(relDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSourceFiles(childRel));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      results.push(childRel);
    }
  }
  return results;
}

function extractImports(relFile: string): string[] {
  const source = readFileSync(resolve(rootDir, relFile), 'utf8');
  const matches = source.matchAll(/from\s+['"]([^'"]+)['"]/g);
  return Array.from(matches, (m) => m[1] ?? '');
}

describe('module dependency boundaries (client / server / shared)', () => {
  it('prevents client/ from importing server/ or api/', () => {
    for (const file of listSourceFiles('client')) {
      for (const spec of extractImports(file)) {
        expect(spec, `${file} imported ${spec}`).not.toMatch(/(^|\/)server(\/|$)/);
        expect(spec, `${file} imported ${spec}`).not.toMatch(/(^|\/)api(\/|$)/);
      }
    }
  });

  it('prevents server/ from importing client/ or react', () => {
    for (const file of listSourceFiles('server')) {
      for (const spec of extractImports(file)) {
        expect(spec, `${file} imported ${spec}`).not.toMatch(/(^|\/)client(\/|$)/);
        expect(spec, `${file} imported ${spec}`).not.toMatch(/^react(-dom)?(\/|$)/);
      }
    }
  });

  it('keeps shared/ pure without client/, server/, or framework imports', () => {
    for (const file of listSourceFiles('shared')) {
      for (const spec of extractImports(file)) {
        expect(spec, `${file} imported ${spec}`).not.toMatch(/(^|\/)(client|server|api)(\/|$)/);
        expect(spec, `${file} imported ${spec}`).not.toMatch(/^node:|^react/);
      }
    }
  });
});
