import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { main } from '../cli/main.ts';
import type { Prompter } from '../cli/core/context.ts';

// Every temporary folder of a test process lives under one root that is removed when the process exits.
const RUN_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'rulesmith-run-'));
for (const k of ['TMPDIR', 'TEMP', 'TMP']) process.env[k] = RUN_ROOT;
process.on('exit', () => { try { fs.rmSync(RUN_ROOT, { recursive: true, force: true }); } catch { /* already gone */ } });

export const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BIN = path.join(KIT, 'bin', 'rulesmith.ts');

export function copyDir(from: string, to: string): void {
  fs.cpSync(from, to, { recursive: true, filter: (s) => !/node_modules|\.git$/.test(s) });
}

export function edit(dir: string, rel: string, fn: (s: string) => string): void {
  const p = path.join(dir, rel);
  fs.writeFileSync(p, fn(fs.readFileSync(p, 'utf8')));
}

export function cleanEnv(extra: { [k: string]: string } = {}): NodeJS.ProcessEnv {
  // A user-level skill install (rulesmith setup) lands in the run folder, never in the real home.
  const env: NodeJS.ProcessEnv = { ...process.env, RULESMITH_HOME: path.join(RUN_ROOT, "home"), ...extra };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

export const yes: Prompter = { interactive: true, confirm: async () => true };
export const no: Prompter = { interactive: true, confirm: async () => false };

/** A fresh Git repository holding a minimal Node project and one commit. */
export function makeProject(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rulesmith-acc-'));
  fs.mkdirSync(path.join(d, 'src'), { recursive: true });
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'fixture-project', version: '1.0.0', type: 'module', scripts: { test: 'node --test' } }, null, 2));
  fs.writeFileSync(path.join(d, 'src', 'app.ts'), 'export const x = 1;\n');
  const g = (...a: string[]) => execFileSync('git', a, { cwd: d, env: cleanEnv(), stdio: 'pipe' });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 'test@example.com'); g('config', 'user.name', 'Test'); g('config', 'commit.gpgsign', 'false');
  g('add', '-A'); g('commit', '-qm', 'chore: base');
  return d;
}

export interface Run { code: number; out: string; err: string; json: any }

/** Like cli(), with extra environment variables (a user home for rulesmith setup). */
export async function cliEnv(args: string[], cwd: string, extra: { [k: string]: string }): Promise<Run> {
  let out = '', err = '';
  const code = await main(args, {
    cwd, kitRoot: KIT, cliPath: BIN, env: cleanEnv(extra), style: { json: false, color: false },
    prompter: { interactive: false, confirm: () => Promise.reject(new Error('no terminal')) }, now: () => new Date('2026-11-30T12:00:00Z'),
  }, { out: (s) => { out += s + '\n'; }, err: (s) => { err += s + '\n'; } });
  return { code, out, err, json: null };
}

/** Run the CLI in-process with an injected prompter (the only way to exercise human confirmation). */
export async function cli(args: string[], cwd: string, prompter: Prompter = { interactive: false, confirm: () => Promise.reject(new Error('no terminal')) }, stdin?: string): Promise<Run> {
  let out = '', err = '';
  const code = await main(args, {
    cwd, kitRoot: KIT, cliPath: BIN, env: cleanEnv(), style: { json: false, color: false }, prompter, now: () => new Date('2026-11-30T12:00:00Z'),
    ...(stdin === undefined ? {} : { readStdin: () => stdin }),
  }, { out: (s) => { out += s + '\n'; }, err: (s) => { err += s + '\n'; } });
  let json: any = null;
  try { json = JSON.parse(out); } catch { /* not a JSON run */ }
  return { code, out, err, json };
}

/** Run the real CLI as a process (exit codes, no TTY, no ANSI). */
export function proc(args: string[], cwd: string, input?: string): { code: number; out: string; err: string } {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8', env: cleanEnv(), ...(input === undefined ? {} : { input }) });
  return { code: r.status ?? -1, out: r.stdout, err: r.stderr };
}

/** git through the real hooks. */
export function gitRun(cwd: string, args: string[]): { code: number; out: string } {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', env: cleanEnv() });
  return { code: r.status ?? -1, out: `${r.stdout}${r.stderr}` };
}

/** A project initialised and confirmed by the owner (injected prompter), with the hooks installed. */
export async function readyProject(profile = 'owned'): Promise<string> {
  const d = makeProject();
  const a = await cli(['init', '--profile', profile], d);
  if (a.code !== 0) throw new Error(`init failed: ${a.out}${a.err}`);
  const b = await cli(['init', '--confirm'], d, yes);
  if (b.code !== 0) throw new Error(`init --confirm failed: ${b.out}${b.err}`);
  return d;
}
