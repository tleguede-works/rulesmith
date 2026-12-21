import fs from 'node:fs';
import path from 'node:path';
import { EXIT } from "../core/output.js";
import { readConfig } from "../core/config.js";
import { measure, compare } from "../core/baseline.js";
import { projectDir } from "../core/paths.js";
import { readText, writeAtomic } from "../core/fsx.js";
import { projectRoot, requireHuman } from "./common.js";
export const baselinePath = (root) => path.join(projectDir(root), 'quality-baseline.json');
export const readBaseline = (root) => (fs.existsSync(baselinePath(root)) ? JSON.parse(readText(baselinePath(root))) : null);
/** Measure the quality reference, or run the ratchet. */
export function runBaseline(ctx, args) {
    const root = projectRoot(ctx);
    const cfg = readConfig(root);
    if (args.check) {
        const prior = readBaseline(root);
        if (!prior)
            return { title: 'rulesmith baseline --check', result: 'no baseline recorded', next: 'rulesmith baseline', exit: EXIT.CHECK_FAILED };
        const now = measure(root, cfg, ctx.env, ctx.now());
        const c = compare(prior, now);
        const failed = c.regressions.length > 0;
        return {
            title: 'rulesmith baseline --check',
            steps: [...c.regressions.map((r) => `REGRESSION ${r}`), ...c.improvements.map((i) => `improved ${i}`)],
            result: failed ? `${c.regressions.length} regression(s), ${c.unchanged} unchanged` : `no regression (${c.unchanged} unchanged, ${c.improvements.length} improved)`,
            next: failed ? 'fix the regression, or ask the owner to run rulesmith baseline --update' : undefined,
            data: { regressions: c.regressions, improvements: c.improvements, unchanged: c.unchanged },
            exit: failed ? EXIT.CHECK_FAILED : EXIT.OK,
        };
    }
    if (args.update)
        requireHuman(ctx, 're-measuring the quality baseline');
    else if (readBaseline(root)) {
        // A recorded baseline is the reference the ratchet compares against: re-measuring it is the owner's call,
        // otherwise a regression disappears by re-recording it.
        return { title: 'rulesmith baseline', result: 'a baseline is already recorded; it is not overwritten', next: 'rulesmith baseline --check, or ask the owner to run rulesmith baseline --update', data: { recorded: true }, exit: EXIT.HUMAN_DECISION };
    }
    const b = measure(root, cfg, ctx.env, ctx.now());
    writeAtomic(baselinePath(root), JSON.stringify(b, null, 2) + '\n');
    return {
        title: 'rulesmith baseline',
        steps: [`mode: ${b.mode}`, `gates: ${b.summary.green} green, ${b.summary.red} red, ${b.summary.absent} absent`, ...b.indicators.map((i) => `${i.id}: ${i.value ?? i.status}`)],
        result: `Baseline recorded (${b.mode}).`,
        next: 'report the gates, the mode and every absent to the owner, then draft the rule files under .rulesmith/rules/',
        data: b,
        exit: EXIT.OK,
    };
}
