// Minimal glob: ** (any folders), * (no slash), ? and {a,b}. Paths are POSIX-style.
export function globToRegExp(glob) {
    let out = '';
    let depth = 0;
    for (let i = 0; i < glob.length; i++) {
        const c = glob[i];
        if (c === '*') {
            if (glob[i + 1] === '*') {
                i++;
                if (glob[i + 1] === '/') {
                    i++;
                    out += '(?:.*/)?';
                }
                else
                    out += '.*';
            }
            else
                out += '[^/]*';
        }
        else if (c === '?')
            out += '[^/]';
        else if (c === '{') {
            depth++;
            out += '(?:';
        }
        else if (c === '}' && depth > 0) {
            depth--;
            out += ')';
        }
        else if (c === ',' && depth > 0)
            out += '|';
        else
            out += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`^${out}$`);
}
export const matchesAny = (path, globs) => globs.some((g) => g.test(path));
