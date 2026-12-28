// .rulesmith/config.yaml: commands, profile, tool, language. No command is assumed.
import fs from 'node:fs';
import { parseYaml, stringifyYaml } from "./yaml.js";
import { readText, writeAtomic, sha256 } from "./fsx.js";
import { configPath } from "./paths.js";
import { globToRegExp } from "./glob.js";
import { RulesmithError, EXIT } from "./output.js";
/** The quality dimensions a SonarQube quality gate judges, plus the ones it leaves to other tools. */
export const DIMENSIONS = ['reliability', 'maintainability', 'security', 'hotspots', 'coverage', 'duplication', 'vulnerabilities', 'secrets', 'dead-code'];
export const MEASURES = ['pattern', 'exit', 'lcov'];
export function omissionExceptions(c) {
    return (c.exceptions?.omissions ?? [])
        .map((e) => ({ file: String(e?.file ?? '').trim(), reason: cleanReason(e?.reason) }))
        .filter((e) => e.file !== '')
        .map((e) => ({ file: e.file, ...(e.reason ? { reason: e.reason } : {}) }));
}
/** One-way doors the owner switched off, each with its reason: a weakening, so it enters the approval hash. */
export function allowedDoors(c) {
    return (c.one_way_doors?.allow ?? [])
        .map((a) => ({ id: String(a?.id ?? '').trim(), reason: cleanReason(a?.reason) }))
        .filter((a) => a.id !== '')
        .map((a) => ({ id: a.id, ...(a.reason ? { reason: a.reason } : {}) }))
        .sort((a, b) => a.id.localeCompare(b.id));
}
const cleanReason = (reason) => (typeof reason === 'string' && reason.trim() ? reason.trim() : undefined);
/** Strings and `{ path, reason }` are accepted; blank paths are ignored. */
export function normalizeExceptionList(list) {
    return (list ?? [])
        .map((entry) => (typeof entry === 'string' ? { path: entry } : { path: String(entry?.path ?? ''), reason: cleanReason(entry?.reason) }))
        .filter((entry) => entry.path.trim() !== '')
        .map((entry) => ({ path: entry.path.trim(), ...(entry.reason ? { reason: entry.reason } : {}) }));
}
export function reviewExceptions(c) {
    return [...normalizeExceptionList(c.review_exempt), ...normalizeExceptionList(c.exceptions?.review)];
}
export function gateExceptions(c) {
    return (c.exceptions?.gates ?? [])
        .map((entry) => ({ gate: String(entry?.gate ?? '').trim(), path: String(entry?.path ?? '').trim(), reason: cleanReason(entry?.reason) }))
        .filter((entry) => entry.gate !== '' && entry.path !== '')
        .map((entry) => ({ gate: entry.gate, path: entry.path, ...(entry.reason ? { reason: entry.reason } : {}) }));
}
const stable = (list) => [...list].sort((a, b) => a.path.localeCompare(b.path) || (a.gate ?? '').localeCompare(b.gate ?? '') || (a.reason ?? '').localeCompare(b.reason ?? ''));
/** The exception block as it enters the approval lock: changing it changes the rule-set standing. */
export function exceptionsHash(c) {
    const omissions = omissionExceptions(c).sort((a, b) => a.file.localeCompare(b.file));
    const doors = allowedDoors(c);
    // Absent when empty, so a lock approved before this key existed stays valid.
    // The profile joins the hash only when it is not the owned default, so a lock approved before this key existed stays valid
    // and a switch between owned and guest changes the standing.
    return sha256(JSON.stringify({ review: stable(reviewExceptions(c)), gates: stable(gateExceptions(c)), ...(omissions.length ? { omissions } : {}), ...(doors.length ? { allowed_doors: doors } : {}), ...(c.profile && c.profile !== 'owned' ? { profile: c.profile } : {}) }));
}
/** True when a changed path is exempt from the reviewer's per-file read. */
export const reviewExempt = (c, p) => reviewExceptions(c).some((e) => globToRegExp(e.path).test(p));
export function readConfig(root) {
    const p = configPath(root);
    if (!fs.existsSync(p))
        throw new RulesmithError('E-CONFIG-MISSING', '.rulesmith/config.yaml is missing', 'run rulesmith init', EXIT.MISSING_PREREQ);
    try {
        return parseYaml(readText(p));
    }
    catch (e) {
        throw new RulesmithError('E-CONFIG-PARSE', `config.yaml: ${e.message}`, 'fix the YAML syntax (the subset is documented in cli/core/yaml.ts)');
    }
}
export function writeConfig(root, c) {
    const header = '# Written by rulesmith init. A change to the commands is the owner\'s (rulesmith init --confirm).\n';
    writeAtomic(configPath(root), header + stringifyYaml(c));
}
