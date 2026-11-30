// The managed block of AGENTS.md: the one part of the entry file the CLI writes. Merged, never overwritten.
import fs from 'node:fs';
import { readText, writeAtomic } from "./fsx.js";
export const BLOCK_START = '<!-- rulesmith:start -->';
export const BLOCK_END = '<!-- rulesmith:end -->';
export const BLOCK = [
    BLOCK_START,
    '## Project rules',
    '',
    'This project carries a rule set. Follow these steps:',
    '',
    '1. Run `rulesmith status --json` and read the `next` field. Follow it; never infer the next step from the conversation.',
    '2. Read the rule file that governs the area you are about to change: `rulesmith where <area>`.',
    '3. Commit only through `git commit`; the Git hooks run `rulesmith check --staged`. Never pass `--no-verify`.',
    '4. When the gate stops a commit (exit 4), run the rules-reviewer on the staged diff: `rulesmith review context --staged`, then `rulesmith review submit --staged`.',
    BLOCK_END,
    '',
].join('\n');
export function mergeBlock(file) {
    if (!fs.existsSync(file)) {
        writeAtomic(file, `# AGENTS.md\n\n${BLOCK}`);
        return 'created';
    }
    const text = readText(file);
    const i = text.indexOf(BLOCK_START), j = text.indexOf(BLOCK_END);
    const next = i >= 0 && j > i ? text.slice(0, i) + BLOCK.trimEnd() + text.slice(j + BLOCK_END.length) : `${text.trimEnd()}\n\n${BLOCK}`;
    if (next === text)
        return 'unchanged';
    writeAtomic(file, next.endsWith('\n') ? next : next + '\n');
    return 'updated';
}
