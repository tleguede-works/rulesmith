import path from 'node:path';
import { parseYaml } from "./yaml.js";
import { readText, listFiles } from "./fsx.js";
export const list = (v) => (Array.isArray(v) ? v.map(String) : []);
/** JavaScript regular expression from a fact; a leading (?i) or (?m) selects flags. */
export function rx(source) {
    const m = source.match(/^\(\?([im]+)\)/);
    return new RegExp(m ? source.slice(m[0].length) : source, m ? m[1] : '');
}
/** Load every src/facts/*.yaml as `{ "<file>.<key>": value }`. */
export function loadFacts(kitRoot) {
    const out = {};
    for (const f of listFiles(path.join(kitRoot, 'src', 'facts'))) {
        if (!f.endsWith('.yaml'))
            continue;
        const data = (parseYaml(readText(path.join(kitRoot, 'src', 'facts', f))) ?? {});
        for (const [k, v] of Object.entries(data))
            out[`${f.replace(/\.yaml$/, '')}.${k}`] = v;
    }
    // Where the template library lives: the audit compares each filled rule file with the template it was copied from.
    out['kit.templates-dir'] = path.join(kitRoot, 'skills', 'rulesmith', 'templates');
    return out;
}
/** Replace `{{fact:key}}`, `{{fact-json:key}}` and `{{fact-lines:key}}` markers. Unknown keys are listed in `unresolved`. */
export function injectFacts(text, facts) {
    const unresolved = [];
    const result = text.replace(/\{\{fact(-json|-lines)?:([^}]+)\}\}/g, (m, json, key) => {
        if (!(key in facts)) {
            unresolved.push(key);
            return m;
        }
        const v = facts[key];
        if (json === '-lines')
            return (Array.isArray(v) ? v : [v]).map((x, i) => `Q${i + 1}. ${String(x)}`).join('\n');
        if (json)
            return JSON.stringify(v);
        return Array.isArray(v) ? v.join(', ') : String(v);
    });
    return { result, unresolved };
}
