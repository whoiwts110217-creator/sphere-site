// site.js -- SPHERE front door, Rev D.
// Draws the sphere like a shop drawing (graduated ring, numbered balloons,
// dashed hidden lines), runs the spin drive, and keeps the spin in step with
// Spider 3.0 and other tabs.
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
const PREFS_KEY = 'sphereFrontDoor';
const REVISION = 'D';
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// The six desks. Ids are stable: Spider and old links use them.
const DESKS = [
  { id: 'tasks', key: '1', name: 'Tasks', use: 'Keep today’s priorities and open jobs in one queue.', url: `${HQ}/?desk=tasks`, color: '#f2dfa2', lat: 26, lon: -34 },
  { id: 'notes', key: '2', name: 'Notes', use: 'Write memos and keep running notes on each job.', url: `${HQ}/?desk=notes`, color: '#dcaa4a', lat: 12, lon: 42 },
  { id: 'links', key: '3', name: 'Links', use: 'Save the references and sites you keep going back to.', url: `${HQ}/?desk=links`, color: '#cf8a4e', lat: -18, lon: 112 },
  { id: 'images', key: '4', name: 'Photos', use: 'Move ordinary shop photos from your phone to your computer.', url: `${HQ}/?desk=images`, color: '#a98be0', lat: -26, lon: -112 },
  { id: 'workbench', key: '5', name: 'Workbench', use: 'Run Job Rooms with Mara, Jules and Ren, and step into the RedHawk annex.', url: `${HQ}/?desk=workbench`, sub: { label: 'Open Job Rooms', url: JOB_ROOMS }, color: '#5e95ec', lat: 40, lon: 160 },
  { id: 'hq', key: '6', name: 'Full workspace', use: 'See every desk in one place, plus Dust, where nothing gets lost.', url: HQ, color: '#a7c7da', lat: -46, lon: 8 },
];
const DESK_BY_ID = new Map(DESKS.map((d) => [d.id, d]));
const HASH_ALIASES = { photos: 'images', workspace: 'hq', 'full-workspace': 'hq', 'job-rooms': 'workbench' };
const PRESET_TURNS = [5, 15, 30];

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const root = document.documentElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const coarsePointer = window.matchMedia('(pointer: coarse)');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
}

// ------------------------------------------------------------------ preferences
const prefs = Object.assign({ visits: 0, last: null, seen: [], orbitDone: false, labels: true }, load(PREFS_KEY, {}) || {});
prefs.visits = (Number(prefs.visits) || 0) + 1;
prefs.seen = Array.isArray(prefs.seen) ? prefs.seen.filter((id) => DESK_BY_ID.has(id)) : [];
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
}, 500);

$('#bridge-recheck').addEventListener('click', () => probeSpiderBridge());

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

// Stroke many segments, bucketed by depth so each bucket is one path.
function strokeSegments(lines, frontOnly, opts) {
  const buckets = [[], [], [], [], []];   // 0: hidden (back), 1..4: front by depth
  for (const pts of lines) {
    let prev = null;
    for (const v of pts) {
      const q = project(v);
      if (prev) {
        const z = (prev[2] + q[2]) / 2;
        const b = z < 0 ? 0 : 1 + Math.min(3, Math.floor(z * 4));
        if (!(frontOnly && b === 0)) buckets[b].push(prev, q);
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
    if (b === 0) {
      ctx.setLineDash(opts.hiddenDash);
      ctx.strokeStyle = opts.hiddenColor;
    } else {
      ctx.setLineDash(opts.dash || []);
      ctx.strokeStyle = opts.color(b);
    }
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
  g.addColorStop(0, 'rgba(232, 239, 244, 0)');
  g.addColorStop(1, `rgba(232, 239, 244, ${(0.85 * (1 - t)).toFixed(3)})`);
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

  // Back halves of the ring, orbit and axis go behind the sphere body.
  ctx.lineWidth = lw;
  ctx.strokeStyle = 'rgba(232, 239, 244, 0.13)';
  ctx.setLineDash([]);
  strokeHalf(RING, false, cx, cy, R);
  ctx.strokeStyle = 'rgba(231, 195, 94, 0.18)';
  ctx.setLineDash([14 * sf, 4 * sf, 3 * sf, 4 * sf]);
  strokeHalf(ORBIT, false, cx, cy, R);
  ctx.setLineDash([]);

  // Atmosphere and body
  const atm = ctx.createRadialGradient(cx, cy, R * 0.97, cx, cy, R * 1.16);
  atm.addColorStop(0, 'rgba(167, 199, 218, 0.2)');
  atm.addColorStop(1, 'rgba(167, 199, 218, 0)');
  ctx.fillStyle = atm;
  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.16, 0, TAU);
  ctx.fill();

  const body = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.44, R * 0.06, cx, cy, R * 1.02);
  body.addColorStop(0, '#20507b');
  body.addColorStop(0.5, '#143a5e');
  body.addColorStop(1, '#0a1d31');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.fill();

  // Grid: dashed hidden lines on the far side, solid lines in front
  ctx.lineWidth = lw * 0.9;
  strokeSegments(GRID, false, {
    cx, cy, R,
    hiddenDash: [2.5 * sf, 4.5 * sf],
    hiddenColor: 'rgba(232, 239, 244, 0.1)',
    color: (b) => `rgba(232, 239, 244, ${(0.1 + b * 0.075).toFixed(3)})`,
  });

  // Limb
  ctx.lineWidth = lw * 1.2;
  ctx.strokeStyle = 'rgba(232, 239, 244, 0.5)';
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, TAU);
  ctx.stroke();

  // Spin axis as a center line (long-short dash)
  ctx.lineWidth = lw;
  ctx.strokeStyle = 'rgba(232, 239, 244, 0.28)';
  ctx.setLineDash([16 * sf, 4 * sf, 3 * sf, 4 * sf]);
  const a0 = project(AXIS[0]), a1 = project(AXIS[1]);
  ctx.beginPath();
  ctx.moveTo(cx + a0[0] * R, cy - a0[1] * R);
  ctx.lineTo(cx + a1[0] * R, cy - a1[1] * R);
  ctx.stroke();

  // Front halves of the orbit and the ring
  ctx.strokeStyle = 'rgba(231, 195, 94, 0.42)';
  ctx.setLineDash([14 * sf, 4 * sf, 3 * sf, 4 * sf]);
  strokeHalf(ORBIT, true, cx, cy, R);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(232, 239, 244, 0.55)';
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
    ctx.strokeStyle = front ? `rgba(232, 239, 244, ${t.major ? 0.8 : 0.5})` : 'rgba(232, 239, 244, 0.14)';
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
      ctx.fillStyle = `rgba(232, 239, 244, ${(0.35 + 0.55 * qa[2]).toFixed(3)})`;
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
    ctx.fillStyle = '#e7c35e';
    ctx.beginPath();
    ctx.moveTo(cx, tip);
    ctx.lineTo(cx - 6 * sf - 1, tip + dirY * (10 * sf + 2));
    ctx.lineTo(cx + 6 * sf + 1, tip + dirY * (10 * sf + 2));
    ctx.closePath();
    ctx.fill();
    const ry = clamp(tip + dirY * (10 * sf + 4 + readSize * 0.62), readSize, H - readSize);
    const plateW = readSize * 2.5, plateH = readSize * 1.2;
    ctx.fillStyle = 'rgba(11, 31, 51, 0.86)';
    ctx.fillRect(cx - plateW / 2, ry - plateH / 2, plateW, plateH);
    drawDigitsCentered(String(readingDeg()).padStart(3, '0') + '°', cx, ry + 1, readSize, '#e7c35e');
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
    const appear = introStart === null ? 1 : clamp((intro - 0.35 - order * 0.07) / 0.25, 0, 1);
    item.visible = false;
    if (appear <= 0) return;
    const selected = d.id === selectedId;
    const hot = selected || d.id === hoverId || d.id === previewId;
    ctx.globalAlpha = appear;

    if (q[2] < -0.04) {
      // Hidden desk: a dashed outline where it sits on the far side
      ctx.setLineDash([2 * sf, 3 * sf]);
      ctx.strokeStyle = d.color;
      ctx.globalAlpha = appear * (hot ? 0.9 : 0.5);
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
    ctx.fillStyle = d.color;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(2.5, 3.4 * sf), 0, TAU);
    ctx.fill();

    // Leader line
    ctx.strokeStyle = hot ? d.color : 'rgba(232, 239, 244, 0.7)';
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(sx + vx * 4 * sf, sy + vy * 4 * sf);
    ctx.lineTo(bx - vx * balloonR, by - vy * balloonR);
    ctx.stroke();

    // Lock pulse on the selected balloon
    if (selected && lockPulse && motionOK()) {
      const t = (now - lockPulse) / 650;
      if (t < 1) {
        ctx.strokeStyle = d.color;
        ctx.globalAlpha = appear * (1 - t);
        ctx.lineWidth = lw * 1.5;
        ctx.beginPath();
        ctx.arc(bx, by, balloonR + 4 + 18 * easeOut(t) * sf, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = appear;
      }
    }

    // Reticle ticks around a hot balloon
    if (hot) {
      const rr = balloonR + 6 * sf;
      ctx.strokeStyle = d.color;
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
    ctx.fillStyle = selected ? d.color : '#0b1f33';
    ctx.fill();
    ctx.strokeStyle = d.color;
    ctx.lineWidth = Math.max(1.5, 2 * sf);
    ctx.stroke();
    ctx.fillStyle = selected ? '#0b1f33' : '#e8eff4';
    ctx.font = `800 ${keySize}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.key, bx, by + 1);

    // Name label beside the balloon
    if (labelsOn || hot) {
      ctx.font = `700 ${labelSize}px "Atkinson Hyperlegible", system-ui, sans-serif`;
      const tw = ctx.measureText(d.name).width;
      const pad = 5 * sf;
      const right = vx >= -0.15;
      let lx = right ? bx + balloonR + 7 * sf : bx - balloonR - 7 * sf - tw;
      lx = clamp(lx, 4, W - tw - 4);
      const ly = by;
      ctx.fillStyle = 'rgba(11, 31, 51, 0.82)';
      ctx.fillRect(lx - pad, ly - labelSize * 0.75, tw + pad * 2, labelSize * 1.5);
      ctx.fillStyle = hot ? '#ffffff' : '#d9e4ec';
      ctx.textAlign = 'left';
      ctx.fillText(d.name, lx, ly + 1);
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
  return motionOK() && !selectedId && !spin.on && !drag && !pinch && !camGoal && !pirouette;
}

function frame(now) {
  rafId = 0;
  const dt = lastNow ? Math.min(64, now - lastNow) : 16;
  lastNow = now;
  if (document.hidden || !onScreen || !W) return;   // woken again by visibility or scroll

  let moving = false;
  const turns = SP.turnsDone(spin);
  const spun = turns - spinTurns;
  spinTurns = turns;

  if (!drag && !pinch) {
    if (spin.on) {
      camGoal = null; velYaw = 0; velPitch = 0; pirouette = null;
      yaw -= spin.dir * spun * TAU;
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

  if (motionOK() && !shooting && now > nextShootingAt) {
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
  if (animating) rafId = requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ selection, lock card and parts list
function glideTo(d) {
  const goalYaw = d.lon * DEG;
  // shortest way around
  let delta = (goalYaw - yaw) % TAU;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  camGoal = { yaw: yaw + delta, pitch: clamp(d.lat * DEG * 0.8, -0.9, 1.05) };
  velYaw = 0; velPitch = 0;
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
  card.style.setProperty('--tc', d.color);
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
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'btn btn-text';
  clear.textContent = 'Clear';
  clear.addEventListener('click', () => { selectDesk(null); canvas.focus({ preventScroll: true }); });
  actions.append(clear);
  card.append(balloon, text, actions);
}

function renderRows() {
  $$('tr[data-desk]').forEach((tr) => tr.classList.toggle('is-active', tr.dataset.desk === selectedId));
}

function selectDesk(id, opts = {}) {
  const d = DESK_BY_ID.get(id) || null;
  if (!d) {
    selectedId = null;
    camGoal = null;
    renderLockCard();
    renderRows();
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
  selectDesk(null, { source: 'quiet' });
  let delta = (HOME.yaw - yaw) % TAU;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  camGoal = { yaw: yaw + delta, pitch: HOME.pitch, zoom: 1 };
  velYaw = 0; velPitch = 0;
  wake();
}

function openDesk(d) {
  if (d) window.location.assign(d.url);
}

// Parts list rows light up their marker on the sphere
$$('tr[data-desk]').forEach((tr) => {
  const id = tr.dataset.desk;
  const on = () => { previewId = id; wake(); };
  const off = () => { if (previewId === id) { previewId = null; wake(); } };
  tr.addEventListener('pointerenter', on);
  tr.addEventListener('pointerleave', off);
  tr.addEventListener('focusin', on);
  tr.addEventListener('focusout', off);
});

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

// ------------------------------------------------------------------ finder (Quick Jump)
const finder = $('#finder');
const cmdInput = $('#cmd-input');
const cmdList = $('#cmd-list');
let cmdIndex = 0;
let matches = [];
let finderOpener = null;

function commands() {
  return [
    ...DESKS.map((d) => ({ id: `open-${d.id}`, title: `Open ${d.name}`, hint: `Key ${d.key}`, color: d.color, keys: `${d.name} ${d.id} ${d.use} desk`, run: () => openDesk(d) })),
    { id: 'open-rooms', title: 'Open Job Rooms', hint: 'Workbench', keys: 'job rooms mara jules ren redhawk crew shop', run: () => window.location.assign(JOB_ROOMS) },
    { id: 'spin-start', title: spin.on ? 'Restart the spin' : 'Start spinning', hint: `${spin.rpm} turns a minute`, keys: 'spin start rotate go turn', run: () => setSpin({ on: true, restart: true }) },
    { id: 'spin-30', title: 'Spin 30 turns', hint: '30 turns a minute', keys: 'spin 30 turns x30 thirty calibrate', run: () => setSpin({ on: true, restart: true, rpm: 30, target: 30 }) },
    { id: 'spin-stop', title: 'Stop spinning', hint: 'Spin drive', keys: 'stop halt pause spin', run: () => setSpin({ on: false }) },
    { id: 'calm', title: calm ? 'Turn calm mode off' : 'Turn calm mode on', hint: 'Fewer effects', keys: 'calm motion quiet effects animation', run: toggleCalm },
    { id: 'recenter', title: 'Recenter the sphere', hint: 'R', keys: 'recenter reset home view center', run: recenter },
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
    if (c.color) dot.style.setProperty('--tc', c.color);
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
  finderOpener = document.activeElement;
  cmdInput.value = '';
  cmdIndex = 0;
  renderMatches();
  finder.showModal();
  cmdInput.focus();
}

finder.addEventListener('close', () => {
  if (finderOpener && document.contains(finderOpener) && typeof finderOpener.focus === 'function') finderOpener.focus({ preventScroll: true });
  finderOpener = null;
});
finder.addEventListener('click', (e) => {
  if (e.target !== finder) return;
  const r = finder.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) finder.close();
});
$('#finder-close').addEventListener('click', () => finder.close());
cmdInput.addEventListener('input', () => { cmdIndex = 0; renderMatches(); });
cmdInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && matches.length) { e.preventDefault(); cmdIndex = (cmdIndex + 1) % matches.length; updateActive(); }
  else if (e.key === 'ArrowUp' && matches.length) { e.preventDefault(); cmdIndex = (cmdIndex - 1 + matches.length) % matches.length; updateActive(); }
  else if (e.key === 'Enter' && matches[cmdIndex]) { e.preventDefault(); runCommand(matches[cmdIndex]); }
});
$('#find-open').addEventListener('click', openFinder);
$$('[data-open-finder]').forEach((b) => b.addEventListener('click', openFinder));

// ------------------------------------------------------------------ what's new
const whatsnew = $('#whatsnew');
let whatsnewOpener = null;
function openWhatsNew() {
  whatsnewOpener = document.activeElement;
  whatsnew.showModal();
}
whatsnew.addEventListener('close', () => {
  if (whatsnewOpener && document.contains(whatsnewOpener)) whatsnewOpener.focus({ preventScroll: true });
});
whatsnew.addEventListener('click', (e) => {
  if (e.target !== whatsnew) return;
  const r = whatsnew.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) whatsnew.close();
});
$('#whatsnew-open').addEventListener('click', openWhatsNew);

// ------------------------------------------------------------------ global keys
const egg = { buf: '', at: 0 };
function trackEgg(ch) {
  const now = performance.now();
  if (now - egg.at > 1500) egg.buf = '';
  egg.at = now;
  egg.buf = (egg.buf + ch).slice(-4);
  if (egg.buf === 'spin' && !spin.on && motionOK()) {
    pirouette = { start: performance.now(), from: yaw, dur: 1500 };
    camGoal = null;
    wake();
  }
}

window.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (finder.open) finder.close(); else if (!whatsnew.open) openFinder();
    return;
  }
  if (finder.open || whatsnew.open || e.defaultPrevented) return;
  const t = e.target;
  const tag = (t && t.tagName) || '';
  const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
  if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
  const onControl = tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY';
  if (e.key === '/') { e.preventDefault(); openFinder(); return; }
  if (/^[1-6]$/.test(e.key)) { selectDesk(DESKS[Number(e.key) - 1].id, { source: 'key' }); return; }
  if (e.key === ' ' && !onControl) { e.preventDefault(); toggleSpin(); return; }
  if (e.key === 'r' || e.key === 'R' || e.key === '0') { recenter(); return; }
  if (e.key === 'Escape' && selectedId) { selectDesk(null); return; }
  if (e.key.length === 1) trackEgg(e.key.toLowerCase());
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
  if (prefs.visits > 1) return 'Welcome back.';
  if (h < 5) return 'Working late.';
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
resize();
renderSpin(true);
renderLockCard();
probeSpiderBridge();
if (!applyHash() && prefs.last && DESK_BY_ID.has(prefs.last) && prefs.visits > 1) {
  selectDesk(prefs.last, { source: 'return', announce: false });
  lockPulse = null;
}
if (motionOK()) introStart = performance.now();
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => wake());   // redraw canvas text once the fonts land
}
reducedMotion.addEventListener?.('change', wake);
coarsePointer.addEventListener?.('change', renderLockCard);   // e.g. a laptop that is also a tablet
wake();

console.info(
  '%c   .-""-.\n  /  ()  \\    SPHERE by Caveman Focus, Rev ' + REVISION + '\n  \\      /    You found the console. Hello.\n   \'-..-\'     window.sphereSite has the controls.',
  'color:#e7c35e;font-family:monospace;font-size:12px;line-height:1.4'
);
