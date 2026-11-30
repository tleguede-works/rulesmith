// .rulesmith/config.yaml: commands, profile, tool, language. No command is assumed.
import fs from 'node:fs';
import { parseYaml, stringifyYaml } from './yaml.ts';
import { readText, writeAtomic } from './fsx.ts';
import { configPath } from './paths.ts';
import { RulesmithError, EXIT } from './output.ts';

export interface Commands { build: string | null; lint: string | null; typecheck: string | null; test: string | null }
/** A measured number beyond pass/fail (coverage, duplication, vulnerabilities). `pattern` has one capture group. */
export interface Indicator { id: string; command: string; pattern: string; better: 'higher' | 'lower' }
export interface Config {
  schema_version: number;
  project: string;
  language: string;
  profile: 'owned' | 'guest';
  /** Target tool. Absent means opencode: a project written before a target existed does not change. */
  tool?: 'opencode' | 'claude-code' | 'both';
  confirmed: boolean;
  modules: { name: string; path: string; commands: Commands }[];
  indicators?: Indicator[];
}

export function readConfig(root: string): Config {
  const p = configPath(root);
  if (!fs.existsSync(p)) throw new RulesmithError('E-CONFIG-MISSING', '.rulesmith/config.yaml is missing', 'run rulesmith init', EXIT.MISSING_PREREQ);
  try { return parseYaml(readText(p)) as Config; } catch (e) { throw new RulesmithError('E-CONFIG-PARSE', `config.yaml: ${(e as Error).message}`, 'fix the YAML syntax (the subset is documented in cli/core/yaml.ts)'); }
}

export function writeConfig(root: string, c: Config): void {
  const header = '# Written by rulesmith init. A change to the commands is the owner\'s (rulesmith init --confirm).\n';
  writeAtomic(configPath(root), header + stringifyYaml(c));
}
