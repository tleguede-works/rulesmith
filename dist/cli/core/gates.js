// Machine-readable gates: the optional `gates:` block of a rule file. Parsing and structural validation live here;
// running them against a diff lives in check.ts.
import { parseYaml } from "./yaml.js";
import { globToRegExp } from "./glob.js";
export const GATE_KINDS = ['forbid', 'forbid-import', 'require-import', 'max-lines', 'no-files'];
export const GATE_SEVERITIES = ['blocking', 'warn'];
/** Every fenced `yaml` block of a markdown file, with the line its fence opens on. */
export function yamlBlocks(text) {
    const out = [];
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^\s*```(?:ya?ml)\s*$/i);
        if (!m)
            continue;
        const start = i + 1;
        let end = -1;
        for (let j = i + 1; j < lines.length; j++)
            if (/^\s*```\s*$/.test(lines[j])) {
                end = j;
                break;
            }
        if (end < 0)
            continue;
        out.push({ body: lines.slice(start, end).join('\n'), line: start + 1 });
        i = end;
    }
    return out;
}
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** Parse and structurally validate the gates of every rule file. Section resolution is the audit's job. */
export function parseGates(files) {
    const gates = [];
    const problems = [];
    const ids = new Map();
    for (const [file, text] of files) {
        for (const block of yamlBlocks(text)) {
            if (!/^\s*gates\s*:/m.test(block.body))
                continue;
            let data;
            try {
                data = parseYaml(block.body);
            }
            catch (e) {
                problems.push(`${file}:${block.line} gates block is not valid YAML: ${e.message}`);
                continue;
            }
            if (!isObj(data) || !Array.isArray(data.gates)) {
                problems.push(`${file}:${block.line} a yaml block that mentions gates must hold a "gates:" list`);
                continue;
            }
            data.gates.forEach((raw, i) => {
                const at = `${file}:${block.line} gates[${i}]`;
                if (!isObj(raw)) {
                    problems.push(`${at}: a gate is a mapping`);
                    return;
                }
                const id = typeof raw.id === 'string' ? raw.id.trim() : '';
                if (!id) {
                    problems.push(`${at}: a gate needs an id`);
                    return;
                }
                if (ids.has(id)) {
                    problems.push(`${at}: id "${id}" is already used by ${ids.get(id)}`);
                    return;
                }
                ids.set(id, file);
                const kinds = GATE_KINDS.filter((k) => k in raw);
                if (kinds.length !== 1) {
                    problems.push(`${at} (${id}): exactly one of ${GATE_KINDS.join(', ')} is required, found ${kinds.length}`);
                    return;
                }
                const kind = kinds[0];
                const arg = raw[kind];
                if (kind === 'max-lines') {
                    const n = Number(arg);
                    if (!Number.isInteger(n) || n < 1) {
                        problems.push(`${at} (${id}): max-lines takes a positive integer`);
                        return;
                    }
                }
                else if (kind === 'no-files') {
                    if (arg !== true && arg !== 'true') {
                        problems.push(`${at} (${id}): no-files takes true`);
                        return;
                    }
                }
                else if (typeof arg !== 'string' || arg.trim() === '') {
                    problems.push(`${at} (${id}): ${kind} takes a non-empty string`);
                    return;
                }
                if (kind === 'forbid') {
                    try {
                        new RegExp(String(arg));
                    }
                    catch (e) {
                        problems.push(`${at} (${id}): forbid regex does not compile: ${e.message}`);
                        return;
                    }
                }
                const severity = (raw.severity ?? 'blocking');
                if (!GATE_SEVERITIES.includes(severity)) {
                    problems.push(`${at} (${id}): severity must be ${GATE_SEVERITIES.join(' or ')}`);
                    return;
                }
                const rule = typeof raw.rule === 'string' ? raw.rule.trim() : '';
                if (!rule) {
                    problems.push(`${at} (${id}): a gate names the rule it enforces ("file.md §Section")`);
                    return;
                }
                const on = typeof raw.on === 'string' ? raw.on.trim() : '';
                if (!on) {
                    problems.push(`${at} (${id}): a gate needs a glob in "on"`);
                    return;
                }
                const exclude = [];
                if (raw.exclude !== undefined) {
                    const items = Array.isArray(raw.exclude) ? raw.exclude : [raw.exclude];
                    for (const item of items) {
                        const path = typeof item === 'string' ? item.trim() : isObj(item) ? String(item.path ?? '').trim() : '';
                        const reason = isObj(item) && typeof item.reason === 'string' && item.reason.trim() ? item.reason.trim() : undefined;
                        if (!path) {
                            problems.push(`${at} (${id}): exclude takes a glob or { path, reason }`);
                            continue;
                        }
                        try {
                            globToRegExp(path);
                        }
                        catch (e) {
                            problems.push(`${at} (${id}): exclude glob does not compile: ${e.message}`);
                            continue;
                        }
                        exclude.push({ path, ...(reason ? { reason } : {}) });
                    }
                }
                const reason = typeof raw.reason === 'string' ? raw.reason.trim() : undefined;
                const fix = typeof raw.fix === 'string' && raw.fix.trim() ? raw.fix.trim() : undefined;
                gates.push({ id, rule, on, severity, ...(reason ? { reason } : {}), ...(fix ? { fix } : {}), kind, arg: kind === 'max-lines' ? Number(arg) : String(arg), file, line: block.line, exclude });
            });
        }
    }
    return { gates, problems };
}
