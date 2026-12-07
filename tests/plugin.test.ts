// The generated OpenCode guard: V2 setup, V1 server(), no crash without a context, and fail-closed commits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { cli } from './helpers.ts';
import { witness, ready } from './rules-fixture.ts';

async function project(): Promise<string> {
  const d = await witness();
  await ready(d);
  assert.equal((await cli(['sync'], d)).code, 0);
  return d;
}

function withPath<T>(bin: string, fn: () => Promise<T>): Promise<T> {
  const previous = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${previous ?? ''}`;
  return fn().finally(() => { process.env.PATH = previous; });
}

function shim(dir: string, body: string): void {
  const file = path.join(dir, process.platform === 'win32' ? 'rulesmith.cmd' : 'rulesmith');
  fs.writeFileSync(file, body);
  if (process.platform !== 'win32') fs.chmodSync(file, 0o755);
}

/** A fake rulesmith on PATH: it blocks --no-verify and allows everything else. */
function fakeCli(d: string): string {
  const bin = path.join(d, '.fake-bin');
  fs.mkdirSync(bin, { recursive: true });
  const js = path.join(bin, 'rulesmith.mjs');
  fs.writeFileSync(js, [
    'import fs from "node:fs";',
    'const event = JSON.parse(fs.readFileSync(0, "utf8"));',
    'const command = typeof event?.args?.command === "string" ? event.args.command : "";',
    'const block = command.includes("--no-verify");',
    'process.stdout.write(JSON.stringify({ ok: true, data: block ? { decision: "block", reason: "fake block" } : { decision: "allow" } }));',
    '',
  ].join('\n'));
  if (process.platform === 'win32') shim(bin, `@node "${js}" %*\r\n`);
  else shim(bin, `#!/bin/sh\nexec node "${js}" "$@"\n`);
  return bin;
}

/** A rulesmith that looks missing: no stdout, "not found" on stderr, exit 1. */
function missingCli(d: string): string {
  const bin = path.join(d, '.missing-bin');
  fs.mkdirSync(bin, { recursive: true });
  if (process.platform === 'win32') shim(bin, '@echo rulesmith: not found 1>&2\r\n@exit /b 1\r\n');
  else shim(bin, '#!/bin/sh\necho "rulesmith: not found" >&2\nexit 1\n');
  return bin;
}

async function pluginOf(d: string): Promise<any> {
  const file = path.join(d, '.opencode/plugins/rulesmith-guard.js');
  return (await import(`${pathToFileURL(file).href}?v=${Date.now()}-${Math.random()}`)).default;
}

async function v2Hook(d: string, plugin: any): Promise<(event: unknown) => Promise<void>> {
  const hooks: { fn: (event: unknown) => Promise<void> }[] = [];
  await plugin.setup({ location: { directory: d }, tool: { hook: async (_name: string, fn: (event: unknown) => Promise<void>) => hooks.push({ fn }) } });
  return hooks[0].fn;
}

test('the generated OpenCode plugin exposes a V2 setup hook and never crashes on its own', async () => {
  const d = await project();
  const plugin = await pluginOf(d);
  assert.equal(plugin.id, 'rulesmith.guard');
  assert.equal(typeof plugin.setup, 'function');
  assert.equal(typeof plugin.server, 'function');
  const fn = await v2Hook(d, plugin);
  assert.equal(typeof fn, 'function');
});

test('the V2 hook blocks a commit through the CLI and allows a read', async () => {
  const d = await project();
  const bin = fakeCli(d);
  const plugin = await pluginOf(d);
  const fn = await v2Hook(d, plugin);
  await withPath(bin, async () => {
    await assert.rejects(() => fn({ tool: 'shell', input: { command: 'git commit --no-verify -m x' } }), /fake block/);
    await fn({ tool: 'shell', input: { command: 'echo ok' } });
  });
});

test('the V1 server() hook uses the same decision path', async () => {
  const d = await project();
  const bin = fakeCli(d);
  const plugin = await pluginOf(d);
  const previous = process.cwd();
  process.chdir(d);
  try {
    const hooks = await plugin.server();
    await withPath(bin, async () => {
      await assert.rejects(() => hooks['tool.execute.before']({ tool: 'shell' }, { args: { command: 'git commit --no-verify -m x' } }), /fake block/);
    });
  } finally {
    process.chdir(previous);
  }
});

test('a missing CLI fails closed on a commit and stays silent on another tool', async () => {
  const d = await project();
  fs.rmSync(path.join(d, '.rulesmith', 'local', 'cli'), { force: true });
  const bin = missingCli(d);
  const plugin = await pluginOf(d);
  const fn = await v2Hook(d, plugin);
  await withPath(bin, async () => {
    await assert.rejects(() => fn({ tool: 'shell', input: { command: 'git commit -m x' } }), /CLI was not found/);
    await fn({ tool: 'shell', input: { command: 'echo ok' } });
  });
});
