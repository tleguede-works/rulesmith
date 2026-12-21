// A small shell reader for the guard. It is not a shell: it splits a command line into simple commands, removes quotes,
// reads redirections, and extracts nested commands ($(...), backticks, bash -c). Best effort by design: an agent with a shell
// can always write a command this reader does not understand, which is why the Git hooks and CI do not depend on it.
/** `ps`: PowerShell reading, where a backslash is a path separator and the backtick is the escape character. */
export function parseShell(src, ps = false) {
    const out = [];
    let cur = { words: [], redirects: [], nested: [] };
    let word = '';
    let hasWord = false;
    let redirect = false;
    let i = 0;
    const flushWord = () => {
        if (!hasWord)
            return;
        if (redirect) {
            cur.redirects.push(word);
            redirect = false;
        }
        else
            cur.words.push(word);
        word = '';
        hasWord = false;
    };
    const endSegment = () => {
        flushWord();
        redirect = false;
        if (cur.words.length || cur.redirects.length || cur.nested.length)
            out.push(cur);
        cur = { words: [], redirects: [], nested: [] };
    };
    // Text between matching parentheses starting after "$(": returns the inner text and the index after the closing parenthesis.
    const balanced = (from) => {
        let depth = 1, j = from;
        while (j < src.length && depth > 0) {
            if (src[j] === '(')
                depth++;
            else if (src[j] === ')')
                depth--;
            j++;
        }
        return [src.slice(from, depth === 0 ? j - 1 : j), j];
    };
    const backtick = (from) => { const j = src.indexOf('`', from); return j < 0 ? [src.slice(from), src.length] : [src.slice(from, j), j + 1]; };
    while (i < src.length) {
        const c = src[i];
        if (c === "'") {
            const j = src.indexOf("'", i + 1);
            const end = j < 0 ? src.length : j;
            word += src.slice(i + 1, end);
            hasWord = true;
            i = end + 1;
            continue;
        }
        if (c === '"') {
            i++;
            hasWord = true;
            while (i < src.length && src[i] !== '"') {
                if (src[i] === (ps ? '`' : '\\') && i + 1 < src.length) {
                    word += src[i + 1];
                    i += 2;
                    continue;
                }
                if (src[i] === '$' && src[i + 1] === '(') {
                    const [inner, next] = balanced(i + 2);
                    cur.nested.push(inner);
                    i = next;
                    continue;
                }
                if (src[i] === '`' && !ps) {
                    const [inner, next] = backtick(i + 1);
                    cur.nested.push(inner);
                    i = next;
                    continue;
                }
                word += src[i++];
            }
            i++;
            continue;
        }
        if (ps && c === '`' && i + 1 < src.length) {
            if (src[i + 1] !== '\n') {
                word += src[i + 1];
                hasWord = true;
            }
            i += 2;
            continue;
        }
        if (!ps && c === '\\' && i + 1 < src.length) {
            if (src[i + 1] !== '\n') {
                word += src[i + 1];
                hasWord = true;
            }
            i += 2;
            continue;
        }
        if (c === '$' && src[i + 1] === '(') {
            const [inner, next] = balanced(i + 2);
            cur.nested.push(inner);
            i = next;
            continue;
        }
        if (c === '`' && !ps) {
            const [inner, next] = backtick(i + 1);
            cur.nested.push(inner);
            i = next;
            continue;
        }
        if (c === '#' && !hasWord) {
            while (i < src.length && src[i] !== '\n')
                i++;
            continue;
        }
        if (c === ' ' || c === '\t') {
            flushWord();
            i++;
            continue;
        }
        if (c === '\n' || c === ';' || c === '&' || c === '|' || c === '(' || c === ')') {
            if (c === '&' && src[i + 1] === '>') {
                flushWord();
                redirect = true;
                i += src[i + 2] === '>' ? 3 : 2;
                continue;
            }
            if (c === '&' && (src[i - 1] === '>' || src[i - 1] === '<')) {
                i++;
                continue;
            }
            endSegment();
            i++;
            continue;
        }
        if (c === '>' || c === '<') {
            if (hasWord && /^\d+$/.test(word)) {
                word = '';
                hasWord = false;
            }
            else
                flushWord();
            let j = i + 1;
            if (src[j] === c || src[j] === '|')
                j++;
            if (c === '<' && src[i + 1] === '<') {
                const m = src.slice(i + 2).match(/^\s*-?\s*['"]?(\w+)['"]?/);
                if (m)
                    j = i + 2 + (m[0].length);
                redirect = false;
                i = j;
                continue;
            }
            redirect = c === '>';
            if (src[j] === '&')
                j++;
            i = j;
            continue;
        }
        word += c;
        hasWord = true;
        i++;
    }
    endSegment();
    return out;
}
/** Every simple command in a line, nested ones included. */
export function allCommands(src, depth = 0, ps = false) {
    if (depth > 4)
        return [];
    const flat = [];
    for (const s of parseShell(src, ps)) {
        flat.push(s);
        for (const n of s.nested)
            flat.push(...allCommands(n, depth + 1, ps));
    }
    return flat;
}
