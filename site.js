// site.js -- SPHERE front door, Rev E.
// Draws the sphere like a shop drawing (graduated ring, numbered balloons,
// dashed hidden lines), runs the spin drive, and keeps the spin in step with
// Spider 3.0 and other tabs. Rev E adds Daylight Ops, a home desk, last-opened
// times, copy-link, a shortcut sheet, Let the sphere decide and spin stats.
//
// Contract with Spider (keep it): the <meta name="spider-sphere-site"> tag,
// window.postMessage on channel "spider-sphere" (site sends hello/set, Spider
// sends ready/state), the shared "sphereSpin" record where the newest "at"
// wins, spin.js byte-identical to spider/extension/lib/spin.js, and the
// window.sphereSite API that Spider's tests call.

import * as SP from './spin.js';

// ------------------------------------------------------------------ constants
const HQ = 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site';
const JOB_ROOMS = `${HQ}/?room=shop&job=rooms`;
const CH = 'spider-sphere';
const LOCAL = 'sphereSpin';
const CALM_KEY = 'sphereCalmMode';
const THEME_KEY = 'sphereTheme';
const PREFS_KEY = 'sphereFrontDoor';
const REVISION = 'E';
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// The six desks. Ids are stable: Spider and old links use them.
const DESKS = [
  { id: 'tasks', key: '1', name: 'Tasks', goto: 'Tasks', use: 'Keep today’s priorities and open jobs in one queue.', url: `${HQ}/?desk=tasks`, lat: 26, lon: -34 },
  { id: 'notes', key: '2', name: 'Notes', goto: 'Notes', use: 'Write memos and keep running notes on each job.', url: `${HQ}/?desk=notes`, lat: 12, lon: 42 },
  { id: 'links', key: '3', name: 'Links', goto: 'Links', use: 'Save the references and sites you keep going back to.', url: `${HQ}/?desk=links`, lat: -18, lon: 112 },
  { id: 'images', key: '4', name: 'Photos', goto: 'Photos', use: 'Move ordinary shop photos from your phone to your computer.', url: `${HQ}/?desk=images`, lat: -26, lon: -112 },
  { id: 'workbench', key: '5', name: 'Workbench', goto: 'the Workbench', use: 'Run Job Rooms with Mara, Jules and Ren, and step into the RedHawk annex.', url: `${HQ}/?desk=workbench`, sub: { label: 'Open Job Rooms', url: JOB_ROOMS }, lat: 40, lon: 160 },
  { id: 'hq', key: '6', name: 'Full workspace', goto: 'the full workspace', use: 'See every desk in one place, plus Dust, where nothing gets lost.', url: HQ, lat: -46, lon: 8 },
];
const DESK_BY_ID = new Map(DESKS.map((d) => [d.id, d]));
const HASH_ALIASES = { photos: 'images', workspace: 'hq', 'full-workspace': 'hq', 'job-rooms': 'workbench' };
const PRESET_TURNS = [5, 15, 30];
const trimSlash = (u) => String(u).replace(/\/$/, '');
const URL_TO_DESK = new Map(DESKS.map((d) => [trimSlash(d.url), d.id]));
URL_TO_DESK.set(trimSlash(JOB_ROOMS), 'workbench');

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const coarsePointer = window.matchMedia('(pointer: coarse)');
const lightQuery = window.matchMedia('(prefers-color-scheme: light)');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
}
function todayKey(n = new Date()) {
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}
function ago(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24);
  if (d < 2) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return 'on ' + new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

// ------------------------------------------------------------------ preferences (this browser only)
const prefs = Object.assign(
  { visits: 0, last: null, home: null, seen: [], orbitDone: false, labels: true, opened: {}, spunDay: '', spunToday: 0 },
  load(PREFS_KEY, {}) || {}
);
prefs.visits = (Number(prefs.visits) || 0) + 1;
prefs.seen = Array.isArray(prefs.seen) ? prefs.seen.filter((id) => DESK_BY_ID.has(id)) : [];
if (!DESK_BY_ID.has(prefs.home)) prefs.home = null;
if (!prefs.opened || typeof prefs.opened !== 'object') prefs.opened = {};
if (prefs.spunDay !== todayKey()) { prefs.spunDay = todayKey(); prefs.spunToday = 0; }
save(PREFS_KEY, prefs);

let calm = (() => {
  const stored = load(CALM_KEY, null);
  return stored === null ? reducedMotion.matches : stored === 1 || stored === '1' || stored === true;
})();

// ------------------------------------------------------------------ toast and announcements
let toastTimer = null;
function toast(text, ms = 2800) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  el.classList.remove('is-hiding');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.add('is-hiding');
    toastTimer = setTimeout(() => { el.hidden = true; }, 220);
  }, ms);
}
function announce(text) {
  const el = $('#globe-sr');
  el.textContent = '';
  setTimeout(() => { el.textContent = text; }, 30);
}

// ------------------------------------------------------------------ spin state, shared with Spider and other tabs
let spin = SP.normSpin(load(LOCAL, null));
let spinTurns = SP.turnsDone(spin);
let spinLine = '';
let linked = false;
let spiderVersion = '';
let bridgeChecking = true;
let handshakeTimer = null;
let nudgedFor = 0;

const post = (type, state) => window.postMessage({ channel: CH, from: 'site', type, state }, location.origin);

function applySpin(s) {
  const x = SP.normSpin(s);
  if (x.at < spin.at) return false;
  spin = x;
  spinTurns = SP.turnsDone(spin);
  save(LOCAL, spin);
  renderSpin(true);
  wake();
  return true;
}

function setSpin(patch, by = 'SPHERE website') {
  const next = SP.change(spin, patch, by);
  applySpin(next);
  post('set', next);
  return next;
}

function renderSpin(full) {
  const line = SP.describeSpin(spin);
  if (line !== spinLine) {
    spinLine = line;
    $('#spinstate').textContent = line;
  }
  const bar = $('#spinbar');
  const showBar = spin.target > 0 && (spin.on || SP.turnsDone(spin) > 0);
  bar.hidden = !showBar;
  if (showBar) {
    const pct = clamp((SP.turnsDone(spin) / spin.target) * 100, 0, 100);
    bar.firstElementChild.style.width = pct.toFixed(1) + '%';
  }
  if (!full) return;
  const spinBtn = $('#spin');
  spinBtn.textContent = spin.on ? 'Restart' : 'Spin';
  spinBtn.classList.toggle('is-on', spin.on);
  $('#spinstop').disabled = !spin.on;
  $('#spindirname').textContent = spin.dir < 0 ? 'left' : 'right';
  if (document.activeElement !== $('#spinspeed')) $('#spinspeed').value = String(spin.rpm);
  $('#spinrpm').textContent = String(spin.rpm);
  if (document.activeElement !== $('#spinturns')) {
    $('#spinturns').value = spin.target && !PRESET_TURNS.includes(spin.target) ? String(spin.target) : '';
  }
  $('#spinby').textContent = spin.at
    ? `Last changed by ${spin.by || 'SPHERE'} at ${new Date(spin.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
    : 'Ready when you are.';
  $$('[data-rpm-preset]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.rpmPreset) === spin.rpm)));
  $$('[data-turns-preset]').forEach((b) => b.setAttribute('aria-pressed', String(SP.parseTurns(b.dataset.turnsPreset) === spin.target)));
}

// Spin stats: turns spun today in this browser
let statsSavedAt = 0;
function addSpun(turns) {
  if (!(turns > 0)) return;
  const k = todayKey();
  if (prefs.spunDay !== k) { prefs.spunDay = k; prefs.spunToday = 0; }
  prefs.spunToday += turns;
  const now = performance.now();
  if (now - statsSavedAt > 1500) {
    statsSavedAt = now;
    save(PREFS_KEY, prefs);
    renderStats();
  }
}
function renderStats() {
  const t = prefs.spunDay === todayKey() ? prefs.spunToday : 0;
  const whole = Math.floor(t + 1e-9);
  $('#spinstats').textContent = whole >= 1
    ? `Today in this browser: ${whole.toLocaleString()} turn${whole === 1 ? '' : 's'}, or ${Math.round(t * 360).toLocaleString()}° of spin.`
    : 'No spin yet today.';
}

// ------------------------------------------------------------------ Spider handshake (honest: says linked only when Spider answers)
function renderBridgeStatus() {
  const chip = $('#link');
  const summary = $('#bridge-summary');
  if (linked) {
    const ver = spiderVersion ? ` ${spiderVersion}` : '';
    chip.className = 'status-chip on';
    chip.textContent = 'Linked';
    summary.textContent = `Linked to Spider${ver} in this browser. A spin started here or on Spider’s SPHERE page shows up in both.`;
    return;
  }
  if (bridgeChecking) {
    chip.className = 'status-chip checking';
    chip.textContent = 'Checking';
    summary.textContent = 'Looking for the Spider extension in this browser.';
    return;
  }
  chip.className = 'status-chip';
  chip.textContent = 'Not in this browser';
  summary.textContent = 'Spider isn’t running in this browser, so the spin syncs between tabs here instead. Every desk still opens normally.';
}

function probeSpiderBridge() {
  if (linked) { renderBridgeStatus(); return; }
  bridgeChecking = true;
  renderBridgeStatus();
  clearTimeout(handshakeTimer);
  post('hello');
  setTimeout(() => { if (!linked) post('hello'); }, 320);
  handshakeTimer = setTimeout(() => {
    bridgeChecking = false;
    renderBridgeStatus();
  }, 900);
}

window.addEventListener('message', (e) => {
  const m = e.data;
  if (e.source !== window || !m || m.channel !== CH || m.from !== 'spider') return;
  if (m.type === 'ready') { post('hello'); return; }
  if (m.type === 'state') {
    const first = !linked;
    linked = true;
    bridgeChecking = false;
    spiderVersion = m.version || spiderVersion;
    clearTimeout(handshakeTimer);
    renderBridgeStatus();
    if (!applySpin(m.state) && first) post('set', spin);
  }
});

window.addEventListener('storage', (e) => {
  if (e.key === LOCAL && e.newValue) {
    try { applySpin(JSON.parse(e.newValue)); } catch (err) { /* ignore malformed storage */ }
  }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !linked) post('hello');
  if (!document.hidden) wake();
});

// ------------------------------------------------------------------ spin drive controls
function startSpin() {
  const typed = $('#spinturns').value.trim();
  setSpin({ on: true, restart: true, ...(typed ? { target: SP.parseTurns(typed) } : {}) });
}
function toggleSpin() {
  if (spin.on) setSpin({ on: false });
  else setSpin({ on: true, restart: true });
}
$('#spin').addEventListener('click', startSpin);
$('#spinstop').addEventListener('click', () => setSpin({ on: false }));
$('#spindir').addEventListener('click', () => setSpin({ dir: -spin.dir }));
$('#spinreset').addEventListener('click', () => { setSpin({ reset: true }); toast('Spin drive reset.'); });

let speedTimer = null;
$('#spinspeed').addEventListener('input', () => {
  const rpm = SP.clampRpm($('#spinspeed').value);
  $('#spinrpm').textContent = String(rpm);
  clearTimeout(speedTimer);
  speedTimer = setTimeout(() => setSpin({ rpm }), 120);
});
$('#spinspeed').addEventListener('change', () => {
  clearTimeout(speedTimer);
  setSpin({ rpm: SP.clampRpm($('#spinspeed').value) });
});
$('#spinturns').addEventListener('change', () => setSpin({ target: SP.parseTurns($('#spinturns').value) }));
$('#spinturns').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });

$$('[data-rpm-preset]').forEach((btn) => {
  btn.addEventListener('click', () => setSpin({ rpm: SP.clampRpm(btn.dataset.rpmPreset) }));
});
$$('[data-turns-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    $('#spinturns').value = '';
    setSpin({ target: SP.parseTurns(btn.dataset.turnsPreset) });
  });
});

setInterval(() => {
  if (SP.finished(spin)) {
    setSpin({ on: false }, spin.by || 'SPHERE website');
    toast(SP.describeSpin(spin));
  }
  // A gentle nudge after ten minutes of continuous spin, once per spin
  if (spin.on && spin.since && Date.now() - spin.since > 10 * 60000 && nudgedFor !== spin.since && !document.hidden) {
    nudgedFor = spin.since;
    toast('Ten minutes of spin. Good moment to stretch.', 4200);
  }
}, 500);

$('#bridge-recheck').addEventListener('click', () => probeSpiderBridge());
$('#decide').addEventListener('click', () => letSphereDecide());

// ------------------------------------------------------------------ calm mode
function renderCalm() {
  root.classList.toggle('calm', calm);
  $('#calm-toggle').setAttribute('aria-pressed', String(calm));
}
function toggleCalm() {
  calm = !calm;
  save(CALM_KEY, calm ? 1 : 0);
  renderCalm();
  toast(calm ? 'Calm mode on: fewer effects, same controls.' : 'Calm mode off.');
  wake();
}
$('#calm-toggle').addEventListener('click', toggleCalm);
renderCalm();

// ------------------------------------------------------------------ theme: night (default) or Daylight Ops, a whiteprint
const PALETTES = {
  dark: {
    ink: '232, 239, 244', plate: 'rgba(11, 31, 51, 0.86)', balloon: '#0b1f33', keyInk: '#e8eff4', keyInkOn: '#0b1f33',
    labelInk: '#d9e4ec', labelHot: '#ffffff', accent: '#e7c35e', orbit: '231, 195, 94', atmo: '167, 199, 218',
    body: ['#20507b', '#143a5e', '#0a1d31'], stars: true, limb: 0.5, grid: [0.1, 0.075], hidden: 0.1, ringBack: 0.13, ring: 0.55, tick: [0.8, 0.5], axis: 0.28,
  },
  light: {
    ink: '18, 53, 91', plate: 'rgba(244, 247, 251, 0.92)', balloon: '#ffffff', keyInk: '#12355b', keyInkOn: '#ffffff',
    labelInk: '#12355b', labelHot: '#06182b', accent: '#9a6a00', orbit: '160, 110, 10', atmo: '18, 53, 91',
    body: ['#ffffff', '#eef3f9', '#d5e0ec'], stars: false, limb: 0.72, grid: [0.12, 0.09], hidden: 0.17, ringBack: 0.18, ring: 0.7, tick: [0.85, 0.55], axis: 0.4,
  },
};
let theme = root.dataset.theme === 'light' ? 'light' : 'dark';   // set before paint by the script in <head>
let PAL = PALETTES[theme];
const deskColor = {};
function readDeskColors() {
  const cs = getComputedStyle(root);
  DESKS.forEach((d) => { deskColor[d.id] = cs.getPropertyValue(`--t${d.key}`).trim() || '#e8eff4'; });
}
function storedTheme() {
  try { const t = localStorage.getItem(THEME_KEY); return t === 'light' || t === 'dark' ? t : null; } catch (e) { return null; }
}
function applyTheme(next, persist) {
  theme = next === 'light' ? 'light' : 'dark';
  PAL = PALETTES[theme];
  root.dataset.theme = theme;
  if (persist) { try { localStorage.setItem(THEME_KEY, theme); } catch (e) { /* private mode */ } }
  $('#theme-toggle').setAttribute('aria-pressed', String(theme === 'light'));
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f4f7fb' : '#0b1f33');
  readDeskColors();
  wake();
}
function toggleTheme() {
  applyTheme(theme === 'light' ? 'dark' : 'light', true);
  toast(theme === 'light' ? 'Daylight Ops on.' : 'Night ops on.');
}
$('#theme-toggle').addEventListener('click', toggleTheme);
lightQuery.addEventListener?.('change', (e) => { if (!storedTheme()) applyTheme(e.matches ? 'light' : 'dark', false); });

// ------------------------------------------------------------------ sphere geometry
const canvas = $('#globe');
const ctx = canvas.getContext('2d');
const RING_K = 1.36;      // graduated ring radius, in sphere radii
const ORBIT_K = 1.17;     // construction orbit
const HOME = { yaw: -4 * DEG, pitch: 0.36 };
const DRIFT = (0.6 * TAU) / 60000;   // idle drift: 0.6 turns a minute, in radians per ms

let W = 0, H = 0, DPR = 1, S = 0, sf = 1;
let yaw = HOME.yaw, pitch = HOME.pitch, zoom = 1;
let cY = 1, sY = 0, cP = 1, sP = 0;
let velYaw = 0, velPitch = 0;
let camGoal = null;
let drag = null;
let pinch = null;
const pointers = new Map();
let showLabels = prefs.labels !== false;
let selectedId = null;
let hoverId = null;
let previewId = null;
let projected = [];
let lockPulse = null;
let pirouette = null;
let decide = null;
let shooting = null;
let nextShootingAt = performance.now() + 60000 + Math.random() * 90000;
let introStart = null;

const P = (lat, lon, k = 1) => {
  const a = lat * DEG, b = lon * DEG;
  return [k * Math.cos(a) * Math.sin(b), k * Math.sin(a), k * Math.cos(a) * Math.cos(b)];
};

// Parallels and meridians
const GRID = [];
for (let lat = -60; lat <= 60; lat += 30) {
  const ring = [];
  for (let lon = 0; lon <= 360; lon += 4) ring.push(P(lat, lon));
  GRID.push(ring);
}
for (let lon = 0; lon < 180; lon += 30) {
  const ring = [];
  for (let a = 0; a <= 360; a += 4) {
    const t = a * DEG, l = lon * DEG;
    ring.push([Math.cos(t) * Math.sin(l), Math.sin(t), Math.cos(t) * Math.cos(l)]);
  }
  GRID.push(ring);
}
// Graduated ring in the equator plane: circle plus ticks every 5 degrees
const RING = [];
for (let lon = 0; lon <= 360; lon += 3) RING.push(P(0, lon, RING_K));
const TICKS = [];
for (let lon = 0; lon < 360; lon += 5) {
  const major = lon % 30 === 0, mid = lon % 10 === 0;
  const len = major ? 0.085 : mid ? 0.05 : 0.03;
  TICKS.push({ lon, major, a: P(0, lon, RING_K), b: P(0, lon, RING_K + len), label: String((360 - lon) % 360) });
}
// One inclined construction orbit (drawn as a chain line)
const ORBIT = [];
{
  const tx = 0.46, tz = -0.32;
  const cx = Math.cos(tx), sx = Math.sin(tx), cz = Math.cos(tz), sz = Math.sin(tz);
  for (let a = 0; a <= 360; a += 3) {
    const r = a * DEG;
    const x0 = Math.cos(r) * ORBIT_K, z0 = Math.sin(r) * ORBIT_K;
    const y1 = -z0 * sx, z1 = z0 * cx;
    ORBIT.push([x0 * cz - y1 * sz, x0 * sz + y1 * cz, z1]);
  }
}
const AXIS = [[0, -1.24, 0], [0, 1.24, 0]];
const NODES = DESKS.map((d) => Object.assign({}, d, { p: P(d.lat, d.lon) }));
// Background stars, deterministic so the sky doesn't reshuffle on reload
const STARS = Array.from({ length: 78 }, (_, i) => ({
  x: ((i * 73.137 + 11) % 100) / 100,
  y: ((i * 41.913 + 17) % 100) / 100,
  r: 0.5 + (i % 3) * 0.38,
  a: 0.14 + (i % 5) * 0.07,
  ph: i * 0.7,
}));

function project(v) {
  const x = v[0], y = v[1], z = v[2];
  const x1 = x * cY - z * sY;
  const z1 = x * sY + z * cY;
  return [x1, y * cP - z1 * sP, y * sP + z1 * cP];
}

function resize() {
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  // Phones get a slightly lower canvas resolution: sharp enough, cheaper to draw
  DPR = Math.min(Math.min(r.width, r.height) < 480 ? 1.75 : 2, window.devicePixelRatio || 1);
  W = r.width;
  H = r.height;
  S = Math.min(W, H);
  sf = clamp(S / 640, 0.55, 1.2);
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  wake();
}

// ------------------------------------------------------------------ drawing
function motionOK() { return !calm && !reducedMotion.matches; }
function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
const ink = (a) => `rgba(${PAL.ink}, ${a.toFixed(3)})`;

// Stroke many segments, bucketed by depth so each bucket is one path.
function strokeSegments(lines, opts) {
  const buckets = [[], [], [], [], []];   // 0: hidden (back), 1..4: front by depth
  for (const pts of lines) {
    let prev = null;
    for (const v of pts) {
      const q = project(v);
      if (prev) {
        const z = (prev[2] + q[2]) / 2;
        buckets[z < 0 ? 0 : 1 + Math.min(3, Math.floor(z * 4))].push(prev, q);
      }
      prev = q;
    }
  }
  const { cx, cy, R } = opts;
  for (let b = 0; b < 5; b++) {
    const segs = buckets[b];
    if (!segs.length) continue;
    ctx.beginPath();
    for (let i = 0; i < segs.length; i += 2) {
      ctx.moveTo(cx + segs[i][0] * R, cy - segs[i][1] * R);
      ctx.lineTo(cx + segs[i + 1][0] * R, cy - segs[i + 1][1] * R);
    }
    ctx.setLineDash(b === 0 ? opts.hiddenDash : []);
    ctx.strokeStyle = b === 0 ? ink(PAL.hidden) : ink(PAL.grid[0] + b * PAL.grid[1]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

// Split a closed path into back and front halves by depth.
function strokeHalf(pts, wantFront, cx, cy, R) {
  ctx.beginPath();
  let pen = false;
  let prev = project(pts[0]);
  for (let i = 1; i < pts.length; i++) {
    const q = project(pts[i]);
    const front = (prev[2] + q[2]) / 2 >= 0;
    if (front === wantFront) {
      if (!pen) { ctx.moveTo(cx + prev[0] * R, cy - prev[1] * R); pen = true; }
      ctx.lineTo(cx + q[0] * R, cy - q[1] * R);
    } else {
      pen = false;
    }
    prev = q;
  }
  ctx.stroke();
}

function drawStars(now, cx, cy, R) {
  if (!PAL.stars) return;
  const parX = motionOK() ? -yaw * 14 : 0;
  const parY = motionOK() ? pitch * 10 : 0;
  for (const s of STARS) {
    const sx = (((s.x * W + parX) % W) + W) % W;
    const sy = (((s.y * H + parY) % H) + H) % H;
    if (Math.hypot(sx - cx, sy - cy) < R * 1.02) continue;
    const tw = motionOK() ? 0.65 + 0.35 * Math.sin(now * 0.0011 + s.ph) : 0.8;
    ctx.fillStyle = `rgba(214, 228, 240, ${(s.a * tw).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, TAU);
    ctx.fill();
  }
}

function drawShootingStar(now) {
  if (!shooting) return;
  const t = (now - shooting.start) / 900;
  if (t >= 1) { shooting = null; return; }
  const k = easeOut(t);
  const hx = shooting.x + shooting.dx * k, hy = shooting.y + shooting.dy * k;
  const tail = 0.18;
  const tx = shooting.x + shooting.dx * Math.max(0, k - tail), ty = shooting.y + shooting.dy * Math.max(0, k - tail);
  const g = ctx.createLinearGradient(tx, ty, hx, hy);
  g.addColorStop(0, ink(0));
  g.addColorStop(1, ink(0.85 * (1 - t)));
  ctx.strokeStyle = g;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(hx, hy);
  ctx.stroke();
}

function readingDeg() {
  return Math.round(((((-yaw / DEG) % 360) + 360) % 360)) % 360;
}

function drawDigitsCentered(text, x, y, size, color) {
  // Fixed-width cells so the reading doesn't wobble as digits change.
  ctx.font = `700 ${size}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cell = size * 0.52;
  const start = x - (cell * text.length) / 2 + cell / 2;
  for (let i = 0; i < text.length; i++) ctx.fillText(text[i], start + i * cell, y);
}

function draw(now) {
  const cx = W / 2, cy = H / 2;
  const R = S * 0.3 * zoom;
  const intro = introStart === null ? 1 : clamp((now - introStart) / 1300, 0, 1);
  const lw = Math.max(1, 1.1 * sf);
  ctx.clearRect(0, 0, W, H);

  drawStars(now, cx, cy, R);
  drawShootingStar(now);

  // Back halves of the ring and orbit go behind the sphere body.
  ctx.lineWidth = lw;
  ctx.strokeStyle = ink(PAL.ringBack);
  ctx.setLineDash([]);
  strokeHalf(RING, false, cx, cy, R);
  ctx.strokeStyle = `rgba(${PAL.orbit}, 0.2)`;
  ctx.setLineDash([14 * sf, 4 * sf, 3 * sf, 4 * sf]);
  strokeHalf(ORBIT, false, cx, cy, R);
  ctx.setLineDash([]);

  // Atmosphere and body
  const atm = ctx.createRadialGradient(cx, cy, R * 0.97, cx, cy, R * 1.16);
  atm.addColorStop(0, `rgba(${PAL.atmo}, ${theme === 'light' ? 0.1 : 0.2})`);
  atm.addColorStop(1, `rgba(${PAL.atmo}, 0)`);
  ctx.fillStyle = atm;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.16, 0, TAU);
  ctx.fill();

  const body = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.44, R * 0.06, cx, cy, R * 1.02);
  body.addColorStop(0, PAL.body[0]);
  body.addColorStop(0.5, PAL.body[1]);
  body.addColorStop(1, PAL.body[2]);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.fill();

  // Grid: dashed hidden lines on the far side, solid lines in front
  ctx.lineWidth = lw * 0.9;
  strokeSegments(GRID, { cx, cy, R, hiddenDash: [2.5 * sf, 4.5 * sf] });

  // Limb
  ctx.lineWidth = lw * 1.2;
  ctx.strokeStyle = ink(PAL.limb);
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.stroke();

  // Spin axis as a center line (long-short dash)
  ctx.lineWidth = lw;
  ctx.strokeStyle = ink(PAL.axis);
  ctx.setLineDash([16 * sf, 4 * sf, 3 * sf, 4 * sf]);
  const a0 = project(AXIS[0]), a1 = project(AXIS[1]);
  ctx.beginPath();
  ctx.moveTo(cx + a0[0] * R, cy - a0[1] * R);
  ctx.lineTo(cx + a1[0] * R, cy - a1[1] * R);
  ctx.stroke();

  // Front halves of the orbit and the ring
  ctx.strokeStyle = `rgba(${PAL.orbit}, 0.45)`;
  ctx.setLineDash([14 * sf, 4 * sf, 3 * sf, 4 * sf]);
  strokeHalf(ORBIT, true, cx, cy, R);
  ctx.setLineDash([]);
  ctx.strokeStyle = ink(PAL.ring);
  ctx.lineWidth = lw * 1.1;
  strokeHalf(RING, true, cx, cy, R);

  // Ticks and numerals on the graduated ring (they sweep in on first load)
  const tickCount = Math.floor(intro * TICKS.length);
  const numSize = Math.max(12, Math.round(13 * sf));
  const smallDial = S < 460;
  ctx.font = `600 ${numSize}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const yawDeg = yaw / DEG;
  for (let i = 0; i < tickCount; i++) {
    const t = TICKS[i];
    const qa = project(t.a), qb = project(t.b);
    const front = qa[2] >= 0;
    ctx.strokeStyle = front ? ink(t.major ? PAL.tick[0] : PAL.tick[1]) : ink(PAL.ringBack);
    ctx.lineWidth = t.major ? lw * 1.3 : lw;
    ctx.beginPath();
    ctx.moveTo(cx + qa[0] * R, cy - qa[1] * R);
    ctx.lineTo(cx + qb[0] * R, cy - qb[1] * R);
    ctx.stroke();
    // Numbers near the index mark are left out: the reading there says it
    const fromIndex = Math.abs(((((t.lon - yawDeg) % 360) + 540) % 360) - 180);
    if (t.major && front && fromIndex > 20 && (!smallDial || t.lon % 60 === 0)) {
      const lx = cx + qb[0] * R, ly = cy - qb[1] * R;
      const dx = lx - cx, dy = ly - cy, d = Math.hypot(dx, dy) || 1;
      const off = numSize * 0.95;
      ctx.fillStyle = ink(0.35 + 0.55 * qa[2]);
      ctx.fillText(t.label, lx + (dx / d) * off, ly + (dy / d) * off);
    }
  }

  // Index mark and angle reading at the front of the ring, like a rotary table
  const frontY = cy + sP * RING_K * R;
  const open = Math.abs(sP) > 0.14;
  const readSize = Math.max(18, Math.round(22 * sf));
  if (intro >= 1) {
    const dirY = sP >= 0 ? 1 : -1;
    const tip = open ? frontY + dirY * 3 * sf : cy + dirY * R * 1.42;
    ctx.fillStyle = PAL.accent;
    ctx.beginPath();
    ctx.moveTo(cx, tip);
    ctx.lineTo(cx - 6 * sf - 1, tip + dirY * (10 * sf + 2));
    ctx.lineTo(cx + 6 * sf + 1, tip + dirY * (10 * sf + 2));
    ctx.closePath();
    ctx.fill();
    const ry = clamp(tip + dirY * (10 * sf + 4 + readSize * 0.62), readSize, H - readSize);
    const plateW = readSize * 2.5, plateH = readSize * 1.2;
    ctx.fillStyle = PAL.plate;
    ctx.fillRect(cx - plateW / 2, ry - plateH / 2, plateW, plateH);
    drawDigitsCentered(String(readingDeg()).padStart(3, '0') + '°', cx, ry + 1, readSize, PAL.accent);
  }

  // Desks: numbered balloons with leader lines, hidden ones dashed
  const balloonR = Math.max(11, 13.5 * sf);
  const keySize = Math.max(13, Math.round(16 * sf));
  const labelSize = Math.max(12, Math.round(14 * sf));
  const labelsOn = showLabels && S >= 420;
  projected = NODES.map((d) => {
    const q = project(d.p);
    return { d, q, sx: cx + q[0] * R, sy: cy - q[1] * R };
  }).sort((u, v) => u.q[2] - v.q[2]);

  projected.forEach((item, order) => {
    const { d, q, sx, sy } = item;
    const color = deskColor[d.id];
    const appear = introStart === null ? 1 : clamp((intro - 0.35 - order * 0.07) / 0.25, 0, 1);
    item.visible = false;
    if (appear <= 0) return;
    const selected = d.id === selectedId;
    const isHome = d.id === prefs.home;
    const hot = selected || d.id === hoverId || d.id === previewId;
    ctx.globalAlpha = appear;

    if (q[2] < -0.04) {
      // Hidden desk: a dashed outline where it sits on the far side
      ctx.setLineDash([2 * sf, 3 * sf]);
      ctx.strokeStyle = color;
      ctx.globalAlpha = appear * (hot ? 0.9 : 0.55);
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(4, 5 * sf), 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      return;
    }

    // Leader direction: outward from the center of the sphere
    let vx = sx - cx, vy = sy - cy;
    const dist = Math.hypot(vx, vy);
    if (dist < 2) { vx = 0.7; vy = -0.7; } else { vx /= dist; vy /= dist; }
    const lead = (24 + 16 * (1 - Math.min(1, dist / R))) * sf + 6;
    const bx = sx + vx * lead, by = sy + vy * lead;
    item.bx = bx; item.by = by; item.br = balloonR;
    item.visible = true;

    // Surface point
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(2.5, 3.4 * sf), 0, TAU);
    ctx.fill();

    // Leader line
    ctx.strokeStyle = hot ? color : ink(0.7);
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(sx + vx * 4 * sf, sy + vy * 4 * sf);
    ctx.lineTo(bx - vx * balloonR, by - vy * balloonR);
    ctx.stroke();

    // Lock pulse on the selected balloon
    if (selected && lockPulse && motionOK()) {
      const t = (now - lockPulse) / 650;
      if (t < 1) {
        ctx.strokeStyle = color;
        ctx.globalAlpha = appear * (1 - t);
        ctx.lineWidth = lw * 1.5;
        ctx.beginPath();
        ctx.arc(bx, by, balloonR + 4 + 18 * easeOut(t) * sf, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = appear;
      }
    }

    // Home desk: a gold ring outside the balloon
    if (isHome) {
      ctx.strokeStyle = PAL.accent;
      ctx.lineWidth = Math.max(1.5, 2 * sf);
      ctx.beginPath();
      ctx.arc(bx, by, balloonR + (hot ? 13 : 4.5) * sf, 0, TAU);
      ctx.stroke();
    }

    // Reticle ticks around a hot balloon
    if (hot) {
      const rr = balloonR + 6 * sf;
      ctx.strokeStyle = color;
      ctx.lineWidth = lw * 1.3;
      ctx.beginPath();
      ctx.arc(bx, by, rr, 0, TAU);
      for (let k = 0; k < 4; k++) {
        const ang = k * (TAU / 4);
        ctx.moveTo(bx + Math.cos(ang) * rr, by + Math.sin(ang) * rr);
        ctx.lineTo(bx + Math.cos(ang) * (rr + 5 * sf), by + Math.sin(ang) * (rr + 5 * sf));
      }
      ctx.stroke();
    }

    // Balloon
    ctx.beginPath();
    ctx.arc(bx, by, balloonR, 0, TAU);
    ctx.fillStyle = selected ? color : PAL.balloon;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, 2 * sf);
    ctx.stroke();
    ctx.fillStyle = selected ? PAL.keyInkOn : PAL.keyInk;
    ctx.font = `800 ${keySize}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.key, bx, by + 1);

    // Name label beside the balloon
    if (labelsOn || hot) {
      ctx.font = `700 ${labelSize}px "Atkinson Hyperlegible", system-ui, sans-serif`;
      const name = isHome ? `${d.name} (home)` : d.name;
      const tw = ctx.measureText(name).width;
      const pad = 5 * sf;
      const right = vx >= -0.15;
      const gap = (isHome ? 12 : 7) * sf;
      let lx = right ? bx + balloonR + gap : bx - balloonR - gap - tw;
      lx = clamp(lx, 4, W - tw - 4);
      ctx.fillStyle = PAL.plate;
      ctx.fillRect(lx - pad, by - labelSize * 0.75, tw + pad * 2, labelSize * 1.5);
      ctx.fillStyle = hot ? PAL.labelHot : PAL.labelInk;
      ctx.textAlign = 'left';
      ctx.fillText(name, lx, by + 1);
    }
    ctx.globalAlpha = 1;
  });
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ animation loop (sleeps when nothing moves)
let rafId = 0;
let lastNow = 0;
let onScreen = true;
let dirty = true;

function wake() {
  dirty = true;
  if (!rafId) rafId = requestAnimationFrame(frame);
}

function driftAllowed() {
  return motionOK() && !selectedId && !spin.on && !drag && !pinch && !camGoal && !pirouette && !decide;
}

function frame(now) {
  rafId = 0;
  const dt = lastNow ? Math.min(64, now - lastNow) : 16;
  lastNow = now;
  if (document.hidden || (!onScreen && !decide) || !W) return;   // woken again by visibility or scroll

  let moving = false;
  const turns = SP.turnsDone(spin);
  const spun = turns - spinTurns;
  spinTurns = turns;

  if (!drag && !pinch) {
    if (spin.on) {
      camGoal = null; velYaw = 0; velPitch = 0; pirouette = null; decide = null;
      yaw -= spin.dir * spun * TAU;
      addSpun(spun);
      moving = true;
    } else if (decide) {
      const t = clamp((now - decide.start) / decide.dur, 0, 1);
      yaw = decide.from - decide.dist * (1 - Math.pow(1 - t, 4));   // a wheel slowing down
      pitch = decide.pitchFrom + (decide.pitchTo - decide.pitchFrom) * easeInOut(t);
      if (t >= 1) {
        const pick = DESK_BY_ID.get(decide.id);
        decide = null;
        selectDesk(pick.id, { source: 'decide', glide: false });
        toast(`The sphere picked ${pick.name}.`);
      }
      moving = true;
    } else if (pirouette) {
      const t = clamp((now - pirouette.start) / pirouette.dur, 0, 1);
      yaw = pirouette.from - TAU * easeInOut(t);
      if (t >= 1) pirouette = null;
      moving = true;
    } else if (camGoal) {
      const k = 1 - Math.pow(0.85, dt / 16.7);
      yaw += (camGoal.yaw - yaw) * k;
      pitch += (camGoal.pitch - pitch) * k;
      if (camGoal.zoom) zoom += (camGoal.zoom - zoom) * k;
      if (Math.abs(camGoal.yaw - yaw) < 0.0015 && Math.abs(camGoal.pitch - pitch) < 0.0015) {
        yaw = camGoal.yaw; pitch = camGoal.pitch;
        if (camGoal.zoom) zoom = camGoal.zoom;
        camGoal = null;
      }
      moving = true;
    } else if (Math.abs(velYaw) > 1e-6 || Math.abs(velPitch) > 1e-6) {
      yaw += velYaw * dt;
      pitch = clamp(pitch + velPitch * dt, -1.1, 1.25);
      const decay = Math.pow(0.93, dt / 16.7);
      velYaw *= decay; velPitch *= decay;
      if (Math.abs(velYaw) < 1e-6) velYaw = 0;
      if (Math.abs(velPitch) < 1e-6) velPitch = 0;
      moving = true;
    } else if (driftAllowed()) {
      yaw -= DRIFT * dt;
      moving = true;
    }
  }

  if (motionOK() && PAL.stars && !shooting && now > nextShootingAt) {
    shooting = { start: now, x: W * (0.05 + Math.random() * 0.4), y: H * (0.04 + Math.random() * 0.18), dx: W * (0.25 + Math.random() * 0.2), dy: H * (0.1 + Math.random() * 0.12) };
    nextShootingAt = now + 90000 + Math.random() * 150000;
  }

  const introRunning = introStart !== null && now - introStart < 1400;
  if (!introRunning && introStart !== null) introStart = null;
  const pulsing = lockPulse && now - lockPulse < 700;
  const animating = moving || introRunning || pulsing || !!shooting || motionOK();

  cY = Math.cos(yaw); sY = Math.sin(yaw); cP = Math.cos(pitch); sP = Math.sin(pitch);
  if (spin.on) renderSpin(false);
  if (animating || dirty) {
    draw(now);
    dirty = false;
  }
  if (animating && !rafId) rafId = requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ selection, lock card and the desk list
function glideTo(d) {
  const goalYaw = d.lon * DEG;
  // shortest way around
  let delta = (goalYaw - yaw) % TAU;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  camGoal = { yaw: yaw + delta, pitch: clamp(d.lat * DEG * 0.8, -0.9, 1.05) };
  velYaw = 0; velPitch = 0;
}

function deskLink(d) {
  return `${location.origin}${location.pathname}#${d.id}`;
}

function copyLink(d) {
  const url = deskLink(d);
  const fail = () => toast(`Couldn’t copy. The link is ${url}`, 6000);
  try {
    navigator.clipboard.writeText(url).then(() => toast(`Link to ${d.name} copied.`), fail);
  } catch (e) { fail(); }
}

function noteOpened(id) {
  if (!DESK_BY_ID.has(id)) return;
  prefs.opened[id] = Date.now();
  save(PREFS_KEY, prefs);
  renderOpened();   // a desk opened in a new tab shows "Opened just now" here right away
  if (selectedId === id) renderLockCard();
}

function renderOpened() {
  $$('[data-opened]').forEach((el) => {
    const ts = prefs.opened[el.dataset.opened];
    el.textContent = ts ? `Opened ${ago(ts)}` : '';
    el.hidden = !ts;
  });
}

function setHome(id) {
  const d = DESK_BY_ID.get(id);
  if (!d) return;
  prefs.home = prefs.home === id ? null : id;
  save(PREFS_KEY, prefs);
  renderHome();
  renderLockCard();
  wake();
  toast(prefs.home ? `${d.name} is your home desk. SPHERE opens on it here.` : 'Home desk cleared.');
}

function renderHome() {
  const d = DESK_BY_ID.get(prefs.home) || DESK_BY_ID.get('tasks');
  const a = $('#straight-to-tasks');
  a.href = d.url;
  a.textContent = `Go straight to ${d.goto}`;
  $$('tr[data-desk]').forEach((tr) => {
    const tag = $('.home-tag', tr);
    if (tag) tag.hidden = tr.dataset.desk !== prefs.home;
  });
}

function renderLockCard() {
  const card = $('#lock-card');
  card.replaceChildren();
  const d = DESK_BY_ID.get(selectedId);
  if (!d) {
    card.classList.remove('is-locked');
    card.style.removeProperty('--tc');
    const p = document.createElement('p');
    p.className = 'lock-empty';
    p.textContent = coarsePointer.matches
      ? 'Tap a numbered marker to pick a desk.'
      : 'Click a numbered marker, or press 1 to 6, to pick a desk.';
    card.append(p);
    return;
  }
  card.classList.add('is-locked');
  card.style.setProperty('--tc', `var(--t${d.key})`);
  const balloon = document.createElement('span');
  balloon.className = 'balloon';
  balloon.setAttribute('aria-hidden', 'true');
  balloon.textContent = d.key;
  const text = document.createElement('div');
  text.className = 'lock-text';
  const h = document.createElement('h3');
  h.textContent = d.name;
  const p = document.createElement('p');
  p.textContent = d.use;
  text.append(h, p);
  const ts = prefs.opened[d.id];
  if (ts) {
    const when = document.createElement('p');
    when.className = 'lock-when';
    when.textContent = `Last opened ${ago(ts)}, from this browser.`;
    text.append(when);
  }
  const actions = document.createElement('div');
  actions.className = 'lock-actions';
  const open = document.createElement('a');
  open.className = 'btn btn-quiet btn-open';
  open.href = d.url;
  open.textContent = `Open ${d.name}`;
  actions.append(open);
  if (d.sub) {
    const sub = document.createElement('a');
    sub.className = 'link-plain';
    sub.href = d.sub.url;
    sub.textContent = d.sub.label;
    actions.append(sub);
  }
  const small = document.createElement('div');
  small.className = 'lock-small';
  const home = document.createElement('button');
  home.type = 'button';
  home.className = 'btn btn-text';
  home.setAttribute('aria-pressed', String(prefs.home === d.id));
  home.textContent = prefs.home === d.id ? 'Home desk' : 'Make home desk';
  home.addEventListener('click', () => setHome(d.id));
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'btn btn-text';
  copy.textContent = 'Copy link';
  copy.addEventListener('click', () => copyLink(d));
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'btn btn-text';
  clear.textContent = 'Clear';
  clear.addEventListener('click', () => { selectDesk(null); canvas.focus({ preventScroll: true }); });
  small.append(home, copy, clear);
  actions.append(small);
  card.append(balloon, text, actions);
}

function renderRows() {
  $$('tr[data-desk]').forEach((tr) => tr.classList.toggle('is-active', tr.dataset.desk === selectedId));
}

function setHash(id) {
  try {
    history.replaceState(null, '', id ? `#${id}` : location.pathname + location.search);
  } catch (e) { /* sandboxed frame */ }
}

function selectDesk(id, opts = {}) {
  const d = DESK_BY_ID.get(id) || null;
  const keepsHash = opts.source === 'hash' || opts.source === 'return' || opts.source === 'api';
  if (!d) {
    selectedId = null;
    camGoal = null;
    renderLockCard();
    renderRows();
    if (!keepsHash && DESK_BY_ID.has(location.hash.slice(1))) setHash(null);
    if (opts.source !== 'quiet') announce('No desk picked.');
    wake();
    return null;
  }
  const changed = selectedId !== d.id;
  selectedId = d.id;
  if (!spin.on && opts.glide !== false) glideTo(d);
  if (changed) lockPulse = performance.now();
  renderLockCard();
  renderRows();
  if (!keepsHash) setHash(d.id);
  if (opts.announce !== false) announce(`${d.name} picked. ${d.use} Press Enter on the sphere, or use Open ${d.name}, to go there.`);
  prefs.last = d.id;
  if (!prefs.seen.includes(d.id)) prefs.seen.push(d.id);
  if (!prefs.orbitDone && prefs.seen.length === DESKS.length) {
    prefs.orbitDone = true;
    setTimeout(() => toast('Orbit complete. You’ve visited all six desks.', 3600), 500);
  }
  save(PREFS_KEY, prefs);
  wake();
  return d;
}

function recenter() {
  decide = null;
  selectDesk(null, { source: 'quiet' });
  let delta = (HOME.yaw - yaw) % TAU;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  camGoal = { yaw: yaw + delta, pitch: HOME.pitch, zoom: 1 };
  velYaw = 0; velPitch = 0;
  wake();
}

function openDesk(d) {
  if (!d) return;
  noteOpened(d.id);
  window.location.assign(d.url);
}

// Let the sphere decide: a fast spin that slows down and lands on a random desk
function letSphereDecide() {
  if (spin.on) setSpin({ on: false });
  const pool = DESKS.filter((d) => d.id !== selectedId);
  const pick = pool[Math.floor(Math.random() * pool.length)];
  if (!motionOK() || !W) {
    selectDesk(pick.id, { source: 'decide' });
    toast(`The sphere picked ${pick.name}.`);
    return;
  }
  selectDesk(null, { source: 'quiet' });
  // Bring the sphere into view so you can watch it choose
  const r = canvas.getBoundingClientRect();
  if (r.bottom < 0 || r.top > window.innerHeight) $('#dial').scrollIntoView({ behavior: 'smooth', block: 'center' });
  const target = pick.lon * DEG;
  const rest = (((yaw - target) % TAU) + TAU) % TAU;
  decide = {
    start: performance.now(), from: yaw, dist: 3 * TAU + rest, dur: 2800, id: pick.id,
    pitchFrom: pitch, pitchTo: clamp(pick.lat * DEG * 0.8, -0.9, 1.05),
  };
  camGoal = null; pirouette = null; velYaw = 0; velPitch = 0;
  announce('The sphere is deciding.');
  wake();
}

// Desk list rows light up their marker on the sphere
$$('tr[data-desk]').forEach((tr) => {
  const id = tr.dataset.desk;
  const on = () => { previewId = id; wake(); };
  const off = () => { if (previewId === id) { previewId = null; wake(); } };
  tr.addEventListener('pointerenter', on);
  tr.addEventListener('pointerleave', off);
  tr.addEventListener('focusin', on);
  tr.addEventListener('focusout', off);
});

// Remember when each desk was last opened from this page (this browser only)
function onLinkUse(e) {
  const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a) return;
  const id = URL_TO_DESK.get(trimSlash(a.href));
  if (id) noteOpened(id);
}
document.addEventListener('click', onLinkUse, true);
document.addEventListener('auxclick', onLinkUse, true);

// ------------------------------------------------------------------ pointer, touch and keyboard on the sphere
function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function hitTest(x, y) {
  const pad = coarsePointer.matches ? 12 : 5;
  let best = null, bestD = Infinity;
  for (let i = projected.length - 1; i >= 0; i--) {
    const it = projected[i];
    if (!it.visible) continue;
    const dB = Math.hypot(x - it.bx, y - it.by) - (it.br + pad);
    const dS = Math.hypot(x - it.sx, y - it.sy) - (8 * sf + pad);
    const dd = Math.min(dB, dS);
    if (dd <= 0 && dd < bestD) { bestD = dd; best = it.d; }
  }
  return best;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  pirouette = null;
  decide = null;
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: zoom };
    drag = null;
    return;
  }
  camGoal = null;
  velYaw = 0; velPitch = 0;
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, lt: e.timeStamp, yaw0: yaw, pitch0: pitch, moved: false };
  wake();
});

canvas.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    zoom = clamp(pinch.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0), 0.8, 1.5);
    wake();
    return;
  }
  if (!drag || drag.id !== e.pointerId) {
    if (e.pointerType === 'mouse') {
      const { x, y } = canvasPoint(e);
      const hit = hitTest(x, y);
      const next = hit ? hit.id : null;
      if (next !== hoverId) {
        hoverId = next;
        canvas.classList.toggle('pointing', !!hoverId);
        wake();
      }
    }
    return;
  }
  const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
  if (!drag.moved && Math.hypot(dx, dy) > 5) {
    drag.moved = true;
    canvas.classList.add('dragging');
  }
  const k = 0.0062;
  yaw = drag.yaw0 - dx * k;
  pitch = clamp(drag.pitch0 + dy * k, -1.1, 1.25);
  const dtm = Math.max(1, e.timeStamp - drag.lt);
  velYaw = (-(e.clientX - drag.lx) * k) / dtm;
  velPitch = ((e.clientY - drag.ly) * k) / dtm;
  drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = e.timeStamp;
  wake();
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pinch) {
    if (pointers.size < 2) pinch = null;
    return;
  }
  if (!drag || drag.id !== e.pointerId) return;
  const wasTap = !drag.moved;
  // Released after holding still: no fling
  if (e.timeStamp - drag.lt > 80) { velYaw = 0; velPitch = 0; }
  drag = null;
  canvas.classList.remove('dragging');
  if (wasTap && e.type === 'pointerup') {
    velYaw = 0; velPitch = 0;
    const { x, y } = canvasPoint(e);
    const hit = hitTest(x, y);
    if (hit) selectDesk(hit.id, { source: 'pointer' });
    else if (selectedId) selectDesk(null);
  }
  wake();
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', (e) => {
  if (e.pointerType === 'mouse' && hoverId && !drag) { hoverId = null; canvas.classList.remove('pointing'); wake(); }
});
canvas.addEventListener('dblclick', (e) => {
  const { x, y } = canvasPoint(e);
  const hit = hitTest(x, y);
  if (hit) openDesk(hit);
});
canvas.addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey) return;   // plain wheel scrolls the page
  e.preventDefault();
  zoom = clamp(zoom * (e.deltaY < 0 ? 1.06 : 1 / 1.06), 0.8, 1.5);
  wake();
}, { passive: false });

canvas.addEventListener('keydown', (e) => {
  const step = 5 * DEG;
  let handled = true;
  if (e.key === 'ArrowLeft') { camGoal = null; yaw += step; }
  else if (e.key === 'ArrowRight') { camGoal = null; yaw -= step; }
  else if (e.key === 'ArrowUp') { camGoal = null; pitch = clamp(pitch - step, -1.1, 1.25); }
  else if (e.key === 'ArrowDown') { camGoal = null; pitch = clamp(pitch + step, -1.1, 1.25); }
  else if (e.key === '+' || e.key === '=') zoom = clamp(zoom * 1.1, 0.8, 1.5);
  else if (e.key === '-' || e.key === '_') zoom = clamp(zoom / 1.1, 0.8, 1.5);
  else if (e.key === 'Enter') { if (selectedId) openDesk(DESK_BY_ID.get(selectedId)); }
  else if (e.key === 'Home') recenter();
  else handled = false;
  if (handled) { e.preventDefault(); wake(); }
});

$('#cam-zoom-in').addEventListener('click', () => { zoom = clamp(zoom * 1.12, 0.8, 1.5); wake(); });
$('#cam-zoom-out').addEventListener('click', () => { zoom = clamp(zoom / 1.12, 0.8, 1.5); wake(); });
$('#cam-reset').addEventListener('click', recenter);
$('#cam-labels').addEventListener('click', () => {
  showLabels = !showLabels;
  prefs.labels = showLabels;
  save(PREFS_KEY, prefs);
  $('#cam-labels').setAttribute('aria-pressed', String(showLabels));
  wake();
});
$('#cam-labels').setAttribute('aria-pressed', String(showLabels));

// ------------------------------------------------------------------ dialogs: finder, shortcuts, what's new
function wireDialog(dlg) {
  let opener = null;
  dlg.addEventListener('close', () => {
    if (opener && document.contains(opener) && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
    opener = null;
  });
  dlg.addEventListener('click', (e) => {
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
  });
  return () => {
    if (dlg.open) return;
    $$('dialog[open]').forEach((d) => d.close());
    opener = document.activeElement;
    dlg.showModal();
  };
}

const finder = $('#finder');
const whatsnew = $('#whatsnew');
const keysheet = $('#keysheet');
const showFinder = wireDialog(finder);
const openWhatsNew = wireDialog(whatsnew);
const openKeys = wireDialog(keysheet);
const cmdInput = $('#cmd-input');
const cmdList = $('#cmd-list');
let cmdIndex = 0;
let matches = [];

function commands() {
  return [
    ...DESKS.map((d) => ({ id: `open-${d.id}`, title: `Open ${d.name}`, hint: `Key ${d.key}`, tone: d.key, keys: `${d.name} ${d.id} ${d.use} desk`, run: () => openDesk(d) })),
    { id: 'open-rooms', title: 'Open Job Rooms', hint: 'Workbench', keys: 'job rooms mara jules ren redhawk crew shop', run: () => { noteOpened('workbench'); window.location.assign(JOB_ROOMS); } },
    { id: 'decide', title: 'Let the sphere decide', hint: 'Random desk', keys: 'decide random pick choose wheel roulette surprise', run: letSphereDecide },
    { id: 'spin-start', title: spin.on ? 'Restart the spin' : 'Start spinning', hint: `${spin.rpm} turns a minute`, keys: 'spin start rotate go turn', run: () => setSpin({ on: true, restart: true }) },
    { id: 'spin-30', title: 'Spin 30 turns', hint: '30 turns a minute', keys: 'spin 30 turns x30 thirty calibrate', run: () => setSpin({ on: true, restart: true, rpm: 30, target: 30 }) },
    { id: 'spin-stop', title: 'Stop spinning', hint: 'Spin drive', keys: 'stop halt pause spin', run: () => setSpin({ on: false }) },
    { id: 'theme', title: theme === 'light' ? 'Turn Daylight Ops off' : 'Turn Daylight Ops on', hint: 'T', keys: 'daylight light dark theme day night whiteprint', run: toggleTheme },
    { id: 'calm', title: calm ? 'Turn calm mode off' : 'Turn calm mode on', hint: 'Fewer effects', keys: 'calm motion quiet effects animation', run: toggleCalm },
    { id: 'recenter', title: 'Recenter the sphere', hint: 'R', keys: 'recenter reset home view center', run: recenter },
    { id: 'keys', title: 'Show keyboard shortcuts', hint: '?', keys: 'keys keyboard shortcuts help hotkeys', run: openKeys },
    { id: 'spider', title: 'Check for Spider again', hint: 'Spider link', keys: 'spider extension bridge link check sync', run: probeSpiderBridge },
    { id: 'whatsnew', title: 'See what’s new', hint: `Rev ${REVISION}`, keys: 'whats new changelog revision changes', run: openWhatsNew },
  ];
}

function renderMatches() {
  const q = cmdInput.value.trim().toLowerCase();
  const all = commands();
  matches = q ? all.filter((c) => c.title.toLowerCase().includes(q) || c.keys.toLowerCase().includes(q)) : all;
  if (cmdIndex >= matches.length) cmdIndex = 0;
  cmdList.replaceChildren();
  if (!matches.length) {
    const li = document.createElement('li');
    li.className = 'cmd-empty';
    li.setAttribute('role', 'option');
    li.setAttribute('aria-disabled', 'true');
    li.textContent = `No match for “${cmdInput.value.trim()}”. Try “tasks” or “spin”.`;
    cmdList.append(li);
    cmdInput.removeAttribute('aria-activedescendant');
    return;
  }
  matches.forEach((c, i) => {
    const li = document.createElement('li');
    li.id = `cmd-${c.id}`;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === cmdIndex));
    const dot = document.createElement('span');
    dot.className = 'cmd-dot';
    if (c.tone) dot.style.setProperty('--tc', `var(--t${c.tone})`);
    const title = document.createElement('span');
    title.className = 'cmd-title';
    title.textContent = c.title;
    const hint = document.createElement('span');
    hint.className = 'cmd-hint';
    hint.textContent = c.hint;
    li.append(dot, title, hint);
    li.addEventListener('click', () => runCommand(c));
    li.addEventListener('pointermove', () => {
      if (cmdIndex !== i) { cmdIndex = i; updateActive(); }
    });
    cmdList.append(li);
  });
  updateActive();
}

function updateActive() {
  $$('li[role="option"]', cmdList).forEach((li, i) => li.setAttribute('aria-selected', String(i === cmdIndex)));
  const active = matches[cmdIndex];
  if (active) {
    cmdInput.setAttribute('aria-activedescendant', `cmd-${active.id}`);
    const el = document.getElementById(`cmd-${active.id}`);
    if (el) el.scrollIntoView({ block: 'nearest' });
  }
}

function runCommand(c) {
  finder.close();
  c.run();
}

function openFinder() {
  if (finder.open) return;
  cmdInput.value = '';
  cmdIndex = 0;
  renderMatches();
  showFinder();
  cmdInput.focus();
}

$('#finder-close').addEventListener('click', () => finder.close());
cmdInput.addEventListener('input', () => { cmdIndex = 0; renderMatches(); });
cmdInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && matches.length) { e.preventDefault(); cmdIndex = (cmdIndex + 1) % matches.length; updateActive(); }
  else if (e.key === 'ArrowUp' && matches.length) { e.preventDefault(); cmdIndex = (cmdIndex - 1 + matches.length) % matches.length; updateActive(); }
  else if (e.key === 'Enter' && matches[cmdIndex]) { e.preventDefault(); runCommand(matches[cmdIndex]); }
});
$('#find-open').addEventListener('click', openFinder);
$$('[data-open-finder]').forEach((b) => b.addEventListener('click', openFinder));
$('#whatsnew-open').addEventListener('click', openWhatsNew);
$('#keys-open').addEventListener('click', openKeys);

// ------------------------------------------------------------------ easter eggs and global keys
const egg = { buf: '', at: 0 };
function spiderDrop() {
  const el = $('#spider-egg');
  if (!el || el.classList.contains('drop')) return;
  el.classList.add('drop');
  setTimeout(() => el.classList.remove('drop'), 3600);
}
function trackEgg(ch) {
  const now = performance.now();
  if (now - egg.at > 1500) egg.buf = '';
  egg.at = now;
  egg.buf = (egg.buf + ch).slice(-8);
  if (!motionOK()) return;
  if (egg.buf.endsWith('spider')) { egg.buf = ''; spiderDrop(); }
  else if (egg.buf.endsWith('spin') && !spin.on) {
    egg.buf = '';
    pirouette = { start: performance.now(), from: yaw, dur: 1500 };
    camGoal = null;
    wake();
  }
}

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (finder.open) finder.close(); else openFinder();
    return;
  }
  if ($('dialog[open]') || e.defaultPrevented) return;
  const t = e.target;
  const tag = (t && t.tagName) || '';
  const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
  if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.length === 1) trackEgg(e.key.toLowerCase());
  const onControl = tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY';
  if (e.key === '?') { e.preventDefault(); openKeys(); return; }
  if (e.key === '/') { e.preventDefault(); openFinder(); return; }
  if (/^[1-6]$/.test(e.key)) { selectDesk(DESKS[Number(e.key) - 1].id, { source: 'key' }); return; }
  if (e.key === ' ' && !onControl) { e.preventDefault(); toggleSpin(); return; }
  if (e.key === 'r' || e.key === 'R' || e.key === '0') { recenter(); return; }
  if (e.key === 't' || e.key === 'T') { toggleTheme(); return; }
  if (e.key === 'Escape' && selectedId) { selectDesk(null); }
});

// ------------------------------------------------------------------ hash links: #tasks picks a desk, #faq-... opens an answer
function applyHash() {
  const raw = decodeURIComponent(location.hash.slice(1)).toLowerCase();
  if (!raw) return false;
  const id = HASH_ALIASES[raw] || raw;
  if (DESK_BY_ID.has(id)) { selectDesk(id, { source: 'hash', announce: false }); return true; }
  const el = document.getElementById(raw);
  if (el && el.tagName === 'DETAILS') el.open = true;
  return false;
}
window.addEventListener('hashchange', applyHash);

// ------------------------------------------------------------------ greeting, dock, year
function greeting(now = new Date()) {
  const h = now.getHours(), day = now.getDay();
  if (day === 5 && h >= 12) return 'Systems nominal. Weekend within reach.';
  if (day === 1 && h >= 5 && h < 12) return 'Monday. Easy re-entry.';
  if (h >= 22 || h < 5) return 'Working late.';
  if (prefs.visits > 1) return 'Welcome back.';
  if (h < 12) return 'Good morning.';
  if (h < 18) return 'Good afternoon.';
  return 'Good evening.';
}
$('#greeting').textContent = greeting();
$('#year').textContent = String(new Date().getFullYear());

const dock = $('#mobile-dock');
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([en]) => {
    const show = !en.isIntersecting && en.boundingClientRect.top < 0;
    dock.classList.toggle('is-shown', show);
    document.body.classList.toggle('dock-shown', show);
  }).observe($('#hq-open-hero'));
  new IntersectionObserver(([en]) => {
    onScreen = en.isIntersecting;
    if (onScreen) wake();
  }).observe(canvas);
}

// ------------------------------------------------------------------ script API for Spider and tests (keep these names)
window.sphereSite = {
  spin: (o = {}) => setSpin({
    on: true,
    restart: true,
    target: SP.parseTurns(o.turns),
    ...(o.rpm ? { rpm: o.rpm } : {}),
    ...(o.dir ? { dir: o.dir } : {}),
  }),
  stopSpin: () => setSpin({ on: false }),
  spinState: () => Object.assign(SP.normSpin(spin), {
    turns: SP.turnsDone(spin),
    text: SP.describeSpin(spin),
    linked,
    yaw,
  }),
  focusBeacon: (id) => selectDesk(id, { source: 'api' }),
  beacons: () => DESKS.map((d) => ({ id: d.id, name: d.name, url: d.url })),
  revision: REVISION,
};

// ------------------------------------------------------------------ boot
if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
window.addEventListener('resize', resize);
applyTheme(storedTheme() || (lightQuery.matches ? 'light' : 'dark'), false);
resize();
renderSpin(true);
renderStats();
renderHome();
renderOpened();
renderLockCard();
probeSpiderBridge();
if (!applyHash()) {
  const start = prefs.home || (prefs.visits > 1 ? prefs.last : null);
  if (start && DESK_BY_ID.has(start)) {
    selectDesk(start, { source: 'return', announce: false });
    lockPulse = null;
  }
}
if (motionOK()) introStart = performance.now();
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => wake());   // redraw canvas text once the fonts land
}
reducedMotion.addEventListener?.('change', wake);
coarsePointer.addEventListener?.('change', renderLockCard);   // e.g. a laptop that is also a tablet
setInterval(() => { renderOpened(); if (selectedId && prefs.opened[selectedId]) renderLockCard(); }, 60000);
wake();

console.info(
  '%c   .-""-.\n  /  ()  \\    SPHERE by Caveman Focus, Rev ' + REVISION + '\n  \\      /    You found the console. Hello.\n   \'-..-\'     window.sphereSite has the controls.',
  'color:#e7c35e;font-family:monospace;font-size:12px;line-height:1.4'
);
