// Rulesmith guard for OpenCode. Generated from the kit: do not edit, run rulesmith sync.
// It asks the rulesmith CLI to judge each tool call and refuses a call the CLI blocks.
// Silent outside a Rulesmith project. Fail-closed only on a command that commits or pushes. Never waits more than the limit below.
// Limit stated plainly: an agent with a shell can write a command this plugin does not understand. Git hooks and CI do not depend on it.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const COMMIT_PUSH = new RegExp({{fact-json:guard.commit-push-pattern}}, 'i');
const TIMEOUT_MS = {{fact:guard.timeout-ms}};
const READ_ONLY = new Set({{fact-json:guard.read-only-tools}});

class Refused extends Error {}

function findProject(dir) {
  let d = path.resolve(dir || process.cwd());
  for (;;) {
    if (fs.existsSync(path.join(d, '.rulesmith', 'state.json'))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

function profileOf(root) {
  try {
    const m = fs.readFileSync(path.join(root, '.rulesmith', 'config.yaml'), 'utf8').match(/^profile:\s*(owned|guest)\s*$/m);
    return m ? m[1] : 'owned';
  } catch {
    return 'owned';
  }
}

// Through a Windows shell a missing command is an exit status and a message, not an ENOENT.
const notFound = (r) => (r.error && r.error.code === 'ENOENT') || (r.status !== null && r.status !== 0 && !r.stdout && /not recognized|not found|cannot find/i.test(r.stderr || ''));

// The CLI: `rulesmith` on PATH, else the path recorded by rulesmith init.
function runCli(root, payload) {
  const opts = { input: payload, encoding: 'utf8', timeout: TIMEOUT_MS, cwd: root, windowsHide: true };
  let r = spawnSync('rulesmith', ['guard', '--json'], { ...opts, shell: process.platform === 'win32' });
  if (notFound(r)) {
    let cli = '';
    try { cli = fs.readFileSync(path.join(root, '.rulesmith', 'local', 'cli'), 'utf8').trim(); } catch { /* not set up on this machine */ }
    if (!cli || !fs.existsSync(cli)) return { missing: true };
    r = spawnSync('node', [cli, 'guard'], opts);
  }
  if (r.error || r.status === null) return { failed: true, why: r.error ? r.error.message : 'timeout' };
  try {
    return { decision: JSON.parse(r.stdout).data };
  } catch {
    return { failed: true, why: `unreadable answer (exit ${r.status})` };
  }
}

export const RulesmithGuard = async ({ directory }) => ({
  'tool.execute.before': async (input, output) => {
    const tool = String(input.tool || '').toLowerCase();
    if (READ_ONLY.has(tool)) return;
    const root = findProject(directory);
    if (!root) return;
    const args = (output && output.args) || {};
    const commits = typeof args.command === 'string' && COMMIT_PUSH.test(args.command);
    const res = runCli(root, JSON.stringify({ tool, args, directory: root }));
    if (res.decision) {
      if (res.decision.decision === 'block') throw new Refused(res.decision.reason || 'rulesmith-guard: refused');
      return;
    }
    const why = res.missing ? 'the rulesmith CLI was not found (install rulesmith-cli, or run rulesmith init)' : `the guard could not answer (${res.why})`;
    if (profileOf(root) === 'guest') {
      console.error(`rulesmith-guard: warning: ${why}; this call is not checked`);
      return;
    }
    if (commits) throw new Refused(`rulesmith-guard: ${why}. A commit or push is refused until the guard works.`);
  },
});
