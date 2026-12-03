// desk-core.js -- pure pieces of the SPHERE desk: paths, snap math, the small
// Python that runs with no network, markdown that cannot inject HTML, and the
// file tree. No browser APIs, so the same file runs in the page and in tests.
// Spider's real Python workbench is the helper on the PC. This is not that.

export const APPS = Object.freeze([
  { id: 'spin', name: 'Spin', blurb: 'Turn the sphere. Spider keeps the same spin.', color: '#ffd43b' },
  { id: 'notes', name: 'Notes', blurb: 'Write. It stays in this browser.', color: '#d4bfff' },
  { id: 'files', name: 'Files', blurb: 'Folders, text, and pictures on this desk.', color: '#98f0da' },
  { id: 'tasks', name: 'Tasks', blurb: 'A short list, kept on this desk.', color: '#dfff8b' },
  { id: 'links', name: 'Links', blurb: 'Addresses you want again.', color: '#ffba93' },
  { id: 'python', name: 'Python', blurb: 'Run a script here. Spider\'s helper is separate.', color: '#3bc9db' },
  { id: 'shell', name: 'Shell', blurb: 'A command line for the files on this desk.', color: '#8ce99a' },
  { id: 'web', name: 'Web', blurb: 'Open a page beside the sphere.', color: '#4dabf7' },
  { id: 'worker', name: 'Worker', blurb: 'Whether Spider is linked, and what that shares.', color: '#9775fa' },
  { id: 'hq', name: 'HQ', blurb: 'The private desks and Dust shortcuts.', color: '#ffd43b' },
]);

export const SEED = Object.freeze([
  {
    path: '/Welcome.txt', dir: false, mime: 'text/plain',
    body: [
      'Caveman Focus desk',
      '',
      'The sphere behind these windows is the same one Spider spins.',
      'Drag a window by its title. Double-click the title to fill the desk.',
      'Drag a window to an edge and it snaps.',
      '',
      'Notes, files, tasks, links, and scripts stay in this browser.',
      'They are not sent to Spider. Spider, when it is installed, only shares the spin.',
      '',
      'Start, then Private HQ, opens the desks from before, including Dust shortcuts.',
      '',
    ].join('\n'),
  },
  { path: '/notes', dir: true, mime: '', body: '' },
  { path: '/scripts', dir: true, mime: '', body: '' },
  {
    path: '/notes/sphere.md', dir: false, mime: 'text/markdown',
    body: [
      '# Systems on SPHERE',
      '',
      'Start from the big dot behind this window.',
      '',
      '## On this desk',
      '',
      '- Notes, files, tasks, and links stay in this browser.',
      '- Python you press Run on runs in the page.',
      '- Spider\'s own workbench is the helper on your PC. This page does not call it.',
      '- The spin card is the one Spider watches. The newest change wins.',
      '',
      '## Keys',
      '',
      '- Ctrl+/ or Alt+S opens Start. Esc closes it.',
      '- Ctrl+S saves the note or script you are in.',
      '- Ctrl+Alt and an arrow snaps the focused window.',
      '- Ctrl+Alt+W closes it. Ctrl+Alt+] cycles windows.',
      '',
    ].join('\n'),
  },
  {
    path: '/scripts/hello.py', dir: false, mime: 'text/x-python',
    body: [
      'print("Caveman Focus desk")',
      'print("The sphere and this script stay on your machine.")',
      'for i in range(1, 6):',
      '    print(i, i * i)',
      '',
    ].join('\n'),
  },
]);

const RESERVED = new Set(['True', 'False', 'None', 'and', 'or', 'not', 'print', 'for', 'if', 'else', 'in', 'pass', 'range', 'len', 'str', 'int', 'abs']);

export function normPath(input) {
  const raw = String(input == null ? '' : input).replace(/\\/g, '/').replace(/\0/g, '');
  const parts = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { parts.pop(); continue; }
    if (seg.length > 80) throw new Error('name too long');
    if (/[<>:"|?*\u0000-\u001f]/.test(seg)) throw new Error('name has a character files cannot use');
    parts.push(seg);
  }
  if (parts.length > 16) throw new Error('path too deep');
  return '/' + parts.join('/');
}

export function parentPath(p) {
  const n = normPath(p);
  if (n === '/') return '/';
  const i = n.lastIndexOf('/');
  return i <= 0 ? '/' : n.slice(0, i);
}

export function baseName(p) {
  const n = normPath(p);
  if (n === '/') return '/';
  return n.slice(n.lastIndexOf('/') + 1);
}

export function joinPath(base, rel) {
  const r = String(rel == null ? '' : rel);
  if (r.startsWith('/') || r.startsWith('\\')) return normPath(r);
  const b = normPath(base);
  return normPath((b === '/' ? '' : b) + '/' + r);
}

export function leafName(name) {
  const seg = String(name || '').split(/[/\\]/).filter(Boolean).pop() || '';
  if (!seg || seg === '.' || seg === '..') throw new Error('need a file name');
  const path = normPath('/' + seg);
  if (parentPath(path) !== '/') throw new Error('need a file name');
  return baseName(path);
}

export function safeHttpUrl(v) {
  try {
    const u = new URL(String(v == null ? '' : v).trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    if (u.username || u.password) return '';
    return u.toString();
  } catch (e) {
    return '';
  }
}

export function splitWords(line) {
  const out = [];
  let cur = '';
  let q = '';
  const s = String(line || '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q) q = '';
      else cur += c;
      continue;
    }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === ' ' || c === '\t') {
      if (cur) { out.push(cur); cur = ''; }
      continue;
    }
    cur += c;
  }
  if (q) throw new Error('quote does not end');
  if (cur) out.push(cur);
  return out;
}

// Where a drag should land, in desk pixels. Null means leave it where it is.
// Corners win over edges so a corner can take a quarter of the desk.
export function snapRect(px, py, W, H) {
  if (!(W >= 80 && H >= 80)) return null;
  const x = Number(px), y = Number(py);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const corner = 28, edge = 16;
  const left = x < corner, right = x > W - corner, top = y < corner, bottom = y > H - corner;
  if (left && top) return { x: 0, y: 0, w: W / 2, h: H / 2, kind: 'top left' };
  if (right && top) return { x: W / 2, y: 0, w: W / 2, h: H / 2, kind: 'top right' };
  if (left && bottom) return { x: 0, y: H / 2, w: W / 2, h: H / 2, kind: 'bottom left' };
  if (right && bottom) return { x: W / 2, y: H / 2, w: W / 2, h: H / 2, kind: 'bottom right' };
  if (x < edge) return { x: 0, y: 0, w: W / 2, h: H, kind: 'left half' };
  if (x > W - edge) return { x: W / 2, y: 0, w: W / 2, h: H, kind: 'right half' };
  if (y < edge) return { x: 0, y: 0, w: W, h: H, kind: 'full desk' };
  return null;
}

// Keep a window fully inside the desk. A title-only clamp let the body slide
// under the taskbar, where the desk clips it.
export function clampBox(box, W, H, minW = 260, minH = 180) {
  const w = Math.max(minW, Math.min(Number(box.w) || minW, Math.max(minW, W)));
  const h = Math.max(minH, Math.min(Number(box.h) || minH, Math.max(minH, H)));
  const x = Math.min(Math.max(0, Number(box.x) || 0), Math.max(0, W - w));
  const y = Math.min(Math.max(0, Number(box.y) || 0), Math.max(0, H - h));
  return { x, y, w, h };
}

function sortNodes(a, b) {
  if (!!a.dir !== !!b.dir) return a.dir ? -1 : 1;
  return a.name.localeCompare(b.name);
}

export function memoryStore(rows = []) {
  const map = new Map();
  for (const n of rows) map.set(n.path, Object.assign({}, n));
  return {
    kind: 'memory',
    async all() { return [...map.values()].map((n) => Object.assign({}, n)); },
    async put(n) { map.set(n.path, Object.assign({}, n)); },
    async del(p) { map.delete(p); },
  };
}

export function createFs(store) {
  async function get(path) {
    const p = normPath(path);
    const all = await store.all();
    return all.find((n) => n.path === p) || null;
  }
  async function ensureDir(path) {
    const p = normPath(path);
    if (p === '/') return;
    await ensureDir(parentPath(p));
    const cur = await get(p);
    if (cur && !cur.dir) throw new Error(baseName(p) + ' is a file');
    if (!cur) await store.put({ path: p, name: baseName(p), dir: true, body: '', mime: '', updated: Date.now() });
  }
  return {
    kind: store.kind || 'memory',
    tree: () => store.all(),
    get,
    async list(dir) {
      const d = normPath(dir);
      if (d !== '/') {
        const node = await get(d);
        if (!node || !node.dir) throw new Error('no such folder');
      }
      const all = await store.all();
      return all.filter((n) => parentPath(n.path) === d).sort(sortNodes);
    },
    async mkdir(path) {
      const p = normPath(path);
      if (p === '/') return;
      await ensureDir(p);
    },
    async write(path, body, mime) {
      const p = normPath(path);
      if (p === '/') throw new Error('name the file');
      const text = String(body == null ? '' : body);
      if (text.length > 500000) throw new Error('file is too big');
      const all = await store.all();
      if (all.length >= 300 && !all.some((n) => n.path === p)) throw new Error('too many files');
      const cur = all.find((n) => n.path === p);
      if (cur && cur.dir) throw new Error(baseName(p) + ' is a folder');
      await ensureDir(parentPath(p));
      await store.put({
        path: p, name: baseName(p), dir: false, body: text,
        mime: mime || (cur && cur.mime) || '', updated: Date.now(),
      });
    },
    async remove(path) {
      const p = normPath(path);
      if (p === '/') throw new Error('that stays');
      const all = await store.all();
      const hit = all.filter((n) => n.path === p || n.path.startsWith(p + '/'));
      if (!hit.length) throw new Error('no such file');
      for (const n of hit) await store.del(n.path);
      return hit.length;
    },
    async move(from, to) {
      const src = normPath(from);
      const dst = normPath(to);
      if (src === '/' || dst === '/') throw new Error('that stays');
      if (dst === src || dst.startsWith(src + '/')) throw new Error('cannot move a folder into itself');
      const all = await store.all();
      const hit = all.filter((n) => n.path === src || n.path.startsWith(src + '/'));
      if (!hit.length) throw new Error('no such file');
      if (all.some((n) => n.path === dst)) throw new Error('that name is taken');
      await ensureDir(parentPath(dst));
      const moved = hit.map((n) => {
        const next = dst + n.path.slice(src.length);
        return Object.assign({}, n, { path: next, name: baseName(next), updated: Date.now() });
      });
      for (const n of moved) await store.put(n);
      for (const n of hit) await store.del(n.path);
    },
  };
}

function escHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function mdInline(s) {
  let t = escHtml(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[\s(])\*([^*]+)\*/g, '$1<em>$2</em>');
  t = t.replace(/\[([^\]<]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return t;
}

// A small markdown subset. The source is escaped first, so notes cannot become HTML.
export function renderMd(src) {
  const lines = String(src == null ? '' : src).replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let inList = false;
  let inCode = false;
  const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      closeList();
      inCode = !inCode;
      html += inCode ? '<pre>' : '</pre>';
      continue;
    }
    if (inCode) { html += escHtml(line) + '\n'; continue; }
    if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += '<li>' + mdInline(line.replace(/^\s*[-*]\s+/, '')) + '</li>';
      continue;
    }
    closeList();
    if (!line.trim()) continue;
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      const level = h[1].length + 2;
      html += '<h' + level + '>' + mdInline(h[2]) + '</h' + level + '>';
      continue;
    }
    html += '<p>' + mdInline(line) + '</p>';
  }
  closeList();
  if (inCode) html += '</pre>';
  return html;
}

function stripComment(s) {
  let out = '';
  let q = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      out += c;
      if (c === '\\') { out += s[++i] || ''; continue; }
      if (c === q) q = '';
      continue;
    }
    if (c === '"' || c === "'") { q = c; out += c; continue; }
    if (c === '#') break;
    out += c;
  }
  return out;
}

function programLines(src) {
  const raw = String(src).replace(/\t/g, '    ').split('\n');
  const lines = [];
  raw.forEach((row, idx) => {
    const cut = stripComment(row).replace(/\s+$/, '');
    if (!cut.trim()) return;
    lines.push({ indent: cut.match(/^ */)[0].length, text: cut.trim(), line: idx + 1 });
  });
  return lines;
}

function lex(s) {
  const t = [];
  let i = 0;
  const isD = (c) => c >= '0' && c <= '9';
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\n' || c === '\r' || c === '\t') { i++; continue; }
    if (isD(c) || (c === '.' && isD(s[i + 1]))) {
      let j = i + 1;
      while (isD(s[j]) || s[j] === '.') j++;
      const n = Number(s.slice(i, j));
      if (!Number.isFinite(n)) throw new Error('bad number');
      t.push({ k: 'num', v: n });
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      let v = '';
      while (j < s.length && s[j] !== c) {
        if (s[j] === '\\') {
          const n = s[j + 1];
          v += n === 'n' ? '\n' : n === 't' ? '\t' : (n || '');
          j += 2;
          continue;
        }
        v += s[j++];
      }
      if (s[j] !== c) throw new Error('string does not end');
      t.push({ k: 'str', v });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (/[A-Za-z0-9_]/.test(s[j] || '')) j++;
      t.push({ k: 'name', v: s.slice(i, j) });
      i = j;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (['**', '//', '==', '!=', '<=', '>='].includes(two)) { t.push({ k: 'op', v: two }); i += 2; continue; }
    if ('+-*/%()[]<>=,'.includes(c)) { t.push({ k: 'op', v: c }); i++; continue; }
    throw new Error('cannot read "' + c + '"');
  }
  return t;
}

class Parser {
  constructor(tokens) { this.t = tokens; this.i = 0; }
  peek() { return this.t[this.i] || null; }
  peekOp(v) { const p = this.peek(); return !!(p && p.k === 'op' && p.v === v); }
  peekName(v) { const p = this.peek(); return !!(p && p.k === 'name' && (!v || p.v === v)); }
  eatOp(v) {
    if (!this.peekOp(v)) throw new Error('expected ' + v);
    this.i++;
  }
  eatName() {
    const p = this.peek();
    if (!p || p.k !== 'name') throw new Error('expected a name');
    this.i++;
    return p.v;
  }
  end() {
    if (this.peek()) throw new Error('could not read the rest');
  }
  parseArgs() {
    const args = [];
    const kw = {};
    let sawKw = false;
    if (this.peekOp(')')) return { args, kw };
    while (true) {
      if (this.peekName() && this.t[this.i + 1] && this.t[this.i + 1].k === 'op' && this.t[this.i + 1].v === '=') {
        const name = this.eatName();
        this.eatOp('=');
        sawKw = true;
        kw[name] = this.parseExpr();
      } else {
        if (sawKw) throw new Error('put values before sep and end');
        args.push(this.parseExpr());
      }
      if (this.peekOp(',')) { this.i++; if (this.peekOp(')')) break; continue; }
      break;
    }
    return { args, kw };
  }
  parseExpr() { return this.parseOr(); }
  parseOr() {
    let left = this.parseAnd();
    while (this.peekName('or')) { this.i++; left = { t: 'or', l: left, r: this.parseAnd() }; }
    return left;
  }
  parseAnd() {
    let left = this.parseNot();
    while (this.peekName('and')) { this.i++; left = { t: 'and', l: left, r: this.parseNot() }; }
    return left;
  }
  parseNot() {
    if (this.peekName('not')) { this.i++; return { t: 'not', v: this.parseNot() }; }
    return this.parseCmp();
  }
  parseCmp() {
    const parts = [this.parseAdd()];
    while (this.peek() && this.peek().k === 'op' && ['==', '!=', '<', '>', '<=', '>='].includes(this.peek().v)) {
      parts.push(this.peek().v);
      this.i++;
      parts.push(this.parseAdd());
    }
    if (parts.length === 1) return parts[0];
    return { t: 'cmp', parts };
  }
  parseAdd() {
    let left = this.parseMul();
    while (this.peekOp('+') || this.peekOp('-')) {
      const op = this.peek().v;
      this.i++;
      left = { t: 'bin', op, l: left, r: this.parseMul() };
    }
    return left;
  }
  parseMul() {
    let left = this.parseUnary();
    while (['*', '/', '//', '%'].includes(this.peek() && this.peek().k === 'op' ? this.peek().v : '')) {
      const op = this.peek().v;
      this.i++;
      left = { t: 'bin', op, l: left, r: this.parseUnary() };
    }
    return left;
  }
  parseUnary() {
    if (this.peekOp('+')) { this.i++; return { t: 'pos', v: this.parseUnary() }; }
    if (this.peekOp('-')) { this.i++; return { t: 'neg', v: this.parseUnary() }; }
    return this.parsePower();
  }
  parsePower() {
    const left = this.parsePrimary();
    if (this.peekOp('**')) { this.i++; return { t: 'bin', op: '**', l: left, r: this.parseUnary() }; }
    return left;
  }
  parsePrimary() {
    const p = this.peek();
    if (!p) throw new Error('expected a value');
    if (this.peekOp('(')) { this.i++; const e = this.parseExpr(); this.eatOp(')'); return this.trail(e); }
    if (this.peekOp('[')) {
      this.i++;
      const items = [];
      if (!this.peekOp(']')) {
        do { items.push(this.parseExpr()); } while (this.peekOp(',') && (this.i++, !this.peekOp(']')));
      }
      this.eatOp(']');
      return this.trail({ t: 'list', items });
    }
    if (p.k === 'num') { this.i++; return this.trail({ t: 'num', v: p.v }); }
    if (p.k === 'str') { this.i++; return this.trail({ t: 'str', v: p.v }); }
    if (p.k === 'name') {
      const name = this.eatName();
      if (name === 'True') return this.trail({ t: 'bool', v: true });
      if (name === 'False') return this.trail({ t: 'bool', v: false });
      if (name === 'None') return this.trail({ t: 'none' });
      if (this.peekOp('(')) {
        this.i++;
        const got = this.parseArgs();
        this.eatOp(')');
        if (Object.keys(got.kw).length) throw new Error('desk Python calls do not take names');
        return this.trail({ t: 'call', name, args: got.args });
      }
      return this.trail({ t: 'var', name });
    }
    throw new Error('expected a value');
  }
  trail(node) {
    let n = node;
    while (this.peekOp('[')) {
      this.i++;
      const i = this.parseExpr();
      this.eatOp(']');
      n = { t: 'index', v: n, i };
    }
    return n;
  }
}

function parseExprText(text) {
  const p = new Parser(lex(text));
  const e = p.parseExpr();
  p.end();
  return e;
}

function parseStmt(text, line) {
  if (text === 'pass') return { t: 'pass', line };
  if (/^print\s*\(/.test(text)) {
    const p = new Parser(lex(text));
    if (p.eatName() !== 'print') throw new Error('expected print');
    p.eatOp('(');
    const got = p.parseArgs();
    p.eatOp(')');
    p.end();
    for (const k of Object.keys(got.kw)) if (k !== 'sep' && k !== 'end') throw new Error('print does not take ' + k);
    return { t: 'print', args: got.args, kw: got.kw, line };
  }
  const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=(?!=)\s*(.+)$/.exec(text);
  if (m) {
    if (RESERVED.has(m[1])) throw new Error(m[1] + ' is not a name you can set');
    return { t: 'assign', name: m[1], expr: parseExprText(m[2]), line };
  }
  return { t: 'expr', expr: parseExprText(text), line };
}

function parseBlock(lines, i, indent) {
  const body = [];
  while (i < lines.length) {
    const line = lines[i];
    if (line.indent < indent) break;
    if (line.indent !== indent) throw new Error('indent does not match');
    if (/^else\s*:/.test(line.text)) break;
    if (/^elif\b/.test(line.text)) throw new Error('elif is not in desk Python');
    if (/^(while|def|class|import|from|with|try|lambda)\b/.test(line.text)) throw new Error(line.text.split(/\s+/)[0] + ' is not in desk Python');
    const forM = /^for\s+([A-Za-z_]\w*)\s+in\s+(.+):\s*$/.exec(line.text);
    const ifM = /^if\s+(.+):\s*$/.exec(line.text);
    if (forM || ifM) {
      i++;
      if (i >= lines.length || lines[i].indent <= indent) throw new Error('expected an indented block');
      const child = parseBlock(lines, i, lines[i].indent);
      i = child.i;
      if (forM) {
        if (RESERVED.has(forM[1])) throw new Error(forM[1] + ' is not a name you can set');
        body.push({ t: 'for', name: forM[1], iter: parseExprText(forM[2]), body: child.body, line: line.line });
      } else {
        let els = null;
        if (i < lines.length && lines[i].indent === indent && /^else\s*:\s*$/.test(lines[i].text)) {
          i++;
          if (i >= lines.length || lines[i].indent <= indent) throw new Error('expected an indented block after else');
          const e = parseBlock(lines, i, lines[i].indent);
          els = e.body;
          i = e.i;
        }
        body.push({ t: 'if', test: parseExprText(ifM[1]), body: child.body, else: els, line: line.line });
      }
    } else {
      body.push(parseStmt(line.text, line.line));
      i++;
    }
  }
  return { body, i };
}

function tick(steps) {
  steps.n++;
  if (steps.n > 200000) throw new Error('too many steps');
}

function asNum(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  throw new Error('expected a number');
}

function asInt(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === 'string' && /^-?\d+$/.test(v)) return Number(v);
  throw new Error('not a whole number');
}

function truthy(v) {
  if (v == null || v === false || v === 0 || v === '') return false;
  if (Array.isArray(v) && v.length === 0) return false;
  return true;
}

function pyStr(v) {
  if (typeof v === 'string') return v;
  return pyRepr(v);
}

function pyRepr(v) {
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error('number out of range');
    if (Number.isInteger(v)) return String(v);
    const r = Math.round(v * 1e10) / 1e10;
    return String(r);
  }
  if (typeof v === 'string') return "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  if (Array.isArray(v)) return '[' + v.map(pyRepr).join(', ') + ']';
  throw new Error('cannot show that value');
}

function same(a, b) {
  const an = typeof a === 'number' || typeof a === 'boolean';
  const bn = typeof b === 'number' || typeof b === 'boolean';
  if (an && bn) return asNum(a) === asNum(b);
  if (typeof a === 'string' && typeof b === 'string') return a === b;
  if (a === null || b === null) return a === b;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  return false;
}

function compare(op, a, b) {
  if (op === '==') return same(a, b);
  if (op === '!=') return !same(a, b);
  let x = a, y = b;
  if (typeof x === 'boolean') x = asNum(x);
  if (typeof y === 'boolean') y = asNum(y);
  if (typeof x === 'number' && typeof y === 'number') {
    if (op === '<') return x < y;
    if (op === '>') return x > y;
    if (op === '<=') return x <= y;
    if (op === '>=') return x >= y;
  }
  if (typeof x === 'string' && typeof y === 'string') {
    if (op === '<') return x < y;
    if (op === '>') return x > y;
    if (op === '<=') return x <= y;
    if (op === '>=') return x >= y;
  }
  throw new Error('cannot compare those');
}

function pyMod(a, b) {
  if (b === 0) throw new Error('division by zero');
  const r = a % b;
  if (r === 0) return 0;
  return (r < 0 && b > 0) || (r > 0 && b < 0) ? r + b : r;
}

function repeatStr(s, n) {
  const k = asInt(n);
  if (k < 0) return '';
  if (s.length * k > 5000) throw new Error('string repeat is too long');
  return s.repeat(k);
}

function pyRange(args) {
  let a = 0, b = 0, c = 1;
  if (args.length === 1) b = asInt(args[0]);
  else if (args.length === 2) { a = asInt(args[0]); b = asInt(args[1]); }
  else if (args.length === 3) {
    a = asInt(args[0]); b = asInt(args[1]); c = asInt(args[2]);
    if (c === 0) throw new Error('range step cannot be 0');
  } else throw new Error('range expects 1, 2, or 3 numbers');
  const out = [];
  if (c > 0) for (let i = a; i < b; i += c) { out.push(i); if (out.length > 10000) throw new Error('range is too long'); }
  else for (let i = a; i > b; i += c) { out.push(i); if (out.length > 10000) throw new Error('range is too long'); }
  return out;
}

const FUNCS = {
  len(a) {
    if (typeof a === 'string' || Array.isArray(a)) return a.length;
    throw new Error('len needs a string or a list');
  },
  str(a) { return pyStr(a); },
  int(a) { return asInt(a); },
  abs(a) { return Math.abs(asNum(a)); },
  range(...args) { return pyRange(args); },
};

function evalExpr(node, env, steps) {
  tick(steps);
  switch (node.t) {
    case 'num': return node.v;
    case 'str': return node.v;
    case 'bool': return node.v;
    case 'none': return null;
    case 'list': return node.items.map((n) => evalExpr(n, env, steps));
    case 'var':
      if (!Object.prototype.hasOwnProperty.call(env, node.name)) throw new Error("name '" + node.name + "' is not defined");
      return env[node.name];
    case 'neg': return -asNum(evalExpr(node.v, env, steps));
    case 'pos': return asNum(evalExpr(node.v, env, steps));
    case 'not': return !truthy(evalExpr(node.v, env, steps));
    case 'and': {
      const l = evalExpr(node.l, env, steps);
      return truthy(l) ? evalExpr(node.r, env, steps) : l;
    }
    case 'or': {
      const l = evalExpr(node.l, env, steps);
      return truthy(l) ? l : evalExpr(node.r, env, steps);
    }
    case 'cmp': return evalCmp(node.parts, env, steps);
    case 'bin': return evalBin(node, env, steps);
    case 'call': return evalCall(node, env, steps);
    case 'index': return evalIndex(evalExpr(node.v, env, steps), evalExpr(node.i, env, steps));
    default: throw new Error('cannot run that');
  }
}

function evalCmp(parts, env, steps) {
  let left = evalExpr(parts[0], env, steps);
  for (let i = 1; i < parts.length; i += 2) {
    const right = evalExpr(parts[i + 1], env, steps);
    if (!compare(parts[i], left, right)) return false;
    left = right;
  }
  return true;
}

function evalBin(node, env, steps) {
  const l = evalExpr(node.l, env, steps);
  const r = evalExpr(node.r, env, steps);
  const op = node.op;
  if (op === '+' && typeof l === 'string' && typeof r === 'string') return l + r;
  if (op === '*' && typeof l === 'string') return repeatStr(l, r);
  if (op === '*' && typeof r === 'string') return repeatStr(r, l);
  if (op === '**') {
    const e = asNum(r);
    if (Math.abs(e) > 32) throw new Error('power is too big');
    const v = Math.pow(asNum(l), e);
    if (!Number.isFinite(v)) throw new Error('power is too big');
    return v;
  }
  const a = asNum(l), b = asNum(r);
  if (op === '+') return a + b;
  if (op === '-') return a - b;
  if (op === '*') return a * b;
  if (op === '/') {
    if (b === 0) throw new Error('division by zero');
    return a / b;
  }
  if (op === '//') {
    if (b === 0) throw new Error('division by zero');
    return Math.floor(a / b);
  }
  if (op === '%') return pyMod(a, b);
  throw new Error('cannot run that');
}

function evalCall(node, env, steps) {
  const fn = FUNCS[node.name];
  if (!fn) throw new Error('cannot call ' + node.name);
  const args = node.args.map((a) => evalExpr(a, env, steps));
  return fn(...args);
}

function evalIndex(v, i) {
  if (typeof v === 'string' || Array.isArray(v)) {
    const n = asInt(i);
    const j = n < 0 ? v.length + n : n;
    if (j < 0 || j >= v.length) throw new Error('index out of range');
    return v[j];
  }
  throw new Error('cannot index that');
}

function execBody(body, env, box, steps) {
  for (const stmt of body) {
    try { exec(stmt, env, box, steps); }
    catch (e) {
      if (!e.deskLine && stmt.line) {
        e.deskLine = stmt.line;
        e.message += ' (line ' + stmt.line + ')';
      }
      throw e;
    }
  }
}

function exec(stmt, env, box, steps) {
  tick(steps);
  if (stmt.t === 'pass') return;
  if (stmt.t === 'expr') { evalExpr(stmt.expr, env, steps); return; }
  if (stmt.t === 'assign') { env[stmt.name] = evalExpr(stmt.expr, env, steps); return; }
  if (stmt.t === 'print') {
    const args = stmt.args.map((a) => evalExpr(a, env, steps));
    const sep = stmt.kw.sep ? evalExpr(stmt.kw.sep, env, steps) : ' ';
    const end = stmt.kw.end ? evalExpr(stmt.kw.end, env, steps) : '\n';
    if (typeof sep !== 'string' || typeof end !== 'string') throw new Error('sep and end must be text');
    box.out += args.map(pyStr).join(sep) + end;
    if (box.out.length > 100000) throw new Error('output is too long');
    return;
  }
  if (stmt.t === 'for') {
    const iter = evalExpr(stmt.iter, env, steps);
    if (!Array.isArray(iter)) throw new Error('for needs a list or range');
    for (const item of iter) {
      env[stmt.name] = item;
      execBody(stmt.body, env, box, steps);
    }
    return;
  }
  if (stmt.t === 'if') {
    const arm = truthy(evalExpr(stmt.test, env, steps)) ? stmt.body : (stmt.else || []);
    execBody(arm, env, box, steps);
  }
}

// Runs a small Python: print, names, arithmetic, lists, if/else, and for-range.
// Unsupported words throw, and the page can hand those scripts to full Python.
export function runMiniPy(source) {
  const text = String(source == null ? '' : source);
  if (text.length > 80000) throw new Error('script is too big');
  const lines = programLines(text);
  if (!lines.length) return '';
  if (lines[0].indent !== 0) throw new Error('indent does not match');
  const parsed = parseBlock(lines, 0, 0);
  if (parsed.i !== lines.length) throw new Error('could not read: ' + lines[parsed.i].text);
  const box = { out: '' };
  execBody(parsed.body, Object.create(null), box, { n: 0 });
  return box.out;
}

export function calcExpr(src) {
  const s = String(src || '').trim();
  if (!s || s.length > 80 || !/^[\d\s+\-*/().%]+$/.test(s)) throw new Error('use numbers and + - * / % ( )');
  return runMiniPy('print(' + s + ')').trim();
}

export function deskUnsupported(message) {
  return /cannot call|cannot read|could not read|not in desk Python|indent does not|string does not end|expected an indented|expected print|expected a value|expected a name|expected \(|put values before/.test(String(message || ''));
}
