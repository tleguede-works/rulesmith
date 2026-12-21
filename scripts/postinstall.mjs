#!/usr/bin/env node
// After a global install (npm i -g), install the rulesmith skill where OpenCode and Claude Code find it for every
// project (rulesmith setup). A local install, a CI install or RULESMITH_SKIP_SETUP=1 does nothing.
// Never fails the install: a skill that could not be copied is reported, and `rulesmith doctor` says so later.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(root, 'dist', 'bin', 'rulesmith.js');
const global = process.env.npm_config_global === 'true' || process.env.npm_config_location === 'global';
if (global && !process.env.RULESMITH_SKIP_SETUP && !process.env.CI && fs.existsSync(cli)) {
  const r = spawnSync(process.execPath, [cli, 'setup', '--tool', 'both', '--no-color'], { encoding: 'utf8' });
  if (r.status === 0) console.log('rulesmith: the skill is installed for OpenCode and Claude Code (rulesmith setup).');
  else console.warn(`rulesmith: the skill was not installed (${(r.stderr || r.stdout || '').trim().split('\n')[0]}); run rulesmith setup.`);
}
