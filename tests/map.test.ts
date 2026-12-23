// The project map: a Flutter project's platform folders are scaffolding, not modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { cli, makeProject } from './helpers.ts';

test('a Flutter project maps one module, not its android/ and ios/ platform folders', async () => {
  const d = makeProject();
  execFileSync('git', ['rm', '-q', 'package.json'], { cwd: d });
  execFileSync('git', ['commit', '-qm', 'chore: flutter scaffold'], { cwd: d });
  fs.writeFileSync(path.join(d, 'pubspec.yaml'), 'name: fixture\n');
  for (const p of ['android/build.gradle.kts', 'ios/Runner.xcodeproj/project.pbxproj', 'web/package.json']) {
    fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
    fs.writeFileSync(path.join(d, p), '');
  }
  const r = await cli(['map', '--json'], d);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json.data.modules.map((m: any) => m.name), ['app']);
  assert.equal(r.json.data.modules[0].stack, 'dart');
});

test('a Node monorepo still maps its workspace packages', async () => {
  const d = makeProject();
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ name: 'root', workspaces: ['packages/*'], scripts: { test: 'node --test' } }));
  fs.mkdirSync(path.join(d, 'packages', 'api'), { recursive: true });
  fs.writeFileSync(path.join(d, 'packages', 'api', 'package.json'), JSON.stringify({ name: 'api', scripts: { test: 'node --test' } }));
  const r = await cli(['map', '--json'], d);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json.data.modules.map((m: any) => m.name).sort(), ['packages-api', 'root']);
});

test('a .NET solution maps one module with the dotnet commands, not one module per project file', async () => {
  const d = makeProject();
  execFileSync('git', ['rm', '-q', 'package.json'], { cwd: d });
  execFileSync('git', ['commit', '-qm', 'chore: dotnet scaffold'], { cwd: d });
  for (const p of ['Shop.slnx', 'src/Shop.Api/Shop.Api.csproj', 'tests/Shop.Api.Tests/Shop.Api.Tests.csproj']) {
    fs.mkdirSync(path.dirname(path.join(d, p)), { recursive: true });
    fs.writeFileSync(path.join(d, p), '<Project Sdk="Microsoft.NET.Sdk" />\n');
  }
  const r = await cli(['map', '--json'], d);
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.json.data.modules.map((m: any) => m.name), ['app']);
  assert.equal(r.json.data.modules[0].stack, 'dotnet');
  assert.equal(r.json.data.modules[0].commands.test, 'dotnet test');
});
