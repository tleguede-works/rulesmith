// Stack detection: proposes commands. Nothing detected is trusted until the owner confirms it.
import fs from 'node:fs';
import path from 'node:path';
import type { Commands, Indicator } from './config.ts';

export interface Detection { stack: string; commands: Commands; signals: string[]; package_manager: string | null }

const exists = (root: string, f: string) => fs.existsSync(path.join(root, f));

export function detectStack(root: string): Detection {
  const signals: string[] = [];
  const none: Commands = { build: null, lint: null, typecheck: null, test: null };
  if (exists(root, 'package.json')) {
    let scripts: { [k: string]: string } = {};
    try { scripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts ?? {}; } catch { /* unreadable manifest: no scripts */ }
    const pm = exists(root, 'pnpm-lock.yaml') ? 'pnpm' : exists(root, 'yarn.lock') ? 'yarn' : exists(root, 'bun.lockb') || exists(root, 'bun.lock') ? 'bun' : 'npm';
    signals.push(`package.json`, `package manager: ${pm}`);
    const run = (s: string) => (s in scripts ? (pm === 'npm' && s !== 'test' ? `npm run ${s}` : pm === 'npm' ? 'npm test' : `${pm} ${s === 'test' ? 'test' : `run ${s}`}`) : null);
    return { stack: 'node', signals, package_manager: pm, commands: { build: run('build'), lint: run('lint'), typecheck: run('typecheck') ?? run('type-check'), test: run('test') } };
  }
  if (exists(root, 'go.mod')) return { stack: 'go', package_manager: null, signals: ['go.mod'], commands: { build: 'go build ./...', lint: 'go vet ./...', typecheck: null, test: 'go test ./...' } };
  if (exists(root, 'Cargo.toml')) return { stack: 'rust', package_manager: 'cargo', signals: ['Cargo.toml'], commands: { build: 'cargo build', lint: 'cargo clippy', typecheck: 'cargo check', test: 'cargo test' } };
  if (exists(root, 'pyproject.toml') || exists(root, 'requirements.txt')) return { stack: 'python', package_manager: null, signals: ['pyproject.toml or requirements.txt'], commands: { build: null, lint: null, typecheck: null, test: 'python -m pytest' } };
  if (exists(root, 'pom.xml')) return { stack: 'java-maven', package_manager: 'maven', signals: ['pom.xml'], commands: { build: 'mvn -q compile', lint: null, typecheck: null, test: 'mvn -q test' } };
  if (exists(root, 'build.gradle') || exists(root, 'build.gradle.kts')) return { stack: 'java-gradle', package_manager: 'gradle', signals: ['build.gradle'], commands: { build: 'gradle build', lint: null, typecheck: null, test: 'gradle test' } };
  const sln = fs.readdirSync(root).find((f) => /\.(slnx?|csproj)$/.test(f));
  if (sln) return { stack: 'dotnet', package_manager: 'nuget', signals: [sln], commands: { build: 'dotnet build', lint: 'dotnet format --verify-no-changes', typecheck: null, test: 'dotnet test' } };
  if (exists(root, 'pubspec.yaml')) return { stack: 'dart', package_manager: 'pub', signals: ['pubspec.yaml'], commands: { build: null, lint: 'dart analyze', typecheck: null, test: 'dart test' } };
  return { stack: 'unknown', signals: ['no known manifest found'], package_manager: null, commands: none };
}

/**
 * The quality indicators a project's own tools can already measure, proposed like the commands: nothing runs before
 * the owner confirms. Only a tool the project carries (a dependency, a config file, a script) is proposed; a tool it
 * does not have is the rule set's to recommend, as a gate with status `absent`.
 */
export interface IndicatorProposal { indicators: Indicator[]; signals: string[]; sonar: boolean }

export function detectIndicators(root: string, limits: { coverage: number; duplication: number }): IndicatorProposal {
  const out: Indicator[] = [];
  const signals: string[] = [];
  const sonar = exists(root, 'sonar-project.properties');
  if (sonar) signals.push('sonar-project.properties: SonarQube judges this project in its pipeline; the indicators below are its local counterpart');
  if (exists(root, 'package.json')) {
    let pkg: { scripts?: Record<string, string>; dependencies?: Record<string, string>; devDependencies?: Record<string, string> } = {};
    try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch { /* unreadable manifest: nothing proposed */ }
    const scripts = pkg.scripts ?? {};
    const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    const pm = exists(root, 'pnpm-lock.yaml') ? 'pnpm' : exists(root, 'yarn.lock') ? 'yarn' : exists(root, 'bun.lockb') || exists(root, 'bun.lock') ? 'bun' : 'npm';
    const runScript = (s: string): string => (pm === 'npm' ? `npm run ${s}` : `${pm} run ${s}`);
    const coverage = ['test:coverage', 'coverage', 'test:cov'].find((s) => s in scripts);
    if (coverage) {
      out.push({ id: 'coverage', dimension: 'coverage', command: runScript(coverage), measure: 'lcov', report: 'coverage/lcov.info', better: 'higher', threshold: limits.coverage, scope: 'project' });
      signals.push(`script ${coverage}: line coverage read from coverage/lcov.info (the lcov reporter must be on)`);
    }
    if ('jscpd' in deps || exists(root, '.jscpd.json')) {
      out.push({ id: 'duplication', dimension: 'duplication', command: `npx jscpd --threshold ${limits.duplication} src`, measure: 'exit', better: 'lower', scope: 'project' });
      signals.push('jscpd: duplication held to the threshold by its own exit code');
    }
    if ('knip' in deps || exists(root, 'knip.json') || exists(root, 'knip.jsonc')) {
      out.push({ id: 'dead-code', dimension: 'dead-code', command: 'npx knip', measure: 'exit', better: 'lower', scope: 'project' });
      signals.push('knip: unused files, exports and dependencies');
    }
    if (exists(root, 'package-lock.json')) {
      out.push({ id: 'vulnerabilities', dimension: 'vulnerabilities', command: 'npm audit --audit-level=high', measure: 'exit', better: 'lower', scope: 'project' });
      signals.push('package-lock.json: npm audit needs no installation');
    }
  }
  const semgrep = ['.semgrep.yml', '.semgrep.yaml'].find((f) => exists(root, f)) ?? (exists(root, '.semgrep') ? '.semgrep' : null);
  if (semgrep) {
    out.push({ id: 'sast', dimension: 'security', command: `semgrep scan --error --config ${semgrep} --baseline-commit {base}`, measure: 'exit', better: 'lower', scope: 'new-code' });
    signals.push(`${semgrep}: semgrep on the new code only (--baseline-commit)`);
  }
  if (exists(root, '.gitleaks.toml') || exists(root, '.gitleaksignore')) {
    out.push({ id: 'secrets', dimension: 'secrets', command: 'gitleaks git --redact --no-banner', measure: 'exit', better: 'lower', scope: 'project' });
    signals.push('gitleaks config: secrets in the history');
  }
  return { indicators: out, signals, sonar };
}
