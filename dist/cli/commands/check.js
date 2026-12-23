import { RulesmithError, EXIT } from "../core/output.js";
import { readConfig, gateExceptions } from "../core/config.js";
import { loadFacts } from "../core/facts.js";
import { audit, loadRuleSet, checkData } from "../core/rules-audit.js";
import { readRulesState } from "../core/rules-state.js";
import { rulesStanding, readWaiver } from "../core/rules-gate.js";
import { indexTree, headCommit, git } from "../core/git.js";
import { readDiff } from "../core/diff.js";
import { runGates } from "../core/check.js";
import { effective, recordsFor } from "../core/review-store.js";
import { writeTrailer, parseTrailer } from "../core/trailer.js";
import { projectRoot } from "./common.js";
const line = (v) => `${v.severity === 'blocking' ? 'FAIL' : 'WARN'}  ${v.file}:${v.line} ${v.gate} — ${v.rule}: ${v.message}${v.fix ? `\n      fix: ${v.fix}` : ''}`;
/** `rulesmith check`: the commit gate. Audit, then the gates on the diff, then the review record bound to the tree. */
export function runCheck(ctx, args) {
    const root = projectRoot(ctx);
    if (args.commitMsg)
        return runCommitMsg(root, args.commitMsg);
    if (!args.staged && !args.range)
        throw new RulesmithError('E-USAGE-SCOPE', 'check needs a scope', 'rulesmith check --staged | --range <base>', EXIT.USAGE);
    const cfg = readConfig(root);
    const facts = loadFacts(ctx.kitRoot);
    const st = readRulesState(root);
    const rs = loadRuleSet(root, cfg, facts, st.domains);
    // A waived project has no rule set to hold: the audit and the gates are skipped, and every report says so.
    const standing = rulesStanding(ctx.kitRoot, root);
    const waiver = standing === 'waived' ? readWaiver(root) : null;
    const failed = waiver ? [] : audit(rs).filter((c) => c.status === 'fail');
    if (failed.length) {
        return {
            title: 'rulesmith check',
            steps: failed.map((c) => `FAIL  ${c.id} — ${c.detail}`),
            result: `the rule set fails its own audit (${failed.map((c) => c.id).join(', ')}): the gate cannot run on rules that do not hold`,
            next: 'fix the rule files, then run rulesmith audit',
            data: { audit: failed.map((c) => ({ ...checkData(c), offenders: c.offenders })) },
            exit: EXIT.CHECK_FAILED,
        };
    }
    if (standing !== 'approved' && standing !== 'waived') {
        return {
            title: 'rulesmith check',
            result: standing === 'changed' ? 'a rule file changed after approval: the rule set needs a new approval' : 'the rule set was never approved',
            next: 'ask the owner to run `rulesmith approve --by "<name>"` in their own terminal',
            data: { standing }, exit: EXIT.HUMAN_DECISION,
        };
    }
    const diff = readDiff(root, args.staged ? 'staged' : 'range', args.base);
    if (args.staged && diff.files.length === 0) {
        return { title: 'rulesmith check', result: 'nothing is staged', data: { violations: [] }, exit: EXIT.OK };
    }
    const { violations, exemptions } = runGates(waiver ? [] : rs.gates, diff, root, gateExceptions(cfg));
    const blocking = violations.filter((v) => v.severity === 'blocking');
    const warnings = violations.filter((v) => v.severity === 'warn');
    const exemptionLines = exemptions
        .slice(0, 10)
        .map((e) => `EXEMPT  ${e.file} (${e.gate}: ${e.pattern}${e.source === 'config' ? ', config' : ''})${e.reason ? ` — ${e.reason}` : ''}`);
    const waivedNote = waiver ? `NOTE  the rule set is waived (${waiver.by}, ${waiver.at.slice(0, 10)}: ${waiver.reason}): the audit and the gates did not run, and no project rules were enforced` : '';
    const steps = [...(waiver ? [waivedNote] : []), ...[...blocking, ...warnings].map(line)].concat(exemptionLines);
    if (blocking.length || (args.strict && warnings.length)) {
        return {
            title: 'rulesmith check', steps,
            result: `${blocking.length} blocking gate violation(s)${args.strict && warnings.length ? `, ${warnings.length} warning(s) under --strict` : ''}${exemptions.length ? `, ${exemptions.length} exempt file(s)` : ''}`,
            next: 'fix the listed lines, then stage again',
            data: { violations, exemptions, strict: Boolean(args.strict) }, exit: EXIT.CHECK_FAILED,
        };
    }
    if (!args.staged) {
        return {
            title: 'rulesmith check', steps,
            result: waiver ? 'the rule set is waived: no project rules were enforced over this range' : `${rs.gates.length} gate(s) pass over ${diff.files.length} file(s) since ${diff.base ?? 'the root commit'}${exemptions.length ? `, ${exemptions.length} exempt file(s)` : ''}`,
            data: { violations, exemptions, base: diff.base }, exit: EXIT.OK,
        };
    }
    const tree = indexTree(root);
    const record = effective(recordsFor(root, 'staged', tree));
    if (!record || record.result !== 'clean') {
        return {
            title: 'rulesmith check', steps: [...steps, `REVIEW  ${record ? `${record.result} by ${record.reviewer}` : 'no record for this tree'}`],
            result: record ? `the review of this tree is ${record.result}` : 'no reviewer has read this tree',
            next: 'rulesmith review context --staged, then rulesmith review submit --staged',
            data: { violations, exemptions, review: record?.result ?? null, tree }, exit: EXIT.HUMAN_DECISION,
        };
    }
    return {
        title: 'rulesmith check', steps,
        result: waiver ? `the staged tree is reviewed clean by ${record.reviewer}; the rule set is waived, so no project rules were enforced` : `the staged tree passes: ${rs.gates.length} gate(s)${exemptions.length ? `, ${exemptions.length} exempt file(s)` : ''}, reviewed clean by ${record.reviewer}`,
        data: { violations, exemptions, review: 'clean', tree, standing: waiver ? 'waived' : 'approved' }, exit: EXIT.OK,
    };
}
/** `rulesmith check --commit-msg <file>`: append the durable trailer when the tree has a clean review. */
function runCommitMsg(root, file) {
    const tree = indexTree(root);
    const record = effective(recordsFor(root, 'staged', tree));
    if (record?.result === 'clean') {
        const changed = writeTrailer(file, record.reviewer, tree);
        return {
            title: 'rulesmith check --commit-msg',
            result: changed ? `Rulesmith-Reviewed trailer written (${record.reviewer}).` : 'the trailer was already there',
            data: { reviewer: record.reviewer, tree }, exit: EXIT.OK,
        };
    }
    // A message-only amend: the tree is already committed and carries its trailer.
    const head = headCommit(root);
    const headTree = head ? git(root, ['rev-parse', 'HEAD^{tree}'], { allowFail: true }) : '';
    const headMsg = head ? git(root, ['log', '-1', '--format=%B'], { allowFail: true }) : '';
    if (head && headTree === tree && parseTrailer(headMsg)) {
        return { title: 'rulesmith check --commit-msg', result: 'the tree is unchanged and already carries its trailer (message-only amend)', exit: EXIT.OK };
    }
    return {
        title: 'rulesmith check --commit-msg',
        result: 'no clean review record for this tree: the commit would carry no durable trace',
        next: 'rulesmith review context --staged, then rulesmith review submit --staged',
        data: { tree, review: record?.result ?? null }, exit: EXIT.HUMAN_DECISION,
    };
}
