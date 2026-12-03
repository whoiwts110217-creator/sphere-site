// site.js -- the SPHERE website: interactive 3D orbital workspace for Caveman Focus
// with live Spider 3.0 spin synchronization. With Spider installed, spin changes sync
// bidirectionally via sphere-bridge.js; standalone, spin syncs across tabs in localStorage.

import * as SP from './spin.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const CH = 'spider-sphere';
const LOCAL = 'sphereSpin';
const CALM_KEY = 'sphereCalmMode';

// ---------------------------------------------------------------- Orbital System Beacons
// Exact Cloud HQ & Dust destinations preserved verbatim.
const BEACONS = [
  {
    id: 'tasks',
    key: '1',
    name: 'Tasks',
    eyebrow: 'Orbital Sector 01 · Execution',
    lat: 24,
    lon: -28,
    color: '#bef264',
    url: 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site/?desk=tasks',
    routeLabel: '?desk=tasks',
    ctaLabel: 'Open Tasks in Cloud HQ',
    desc: 'Active priorities, execution queues, and daily Caveman Focus loops inside private Cloud HQ.',
    meta: ['Key 1', 'Sector 24°N 28°W', 'Sign-In Protected'],
  },
  {
    id: 'notes',
    key: '2',
    name: 'Notes',
    eyebrow: 'Orbital Sector 02 · Continuity',
    lat: 16,
    lon: 42,
    color: '#56ccf2',
    url: 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site/?desk=notes',
    routeLabel: '?desk=notes',
    ctaLabel: 'Open Notes in Cloud HQ',
    desc: 'Field memos, architectural notes, and structured working drafts synced to your private workspace.',
    meta: ['Key 2', 'Sector 16°N 42°E', 'Sign-In Protected'],
  },
  {
    id: 'links',
    key: '3',
    name: 'Links',
    eyebrow: 'Orbital Sector 03 · Vault',
    lat: -18,
    lon: 108,
    color: '#fb923c',
    url: 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site/?desk=links',
    routeLabel: '?desk=links',
    ctaLabel: 'Open Links in Cloud HQ',
    desc: 'Curated references, live operational endpoints, and verified source bookmarks.',
    meta: ['Key 3', 'Sector 18°S 108°E', 'Sign-In Protected'],
  },
  {
    id: 'images',
    key: '4',
    name: 'Images · Camera Archive',
    eyebrow: 'Orbital Sector 04 · Media Desk',
    lat: -26,
    lon: -102,
    color: '#34d399',
    url: 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site/?desk=images',
    routeLabel: '?desk=images',
    ctaLabel: 'Open Photos / Camera Archive',
    desc: 'Direct iPhone-to-desktop photo transfer desk for ordinary, non-sensitive shop photos.',
    meta: ['Key 4', 'iPhone → Desktop', 'Non-Sensitive Media Only'],
  },
  {
    id: 'workbench',
    key: '5',
    name: 'SPHERE Workbench',
    eyebrow: 'Orbital Sector 05 · RedHawk Annex',
    lat: 44,
    lon: 148,
    color: '#f5b841',
    url: 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site/?desk=workbench',
    subUrl: 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site/?room=shop&job=rooms',
    routeLabel: '?desk=workbench',
    ctaLabel: 'Open SPHERE Workbench',
    desc: 'Caveman Focus HQ hallway to the RedHawk Fab annex and Mara → Jules → Ren Job Rooms.',
    meta: ['Key 5', 'Mara → Jules → Ren', 'Owner Copilot Bridge'],
  },
  {
    id: 'hq',
    key: '6',
    name: 'Full Workspace & Dust',
    eyebrow: 'Orbital Sector 06 · Command Hub',
    lat: -42,
    lon: 12,
    color: '#7dd3fc',
    url: 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site',
    routeLabel: 'Cloud HQ Root',
    ctaLabel: 'Open Full Workspace & Dust',
    desc: 'Master Caveman Focus Cloud HQ entrance with all workspace desks and Dust shortcuts.',
    meta: ['Key 6', 'All Desks + Dust', 'Sign-In Protected'],
  },
];

const BEACON_BY_ID = new Map(BEACONS.map((b) => [b.id, b]));
const BEACON_LINKS = [
  ['tasks', 'notes'],
  ['notes', 'workbench'],
  ['workbench', 'images'],
  ['images', 'tasks'],
  ['links', 'notes'],
  ['links', 'hq'],
  ['hq', 'tasks'],
  ['hq', 'images'],
];

// ---------------------------------------------------------------- Spin state (synced with Spider & tabs)
let spin = SP.normSpin(readLocal());
let spinTurns = SP.turnsDone(spin);
let spinLine = '';
let linked = false;
let spiderVersion = '';
let bridgeChecking = true;
let handshakeTimer = null;

function readLocal() {
  try { return JSON.parse(localStorage.getItem(LOCAL)); } catch (e) { return null; }
}

function writeLocal(s) {
  try { localStorage.setItem(LOCAL, JSON.stringify(s)); } catch (e) { /* private mode */ }
}

const post = (type, state) => window.postMessage({ channel: CH, from: 'site', type, state }, location.origin);

function applySpin(s) {
  const x = SP.normSpin(s);
  if (x.at < spin.at) return false;
  spin = x;
  spinTurns = SP.turnsDone(spin);
  writeLocal(spin);
  renderSpin(true);
  return true;
}

function setSpin(patch, by = 'SPHERE website') {
  const next = SP.change(spin, patch, by);
  applySpin(next);
  post('set', next);
  return next;
}

function syncPresetHighlights() {
  $$('[data-rpm-preset]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.rpmPreset) === spin.rpm);
  });
  $$('[data-turns-preset]').forEach((btn) => {
    const val = SP.parseTurns(btn.dataset.turnsPreset);
    btn.classList.toggle('active', val === spin.target);
  });
}

function renderSpin(full) {
  const line = SP.describeSpin(spin);
  if (line !== spinLine) {
    spinLine = line;
    $('#spinstate').textContent = line;
  }
  const bar = $('#spinbar');
  if (bar) {
    const showBar = spin.target > 0;
    bar.classList.toggle('hidden', !showBar);
    if (showBar) {
      const pct = Math.max(0, Math.min(100, (SP.turnsDone(spin) / spin.target) * 100));
      bar.firstElementChild.style.width = pct.toFixed(1) + '%';
    }
  }
  if (!full) return;
  $('#spin').classList.toggle('on', spin.on);
  $('#spin').setAttribute('aria-pressed', String(spin.on));
  $('#spinstop').disabled = !spin.on;
  $('#spindirname').textContent = spin.dir < 0 ? 'Left' : 'Right';
  if (document.activeElement !== $('#spinspeed')) $('#spinspeed').value = String(spin.rpm);
  $('#spinrpm').textContent = String(spin.rpm);
  if (document.activeElement !== $('#spinturns')) $('#spinturns').value = spin.target ? String(spin.target) : '';
  $('#spinby').textContent = spin.at
    ? `Last change: ${spin.by || 'SPHERE'} · ${new Date(spin.at).toLocaleTimeString()}`
    : 'Ready for manual or synced spin.';
  syncPresetHighlights();
}

// ---------------------------------------------------------------- Honest Spider Bridge Handshake
function renderBridgeStatus() {
  const linkEl = $('#link');
  const spiderBadge = $('#layer-spider-status');
  const summaryEl = $('#bridge-summary');

  if (linked) {
    const ver = spiderVersion ? ` ${spiderVersion}` : '';
    linkEl.className = 'link on';
    linkEl.textContent = `Linked to Spider${ver} · Live Spin Sync`;
    if (spiderBadge) {
      spiderBadge.className = 'layer-badge ok';
      spiderBadge.textContent = `Linked${ver}`;
    }
    if (summaryEl) {
      summaryEl.textContent = `Connected to Spider${ver} in this browser. Any spin started here or on Spider's SPHERE tab stays locked in step.`;
    }
    return;
  }

  if (bridgeChecking) {
    linkEl.className = 'link checking';
    linkEl.textContent = 'Checking Spider bridge…';
    if (spiderBadge) {
      spiderBadge.className = 'layer-badge standby';
      spiderBadge.textContent = 'Checking…';
    }
    return;
  }

  linkEl.className = 'link off';
  linkEl.textContent = 'Standalone · Local Browser Sync';
  if (spiderBadge) {
    spiderBadge.className = 'layer-badge standby';
    spiderBadge.textContent = 'Not in this browser';
  }
  if (summaryEl) {
    summaryEl.textContent = 'Running standalone: orbital spin syncs across tabs in this browser, and all Cloud HQ desks open directly with your login.';
  }
}

function probeSpiderBridge() {
  if (linked) {
    renderBridgeStatus();
    return;
  }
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
  if (m.type === 'ready') {
    post('hello');
    return;
  }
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
});

// ---------------------------------------------------------------- Spin UI Controls
$('#spin').onclick = () => setSpin({ on: true, restart: true, target: SP.parseTurns($('#spinturns').value) });
$('#spinstop').onclick = () => setSpin({ on: false });
$('#spindir').onclick = () => setSpin({ dir: -spin.dir });
$('#spinreset').onclick = () => setSpin({ reset: true });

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
  btn.addEventListener('click', () => {
    const rpm = SP.clampRpm(btn.dataset.rpmPreset);
    $('#spinspeed').value = String(rpm);
    setSpin({ rpm });
  });
});

$$('[data-turns-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = SP.parseTurns(btn.dataset.turnsPreset);
    $('#spinturns').value = target ? String(target) : '';
    setSpin({ target });
  });
});

setInterval(() => {
  if (SP.finished(spin)) setSpin({ on: false }, spin.by || 'SPHERE website');
}, 500);

$('#bridge-recheck').addEventListener('click', () => probeSpiderBridge());
$('#bridge-guide-toggle').addEventListener('click', () => {
  const guide = $('#bridge-guide');
  const btn = $('#bridge-guide-toggle');
  const open = guide.classList.toggle('hidden');
  btn.setAttribute('aria-expanded', String(!open));
});

// ---------------------------------------------------------------- Calm Mode
const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let calmMode = false;
try {
  const storedCalm = localStorage.getItem(CALM_KEY);
  calmMode = storedCalm === null ? reducedMotionQuery.matches : storedCalm === '1';
} catch (e) {
  calmMode = reducedMotionQuery.matches;
}

function renderCalm() {
  const btn = $('#calm-toggle');
  if (btn) btn.setAttribute('aria-pressed', String(calmMode));
}

$('#calm-toggle').addEventListener('click', () => {
  calmMode = !calmMode;
  try { localStorage.setItem(CALM_KEY, calmMode ? '1' : '0'); } catch (e) { /* ignore */ }
  renderCalm();
});
renderCalm();

// ---------------------------------------------------------------- 3D Spherical Geometry & Projection
const canvas = $('#globe');
const ctx = canvas.getContext('2d');
let W = 0, H = 0, DPR = 1;
let yaw = 0.4, pitch = -0.35, zoom = 1.0;
let velYaw = 0, velPitch = 0;
let camGoal = null;             // { yaw, pitch } smooth glide when focusing a beacon
let drag = null;
let showLabels = true;
let selectedId = null;
let hoverId = null;
let projectedBeacons = [];
let firstFrameDrawn = false;

const deg2rad = (d) => (d * Math.PI) / 180;
const P = (lat, lon) => {
  const a = deg2rad(lat), b = deg2rad(lon);
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
};

function slerpVec(u, v, t) {
  const dot = Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]));
  const omega = Math.acos(dot);
  if (omega < 1e-4) return u;
  const sinO = Math.sin(omega);
  const a = Math.sin((1 - t) * omega) / sinO;
  const b = Math.sin(t * omega) / sinO;
  return [u[0] * a + v[0] * b, u[1] * a + v[1] * b, u[2] * a + v[2] * b];
}

// Latitude parallels & great-circle meridians
const gridRings = [];
for (let lat = -60; lat <= 60; lat += 30) {
  const ring = [];
  for (let lon = 0; lon <= 360; lon += 6) ring.push(P(lat, lon));
  gridRings.push(ring);
}
for (let lon = 0; lon < 180; lon += 30) {
  const l = deg2rad(lon), ring = [];
  for (let a = 0; a <= 360; a += 6) {
    const t = deg2rad(a);
    ring.push([Math.cos(t) * Math.sin(l), Math.sin(t), Math.cos(t) * Math.cos(l)]);
  }
  gridRings.push(ring);
}

// Inclined orbital tracks (1.14R outer halo rings)
function buildInclinedOrbit(tiltX, tiltZ, radiusScale) {
  const cx = Math.cos(tiltX), sx = Math.sin(tiltX);
  const cz = Math.cos(tiltZ), sz = Math.sin(tiltZ);
  const pts = [];
  for (let a = 0; a <= 360; a += 5) {
    const rad = deg2rad(a);
    const x0 = Math.cos(rad) * radiusScale;
    const z0 = Math.sin(rad) * radiusScale;
    const y1 = -z0 * sx, z1 = z0 * cx;
    const x2 = x0 * cz - y1 * sz, y2 = x0 * sz + y1 * cz;
    pts.push([x2, y2, z1]);
  }
  return pts;
}
const OUTER_ORBITS = [
  buildInclinedOrbit(0.42, -0.22, 1.13),
  buildInclinedOrbit(-0.55, 0.38, 1.08),
];

// Attach 3D unit vectors to the 6 primary system beacons
const beaconNodes = BEACONS.map((b) => Object.assign({}, b, { p: P(b.lat, b.lon) }));
const beaconNodeById = new Map(beaconNodes.map((b) => [b.id, b]));

// Geodesic arcs connecting beacons across the sphere surface
const geodesicArcs = BEACON_LINKS.map(([aid, bid]) => {
  const a = beaconNodeById.get(aid).p;
  const b = beaconNodeById.get(bid).p;
  const pts = [];
  const steps = 26;
  for (let i = 0; i <= steps; i++) pts.push(slerpVec(a, b, i / steps));
  return { aid, bid, pts };
});

// Subtle harmonic relay satellites (Fibonacci sphere)
const SAT_COLORS = ['#56ccf2', '#f5b841', '#34d399', '#93c5fd', '#fb923c', '#bef264'];
const N_SATS = 24;
const satellites = Array.from({ length: N_SATS }, (_, i) => ({
  p: P((Math.asin((2 * (i + 0.5)) / N_SATS - 1) * 180) / Math.PI, i * 137.508),
  c: SAT_COLORS[i % SAT_COLORS.length],
  r: 1.8 + (i % 3) * 0.65,
}));

const STARS = Array.from({ length: 105 }, (_, i) => ({
  x: ((i * 73.137) % 100) / 100,
  y: ((i * 41.913 + 17) % 100) / 100,
  r: 0.45 + (i % 3) * 0.42,
  a: 0.12 + (i % 5) * 0.075,
  p: i * 0.7,
}));

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  W = Math.max(240, r.width);
  H = Math.max(240, r.height);
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}

function project([x, y, z]) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = x * cy - z * sy;
  const z1 = x * sy + z * cy;
  const y2 = y * cp - z1 * sp;
  const z2 = y * sp + z1 * cp;
  return [x1, y2, z2];
}

function wrapAngleDelta(targetYaw, currentYaw) {
  let d = (targetYaw - currentYaw) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// ---------------------------------------------------------------- Inspector & Dock Sync
function updateInspector(id) {
  const active = BEACON_BY_ID.get(id) || null;
  $$('.desk-card').forEach((card) => {
    card.classList.toggle('active', card.dataset.beaconId === id);
  });

  if (!active) {
    $('#inspector-eyebrow').textContent = 'Orbital Overview';
    $('#inspector-dot').style.setProperty('--beacon-color', '#56ccf2');
    $('#inspector-key').textContent = 'Key 1–6';
    $('#inspector-title').textContent = 'All 6 Cloud HQ Routes Ready';
    $('#inspector-desc').textContent = 'Select any glowing beacon on SPHERE—or hover a desk card below—to align its orbital vector and inspect its workspace route.';
    $('#inspector-meta').innerHTML = '<span class="meta-pill">Private Sign-In Protected</span><span class="meta-pill">Zero Public Secrets</span>';
    $('#inspector-open').href = 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site';
    $('#inspector-open-label').textContent = 'Open Full Workspace & Dust';
    $('#inspector-subroute').classList.add('hidden');
    $('#hud-active-orbit').textContent = '◎ Core Orbit · Drag or press 1–6';
    return;
  }

  $('#inspector-eyebrow').textContent = active.eyebrow;
  $('#inspector-dot').style.setProperty('--beacon-color', active.color);
  $('#inspector-key').textContent = `Key ${active.key}`;
  $('#inspector-title').textContent = active.name;
  $('#inspector-desc').textContent = active.desc;
  $('#inspector-meta').innerHTML = active.meta.map((m) => `<span class="meta-pill">${m}</span>`).join('');
  $('#inspector-open').href = active.url;
  $('#inspector-open-label').textContent = active.ctaLabel;

  const sub = $('#inspector-subroute');
  if (active.subUrl) {
    sub.href = active.subUrl;
    sub.classList.remove('hidden');
  } else {
    sub.classList.add('hidden');
  }
  $('#hud-active-orbit').textContent = `◎ Locked: ${active.name} (${active.routeLabel})`;
}

function focusBeacon(id, opts = {}) {
  const b = beaconNodeById.get(id);
  if (!b) {
    selectedId = null;
    camGoal = null;
    updateInspector(null);
    return null;
  }
  selectedId = b.id;
  updateInspector(b.id);
  if (opts.glide !== false && !spin.on) {
    // Rotate sphere so beacon [x,y,z] faces camera +Z
    const goalYaw = -deg2rad(b.lon);
    const goalPitch = Math.max(-1.15, Math.min(1.15, -deg2rad(b.lat) * 0.85));
    camGoal = { yaw: yaw + wrapAngleDelta(goalYaw, yaw), pitch: goalPitch };
    velYaw = 0;
    velPitch = 0;
  }
  const sr = $('#globe-sr-status');
  if (sr && opts.announce !== false) {
    sr.textContent = `Focused ${b.name}. ${b.desc}`;
  }
  return b;
}

$$('[data-beacon-id]').forEach((el) => {
  const id = el.dataset.beaconId;
  el.addEventListener('pointerenter', () => {
    hoverId = id;
    if (!selectedId) updateInspector(id);
  });
  el.addEventListener('pointerleave', () => {
    if (hoverId === id) hoverId = null;
    if (!selectedId) updateInspector(null);
  });
  el.addEventListener('focus', () => {
    hoverId = id;
    if (!selectedId) updateInspector(id);
  });
  el.addEventListener('blur', () => {
    if (hoverId === id) hoverId = null;
    if (!selectedId) updateInspector(null);
  });
});

// ---------------------------------------------------------------- Telemetry Readout
let lastTelUpdate = 0;
function updateTelemetry(now) {
  if (now - lastTelUpdate < 90) return;
  lastTelUpdate = now;
  const normDeg = (((Math.round((yaw * 180) / Math.PI) % 360) + 360) % 360);
  const pitchDeg = Math.round((pitch * 180) / Math.PI);
  $('#tel-yaw').textContent = String(normDeg).padStart(3, '0') + '°';
  $('#tel-pitch').textContent = (pitchDeg >= 0 ? '+' : '') + pitchDeg + '°';
  $('#hud-zoom-readout').textContent = zoom.toFixed(2) + '×';
}

// ---------------------------------------------------------------- Canvas Rendering
function draw(t = 0) {
  const R = Math.min(W, H) * 0.355 * zoom;
  const cx = W / 2;
  const cy = H / 2;
  ctx.clearRect(0, 0, W, H);

  // 1. Parallax deep-space starfield
  const parX = calmMode ? 0 : Math.sin(yaw) * 10;
  const parY = calmMode ? 0 : Math.sin(pitch) * 8;
  for (const s of STARS) {
    const tw = calmMode ? 0.72 : 0.62 + 0.38 * Math.sin(t * 0.0011 + s.p);
    const sx = ((s.x * W + parX) % W + W) % W;
    const sy = ((s.y * H + parY) % H + H) % H;
    ctx.fillStyle = `rgba(205, 224, 252, ${(s.a * tw).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Volumetric sphere atmosphere & Fresnel rim
  const atmo = ctx.createRadialGradient(cx - R * 0.18, cy - R * 0.2, R * 0.05, cx, cy, R * 1.32);
  atmo.addColorStop(0, 'rgba(86, 204, 242, 0.13)');
  atmo.addColorStop(0.58, 'rgba(28, 72, 138, 0.09)');
  atmo.addColorStop(1, 'rgba(8, 18, 38, 0)');
  ctx.fillStyle = atmo;
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(138, 192, 248, 0.18)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();

  // 3. Outer inclined orbital tracks
  ctx.lineWidth = 1;
  for (const orbit of OUTER_ORBITS) {
    for (let i = 1; i < orbit.length; i++) {
      const a = project(orbit[i - 1]);
      const b = project(orbit[i]);
      const depth = ((a[2] + b[2]) * 0.5 + 1.2) / 2.4;
      ctx.strokeStyle = `rgba(245, 184, 65, ${(0.03 + 0.16 * Math.max(0, depth)).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx + a[0] * R, cy - a[1] * R);
      ctx.lineTo(cx + b[0] * R, cy - b[1] * R);
      ctx.stroke();
    }
  }

  // 4. Geodesic latitude & meridian wireframe
  for (const ring of gridRings) {
    for (let i = 1; i < ring.length; i++) {
      const a = project(ring[i - 1]);
      const b = project(ring[i]);
      const depth = ((a[2] + b[2]) / 2 + 1) / 2;
      ctx.strokeStyle = `rgba(154, 202, 248, ${(0.035 + 0.24 * depth).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx + a[0] * R, cy - a[1] * R);
      ctx.lineTo(cx + b[0] * R, cy - b[1] * R);
      ctx.stroke();
    }
  }

  // 5. Geodesic inter-beacon routes + subtle traveling light packets
  const focusTarget = hoverId || selectedId;
  for (let idx = 0; idx < geodesicArcs.length; idx++) {
    const arc = geodesicArcs[idx];
    const highlighted = focusTarget && (arc.aid === focusTarget || arc.bid === focusTarget);
    ctx.lineWidth = highlighted ? 1.65 : 1.05;
    for (let i = 1; i < arc.pts.length; i++) {
      const a = project(arc.pts[i - 1]);
      const b = project(arc.pts[i]);
      const depth = Math.max(0, ((a[2] + b[2]) / 2 + 1) / 2);
      const alpha = highlighted ? 0.16 + 0.58 * depth : 0.04 + 0.18 * depth;
      ctx.strokeStyle = highlighted
        ? `rgba(86, 204, 242, ${alpha.toFixed(3)})`
        : `rgba(190, 220, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(cx + a[0] * R, cy - a[1] * R);
      ctx.lineTo(cx + b[0] * R, cy - b[1] * R);
      ctx.stroke();
    }

    if (!calmMode && (spin.on || highlighted)) {
      const phase = ((t * 0.00042 + idx * 0.19) % 1);
      const pIdx = Math.min(arc.pts.length - 1, Math.floor(phase * arc.pts.length));
      const pq = project(arc.pts[pIdx]);
      if (pq[2] > -0.2) {
        ctx.fillStyle = highlighted ? '#f5b841' : '#7dd3fc';
        ctx.beginPath();
        ctx.arc(cx + pq[0] * R, cy - pq[1] * R, highlighted ? 2.6 : 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 6. Caveman Focus Cloud HQ Core + radial tethers to focused beacon
  const coreGlow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 28);
  coreGlow.addColorStop(0, 'rgba(86, 204, 242, 0.92)');
  coreGlow.addColorStop(0.4, 'rgba(86, 204, 242, 0.28)');
  coreGlow.addColorStop(1, 'rgba(86, 204, 242, 0)');
  ctx.fillStyle = coreGlow;
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e6f7ff';
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // 7. Harmonic relay satellites (depth sorted)
  const satProj = satellites
    .map((d) => ({ d, q: project(d.p) }))
    .sort((u, v) => u.q[2] - v.q[2]);
  for (const { d, q } of satProj) {
    const k = (q[2] + 1) / 2;
    ctx.globalAlpha = 0.16 + 0.52 * k;
    ctx.fillStyle = d.c;
    ctx.beginPath();
    ctx.arc(cx + q[0] * R, cy - q[1] * R, d.r * (0.7 + 0.4 * k), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // 8. Primary Interactive System Beacons (depth sorted)
  projectedBeacons = beaconNodes
    .map((b) => {
      const q = project(b.p);
      return {
        b,
        q,
        sx: cx + q[0] * R,
        sy: cy - q[1] * R,
      };
    })
    .sort((u, v) => u.q[2] - v.q[2]);

  for (const item of projectedBeacons) {
    const { b, q, sx, sy } = item;
    const depth = (q[2] + 1) / 2;
    const isSelected = b.id === selectedId;
    const isHover = b.id === hoverId;
    const isActive = isSelected || isHover;

    // Radial tether from Core when active
    if (isActive) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = b.color + '88';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(sx, sy);
      ctx.stroke();
      ctx.restore();
    }

    const radius = (isActive ? 7.8 : 5.6) * (0.68 + 0.48 * depth);
    ctx.globalAlpha = 0.32 + 0.68 * depth;

    // Soft halo
    const haloR = radius * (isActive ? 3.2 : 2.2);
    const halo = ctx.createRadialGradient(sx, sy, radius * 0.2, sx, sy, haloR);
    halo.addColorStop(0, b.color + 'aa');
    halo.addColorStop(1, b.color + '00');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Solid beacon core
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx - radius * 0.24, sy - radius * 0.24, radius * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Precision HUD targeting reticle when hovered or locked
    if (isActive) {
      ctx.globalAlpha = 0.95;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.4;
      const ringR = radius + 6 + (calmMode ? 0 : Math.sin(t * 0.005) * 1.5);
      ctx.beginPath();
      ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Crisp orbital callout label on front hemisphere (or when active)
    if ((showLabels && q[2] > -0.08) || isActive) {
      const shortName = W < 460 && b.id === 'hq' ? 'Cloud HQ' : b.name.split(' · ')[0];
      const label = `${b.key} · ${shortName}`;
      ctx.font = `${isActive ? 600 : 500} 11.5px "Plus Jakarta Sans", system-ui, sans-serif`;
      const tw = ctx.measureText(label).width;
      const padX = 7;
      const boxW = tw + padX * 2;
      const boxH = 21;
      let lx = sx + (sx >= cx ? radius + 9 : -(radius + 9 + boxW));
      let ly = sy - boxH / 2;

      // Clamp inside canvas bounds so callouts never clip on narrow viewports
      if (lx < 10 || lx + boxW > W - 10) {
        lx = Math.max(10, Math.min(W - boxW - 10, sx - boxW / 2));
        ly = sy >= cy ? sy + radius + 8 : sy - radius - boxH - 8;
        ly = Math.max(46, Math.min(H - boxH - 46, ly));
      }

      ctx.globalAlpha = isActive ? 0.96 : 0.45 + 0.48 * depth;
      ctx.fillStyle = isActive ? 'rgba(11, 22, 42, 0.92)' : 'rgba(6, 12, 24, 0.76)';
      ctx.strokeStyle = isActive ? b.color : 'rgba(198, 219, 255, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(lx, ly, boxW, boxH, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isActive ? '#f8fafc' : '#d5e2f6';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, lx + padX, ly + boxH / 2 + 0.5);
    }
  }

  ctx.globalAlpha = 1;

  if (!firstFrameDrawn) {
    firstFrameDrawn = true;
    $('#globe-viewport').classList.add('ready');
  }
}

// ---------------------------------------------------------------- Animation Loop & Inertial Physics
function frame(t) {
  requestAnimationFrame(frame);
  if (document.hidden) return;

  const turns = SP.turnsDone(spin);
  const spun = turns - spinTurns;
  spinTurns = turns;

  if (!drag) {
    if (spin.on) {
      camGoal = null;
      velYaw = 0;
      velPitch = 0;
      yaw += spin.dir * spun * Math.PI * 2;
    } else if (camGoal) {
      const dy = camGoal.yaw - yaw;
      const dp = camGoal.pitch - pitch;
      yaw += dy * 0.12;
      pitch += dp * 0.12;
      if (Math.abs(dy) < 0.002 && Math.abs(dp) < 0.002) {
        yaw = camGoal.yaw;
        pitch = camGoal.pitch;
        camGoal = null;
      }
    } else if (Math.abs(velYaw) > 0.00005 || Math.abs(velPitch) > 0.00005) {
      yaw += velYaw;
      pitch = Math.max(-1.4, Math.min(1.4, pitch + velPitch));
      velYaw *= 0.92;
      velPitch *= 0.92;
    }
  }

  if (spin.on) renderSpin(false);
  updateTelemetry(t);
  draw(t);
}

// ---------------------------------------------------------------- Pointer & Keyboard Globe Interaction
function hitTestBeacon(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  let best = null;
  let bestDist = 26;
  // Iterate front-to-back so closer beacons win
  for (let i = projectedBeacons.length - 1; i >= 0; i--) {
    const item = projectedBeacons[i];
    if (item.q[2] < -0.25) continue;
    const d = Math.hypot(x - item.sx, y - item.sy);
    if (d < bestDist) {
      bestDist = d;
      best = item.b;
    }
  }
  return best;
}

canvas.addEventListener('pointerdown', (e) => {
  camGoal = null;
  velYaw = 0;
  velPitch = 0;
  drag = {
    id: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    lastX: e.clientX,
    lastY: e.clientY,
    yaw,
    pitch,
    moved: false,
  };
  canvas.setPointerCapture(e.pointerId);
  canvas.classList.add('drag');
});

canvas.addEventListener('pointermove', (e) => {
  if (!drag) {
    const hit = hitTestBeacon(e.clientX, e.clientY);
    const nextHover = hit ? hit.id : null;
    if (nextHover !== hoverId) {
      hoverId = nextHover;
      canvas.classList.toggle('pointer', Boolean(hoverId));
      if (!selectedId) updateInspector(hoverId);
    }
    return;
  }
  const dx = e.clientX - drag.startX;
  const dy = e.clientY - drag.startY;
  if (Math.hypot(dx, dy) > 5) drag.moved = true;

  const stepX = e.clientX - drag.lastX;
  const stepY = e.clientY - drag.lastY;
  drag.lastX = e.clientX;
  drag.lastY = e.clientY;

  yaw = drag.yaw + dx * 0.006;
  pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + dy * 0.006));
  velYaw = stepX * 0.0032;
  velPitch = stepY * 0.0032;
});

function endDrag(e) {
  if (!drag) return;
  const wasClick = !drag.moved;
  drag = null;
  canvas.classList.remove('drag');
  if (wasClick && e && e.type === 'pointerup') {
    const hit = hitTestBeacon(e.clientX, e.clientY);
    if (hit) {
      focusBeacon(hit.id);
    } else if (selectedId) {
      focusBeacon(null);
    }
  }
}

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

canvas.addEventListener('dblclick', (e) => {
  const hit = hitTestBeacon(e.clientX, e.clientY);
  if (hit) window.location.assign(hit.url);
});

canvas.addEventListener('keydown', (e) => {
  const step = 0.12;
  if (e.key === 'ArrowLeft') { e.preventDefault(); camGoal = null; yaw -= step; }
  else if (e.key === 'ArrowRight') { e.preventDefault(); camGoal = null; yaw += step; }
  else if (e.key === 'ArrowUp') { e.preventDefault(); camGoal = null; pitch = Math.max(-1.4, pitch - step); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); camGoal = null; pitch = Math.min(1.4, pitch + step); }
  else if (e.key === 'Enter' && selectedId) {
    const b = BEACON_BY_ID.get(selectedId);
    if (b) window.location.assign(b.url);
  }
});

// Camera HUD Controls
function setZoom(next) {
  zoom = Math.max(0.78, Math.min(1.42, Number(next.toFixed(2))));
}
$('#cam-zoom-in').addEventListener('click', () => setZoom(zoom + 0.1));
$('#cam-zoom-out').addEventListener('click', () => setZoom(zoom - 0.1));
$('#cam-reset').addEventListener('click', () => {
  zoom = 1.0;
  selectedId = null;
  updateInspector(null);
  camGoal = { yaw: yaw + wrapAngleDelta(0.4, yaw), pitch: -0.35 };
});
$('#cam-labels').addEventListener('click', () => {
  showLabels = !showLabels;
  $('#cam-labels').setAttribute('aria-pressed', String(showLabels));
});

canvas.addEventListener('wheel', (e) => {
  if (!e.ctrlKey && Math.abs(e.deltaY) < 4) return;
  if (e.ctrlKey) {
    e.preventDefault();
    setZoom(zoom + (e.deltaY < 0 ? 0.08 : -0.08));
  }
}, { passive: false });

window.addEventListener('resize', resize);

// ---------------------------------------------------------------- Quick Jump Command Palette
const modal = $('#quick-jump-modal');
const cmdInput = $('#cmd-input');
const cmdList = $('#cmd-list');
let cmdIndex = 0;
let filteredCommands = [];

const COMMANDS = [
  ...BEACONS.map((b) => ({
    id: `open-${b.id}`,
    title: `Open ${b.name}`,
    hint: b.routeLabel,
    keywords: `${b.name} ${b.desc} ${b.routeLabel} desk cloud hq`,
    run: () => window.location.assign(b.url),
  })),
  {
    id: 'open-job-rooms',
    title: 'Open SPHERE Job Rooms (Mara → Jules → Ren)',
    hint: '?room=shop&job=rooms',
    keywords: 'job rooms mara jules ren redhawk shop workbench crew',
    run: () => window.location.assign('https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site/?room=shop&job=rooms'),
  },
  {
    id: 'cmd-spin-start',
    title: 'Start Orbital Spin (12 RPM)',
    hint: 'Spin Drive',
    keywords: 'spin start rotate orbit 12 rpm',
    run: () => setSpin({ on: true, restart: true, rpm: 12, target: 0 }),
  },
  {
    id: 'cmd-spin-30',
    title: 'Run 30-Turn Calibration Spin (30 RPM)',
    hint: '30 turns',
    keywords: 'spin 30 turns cycle calibrate',
    run: () => setSpin({ on: true, restart: true, rpm: 30, target: 30 }),
  },
  {
    id: 'cmd-spin-stop',
    title: 'Stop Orbital Spin',
    hint: 'Spin Drive',
    keywords: 'stop pause halt spin',
    run: () => setSpin({ on: false }),
  },
  {
    id: 'cmd-calm',
    title: 'Toggle Calm Focus Mode',
    hint: 'Motion',
    keywords: 'calm focus reduce motion stars',
    run: () => $('#calm-toggle').click(),
  },
  {
    id: 'cmd-bridge-check',
    title: 'Re-check Spider 3.0 Extension Bridge',
    hint: 'Connection',
    keywords: 'spider bridge extension link recheck status',
    run: () => probeSpiderBridge(),
  },
];

function renderCommands() {
  const q = cmdInput.value.trim().toLowerCase();
  filteredCommands = q
    ? COMMANDS.filter((c) => c.title.toLowerCase().includes(q) || c.keywords.toLowerCase().includes(q))
    : COMMANDS;

  if (cmdIndex >= filteredCommands.length) cmdIndex = 0;
  cmdList.innerHTML = '';

  if (!filteredCommands.length) {
    const empty = document.createElement('div');
    empty.className = 'cmd-empty';
    empty.textContent = `No desk or orbital command matches "${cmdInput.value}". Press Backspace to view all routes.`;
    cmdList.appendChild(empty);
    return;
  }

  filteredCommands.forEach((cmd, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cmd-item' + (idx === cmdIndex ? ' selected' : '');
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(idx === cmdIndex));
    const span = document.createElement('span');
    span.textContent = cmd.title;
    const small = document.createElement('small');
    small.textContent = cmd.hint;
    btn.append(span, small);
    btn.addEventListener('click', () => {
      closePalette();
      cmd.run();
    });
    cmdList.appendChild(btn);
  });
}

function openPalette() {
  modal.classList.remove('hidden');
  cmdInput.value = '';
  cmdIndex = 0;
  renderCommands();
  setTimeout(() => cmdInput.focus(), 10);
}

function closePalette() {
  modal.classList.add('hidden');
}

$('#cmd-open').addEventListener('click', openPalette);
$('#cmd-close').addEventListener('click', closePalette);
modal.addEventListener('click', (e) => { if (e.target === modal) closePalette(); });
cmdInput.addEventListener('input', () => { cmdIndex = 0; renderCommands(); });
cmdInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    if (filteredCommands.length) { cmdIndex = (cmdIndex + 1) % filteredCommands.length; renderCommands(); }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    if (filteredCommands.length) { cmdIndex = (cmdIndex - 1 + filteredCommands.length) % filteredCommands.length; renderCommands(); }
  } else if (e.key === 'Enter' && filteredCommands[cmdIndex]) {
    e.preventDefault();
    const chosen = filteredCommands[cmdIndex];
    closePalette();
    chosen.run();
  }
});

// Global keyboard shortcuts (ignored when typing inside inputs)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
    e.preventDefault();
    closePalette();
    return;
  }
  const tag = (e.target && e.target.tagName) || '';
  const inField = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable);
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    if (modal.classList.contains('hidden')) openPalette(); else closePalette();
    return;
  }
  if (inField || !modal.classList.contains('hidden')) return;

  if (e.key === '/') {
    e.preventDefault();
    openPalette();
  } else if (e.key >= '1' && e.key <= '6') {
    const b = BEACONS[Number(e.key) - 1];
    if (b) focusBeacon(b.id);
  } else if (e.key === '0') {
    $('#cam-reset').click();
  } else if (e.key === ' ') {
    e.preventDefault();
    setSpin({ on: !spin.on, ...(spin.on ? {} : { restart: true, target: SP.parseTurns($('#spinturns').value) }) });
  }
});

// ---------------------------------------------------------------- Public Script & Spider Test API
// Preserves window.sphereSite.spin, stopSpin, and spinState for Spider 3.0 & self-tests.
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
  focusBeacon: (id) => focusBeacon(id),
  beacons: () => BEACONS.map((b) => ({ id: b.id, name: b.name, url: b.url })),
};

// Boot
resize();
renderSpin(true);
updateInspector(null);
probeSpiderBridge();
requestAnimationFrame(frame);
