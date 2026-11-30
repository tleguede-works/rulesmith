// .rulesmith/config.yaml: commands, profile, tool, language. No command is assumed.
import fs from 'node:fs';
import { parseYaml, stringifyYaml } from "./yaml.js";
import { readText, writeAtomic } from "./fsx.js";
import { configPath } from "./paths.js";
import { globToRegExp } from "./glob.js";
import { RulesmithError, EXIT } from "./output.js";
/** True when a changed path is exempt from the reviewer's per-file read. */
export const reviewExempt = (c, p) => (c.review_exempt ?? []).some((g) => globToRegExp(g).test(p));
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
