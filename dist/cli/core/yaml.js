// Minimal YAML subset parser. Zero dependencies.
// Supported: comments, block mappings (2-space indent), block sequences,
// inline sequences [a, b], plain/quoted scalars, numbers, booleans, null.
// Not supported (rejected with an error): anchors, tags, multi-line scalars, flow maps.
function scalar(s) {
    const t = s.trim();
    if (t === '' || t === 'null' || t === '~')
        return null;
    if (t === 'true')
        return true;
    if (t === 'false')
        return false;
    if (/^-?\d+(\.\d+)?$/.test(t))
        return Number(t);
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))
        return t.slice(1, -1);
    if (t.startsWith('[')) {
        if (!t.endsWith(']'))
            throw new Error(`unterminated inline list: ${t}`);
        const inner = t.slice(1, -1).trim();
        return inner === '' ? [] : inner.split(',').map((x) => scalar(x));
    }
    if (/^[&*!|>{]/.test(t))
        throw new Error(`unsupported YAML construct: ${t}`);
    return t;
}
function stripComment(line) {
    let q = '';
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (q) {
            if (c === q)
                q = '';
        }
        else if (c === '"' || c === "'")
            q = c;
        else if (c === '#' && (i === 0 || /\s/.test(line[i - 1])))
            return line.slice(0, i);
    }
    return line;
}
export function parseYaml(text) {
    const rows = [];
    text.replace(/\r\n/g, '\n').split('\n').forEach((raw, n) => {
        const body = stripComment(raw).replace(/\s+$/, '');
        if (body.trim() === '')
            return;
        if (/\t/.test(body.match(/^\s*/)?.[0] ?? ''))
            throw new Error(`line ${n + 1}: tab indentation`);
        rows.push({ indent: body.length - body.trimStart().length, text: body.trim(), n: n + 1 });
    });
    let pos = 0;
    const isItem = (r) => r.text.startsWith('- ') || r.text === '-';
    function block(indent) {
        return isItem(rows[pos]) ? seq(indent) : map(indent);
    }
    function seq(indent) {
        const out = [];
        while (pos < rows.length && rows[pos].indent === indent && isItem(rows[pos])) {
            const r = rows[pos];
            const rest = r.text === '-' ? '' : r.text.slice(2);
            if (rest === '') {
                pos++;
                out.push(pos < rows.length && rows[pos].indent > indent ? block(rows[pos].indent) : null);
                continue;
            }
            if (/^[^\s"'[][^:]*:(\s|$)/.test(rest)) {
                // mapping item: rewrite the row as a mapping line at deeper indent
                rows[pos] = { indent: indent + 2, text: rest, n: r.n };
                out.push(map(indent + 2));
            }
            else {
                pos++;
                out.push(scalar(rest));
            }
        }
        return out;
    }
    function map(indent) {
        const obj = {};
        while (pos < rows.length && rows[pos].indent === indent) {
            const r = rows[pos];
            const m = r.text.match(/^([^:]+?):(?:\s+(.*))?$/);
            if (!m)
                throw new Error(`line ${r.n}: expected "key: value"`);
            const key = m[1].trim().replace(/^(["'])(.*)\1$/, '$2'); // a quoted key is the same key
            if (key in obj)
                throw new Error(`line ${r.n}: duplicate key "${key}"`);
            pos++;
            if (m[2] !== undefined && m[2] !== '')
                obj[key] = scalar(m[2]);
            else if (pos < rows.length && (rows[pos].indent > indent || (rows[pos].indent === indent && rows[pos].text.startsWith('-'))))
                obj[key] = block(rows[pos].indent);
            else
                obj[key] = null;
        }
        if (pos < rows.length && rows[pos].indent > indent)
            throw new Error(`line ${rows[pos].n}: unexpected indentation`);
        return obj;
    }
    if (rows.length === 0)
        return null;
    const v = block(rows[0].indent);
    if (pos < rows.length)
        throw new Error(`line ${rows[pos].n}: unexpected content`);
    return v;
}
/** Split a markdown file into front matter (parsed) and body. */
export function splitFrontMatter(text) {
    const t = text.replace(/\r\n/g, '\n');
    const m = t.match(/^---\n([\s\S]*?)\n---\n?/);
    if (!m)
        return { data: {}, body: t, hasFrontMatter: false };
    const data = (parseYaml(m[1]) ?? {});
    return { data, body: t.slice(m[0].length), hasFrontMatter: true };
}
const RESERVED = /^(true|false|null|~|-?\d+(\.\d+)?)$/;
function scalarOut(v) {
    if (v === null)
        return 'null';
    if (typeof v !== 'string')
        return String(v);
    const plain = v !== '' && !RESERVED.test(v) && /^[A-Za-z0-9_./@+=<>$-][^#:\n]*$/.test(v) && !/(\s#|:\s)/.test(v) && !/\s$/.test(v) && !/^[-?]\s/.test(v);
    if (plain)
        return v;
    if (v.includes('\n'))
        throw new Error('multi-line strings are outside the YAML subset');
    if (!v.includes('"'))
        return `"${v}"`;
    if (!v.includes("'"))
        return `'${v}'`;
    throw new Error(`string cannot be written in the YAML subset: ${v}`);
}
/** Write a value in the same subset parseYaml reads. Empty maps and nested empty lists are rejected. */
export function stringifyYaml(value, indent = 0) {
    const pad = ' '.repeat(indent);
    if (Array.isArray(value)) {
        if (value.length === 0)
            return `${pad}[]\n`;
        return value.map((item) => {
            if (item !== null && typeof item === 'object') {
                const inner = stringifyYaml(item, indent + 2);
                return `${pad}- ${inner.slice(indent + 2)}`;
            }
            return `${pad}- ${scalarOut(item)}\n`;
        }).join('');
    }
    if (value !== null && typeof value === 'object') {
        const keys = Object.keys(value);
        if (keys.length === 0)
            throw new Error('empty map is outside the YAML subset');
        return keys.map((k) => {
            const v = value[k];
            if (Array.isArray(v))
                return v.length === 0 ? `${pad}${k}: []\n` : `${pad}${k}:\n${stringifyYaml(v, indent + 2)}`;
            if (v !== null && typeof v === 'object')
                return `${pad}${k}:\n${stringifyYaml(v, indent + 2)}`;
            return `${pad}${k}: ${scalarOut(v)}\n`;
        }).join('');
    }
    return `${pad}${scalarOut(value)}\n`;
}
