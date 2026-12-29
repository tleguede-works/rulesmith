// The CI side of the commit gate: `rulesmith verify` is the only layer an agent cannot switch off, so the project carries a workflow
// that runs it, and doctor says when none does.
import fs from 'node:fs';
import path from 'node:path';
import { git } from "./git.js";
export const WORKFLOW_PATH = '.github/workflows/rulesmith.yml';
const OTHER_CI = ['.gitlab-ci.yml', 'azure-pipelines.yml', 'Jenkinsfile', '.circleci/config.yml', 'bitbucket-pipelines.yml', '.drone.yml'];
/** The GitHub Actions workflow that runs the verification over a pull request. A full clone: the range needs the base commit. */
export function workflowContent(version) {
    return [
        '# Written by `rulesmith sync`. It re-runs the audit and the gates over every commit of the pull request, and refuses a commit',
        '# whose hooks did not run (--no-verify, a clone without hooks). Add `--signers .github/allowed_signers` to bind the approval to the',
        '# owner (docs/ci-and-approval.md, "A signed approval").',
        'name: rulesmith',
        '',
        'on:',
        '  pull_request:',
        '',
        'jobs:',
        '  verify:',
        '    runs-on: ubuntu-latest',
        '    steps:',
        '      - uses: actions/checkout@v4',
        '        with:',
        '          fetch-depth: 0',
        '      - uses: actions/setup-node@v4',
        '        with:',
        '          node-version: 22',
        `      - run: npx --yes @tleguede-works/rulesmith@${version} verify --base origin/\${{ github.base_ref }}`,
        '',
    ].join('\n');
}
const RUNS_VERIFY = /\brulesmith(?:@[\w.-]+)?\s+verify\b/;
export function ciStatus(root) {
    const verifying = [], shallow = [], signed = [], quality = [];
    const dir = path.join(root, '.github', 'workflows');
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).map((f) => path.posix.join('.github/workflows', f)) : [];
    for (const f of [...files, ...OTHER_CI]) {
        const p = path.join(root, f);
        if (!fs.existsSync(p) || !fs.statSync(p).isFile())
            continue;
        const text = fs.readFileSync(p, 'utf8');
        if (!RUNS_VERIFY.test(text))
            continue;
        verifying.push(f);
        const live = text.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
        if (/--signers\b/.test(live))
            signed.push(f);
        if (/--quality\b/.test(live))
            quality.push(f);
        if (files.includes(f) && /actions\/checkout/.test(text) && !/fetch-depth:\s*0\b/.test(text))
            shallow.push(f);
    }
    const remote = git(root, ['config', '--get', 'remote.origin.url'], { allowFail: true }) ?? '';
    return { verifying, shallow, signed, quality, github: fs.existsSync(path.join(root, '.github')) || /github\.com/i.test(remote) };
}
/** Write the workflow when the project is on GitHub and nothing runs the verification yet; never replaces a file. */
export function ensureWorkflow(root, version) {
    const s = ciStatus(root);
    if (s.verifying.length)
        return { path: s.verifying[0], written: false, note: `CI already runs rulesmith verify (${s.verifying[0]})` };
    if (!s.github)
        return null;
    const p = path.join(root, WORKFLOW_PATH);
    if (fs.existsSync(p))
        return { path: WORKFLOW_PATH, written: false, note: `${WORKFLOW_PATH} exists and does not run rulesmith verify: add the step, or delete the file and run rulesmith sync` };
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, workflowContent(version), 'utf8');
    return { path: WORKFLOW_PATH, written: true, note: `wrote ${WORKFLOW_PATH}: CI runs rulesmith verify on pull requests` };
}
