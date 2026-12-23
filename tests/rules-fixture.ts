// Shared by the tests of the rule set: a project with a clean wired rule set, and one with every domain settled.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, readyProject, edit } from './helpers.ts';
import { templateSections } from '../cli/core/rules-audit.ts';
import { readConfig, writeConfig } from '../cli/core/config.ts';
import { parseYaml } from '../cli/core/yaml.ts';

const TEMPLATES = path.join(import.meta.dirname, '..', 'skills', 'rulesmith', 'templates');

/** The fixture's rule files are short stand-ins for filled templates: the report records every template section they
 *  leave out, as a run that omits a section must. The template-coverage tests remove lines from it. */
export function recordOmissions(d: string): void {
  const dir = path.join(d, '.rulesmith', 'rules');
  const lines = ['# Rules report', ''];
  const exempt: { file: string; reason: string }[] = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) {
    const tpl = ['core', 'domain'].map((t) => path.join(TEMPLATES, t, f)).find((x) => fs.existsSync(x));
    if (!tpl) continue;
    lines.push(`- notes: ${f} — read; the fixture keeps only the sections a test needs`);
    for (const sec of templateSections(fs.readFileSync(tpl, 'utf8'))) if (!sec.conditional) lines.push(`- omitted: ${f} §${sec.title} — this test fixture has no ${sec.title.toLowerCase()} to describe`);
    exempt.push({ file: f, reason: 'a test fixture that keeps only the sections its tests read' });
  }
  // The fixture keeps few sections of each template: the owner approves that per file, as a real project would.
  const cfg = readConfig(d);
  cfg.exceptions = { ...(cfg.exceptions ?? {}), omissions: exempt };
  writeConfig(d, cfg);
  lines.push('- notes: entry-file.md — read; the fixture entry file is a minimal index');
  put(d, '.rulesmith/project/rules-report.md', lines.join('\n') + '\n');
}

export const read = (d: string, f: string) => fs.readFileSync(path.join(d, f), 'utf8');
export const put = (d: string, f: string, t: string) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };

export const ENTRY = `# Project rules

## Commands

| Need | Command |
|---|---|
| Test | \`npm test\` |

## Definition of done

- \`npm test\` exits 0.
- Review: another agent reads the diff before the commit.

## Rule files

| File | Holds | Load when |
|---|---|---|
| \`quality-gates.md\` | the gate commands and their limits | before any commit |
| \`security.md\` | security rules | when touching authentication |

`;

export const GATES = `# Quality gates

## Commands

- Tests: \`npm test\` exits 0.

## Limits

Coverage minimum 80 %.

## Gates

\`\`\`yaml
gates:
  - id: no-any
    rule: quality-gates.md §Limits
    on: "src/**/*.ts"
    forbid: ': any'
    fix: type the value, or take unknown and narrow it
\`\`\`

## Recommendations (non-blocking)

- Ideally keep commits small.
`;

export const SECURITY = `# Security

## Secrets

Never commit a secret. The secrets scan runs before every commit; see quality-gates.md §Commands.
`;

/** A project with a clean, wired rule set. */
export async function witness(): Promise<string> {
  const d = await readyProject();
  const block = read(d, 'AGENTS.md');
  put(d, 'AGENTS.md', ENTRY + block.slice(block.indexOf('<!-- rulesmith:start -->')));
  put(d, '.rulesmith/rules/quality-gates.md', GATES);
  put(d, '.rulesmith/rules/security.md', SECURITY);
  recordOmissions(d);
  assert.equal((await cli(['wire'], d)).code, 0);
  assert.equal((await cli(['sync'], d)).code, 0);
  return d;
}

/** Every domain settled: the core domains covered, the optional ones not-applicable. */
export async function ready(d: string): Promise<void> {
  const core = ['architecture', 'workflow', 'git-workflow', 'quality-gates', 'code-review', 'coding-standards', 'security'];
  const optional = ['data-and-state', 'errors-and-loading-states', 'forms', 'ui-components', 'accessibility', 'testing', 'dependency-security', 'performance', 'i18n', 'design-system', 'external-system-contracts', 'error-codes', 'api-design', 'observability', 'database-migrations', 'messaging-and-jobs', 'delivery-and-infrastructure', 'personal-data', 'ai-features', 'documentation', 'cli-design'];
  for (const c of [...core, 'testing']) {
    if (!['quality-gates', 'security'].includes(c)) {
      put(d, `.rulesmith/rules/${c}.md`, `# ${c}\n\nNo rule yet.\n`);
      edit(d, 'AGENTS.md', (s) => s.replace('\n<!-- rulesmith:start -->', `| \`${c}.md\` | ${c} | when relevant |\n\n<!-- rulesmith:start -->`));
    }
    await cli(['domain', c, '--status', 'covered'], d);
  }
  recordOmissions(d);
  for (const o of optional.filter((x) => x !== 'testing')) await cli(['domain', o, '--status', 'not-applicable', '--reason', 'no signal in the code'], d);
}

/** Append an `exceptions:` YAML block to the config, merged with the exceptions the fixture already holds. */
export function appendExceptions(d: string, block: string): void {
  const cfg = readConfig(d);
  const more = parseYaml(block) as { exceptions?: Record<string, unknown[]> };
  cfg.exceptions = { ...(cfg.exceptions ?? {}), ...(more.exceptions ?? {}) } as typeof cfg.exceptions;
  writeConfig(d, cfg);
}
