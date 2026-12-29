// Project map: modules, monorepo tool, languages. Produced by the CLI, checked for freshness.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { detectStack } from './detect.ts';
import type { Commands } from './config.ts';
import { sha256 } from './fsx.ts';
import { parseYaml } from './yaml.ts';
import { headCommit } from './git.ts';
import { RulesmithError, EXIT } from './output.ts';

export interface ModuleInfo { name: string; path: string; stack: string; package_manager: string | null; manifests: string[]; commands: Commands }
export interface ProjectMap {
  schema_version: 1; head: string; fingerprint: string;
  monorepo: { tool: string; globs: string[] };
  modules: ModuleInfo[]; languages: { [ext: string]: number }; top_dirs: { path: string; files: number }[]; file_count: number;
}

const MANIFESTS = ['package.json', 'go.mod', 'Cargo.toml', 'pyproject.toml', 'requirements.txt', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'pubspec.yaml'];
const WORKSPACE_FILES = ['pnpm-workspace.yaml', 'go.work'];
/** Directories whose manifests describe samples or third-party code, never a module of this project. */
const NOT_MODULES = new Set(['fixtures', '__fixtures__', 'testdata', 'examples', 'example', 'samples', 'node_modules', 'vendor', 'third_party', 'dist', 'build', 'target']);
const SOURCE_EXT = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs', 'py', 'go', 'rs', 'java', 'kt', 'dart', 'rb', 'php', 'cs', 'swift', 'c', 'cpp', 'h']);

/** Files Git knows or would add (respects .gitignore, so node_modules and build output stay out). */
export function projectFiles(root: string): string[] {
  const r = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  // An empty list from a Git that did not run would read as a project with no source, and the scan would pick the wrong mode.
  if (r.error || r.status !== 0) throw new RulesmithError('E-PREREQ-GIT', `git ls-files did not run: ${r.error?.message ?? ((r.stderr || '').trim() || `exit ${r.status}`)}`, 'install Git and put it on PATH, then run the command again', EXIT.MISSING_PREREQ);
  // Rulesmith's own folders and the tool files it generates are not the project's source.
  return r.stdout.split('\n').map((l) => l.trim()).filter((l) => l && !/^\.(rulesmith|opencode|claude)\//.test(l)).sort();
}

function monorepoTool(root: string): { tool: string; globs: string[] } {
  const read = (f: string) => (fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8') : null);
  const pnpm = read('pnpm-workspace.yaml');
  if (pnpm) { try { return { tool: 'pnpm-workspaces', globs: (parseYaml(pnpm)?.packages ?? []) as string[] }; } catch { return { tool: 'pnpm-workspaces', globs: [] }; } }
  const pkg = read('package.json');
  if (pkg) {
    try {
      const w = JSON.parse(pkg).workspaces;
      const globs = Array.isArray(w) ? w : Array.isArray(w?.packages) ? w.packages : null;
      if (globs) return { tool: 'npm-workspaces', globs };
    } catch { /* unreadable manifest */ }
  }
  const gw = read('go.work');
  if (gw) return { tool: 'go-work', globs: [...gw.matchAll(/^\s*(?:use\s+)?(\.\/[^\s)]+)\s*$/gm)].map((m) => m[1]) };
  const cargo = read('Cargo.toml');
  if (cargo && /\[workspace\]/.test(cargo)) return { tool: 'cargo-workspace', globs: [...(cargo.match(/members\s*=\s*\[([^\]]*)\]/)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]) };
  return { tool: 'none', globs: [] };
}

const slugOf = (p: string): string => p.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();

export function buildMap(root: string): ProjectMap {
  const files = projectFiles(root);
  const mono = monorepoTool(root);
  // A Flutter project's android/, ios/, web/… are generated platform scaffolding, not modules of their own:
  // their build.gradle.kts would otherwise be read as a second project with its own commands.
  const flutter = fs.existsSync(path.join(root, 'pubspec.yaml'));
  const platform = new Set(['android', 'ios', 'web', 'linux', 'macos', 'windows']);
  const dirs = new Map<string, string[]>();
  // A .NET solution is one module: its project files are modules of their own only where no solution file exists.
  const solution = files.some((f) => /\.slnx?$/.test(f));
  const isManifest = (base: string): boolean => MANIFESTS.includes(base) || /\.slnx?$/.test(base) || (!solution && base.endsWith('.csproj'));
  for (const f of files) {
    const base = path.posix.basename(f);
    if (flutter && platform.has(f.split('/')[0])) continue;
    if (isManifest(base) && f.split('/').length <= 5 && !f.split('/').slice(0, -1).some((seg) => NOT_MODULES.has(seg))) {
      const dir = path.posix.dirname(f);
      dirs.set(dir, [...(dirs.get(dir) ?? []), base]);
    }
  }
  const modules: ModuleInfo[] = [];
  const used = new Set<string>();
  for (const [dir, manifests] of [...dirs.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const det = detectStack(path.join(root, dir));
    let name = dir === '.' ? (mono.tool === 'none' ? 'app' : 'root') : slugOf(dir);
    while (used.has(name)) name += '-2';
    used.add(name);
    modules.push({ name, path: dir, stack: det.stack, package_manager: det.package_manager, manifests: manifests.sort(), commands: det.commands });
  }
  if (modules.length === 0) modules.push({ name: 'app', path: '.', stack: 'unknown', package_manager: null, manifests: [], commands: { build: null, lint: null, typecheck: null, test: null } });

  const languages: { [ext: string]: number } = {};
  const top = new Map<string, number>();
  for (const f of files) {
    const ext = path.posix.extname(f).slice(1).toLowerCase();
    if (SOURCE_EXT.has(ext)) languages[ext] = (languages[ext] ?? 0) + 1;
    const first = f.includes('/') ? f.split('/')[0] : '.';
    top.set(first, (top.get(first) ?? 0) + 1);
  }
  const tracked = [
    ...[...dirs.entries()].flatMap(([d, ms]) => ms.map((m) => (d === '.' ? m : `${d}/${m}`))),
    ...WORKSPACE_FILES.filter((w) => fs.existsSync(path.join(root, w))),
  ].sort();
  const fp = tracked.map((rel) => `${rel}:${sha256(fs.readFileSync(path.join(root, rel), 'utf8'))}`).join('\n');
  return {
    schema_version: 1, head: headCommit(root), fingerprint: sha256(fp), monorepo: mono, modules, languages,
    top_dirs: [...top.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8).map(([p, n]) => ({ path: p, files: n })),
    file_count: files.length,
  };
}

/** Fingerprint only (cheap freshness check: manifests and workspace files changed or not). */
export const currentFingerprint = (root: string): string => buildMap(root).fingerprint;
