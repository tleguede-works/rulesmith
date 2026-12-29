// Rulesmith path-scoped rules for OpenCode. Generated from the kit: do not edit, run rulesmith sync.
// OpenCode's `instructions` load every listed file in every session. A rule file whose front matter has `paths:` is not
// listed there: this plugin watches the files the agent reads and writes, and from the first one a rule governs, adds that
// rule to the system prompt of the session, for the rest of the session. A rule without `paths:` is not its concern.
// Silent outside a Rulesmith project. It never blocks a tool call; a failure here only means a scoped rule is not added.
// V2 registers through ctx.tool.hook and ctx.session.hook; server() keeps OpenCode 1.x working through its compatibility entrypoint.
import fs from 'node:fs';
import path from 'node:path';

function findProject(dir) {
  let d = path.resolve(dir || process.cwd());
  for (;;) {
    if (fs.existsSync(path.join(d, '.rulesmith', 'state.json'))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

// The same minimal glob as the CLI: ** (any folders), * (no slash), ? and {a,b}. Paths are POSIX-style.
function globToRegExp(glob) {
  let out = '';
  let depth = 0;
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        i++;
        if (glob[i + 1] === '/') { i++; out += '(?:.*/)?'; } else out += '.*';
      } else out += '[^/]*';
    } else if (c === '?') out += '[^/]';
    else if (c === '{') { depth++; out += '(?:'; }
    else if (c === '}' && depth > 0) { depth--; out += ')'; }
    else if (c === ',' && depth > 0) out += '|';
    else out += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

const unquote = (s) => s.trim().replace(/^(["'])(.*)\1$/, '$2');

/** The `paths:` of a front matter: a glob, an inline list, or a block list. Null when the file loads always. */
function pathsOf(front) {
  const lines = front.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^paths:\s*(.*)$/);
    if (!m) continue;
    const rest = m[1].trim();
    if (rest.startsWith('[')) return rest.replace(/^\[|\]$/g, '').split(',').map(unquote).filter(Boolean);
    if (rest) return [unquote(rest)];
    const out = [];
    for (let j = i + 1; j < lines.length && /^\s+-\s/.test(lines[j]); j++) out.push(unquote(lines[j].replace(/^\s+-\s/, '')));
    return out;
  }
  return null;
}

/** Every path-scoped rule of the project, read again when a file changed: an edited rule applies at once. */
const cache = new Map();
function scopedRules(root) {
  const dir = path.join(root, '.rulesmith', 'rules');
  const out = [];
  const walk = (d) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.md')) continue;
      let stat;
      try { stat = fs.statSync(p); } catch { continue; }
      const hit = cache.get(p);
      if (hit && hit.mtime === stat.mtimeMs) { if (hit.rule) out.push(hit.rule); continue; }
      let rule = null;
      try {
        const text = fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
        const fm = text.match(/^---\n([\s\S]*?)\n---\n?/);
        const globs = fm ? pathsOf(fm[1]) : null;
        if (globs && globs.length) {
          const file = path.relative(root, p).split(path.sep).join('/');
          rule = { file, globs, res: globs.map(globToRegExp), body: text.slice(fm[0].length).trim() };
        }
      } catch { /* an unreadable rule is not added */ }
      cache.set(p, { mtime: stat.mtimeMs, rule });
      if (rule) out.push(rule);
    }
  };
  walk(dir);
  return out;
}

/** The project files a tool call names: a path argument, or the files a patch adds, updates or deletes. */
function touched(args) {
  const out = [];
  if (!args || typeof args !== 'object') return out;
  for (const k of ['filePath', 'file_path', 'path', 'file']) if (typeof args[k] === 'string') out.push(args[k]);
  if (Array.isArray(args.filePaths)) for (const f of args.filePaths) if (typeof f === 'string') out.push(f);
  for (const k of ['patchText', 'patch', 'input']) {
    if (typeof args[k] !== 'string') continue;
    for (const m of args[k].matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm)) out.push((m[1] ?? m[2]).trim());
  }
  return out;
}

// Session id -> rule files active in it. '*' holds what was touched where the event carried no session id.
const active = new Map();
const setOf = (key) => { if (!active.has(key)) active.set(key, new Map()); return active.get(key); };

function observe(directory, sessionID, args) {
  try {
    const root = findProject(directory);
    if (!root) return;
    const files = touched(args);
    if (!files.length) return;
    const rules = scopedRules(root);
    if (!rules.length) return;
    const into = setOf(sessionID || '*');
    for (const f of files) {
      const rel = path.relative(root, path.resolve(root, f)).split(path.sep).join('/');
      if (rel.startsWith('..')) continue;
      for (const r of rules) if (!into.has(r.file) && r.res.some((re) => re.test(rel))) into.set(r.file, rel);
    }
  } catch (e) {
    console.error(`rulesmith-rules: warning: ${e.message}; a path-scoped rule may be missing from this session`);
  }
}

/** The text added to the system prompt: each active rule, with the file that brought it in. */
function rulesText(directory, sessionID) {
  try {
    const root = findProject(directory);
    if (!root) return [];
    const merged = new Map([...(active.get('*') ?? new Map()), ...(sessionID ? active.get(sessionID) ?? new Map() : new Map())]);
    if (!merged.size) return [];
    const byFile = new Map(scopedRules(root).map((r) => [r.file, r]));
    const out = [];
    for (const [file, because] of merged) {
      const r = byFile.get(file);
      if (r) out.push(`<!-- Path-scoped project rule ${file} (paths: ${r.globs.join(', ')}), loaded because ${because} was touched. It applies to every file it governs. -->\n\n${r.body}`);
    }
    return out;
  } catch (e) {
    console.error(`rulesmith-rules: warning: ${e.message}; the path-scoped rules were not added`);
    return [];
  }
}

// OpenCode 2 holds the system prompt as parts ({ type: 'text', text }) and refuses a bare string; OpenCode 1 holds strings.
function addTo(target, texts, parts) {
  if (!texts.length || !target) return;
  if (Array.isArray(target.system)) {
    const asParts = target.system.length ? target.system.some((x) => x && typeof x === 'object') : parts;
    target.system.push(...texts.map((text) => (asParts ? { type: 'text', text } : text)));
  }
  else if (typeof target.system === 'string') target.system = [target.system, ...texts].join('\n\n');
}

export default {
  id: 'rulesmith.rules',

  async setup(ctx) {
    const directory = ctx?.location?.directory ?? process.cwd();
    // OpenCode 2 keeps what a hook changed only when the hook returns the event; a hook that throws fails the tool call,
    // so neither hook may throw.
    await ctx.tool.hook('execute.before', async (event) => {
      observe(directory, event?.sessionID ?? event?.session?.id, event?.input ?? event?.args ?? {});
      return event;
    });
    await ctx.session.hook('context', async (event) => {
      try { addTo(event, rulesText(directory, event?.sessionID ?? event?.session?.id), true); } catch (e) { console.error(`rulesmith-rules: warning: ${e.message}`); }
      return event;
    });
  },

  // OpenCode 1.x compatibility: it calls server() and uses the returned hook object.
  async server() {
    const directory = process.cwd();
    return {
      'tool.execute.before': async (input, output) => {
        observe(directory, input?.sessionID, output?.args ?? {});
      },
      'experimental.chat.system.transform': async (input, output) => {
        addTo(output, rulesText(directory, input?.sessionID), false);
      },
    };
  },
};

