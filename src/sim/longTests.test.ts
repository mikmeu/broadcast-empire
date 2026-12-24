import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The long tests (*.long.test.ts) run in a workflow of their own (long.yml) on the version's branch, only when a change
// touches what they run on. This keeps its list of paths true as the code grows, and the long tests out of test.yml.

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

const longTests = readdirSync(join(root, 'src/sim'))
  .filter((f) => f.endsWith('.long.test.ts'))
  .map((f) => `src/sim/${f}`)
  .sort();

/** The paths a change must touch for the long tests to run: the `paths` of long.yml, as folders and files. */
const watched = [...read('.github/workflows/long.yml').matchAll(/^ {6}- '([^']+)'$/gm)].map((m) => m[1]!.replace(/\/\*\*$/, ''));

const watches = (file: string) => watched.some((path) => file === path || file.startsWith(`${path}/`));

/** The files a source file imports for real: `import type` and a type-only name list run nothing. */
function importsOf(file: string): string[] {
  const text = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const found: string[] = [];
  const pattern = /(?:^|[\n;])\s*(import|export)\s+(type\s+)?([^'";]*?\bfrom\s*)?['"]([^'"]+)['"]/g;
  for (const [, , typeOnly, , from] of text.matchAll(pattern)) {
    if (typeOnly || !from!.startsWith('.')) continue;
    const base = relative(root, resolve(root, dirname(file), from!.replace(/\?.*$/, '')));
    const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`];
    const hit = candidates.find((c) => existsSync(join(root, c)) && statSync(join(root, c)).isFile());
    if (hit) found.push(hit);
  }
  return found;
}

describe('the long tests', () => {
  it('hold up no build: test.yml leaves them out', () => {
    expect(longTests.length).toBeGreaterThan(0);
    expect(read('.github/workflows/test.yml')).toContain('npm run test:related -- --shard=');
    expect(read('.github/workflows/test.yml')).not.toContain('vitest run');
    // Both ways the script runs vitest, by files and by shard, leave them out.
    const script = read('scripts/testRelated.ts');
    expect(script.match(/\['(run|related)'.*'--exclude', '\*\*\/\*\.long\.test\.ts'/g)).toHaveLength(2);
  });

  it('run only on files that a change to the paths of long.yml reaches', () => {
    const seen = new Set<string>();
    const outside: string[] = [];
    const queue = [...longTests];
    while (queue.length > 0) {
      const file = queue.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      // A test file is itself under a watched folder; what matters is what it pulls in.
      if (!file.endsWith('.test.ts') && !watches(file)) outside.push(file);
      if (/\.tsx?$/.test(file)) queue.push(...importsOf(file));
    }
    // A file here is one the test players run on but a change to it would not run the long tests:
    // add it to the paths of long.yml.
    expect(outside.sort()).toEqual([]);
    // The reading found the files the long tests are known to need.
    expect(seen.has('src/sim/bots.ts')).toBe(true);
    expect(seen.has('src/mods/mapFile.ts')).toBe(true);
  });
});
