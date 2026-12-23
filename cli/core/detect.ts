// Stack detection: proposes commands. Nothing detected is trusted until the owner confirms it.
import fs from 'node:fs';
import path from 'node:path';
import type { Commands } from './config.ts';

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
