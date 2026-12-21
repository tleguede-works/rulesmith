// The published package carries everything the CLI reads at run time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('the npm package ships src/facts, which the audit reads at run time', () => {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { encoding: 'utf8', shell: process.platform === 'win32' });
  const files: string[] = JSON.parse(out)[0].files.map((f: { path: string }) => f.path);
  for (const name of ['quality', 'rules', 'wording', 'contamination', 'domain-signals', 'overlay-signals', 'guard', 'review']) {
    assert.ok(files.includes(`src/facts/${name}.yaml`), `src/facts/${name}.yaml is missing from the package`);
  }
});
