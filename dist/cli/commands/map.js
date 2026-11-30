import fs from 'node:fs';
import path from 'node:path';
import { EXIT } from "../core/output.js";
import { buildMap, currentFingerprint } from "../core/mapper.js";
import { projectDir } from "../core/paths.js";
import { readText, writeAtomic } from "../core/fsx.js";
import { projectRoot } from "./common.js";
export const mapPath = (root) => path.join(projectDir(root), 'map.json');
export function readMap(root) {
    return fs.existsSync(mapPath(root)) ? JSON.parse(readText(mapPath(root))) : null;
}
/** Produce the project map, or check that it is fresh. */
export function runMap(ctx, args) {
    const root = projectRoot(ctx);
    const map = buildMap(root);
    if (args.check) {
        const prior = readMap(root);
        if (!prior)
            return { title: 'rulesmith map --check', result: 'no map recorded', next: 'rulesmith map', exit: EXIT.CHECK_FAILED };
        const stale = prior.fingerprint !== currentFingerprint(root);
        return {
            title: 'rulesmith map --check',
            result: stale ? 'the manifests changed since the map was recorded' : `the map is fresh (${map.file_count} files, ${map.modules.length} module(s))`,
            next: stale ? 'rulesmith map' : undefined,
            data: { fresh: !stale, fingerprint: map.fingerprint },
            exit: stale ? EXIT.CHECK_FAILED : EXIT.OK,
        };
    }
    writeAtomic(mapPath(root), JSON.stringify(map, null, 2) + '\n');
    const mods = map.modules.map((m) => `${m.name} (${m.path}, ${m.stack})`).join('; ');
    return {
        title: 'rulesmith map',
        steps: [`${map.file_count} file(s), ${Object.keys(map.languages).length} language(s)`, `modules: ${mods}`, `monorepo: ${map.monorepo.tool}`],
        result: 'Project map recorded.',
        next: 'rulesmith baseline',
        data: map,
        exit: EXIT.OK,
    };
}
