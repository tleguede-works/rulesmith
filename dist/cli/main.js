import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { RulesmithError, EXIT, renderError, renderResult } from "./core/output.js";
import { commandHelp, helpMarkdown, helpScreen, COMMANDS } from "./help.js";
import { paint, dim } from "./core/render.js";
import { runInit } from "./commands/init.js";
import { runMap } from "./commands/map.js";
import { runBaseline } from "./commands/baseline.js";
import { runRules } from "./commands/rules.js";
import { runCheck } from "./commands/check.js";
import { runReviewContext, runReviewSubmit } from "./commands/review.js";
import { runHook } from "./commands/hook.js";
import { runGuard } from "./commands/guard.js";
import { runVerify } from "./commands/verify.js";
import { runSync } from "./commands/sync.js";
import { runDoctor } from "./commands/doctor.js";
import { runExceptions } from "./commands/exceptions.js";
import { runSetup } from "./commands/setup.js";
import { runQualityCommand } from "./commands/quality.js";
import { runFinish } from "./commands/finish.js";
const OPTIONS = {
    json: { type: 'boolean' }, version: { type: 'boolean', short: 'v' }, help: { type: 'boolean', short: 'h' }, quiet: { type: 'boolean', short: 'q' },
    'no-color': { type: 'boolean' }, 'no-input': { type: 'boolean' },
    staged: { type: 'boolean' }, range: { type: 'boolean' }, base: { type: 'string' }, signers: { type: 'string' }, review: { type: 'string' }, hook: { type: 'boolean' }, strict: { type: 'boolean' }, quality: { type: 'boolean' }, 'commit-msg': { type: 'string' },
    check: { type: 'boolean' }, update: { type: 'boolean' }, confirm: { type: 'boolean' }, force: { type: 'boolean' },
    profile: { type: 'string' }, tool: { type: 'string' }, language: { type: 'string' }, name: { type: 'string' },
    build: { type: 'string' }, lint: { type: 'string' }, typecheck: { type: 'string' }, test: { type: 'string' },
    domain: { type: 'string' }, text: { type: 'string' }, recommended: { type: 'string' }, options: { type: 'string' },
    answer: { type: 'string' }, by: { type: 'string' }, status: { type: 'string' }, reason: { type: 'string' },
};
async function dispatch(ctx, cmd, pos, v) {
    if (v.tool === 'claude')
        v = { ...v, tool: 'claude-code' };
    if (cmd === 'verify' && v.review !== undefined && !v.review.trim())
        throw new RulesmithError('E-USAGE-REVIEW', '--review needs a command', 'rulesmith verify --base origin/main --review "<reviewer command>"', EXIT.USAGE);
    switch (cmd) {
        case 'init': return runInit(ctx, { profile: v.profile, language: v.language, name: v.name, tool: v.tool, confirm: v.confirm, build: v.build, lint: v.lint, typecheck: v.typecheck, test: v.test, noInput: v['no-input'] });
        case 'map': return runMap(ctx, { check: v.check });
        case 'baseline': return runBaseline(ctx, { check: v.check, update: v.update });
        case 'audit':
        case 'status':
        case 'domain':
        case 'ask':
        case 'questions':
        case 'answer':
        case 'wire':
        case 'where':
        case 'approve':
        case 'waive':
            return runRules(ctx, cmd, pos, { domain: v.domain, text: v.text, recommended: v.recommended, options: v.options, answer: v.answer, by: v.by, status: v.status, reason: v.reason, tool: v.tool });
        case 'check': return runCheck(ctx, { staged: v.staged, range: v.range, base: v.base, hook: v.hook, strict: v.strict, commitMsg: v['commit-msg'] });
        case 'review': {
            const sub = pos[0];
            if (sub === 'context')
                return runReviewContext(ctx, { staged: v.staged, range: v.range, base: v.base });
            if (sub === 'submit')
                return runReviewSubmit(ctx, { staged: v.staged, range: v.range, base: v.base });
            throw new RulesmithError('E-USAGE', `unknown review command "${sub ?? ''}". Valid: context, submit`, 'rulesmith review context --staged', EXIT.USAGE);
        }
        case 'hook': return runHook(ctx, pos[0] ?? 'status', { force: v.force });
        case 'guard': return runGuard(ctx);
        case 'verify': return runVerify(ctx, { base: v.base, signers: v.signers, review: v.review, quality: v.quality });
        case 'quality': return runQualityCommand(ctx, { base: v.base, strict: v.strict });
        case 'finish': return runFinish(ctx);
        case 'sync': return runSync(ctx, { tool: v.tool, check: v.check });
        case 'doctor': return runDoctor(ctx, { strict: v.strict });
        case 'setup': return runSetup(ctx, { tool: v.tool, check: v.check });
        case 'exceptions': return runExceptions(ctx, { check: v.check, strict: v.strict });
    }
    throw new RulesmithError('E-USAGE', `unknown command "${cmd}"`, `valid commands: ${COMMANDS.map((c) => c.name).join(', ')}`, EXIT.USAGE);
}
/** Entry point used by bin/rulesmith.ts and by in-process tests. Returns the exit code. */
export async function main(argv, ctx, io) {
    const theme = { rich: ctx.style.color, unicode: Boolean(ctx.style.unicode) };
    const p = { bold: (s) => paint(theme, 1, s), dim: (s) => dim(theme, s) };
    const version = () => JSON.parse(fs.readFileSync(`${ctx.kitRoot}/package.json`, 'utf8')).version;
    // `-h` anywhere shows help, even next to a flag the parser would refuse.
    const helpFlag = argv.some((a) => a === '-h' || a === '--help');
    let parsed;
    try {
        parsed = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true, strict: true });
    }
    catch (e) {
        if (helpFlag) {
            const target = argv.find((a) => !a.startsWith('-'));
            const h = target ? commandHelp(target, p) : null;
            io.out(h ?? helpScreen(version(), p));
            return target && !h ? EXIT.USAGE : EXIT.OK;
        }
        const err = new RulesmithError('E-USAGE', e.message, 'rulesmith help', EXIT.USAGE);
        io.err(renderError(err, ctx.style));
        return err.exit;
    }
    const style = { ...ctx.style, json: Boolean(parsed.values.json) || ctx.style.json, color: ctx.style.color && !parsed.values['no-color'] };
    const c = { ...ctx, style };
    const [cmd, ...pos] = parsed.positionals;
    if (parsed.values.version) {
        io.out(version());
        return EXIT.OK;
    }
    const wantsHelp = !cmd || parsed.values.help || cmd === 'help';
    if (wantsHelp && !style.json) {
        const target = cmd === 'help' ? pos[0] : parsed.values.help ? cmd : undefined;
        if (target) {
            const h = commandHelp(target, p);
            if (!h) {
                io.err(renderError(new RulesmithError('E-USAGE', `unknown command "${target}"`, 'rulesmith help', EXIT.USAGE), style));
                return EXIT.USAGE;
            }
            io.out(h);
            return EXIT.OK;
        }
        io.out(helpScreen(version(), p));
        return cmd || parsed.values.help ? EXIT.OK : EXIT.USAGE;
    }
    if (!cmd) {
        io.out(helpMarkdown(version()));
        return EXIT.USAGE;
    }
    if (cmd === 'help') {
        io.out(helpMarkdown(version()));
        return EXIT.OK;
    }
    try {
        const r = await dispatch(c, cmd, pos, parsed.values);
        if (r.raw !== undefined) {
            if (r.raw)
                io.out(r.raw);
            return r.exit ?? EXIT.OK;
        }
        const quiet = Boolean(parsed.values.quiet);
        const out = renderResult(quiet ? { ...r, next: undefined } : r, style);
        (style.json || (r.exit ?? 0) === 0 ? io.out : io.err)(out);
        return r.exit ?? EXIT.OK;
    }
    catch (e) {
        if (e instanceof RulesmithError) {
            (style.json ? io.out : io.err)(renderError(e, style));
            return e.exit;
        }
        io.err(renderError(new RulesmithError('E-INTERNAL', e.message, 'report this with the stack trace: https://github.com/tleguede-works/rulesmith/issues', EXIT.INTERNAL), style));
        return EXIT.INTERNAL;
    }
}
