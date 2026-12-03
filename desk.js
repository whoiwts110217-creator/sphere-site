// desk.js -- the SPHERE desk: windows on the sphere, a taskbar, and the apps.
// The spin card, the canvas, and window.sphereSite stay in site.js. Spider's
// bridge still only passes the spin. Notes and files stay in this browser.
// Spider's Python workbench is the helper on the PC; this page does not call it.

import {
  APPS, SEED, normPath, parentPath, joinPath, leafName, baseName, safeHttpUrl, splitWords,
  snapRect, clampBox, memoryStore, createFs, renderMd, runMiniPy, calcExpr, deskUnsupported,
} from './desk-core.js';

const GLYPH = {
  spin: '<path d="M21 12a9 9 0 1 1-2.6-6.3"/><path d="M21 3v6h-6"/>',
  notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v5h5M8 12h8M8 16h5"/>',
  files: '<path d="M3 7h6l2 2h10v11H3z"/>',
  tasks: '<path d="M8 6l2 2 4-4M8 12l2 2 4-4M8 18l2 2 4-4"/>',
  links: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  python: '<path d="M8 4h6a3 3 0 0 1 3 3v2H8a3 3 0 0 1-3-3 3 3 0 0 1 3-2z"/><path d="M16 20h-6a3 3 0 0 1-3-3v-2h9a3 3 0 0 1 3 3 3 3 0 0 1-3 2z"/>',
  shell: '<path d="M4 5h16v14H4z"/><path d="M7 9l3 3-3 3M12 15h5"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.8 2.5 15.2 0 18M12 3c-2.5 2.8-2.5 15.2 0 18"/>',
  worker: '<circle cx="12" cy="8" r="3"/><path d="M5 19c1.4-3 3.6-4.5 7-4.5s5.6 1.5 7 4.5"/>',
  hq: '<path d="M4 11 12 4l8 7"/><path d="M6 10.5V20h12v-9.5"/>',
};

const PY_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/';
const HELP = [
  'help — this list',
  'ls [folder] — list files',
  'cd folder — change folder',
  'pwd — this folder',
  'cat file — show a file',
  'mkdir folder — new folder',
  'touch file — new empty file',
  'write file text — write a text file',
  'rm path — remove a file or folder',
  'mv from to — rename or move',
  'open path — open in notes, files, or Python',
  'python file — run a script',
  'calc 2+2 — arithmetic',
  'spin on|off|left|right|rpm 20|turns 30',
  'link — Spider link and the spin',
  'date — the clock',
  'apps — desks',
  'clear — clear the screen',
].join('\n');

const LINK_SEED = [
  { title: 'Spider on GitHub', url: 'https://github.com/whoiwts110217-creator/spider' },
  { title: 'Private HQ', url: 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site' },
  { title: 'Caveman Focus', url: 'https://cavemanfocus.com' },
];

const SIZES = {
  spin: [320, 440], notes: [520, 380], files: [640, 460], tasks: [420, 420], links: [480, 440],
  python: [720, 500], shell: [640, 420], web: [720, 520], worker: [500, 440], hq: [460, 460],
};

function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (tag === 'button' && (!attrs || !attrs.type)) n.type = 'button';
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = String(v);
    else if (typeof v === 'function' && k.startsWith('on')) {
      n.addEventListener(k.slice(2).toLowerCase(), (ev) => {
        try {
          const r = v(ev);
          if (r && typeof r.then === 'function') r.catch((err) => fail(n, err));
        } catch (err) { fail(n, err); }
      });
    } else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    n.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return n;
}

function fail(n, err) {
  const host = (n.isConnected && n.closest && n.closest('.win-body')) || document.getElementById('desk');
  banner(host, err && err.message ? err.message : 'Something went wrong');
}

function banner(host, msg) {
  if (!host) return;
  let n = host.querySelector(':scope > .banner');
  if (!msg) { if (n) n.remove(); return; }
  if (!n) { n = el('div', { class: 'banner', role: 'status' }); host.prepend(n); }
  n.textContent = msg;
}

function icon(id) {
  const app = APPS.find((a) => a.id === id);
  const s = document.createElement('span');
  s.className = 'ico';
  if (app) s.style.color = app.color;
  s.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (GLYPH[id] || '') + '</svg>';
  return s;
}

function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
function uid() { return Math.random().toString(36).slice(2, 8); }
function narrow() { return matchMedia('(max-width: 760px)').matches; }
function appName(id) { return (APPS.find((a) => a.id === id) || {}).name || id; }

function bindEditor(area, onTab) {
  area.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const a = area.selectionStart, b = area.selectionEnd;
      area.setRangeText('  ', a, b, 'end');
      area.dispatchEvent(new Event('input'));
    }
    if (onTab) onTab(e);
  });
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('cf-desk', 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains('nodes')) req.result.createObjectStore('nodes', { keyPath: 'path' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('could not open files'));
  });
}

function idbBackend(db) {
  const op = (mode, fn) => new Promise((resolve, reject) => {
    const tx = db.transaction('nodes', mode);
    const req = fn(tx.objectStore('nodes'));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return {
    kind: 'idb',
    all: () => op('readonly', (s) => s.getAll()),
    put: (n) => op('readwrite', (s) => s.put(n)),
    del: (p) => op('readwrite', (s) => s.delete(p)),
  };
}

async function bootFs() {
  let store;
  try { store = idbBackend(await openDb()); }
  catch (e) { store = memoryStore(); store.ephemeral = true; }
  const fs = createFs(store);
  const flag = lsGet('cf-seeded') === '1';
  if ((await fs.tree()).length === 0 && (store.ephemeral || !flag)) {
    for (const n of SEED) {
      if (n.dir) await fs.mkdir(n.path);
      else await fs.write(n.path, n.body, n.mime);
    }
    if (!store.ephemeral) lsSet('cf-seeded', '1');
  }
  fs.ephemeral = !!store.ephemeral;
  return fs;
}

let pyPromise = null;
function loadFullPython() {
  if (!pyPromise) {
    pyPromise = (async () => {
      if (typeof window.loadPyodide !== 'function') {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = PY_URL + 'pyodide.js';
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('full Python did not load'));
          document.head.append(s);
        });
      }
      if (typeof window.loadPyodide !== 'function') throw new Error('full Python did not load');
      return window.loadPyodide({ indexURL: PY_URL });
    })().catch((err) => { pyPromise = null; throw err; });
  }
  return pyPromise;
}

async function runFull(code) {
  const py = await loadFullPython();
  let stdout = '', stderr = '';
  py.setStdout({ batched: (s) => { stdout += s; } });
  py.setStderr({ batched: (s) => { stderr += s; } });
  try {
    await py.runPythonAsync(code);
    return { ok: true, engine: 'Full Python', stdout, stderr };
  } catch (e) {
    return { ok: false, engine: 'Full Python', stdout, stderr: (stderr ? stderr + '\n' : '') + (e.message || String(e)) };
  }
}

async function executePython(code, forceFull) {
  if (!forceFull) {
    try { return { ok: true, engine: 'Desk Python', stdout: runMiniPy(code), stderr: '' }; }
    catch (e) {
      if (!deskUnsupported(e.message)) return { ok: false, engine: 'Desk Python', stdout: '', stderr: e.message };
      try { return await runFull(code); }
      catch (err) { return { ok: false, engine: 'Desk Python', stdout: '', stderr: e.message + '\nFull Python did not load: ' + err.message }; }
    }
  }
  try { return await runFull(code); }
  catch (err) { return { ok: false, engine: 'Full Python', stdout: '', stderr: err.message }; }
}

const wins = {};
const flushers = {};
const refreshers = [];
const ports = {};
const mounted = new Set();
let zTop = 4;
let focusId = 'spin';
let cascade = 0;
let dragging = false;
let fs = null;
let bus = null;

function say(text) {
  const live = document.getElementById('live');
  if (live) live.textContent = text;
}

function deskBox() {
  const r = document.getElementById('desk').getBoundingClientRect();
  return { W: r.width, H: r.height, left: r.left, top: r.top };
}

function defaultRec(id) {
  const { W, H } = deskBox();
  const [dw, dh] = SIZES[id] || [480, 360];
  const w = Math.min(dw, Math.max(260, W - 24));
  const h = Math.min(dh, Math.max(180, H - 24));
  const shift = (cascade++ % 8) * 24;
  const box = clampBox({ x: 96 + shift, y: 28 + shift, w, h }, Math.max(W, 300), Math.max(H, 220));
  return Object.assign(box, { open: false, min: false, max: false, z: ++zTop, before: null });
}

function ensureWindow(id) {
  const desk = document.getElementById('desk');
  let win = document.getElementById('win-' + id);
  const name = appName(id);
  if (!win) {
    win = el('section', { class: 'win', id: 'win-' + id, role: 'region', 'aria-label': name, 'data-app': id, hidden: true });
    win.append(
      el('header', { class: 'win-bar', tabindex: '-1' },
        el('h2', { text: name }),
        el('div', { class: 'win-ctl' },
          el('button', { type: 'button', 'data-act': 'min', 'aria-label': 'Minimize ' + name, text: '–' }),
          el('button', { type: 'button', 'data-act': 'max', 'aria-label': 'Maximize ' + name, text: '□' }),
          el('button', { type: 'button', 'data-act': 'close', 'aria-label': 'Close ' + name, text: '×' }))),
      el('div', { class: 'win-body' }));
    desk.append(win);
  }
  if (!win.querySelector('.rh')) {
    for (const dir of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
      win.append(el('div', { class: 'rh rh-' + dir, 'data-resize': dir }));
    }
  }
  return win;
}

function apply(id) {
  const rec = wins[id];
  const node = document.getElementById('win-' + id);
  if (!rec || !node) return;
  node.hidden = !rec.open || rec.min;
  node.classList.toggle('is-max', !!(rec.max && rec.open && !rec.min));
  node.classList.toggle('is-focus', focusId === id && rec.open && !rec.min);
  node.style.zIndex = String(rec.z || 3);
  if (!rec.max) {
    node.style.right = 'auto';
    node.style.bottom = 'auto';
    node.style.left = rec.x + 'px';
    node.style.top = rec.y + 'px';
    node.style.width = rec.w + 'px';
    node.style.height = rec.h + 'px';
  }
  const maxBtn = node.querySelector('[data-act="max"]');
  if (maxBtn) {
    maxBtn.textContent = rec.max ? '❐' : '□';
    maxBtn.setAttribute('aria-label', (rec.max ? 'Restore ' : 'Maximize ') + appName(id));
  }
}

function paintTaskbar() {
  const pins = document.getElementById('taskpins');
  pins.replaceChildren();
  for (const app of APPS) {
    const rec = wins[app.id];
    const open = !!(rec && rec.open);
    const focused = open && !rec.min && focusId === app.id;
    const b = el('button', {
      type: 'button',
      class: 'pin' + (open ? ' is-run' : '') + (open && rec.min ? ' is-min' : '') + (focused ? ' is-focus' : ''),
      title: app.name,
      'aria-label': app.name,
      'aria-pressed': open && !rec.min ? 'true' : 'false',
      onClick: () => onPin(app.id),
    }, icon(app.id), el('span', { class: 'lbl', text: app.name }), el('i', { class: 'runbar' }));
    pins.append(b);
  }
}

function focus(id, opts = {}) {
  const rec = wins[id];
  if (!rec || !rec.open) return;
  rec.min = false;
  if (!opts.keepZ) rec.z = ++zTop;
  focusId = id;
  for (const key of Object.keys(wins)) apply(key);
  paintTaskbar();
  if (opts.dom) document.querySelector('#win-' + id + ' .win-bar')?.focus();
}

function save() {
  lsSet('cf-layout', JSON.stringify({ v: 1, focus: focusId, wins }));
}

function openApp(id, animate) {
  if (!APPS.some((a) => a.id === id)) return;
  if (!wins[id]) wins[id] = defaultRec(id);
  const rec = wins[id];
  const fresh = !(rec.open && !rec.min);
  rec.open = true;
  rec.min = false;
  ensureWindow(id);
  mount(id);
  const node = document.getElementById('win-' + id);
  if (animate && fresh) {
    node.classList.remove('rise');
    void node.offsetWidth;
    node.classList.add('rise');
    node.addEventListener('animationend', () => node.classList.remove('rise'), { once: true });
  }
  focus(id, { dom: !!animate });
  save();
  if (animate) say(appName(id) + ' open');
}

function minimize(id) {
  if (!wins[id] || !wins[id].open) return;
  wins[id].min = true;
  apply(id);
  paintTaskbar();
  save();
}

async function closeApp(id) {
  if (flushers[id]) { try { await flushers[id](); } catch (e) { /* keep the window closeable */ } }
  if (!wins[id]) return;
  wins[id].open = false;
  wins[id].min = false;
  if (focusId === id) focusId = Object.keys(wins).find((k) => wins[k].open && !wins[k].min) || '';
  for (const key of Object.keys(wins)) apply(key);
  paintTaskbar();
  save();
  say(appName(id) + ' closed');
}

function maximize(id) {
  const rec = wins[id];
  if (!rec) return;
  if (narrow()) return;
  rec.open = true;
  rec.min = false;
  if (rec.max) {
    rec.max = false;
    if (rec.before) Object.assign(rec, rec.before);
  } else {
    rec.before = { x: rec.x, y: rec.y, w: rec.w, h: rec.h };
    rec.max = true;
  }
  focus(id);
  save();
}

function onPin(id) {
  const rec = wins[id];
  if (!rec || !rec.open) openApp(id, true);
  else if (rec.min || focusId !== id) focus(id, { dom: true });
  else minimize(id);
  save();
}

function fitAll() {
  if (dragging || narrow()) return;
  const { W, H } = deskBox();
  if (W < 80 || H < 80) return;
  for (const id of Object.keys(wins)) {
    const rec = wins[id];
    if (!rec.open || rec.max) continue;
    Object.assign(rec, clampBox(rec, W, H));
    apply(id);
  }
}

function showGhost(hit) {
  const g = document.getElementById('snapghost');
  if (!hit) { g.hidden = true; return; }
  g.hidden = false;
  g.style.left = hit.x + 'px';
  g.style.top = hit.y + 'px';
  g.style.width = hit.w + 'px';
  g.style.height = hit.h + 'px';
  g.textContent = hit.kind;
}

function mount(id) {
  if (mounted.has(id)) return;
  mounted.add(id);
  const body = document.querySelector('#win-' + id + ' .win-body');
  const fn = MOUNTS[id];
  if (fn && body) fn(body);
}

function loadLayout() {
  try {
    const raw = JSON.parse(lsGet('cf-layout') || 'null');
    if (!raw || raw.v !== 1 || !raw.wins) return false;
    for (const app of APPS) {
      const r = raw.wins[app.id];
      if (!r) continue;
      wins[app.id] = {
        x: Number(r.x) || 0, y: Number(r.y) || 0, w: Number(r.w) || 360, h: Number(r.h) || 280,
        open: !!r.open, min: !!r.min, max: !!r.max, z: Number(r.z) || 1, before: r.before || null,
      };
    }
    focusId = raw.focus && wins[raw.focus] ? raw.focus : 'spin';
    zTop = Math.max(4, ...Object.values(wins).map((w) => w.z || 0));
    return true;
  } catch (e) { return false; }
}

function firstLayout() {
  const { W, H } = deskBox();
  const spin = defaultRec('spin');
  spin.open = true;
  spin.w = Math.min(320, Math.max(260, W - 28));
  spin.h = Math.min(440, Math.max(220, H - 28));
  spin.x = Math.max(8, W - spin.w - 14);
  spin.y = 14;
  spin.z = 2;
  wins.spin = spin;
  focusId = 'spin';
  if (W >= 980 && H >= 520) {
    const notes = defaultRec('notes');
    notes.open = true;
    notes.w = Math.min(500, Math.max(320, W - spin.w - 160));
    notes.h = Math.min(360, H - 36);
    notes.x = 112;
    notes.y = Math.max(16, H - notes.h - 16);
    notes.z = 3;
    wins.notes = notes;
    focusId = 'notes';
  }
  zTop = 4;
}

function startDrag(e, bar) {
  if (e.button !== 0 || narrow()) return;
  if (e.target.closest('button')) return;
  const id = bar.closest('.win').dataset.app;
  focus(id);
  const rec = wins[id];
  const win = bar.closest('.win');
  const box = win.getBoundingClientRect();
  let ox = e.clientX - box.left;
  let oy = e.clientY - box.top;
  const sx = e.clientX, sy = e.clientY;
  let moved = false;
  dragging = true;
  document.body.classList.add('is-drag');
  win.classList.add('is-dragging');
  const move = (ev) => {
    if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
    if (!moved && rec.max) {
      const w = Math.min((rec.before && rec.before.w) || 520, deskBox().W - 16);
      const h = Math.min((rec.before && rec.before.h) || 380, deskBox().H - 16);
      rec.max = false;
      rec.w = w;
      rec.h = h;
      ox = Math.min(w - 24, Math.max(24, ox));
    }
    moved = true;
    const d = deskBox();
    rec.x = Math.min(Math.max(0, ev.clientX - d.left - ox), Math.max(0, d.W - rec.w));
    rec.y = Math.min(Math.max(0, ev.clientY - d.top - oy), Math.max(0, d.H - rec.h));
    apply(id);
    showGhost(snapRect(ev.clientX - d.left, ev.clientY - d.top, d.W, d.H));
  };
  const end = (ev) => {
    bar.removeEventListener('pointermove', move);
    bar.removeEventListener('pointerup', end);
    bar.removeEventListener('pointercancel', end);
    dragging = false;
    document.body.classList.remove('is-drag');
    win.classList.remove('is-dragging');
    const d = deskBox();
    const hit = moved ? snapRect(ev.clientX - d.left, ev.clientY - d.top, d.W, d.H) : null;
    showGhost(null);
    if (hit && hit.kind === 'full desk') maximize(id);
    else if (hit) {
      rec.max = false;
      rec.x = hit.x; rec.y = hit.y; rec.w = hit.w; rec.h = hit.h;
      apply(id);
      say(appName(id) + ' snapped ' + hit.kind);
      save();
    } else save();
  };
  bar.addEventListener('pointermove', move);
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);
  bar.setPointerCapture(e.pointerId);
}

function startResize(e, handle) {
  if (e.button !== 0 || narrow()) return;
  const id = handle.closest('.win').dataset.app;
  const rec = wins[id];
  if (!rec || rec.max) return;
  e.preventDefault();
  focus(id);
  const dir = handle.dataset.resize;
  const x0 = rec.x, y0 = rec.y, w0 = rec.w, h0 = rec.h, px = e.clientX, py = e.clientY;
  dragging = true;
  document.body.classList.add('is-drag');
  const move = (ev) => {
    const dx = ev.clientX - px, dy = ev.clientY - py;
    let x = x0, y = y0, w = w0, h = h0;
    if (dir.includes('e')) w = w0 + dx;
    if (dir.includes('s')) h = h0 + dy;
    if (dir.includes('w')) { w = w0 - dx; x = x0 + dx; }
    if (dir.includes('n')) { h = h0 - dy; y = y0 + dy; }
    if (w < 260) { if (dir.includes('w')) x -= 260 - w; w = 260; }
    if (h < 180) { if (dir.includes('n')) y -= 180 - h; h = 180; }
    const d = deskBox();
    rec.x = x; rec.y = y; rec.w = Math.min(w, d.W); rec.h = Math.min(h, d.H);
    apply(id);
  };
  const end = () => {
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    dragging = false;
    document.body.classList.remove('is-drag');
    const d = deskBox();
    Object.assign(rec, clampBox(rec, d.W, d.H));
    apply(id);
    save();
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.setPointerCapture(e.pointerId);
}

function tellFs() {
  for (const fn of refreshers) {
    try {
      const r = fn();
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch (e) { /* one view can fail alone */ }
  }
  try { bus && bus.postMessage('fs'); } catch (e) { /* another tab will catch up on focus */ }
}

function loadRecent() {
  try { const r = JSON.parse(lsGet('cf-recent') || '[]'); return Array.isArray(r) ? r.slice(0, 6) : []; }
  catch (e) { return []; }
}
function remember(path) {
  const next = [path, ...loadRecent().filter((p) => p !== path)].slice(0, 6);
  lsSet('cf-recent', JSON.stringify(next));
  if (!document.getElementById('startmenu').hidden) paintRecent();
}

function readList(key, seed) {
  const raw = lsGet(key);
  if (raw == null) { lsSet(key, JSON.stringify(seed)); return seed.map((x) => Object.assign({}, x)); }
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}

async function importFiles(dir, fileList) {
  const notes = [];
  for (const f of fileList) {
    try {
      const name = leafName(f.name);
      if (f.size > 700000) { notes.push(name + ' is over 700 KB'); continue; }
      const img = /^image\/(png|jpeg|gif|webp)$/.test(f.type);
      let body, mime;
      if (img) {
        body = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result || ''));
          r.onerror = () => reject(new Error('could not read ' + name));
          r.readAsDataURL(f);
        });
        mime = f.type;
      } else {
        body = await f.text();
        if (body.includes('\0')) { notes.push(name + ' is not text'); continue; }
        mime = f.type || 'text/plain';
      }
      await fs.write(joinPath(dir, name), body, mime);
    } catch (err) { notes.push(err.message); }
  }
  tellFs();
  return notes.filter(Boolean).join(' ');
}

async function openByPath(p) {
  const n = await fs.get(normPath(p));
  if (!n) throw new Error('no such file');
  remember(n.path);
  if (n.dir) { openApp('files', true); await ports.filesAt(n.path); return; }
  if (/\.py$/i.test(n.name)) { openApp('python', true); await ports.pythonOpen(n.path); return; }
  if (String(n.mime).startsWith('image/') || String(n.body).startsWith('data:image/')) {
    openApp('files', true); await ports.filesAt(parentPath(n.path), n.path); return;
  }
  openApp('notes', true);
  await ports.notesOpen(n.path);
}

function spinCmd(words) {
  const sub = (words[0] || 'on').toLowerCase();
  const $ = (id) => document.getElementById(id);
  if (sub === 'off' || sub === 'stop') $('spinstop').click();
  else if (sub === 'left' || sub === 'right') {
    if ($('spindirname').textContent !== (sub === 'left' ? 'Left' : 'Right')) $('spindir').click();
  } else if (sub === 'rpm') {
    $('spinspeed').value = words[1] || '12';
    $('spinspeed').dispatchEvent(new Event('change', { bubbles: true }));
  } else if (sub === 'turns') {
    $('spinturns').value = words[1] || '';
    $('spinturns').dispatchEvent(new Event('change', { bubbles: true }));
    $('spin').click();
  } else $('spin').click();
  const st = window.sphereSite && window.sphereSite.spinState();
  return st ? st.text : 'Spin updated.';
}

const MOUNTS = {
  spin() {},
  notes(body) {
    let path = '';
    let saved = '';
    let timer = null;
    const list = el('div', { class: 'navlist' });
    const name = el('input', { class: 'field', type: 'text', 'aria-label': 'Note name', spellcheck: 'false' });
    const area = el('textarea', { class: 'editor', 'aria-label': 'Note' });
    const preview = el('div', { class: 'md', hidden: true });
    let showing = false;
    const save = async () => {
      if (!path) return;
      await fs.write(path, area.value, path.endsWith('.txt') ? 'text/plain' : 'text/markdown');
      saved = area.value;
      tellFs();
    };
    flushers.notes = async () => { clearTimeout(timer); await save(); };
    area.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => save().catch((err) => banner(body, err.message)), 400);
      if (showing) preview.innerHTML = renderMd(area.value);
    });
    bindEditor(area);
    async function openPath(p) {
      const prev = path, prevText = area.value, prevSaved = saved;
      path = p;
      if (prev && prev !== p && prevText !== prevSaved) await fs.write(prev, prevText, 'text/markdown');
      const n = await fs.get(p);
      if (path !== p) return;
      area.value = n && !n.dir ? n.body : '';
      saved = area.value;
      name.value = n ? n.name : baseName(p);
      preview.innerHTML = renderMd(area.value);
      remember(p);
      paint();
    }
    ports.notesOpen = openPath;
    async function paint() {
      const all = await fs.tree();
      const files = all.filter((n) => !n.dir && /\.(md|txt)$/i.test(n.name)).sort((a, b) => a.path.localeCompare(b.path));
      list.replaceChildren(...(files.length ? files.map((f) => el('button', {
        type: 'button', class: 'rowbtn' + (f.path === path ? ' on' : ''), text: f.name, title: f.path,
        onClick: () => openPath(f.path),
      })) : [el('p', { class: 'muted', text: 'No notes yet.' })]));
    }
    refreshers.push(() => { paint(); });
    name.addEventListener('change', async () => {
      if (!path) return;
      try {
        const dest = joinPath(parentPath(path), leafName(name.value));
        if (dest === path) return;
        await fs.move(path, dest);
        path = dest;
        remember(dest);
        tellFs();
      } catch (err) { banner(body, err.message); name.value = baseName(path); }
    });
    const previewBtn = el('button', { type: 'button', text: 'Preview', onClick: () => {
      showing = !showing;
      preview.hidden = !showing;
      area.hidden = showing;
      previewBtn.classList.toggle('on', showing);
      if (showing) preview.innerHTML = renderMd(area.value);
    } });
    body.append(
      el('div', { class: 'split' },
        el('div', {},
          el('div', { class: 'row' }, el('button', { type: 'button', text: 'New', onClick: async () => {
            let dest = '/notes/untitled.md', i = 2;
            while (await fs.get(dest)) dest = '/notes/untitled-' + (i++) + '.md';
            await fs.write(dest, '# \n\n', 'text/markdown');
            tellFs();
            await openPath(dest);
            area.focus();
          } })),
          list),
        el('div', { class: 'editor-wrap' },
          el('div', { class: 'row' }, name, previewBtn),
          area, preview)));
    queueMicrotask(() => { if (!path) openPath('/notes/sphere.md').catch(() => {}); });
  },
  files(body) {
    let cwd = '/';
    let selected = '';
    let makerKind = 'file';
    const crumbs = el('div', { class: 'crumbs' });
    const list = el('div', { class: 'navlist' });
    const preview = el('div', { class: 'preview' });
    const maker = el('div', { class: 'row', hidden: true });
    const makerInput = el('input', { class: 'field', type: 'text', 'aria-label': 'New name' });
    const picker = el('input', { type: 'file', multiple: true, hidden: true });
    if (fs.ephemeral) banner(body, 'This browser could not keep files. They last until you close the page.');
    async function refresh() {
      try {
        const d = normPath(cwd);
        cwd = d;
        const parts = d.split('/').filter(Boolean);
        crumbs.replaceChildren();
        const bits = [['/', '/'], ...parts.map((seg, i) => ['/' + parts.slice(0, i + 1).join('/'), seg])];
        for (const [p, label] of bits) {
          crumbs.append(el('button', { type: 'button', text: label, onClick: () => { cwd = p; selected = ''; refresh(); } }));
        }
        const rows = await fs.list(d);
        list.replaceChildren(...(rows.length ? rows.map((n) => el('button', {
          type: 'button', class: 'rowbtn' + (n.path === selected ? ' on' : ''),
          text: n.dir ? n.name + '/' : n.name,
          onClick: () => { selected = n.path; show(n); refresh(); },
          onDblclick: () => openByPath(n.path),
        })) : [el('p', { class: 'muted', text: 'Empty folder.' })]));
        if (!selected) {
          preview.replaceChildren(el('p', { class: 'muted', text: 'Select a file. Double-click to open it.' }));
          return;
        }
        const node = await fs.get(selected);
        if (node && parentPath(node.path) === d) show(node);
        else { selected = ''; preview.replaceChildren(el('p', { class: 'muted', text: 'Select a file. Double-click to open it.' })); }
      } catch (err) {
        if (cwd !== '/') { cwd = '/'; selected = ''; return refresh(); }
        banner(body, err.message);
      }
    }
    function show(n) {
      preview.replaceChildren();
      const title = el('strong', { text: n.name });
      const del = el('button', { type: 'button', text: 'Delete', onClick: async () => {
        if (del.dataset.arm !== '1') { del.dataset.arm = '1'; del.textContent = 'Delete?'; return; }
        await fs.remove(n.path);
        selected = '';
        tellFs();
      } });
      preview.append(el('div', { class: 'row' }, title, del));
      if (n.dir) { preview.append(el('p', { class: 'muted', text: 'Folder. Double-click to open it.' })); return; }
      if (String(n.body).startsWith('data:image/')) {
        const img = el('img', { alt: n.name });
        img.src = n.body;
        preview.append(img);
        return;
      }
      preview.append(el('pre', { text: String(n.body).slice(0, 8000) }));
    }
    ports.filesAt = async (dir, sel) => { cwd = normPath(dir); selected = sel || ''; await refresh(); };
    refreshers.push(() => { refresh(); });
    maker.append(makerInput, el('button', { type: 'button', text: 'Create', onClick: async () => {
      const dest = joinPath(cwd, leafName(makerInput.value));
      if (makerKind === 'dir') await fs.mkdir(dest);
      else await fs.write(dest, '', 'text/plain');
      maker.hidden = true;
      makerInput.value = '';
      tellFs();
    } }), el('button', { type: 'button', text: 'Cancel', onClick: () => { maker.hidden = true; } }));
    picker.addEventListener('change', () => { importFiles(cwd, picker.files).then((m) => banner(body, m)); picker.value = ''; });
    body.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); body.classList.add('drop'); } });
    body.addEventListener('dragleave', () => body.classList.remove('drop'));
    body.addEventListener('drop', (e) => {
      if (!e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      body.classList.remove('drop');
      importFiles(cwd, e.dataTransfer.files).then((m) => banner(body, m));
    });
    body.append(
      el('div', { class: 'row' },
        el('button', { type: 'button', text: 'Up', onClick: () => { if (cwd !== '/') { cwd = parentPath(cwd); selected = ''; refresh(); } } }),
        crumbs),
      el('div', { class: 'row' },
        el('button', { type: 'button', text: 'New file', onClick: () => { makerKind = 'file'; maker.hidden = false; makerInput.focus(); } }),
        el('button', { type: 'button', text: 'New folder', onClick: () => { makerKind = 'dir'; maker.hidden = false; makerInput.focus(); } }),
        el('button', { type: 'button', text: 'Upload', onClick: () => picker.click() })),
      maker,
      el('div', { class: 'split' }, list, preview),
      picker);
    refresh();
  },
  tasks(body) {
    let rows = readList('cf-tasks', [{ id: uid(), text: 'Snap a window to the left edge', done: false }]);
    const list = el('div');
    const input = el('input', { class: 'field', type: 'text', 'aria-label': 'New task', placeholder: 'Add a task' });
    let filter = 'open';
    function write() { lsSet('cf-tasks', JSON.stringify(rows)); }
    function paint() {
      const shown = rows.filter((t) => filter === 'all' || (filter === 'open' ? !t.done : t.done));
      list.replaceChildren(...(shown.length ? shown.map((t) => {
        const box = el('input', { type: 'checkbox' });
        box.checked = !!t.done;
        box.addEventListener('change', () => { t.done = box.checked; write(); paint(); });
        return el('div', { class: 'task' + (t.done ? ' done' : '') }, box, el('span', { text: t.text }),
          el('button', { type: 'button', text: 'Remove', onClick: () => { rows = rows.filter((x) => x.id !== t.id); write(); paint(); } }));
      }) : [el('p', { class: 'muted', text: filter === 'done' ? 'Nothing finished yet.' : 'Nothing open.' })]));
    }
    ports.tasksReload = () => { rows = readList('cf-tasks', []); paint(); };
    const filters = ['open', 'all', 'done'].map((name) => el('button', {
      type: 'button', text: name[0].toUpperCase() + name.slice(1), class: name === filter ? 'on' : '',
      onClick: () => { filter = name; filters.forEach((b) => b.classList.toggle('on', b.textContent.toLowerCase() === name)); paint(); },
    }));
    body.append(el('form', { class: 'row', onSubmit: (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      rows.unshift({ id: uid(), text: text.slice(0, 240), done: false });
      input.value = '';
      write();
      paint();
    } }, input, el('button', { type: 'submit', text: 'Add' })), el('div', { class: 'row' }, ...filters), list);
    paint();
  },
  links(body) {
    let rows = readList('cf-links', LINK_SEED.map((x) => Object.assign({ id: uid() }, x)));
    const list = el('div');
    const url = el('input', { class: 'field', type: 'url', placeholder: 'https://', 'aria-label': 'Address' });
    const title = el('input', { class: 'field', type: 'text', placeholder: 'Name', 'aria-label': 'Name' });
    function write() { lsSet('cf-links', JSON.stringify(rows)); }
    function paint() {
      list.replaceChildren(...(rows.length ? rows.map((item) => el('div', { class: 'row' },
        el('button', { type: 'button', text: item.title, onClick: () => { openApp('web', true); ports.webGo(item.url); } }),
        el('a', { href: item.url, target: '_blank', rel: 'noopener noreferrer', text: 'Tab' }),
        el('button', { type: 'button', text: 'Remove', onClick: () => { rows = rows.filter((x) => x.id !== item.id); write(); paint(); } })))
        : [el('p', { class: 'muted', text: 'No links yet.' })]));
    }
    ports.linksReload = () => { rows = readList('cf-links', []); paint(); };
    body.append(el('form', { class: 'row', onSubmit: (e) => {
      e.preventDefault();
      const safe = safeHttpUrl(url.value);
      if (!safe) { banner(body, 'Use an http or https address.'); return; }
      banner(body, '');
      rows.unshift({ id: uid(), title: (title.value.trim() || safe).slice(0, 80), url: safe });
      url.value = ''; title.value = '';
      write();
      paint();
    } }, url, title, el('button', { type: 'submit', text: 'Save' })), list);
    paint();
  },
  python(body) {
    let current = '';
    let saved = '';
    const list = el('div', { class: 'navlist' });
    const nameEl = el('div', { class: 'muted', text: '' });
    const area = el('textarea', { class: 'editor', spellcheck: 'false', 'aria-label': 'Python' });
    const out = el('pre', { class: 'out', text: '' });
    const engine = el('div', { class: 'envbar', text: 'Run uses desk Python in this page. Full Python loads once from the network. Spider\'s workbench stays on the helper on your PC.' });
    const runBtn = el('button', { type: 'button', text: 'Run' });
    const fullBtn = el('button', { type: 'button', text: 'Full Python' });
    async function load(p) {
      const prev = current, prevText = area.value, prevSaved = saved;
      current = p;
      if (prev && prev !== p && prevText !== prevSaved) await fs.write(prev, prevText, 'text/x-python');
      const n = await fs.get(p);
      if (current !== p) return;
      area.value = n && !n.dir ? n.body : '';
      saved = area.value;
      nameEl.textContent = p;
      remember(p);
      paint();
    }
    ports.pythonOpen = load;
    async function paint() {
      const all = await fs.tree();
      const files = all.filter((n) => !n.dir && /\.py$/i.test(n.name)).sort((a, b) => a.path.localeCompare(b.path));
      list.replaceChildren(...(files.length ? files.map((f) => el('button', {
        type: 'button', class: 'rowbtn' + (f.path === current ? ' on' : ''), text: f.name, title: f.path,
        onClick: () => load(f.path),
      })) : [el('p', { class: 'muted', text: 'No scripts yet.' })]));
    }
    refreshers.push(() => { paint(); });
    flushers.python = async () => { if (current) { await fs.write(current, area.value, 'text/x-python'); saved = area.value; } };
    async function run(full) {
      if (current) { await fs.write(current, area.value, 'text/x-python'); saved = area.value; tellFs(); }
      runBtn.disabled = fullBtn.disabled = true;
      runBtn.textContent = 'Running…';
      const res = await executePython(area.value, full);
      runBtn.disabled = fullBtn.disabled = false;
      runBtn.textContent = 'Run';
      engine.textContent = (res.ok ? 'Ran with ' : 'Stopped in ') + res.engine + '.';
      out.textContent = (res.stdout || '') + (res.stderr ? (res.stdout ? '\n' : '') + res.stderr : '') || '(no output)';
      out.classList.toggle('bad', !res.ok);
    }
    const go = (full) => run(full).catch((err) => banner(body, err.message));
    runBtn.addEventListener('click', () => go(false));
    fullBtn.addEventListener('click', () => go(true));
    bindEditor(area, (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); go(false); } });
    body.append(engine, el('div', { class: 'split' },
      el('div', {}, el('div', { class: 'row' }, el('button', { type: 'button', text: 'New', onClick: async () => {
        let dest = '/scripts/script.py', i = 2;
        while (await fs.get(dest)) dest = '/scripts/script-' + (i++) + '.py';
        await fs.write(dest, 'print("hello")\n', 'text/x-python');
        tellFs();
        await load(dest);
        area.focus();
      } })), list),
      el('div', { class: 'editor-wrap' }, el('div', { class: 'row' }, nameEl, runBtn, fullBtn), area, out)));
    queueMicrotask(() => { if (!current) load('/scripts/hello.py').catch(() => {}); });
  },
  shell(body) {
    let cwd = '/';
    const history = [];
    let hist = 0;
    const log = el('div', { class: 'term-log' });
    const prompt = el('span', { text: 'desk:/$' });
    const input = el('input', { class: 'term-in', type: 'text', 'aria-label': 'Command', spellcheck: 'false', autocomplete: 'off' });
    function print(text, cls) {
      const d = document.createElement('div');
      if (cls) d.className = cls;
      d.textContent = text;
      log.append(d);
      while (log.childNodes.length > 400) log.firstChild.remove();
      log.scrollTop = log.scrollHeight;
    }
    function setCwd(next) { cwd = next; prompt.textContent = 'desk:' + cwd + '$'; }
    async function runLine(line) {
      const words = splitWords(line);
      const cmd = words[0];
      const arg = words.slice(1);
      if (!cmd) return;
      if (cmd === 'help') return print(HELP);
      if (cmd === 'clear') return log.replaceChildren();
      if (cmd === 'pwd') return print(cwd);
      if (cmd === 'date') return print(new Date().toString());
      if (cmd === 'apps') return APPS.forEach((a) => print(a.name + '  ' + a.blurb));
      if (cmd === 'link') {
        const st = window.sphereSite && window.sphereSite.spinState();
        print(st && st.linked ? 'Linked to Spider.' : 'Spider is not linked.');
        if (st) print(st.text);
        return;
      }
      if (cmd === 'spin') return print(spinCmd(arg));
      if (cmd === 'calc') return print(calcExpr(arg.join(' ')));
      if (cmd === 'ls') {
        const dir = arg[0] ? joinPath(cwd, arg[0]) : cwd;
        const rows = await fs.list(dir);
        if (!rows.length) print('(empty)');
        rows.forEach((n) => print(n.dir ? n.name + '/' : n.name));
        return;
      }
      if (cmd === 'cd') {
        const dest = arg[0] ? joinPath(cwd, arg[0]) : '/';
        if (dest !== '/') {
          const n = await fs.get(dest);
          if (!n || !n.dir) throw new Error('no such folder');
        }
        setCwd(dest);
        return;
      }
      if (cmd === 'cat' || cmd === 'open' || cmd === 'python' || cmd === 'mkdir' || cmd === 'touch' || cmd === 'rm') {
        if (!arg[0]) throw new Error(cmd + ' needs a path');
        const p = joinPath(cwd, arg[0]);
        if (cmd === 'cat') {
          const n = await fs.get(p);
          if (!n) throw new Error('no such file');
          if (n.dir) throw new Error('that is a folder');
          print(String(n.body).startsWith('data:image/') ? '(picture) ' + n.name : n.body);
        } else if (cmd === 'open') await openByPath(p);
        else if (cmd === 'python') {
          const n = await fs.get(p);
          if (!n || n.dir) throw new Error('no such script');
          const res = await executePython(n.body, false);
          print('— ' + res.engine + ' —', res.ok ? '' : 'bad');
          if (res.stdout) print(res.stdout.replace(/\n$/, ''));
          if (res.stderr) print(res.stderr, 'bad');
        } else if (cmd === 'mkdir') { await fs.mkdir(p); tellFs(); print('made ' + p); }
        else if (cmd === 'touch') {
          const n = await fs.get(p);
          if (n && n.dir) throw new Error('that is a folder');
          await fs.write(p, n ? n.body : '', (n && n.mime) || 'text/plain');
          tellFs();
          print(n ? 'touched ' + p : 'made ' + p);
        } else { const n = await fs.remove(p); tellFs(); print('removed ' + n); }
        return;
      }
      if (cmd === 'write') {
        if (!arg[0]) throw new Error('write needs a path');
        const p = joinPath(cwd, arg[0]);
        const text = arg.slice(1).join(' ');
        await fs.write(p, text.endsWith('\n') ? text : text + '\n', 'text/plain');
        tellFs();
        print('wrote ' + p);
        return;
      }
      if (cmd === 'mv') {
        if (arg.length < 2) throw new Error('mv needs two paths');
        await fs.move(joinPath(cwd, arg[0]), joinPath(cwd, arg[1]));
        tellFs();
        print('moved');
        return;
      }
      throw new Error('No such command. Type help.');
    }
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowUp') { e.preventDefault(); if (hist > 0) { hist -= 1; input.value = history[hist] || ''; } }
      if (e.key === 'ArrowDown') { e.preventDefault(); hist = Math.min(history.length, hist + 1); input.value = history[hist] || ''; }
    });
    body.append(el('div', { class: 'shell' }, log, el('form', { class: 'term-form', onSubmit: (e) => {
      e.preventDefault();
      const line = input.value;
      input.value = '';
      if (line.trim()) { history.push(line); hist = history.length; }
      print('desk:' + cwd + '$ ' + line, 'cmd');
      runLine(line).catch((err) => print(err.message, 'bad'));
    } }, prompt, input)));
    print('SPHERE desk shell. Type help.');
  },
  web(body) {
    const addr = el('input', { class: 'field', type: 'url', placeholder: 'https://', 'aria-label': 'Address' });
    const frame = el('iframe', { title: 'Web page', sandbox: 'allow-scripts allow-forms allow-popups', referrerpolicy: 'no-referrer', hidden: true });
    const home = el('div', { class: 'webhome' });
    const note = el('p', { class: 'muted', text: 'If a page stays blank, it refused to be shown inside the desk. Tab opens it on its own.' });
    const hist = [];
    function showHome() {
      home.hidden = false;
      frame.hidden = true;
      frame.src = 'about:blank';
      addr.value = '';
    }
    ports.webGo = (url) => {
      const safe = safeHttpUrl(url);
      if (!safe) { banner(body, 'Use an http or https address.'); return; }
      banner(body, '');
      addr.value = safe;
      home.hidden = true;
      frame.hidden = false;
      frame.src = safe;
      hist.push(safe);
    };
    home.append(el('p', { text: 'Open a page beside the sphere.' }), ...LINK_SEED.map((item) => el('button', {
      type: 'button', text: item.title, onClick: () => ports.webGo(item.url),
    })));
    body.append(el('form', { class: 'row', onSubmit: (e) => { e.preventDefault(); ports.webGo(addr.value); } },
      el('button', { type: 'button', text: 'Back', onClick: () => { hist.pop(); const prev = hist.pop(); if (!prev) showHome(); else ports.webGo(prev); } }),
      el('button', { type: 'button', text: 'Home', onClick: () => { hist.length = 0; showHome(); } }),
      addr,
      el('button', { type: 'submit', text: 'Go' }),
      el('button', { type: 'button', text: 'Tab', onClick: () => { const safe = safeHttpUrl(addr.value); if (safe) window.open(safe, '_blank', 'noopener,noreferrer'); } })),
      note, home, frame);
  },
  worker(body) {
    body.append(
      el('div', { id: 'wstat', class: 'wstat off', text: 'Checking Spider…' }),
      el('p', { id: 'wline', class: 'lead', text: '' }),
      el('h3', { text: 'What is linked' }),
      el('p', { text: 'Spider and this page share one spin: on or off, speed, direction, and how many turns. The newest change wins. Nothing else on this desk is sent to Spider.' }),
      el('h3', { text: 'What stays here' }),
      el('p', { text: 'Notes, files, tasks, links, and scripts stay in this browser. Python you run here runs in the page. Spider\'s Python workbench is the helper on your PC, and its AI worker is the extension (Alt+Shift+S). This site cannot start those.' }),
      el('p', {}, el('a', { href: 'https://github.com/whoiwts110217-creator/spider', target: '_blank', rel: 'noopener noreferrer', text: 'Spider on GitHub' })));
    refreshLink();
  },
  hq(body) {
    const nav = document.querySelector('#startmenu .hq-links');
    body.append(
      el('p', { class: 'lead', text: 'These are the private desks this page linked to before. Dust shortcuts are on the full workspace. The desks on this site stay in this browser.' }),
      nav ? nav.cloneNode(true) : el('p', { text: 'The private HQ links are in Start.' }));
  },
};

function refreshLink() {
  const st = window.sphereSite && window.sphereSite.spinState && window.sphereSite.spinState();
  const on = !!(st && st.linked);
  const tray = document.getElementById('traylink');
  tray.className = 'traylink ' + (on ? 'on' : 'off');
  tray.textContent = on ? 'Linked' : 'Not linked';
  tray.title = document.getElementById('link')?.textContent || '';
  const wstat = document.getElementById('wstat');
  if (wstat) {
    wstat.className = 'wstat ' + (on ? 'on' : 'off');
    wstat.textContent = on ? 'Spider is linked. The spin matches.' : 'Spider is not linked. The spin stays in this browser.';
  }
  const wline = document.getElementById('wline');
  if (wline && st) wline.textContent = st.text;
}

function paintStart() {
  const grid = document.getElementById('startgrid');
  grid.replaceChildren(...APPS.map((app) => {
    const b = el('button', {
      type: 'button', class: 'tile', 'data-find': app.name + ' ' + app.blurb, 'data-go': app.id,
      onClick: () => { closeStart(); openApp(app.id, true); },
    }, icon(app.id), el('span', { class: 'tile-name', text: app.name }), el('span', { class: 'tile-blurb', text: app.blurb }));
    b.style.setProperty('--tile', app.color);
    return b;
  }));
}

function paintRecent() {
  const box = document.getElementById('recent');
  const items = loadRecent();
  box.replaceChildren(...(items.length ? items.map((p) => el('button', {
    type: 'button', class: 'rowbtn', 'data-find': p, text: p,
    onClick: () => { closeStart(); openByPath(p).catch((err) => say(err.message)); },
  })) : [el('p', { class: 'muted', text: 'Files you open show up here.' })]));
}

let beforeStart = null;
function openStart() {
  const start = document.getElementById('startmenu');
  if (!start.hidden) { document.getElementById('startq').focus(); return; }
  beforeStart = document.activeElement;
  start.hidden = false;
  const btn = document.getElementById('startbtn');
  btn.setAttribute('aria-expanded', 'true');
  btn.classList.add('on');
  const q = document.getElementById('startq');
  q.value = '';
  paintRecent();
  q.dispatchEvent(new Event('input'));
  q.focus();
}
function closeStart() {
  const start = document.getElementById('startmenu');
  if (start.hidden) return;
  start.hidden = true;
  const btn = document.getElementById('startbtn');
  btn.setAttribute('aria-expanded', 'false');
  btn.classList.remove('on');
  try { beforeStart && beforeStart.focus && beforeStart.focus(); } catch (e) { /* the old focus may be gone */ }
}

function paintIcons() {
  const nav = el('nav', { class: 'desk-icons', 'aria-label': 'Desk icons' });
  for (const id of ['notes', 'files', 'python', 'tasks']) {
    const app = APPS.find((a) => a.id === id);
    const b = el('button', { type: 'button', title: app.blurb, onClick: () => openApp(id, true) }, icon(id), el('span', { text: app.name }));
    nav.append(b);
  }
  document.getElementById('desk').append(nav);
}

function tickClock() {
  const d = new Date();
  const clock = document.getElementById('clock');
  clock.dateTime = d.toISOString();
  clock.textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  clock.title = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  refreshLink();
}

async function boot() {
  const desk = document.getElementById('desk');
  if (!desk) return;
  fs = await bootFs();
  try { bus = new BroadcastChannel('cf-desk'); bus.onmessage = (e) => { if (e.data === 'fs') refreshers.forEach((fn) => fn()); }; }
  catch (e) { bus = null; }

  paintIcons();
  paintStart();
  const had = loadLayout();
  if (!had || !wins.spin) firstLayout();
  for (const id of Object.keys(wins)) {
    if (!wins[id].open) continue;
    ensureWindow(id);
    mount(id);
    apply(id);
  }
  paintTaskbar();
  fitAll();
  tickClock();
  setInterval(tickClock, 1000);
  requestAnimationFrame(() => { fitAll(); dispatchEvent(new Event('resize')); });
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => fitAll()).observe(desk);

  desk.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest && e.target.closest('.rh');
    if (handle && desk.contains(handle)) { startResize(e, handle); return; }
    const bar = e.target.closest && e.target.closest('.win-bar');
    if (bar && desk.contains(bar)) { startDrag(e, bar); return; }
    const win = e.target.closest && e.target.closest('.win');
    if (win && desk.contains(win)) focus(win.dataset.app);
  });
  desk.addEventListener('dblclick', (e) => {
    const bar = e.target.closest && e.target.closest('.win-bar');
    if (!bar || e.target.closest('button') || narrow()) return;
    maximize(bar.closest('.win').dataset.app);
  });
  desk.addEventListener('click', (e) => {
    const btn = e.target.closest && e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.closest('.win')?.dataset.app;
    if (!id) return;
    if (btn.dataset.act === 'min') minimize(id);
    if (btn.dataset.act === 'max') maximize(id);
    if (btn.dataset.act === 'close') closeApp(id);
  });
  desk.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  desk.addEventListener('drop', (e) => {
    if (!e.dataTransfer.files || !e.dataTransfer.files.length) return;
    if (e.target.closest && e.target.closest('#win-files')) return;
    e.preventDefault();
    importFiles('/inbox', e.dataTransfer.files).then((m) => say(m || 'Saved in /inbox'));
  });

  const start = document.getElementById('startmenu');
  const startBtn = document.getElementById('startbtn');
  const q = document.getElementById('startq');
  startBtn.addEventListener('click', () => { if (start.hidden) openStart(); else closeStart(); });
  q.addEventListener('input', () => {
    const n = q.value.trim().toLowerCase();
    let shown = 0;
    for (const node of start.querySelectorAll('[data-find]')) {
      const hit = !n || node.getAttribute('data-find').toLowerCase().includes(n);
      node.hidden = !hit;
      if (hit) shown++;
    }
    document.getElementById('starempty').hidden = shown !== 0;
  });
  document.addEventListener('pointerdown', (e) => {
    if (start.hidden) return;
    if (start.contains(e.target) || startBtn.contains(e.target)) return;
    closeStart();
  });
  start.addEventListener('keydown', (e) => {
    const items = [...start.querySelectorAll('button, a, input')].filter((n) => !n.hidden && !n.closest('[hidden]'));
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (items[Math.min(items.length - 1, i + 1)] || items[0])?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0) q.focus(); else items[i - 1].focus(); }
    if (e.key === 'Tab') {
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
      e.preventDefault();
      const fn = flushers[focusId];
      if (fn) Promise.resolve(fn()).catch((err) => banner(document.querySelector('#win-' + focusId + ' .win-body'), err.message));
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === '/' || e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      if (start.hidden) openStart(); else closeStart();
      return;
    }
    if (e.key === 'Escape') {
      if (!start.hidden) { e.preventDefault(); closeStart(); return; }
      if (typing) document.activeElement.blur();
      return;
    }
    if (!typing && e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); openStart(); return; }
    if (!typing && e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) { openStart(); return; }
    if (typing) return;
    if (e.ctrlKey && e.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && wins[focusId]) {
      e.preventDefault();
      const d = deskBox();
      const rec = wins[focusId];
      if (e.key === 'ArrowLeft') { rec.max = false; Object.assign(rec, { x: 0, y: 0, w: d.W / 2, h: d.H }); }
      if (e.key === 'ArrowRight') { rec.max = false; Object.assign(rec, { x: d.W / 2, y: 0, w: d.W / 2, h: d.H }); }
      if (e.key === 'ArrowUp') { maximize(focusId); return; }
      if (e.key === 'ArrowDown') { minimize(focusId); return; }
      apply(focusId); save();
      return;
    }
    if (e.ctrlKey && e.altKey && (e.key === ']' || e.key === 'w' || e.key === 'W')) {
      e.preventDefault();
      if (e.key === ']' ) {
        const ids = APPS.map((a) => a.id).filter((id) => wins[id] && wins[id].open && !wins[id].min);
        if (!ids.length) return;
        const i = Math.max(0, ids.indexOf(focusId));
        focus(ids[(i + 1) % ids.length], { dom: true });
      } else closeApp(focusId);
    }
  });

  addEventListener('storage', (e) => {
    if (e.key === 'cf-tasks') ports.tasksReload && ports.tasksReload();
    if (e.key === 'cf-links') ports.linksReload && ports.linksReload();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') Object.values(flushers).forEach((fn) => { try { fn(); } catch (e) { /* best effort */ } });
  });

  window.sphereDesk = {
    open: (id) => openApp(id, false),
    close: (id) => closeApp(id),
    apps: () => APPS.map((a) => a.id),
    files: () => fs.tree(),
    run: (code, full) => executePython(code, !!full),
    focus: () => focusId,
    layout: () => JSON.parse(JSON.stringify(wins)),
  };
}

boot().catch((err) => {
  const desk = document.getElementById('desk');
  if (!desk) return;
  const b = document.createElement('div');
  b.className = 'banner';
  b.setAttribute('role', 'status');
  b.textContent = 'The desk did not finish opening. The sphere and spin still work. ' + (err && err.message ? err.message : '');
  desk.prepend(b);
});
