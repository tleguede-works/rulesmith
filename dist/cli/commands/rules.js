import fs from 'node:fs';
import path from 'node:path';
import { RulesmithError, EXIT } from "../core/output.js";
import { readConfig, exceptionsHash, gateExceptions, reviewExceptions } from "../core/config.js";
import { loadFacts } from "../core/facts.js";
import { audit, enforcement, loadRuleSet, omissionLines, REPORT_FILE, RULES_DIR, checkData } from "../core/rules-audit.js";
/** One line on how the bans are held: the share a gate or a tool runs, and how many only a reviewer remembers. */
const enforcementLine = (e) => e.bans
    ? `Bans held by a gate or a tool: ${e.mechanical} of ${e.bans} (${Math.round((100 * e.mechanical) / e.bans)} %); ${e.review_only.length} by review alone${e.review_only.length ? ': each one a reviewer has to remember, and a gate candidate' : ''}`
    : 'No ban table ("Enforced by") in the rule files';
import { readRulesState, writeRulesState, writeDecision, readLock, hashRuleSet, rulesLockPath } from "../core/rules-state.js";
import { writeAtomic } from "../core/fsx.js";
import { gitUser } from "../core/git.js";
import { readWaiver, writeWaiver, removeWaiver } from "../core/rules-gate.js";
import { projectRoot, requireHuman } from "./common.js";
import { wrap } from "../core/wrap.js";
import { partition } from "../core/scope.js";
import { wireOpenCode as wireOpenCodeScoped, wireClaude as wireClaudeScoped, writeClaudeScoped } from "../../src/adapters/index.js";
import { journeyOf, openMigrationRows } from "../core/journey.js";
import { readBaseline } from "./baseline.js";
import { readMap } from "./map.js";
import { buildMap } from "../core/mapper.js";
const asList = (v) => (Array.isArray(v) ? v.map(String) : []);
const auditLines = (cs) => cs.flatMap((c) => [`${c.status.toUpperCase().padEnd(5)} ${c.id} — ${c.detail}`, ...c.offenders.map((o) => `        ${o}`)]);
function load(ctx) {
    const root = projectRoot(ctx);
    const cfg = readConfig(root);
    const facts = loadFacts(ctx.kitRoot);
    const st = readRulesState(root);
    return { root, cfg, facts, rs: loadRuleSet(root, cfg, facts, st.domains), st };
}
const CHANGED_AFTER_APPROVAL = 'a rule file changed after approval: it needs a new approval';
/** The owner's path: the situation comes from the recorded baseline, else the map, else the files Git sees. */
function journeyFor(root, cfg, st, agentTodo, approval) {
    const baseline = readBaseline(root);
    const map = readMap(root);
    const hasSource = baseline ? baseline.has_source : map ? Object.keys(map.languages).length > 0 : Object.keys(buildMap(root).languages).length > 0;
    const migration = path.join(root, 'MIGRATION.md');
    return journeyOf({
        hasSource, baseline, cfg, approval, agentTodo,
        openQuestions: st.questions.filter((q) => q.status === 'open').length,
        askedQuestions: st.questions.length,
        migrationRows: openMigrationRows(fs.existsSync(migration) ? fs.readFileSync(migration, 'utf8') : null),
    });
}
const STEP_KIND = { done: 'done', now: 'doing', todo: 'todo' };
/** The path as a person reads it: one line per step, who acts, and where they stand (in words too: the plain theme has no marks). */
function journeyLines(j) {
    return [
        { kind: 'info', text: j.situation === 'new-project' ? `New project: ${j.why}` : `Existing project: ${j.why}` },
        ...j.steps.map((x) => ({ kind: STEP_KIND[x.state], text: `${x.who === 'owner' ? 'you   ' : 'agent '} ${x.label}${x.detail ? ` — ${x.detail}` : ''}${x.state === 'todo' ? '' : ` [${x.state === 'done' ? 'done' : 'next'}]`}` })),
    ];
}
/** Everything that stops `status` from being green, with the exit code each reason carries. */
function blockers(root, rs, st, facts, cfgConfirmed) {
    const domains = [...asList(facts['rules.core-domains']), ...asList(facts['rules.optional-domains'])];
    const human = [], check = [];
    if (!cfgConfirmed)
        human.push('the owner has not confirmed the commands (rulesmith init --confirm)');
    for (const d of domains) {
        const s = st.domains[d];
        if (!s)
            check.push(`domain ${d} has no status (write ${RULES_DIR}/${d}.md then rulesmith domain ${d} --status covered, or --status not-applicable|unknown-blocking --reason "<signal>")`);
        else if (s.status === 'unknown-blocking')
            human.push(`domain ${d} is unknown-blocking: ${s.reason ?? 'no reason given'}`);
        else if (s.status === 'covered' && !rs.ruleFiles.has(`${RULES_DIR}/${d}.md`))
            check.push(`domain ${d} is marked covered but ${RULES_DIR}/${d}.md does not exist`);
        else if (s.status === 'covered' && !rs.ruleFiles.get(`${RULES_DIR}/${d}.md`).trim())
            check.push(`domain ${d} is marked covered but ${RULES_DIR}/${d}.md is empty`);
    }
    for (const q of st.questions.filter((x) => x.status === 'open'))
        human.push(`question ${q.id} (${q.domain}) is open`);
    const checks = audit(rs);
    for (const c of checks.filter((x) => x.status === 'fail'))
        check.push(`audit ${c.id} fails`);
    const lock = readLock(root);
    let approval = 'none';
    if (lock) {
        const now = hashRuleSet(rs.ruleFiles, rs.entryText, exceptionsHash(rs.cfg));
        approval = JSON.stringify(now) === JSON.stringify(lock.files) ? 'approved' : 'changed';
        if (approval === 'changed')
            human.push(CHANGED_AFTER_APPROVAL);
    }
    return { human, check, checks, approval, lock };
}
/** What blocks status, one object each: who acts, which check or domain, which files and lines, and the command or action that fixes it. */
function problemsOf(b, st) {
    const out = [];
    for (const c of b.checks.filter((x) => x.status === 'fail')) {
        const d = checkData(c);
        out.push({ owner: 'agent', kind: 'audit', id: c.id, message: c.detail, files: d.files, locations: d.locations, fix: 'fix each location in its rule file, then run rulesmith audit' });
    }
    for (const x of b.check) {
        const dom = x.match(/^domain (\S+) (has no status|is marked covered)/);
        if (dom)
            out.push({ owner: 'agent', kind: 'domain', id: dom[1], message: x, files: x.includes('.md') ? [`${RULES_DIR}/${dom[1]}.md`] : [], locations: [], fix: `write ${RULES_DIR}/${dom[1]}.md, then rulesmith domain ${dom[1]} --status covered; or --status not-applicable --reason "<signal>"` });
    }
    for (const x of b.human) {
        const q = x.match(/^question (Q\d+)/);
        const dom = x.match(/^domain (\S+) is unknown-blocking/);
        if (q)
            out.push({ owner: 'owner', kind: 'question', id: q[1], message: x, files: [], locations: [], fix: `the owner answers: rulesmith answer ${q[1]} --answer "<answer>" --by "<owner>"` });
        else if (dom)
            out.push({ owner: 'owner', kind: 'domain', id: dom[1], message: x, files: [], locations: [], fix: 'the owner settles what blocks the domain' });
        else if (x === CHANGED_AFTER_APPROVAL)
            out.push({ owner: 'owner', kind: 'approval', id: 'changed', message: x, files: [], locations: [], fix: 'the owner runs rulesmith approve --by "<name>" in a terminal' });
        else
            out.push({ owner: 'owner', kind: 'confirmation', id: 'commands', message: x, files: [], locations: [], fix: 'the owner runs rulesmith init --confirm in a terminal' });
    }
    return out;
}
export async function runRules(ctx, sub, pos, a) {
    const { root, cfg, facts, rs, st } = load(ctx);
    if (sub === 'audit') {
        const cs = audit(rs);
        const failed = cs.filter((c) => c.status === 'fail');
        return {
            title: 'rulesmith audit', steps: [...auditLines(cs), enforcementLine(enforcement(rs))],
            result: failed.length ? `${failed.length} check(s) failed. A failed check is a defect to fix, never a point to discuss.` : `All checks pass (${cs.filter((c) => c.status === 'skip').length} skipped; a skip is not a pass).`,
            next: failed.length ? 'fix the listed offenders in the rule files, then run rulesmith audit again' : 'rulesmith status',
            data: { checks: cs.map((c) => ({ ...c, ...checkData(c) })), enforcement: enforcement(rs) }, exit: failed.length ? EXIT.CHECK_FAILED : EXIT.OK,
        };
    }
    if (sub === 'ask') {
        const domains = [...asList(facts['rules.core-domains']), ...asList(facts['rules.optional-domains'])];
        if (!a.domain || !domains.includes(a.domain))
            throw new RulesmithError('E-USAGE-DOMAIN', a.domain ? `unknown domain "${a.domain}"` : 'a domain name is required (--domain <name>)', `use one of: ${domains.join(', ')}`, EXIT.USAGE);
        if (!a.text?.trim())
            throw new RulesmithError('E-USAGE-TEXT', 'a question needs text', 'rulesmith ask --domain <d> --text "<question>"', EXIT.USAGE);
        // A malformed choice is refused here: once recorded, "recommended" cannot be picked and the only answer left is the whole list.
        const options = a.options ? a.options.split('|').map((x) => x.trim()).filter(Boolean) : [];
        const recommended = a.recommended?.trim() || null;
        if (a.options !== undefined && options.length < 2)
            throw new RulesmithError('E-USAGE-OPTIONS', `--options "${a.options}" holds ${options.length} choice(s): separate two or more choices with |`, 'rulesmith ask --domain <d> --text "<question>" --options "<a>|<b>" --recommended "<a>"', EXIT.USAGE);
        if (recommended && options.length && !options.includes(recommended))
            throw new RulesmithError('E-USAGE-RECOMMENDED', `--recommended "${recommended}" is not one of the options: ${options.join(' | ')}`, 'give the recommendation as one of the --options, written the same way', EXIT.USAGE);
        st.counters.question += 1;
        const id = `Q${st.counters.question}`;
        st.questions.push({ id, domain: a.domain, text: a.text.trim(), recommended, options, status: 'open', asked_at: ctx.now().toISOString() });
        writeRulesState(root, st);
        return { title: 'rulesmith ask', result: `Question ${id} recorded (${a.domain}).`, next: 'rulesmith questions', data: { id }, exit: EXIT.OK };
    }
    if (sub === 'questions') {
        const per = Number(facts['rules.questions-per-round']);
        const open = st.questions.filter((q) => q.status === 'open');
        const round = open.slice(0, per);
        const view = {
            header: `Rule questions · ${open.length} open`, sections: round.length ? [{
                    label: 'Questions', lines: round.flatMap((q) => [
                        { kind: 'wait', text: `${q.id} · ${q.domain}` }, ...wrap(q.text, 88).map((t) => ({ text: t })),
                        ...(q.recommended ? wrap(`Recommended: ${q.recommended}`, 88).map((t) => ({ text: t })) : []), ...(q.options.length ? wrap(`Options: ${q.options.join(' | ')}`, 88).map((t) => ({ text: t })) : []), { text: '' },
                    ]),
                }] : [],
        };
        return {
            view, title: 'rulesmith questions',
            steps: round.map((q) => `${q.id} [${q.domain}] ${q.text}${q.recommended ? `\n      Recommended: ${q.recommended}` : ''}${q.options.length ? `\n      Options: ${q.options.join(' | ')}` : ''}`),
            result: open.length ? `${round.length} of ${open.length} open question(s). Put this round to the owner word for word.` : 'No open question.',
            next: open.length ? `rulesmith answer <Qn> --answer "<answer>" --by "<owner name>"   (--answer recommended keeps the recommendation)` : 'rulesmith status',
            data: { round: round.map((q) => q.id), open: open.length }, exit: EXIT.OK,
        };
    }
    if (sub === 'answer') {
        const id = pos[0];
        const q = st.questions.find((x) => x.id === id);
        if (!q)
            throw new RulesmithError('E-QUESTION-MISSING', `no question ${id ?? ''}`, 'rulesmith questions', EXIT.USAGE);
        if (q.status === 'answered')
            throw new RulesmithError('E-QUESTION-CLOSED', `${q.id} was already answered (${q.decision})`, 'a closed decision is superseded by a new question, never rewritten');
        if (cfg.answers === 'human')
            requireHuman(ctx, `answering ${q.id} (answers: human in .rulesmith/config.yaml)`);
        if (!a.by?.trim() || !a.answer?.trim())
            throw new RulesmithError('E-USAGE-ANSWER', 'an answer needs --answer and --by', 'rulesmith answer <Qn> --answer "<answer>" --by "<owner name>"', EXIT.USAGE);
        const answer = a.answer === 'recommended' ? q.recommended : a.answer;
        if (!answer)
            throw new RulesmithError('E-NO-RECOMMENDATION', `${q.id} has no recommendation to keep`, 'give the answer in words', EXIT.USAGE);
        if (q.options.length && !q.options.includes(answer))
            throw new RulesmithError('E-ANSWER-OPTION', `"${answer}" is not one of: ${q.options.join(' | ')}`, 'answer with one of the listed options', EXIT.USAGE);
        Object.assign(q, { status: 'answered', answer, by: a.by.trim(), answered_at: ctx.now().toISOString(), via: ctx.prompter.interactive ? 'terminal' : 'agent' });
        q.decision = writeDecision(root, st, q, ctx.now());
        writeRulesState(root, st);
        return { title: 'rulesmith answer', result: `${q.id} answered: ${q.decision} written${q.via === 'agent' ? ' (recorded as relayed by an agent: the owner checks it at approve)' : ''}.`, next: 'update the rule files this decision settles, then rulesmith status', data: { id: q.id, decision: q.decision }, exit: EXIT.OK };
    }
    if (sub === 'domain') {
        const d = pos[0];
        const core = asList(facts['rules.core-domains']);
        const all = [...core, ...asList(facts['rules.optional-domains'])];
        const statuses = asList(facts['rules.domain-statuses']);
        if (!d || !all.includes(d))
            throw new RulesmithError('E-USAGE-DOMAIN', d ? `unknown domain "${d}"` : 'a domain name is required', `use one of: ${all.join(', ')}`, EXIT.USAGE);
        if (!a.status || !statuses.includes(a.status))
            throw new RulesmithError('E-USAGE-STATUS', `status must be one of: ${statuses.join(', ')}`, `rulesmith domain ${d} --status covered`, EXIT.USAGE);
        if (a.status === 'not-applicable' && core.includes(d))
            throw new RulesmithError('E-DOMAIN-CORE', `${d} is a core domain: it applies to every project`, 'cover it', EXIT.USAGE);
        if (a.status !== 'covered' && a.reason?.trim() && a.reason.trim().split(/\s+/).length < 3)
            throw new RulesmithError('E-USAGE-REASON', `--reason "${a.reason.trim()}" is too short: name the signal or the missing information in at least 3 words`, `rulesmith domain ${d} --status ${a.status} --reason "<why, in a sentence>"`, EXIT.USAGE);
        if (a.status !== 'covered' && !a.reason?.trim())
            throw new RulesmithError('E-USAGE-REASON', `${a.status} needs --reason (the signal or the missing information)`, `rulesmith domain ${d} --status ${a.status} --reason "<why>"`, EXIT.USAGE);
        if (a.status === 'covered') {
            // `covered` records a fact, never an intention: the rule file is written first.
            const rel = `${RULES_DIR}/${d}.md`;
            const text = rs.ruleFiles.get(rel);
            if (text === undefined)
                throw new RulesmithError('E-DOMAIN-NO-FILE', `${d} cannot be covered: ${rel} does not exist`, `write ${rel} first, then run rulesmith domain ${d} --status covered`, EXIT.CHECK_FAILED);
            if (!text.trim())
                throw new RulesmithError('E-DOMAIN-EMPTY-FILE', `${d} cannot be covered: ${rel} is empty`, `write the rules in ${rel}, then run rulesmith domain ${d} --status covered`, EXIT.CHECK_FAILED);
        }
        st.domains[d] = { status: a.status, ...(a.reason ? { reason: a.reason.trim() } : {}) };
        writeRulesState(root, st);
        return { title: 'rulesmith domain', result: `${d}: ${a.status}`, next: 'rulesmith status', exit: EXIT.OK };
    }
    if (sub === 'wire') {
        if (cfg.profile === 'guest')
            throw new RulesmithError('E-WIRE-GUEST', 'the guest profile does not touch shared configuration files', 'add .rulesmith/rules/*.md to the instructions of your own local configuration');
        const tool = a.tool ?? cfg.tool ?? 'opencode';
        const notes = [];
        const { always, scoped } = partition(rs.ruleFiles);
        const scopedFiles = scoped.map((s) => s.file);
        if (tool === 'opencode' || tool === 'both')
            notes.push(scoped.length ? wireOpenCodeScoped(root, always, scopedFiles) : wireOpenCode(root));
        if (tool === 'claude-code' || tool === 'both') {
            notes.push(scoped.length ? wireClaudeScoped(root, always, scopedFiles) : wireClaude(root, [...rs.ruleFiles.keys()]));
            const copies = writeClaudeScoped(root, scoped);
            if (copies.written.length || copies.removed.length)
                notes.push(`.claude/rules: ${copies.written.length} path-scoped rule(s) written, ${copies.removed.length} stale copy removed.`);
        }
        return { title: 'rulesmith wire', result: notes.join(' '), next: 'rulesmith audit', exit: EXIT.OK };
    }
    if (sub === 'status') {
        const b = blockers(root, rs, st, facts, cfg.confirmed);
        // A waived project is not "not approved": check and verify let its commits through, and status says what they enforce.
        const waiver = readWaiver(root);
        // A guest keeps .rulesmith/ out of Git: the rules exist on this machine only, so no CI can verify them.
        const guestNote = cfg.profile === 'guest' ? 'guest profile: .rulesmith/ is excluded from Git, so these rules live on this machine only and CI cannot verify them' : '';
        const lines = [...b.check.map((x) => `TO FIX    ${x}`), ...b.human.map((x) => `NEEDS HUMAN ${x}`)];
        // The agent's own work comes first: an owner decision still pending never hides a rule file left to write.
        const exit = waiver ? EXIT.OK : b.check.length ? EXIT.CHECK_FAILED : b.human.length ? EXIT.HUMAN_DECISION : EXIT.OK;
        const openQuestions = st.questions.some((q) => q.status === 'open');
        const noStatus = b.check.map((x) => x.match(/^domain (\S+) has no status/)?.[1]).filter((x) => !!x);
        const other = b.check.filter((x) => !/^domain \S+ has no status/.test(x));
        const journey = journeyFor(root, cfg, st, b.check.length, waiver ? 'waived' : b.approval);
        const cleanupNext = journey.situation === 'existing-project' && journey.cleanup.length
            ? `the rules hold every new commit; ${journey.cleanup.length} item(s) of existing debt are left (data.journey.cleanup): to clean them up, ask the agent for the rulesmith clean-up, one item per commit`
            : undefined;
        const view = {
            header: `Project rules · ${waiver ? `waived by ${waiver.by}` : b.approval === 'approved' ? 'approved' : 'not approved yet'}`, sections: [
                { label: 'Your path', lines: journeyLines(journey) },
                ...(noStatus.length ? [{ label: 'Domains', lines: [{ kind: 'fail', text: `${noStatus.length} without a status:` }, ...wrap(noStatus.join(', '), 80).map((t) => ({ text: `  ${t}` })), { text: '  write .rulesmith/rules/<name>.md, then: rulesmith domain <name> --status covered' }, { text: '  or omit it: rulesmith domain <name> --status not-applicable|unknown-blocking --reason "<signal>"' }] }] : []),
                ...(other.length ? [{ label: 'Audit', lines: other.map((x) => ({ kind: 'fail', text: x })) }] : []),
                ...(b.human.length ? [{ label: 'Owner', lines: b.human.map((x) => ({ kind: 'wait', text: x })) }] : []),
                ...(guestNote ? [{ label: 'Guest', lines: [{ kind: 'wait', text: guestNote }] }] : []),
                ...(!noStatus.length && !other.length && !b.human.length ? [{ label: 'Rules', lines: [{ kind: 'pass', text: 'every domain has a status and the audit passes' }] }] : []),
            ],
        };
        return {
            view, title: 'rulesmith status', steps: lines,
            result: waiver
                ? `The rule set is waived by ${waiver.by} on ${waiver.at.slice(0, 10)} (${waiver.reason}): check and verify skip the audit and the gates, and no project rules are enforced.${b.check.length + b.human.length ? ` ${b.check.length + b.human.length} item(s) would block an approval.` : ''}`
                : exit === 0
                    ? `Rules are ready${b.approval === 'approved' ? ' and approved' : ' for approval'}.`
                    : exit === EXIT.CHECK_FAILED
                        ? `Not ready: ${b.check.length} item(s) for the agent to fix${b.human.length ? `, ${b.human.length} waiting on the owner` : ''}.`
                        : 'A human decision is needed; nothing is left for the agent to fix.',
            next: waiver
                ? 'to enforce rules, finish the items above and ask the owner to run `rulesmith approve --by "<name>"`: the approval ends the waiver'
                : exit === EXIT.CHECK_FAILED
                    ? `fix the items marked TO FIX (first: ${b.check[0]})${b.human.length ? '; keep working while the owner settles the NEEDS HUMAN items' : ''}`
                    : exit === EXIT.HUMAN_DECISION
                        ? (openQuestions ? 'rulesmith questions, then put the round to the owner word for word' : `ask the owner: ${b.human[0]}`)
                        : (b.approval === 'approved' ? cleanupNext : 'ask the owner to run `rulesmith approve --by "<name>"` in their own terminal'),
            data: { journey, approval: waiver ? 'waived' : b.approval, waiver: waiver ?? null, profile: cfg.profile, ...(guestNote ? { ci_verifies_rules: false, guest_note: guestNote } : {}), human: b.human, to_fix: b.check, agent_todo: b.check, owner_todo: b.human, audit: b.checks.map((c) => { const d = checkData(c); return c.status === 'fail' ? d : { id: d.id, status: d.status }; }), problems: problemsOf(b, st), files_to_fix: [...new Set(b.checks.filter((c) => c.status === 'fail').flatMap((c) => checkData(c).files))] }, exit,
        };
    }
    if (sub === 'approve') {
        requireHuman(ctx, 'approving the rule set');
        if (!a.by?.trim())
            throw new RulesmithError('E-USAGE-BY', 'approval needs --by', 'rulesmith approve --by "<name>"', EXIT.USAGE);
        const b = blockers(root, rs, st, facts, cfg.confirmed);
        const open = [...b.check, ...b.human.filter((h) => !h.startsWith('a rule file changed'))];
        if (open.length)
            throw new RulesmithError('E-RULES-NOT-READY', `the rule set is not ready: ${open[0]}${open.length > 1 ? ` (+${open.length - 1} more)` : ''}`, 'rulesmith status', EXIT.CHECK_FAILED);
        // A section left out of a template is a rule the project will not have: the owner sees each one, with its reason, here.
        const omitted = omissionLines(rs.report);
        // An answer an agent recorded is the agent's account of what the owner said: the owner confirms each one here.
        const relayed = st.questions.filter((q) => q.status === 'answered' && q.via === 'agent');
        const relayedText = relayed.length ? `Answers recorded by an agent on your behalf (check each one):\n${relayed.map((q) => `  - ${q.id} ${q.text} → ${q.answer} (for ${q.by})`).join('\n')}\n` : '';
        const held = enforcement(rs);
        const heldText = held.bans ? `${enforcementLine(held)}\n${held.review_only.slice(0, 15).map((b) => `  - ${b.file}:${b.line} ${b.ban}`).join('\n')}${held.review_only.length > 15 ? `\n  … and ${held.review_only.length - 15} more` : ''}\n` : '';
        const listed = heldText + relayedText + (omitted.length ? `Template sections left out (${REPORT_FILE}):\n${omitted.slice(0, 30).map((o) => `  - ${o}`).join('\n')}${omitted.length > 30 ? `\n  … and ${omitted.length - 30} more` : ''}\n` : '');
        if (!(await ctx.prompter.confirm(`${listed}Approve the rule set (${rs.ruleFiles.size} rule files, ${omitted.length} template section(s) left out)? Any later change needs a new approval.`)))
            return { title: 'rulesmith approve', result: 'Not approved.', exit: EXIT.HUMAN_DECISION };
        writeAtomic(rulesLockPath(root), JSON.stringify({ approved_at: ctx.now().toISOString(), approved_by: a.by.trim(), files: hashRuleSet(rs.ruleFiles, rs.entryText, exceptionsHash(rs.cfg)) }, null, 2) + '\n');
        removeWaiver(root);
        const reviewCount = reviewExceptions(rs.cfg).length;
        const gateCount = gateExceptions(rs.cfg).length;
        return {
            title: 'rulesmith approve',
            result: `Rule set approved by ${a.by.trim()} (${reviewCount} review exception(s), ${gateCount} gate exception(s)).`,
            next: 'git add -A && git commit -S (the gate reviews the staged diff first; sign the commit that carries rules.lock: a CI running verify --signers refuses an unsigned approval)',
            data: { approved_by: a.by.trim(), review_exceptions: reviewCount, gate_exceptions: gateCount, sections_omitted: omitted.length, answers_relayed: relayed.length, enforcement: { bans: held.bans, mechanical: held.mechanical, review_only: held.review_only.length } }, exit: EXIT.OK,
        };
    }
    if (sub === 'waive') {
        requireHuman(ctx, 'waiving the project rules');
        if (!a.reason || a.reason.trim().length < 8)
            throw new RulesmithError('E-WAIVE-REASON', 'a waiver needs a reason of at least 8 characters', 'rulesmith waive --reason "<why this project needs no rule set>"', EXIT.USAGE);
        if (readWaiver(root))
            return { title: 'rulesmith waive', result: 'The rules are already waived.', exit: EXIT.OK };
        if (!(await ctx.prompter.confirm('Start commits without an approved rule set? The audit and the gates will not run, and every report says that no project rules were enforced. The reviewer still reads each commit.')))
            return { title: 'rulesmith waive', result: 'Not waived.', exit: EXIT.HUMAN_DECISION };
        writeWaiver(root, { by: gitUser(root), reason: a.reason.trim(), at: ctx.now().toISOString() });
        return { title: 'rulesmith waive', result: 'The rule set is waived: rulesmith check and verify skip the audit and the gates, and every report says that no project rules were enforced. Each commit still needs a clean review. rulesmith approve ends the waiver.', next: 'rulesmith status', exit: EXIT.OK };
    }
    if (sub === 'where') {
        const area = (pos.join(' ')).trim().toLowerCase();
        if (!area)
            throw new RulesmithError('E-USAGE-AREA', 'name an area', 'rulesmith where <area>', EXIT.USAGE);
        const words = area.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
        const terms = words.length ? words : [area];
        const scored = rs.entryText.split('\n').filter((l) => /^\s*\|/.test(l)).map((l) => ({ l: l.toLowerCase(), files: [...l.matchAll(/`([^`\n]+\.md)`/g)].map((m) => m[1]) }))
            .map((r) => ({ files: r.files, score: terms.filter((t) => r.l.includes(t)).length })).filter((r) => r.score > 0 && r.files.length);
        const best = Math.max(0, ...scored.map((r) => r.score));
        const files = [...new Set(scored.filter((r) => r.score === best).flatMap((r) => r.files))];
        if (!files.length)
            throw new RulesmithError('E-AREA-UNKNOWN', `no rule file in the index mentions "${area}"`, 'read the index table in AGENTS.md', EXIT.CHECK_FAILED);
        return { title: 'rulesmith where', result: files.join('\n'), data: { area, files }, exit: EXIT.OK };
    }
    throw new RulesmithError('E-USAGE', `unknown command "${sub}". Valid: audit, ask, questions, answer, domain, wire, status, approve, waive, where`, 'rulesmith help', EXIT.USAGE);
}
/** Merge the `instructions` key of opencode.json; never replace the file. */
function wireOpenCode(root) {
    const file = path.join(root, 'opencode.json');
    if (fs.existsSync(path.join(root, 'opencode.jsonc')))
        throw new RulesmithError('E-WIRE-JSONC', 'opencode.jsonc exists and cannot be merged without losing its comments', `add "${RULES_DIR}/*.md" to its "instructions" by hand`);
    let json = { $schema: 'https://opencode.ai/config.json' };
    if (fs.existsSync(file)) {
        try {
            json = JSON.parse(fs.readFileSync(file, 'utf8'));
        }
        catch (e) {
            throw new RulesmithError('E-WIRE-PARSE', `opencode.json is not valid JSON: ${e.message}`, 'fix it, then run rulesmith wire');
        }
    }
    const glob = `${RULES_DIR}/*.md`;
    const ins = Array.isArray(json.instructions) ? json.instructions : [];
    const added = !ins.includes(glob);
    if (added)
        ins.push(glob);
    json.instructions = ins;
    writeAtomic(file, JSON.stringify(json, null, 2) + '\n');
    return added ? `Added ${glob} to the instructions of opencode.json (every other key kept).` : 'opencode.json already wired.';
}
/** Append one `@` import per rule file to CLAUDE.md; never replace the file. */
function wireClaude(root, files) {
    const file = path.join(root, 'CLAUDE.md');
    const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
    const have = new Set([...text.matchAll(/^@(\S+)\s*$/gm)].map((m) => m[1]));
    const want = ['AGENTS.md', ...files].filter((f) => !have.has(f));
    if (!want.length)
        return 'CLAUDE.md already imports the rule files.';
    const next = `${text.replace(/\s+$/, '')}${text ? '\n\n' : ''}${want.map((f) => `@${f}`).join('\n')}\n`;
    writeAtomic(file, next);
    return `CLAUDE.md now imports ${want.length} file(s) (every other line kept).`;
}
