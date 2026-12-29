// rulesmith audit: the decided checks on a delivered rule set.
// Each check has a mutation fixture in tests/rules.test.ts. A check that cannot run is `skip`, never `pass`.
import fs from 'node:fs';
import path from 'node:path';
import { readText, parseJsonc } from "./fsx.js";
import { projectFiles } from "./mapper.js";
import { ENTRY_FILE, RULES_DIR, projectDir } from "./paths.js";
import { decisionsDir } from "./rules-state.js";
import { parseGates } from "./gates.js";
import { allowedDoors, gateExceptions, normalizeExceptionList, omissionExceptions, DIMENSIONS, MEASURES } from "./config.js";
import { indicatorProblems } from "./quality.js";
import { partition, scopeProblems, claudeRulePath, claudeRuleContent } from "./scope.js";
import { rx } from "./facts.js";
import { globToRegExp } from "./glob.js";
export { RULES_DIR };
const FILE_AT_START = /^((?:[\w@.-]+\/)*[\w@.-]+\.[A-Za-z][A-Za-z0-9]*)(?::(\d+))?(?::|\s)\s*(.*)$/s;
const FILE_ANYWHERE = /((?:\.rulesmith\/|\.opencode\/|\.claude\/)?(?:[\w@.-]+\/)*[\w@.-]+\.(?:md|json|ya?ml|mjs|ts))\b/;
/** "path:12 message", "path: message" or a sentence that names a file: the file and the line, or null when none is named. */
export function locate(offender) {
    const m = offender.match(FILE_AT_START);
    if (m)
        return { file: m[1], line: m[2] ? Number(m[2]) : null, message: m[3] || offender, offender };
    const any = offender.match(FILE_ANYWHERE);
    return { file: any ? any[1] : null, line: null, message: offender, offender };
}
/** The check as data: every offender located, and the distinct files that carry the problem. */
export function checkData(c) {
    const locations = c.offenders.map(locate);
    return { id: c.id, status: c.status, detail: c.detail, files: [...new Set(locations.map((l) => l.file).filter((f) => !!f))], locations };
}
export const REPORT_FILE = '.rulesmith/project/rules-report.md';
export const BLOCK_START = '<!-- rulesmith:start -->';
export const BLOCK_END = '<!-- rulesmith:end -->';
const MANIFESTS = /(^|\/)(package\.json|go\.mod|Cargo\.toml|pyproject\.toml|requirements\.txt|pom\.xml|build\.gradle(\.kts)?|libs\.versions\.toml|pubspec\.yaml|[^/]+\.csproj|Directory\.Packages\.props)$/;
export function stripManagedBlock(text) {
    const i = text.indexOf(BLOCK_START), j = text.indexOf(BLOCK_END);
    return i >= 0 && j > i ? text.slice(0, i) + text.slice(j + BLOCK_END.length) : text;
}
const readIf = (f) => { try {
    return fs.existsSync(f) ? readText(f) : '';
}
catch {
    return '';
} };
export function loadRuleSet(root, cfg, facts, domains = {}) {
    const dir = path.join(root, RULES_DIR);
    const ruleFiles = new Map();
    if (fs.existsSync(dir)) {
        const walk = (d, rel) => {
            for (const e of fs.readdirSync(d, { withFileTypes: true })) {
                if (e.isDirectory())
                    walk(path.join(d, e.name), `${rel}/${e.name}`);
                else if (e.name.endsWith('.md'))
                    ruleFiles.set(`${rel}/${e.name}`, readText(path.join(d, e.name)));
            }
        };
        walk(dir, RULES_DIR);
    }
    const entry = path.join(root, ENTRY_FILE);
    const files = new Set(projectFiles(root));
    const manifestText = [...files].filter((f) => MANIFESTS.test(f)).map((f) => { try {
        return readText(path.join(root, f));
    }
    catch {
        return '';
    } }).join('\n');
    const parsed = parseGates(ruleFiles);
    return { root, cfg, facts, entryPath: fs.existsSync(entry) ? ENTRY_FILE : null, entryText: fs.existsSync(entry) ? stripManagedBlock(readText(entry)) : '', ruleFiles, files, manifestText, domains, gates: parsed.gates, gateProblems: parsed.problems, report: readIf(path.join(projectDir(root), 'rules-report.md')) };
}
export const deaccent = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const stripCode = (s) => s.replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, ' ')).replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
export const normSection = (s) => deaccent(s).toLowerCase().replace(/[`*_]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const targets = (r) => [...(r.entryPath ? [[r.entryPath, r.entryText]] : []), ...r.ruleFiles.entries()];
const lineOf = (text, index) => text.slice(0, index).split('\n').length;
const asList = (v) => (Array.isArray(v) ? v.map(String) : []);
/** Heading text of a markdown line, without its numbering ("## 3. Types" -> "types"). */
const headingKey = (line) => normSection(line.replace(/^#+\s*\d+(\.\d+)*[.)]?\s*/, '').replace(/^#+\s*/, ''));
/** Every heading of the rule set, by file basename. */
function headings(r) {
    const heads = new Map();
    for (const [f, t] of [...r.ruleFiles.entries(), ...(r.entryPath ? [[r.entryPath, r.entryText]] : [])]) {
        heads.set(path.posix.basename(f), t.split('\n').filter((l) => /^#{1,6}\s/.test(l)).map(headingKey));
    }
    return heads;
}
/** Does `file.md §Section` point at a section that exists in the rule set? */
export function sectionExists(r, ref) {
    const m = ref.match(/^([\w./-]+\.md)\s*§\s*(.+)$/);
    if (!m)
        return { ok: false, why: `"${ref}" is not "file.md §Section"` };
    const base = path.posix.basename(m[1]);
    const hs = headings(r).get(base);
    if (!hs)
        return { ok: false, why: `${m[1]} is not part of the rule set` };
    const want = normSection(m[2]);
    // A prefix names a section when it is a whole leading word, or a stem of 6 letters or more (`§Primitive`): `§R` is not `§Rules`.
    if (want && !hs.some((h) => h === want || (want.length >= 2 && h.startsWith(`${want} `)) || (want.length >= 6 && h.startsWith(want)) || want.startsWith(`${h} `)))
        return { ok: false, why: `${base} has no section "${m[2].trim()}"` };
    return { ok: true };
}
function wiring(r) {
    const id = 'wiring';
    if (r.cfg.profile === 'guest')
        return { id, status: 'skip', detail: 'guest profile: no shared configuration file is touched, so rules are not wired automatically', offenders: [] };
    const tool = r.cfg.tool ?? 'opencode';
    const checks = tool === 'both' ? [openCodeWiring(r, id), claudeWiring(r, id)] : tool === 'claude-code' ? [claudeWiring(r, id)] : [openCodeWiring(r, id)];
    const failed = checks.filter((c) => c.status === 'fail');
    return {
        id,
        status: failed.length ? 'fail' : checks.some((c) => c.status === 'skip') && checks.every((c) => c.status !== 'pass') ? 'skip' : 'pass',
        detail: failed.length ? failed.map((c) => c.detail).join('; ') : checks.map((c) => c.detail).join('; '),
        offenders: failed.flatMap((c) => c.offenders),
    };
}
/** Claude Code reads rule files only through `@` imports of CLAUDE.md. */
function claudeWiring(r, id) {
    const file = path.join(r.root, 'CLAUDE.md');
    if (!fs.existsSync(file))
        return { id, status: 'fail', detail: 'CLAUDE.md is missing: the rule files would load nowhere', offenders: ['run rulesmith wire'] };
    const text = readText(file);
    const imports = new Set([...text.matchAll(/^@(\S+)\s*$/gm)].map((m) => m[1]));
    const offenders = [];
    const { always, scoped } = partition(r.ruleFiles);
    if (r.entryPath && !imports.has(ENTRY_FILE))
        offenders.push('CLAUDE.md does not import AGENTS.md');
    for (const f of always)
        if (!imports.has(f))
            offenders.push(`CLAUDE.md does not import ${f}`);
    for (const s of scoped) {
        if (imports.has(s.file))
            offenders.push(`CLAUDE.md imports the path-scoped ${s.file}, which then loads in every session`);
        if (s.problems.length)
            continue;
        const copy = path.join(r.root, claudeRulePath(s.file));
        if (!fs.existsSync(copy))
            offenders.push(`${claudeRulePath(s.file)} is missing: the path-scoped ${s.file} never loads in Claude Code`);
        else if (readText(copy) !== claudeRuleContent(s))
            offenders.push(`${claudeRulePath(s.file)} differs from ${s.file} (run rulesmith sync)`);
    }
    for (const i of imports)
        if (!fs.existsSync(path.join(r.root, i)))
            offenders.push(`CLAUDE.md imports ${i} which does not exist`);
    return { id, status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'wiring is broken' : `CLAUDE.md imports AGENTS.md and ${always.length} rule file(s)${scoped.length ? `; ${scoped.length} path-scoped rule(s) load from .claude/rules/` : ''}`, offenders: offenders.length ? [...offenders, 'run rulesmith wire'] : [] };
}
function openCodeWiring(r, id) {
    const jsonc = path.join(r.root, 'opencode.jsonc');
    const file = fs.existsSync(jsonc) ? jsonc : path.join(r.root, 'opencode.json');
    if (!fs.existsSync(file))
        return { id, status: 'fail', detail: 'opencode.json is missing: the rule files would load nowhere', offenders: ['run rulesmith wire'] };
    const cfg = parseJsonc(readText(file));
    if (!cfg || typeof cfg !== 'object')
        return { id, status: 'fail', detail: `${path.basename(file)} is not valid JSON`, offenders: [] };
    const ins = cfg.instructions;
    if (!Array.isArray(ins) || ins.length === 0)
        return { id, status: 'fail', detail: 'no "instructions" key: no rule is loaded', offenders: ['run rulesmith wire'] };
    const offenders = [];
    const { always, scoped } = partition(r.ruleFiles);
    if (scoped.length) {
        // Some rules are path-scoped: a glob over the rules folder would load them in every session, so each other file is listed.
        const list = ins.map(String);
        if (list.includes(`${RULES_DIR}/*.md`))
            offenders.push(`instructions load ${RULES_DIR}/*.md, which loads the path-scoped rules in every session`);
        for (const s of scoped)
            if (list.includes(s.file))
                offenders.push(`instructions list the path-scoped ${s.file}, which then loads in every session`);
        for (const f of always)
            if (!list.includes(f))
                offenders.push(`instructions do not load ${f}`);
        if (!fs.existsSync(path.join(r.root, '.opencode', 'plugins', 'rulesmith-rules.js')))
            offenders.push('.opencode/plugins/rulesmith-rules.js is missing: the path-scoped rules never load in OpenCode (run rulesmith sync)');
        return { id, status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'wiring is broken' : `instructions list ${always.length} rule file(s); ${scoped.length} path-scoped rule(s) load through the rules plugin`, offenders: offenders.length ? [...offenders, 'run rulesmith wire'] : [] };
    }
    let covered = false;
    for (const p of ins.map(String)) {
        if (p.includes('*')) {
            if (p.startsWith(`${RULES_DIR}/`))
                covered = r.ruleFiles.size > 0 || (offenders.push(`glob ${p} matches nothing`), false);
        }
        else if (!fs.existsSync(path.join(r.root, p)) && !/^https?:/.test(p))
            offenders.push(`path ${p} does not exist`);
        else if (p.startsWith(`${RULES_DIR}/`))
            covered = true;
    }
    if (!covered && !offenders.length)
        offenders.push(`no entry of "instructions" covers ${RULES_DIR}/`);
    return { id, status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'wiring is broken' : `instructions cover ${r.ruleFiles.size} rule file(s)`, offenders };
}
function index(r) {
    const id = 'index';
    const rows = r.entryText.split('\n').filter((l) => /^\s*\|/.test(l) && !/^\s*\|[\s|:-]*\|?\s*$/.test(l));
    const known = new Set([...r.ruleFiles.keys()].map((f) => path.posix.basename(f)));
    const listed = new Set();
    const offenders = [];
    for (const row of rows)
        for (const cell of row.split('|').slice(1, 3))
            for (const m of cell.matchAll(/`([^`\n]+\.md)`/g)) {
                const name = path.posix.basename(m[1]);
                if (known.has(name))
                    listed.add(name);
                else if (m[1].startsWith(`${RULES_DIR}/`))
                    offenders.push(`the index lists ${m[1]} which does not exist`);
            }
    for (const f of known)
        if (!listed.has(f))
            offenders.push(`${f} is not listed in the entry file index (an unlisted file is never read)`);
    if (r.ruleFiles.size === 0)
        offenders.push(`no rule file in ${RULES_DIR}/`);
    if (!r.entryPath)
        offenders.push(`${ENTRY_FILE} is missing`);
    offenders.push(...scopeProblems(partition(r.ruleFiles).scoped, r.files));
    return { id, status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'the index and the rule files disagree' : `${listed.size} rule file(s) indexed`, offenders };
}
function placeholders(r) {
    const offenders = [];
    for (const [f, t] of targets(r)) {
        const text = stripCode(t);
        for (const re of [/\{\{[^}\n]*\}\}/g, /<<[A-Z_ ]+>>/g, /\b(TODO|FIXME|TBD)\b/g])
            for (const m of text.matchAll(re))
                offenders.push(`${f}:${lineOf(text, m.index)} ${m[0]}`);
        // A template hole survives inside a code span or a `gates:` YAML block too (`{{npm run lint}}`, `on: "{{src glob}}"`).
        // Holes never start with a space; an interpolation such as Angular's `{{ user.name }}` does, and is left alone.
        // Other fenced code (a pasted example) is skipped.
        const code = t.replace(/```(\w*)[^\n]*\n[\s\S]*?```/g, (m, lang) => (/^(ya?ml)?$/i.test(lang) && /^\s*gates:/m.test(m) ? m : m.replace(/[^\n]/g, ' ')));
        for (const m of code.matchAll(/\{\{[^\s{}][^}\n]*\}\}/g)) {
            const at = `${f}:${lineOf(code, m.index)} ${m[0]}`;
            if (!offenders.includes(at))
                offenders.push(at);
        }
    }
    return { id: 'placeholders', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'placeholder residue survived generation' : 'no residue', offenders };
}
function crossRefs(r) {
    const offenders = [];
    const domains = new Set([...asList(r.facts['rules.core-domains']), ...asList(r.facts['rules.optional-domains'])].map((d) => `${d}.md`));
    const present = new Set([...r.ruleFiles.keys()].map((f) => path.posix.basename(f)));
    for (const [f, t] of targets(r)) {
        // Fenced examples are skipped; inline code is read, since rule files cite \`security.md\` §Logging that way.
        const text = t.replace(/```[\s\S]*?```/g, (m) => m.replace(/[^\n]/g, ' '));
        const self = path.posix.basename(f);
        const cited = new Set();
        for (const m of text.matchAll(/`?([\w./-]+\.md)`?\s*§[ \t]*([^\n.;,)|`(]+)/g)) {
            cited.add(m.index + m[0].indexOf('§'));
            const res = sectionExists(r, `${m[1]} §${m[2].trim()}`);
            if (!res.ok)
                offenders.push(`${f}:${lineOf(t, m.index)} ${res.why}`);
        }
        // A bare § names a section of the same file.
        for (const m of text.matchAll(/§[ \t]*([A-Z][^\n.;,)|`(]*)/g)) {
            if (cited.has(m.index) || f === r.entryPath)
                continue;
            const res = sectionExists(r, `${self} §${m[1].trim()}`);
            if (!res.ok)
                offenders.push(`${f}:${lineOf(t, m.index)} ${res.why}`);
        }
        // A rule file of the kit's own domains that this project does not have is a pointer to nothing.
        for (const m of text.matchAll(/`([\w-]+\.md)`/g)) {
            if (domains.has(m[1]) && !present.has(m[1]))
                offenders.push(`${f}:${lineOf(t, m.index)} names ${m[1]}, which this rule set does not have`);
        }
    }
    return { id: 'cross-references', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'a section reference points at nothing' : 'every section reference resolves', offenders };
}
const CONCEPTS = [
    { key: 'duplication', re: /(\d+(?:[.,]\d+)?)\s*%\s*(?:de\s+)?(?:duplication|copi|copypaste)|(?:duplication|max-duplication|threshold)\s*[:=]\s*(\d+(?:[.,]\d+)?)/gi },
    { key: 'coverage', re: /(\d+(?:[.,]\d+)?)\s*%\s*(?:de\s+)?(?:couverture|coverage)|(?:couverture|coverage)\s*(?:>=?|≥|min(?:imum)?)\s*(\d+(?:[.,]\d+)?)\s*%|coverage(?:Threshold)?\s*[:=]\s*(\d+(?:[.,]\d+)?)/gi },
    { key: 'file-size', re: /(?:au[- ]del[aà]s?\s+de|au[- ]dessus\s+de|plus\s+de|over|more\s+than|above)\s+(\d{2,4})\s*(?:lignes|lines)|>\s*(\d{2,4})\s*(?:lignes|lines)|(\d{2,4})\s*lignes\s*(?:et\s+plus|ou\s+plus|\+)|(?:split|refactor|decompos|decoup)\w*\s*(?:at|over|au[- ]del[aà]|au[- ]dessus)\s*(\d{2,4})/gi },
];
function thresholds(r) {
    const found = new Map();
    for (const [f, t] of r.ruleFiles)
        for (const c of CONCEPTS) {
            for (const m of stripCode(t).matchAll(c.re)) {
                const raw = m.slice(1).find(Boolean);
                const v = raw ? parseFloat(raw.replace(',', '.')) : NaN;
                if (!Number.isFinite(v))
                    continue;
                const byVal = found.get(c.key) ?? new Map();
                byVal.set(v, [...(byVal.get(v) ?? []), path.posix.basename(f)]);
                found.set(c.key, byVal);
            }
        }
    const offenders = [...found.entries()].filter(([, v]) => v.size > 1).map(([k, v]) => `${k}: ${[...v.entries()].map(([n, fs_]) => `${n} (${[...new Set(fs_)].join(', ')})`).join(' vs ')}`);
    return { id: 'thresholds', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'two answers to one question: a rule has one value' : 'no contradictory threshold', offenders };
}
// What couples a rule to the tool: its paths, its commands, its markers. The bare word is not coupling (a project may contain a
// folder or a skill named rulesmith).
const COUPLING = /\.rulesmith\b|\brulesmith\s+(?:init|audit|status|check|review|approve|waive|wire|map|baseline|doctor|sync|where|domain|ask|questions|answer|hook|guard|verify|quality|finish|help)\b|<!--\s*rulesmith:/gi;
function toolCoupling(r) {
    const offenders = [];
    for (const [f, t] of targets(r))
        for (const m of t.matchAll(COUPLING))
            offenders.push(`${f}:${lineOf(t, m.index)} names the tool (${m[0].trim()})`);
    return { id: 'no-tool-coupling', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'rule text depends on the tool that produced it' : 'rule files stand alone', offenders: offenders.slice(0, 20) };
}
function contamination(r) {
    const offenders = [];
    const libs = asList(r.facts['contamination.foreign-libraries']);
    const marks = [...asList(r.facts['contamination.process-vocabulary']).map((p) => ['process vocabulary', new RegExp(p, 'i')]), ...asList(r.facts['contamination.self-reference']).map((p) => ['self reference', new RegExp(`\\b${p}\\b`, 'i')])];
    const manifest = r.manifestText.toLowerCase();
    for (const [f, t] of targets(r)) {
        const text = stripCode(t) + ' ' + [...t.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]).join(' ');
        for (const lib of libs)
            if (new RegExp(`(^|[^\\w])${lib.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w])`).test(text) && !manifest.includes(lib.toLowerCase().replace(/\/$/, '')))
                offenders.push(`${f}: ${lib} is not in any manifest of this project`);
        for (const [kind, re] of marks)
            if (re.test(text))
                offenders.push(`${f}: ${kind} "${text.match(re)?.[0]}"`);
        for (const m of t.matchAll(/`([\w.-]+(?:\/[\w.@-]+)+\.[a-z0-9]{1,5})`/g)) {
            if (!r.files.has(m[1]) && !m[1].startsWith('.rulesmith/') && !r.ruleFiles.has(m[1]))
                offenders.push(`${f}:${lineOf(t, m.index)} names ${m[1]} which does not exist in the project`);
        }
    }
    return { id: 'no-contamination', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'a rule sends the agent looking for something this project does not have' : 'every named library, file and symbol belongs to this project', offenders: offenders.slice(0, 20) };
}
function clarity(r) {
    const words = [...asList(r.facts['wording.en']), ...asList(r.facts['wording.fr']), ...asList(r.facts['wording.hedges'])].map((w) => deaccent(w).toLowerCase());
    const reco = String(r.facts['wording.recommendations-heading'] ?? '');
    const offenders = [];
    for (const [f, t] of targets(r)) {
        let inReco = false;
        deaccent(stripCode(t)).split('\n').forEach((line, i) => {
            if (/^#{1,6}\s/.test(line))
                inReco = reco !== '' && deaccent(line.replace(/^#+\s*/, '')).toLowerCase() === deaccent(reco).toLowerCase();
            if (inReco || /^\s*\|?[\s|:-]*$/.test(line))
                return;
            for (const w of words)
                if (new RegExp(`(^|[^a-z])${w.replace(/\s+/g, '\\s+')}(?![a-z])`, 'i').test(line)) {
                    offenders.push(`${f}:${i + 1} "${w}"`);
                    break;
                }
        });
    }
    return { id: 'no-unenforceable-prose', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'vague or hedged wording carries a rule\'s authority and a guess\'s reliability' : 'no vague wording', offenders: offenders.slice(0, 30) };
}
const BUILTIN = new Set(['test', 'start', 'stop', 'restart', 'install', 'ci', 'publish', 'pack', 'version', 'audit', 'exec', 'init', 'run']);
function gatesAreCommands(r) {
    const offenders = [];
    const all = [...r.ruleFiles.values(), r.entryText].join('\n');
    const spans = new Set([...all.matchAll(/`([^`\n]+)`/g)].map((m) => m[1].trim()));
    for (const m of all.matchAll(/```[a-z]*\n([\s\S]*?)```/g))
        for (const l of m[1].split('\n'))
            spans.add(l.trim());
    const commands = [...r.cfg.modules.flatMap((m) => Object.values(m.commands)), ...(r.cfg.indicators ?? []).map((i) => i.command)].filter((c) => !!c);
    offenders.push(...indicatorProblems(r.cfg, DIMENSIONS, MEASURES).map((p) => `config ${p}`));
    for (const c of new Set(commands))
        if (![...spans].some((s) => s === c || s.includes(c)))
            offenders.push(`gate command "${c}" is configured but no rule states it`);
    const entryHasCommands = r.cfg.modules[0]?.commands.test ? r.entryText.includes(r.cfg.modules[0].commands.test) : true;
    if (!entryHasCommands)
        offenders.push('the entry file does not state the test command (a cold session could not answer "how do I test")');
    const dod = asList(r.facts['rules.dod-headings']);
    if (!r.entryText.split('\n').some((l) => /^#{1,6}\s/.test(l) && dod.some((d) => deaccent(l).toLowerCase().includes(d))))
        offenders.push('the entry file has no "Definition of done" section');
    const scripts = new Set();
    for (const f of r.files)
        if (f.endsWith('package.json')) {
            try {
                Object.keys(JSON.parse(readText(path.join(r.root, f))).scripts ?? {}).forEach((n) => scripts.add(n));
            }
            catch { /* unreadable manifest: no scripts */ }
        }
    for (const s of spans) {
        const m = s.match(/^(?:npm run|pnpm run|pnpm|yarn run|yarn|bun run)\s+([\w:.-]+)/);
        if (m && !scripts.has(m[1]) && !BUILTIN.has(m[1]))
            offenders.push(`"${s}" names a script that no package.json defines (a fictional gate)`);
    }
    return { id: 'gates-are-commands', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'a gate is prose, or a command is invented' : 'every gate is a command that exists', offenders };
}
function budget(r) {
    const entryMax = Number(r.facts['rules.entry-max-lines']), fileMax = Number(r.facts['rules.file-max-lines']);
    const offenders = [];
    const entryLines = r.entryText.split('\n').length;
    if (entryLines > entryMax)
        offenders.push(`${ENTRY_FILE} has ${entryLines} lines outside the managed block, ceiling ${entryMax}`);
    let total = 0, always = 0;
    const scoped = new Set(partition(r.ruleFiles).scoped.map((x) => x.file));
    for (const [f, t] of r.ruleFiles) {
        const n = t.split('\n').length;
        total += n;
        if (!scoped.has(f))
            always += n;
        if (n > fileMax)
            offenders.push(`${f} has ${n} lines, ceiling ${fileMax}: trim tutorial prose, or split the file by responsibility`);
    }
    return {
        id: 'budget', status: offenders.length ? 'fail' : 'pass',
        detail: offenders.length ? 'a file is over its ceiling' : `entry ${entryLines} lines; ${r.ruleFiles.size} rule file(s), ${total} lines in total, ${scoped.size ? `${always} loaded every session and ${total - always} in ${scoped.size} path-scoped file(s)` : 'all loaded every session'} (ceiling ${fileMax} per file; the total is reported, not a gate)`,
        offenders,
    };
}
/** The `##` sections of a template, outside its comments and code. A section is conditional when a tag
 *  (`<!-- tech:web -->`) stands right before it, or an "only where … delete this section" comment opens it. */
export function templateSections(text) {
    const out = [];
    // A tag before a heading makes the section conditional; a tag right under a heading opens a platform subsection.
    const CONDITION = /tech:|only where|only for|emit this section only|delete this section/i;
    const OPENS = /only where|only for|emit this section only|delete this section/i;
    let fence = false, comment = false, pending = false, fresh = false;
    for (const line of text.split('\n')) {
        if (/^\s*(```|~~~)/.test(line)) {
            fence = !fence;
            pending = false;
            fresh = false;
            continue;
        }
        if (fence)
            continue;
        if (comment) {
            if (line.includes('-->'))
                comment = false;
            continue;
        }
        if (/^\s*<!--/.test(line)) {
            if (!line.includes('-->'))
                comment = true;
            if (fresh && OPENS.test(line))
                out[out.length - 1].conditional = true;
            else if (!fresh && CONDITION.test(line))
                pending = true;
            continue;
        }
        if (!line.trim())
            continue;
        const h = line.match(/^##\s+(.+?)\s*$/);
        if (h) {
            out.push({ title: h[1], conditional: pending });
            pending = false;
            fresh = true;
            continue;
        }
        pending = false;
        fresh = false;
    }
    return out;
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`);
/** A template heading as a matcher: its holes (`{{Stack}}`, `{{fact:quality.coverage-min}}`) match any filled text. */
const headingMatcher = (title) => new RegExp(`^${title.split(/\{\{[^}]*\}\}/).map((p) => escapeRe(normSection(p))).join('.*')}$`);
/** The `##` sections of a rule file, each with whether it holds anything besides comments. */
function fileSections(text) {
    const out = [];
    let fence = false;
    for (const line of text.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
        if (/^\s*(```|~~~)/.test(line))
            fence = !fence;
        const h = !fence && line.match(/^##\s+(.+?)\s*$/);
        if (h) {
            out.push({ key: headingKey(line), title: h[1], empty: true });
            continue;
        }
        if (!fence && /^#\s/.test(line))
            continue;
        if (out.length && line.trim())
            out[out.length - 1].empty = false;
    }
    return out;
}
/** Every `omitted:` line of the rules report, as written: the owner reads them before approving. */
export const omissionLines = (report) => [...report.matchAll(/omitted:\s*(`?[\w.-]+\.md`?\s*§.+)$/gim)].map((m) => m[1].trim());
/** What the report says was omitted on purpose, per file: the text after `omitted: security.md §`, heading and reason. */
function omissions(report) {
    const out = new Map();
    for (const m of report.matchAll(/omitted:\s*`?([\w.-]+\.md)`?\s*§\s*(.+)$/gim))
        out.set(m[1], [...(out.get(m[1]) ?? []), m[2].trim()]);
    return out;
}
/** An omission names the whole heading (it may hold a dash itself), then a separator and a reason. */
const omissionMatcher = (title) => new RegExp(`^${title.split(/\{\{[^}]*\}\}/).map(escapeRe).join('.+?')}\\s+(?:—|–|-|:)\\s+\\S`, 'i');
/** The reason of an omission line: what follows its separator. */
const reasonOf = (line) => line.replace(/^.*?\s+(?:—|–|-|:)\s+/, '').trim();
/**
 * The omissions a file declares, held to what an omission is for: a section that does not apply to this project, with the
 * reason it does not. One reason per section, no reason copied over many, and at most a share of the template: a file
 * that omits most of its template is another file, and the owner decides that in the approved exceptions.
 */
function omissionProblems(file, base, requiredCount, lines, r) {
    if (!lines.length)
        return [];
    const out = [];
    const minWords = Number(r.facts['rules.omission-reason-min-words'] ?? 3);
    const sameMax = Number(r.facts['rules.omission-same-reason-max'] ?? 2);
    const maxShare = Number(r.facts['rules.max-omitted-share'] ?? 0.5);
    const seen = new Map();
    for (const l of lines) {
        const reason = reasonOf(l);
        if (reason.split(/\s+/).filter(Boolean).length < minWords)
            out.push(`${file}: the omission "${l.slice(0, 60)}" has a reason of fewer than ${minWords} words`);
        const key = deaccent(reason).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
        seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    for (const [reason, n] of seen)
        if (n > sameMax)
            out.push(`${file}: the same reason "${reason.slice(0, 50)}" is given for ${n} omitted sections; each omission states why that section does not apply`);
    const allowed = omissionExceptions(r.cfg).find((e) => e.file === base || e.file === file);
    if (requiredCount > 0 && lines.length / requiredCount > maxShare && !allowed)
        out.push(`${file} omits ${lines.length} of ${requiredCount} template sections (ceiling ${Math.round(maxShare * 100)}%); a file that drops most of its template is another file: keep the sections, or the owner approves the file under exceptions.omissions with a reason`);
    if (allowed && !allowed.reason)
        out.push(`exceptions.omissions "${allowed.file}" needs a reason`);
    return out;
}
const wordIn = (hay, name) => new RegExp(`(^|[^\\w@/-])${escapeRe(name.toLowerCase())}($|[^\\w-])`).test(hay);
/**
 * A technology overlay is required where the project carries its signal (stack-detection.md): the report says it was merged
 * (`overlay: react — …`) and a heading of that overlay stands in a rule file, or says why it does not apply
 * (`no overlay: react — …`). A stack with no overlay in the kit is not covered here: R11 applies to it.
 */
function overlayProblems(r, dir, english) {
    const out = [];
    const manifest = r.manifestText.toLowerCase();
    const minWords = Number(r.facts['rules.omission-reason-min-words'] ?? 3);
    const lines = [...r.report.matchAll(/^\s*[-*]?\s*(no overlay|overlay):\s*`?([\w-]+)(?:\.md)?`?\s*(?:[—–]+|\s-+)\s*(.+)$/gmi)].map((m) => ({ none: /^no/i.test(m[1]), name: m[2].toLowerCase(), reason: m[3].trim() }));
    const heads = new Set([...r.ruleFiles.values()].flatMap((t) => t.replace(/<!--[\s\S]*?-->/g, '').split('\n').filter((l) => /^#{2,5}\s/.test(l)).map(headingKey)));
    const signals = new Map();
    for (const [key, spec] of Object.entries(r.facts)) {
        if (!key.startsWith('overlay-signals.'))
            continue;
        const s = spec;
        signals.set(key.slice('overlay-signals.'.length), { spec: s, found: [
                ...asList(s.dependencies).filter((d) => wordIn(manifest, d)).map((d) => `dependency ${d}`),
                ...asList(s.files).filter((g) => [...r.files].some((f) => globToRegExp(g).test(f))).map((g) => `file ${g}`),
            ] });
    }
    for (const [name, { spec, found }] of signals) {
        const tpl = path.join(dir, 'tech', `${name}.md`);
        if (!fs.existsSync(tpl))
            continue;
        // A more specific stack absorbs this signal: a React runtime inside Angular, Kotlin generated in a Flutter or Expo app,
        // Express under NestJS (stack-detection.md).
        if (!found.length || asList(spec.unless).some((o) => signals.get(o)?.found.length))
            continue;
        const line = lines.find((l) => l.name === name);
        const signal = [...new Set(found)].slice(0, 2).join(', ');
        if (!line) {
            out.push(`overlay ${name} applies (${signal}) and the report has neither "overlay: ${name} — <how it was merged>" nor "no overlay: ${name} — <reason>"`);
            continue;
        }
        if (line.reason.split(/\s+/).filter(Boolean).length < minWords) {
            out.push(`the report line for overlay ${name} has a reason of fewer than ${minWords} words`);
            continue;
        }
        if (line.none || !english)
            continue;
        const titles = templateSections(readText(tpl)).filter((x) => !x.conditional);
        if (titles.length && !titles.some((x) => [...heads].some((h) => headingMatcher(x.title).test(h))))
            out.push(`the report says overlay ${name} was merged, but none of its sections (${titles.slice(0, 3).map((x) => '§' + x.title).join(', ')}) is a heading of any rule file`);
    }
    return out;
}
/**
 * A rule file copied from a template keeps the template's sections. The template is the source (SKILL.md R3): a filled
 * file that dropped a section lost rules, and a section left with a heading and nothing under it reads as covered.
 * A conditional section may go; any other omission is written, with its reason, in the rules report the owner reads.
 * In English the headings are matched by name; in another language, where the headings are translated, by count.
 */
function templateCoverage(r) {
    const id = 'template-coverage';
    const dir = String(r.facts['kit.templates-dir'] ?? '');
    if (!dir || !fs.existsSync(dir))
        return { id, status: 'skip', detail: 'the template library is not reachable from this CLI', offenders: [] };
    const english = /^en\b/i.test(r.cfg.language ?? 'en');
    const omitted = omissions(r.report);
    // The generator notes hold the detection signal, the boundaries and the facts to re-verify: a template used without
    // them is copied blind. The report carries one line per template saying what its notes changed.
    const notes = new Set([...r.report.matchAll(/^\s*[-*]?\s*notes:\s*`?([\w-]+\.md)`?\s*[—–-]+\s*(.{20,})$/gmi)].map((m) => m[1]));
    const needsNotes = (tplText) => /GENERATOR NOTES/.test(tplText);
    const offenders = [];
    const entryTpl = path.join(dir, 'core', 'entry-file.md');
    if (r.entryPath && fs.existsSync(entryTpl) && !notes.has('entry-file.md'))
        offenders.push(`${r.entryPath}: no "notes: entry-file.md — <what its generator notes changed>" line in ${REPORT_FILE}; read the template's notes before filling it`);
    let compared = 0, skipped = 0;
    for (const [f, t] of r.ruleFiles) {
        const sections = fileSections(t);
        for (const s of sections)
            if (s.empty)
                offenders.push(`${f}: §${s.title} has a heading and nothing under it`);
        const base = path.posix.basename(f);
        const tpl = ['core', 'domain'].map((tier) => path.join(dir, tier, base)).find((p) => fs.existsSync(p));
        if (!tpl || base === 'entry-file.md')
            continue;
        compared++;
        const tplText = readText(tpl);
        if (needsNotes(tplText) && !notes.has(base))
            offenders.push(`${f}: no "notes: ${base} — <what its generator notes changed>" line in ${REPORT_FILE}; read the template's notes before filling it`);
        const required = templateSections(tplText).filter((s) => !s.conditional);
        const out = omitted.get(base) ?? [];
        offenders.push(...omissionProblems(f, base, required.length, out, r));
        const isOmitted = (title) => out.some((o) => omissionMatcher(title).test(o));
        skipped += required.filter((s) => isOmitted(s.title)).length;
        if (english) {
            const keys = sections.map((s) => s.key);
            for (const s of required)
                if (!isOmitted(s.title) && !keys.some((k) => headingMatcher(s.title).test(k)))
                    offenders.push(`${f}: the template section §${s.title} is missing; fill it, or record "omitted: ${base} §${s.title} — <reason>" in ${REPORT_FILE}`);
        }
        else {
            const due = required.filter((s) => !isOmitted(s.title)).length;
            if (sections.length < due)
                offenders.push(`${f} has ${sections.length} section(s); its template has ${due} that are neither conditional nor recorded as omitted in ${REPORT_FILE}`);
        }
    }
    offenders.push(...overlayProblems(r, dir, english));
    return {
        id, status: offenders.length ? 'fail' : 'pass',
        detail: offenders.length ? 'a filled template lost sections, or a technology overlay the project needs was not applied: the template is the source' : `${compared} rule file(s) compared with their template${skipped ? `; ${skipped} section(s) omitted with a reason in the report` : ''}`,
        offenders: offenders.slice(0, 20),
    };
}
/** A domain marked not-applicable while the project carries a signal that makes it apply is refused (a thin rule set is a pressure valve). */
function domainSignals(r) {
    const offenders = [];
    const manifest = r.manifestText.toLowerCase();
    const exts = new Set([...r.files].map((f) => path.posix.extname(f).slice(1).toLowerCase()));
    const hasTest = r.cfg.modules.some((m) => !!m.commands.test);
    for (const [domain, s] of Object.entries(r.domains)) {
        if (s.status !== 'not-applicable')
            continue;
        const spec = r.facts[`domain-signals.${domain}`];
        const found = [];
        if (domain === 'testing' && hasTest)
            found.push('a test command is configured');
        if (domain === 'dependency-security' && /"(dependencies|devDependencies)"\s*:\s*\{\s*"|\[dependencies\]|^require\b|^\s*[\w.-]+==|<dependency>|<PackageReference\b|^dependencies:/m.test(r.manifestText))
            found.push('a manifest declares dependencies');
        if (domain === 'cli-design' && /"bin"\s*:|^\s*\[project\.scripts\]|^\s*\[\[bin\]\]/m.test(r.manifestText))
            found.push('a manifest declares a command (bin, [project.scripts] or [[bin]])');
        for (const d of asList(spec?.dependencies))
            if (new RegExp(`(^|[^\\w@/-])${d.toLowerCase().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}($|[^\\w-])`).test(manifest))
                found.push(`dependency ${d}`);
        for (const e of asList(spec?.extensions))
            if (exts.has(e))
                found.push(`*.${e} files`);
        if (found.length)
            offenders.push(`${domain} is marked not-applicable ("${s.reason ?? 'no reason'}") but the project has: ${[...new Set(found)].slice(0, 3).join(', ')}`);
    }
    return { id: 'domain-signals', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'a domain was omitted against the evidence of the project' : 'no omitted domain contradicts the project', offenders };
}
/** A deduced rule cites a line that says something, near words the rule uses: a brace or a blank line proves nothing. */
function citedLineProblems(r, where, evidence, rule, cited, n) {
    const minChars = Number(r.facts['rules.deduced-line-min-chars'] ?? 4);
    const minWord = Number(r.facts['rules.deduced-word-min-length'] ?? 4);
    const line = cited[n - 1] ?? '';
    if (line.replace(/[^A-Za-z0-9]/g, '').length < minChars)
        return [`${where} cites ${evidence}, a line with nothing in it (${JSON.stringify(line.trim().slice(0, 20))}): cite the line that shows the rule`];
    const words = (s) => normSection(s.replace(/([a-z])([A-Z])/g, '$1 $2')).split(' ').filter((w) => w.length >= minWord);
    const window = normSection(cited.slice(Math.max(0, n - 3), n + 2).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2'));
    const ruleWords = words(rule);
    if (ruleWords.length && !ruleWords.some((w) => window.includes(w) || window.includes(w.replace(/s$/, ''))))
        return [`${where} cites ${evidence}, which shares no word with the rule it supports: cite the line that shows it`];
    return [];
}
const STATUS_TAG = /\s\[(deduced|recommended|decided|imposed)(?::\s*([^\]]*?))?\]\s*$/;
/**
 * Rule-level statuses: a rule line may end with [deduced: file:line], [decided: D-004], [imposed: source] or [recommended].
 * Each status needs its evidence; a recommendation is not a rule until the owner accepts it.
 */
function ruleStatuses(r) {
    const offenders = [];
    const reco = deaccent(String(r.facts['wording.recommendations-heading'] ?? '')).toLowerCase();
    const counts = {};
    for (const [f, t] of r.ruleFiles) {
        let inReco = false, fence = false;
        t.split('\n').forEach((line, i) => {
            if (/^```/.test(line)) {
                fence = !fence;
                return;
            }
            if (fence)
                return;
            if (/^#{1,6}\s/.test(line)) {
                inReco = reco !== '' && deaccent(line.replace(/^#+\s*/, '')).toLowerCase() === reco;
                return;
            }
            if (!/^([-*]|\d+[.)])\s/.test(line))
                return;
            const m = line.match(STATUS_TAG);
            if (!m)
                return;
            const [, status, evidence = ''] = m;
            counts[status] = (counts[status] ?? 0) + 1;
            if (status === 'recommended' && !inReco)
                offenders.push(`${f}:${i + 1} is a recommendation outside the recommendations section: it becomes a rule only when the owner accepts it (status decided)`);
            if (status === 'deduced') {
                const e = evidence.match(/^(.+?):(\d+)$/);
                const inProject = !!e && r.files.has(e[1]) && !e[1].startsWith('..');
                if (!e || !inProject)
                    offenders.push(`${f}:${i + 1} is deduced from ${evidence || 'nothing'}: cite an existing file:line`);
                else {
                    const cited = readText(path.join(r.root, e[1])).split('\n');
                    const n = Number(e[2]);
                    if (n < 1 || n > cited.length)
                        offenders.push(`${f}:${i + 1} cites ${evidence}, which has no such line`);
                    else
                        offenders.push(...citedLineProblems(r, `${f}:${i + 1}`, evidence, line.replace(STATUS_TAG, ''), cited, n));
                }
            }
            if (status === 'decided' && !(/^D-\d{3,}$/.test(evidence) && fs.existsSync(path.join(decisionsDir(r.root), `${evidence}.md`))))
                offenders.push(`${f}:${i + 1} is decided but ${evidence || 'no decision'} is not a recorded decision`);
            if (status === 'imposed' && !evidence.trim())
                offenders.push(`${f}:${i + 1} is imposed with no source (standard, contract, law)`);
            else if (status === 'imposed' && asList(r.facts['rules.imposed-vague']).includes(normSection(evidence)))
                offenders.push(`${f}:${i + 1} is imposed by "${evidence}", which names no one: cite the standard, contract or law`);
        });
    }
    const tally = Object.entries(counts).map(([s, n]) => `${n} ${s}`).join(', ');
    return { id: 'rule-statuses', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'a rule status lacks its evidence' : tally || 'no rule carries a status', offenders: offenders.slice(0, 30) };
}
/** A gate whose `rule:` names a section that does not exist is a gate nobody can trace back to a rule. */
function gatesResolve(r) {
    const offenders = [...r.gateProblems];
    if (r.gates.length === 0 && r.ruleFiles.size > 0)
        offenders.push('no gate is declared: no rule is enforced mechanically, so every rule depends on review alone; declare at least one gate in quality-gates.md');
    for (const g of r.gates) {
        if (g.severity === 'warn' && (g.reason ?? '').trim().split(/\s+/).filter(Boolean).length < 3)
            offenders.push(`${g.file}:${g.line} gate "${g.id}" is severity: warn, which never blocks a commit: add "reason:" saying, in at least 3 words, why it only warns`);
        // A blocked agent reads the gate's message, not the rule file: the gate says what to change, or the agent patches the symptom.
        if ((g.fix ?? '').split(/\s+/).filter(Boolean).length < 3)
            offenders.push(`${g.file}:${g.line} gate "${g.id}" has no "fix:": say, in at least 3 words, what the agent changes to repair the cause, so a blocked commit tells it what to do`);
        const res = sectionExists(r, g.rule);
        if (!res.ok)
            offenders.push(`${g.file}:${g.line} gate "${g.id}": ${res.why}`);
        // A glob that matches nothing while the project has files of its extension is a wrong path (`scr/**/*.ts`):
        // the gate would pass forever over nothing. A glob for files the project does not have yet is left alone.
        let on;
        try {
            on = globToRegExp(g.on);
        }
        catch {
            continue;
        }
        if ([...r.files].some((f) => on.test(f)))
            continue;
        const exts = (g.on.match(/\.\{([\w,]+)\}$/)?.[1] ?? g.on.match(/\.(\w+)$/)?.[1] ?? '').split(',').filter(Boolean);
        const present = [...r.files].filter((f) => exts.some((e) => f.endsWith(`.${e}`)));
        if (!present.length && exts.length && r.files.size >= 20)
            offenders.push(`${g.file}:${g.line} gate "${g.id}": on "${g.on}" matches no file, and the project has no *.${exts.join('/')} file at all: the gate governs nothing`);
        if (present.length)
            offenders.push(`${g.file}:${g.line} gate "${g.id}": on "${g.on}" matches no file, while the project has ${present.length} *.${exts.join('/')} file(s) (e.g. ${present[0]}): the path is wrong`);
    }
    return { id: 'gates-resolve', status: offenders.length ? 'fail' : 'pass', detail: offenders.length ? 'a gate points at nothing' : `${r.gates.length} gate(s) resolve to a rule section`, offenders };
}
const UNIVERSAL = /^(\*\*|\*|\*\*\/\*|\*\*\/\*\*)$/;
const CONTROL = [/^\.rulesmith\//, /^\.git\//, /^\.opencode\/(agents|commands|plugins\/rulesmith-guard\.js)/, /^\.claude\//, /^\.env\.local$/];
const isControl = (p) => CONTROL.some((re) => re.test(p));
/** Exceptions are a controlled weakening: named, narrow, reasoned, and never over a control path. */
function exceptions(r) {
    const offenders = [];
    const review = normalizeExceptionList(r.cfg.review_exempt);
    const reviewNew = normalizeExceptionList(r.cfg.exceptions?.review);
    const gates = gateExceptions(r.cfg);
    const checkReview = (entry, where, requireReason) => {
        if (UNIVERSAL.test(entry.path) || isControl(entry.path))
            offenders.push(`${where} "${entry.path}" is too broad or targets a control path`);
        if (requireReason && !entry.reason)
            offenders.push(`${where} "${entry.path}" needs a reason`);
        const glob = globToRegExp(entry.path);
        if (r.files.size > 0 && [...r.files].every((f) => glob.test(f)))
            offenders.push(`${where} "${entry.path}" exempts every project file`);
    };
    for (const e of review)
        checkReview(e, 'review_exempt', false);
    for (const e of reviewNew)
        checkReview(e, 'exceptions.review', true);
    for (const e of gates) {
        if (!e.reason)
            offenders.push(`exceptions.gates "${e.gate}" "${e.path}" needs a reason`);
        const gate = r.gates.find((g) => g.id === e.gate);
        if (!gate) {
            offenders.push(`exceptions.gates names unknown gate "${e.gate}"`);
            continue;
        }
        if (UNIVERSAL.test(e.path) || isControl(e.path))
            offenders.push(`exceptions.gates "${e.gate}" "${e.path}" is too broad or targets a control path`);
        const glob = globToRegExp(e.path);
        const governed = [...r.files].filter((f) => globToRegExp(gate.on).test(f));
        if (governed.length > 0 && governed.every((f) => glob.test(f)))
            offenders.push(`exceptions.gates "${e.gate}" excludes every file the gate governs`);
    }
    for (const g of r.gates)
        for (const e of g.exclude) {
            if (!e.reason)
                offenders.push(`${g.file}:${g.line} gate "${g.id}" exclude "${e.path}" needs a reason`);
            if (UNIVERSAL.test(e.path) || isControl(e.path))
                offenders.push(`${g.file}:${g.line} gate "${g.id}" exclude "${e.path}" is too broad or targets a control path`);
            const glob = globToRegExp(e.path);
            const governed = [...r.files].filter((f) => globToRegExp(g.on).test(f));
            if (governed.length > 0 && governed.every((f) => glob.test(f)))
                offenders.push(`${g.file}:${g.line} gate "${g.id}" exclude "${e.path}" excludes every file the gate governs`);
        }
    for (const e of omissionExceptions(r.cfg))
        if (!e.reason)
            offenders.push(`exceptions.omissions "${e.file}" needs a reason`);
    // A one-way door switched off is a weakening like an exception: a known door, and a reason the owner approves.
    const defaults = new Set((r.facts['guard.one-way-doors'] ?? []).map((d) => d.id));
    for (const a of allowedDoors(r.cfg)) {
        if (!defaults.has(a.id))
            offenders.push(`one_way_doors.allow names unknown door "${a.id}"`);
        if ((a.reason ?? '').split(/\s+/).filter(Boolean).length < 3)
            offenders.push(`one_way_doors.allow "${a.id}" needs a reason of at least 3 words: it lets the agent run an action that cannot be undone`);
    }
    for (const [i, d] of (r.cfg.one_way_doors?.add ?? []).entries()) {
        const at = `one_way_doors.add[${i}]${d?.id ? ` "${d.id}"` : ''}`;
        if (!d?.id || !d?.pattern) {
            offenders.push(`${at} needs an id and a pattern`);
            continue;
        }
        try {
            rx(String(d.pattern));
        }
        catch (e) {
            offenders.push(`${at} pattern does not compile: ${e.message}`);
        }
        if (!String(d.reason ?? '').trim())
            offenders.push(`${at} needs a reason: the agent reads it when it is refused`);
    }
    const total = review.length + reviewNew.length + gates.length + omissionExceptions(r.cfg).length + r.gates.reduce((n, g) => n + g.exclude.length, 0);
    return {
        id: 'exceptions', status: offenders.length ? 'fail' : 'pass',
        detail: offenders.length ? 'an exception is broad, unreasoned, unknown or targets a control path' : total ? `${total} exception(s), all narrow and named` : 'no exception',
        offenders: offenders.slice(0, 30),
    };
}
/**
 * Every row of a table with an "Enforced by" column is a ban. A row enforced by `review` (or nothing) is prose the reviewer
 * must remember; any other cell names a gate, a lint rule or a command. The owner sees the share before approving:
 * a correction that keeps coming back belongs in a gate, not in another line of prose.
 */
export function enforcement(r) {
    const out = { bans: 0, mechanical: 0, review_only: [] };
    for (const [file, text] of r.ruleFiles) {
        let col = -1;
        text.split('\n').forEach((raw, i) => {
            const line = raw.trim();
            if (!line.startsWith('|')) {
                col = -1;
                return;
            }
            const cells = line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
            const at = cells.findIndex((c) => /^enforced by$/i.test(c));
            if (at >= 0) {
                col = at;
                return;
            }
            if (col < 0 || /^:?-+:?$/.test(cells[0] ?? ''))
                return;
            out.bans++;
            const cell = (cells[col] ?? '').replace(/[`*_]/g, '').trim();
            if (!cell || /^(code |human |manual )?review$/i.test(cell) || cell === '—' || cell === '-')
                out.review_only.push({ file, line: i + 1, ban: cells[0].replace(/`/g, '') });
            else
                out.mechanical++;
        });
    }
    return out;
}
export function audit(r) {
    return [wiring, index, placeholders, crossRefs, thresholds, toolCoupling, contamination, clarity, gatesAreCommands, budget, domainSignals, ruleStatuses, gatesResolve, exceptions, templateCoverage].map((c) => c(r));
}
