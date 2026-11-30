#!/usr/bin/env node
// Local check of the plugin and marketplace manifests, used by CI when `claude plugin validate` is not installed.
// It checks what the published schema requires: a name, paths relative to the plugin root that start with "./",
// every referenced path existing, a hooks file whose shape is the documented one, and a marketplace entry per plugin.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? '.');
const problems = [];
const fail = (m) => problems.push(m);
const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const exists = (rel) => fs.existsSync(path.join(root, rel));

const manifestPath = '.claude-plugin/plugin.json';
if (!exists(manifestPath)) fail(`${manifestPath} is missing`);
else {
  const m = read(manifestPath);
  if (!m.name || typeof m.name !== 'string') fail('plugin.json: "name" is required');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(m.name ?? '')) fail('plugin.json: "name" must be lowercase, digits and dashes');
  if (!m.version || !/^\d+\.\d+\.\d+/.test(m.version)) fail('plugin.json: "version" must be semver');
  if (!m.license) fail('plugin.json: "license" is missing');
  for (const key of ['skills', 'agents', 'commands']) {
    const v = m[key];
    if (v === undefined) continue;
    for (const p of Array.isArray(v) ? v : [v]) {
      if (!String(p).startsWith('./')) fail(`plugin.json: "${key}" path "${p}" must start with "./"`);
      if (!exists(p)) fail(`plugin.json: "${key}" path "${p}" does not exist`);
    }
  }
  if (typeof m.hooks === 'string') {
    if (!m.hooks.startsWith('./')) fail('plugin.json: "hooks" path must start with "./"');
    if (!exists(m.hooks)) fail(`plugin.json: hooks file "${m.hooks}" does not exist`);
  }
}

const hooksPath = 'hooks/hooks.json';
if (!exists(hooksPath)) fail(`${hooksPath} is missing`);
else {
  const h = read(hooksPath);
  if (!h.hooks || typeof h.hooks !== 'object') fail('hooks.json: a top-level "hooks" object is required');
  for (const [event, entries] of Object.entries(h.hooks ?? {})) {
    if (!Array.isArray(entries)) { fail(`hooks.json: ${event} must be an array`); continue; }
    for (const e of entries) {
      if (!Array.isArray(e.hooks) || !e.hooks.length) fail(`hooks.json: ${event} entry has no hooks`);
      for (const hook of e.hooks ?? []) if (hook.type !== 'command' || !hook.command) fail(`hooks.json: ${event} hook must be {type:"command", command}`);
    }
  }
}

const marketPath = '.claude-plugin/marketplace.json';
if (!exists(marketPath)) fail(`${marketPath} is missing`);
else {
  const mk = read(marketPath);
  if (!mk.name) fail('marketplace.json: "name" is required');
  if (!mk.owner?.name) fail('marketplace.json: "owner.name" is required');
  if (!Array.isArray(mk.plugins) || !mk.plugins.length) fail('marketplace.json: "plugins" must list at least one entry');
  for (const p of mk.plugins ?? []) {
    if (!p.name) fail('marketplace.json: every entry needs a "name"');
    if (!p.source) fail(`marketplace.json: entry "${p.name}" needs a "source"`);
    else if (!String(p.source).startsWith('./')) fail(`marketplace.json: source "${p.source}" must start with "./"`);
    else if (!exists(String(p.source))) fail(`marketplace.json: source "${p.source}" does not exist`);
  }
}

if (problems.length) {
  console.error(`plugin validation failed (${problems.length}):`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('plugin validation passed');
