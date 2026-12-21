import path from 'node:path';
import { parseYaml } from './yaml.ts';
import { readText, listFiles } from './fsx.ts';

export type Facts = { [k: string]: any };

export const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/** JavaScript regular expression from a fact; a leading (?i) or (?m) selects flags. */
export function rx(source: string): RegExp {
  const m = source.match(/^\(\?([im]+)\)/);
  return new RegExp(m ? source.slice(m[0].length) : source, m ? m[1] : '');
}

/** Load every src/facts/*.yaml as `{ "<file>.<key>": value }`. */
export function loadFacts(kitRoot: string): Facts {
  const out: Facts = {};
  for (const f of listFiles(path.join(kitRoot, 'src', 'facts'))) {
    if (!f.endsWith('.yaml')) continue;
    const data = (parseYaml(readText(path.join(kitRoot, 'src', 'facts', f))) ?? {}) as Facts;
    for (const [k, v] of Object.entries(data)) out[`${f.replace(/\.yaml$/, '')}.${k}`] = v;
  }
  // Where the template library lives: the audit compares each filled rule file with the template it was copied from.
  out['kit.templates-dir'] = path.join(kitRoot, 'skills', 'rulesmith', 'templates');
  return out;
}

/** Replace `{{fact:key}}`, `{{fact-json:key}}` and `{{fact-lines:key}}` markers. Unknown keys are listed in `unresolved`. */
export function injectFacts(text: string, facts: Facts): { result: string; unresolved: string[] } {
  const unresolved: string[] = [];
  const result = text.replace(/\{\{fact(-json|-lines)?:([^}]+)\}\}/g, (m, json: string | undefined, key: string) => {
    if (!(key in facts)) { unresolved.push(key); return m; }
    const v = facts[key];
    if (json === '-lines') return (Array.isArray(v) ? v : [v]).map((x, i) => `Q${i + 1}. ${String(x)}`).join('\n');
    if (json) return JSON.stringify(v);
    return Array.isArray(v) ? v.join(', ') : String(v);
  });
  return { result, unresolved };
}
