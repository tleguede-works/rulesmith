// Quality baseline and ratchet. The baseline is what the project IS, never what it is required to become.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { buildMap } from "./mapper.js";
import { headCommit, gitVersion } from "./git.js";
import { measureIndicator } from "./quality.js";
const tail = (s) => s.trim().split('\n').slice(-8).join('\n');
function run(cwd, command, env) {
    const t = Date.now();
    const r = spawnSync(command, { cwd, shell: true, encoding: 'utf8', env, timeout: 600000, maxBuffer: 64 * 1024 * 1024 });
    return { code: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, ms: Date.now() - t };
}
/** Derived from the scan, never asked. */
export function deriveMode(hasSource, gates, indicators) {
    if (!hasSource)
        return 'greenfield';
    if (gates.some((g) => g.status === 'red'))
        return 'ratchet';
    if (gates.some((g) => g.status === 'absent') || indicators.some((i) => i.status !== 'measured'))
        return 'greenfield-dette';
    return 'greenfield';
}
/** Run each project-wide indicator and read its number. A new-code indicator measures a change, not the project: it has no baseline. */
export function measureIndicators(root, cfg, env) {
    return (cfg.indicators ?? []).filter((ind) => (ind.scope ?? 'project') === 'project').map((ind) => {
        const m = measureIndicator(root, ind, env, null);
        return { id: ind.id, command: ind.command, status: m.value !== null ? 'measured' : 'failed', value: m.value, better: ind.better, output_tail: m.output_tail };
    });
}
export function measure(root, cfg, env, now) {
    const gates = [];
    for (const m of cfg.modules) {
        for (const id of ['build', 'lint', 'typecheck', 'test']) {
            const command = m.commands[id] ?? null;
            if (!command) {
                gates.push({ module: m.name, id, command: null, status: 'absent', exit_code: null, duration_ms: 0, output_tail: '' });
                continue;
            }
            const r = run(path.join(root, m.path), command, env);
            gates.push({ module: m.name, id, command, status: r.code === 0 ? 'green' : 'red', exit_code: r.code, duration_ms: r.ms, output_tail: tail(r.out) });
        }
    }
    const indicators = measureIndicators(root, cfg, env);
    const map = buildMap(root);
    const hasSource = Object.keys(map.languages).length > 0;
    return {
        schema_version: 1, measured_at: now.toISOString(), head: headCommit(root), tool_versions: { node: process.versions.node, git: gitVersion() },
        mode: deriveMode(hasSource, gates, indicators), has_source: hasSource, gates, indicators,
        summary: { green: gates.filter((g) => g.status === 'green').length, red: gates.filter((g) => g.status === 'red').length, absent: gates.filter((g) => g.status === 'absent').length },
    };
}
/** A regression is what fails: a gate that was green and is red, or an indicator that got worse. A red gate staying red is recorded debt. */
export function compare(base, now) {
    const regressions = [], improvements = [];
    let unchanged = 0;
    for (const g of now.gates) {
        const b = base.gates.find((x) => x.module === g.module && x.id === g.id);
        if (!b)
            continue;
        if (b.status === 'green' && g.status === 'red')
            regressions.push(`${g.module}/${g.id}: was green, now red`);
        else if (b.status === 'green' && g.status === 'absent')
            regressions.push(`${g.module}/${g.id}: was green, its command is now absent`);
        else if (b.status === 'red' && g.status === 'green')
            improvements.push(`${g.module}/${g.id}: was red, now green`);
        else
            unchanged++;
    }
    const ind = compareIndicators(base.indicators, now.indicators);
    regressions.push(...ind.regressions);
    improvements.push(...ind.improvements);
    unchanged += ind.unchanged;
    return { regressions, improvements, unchanged };
}
/** Exact comparison, no rounding: a rounding step never turns a failing measure into a pass. */
export function compareIndicators(base, now) {
    const regressions = [], improvements = [];
    let unchanged = 0;
    for (const i of now) {
        const b = base.find((x) => x.id === i.id);
        if (!b || b.value === null)
            continue;
        if (i.value === null) {
            regressions.push(`${i.id}: was ${b.value}, no longer measurable`);
            continue;
        }
        const worse = i.better === 'higher' ? i.value < b.value : i.value > b.value;
        const better = i.better === 'higher' ? i.value > b.value : i.value < b.value;
        if (worse)
            regressions.push(`${i.id}: ${b.value} -> ${i.value} (${i.better} is better)`);
        else if (better)
            improvements.push(`${i.id}: ${b.value} -> ${i.value}`);
        else
            unchanged++;
    }
    return { regressions, improvements, unchanged };
}
