#!/usr/bin/env node
import path from 'node:path';
import { findKitRoot } from '../cli/core/fsx.ts';
import { main } from '../cli/main.ts';
import { terminalPrompter } from '../cli/core/prompt.ts';
import { terminalStyle } from '../cli/core/render.ts';

const code = await main(process.argv.slice(2), {
  cwd: process.cwd(), kitRoot: findKitRoot(import.meta.url), cliPath: path.resolve(process.argv[1]), env: process.env,
  style: terminalStyle(process.env, Boolean(process.stdout.isTTY), Boolean(process.stderr.isTTY), process.platform), prompter: terminalPrompter(), now: () => new Date(),
}, { out: (s) => console.log(s), err: (s) => console.error(s) });
process.exit(code);
