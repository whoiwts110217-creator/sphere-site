// site.js -- SPHERE front door, Rev E.
// Draws the sphere like a shop drawing (graduated ring, numbered balloons,
// dashed hidden lines), runs the spin drive, and keeps the spin in step with
// Spider 3.0 and other tabs. Rev E adds Daylight Ops, a home desk, last-opened
// times, copy-link, a shortcut sheet, Let the sphere decide and spin stats.
// Rev F turns the dial into a watch: analog face and hands, a digital display,
// a stopwatch and a countdown timer.
// Rev L, the Living Network: the sphere maps everything (desks, rooms, tools and
// Spider) with paths between what belongs together. Picking any marker shows
// what it is, where it goes before you use it, and where that information comes
// from. Spider can share a coarse live state. At the bottom: every marker as a
// card, a key and map with a serial for every control, and a developer bay.
//
// Contract with Spider (keep it): the <meta name="spider-sphere-site"> tag,
// window.postMessage on channel "spider-sphere" (site sends hello/set, Spider
// sends ready/state), the shared "sphereSpin" record where the newest "at"
// wins, spin.js byte-identical to spider/extension/lib/spin.js, and the
// window.sphereSite API that Spider's tests call. Spider 6.0 adds one more pair:
// the site sends command (stop, pause, resume or status) and Spider sends reply,
// and "commands: true" on Spider's messages when its owner allows the buttons.

import * as SP from './spin.js?v=115da1498d';

// ------------------------------------------------------------------ constants
const HQ = 'https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site';
const JOB_ROOMS = `${HQ}/?room=shop&job=rooms`;
const CH = 'spider-sphere';
const LOCAL = 'sphereSpin';
const CALM_KEY = 'sphereCalmMode';
const THEME_KEY = 'sphereTheme';
const PREFS_KEY = 'sphereFrontDoor';
const REVISION = 'L';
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

// Rev L: everything else on the sphere. Desks stay first-class (numbered balloons, keys 1 to 6).
// Every marker leads to a working action, a setup step or an explanation of what is missing, and
// says where it goes before you use it. Only places the front door already linked to are on the
// map: private playtests and unlinked pages stay off it. Serials never change between revisions.
const ROUTE_NAMES = { here: 'This page', site: 'cavemanfocus.si', hq: 'Cloud HQ · sign-in', away: 'Its own host', spider: 'Spider' };
const KIND_NAMES = { desk: 'Desk', room: 'Room', tool: 'Tool', spider: 'Spider' };
const ROOMS = [
  { id: 'updates', serial: 'SPH-R01', name: 'Updates & Projects', route: 'site', url: '/updates.html', use: 'Development updates and the public project directory.', lat: 38, lon: 72, links: ['mission', 'caveman'] },
  { id: 'mission', serial: 'SPH-R02', name: 'Mission Control update', route: 'site', url: '/mission-control-update.html', use: 'The public development update for Mission Control: a report on work in progress, not a release.', lat: 60, lon: 100, links: ['updates'] },
  { id: 'caveman', serial: 'SPH-R03', name: 'Caveman Focus projects', route: 'site', url: 'caveman-focus/', use: 'The original Caveman Focus page: Spider, SPHERE, MILLENNIUM and the LEGO manual.', lat: 14, lon: 88, links: ['updates', 'spider'] },
  { id: 'poho', serial: 'SPH-R04', name: 'Poho Fight Night', route: 'site', url: '/poho/', use: 'The game’s page on this site. It links on to the game at its own host, which handles any sign-in.', lat: 4, lon: -66, links: ['poho-lobby', 'theater'] },
  { id: 'poho-lobby', serial: 'SPH-R05', name: 'Temporary Poho Lobby', route: 'away', url: 'https://poho-guest-lobby.whoiwts110217.chatgpt.site/login', use: 'A guest lobby for Poho, on its own host.', lat: -32, lon: -60, links: ['poho'] },
  { id: 'theater', serial: 'SPH-R06', name: 'Theater Lobby', route: 'away', url: 'https://theater-lobby.whoiwts110217.chatgpt.site', use: 'The theater’s lobby, on its own host.', lat: 30, lon: -86, links: ['poho', 'movies'] },
  { id: 'movies', serial: 'SPH-R07', name: 'Movie Controls', route: 'away', url: 'https://infinity-wizard-3d.whoiwts110217.chatgpt.site/cinema-control.html', use: 'The cinema controls, on their own host.', lat: 52, lon: -118, links: ['theater'] },
  { id: 'redhawk', serial: 'SPH-R08', name: 'RedHawk room', route: 'hq', url: '/redhawk/', use: 'Goes on to RedHawk Job Rooms through the Cloud HQ sign-in. This page holds no assessment data.', lat: 22, lon: -166, links: ['workbench', 'rhf-room'] },
  { id: 'rhf-room', serial: 'SPH-R09', name: 'RHF Compliance Practice Room', route: 'site', url: '/draft-rhf-room/', use: 'A practice room with fictional records and simulated roles. Practice only, not certification.', lat: 0, lon: -144, links: ['redhawk', 'rhf-demo'] },
  { id: 'rhf-demo', serial: 'SPH-R10', name: 'RHF Self-Assessment Demo', route: 'site', url: '/rhf-demo/', use: 'A public demo workbench with synthetic data only. Nothing is submitted anywhere.', lat: -22, lon: -152, links: ['rhf-room'] },
];
const TOOLS = [
  { id: 'watch', serial: 'SPH-T1', name: 'Watch', use: 'The time and date, from this device’s clock.', links: ['stopwatch', 'timer'] },
  { id: 'stopwatch', serial: 'SPH-T2', name: 'Stopwatch', use: 'A stopwatch with laps you can copy. It keeps counting through a reload.', links: ['timer'] },
  { id: 'timer', serial: 'SPH-T3', name: 'Timer', use: 'A countdown that chimes when it ends, with presets and extra named timers.', links: ['focus'] },
  { id: 'focus', serial: 'SPH-T4', name: 'Focus 25', use: 'A 25-minute focus timer, then a 5-minute break.', links: [] },
  { id: 'spin', serial: 'SPH-T5', name: 'Spin drive', use: 'Spins the sphere at a set speed, for a set number of turns. Shared with Spider when it’s linked.', links: ['decide', 'spider'] },
  { id: 'decide', serial: 'SPH-T6', name: 'Let the sphere decide', use: 'Can’t pick? The sphere spins and lands on a desk for you.', links: [] },
  { id: 'finder', serial: 'SPH-T7', name: 'Finder', use: 'Find a desk, a room or a command by typing. A time like “10 min” starts a timer.', links: ['hq'] },
];
const SPIDER_NODES = [
  { id: 'spider', serial: 'SPH-S1', name: 'Spider', route: 'spider', use: 'The optional Chrome or Edge extension on your PC. Linked, it shares the spin and can show what it’s doing.', lat: 54, lon: 2, links: ['millennium', 'caveman'] },
  { id: 'millennium', serial: 'SPH-S2', name: 'MILLENNIUM board', route: 'spider', url: 'caveman-focus/', use: 'Spider’s evidence board: a puzzle of every capability, coloured by what has been proven.', lat: 70, lon: -52, links: [] },
];
const DESK_LINKS = { hq: ['tasks', 'notes', 'links', 'images', 'workbench'], workbench: ['redhawk'] };
const ALL_NODES = [
  ...DESKS.map((d) => Object.assign({}, d, { kind: 'desk', serial: `SPH-D${d.key}`, route: 'hq', links: DESK_LINKS[d.id] || [] })),
  ...ROOMS.map((r) => Object.assign({ kind: 'room' }, r)),
  ...TOOLS.map((x, i) => Object.assign({ kind: 'tool', route: 'here', orbit: 24 + i * (360 / TOOLS.length) }, x)),
  ...SPIDER_NODES.map((s) => Object.assign({ kind: 'spider' }, s)),
];
const NODE_BY_ID = new Map(ALL_NODES.map((n) => [n.id, n]));
// Paths go both ways; each pair is drawn once.
const ADJ = new Map(ALL_NODES.map((n) => [n.id, new Set()]));
const EDGES = [];
ALL_NODES.forEach((n) => n.links.forEach((m) => {
  if (!NODE_BY_ID.has(m) || ADJ.get(n.id).has(m)) return;
  ADJ.get(n.id).add(m);
  ADJ.get(m).add(n.id);
  EDGES.push([n.id, m]);
}));
const LAYER_OF = { desk: 'desks', room: 'rooms', tool: 'tools', spider: 'spider' };
ROOMS.forEach((r) => URL_TO_DESK.set(trimSlash(new URL(r.url, location.href).href), r.id));   // rooms remember when they were opened, too
// What Spider may share with this page: a state word, a step number, where the next step goes, and when;
// in a swarm (Spider 6.1), how many of its tasks are working, waiting for you and finished.
const LIVE_STATES = ['idle', 'thinking', 'research', 'browser', 'desktop', 'python', 'tools', 'waiting', 'paused', 'done', 'error', 'loop'];
const LIVE_ROUTES = ['browser', 'windows', 'clicker', 'python', 'tools', 'ai', 'you'];
const LIVE_WORDS = { idle: 'Idle', thinking: 'Thinking', research: 'Researching', browser: 'Working in the browser', desktop: 'Working in Windows', python: 'Running Python', tools: 'Using its tools', waiting: 'Waiting for you', paused: 'Paused', done: 'Done', error: 'Stopped with an error', loop: 'Repeating a loop' };
const LIVE_ROUTE_WORDS = { browser: 'the browser', windows: 'Windows', clicker: 'the paired Clicker', python: 'Python', tools: 'its tools', ai: 'an AI chat', you: 'you: a question, and nothing runs' };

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
const LAYER_DEFAULTS = { rooms: true, tools: true, spider: true, paths: true };
const prefs = Object.assign(
  { visits: 0, last: null, home: null, seen: [], orbitDone: false, labels: true, opened: {}, spunDay: '', spunToday: 0, layers: {} },
  load(PREFS_KEY, {}) || {}
);
prefs.layers = Object.assign({}, LAYER_DEFAULTS, prefs.layers && typeof prefs.layers === 'object' ? prefs.layers : {});
Object.keys(prefs.layers).forEach((k) => { if (!(k in LAYER_DEFAULTS) || typeof prefs.layers[k] !== 'boolean') delete prefs.layers[k]; });
prefs.layers = Object.assign({}, LAYER_DEFAULTS, prefs.layers);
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
function toast(text, ms = 2800, action = null) {
  const el = $('#toast');
  el.textContent = text;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-action';
    b.textContent = action.label;
    b.addEventListener('click', () => { clearTimeout(toastTimer); el.hidden = true; action.run(); });
    el.append(b);
  }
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
// Spider's coarse live state (Rev L). null: Spider never said; false: Spider says sharing is off.
let liveShared = null;
let spiderLive = null;
let liveSample = false;          // a sample from the developer bay, never shown as Spider's own
let spiderSeenAt = 0;            // when Spider's bridge last said anything
let spiderMsgs = 0;
let bridgeCheckedAt = 0;
let livePulse = 0;               // when the live state last changed: a ring on the Spider marker
const phoneLike = window.matchMedia('(hover: none) and (pointer: coarse)');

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
  if (typeof renderAtlasState === 'function') renderAtlasState();
  if (selectedId === 'spin') renderInspector();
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
  const odo = $('#fun-odometer');
  if (odo) odo.textContent = whole >= 1 ? `Spin odometer: ${whole.toLocaleString()} turn${whole === 1 ? '' : 's'} today, ${Math.round(t * 360).toLocaleString()}° in all.` : 'Spin odometer: no spin yet today.';
}

// ------------------------------------------------------------------ Spider handshake (honest: says linked only when Spider answers)
function renderBridgeStatus() {
  renderLive();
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
  bridgeCheckedAt = Date.now();
  if (linked) { post('hello'); renderBridgeStatus(); return; }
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

// Only a well-formed coarse state is kept: a known state word, a step number, a known route, a time.
// No captions or addresses, even if a newer Spider sent them. The task and the next step only when
// Spider's owner allowed them too (Spider 6.0: Settings → Connected apps → Also show the task and
// next step on the SPHERE website, and Spider's bridge says details: true): one line of plain text
// each, at most 120 characters, shown as text.
const liveWords = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
function cleanLive(v, details = false) {
  if (!v || typeof v !== 'object') return null;
  const step = Number(v.step);
  const at = Number(v.at);
  const out = {
    state: LIVE_STATES.includes(v.state) ? v.state : 'idle',
    step: Number.isFinite(step) ? clamp(Math.floor(step), 0, 999) : 0,
    route: LIVE_ROUTES.includes(v.route) ? v.route : '',
    at: Number.isFinite(at) && at > 0 ? Math.min(at, Date.now()) : Date.now(),
  };
  if (details === true) {
    const task = liveWords(v.task), next = liveWords(v.next);
    if (task) out.task = task;
    if (next) out.next = next;
  }
  // Spider 6.1, a swarm: four whole numbers and nothing else (at most 99 tasks; the parts never add up to more than the total)
  const sw = v.swarm && typeof v.swarm === 'object' ? v.swarm : null;
  const whole = (x) => { const n = Number(x); return Number.isFinite(n) ? clamp(Math.floor(n), 0, 99) : 0; };
  const total = sw ? whole(sw.total) : 0;
  if (total > 0) {
    const done = Math.min(total, whole(sw.done));
    const waiting = Math.min(total - done, whole(sw.waiting));
    const working = Math.min(total - done - waiting, whole(sw.working));
    out.swarm = { working, waiting, done, total };
  }
  return out;
}
// A swarm in words: "2 working, 1 waiting for you, 1 finished".
const swarmWords = (s) => `${s.working} working, ${s.waiting} waiting for you, ${s.done} finished`;
let realLive = { raw: null, sharing: null, details: false };   // what Spider itself last said
function applyLive(raw, sharing, sample = false, details = false) {
  const next = sharing === false ? null : cleanLive(raw, details === true && !sample);
  const was = spiderLive ? `${spiderLive.state}.${spiderLive.step}` : '';
  liveSample = sample && !!next;
  liveShared = sample ? true : sharing === false ? false : sharing === true || next ? true : null;
  spiderLive = next;
  if ((next ? `${next.state}.${next.step}` : '') !== was) livePulse = performance.now();
  renderLiveDetails();
  renderBridgeStatus();
  wake();
}

// ------------------------------------------------------------------ Spider's buttons (Spider 6.0)
// Stop, Pause, Resume and "What's it doing?", shown only when Spider says its owner allows them
// (Spider: Settings → Remote control). Spider checks every press against its own settings again
// and answers in one line; this page never learns the task, the page or anything typed.
let commandsOn = false, lastReply = '', cmdSeq = 0;
function showCommands(on) {
  commandsOn = !!on;
  const box = $('#spider-remote');
  if (box) box.hidden = !commandsOn;
}
function sendCommand(cmd) {
  const command = String(cmd || '').slice(0, 40);
  const id = `c${++cmdSeq}`;
  const out = $('#spider-reply');
  if (out) out.textContent = `Sent “${command}” to Spider…`;
  window.postMessage({ channel: CH, from: 'site', type: 'command', command, id }, location.origin);
  return id;
}
$$('[data-spider-cmd]').forEach((b) => b.addEventListener('click', () => sendCommand(b.dataset.spiderCmd)));

window.addEventListener('message', (e) => {
  const m = e.data;
  if (e.source !== window || !m || m.channel !== CH || m.from !== 'spider') return;
  spiderSeenAt = Date.now();
  spiderMsgs += 1;
  if (m.type === 'ready') { post('hello'); return; }
  if ('commands' in m) showCommands(m.commands === true);
  if (m.type === 'reply') {
    lastReply = String(m.text || '').slice(0, 600);
    const out = $('#spider-reply');
    if (out) out.textContent = lastReply;
    return;
  }
  if (m.type === 'state' || m.type === 'live') {
    const first = !linked;
    linked = true;
    bridgeChecking = false;
    spiderVersion = typeof m.version === 'string' ? m.version.slice(0, 20) : spiderVersion;
    clearTimeout(handshakeTimer);
    if (m.type === 'live' || 'live' in m) {
      realLive = { raw: m.live, sharing: typeof m.sharing === 'boolean' ? m.sharing : null, details: m.details === true };
      if (!liveSample) applyLive(realLive.raw, realLive.sharing, false, realLive.details);
    }
    renderBridgeStatus();
    if (m.type === 'state' && !applySpin(m.state) && first) post('set', spin);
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
  // Night is the Living Network: deep space, electric blue, violet haze, gold for what you picked.
  dark: {
    ink: '238, 243, 255', plate: 'rgba(7, 11, 30, 0.88)', balloon: '#0a1024', keyInk: '#eef3ff', keyInkOn: '#0a1024',
    labelInk: '#dbe4fb', labelHot: '#ffffff', accent: '#e7c35e', orbit: '59, 201, 219', atmo: '77, 171, 247', haze: '151, 117, 250',
    path: '151, 117, 250', pathHot: '231, 195, 94', glow: true,
    face: ['rgba(26, 38, 96, 0.62)', 'rgba(5, 8, 24, 0.95)'], lcd: 'rgba(4, 7, 22, 0.93)', lcdInk: '#eef3ff',
    body: ['#3166b8', '#172e6e', '#070c26'], stars: true, limb: 0.55, grid: [0.1, 0.075], hidden: 0.1, ringBack: 0.13, ring: 0.55, tick: [0.8, 0.5], axis: 0.28,
  },
  light: {
    ink: '18, 53, 91', plate: 'rgba(244, 247, 251, 0.92)', balloon: '#ffffff', keyInk: '#12355b', keyInkOn: '#ffffff',
    labelInk: '#12355b', labelHot: '#06182b', accent: '#9a6a00', orbit: '12, 133, 153', atmo: '18, 53, 91', haze: '112, 72, 232',
    path: '112, 72, 232', pathHot: '154, 106, 0', glow: false,
    face: ['rgba(255, 255, 255, 0.96)', 'rgba(225, 233, 243, 0.98)'], lcd: 'rgba(255, 255, 255, 0.97)', lcdInk: '#12355b',
    body: ['#ffffff', '#eef3f9', '#d5e0ec'], stars: false, limb: 0.72, grid: [0.12, 0.09], hidden: 0.17, ringBack: 0.18, ring: 0.7, tick: [0.85, 0.55], axis: 0.4,
  },
};
let theme = root.dataset.theme === 'light' ? 'light' : 'dark';   // set before paint by the script in <head>
let PAL = PALETTES[theme];
const deskColor = {};
const kindColor = {};
function readDeskColors() {
  const cs = getComputedStyle(root);
  const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
  DESKS.forEach((d) => { deskColor[d.id] = v(`--t${d.key}`, '#e8eff4'); });
  kindColor.room = v('--k-room', '#9775fa');
  kindColor.away = v('--k-away', '#e599f7');
  kindColor.tool = v('--k-tool', '#3bc9db');
  kindColor.block = v('--k-block', '#868e96');
  ['idle', 'thinking', 'research', 'browser', 'desktop', 'python', 'tools', 'waiting', 'paused', 'done', 'error', 'loop', 'linked', 'off', 'checking']
    .forEach((s) => { kindColor[`st-${s}`] = v(`--st-${s}`, '#4dabf7'); });
}
// The colour a marker is drawn in: desks keep their temper colour, Spider wears its state.
function nodeColor(n) {
  if (n.kind === 'desk') return deskColor[n.id];
  if (n.kind === 'room') return n.route === 'away' ? kindColor.away : kindColor.room;
  if (n.kind === 'tool') return kindColor.tool;
  if (n.id === 'spider') return kindColor[`st-${spiderStateKey()}`];
  return kindColor.block;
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
  if (meta) meta.setAttribute('content', theme === 'light' ? '#f4f7fb' : '#070b1d');
  readDeskColors();
  wake();
}
function toggleTheme() {
  applyTheme(theme === 'light' ? 'dark' : 'light', true);
  toast(theme === 'light' ? 'Daylight Ops on.' : 'Night ops on.');
}
$('#theme-toggle').addEventListener('click', toggleTheme);
// Back to automatic: forget the choice, so Daylight Ops follows the device's own light or dark setting again.
function followDeviceTheme() {
  try { localStorage.removeItem(THEME_KEY); } catch (e) { /* private mode */ }
  applyTheme(lightQuery.matches ? 'light' : 'dark', false);
  toast('Daylight Ops now follows this device’s setting.');
}
lightQuery.addEventListener?.('change', (e) => { if (!storedTheme()) applyTheme(e.matches ? 'light' : 'dark', false); });
window.addEventListener('storage', (e) => {
  if (e.key === THEME_KEY && (e.newValue === 'light' || e.newValue === 'dark')) applyTheme(e.newValue, false);
  if (e.key === THEME_KEY && e.newValue === null) applyTheme(lightQuery.matches ? 'light' : 'dark', false);
  if (e.key === CALM_KEY && e.newValue != null) { calm = e.newValue === '1' || e.newValue === 'true'; renderCalm(); wake(); }
});

// ------------------------------------------------------------------ sphere geometry
const canvas = $('#globe');
const ctx = canvas.getContext('2d');
const RING_K = 1.36;      // graduated ring radius, in sphere radii
const SHOW_RING_NUMERALS = false;   // Rev F: the watch's hour batons own the edge of the dial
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
// One inclined construction orbit (drawn as a chain line). The tools ride on it as satellites.
const TILT = { cx: Math.cos(0.46), sx: Math.sin(0.46), cz: Math.cos(-0.32), sz: Math.sin(-0.32) };
function orbitPoint(deg, k = ORBIT_K) {
  const r = deg * DEG;
  const x0 = Math.cos(r) * k, z0 = Math.sin(r) * k;
  const y1 = -z0 * TILT.sx, z1 = z0 * TILT.cx;
  return [x0 * TILT.cz - y1 * TILT.sz, x0 * TILT.sz + y1 * TILT.cz, z1];
}
const ORBIT = [];
for (let a = 0; a <= 360; a += 3) ORBIT.push(orbitPoint(a));
const AXIS = [[0, -1.24, 0], [0, 1.24, 0]];
// Every marker, with its place: desks, rooms and Spider on the surface, tools on the orbit.
const NODES = ALL_NODES.map((n) => Object.assign(n, { p: n.kind === 'tool' ? orbitPoint(n.orbit) : P(n.lat, n.lon) }));
// Paths follow a great circle, lifted off the surface in the middle like a flight path.
const vlen = (v) => Math.hypot(v[0], v[1], v[2]);
const EDGE_PTS = EDGES.map(([a, b]) => {
  const A = NODE_BY_ID.get(a).p, B = NODE_BY_ID.get(b).p;
  const la = vlen(A), lb = vlen(B);
  const ua = A.map((x) => x / la), ub = B.map((x) => x / lb);
  const dot = clamp(ua[0] * ub[0] + ua[1] * ub[1] + ua[2] * ub[2], -1, 1);
  const om = Math.acos(dot), so = Math.sin(om);
  const steps = Math.max(8, Math.round(om / (6 * DEG)));
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const wa = so < 1e-4 ? 1 - s : Math.sin((1 - s) * om) / so, wb = so < 1e-4 ? s : Math.sin(s * om) / so;
    const r = la + (lb - la) * s + 0.015 + 0.07 * Math.sin(Math.PI * s) * Math.min(1, om / 0.8);
    pts.push([(ua[0] * wa + ub[0] * wb) * r, (ua[1] * wa + ub[1] * wb) * r, (ua[2] * wa + ub[2] * wb) * r]);
  }
  return { a, b, pts };
});
function nodeShown(n) { return n.kind === 'desk' || prefs.layers[LAYER_OF[n.kind]] !== false; }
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

// '#rrggbb' (or '#rgb') with an alpha, for glows and pulses.
function hexA(color, a) {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color || '');
  if (!m) return color;
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return `rgba(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)}, ${a.toFixed(3)})`;
}

// A name on a small plate beside a marker, kept inside the canvas.
function drawPlateLabel(text, x, y, gap, right, hot) {
  const labelSize = Math.max(12, Math.round(14 * sf));
  ctx.font = `700 ${labelSize}px "Atkinson Hyperlegible", system-ui, sans-serif`;
  const tw = ctx.measureText(text).width;
  const pad = 5 * sf;
  let lx = right ? x + gap : x - gap - tw;
  lx = clamp(lx, 4, W - tw - 4);
  ctx.fillStyle = PAL.plate;
  ctx.fillRect(lx - pad, y - labelSize * 0.75, tw + pad * 2, labelSize * 1.5);
  ctx.fillStyle = hot ? PAL.labelHot : PAL.labelInk;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, lx, y + 1);
}

const SPIDER_BUSY = ['thinking', 'research', 'browser', 'desktop', 'python', 'tools', 'loop'];
// The glyph for each kind of marker: a diamond for a room (hollow if it lives on its own host),
// a satellite for a tool, the emblem for Spider and a puzzle block for MILLENNIUM.
function drawGlyph(n, x, y, r, color, now) {
  const edge = theme === 'light' ? '#ffffff' : '#050816';
  ctx.lineJoin = 'round';
  if (n.kind === 'room') {
    ctx.beginPath();
    ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
    ctx.closePath();
    if (n.route === 'away') {
      ctx.fillStyle = PAL.balloon; ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.6, 2 * sf); ctx.stroke();
    } else {
      ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1, 1.2 * sf); ctx.stroke();
    }
  } else if (n.kind === 'tool') {
    const b = r * 0.62;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.2, 1.4 * sf);
    ctx.beginPath();
    ctx.moveTo(x - b - r * 0.25, y); ctx.lineTo(x - b, y);
    ctx.moveTo(x + b, y); ctx.lineTo(x + b + r * 0.25, y);
    ctx.stroke();
    ctx.strokeRect(x - b - r * 1.05, y - r * 0.38, r * 0.8, r * 0.76);
    ctx.strokeRect(x + b + r * 0.25, y - r * 0.38, r * 0.8, r * 0.76);
    ctx.fillStyle = color;
    ctx.fillRect(x - b, y - b, b * 2, b * 2);
    ctx.strokeStyle = edge; ctx.lineWidth = 1;
    ctx.strokeRect(x - b, y - b, b * 2, b * 2);
  } else if (n.id === 'spider') {
    const busy = spiderLive && liveShared && SPIDER_BUSY.includes(spiderLive.state) && motionOK();
    const wig = busy ? Math.sin(now / 140) * 0.18 : 0;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.4, 1.6 * sf);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < 4; k++) {
        const a0 = (-0.75 + k * 0.5 + (k % 2 ? wig : -wig)) * side;
        const kx = x + side * r * 0.3, ky = y + (k - 1.5) * r * 0.2;
        const mx = x + side * r * 0.8, my = ky + Math.sin(a0) * r * 0.25 - r * 0.18;
        const ex = x + side * r * 1.18, ey = ky + (k - 1.5) * r * 0.32 + r * 0.12;
        ctx.moveTo(kx, ky); ctx.quadraticCurveTo(mx, my, ex, ey);
      }
    }
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.08, r * 0.42, r * 0.56, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#e7c35e';
    ctx.beginPath(); ctx.arc(x - r * 0.15, y - r * 0.12, Math.max(1.2, r * 0.1), 0, TAU); ctx.arc(x + r * 0.15, y - r * 0.12, Math.max(1.2, r * 0.1), 0, TAU); ctx.fill();
  } else {
    const s = r * 0.8;
    ctx.beginPath();
    ctx.moveTo(x - s, y - s); ctx.lineTo(x - s * 0.3, y - s);
    ctx.arc(x, y - s, s * 0.3, Math.PI, 0);
    ctx.lineTo(x + s, y - s); ctx.lineTo(x + s, y + s); ctx.lineTo(x - s, y + s);
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.stroke();
  }
  ctx.lineJoin = 'miter';
}

// Rooms, tools and Spider: small glyphs instead of balloons, so the six desks stay first.
function drawMarker(item, now, appear, lw, cx) {
  const { d: n, q, sx, sy } = item;
  const hidden = n.kind === 'tool' ? q[2] < 0 && q[0] * q[0] + q[1] * q[1] < 1 : q[2] < -0.04;
  const selected = n.id === selectedId;
  const hot = selected || n.id === hoverId || n.id === previewId;
  const color = nodeColor(n);
  const big = n.id === 'spider';
  const r = Math.max(big ? 7.5 : 4.6, (big ? 10 : 5.8) * sf) * (hot ? 1.18 : 1);
  ctx.globalAlpha = appear;
  if (hidden) {
    // On the far side: a dashed outline, like the desks
    ctx.setLineDash([2 * sf, 3 * sf]);
    ctx.strokeStyle = color;
    ctx.globalAlpha = appear * (hot ? 0.85 : 0.42);
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(3.5, 4.2 * sf), 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    return;
  }
  item.visible = true;
  item.bx = sx; item.by = sy; item.br = r + 3 * sf;
  if (PAL.glow) {
    const g = ctx.createRadialGradient(sx, sy, r * 0.3, sx, sy, r * 2.7);
    g.addColorStop(0, hexA(color, hot ? 0.5 : 0.3));
    g.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 2.7, 0, TAU);
    ctx.fill();
  }
  if (n.id === 'spider' && motionOK()) {
    // A change in Spider's state sends one ring out; waiting for you keeps a slow gold breath.
    const k = livePulse ? (now - livePulse) / 900 : 1;
    if (k < 1) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = appear * (1 - k);
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 4 + 24 * easeOut(k) * sf, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = appear;
    }
    if (spiderLive && liveShared && (spiderLive.state === 'waiting' || spiderLive.state === 'paused')) {
      ctx.strokeStyle = PAL.accent;
      ctx.globalAlpha = appear * (0.35 + 0.35 * Math.sin(now / 420));
      ctx.lineWidth = lw * 1.4;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 7 * sf, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = appear;
    }
  }
  drawGlyph(n, sx, sy, r, color, now);
  if (selected && lockPulse && motionOK()) {
    const k = (now - lockPulse) / 650;
    if (k < 1) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = appear * (1 - k);
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, r + 4 + 18 * easeOut(k) * sf, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = appear;
    }
  }
  if (hot) {
    const rr = r + 6 * sf;
    ctx.strokeStyle = selected ? PAL.accent : color;
    ctx.lineWidth = lw * 1.3;
    ctx.beginPath();
    ctx.arc(sx, sy, rr, 0, TAU);
    for (let k = 0; k < 4; k++) {
      const ang = k * (TAU / 4) + TAU / 8;
      ctx.moveTo(sx + Math.cos(ang) * rr, sy + Math.sin(ang) * rr);
      ctx.lineTo(sx + Math.cos(ang) * (rr + 5 * sf), sy + Math.sin(ang) * (rr + 5 * sf));
    }
    ctx.stroke();
  }
  if (hot || (big && showLabels && S >= 420)) {
    const right = sx >= cx - 10;
    drawPlateLabel(n.name, sx, sy, r + (hot ? 14 : 8) * sf, right, hot);
  }
  ctx.globalAlpha = 1;
}

// Paths: every connection as a faint violet line, the hovered marker's brighter, the picked
// marker's in gold. Hidden halves are dashed. When a marker is picked, a spark runs out along
// its paths once: the motion follows the event.
let pickedAt = 0;
function drawPaths(now, cx, cy, R, lw) {
  const sel = selectedId, hot = hoverId || previewId;
  const showAll = prefs.layers.paths !== false;
  const bins = { fB: [], fF: [], hB: [], hF: [], sB: [], sF: [] };
  const sparks = [];
  for (const e of EDGE_PTS) {
    const A = NODE_BY_ID.get(e.a), B = NODE_BY_ID.get(e.b);
    if (!nodeShown(A) || !nodeShown(B)) continue;
    const isSel = !!sel && (e.a === sel || e.b === sel);
    const isHot = !isSel && !!hot && (e.a === hot || e.b === hot);
    if (!isSel && !isHot && !showAll) continue;
    const back = isSel ? bins.sB : isHot ? bins.hB : bins.fB;
    const front = isSel ? bins.sF : isHot ? bins.hF : bins.fF;
    const qs = e.pts.map(project);
    let prevHidden = false;
    qs.forEach((q, i) => {
      const hidden = q[2] < 0 && q[0] * q[0] + q[1] * q[1] < 1;
      if (i) (hidden || prevHidden ? back : front).push(qs[i - 1], q);
      prevHidden = hidden;
    });
    if (isSel) sparks.push(e.a === sel ? qs : qs.slice().reverse());
  }
  const run = (segs, style, width, dash) => {
    if (!segs.length) return;
    ctx.beginPath();
    for (let i = 0; i < segs.length; i += 2) {
      ctx.moveTo(cx + segs[i][0] * R, cy - segs[i][1] * R);
      ctx.lineTo(cx + segs[i + 1][0] * R, cy - segs[i + 1][1] * R);
    }
    ctx.setLineDash(dash);
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const dash = [2.5 * sf, 4 * sf];
  const light = theme === 'light';
  run(bins.fB, `rgba(${PAL.path}, ${light ? 0.16 : 0.13})`, lw * 0.9, dash);
  run(bins.fF, `rgba(${PAL.path}, ${light ? 0.36 : 0.4})`, lw, []);
  run(bins.hB, `rgba(${PAL.path}, 0.3)`, lw, dash);
  run(bins.hF, `rgba(${PAL.path}, 0.85)`, lw * 1.35, []);
  run(bins.sB, `rgba(${PAL.pathHot}, 0.42)`, lw * 1.2, dash);
  run(bins.sF, `rgba(${PAL.pathHot}, 0.95)`, lw * 1.8, []);
  ctx.setLineDash([]);
  const k = (now - pickedAt) / 1100;
  if (sparks.length && motionOK() && k >= 0 && k < 1) {
    ctx.fillStyle = PAL.accent;
    for (const qs of sparks) {
      const q = qs[Math.min(qs.length - 1, Math.floor(easeOut(k) * qs.length))];
      if (q[2] < 0 && q[0] * q[0] + q[1] * q[1] < 1) continue;
      ctx.globalAlpha = 1 - k * 0.6;
      ctx.beginPath();
      ctx.arc(cx + q[0] * R, cy - q[1] * R, Math.max(2.2, 3 * sf), 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// The developer bay can draw extra things on the sphere: hit areas and a frame meter.
const debugFlags = { hit: false, fps: false, freeze: false };
let drawMs = 0, fps = 0, fpsCount = 0, fpsSince = 0;
function drawDebug() {
  if (debugFlags.hit) {
    ctx.strokeStyle = 'rgba(255, 107, 107, 0.9)';
    ctx.lineWidth = 1;
    const pad = coarsePointer.matches ? 12 : 5;
    projected.forEach((it) => {
      if (!it.visible) return;
      ctx.beginPath();
      ctx.arc(it.bx, it.by, it.br + pad, 0, TAU);
      ctx.stroke();
    });
  }
  if (debugFlags.fps) {
    const text = `${fps} fps · ${drawMs.toFixed(1)} ms · ${projected.filter((x) => x.visible).length}/${projected.length} markers`;
    ctx.font = '600 12px ui-monospace, Consolas, monospace';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(6, H - 26, w, 20);
    ctx.fillStyle = '#b8f1ff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 12, H - 16);
  }
}

function draw(now) {
  const cx = W / 2, cy = H / 2;
  const R = S * 0.3 * zoom;
  const intro = introStart === null ? 1 : clamp((now - introStart) / 1300, 0, 1);
  const lw = Math.max(1, 1.1 * sf);
  ctx.clearRect(0, 0, W, H);

  drawDialFace(cx, cy);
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

  // Violet haze, then the atmosphere and the body
  if (PAL.glow) {
    const haze = ctx.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.6);
    haze.addColorStop(0, `rgba(${PAL.haze}, 0.16)`);
    haze.addColorStop(1, `rgba(${PAL.haze}, 0)`);
    ctx.fillStyle = haze;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.6, 0, TAU);
    ctx.fill();
  }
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

  drawPaths(now, cx, cy, R, lw);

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
    if (SHOW_RING_NUMERALS && t.major && front && fromIndex > 20 && (!smallDial || t.lon % 60 === 0)) {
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
    const ry = clamp(tip + dirY * (10 * sf + 4 + readSize * 0.62), readSize, H - readSize);
    const plateW = readSize * 2.5, plateH = readSize * 1.2;
    // Seen from below, the front of the ring rises behind the watch's LCD: the reading stays out
    // there rather than showing through it, and comes back as the view tilts back.
    const lcd = lcdRect(cx, cy);
    const top = Math.min(tip, ry - plateH / 2), bottom = Math.max(tip, ry + plateH / 2);
    if (bottom < lcd.y - 2 * sf || top > lcd.y + lcd.h + 2 * sf) {
      ctx.fillStyle = PAL.accent;
      ctx.beginPath();
      ctx.moveTo(cx, tip);
      ctx.lineTo(cx - 6 * sf - 1, tip + dirY * (10 * sf + 2));
      ctx.lineTo(cx + 6 * sf + 1, tip + dirY * (10 * sf + 2));
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = PAL.plate;
      ctx.fillRect(cx - plateW / 2, ry - plateH / 2, plateW, plateH);
      drawDigitsCentered(String(readingDeg()).padStart(3, '0') + '°', cx, ry + 1, readSize, PAL.accent);
    }
  }

  drawLcd(now, cx, cy);

  // Markers: desks as numbered balloons with leader lines, the rest as glyphs; hidden ones dashed
  const balloonR = Math.max(11, 13.5 * sf);
  const keySize = Math.max(13, Math.round(16 * sf));
  const labelSize = Math.max(12, Math.round(14 * sf));
  const labelsOn = showLabels && S >= 420;
  projected = NODES.filter(nodeShown).map((d) => {
    const q = project(d.p);
    return { d, q, sx: cx + q[0] * R, sy: cy - q[1] * R };
  }).sort((u, v) => u.q[2] - v.q[2]);
  const stagger = 0.42 / Math.max(1, projected.length);

  projected.forEach((item, order) => {
    const { d, q, sx, sy } = item;
    const appear = introStart === null ? 1 : clamp((intro - 0.35 - order * stagger) / 0.25, 0, 1);
    item.visible = false;
    if (appear <= 0) return;
    if (d.kind !== 'desk') { drawMarker(item, now, appear, lw, cx); return; }
    const color = deskColor[d.id];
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
  drawHands(cx, cy);
  if (debugFlags.hit || debugFlags.fps) drawDebug();
}

// ------------------------------------------------------------------ the watch: local time, stopwatch and countdown in the dial square
// The face, hands and digital display are drawn on the sphere canvas (hands on top, like a real watch).
// The four corner pushers are buttons. Times come from Date.now(), so a reload or a locked phone
// doesn't lose a running stopwatch or timer.
const WATCH_KEY = 'sphereWatch';
const WATCH_MODES = ['time', 'stopwatch', 'timer'];
const MIN = 60000;
const TIMER_STEPS = [30000, MIN, 2 * MIN, 3 * MIN, 5 * MIN, 10 * MIN, 15 * MIN, 20 * MIN, 25 * MIN, 30 * MIN, 45 * MIN, 60 * MIN, 90 * MIN, 120 * MIN];
const TIMER_MAX = 24 * 60 * MIN;   // a typed timer can run up to a day
const MAX_TIMER_PRESETS = 8;
const presetName = name => typeof name === 'string' ? name.trim().slice(0, 26) : '';

function readTimerPresets(items) {
  const ids = new Set();
  const names = new Set();
  const presets = [];
  if (!Array.isArray(items)) return presets;
  for (const item of items) {
    if (!item || typeof item.id !== 'string' || item.id.length > 44) continue;
    const name = presetName(item.name);
    const ms = item.ms;
    if (!name || !Number.isInteger(ms) || ms < 1000 || ms > TIMER_MAX) continue;
    if (ids.has(item.id) || names.has(name.toLowerCase())) continue;
    ids.add(item.id);
    names.add(name.toLowerCase());
    presets.push({ id: item.id, name, ms });
    if (presets.length === MAX_TIMER_PRESETS) break;
  }
  return presets;
}

function readWatch(w) {
  w = w && typeof w === 'object' ? w : {};
  const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const sw = w.sw || {}, tm = w.tm || {};
  const rawSet = num(tm.set, 0);
  const set = rawSet >= 1000 && rawSet <= TIMER_MAX ? Math.round(rawSet / 1000) * 1000 : 5 * MIN;
  const swStart = num(sw.start, 0);
  const tmEnd = num(tm.end, 0);
  const presets = readTimerPresets(w.presets);
  return {
    mode: WATCH_MODES.includes(w.mode) ? w.mode : 'time',
    sw: {
      running: !!sw.running && swStart > 0,
      start: swStart,
      acc: Math.max(0, num(sw.acc, 0)),
      laps: Array.isArray(sw.laps) ? sw.laps.filter((x) => Number.isFinite(x) && x >= 0).slice(-99) : [],
      lapBase: Math.max(0, Math.floor(num(sw.lapBase, 0))),   // laps dropped off the front of the list (past 99)
      lapPrev: Math.max(0, num(sw.lapPrev, 0)),               // the total at the last dropped lap
    },
    tm: {
      set,
      running: !!tm.running && tmEnd > 0,
      end: tmEnd,
      left: clamp(num(tm.left, set), 0, TIMER_MAX),
      done: !!tm.done,
      label: tm.label === 'Focus' || tm.label === 'Break' ? tm.label : '',
      name: presetName(tm.name),
    },
    sound: w.sound !== false,
    h24: typeof w.h24 === 'boolean' ? w.h24 : null,
    notify: w.notify === true,
    awake: w.awake === true,
    extra: Array.isArray(w.extra) ? w.extra.filter((x) => x && Number.isFinite(x.end) && Number.isFinite(x.set)).slice(0, 6)
      .map((x) => ({ id: String(x.id || Math.random().toString(36).slice(2, 8)), name: String(x.name || '').slice(0, 24), set: x.set, end: x.end, done: !!x.done })) : [],
    recent: Array.isArray(w.recent) ? w.recent.filter((x) => Number.isFinite(x) && x >= 1000 && x <= TIMER_MAX).slice(0, 3) : [],
    presets,
    favorite: presets.some(preset => preset.id === w.favorite) ? w.favorite : '',
    focus: w.focus && w.focus.day === todayKey() ? { day: w.focus.day, n: Math.max(0, Math.floor(num(w.focus.n, 0))) } : { day: todayKey(), n: 0 },
  };
}
const watch = readWatch(load(WATCH_KEY, null));
let watchAngles = { hourDeg: 0, minuteDeg: 0, secondDeg: 0 };
let watchTimer = 0;
let audioCtx = null;
let wakeLock = null;
const baseTitle = document.title;

function saveWatch() { save(WATCH_KEY, watch); }
function swElapsed(now = Date.now()) { return watch.sw.acc + (watch.sw.running ? Math.max(0, now - watch.sw.start) : 0); }
function tmLeft(now = Date.now()) { return watch.tm.running ? Math.max(0, watch.tm.end - now) : watch.tm.left; }
function tmIdle() { return !watch.tm.running && !watch.tm.done && watch.tm.left === watch.tm.set; }

const two = (n) => String(n).padStart(2, '0');
function fmtDur(ms, hundredths) {
  ms = Math.max(0, ms);
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
  let out = h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
  if (hundredths) out += '.' + two(Math.floor(ms / 10) % 100);
  return out;
}
const countdown = (ms) => fmtDur(Math.ceil(ms / 1000) * 1000, false);
function makeTimeFmt() {
  const o = { hour: 'numeric', minute: '2-digit', second: '2-digit' };
  if (typeof watch.h24 === 'boolean') o.hourCycle = watch.h24 ? 'h23' : 'h12';
  return new Intl.DateTimeFormat(undefined, o);
}
let timeFmt = makeTimeFmt();
// Whether the display shows 24-hour time: the choice made here, or this device's own habit.
function clock24() {
  if (typeof watch.h24 === 'boolean') return watch.h24;
  return /h2[34]/.test(new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle || '');
}
const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
function clockParts(d) {
  let main = '', period = '';
  for (const p of timeFmt.formatToParts(d)) {
    if (p.type === 'dayPeriod') period = p.value.trim(); else main += p.value;
  }
  return { main: main.trim(), period };
}

// What the digital display shows right now: a big line, an optional AM/PM, and a small line.
function watchLines(now = Date.now()) {
  if (watch.mode === 'stopwatch') {
    const laps = watch.sw.laps;
    const n = laps.length;
    const sub = n ? `Lap ${watch.sw.lapBase + n}  ${fmtDur(laps[n - 1] - (n > 1 ? laps[n - 2] : watch.sw.lapPrev), true)}` : 'Stopwatch';
    return { main: fmtDur(swElapsed(now), true), period: '', sub };
  }
  if (watch.mode === 'timer') {
    const name = watch.tm.label || watch.tm.name || 'Timer';
    if (watch.tm.done) return { main: 'Time’s up', period: '', sub: `${name} ${countdown(watch.tm.set)}` };
    const left = tmLeft(now);
    const sub = watch.tm.running ? `${name} running` : (left < watch.tm.set ? `${name} paused` : name);
    return { main: countdown(left), period: '', sub };
  }
  const d = new Date(now);
  const c = clockParts(d);
  return { main: c.main, period: c.period, sub: dateFmt.format(d) };
}

// Sound: three short beeps, three times. Browsers only allow it after a tap, so a pusher primes it.
function primeAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audioCtx = audioCtx || new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (e) { audioCtx = null; }
}
function chime() {
  if (!audioCtx || !watch.sound) return;
  try {
    const t0 = audioCtx.currentTime + 0.05;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const at = t0 + i * 1.1 + j * 0.2;
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 1046.5;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.28, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(at);
      osc.stop(at + 0.15);
    }
  } catch (e) { /* no sound, the display still says it */ }
}

// Keep the screen awake while a stopwatch or timer runs, so a phone on the wrist doesn't sleep.
async function syncWakeLock() {
  const want = (watch.sw.running || watch.tm.running || watch.awake || extrasRunning()) && !document.hidden && 'wakeLock' in navigator;
  try {
    if (want && !wakeLock) {
      const lock = await navigator.wakeLock.request('screen');
      wakeLock = lock;
      lock.addEventListener?.('release', () => { if (wakeLock === lock) wakeLock = null; });
    } else if (!want && wakeLock) {
      const lock = wakeLock;
      wakeLock = null;
      await lock.release();
    }
  } catch (e) { wakeLock = null; }
}

function finishTimer(sound) {
  watch.tm.running = false;
  watch.tm.left = 0;
  watch.tm.done = true;
  saveWatch();
  if (sound) chime();
  navigator.vibrate?.([220, 120, 220, 120, 220]);
  document.title = `Time’s up: ${baseTitle}`;
  const label = watch.tm.label;
  if (watch.mode === 'time') { watch.mode = 'timer'; saveWatch(); }   // show Time's up instead of the clock
  if (sound && label === 'Focus') {
    if (watch.focus.day !== todayKey()) watch.focus = { day: todayKey(), n: 0 };
    watch.focus.n += 1;
    saveWatch();
  }
  if (sound) toast(label === 'Focus' ? 'Focus session done. Take a break?' : label === 'Break' ? 'Break over.' : 'Time’s up.', 5000);
  if (sound) { notifyDone(label); ringOn(); }
  announce(label === 'Focus' ? 'Focus session done. Time for a break.' : 'Timer done. Time’s up.');
  renderWatch();
  syncWakeLock();
}
// With "Alert in other tabs" on, a finished timer also shows a system notification while you're elsewhere.
function notifyDone(label) {
  if (!watch.notify || !document.hidden || typeof Notification !== 'function' || Notification.permission !== 'granted') return;
  try {
    new Notification(label === 'Focus' ? 'Focus session done' : label === 'Break' ? 'Break over' : 'Time’s up', {
      body: `Your ${countdown(watch.tm.set)} ${(label || 'timer').toLowerCase()} on SPHERE is done.`,
      tag: 'sphere-timer',
      icon: 'icon-192.png',
    });
  } catch (e) { /* some browsers only notify from an installed app */ }
}
// A finished timer keeps chiming every 5 seconds until you touch the page or press a key, for up to a minute.
let ringTimer = 0;
function ringOn() {
  ringOff();
  const started = Date.now();
  ringTimer = setInterval(() => {
    if (!watch.tm.done || Date.now() - started > 60000) ringOff(); else chime();
  }, 5000);
}
function ringOff() { clearInterval(ringTimer); ringTimer = 0; }
['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => { if (ringTimer) ringOff(); }, true));
// More timers: a few named ones that run beside the main timer, each with its own end.
function extrasRunning() { return watch.extra.some((x) => !x.done); }
function checkExtras(sound = true) {
  const now = Date.now();
  let changed = false;
  watch.extra.forEach((x) => {
    if (x.done || now < x.end) return;
    x.done = true;
    changed = true;
    if (!sound) return;
    chime();
    const name = x.name || `${countdown(x.set)} timer`;
    toast(`${name}: time’s up.`, 6000);
    announce(`${name}: time’s up.`);
    if (watch.notify && document.hidden && typeof Notification === 'function' && Notification.permission === 'granted') {
      try { new Notification(`${name}: time’s up`, { tag: `sphere-${x.id}`, icon: 'icon-192.png' }); } catch (e) { /* ok */ }
    }
  });
  if (changed) { saveWatch(); renderWatch(); syncWakeLock(); }
}
function renderExtras(now = Date.now()) {
  const list = $('#extra-list');
  list.hidden = !watch.extra.length;
  const key = watch.extra.map((x) => `${x.id}:${x.done}`).join(',');
  if (list.dataset.key !== key) {
    list.dataset.key = key;
    list.replaceChildren(...watch.extra.map((x) => {
      const li = document.createElement('li');
      li.className = 'extra' + (x.done ? ' is-done' : '');
      li.dataset.id = x.id;
      const name = document.createElement('span');
      name.className = 'x-name';
      name.textContent = x.name || `${countdown(x.set)} timer`;
      const left = document.createElement('span');
      left.className = 'x-left';
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'btn btn-text';
      rm.dataset.remove = x.id;
      rm.textContent = x.done ? 'Clear' : 'Cancel';
      rm.setAttribute('aria-label', `${x.done ? 'Clear' : 'Cancel'} ${name.textContent}`);
      li.append(name, left, rm);
      return li;
    }));
  }
  $$('.extra', list).forEach((li) => {
    const x = watch.extra.find((e) => e.id === li.dataset.id);
    if (x) li.querySelector('.x-left').textContent = x.done ? 'Time’s up' : countdown(Math.max(0, x.end - now));
  });
}
function checkTimer(sound = true) {
  if (watch.tm.running && Date.now() >= watch.tm.end) finishTimer(sound);
}
function clearDone() {
  if (!watch.tm.done) return;
  watch.tm.done = false;
  document.title = baseTitle;
}
// A running timer shows its countdown in the tab title, so it can be read from another tab.
function updateTitle(now = Date.now()) {
  if (watch.tm.done) return;
  const t = watch.tm.running ? `${countdown(tmLeft(now))} left · ${baseTitle}`
    : watch.sw.running ? `Stopwatch ${fmtDur(swElapsed(now), false)} · ${baseTitle}` : baseTitle;
  if (document.title !== t) document.title = t;
  renderMastWatch(now);
}
// Scrolled away from the dial, the masthead shows the running stopwatch or timer; a tap brings the watch back.
function renderMastWatch(now = Date.now()) {
  const btn = $('#mast-watch');
  const timerFirst = watch.tm.running && (watch.mode !== 'stopwatch' || !watch.sw.running);
  const show = !onScreen && (watch.tm.running || watch.sw.running || watch.tm.done);
  btn.hidden = !show;
  if (!show) return;
  const text = watch.tm.done ? 'Time’s up' : timerFirst ? countdown(tmLeft(now)) : fmtDur(swElapsed(now), false);
  const what = watch.tm.done ? 'Timer done' : timerFirst ? `${watch.tm.label || 'Timer'}, ${text} left` : `Stopwatch at ${text}`;
  if ($('#mast-watch-text').textContent !== text) $('#mast-watch-text').textContent = text;
  btn.setAttribute('aria-label', `${what}. Back to the watch.`);
}

const ICONS = {
  time: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  stopwatch: '<circle cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M10 3h4M12 3v3.5M18 6.5l1.5-1.5"/>',
  timer: '<path d="M7 3h10M7 21h10M8 3v3.5L12 12l-4 5.5V21M16 3v3.5L12 12l4 5.5V21"/>',
  play: '<path d="M8.5 5.5v13l10-6.5z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 5.5v13M15 5.5v13" stroke-width="3"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor" stroke="none"/>',
  lap: '<path d="M6.5 21V4M6.5 4.5h11l-2.5 4 2.5 4h-11"/>',
  reset: '<path d="M5.5 12a6.5 6.5 0 1 0 2-4.7"/><path d="M4.5 4v4.5H9"/>',
  minus: '<path d="M6 12h12"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
};
const MODE_NAMES = { time: 'Time', stopwatch: 'Stopwatch', timer: 'Timer' };
function setPusher(btn, show, icon, label, opts = {}) {
  btn.hidden = !show;
  if (!show) return;
  if (btn.dataset.icon !== icon) {
    btn.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[icon]}</svg>`;
    btn.dataset.icon = icon;
  }
  btn.setAttribute('aria-label', label);
  btn.dataset.tip = opts.tip || label;
  btn.classList.toggle('is-go', !!opts.go);
  btn.classList.toggle('is-hot', !!opts.hot);
}

const watchEl = $('#watch');
const wMode = $('#watch-mode'), wPrimary = $('#watch-primary'), wSecondary = $('#watch-secondary'), wAdjust = $('#watch-adjust');
const wFavorite = $('#watch-favorite');
function renderWatch() {
  const mode = watch.mode;
  const next = WATCH_MODES[(WATCH_MODES.indexOf(mode) + 1) % WATCH_MODES.length];
  watchEl.dataset.mode = mode;
  const favorite = watch.presets.find(preset => preset.id === watch.favorite);
  wFavorite.hidden = !favorite;
  wFavorite.textContent = favorite?.name || '';
  if (favorite) wFavorite.setAttribute('aria-label', `Start favorite timer ${favorite.name}, ${countdown(favorite.ms)}`);
  setPusher(wMode, true, mode, `Watch mode: ${MODE_NAMES[mode]}. Press for ${MODE_NAMES[next].toLowerCase()}.`, { tip: `${MODE_NAMES[mode]} (next: ${MODE_NAMES[next].toLowerCase()})` });
  if (mode === 'stopwatch') {
    const sw = watch.sw, hasTime = swElapsed() > 0;
    setPusher(wPrimary, true, sw.running ? 'stop' : 'play', sw.running ? 'Stop the stopwatch' : (hasTime ? 'Resume the stopwatch' : 'Start the stopwatch'), { go: !sw.running, hot: sw.running, tip: sw.running ? 'Stop' : (hasTime ? 'Resume' : 'Start') });
    setPusher(wSecondary, sw.running || hasTime, sw.running ? 'lap' : 'reset', sw.running ? 'Record a lap' : 'Reset the stopwatch', { tip: sw.running ? 'Lap' : 'Reset' });
    setPusher(wAdjust, false);
  } else if (mode === 'timer') {
    const tm = watch.tm, idle = tmIdle();
    const primaryIcon = tm.running ? 'pause' : 'play';
    const primaryLabel = tm.done ? 'Start the timer again' : tm.running ? 'Pause the timer' : (idle ? `Start a ${countdown(tm.set)} timer` : 'Resume the timer');
    setPusher(wPrimary, true, primaryIcon, primaryLabel, { go: !tm.running, hot: tm.running, tip: tm.done ? 'Again' : tm.running ? 'Pause' : (idle ? 'Start' : 'Resume') });
    if (idle) {
      setPusher(wSecondary, true, 'minus', 'Shorter timer', { tip: 'Shorter' });
      setPusher(wAdjust, true, 'plus', 'Longer timer', { tip: 'Longer' });
      wSecondary.disabled = tm.set <= TIMER_STEPS[0];
      wAdjust.disabled = tm.set >= TIMER_STEPS[TIMER_STEPS.length - 1];
    } else {
      setPusher(wSecondary, true, 'reset', 'Reset the timer', { tip: 'Reset' });
      setPusher(wAdjust, false);
      wSecondary.disabled = false;
    }
  } else {
    setPusher(wPrimary, false);
    setPusher(wSecondary, false);
    setPusher(wAdjust, false);
  }
  if (mode !== 'timer') { wSecondary.disabled = false; wAdjust.disabled = false; }
  renderWatchPanel();
  updateTitle();
  updateWatchReadout();
  wake();
}
function updateWatchReadout(now = Date.now()) {
  const l = watchLines(now);
  $('#watch-readout').textContent = `${MODE_NAMES[watch.mode]}: ${l.main}${l.period ? ' ' + l.period : ''}, ${l.sub}`;
}

function scheduleWatch() {
  clearTimeout(watchTimer);
  const now = Date.now();
  const fast = watch.mode === 'stopwatch' && watch.sw.running;
  let delay = fast ? 100 : 1000 - (now % 1000) + 8;
  // A running timer also wakes up on its own second marks, so it ends on the dot, not up to a second late.
  if (watch.tm.running) delay = Math.min(delay, ((watch.tm.end - now) % 1000 || 1000) + 4);
  watchTimer = setTimeout(watchTick, Math.max(4, delay));
}
function watchTick() {
  checkTimer();
  checkExtras();
  if (watch.mode === 'timer' && watch.extra.length) renderExtras();
  updateTitle();
  updateWatchReadout();
  if (watch.mode === 'stopwatch') renderLiveLap();
  if (!motionOK()) wake();   // with motion on, the sphere loop already redraws every frame
  scheduleWatch();
}

// Minus and plus step through the presets; from a typed length they go to the nearest preset.
function stepTimer(dir) {
  if (!tmIdle()) return;
  const cur = watch.tm.set;
  const next = dir > 0
    ? (TIMER_STEPS.find((x) => x > cur) ?? TIMER_STEPS[TIMER_STEPS.length - 1])
    : ([...TIMER_STEPS].reverse().find((x) => x < cur) ?? TIMER_STEPS[0]);
  setTimerLength(next);
}
function setTimerLength(ms, label = '') {
  clearDone();
  watch.tm.label = label;
  watch.tm.name = '';
  watch.tm.set = clamp(Math.round(ms / 1000) * 1000, 1000, TIMER_MAX);
  watch.tm.left = watch.tm.set;
  watch.tm.running = false;
  saveWatch();
  renderWatch();
  scheduleWatch();
  syncWakeLock();
}
function startTimerFor(ms, opts = {}) {
  primeAudio();
  ms = clamp(Math.round(ms / 1000) * 1000, 1000, TIMER_MAX);
  clearDone();
  watch.mode = 'timer';
  watch.tm.label = opts.label || '';
  watch.tm.name = presetName(opts.name);
  if (opts.remember && !opts.label) watch.recent = [ms, ...watch.recent.filter((x) => x !== ms)].slice(0, 3);
  watch.tm.set = ms;
  watch.tm.left = ms;
  watch.tm.end = Date.now() + ms;
  watch.tm.running = true;
  saveWatch();
  renderWatch();
  scheduleWatch();
  syncWakeLock();
  announce(`${opts.label || watch.tm.name || 'Timer'} running: ${countdown(ms)}.`);
}
function adjustTimerMinute(direction) {
  primeAudio();
  const tm = watch.tm, now = Date.now();
  const left = tmLeft(now);
  if (direction < 0 && (tm.done || left <= 1000)) return;
  const proposed = left + direction * MIN;
  if (proposed > TIMER_MAX) {
    if (left >= TIMER_MAX) { announce('The timer already has 24 hours remaining.'); return; }
    if (!confirm('The timer can run for up to 24 hours. Set the remaining time to 24 hours?')) return;
  }
  const adjusted = clamp(proposed, 1000, TIMER_MAX);
  if (tm.done) {
    clearDone();
    tm.running = true;
  }
  if (tm.running) tm.end = now + adjusted;
  else tm.left = adjusted;
  saveWatch();
  renderWatch();
  scheduleWatch();
  syncWakeLock();
  announce(`Timer adjusted. ${countdown(tmLeft())} left.`);
}

function setWatchMode(next) {
  if (!WATCH_MODES.includes(next) || watch.mode === next) return false;
  watch.mode = next;
  saveWatch();
  renderWatch();
  scheduleWatch();
  announce(`${MODE_NAMES[next]} mode.`);
  return true;
}
function cycleWatchMode() {
  primeAudio();
  setWatchMode(WATCH_MODES[(WATCH_MODES.indexOf(watch.mode) + 1) % WATCH_MODES.length]);
}
function watchPrimary() {
  primeAudio();
  const now = Date.now();
  if (watch.mode === 'stopwatch') {
    const sw = watch.sw;
    if (sw.running) { sw.acc = swElapsed(now); sw.running = false; announce(`Stopwatch stopped at ${fmtDur(sw.acc, true)}.`); }
    else { sw.start = now; sw.running = true; announce('Stopwatch running.'); }
  } else if (watch.mode === 'timer') {
    const tm = watch.tm;
    if (tm.running) { tm.left = tmLeft(now); tm.running = false; announce(`Timer paused with ${countdown(tm.left)} left.`); }
    else {
      if (tm.done || tm.left <= 0) { clearDone(); tm.left = tm.set; }
      tm.end = now + tm.left;
      tm.running = true;
      announce(`Timer running: ${countdown(tm.left)}.`);
    }
  }
  saveWatch();
  renderWatch();
  scheduleWatch();
  syncWakeLock();
}
function watchSecondary() {
  primeAudio();
  if (watch.mode === 'stopwatch') {
    const sw = watch.sw;
    if (sw.running) {
      sw.laps.push(swElapsed());
      if (sw.laps.length > 99) { sw.lapPrev = sw.laps.shift(); sw.lapBase += 1; }
      announce(`Lap ${sw.lapBase + sw.laps.length}.`);
    } else {
      const was = { acc: sw.acc, laps: sw.laps.slice(), lapBase: sw.lapBase, lapPrev: sw.lapPrev };
      sw.acc = 0; sw.laps = []; sw.lapBase = 0; sw.lapPrev = 0;
      announce('Stopwatch reset.');
      if (was.acc > 0) toast('Stopwatch reset.', 6000, { label: 'Undo', run: () => undoReset(() => { Object.assign(watch.sw, { running: false }, was); }, 'Stopwatch back.') });
    }
  } else if (watch.mode === 'timer') {
    if (tmIdle()) { stepTimer(-1); return; }
    const was = Object.assign({}, watch.tm, { left: tmLeft() });
    clearDone();
    watch.tm.running = false;
    watch.tm.left = watch.tm.set;
    announce(`Timer reset to ${countdown(watch.tm.set)}.`);
    if (!was.done) toast(`Timer reset to ${countdown(watch.tm.set)}.`, 6000, { label: 'Undo', run: () => undoReset(() => {
      if (was.running && was.end > Date.now()) Object.assign(watch.tm, { running: true, end: was.end, left: was.left, label: was.label });
      else Object.assign(watch.tm, { running: false, left: was.left, label: was.label });
    }, 'Timer back.') });
  }
  saveWatch();
  renderWatch();
  scheduleWatch();
  syncWakeLock();
}
function undoReset(restore, said) {
  restore();
  saveWatch();
  renderWatch();
  scheduleWatch();
  syncWakeLock();
  announce(said);
}
wMode.addEventListener('click', cycleWatchMode);
wPrimary.addEventListener('click', watchPrimary);
wSecondary.addEventListener('click', watchSecondary);
wAdjust.addEventListener('click', () => { primeAudio(); stepTimer(1); });

// --- the watch panel under the dial: laps, a typed timer, and the watch's own settings
function lapSplits() {
  const l = watch.sw.laps;
  return l.map((t, i) => t - (i ? l[i - 1] : watch.sw.lapPrev));
}
function renderLaps() {
  const laps = watch.sw.laps;
  $('#laps-wrap').hidden = !laps.length;
  $('#laps-empty').hidden = !!laps.length;
  $('#laps-copy').hidden = !laps.length;
  const body = $('#laps-body');
  const key = laps.join(',');
  if (body.dataset.key === key) { renderLiveLap(); return; }
  body.dataset.key = key;
  const splits = lapSplits();
  let fast = -1, slow = -1;
  if (splits.length >= 3) { fast = splits.indexOf(Math.min(...splits)); slow = splits.indexOf(Math.max(...splits)); }
  const rows = splits.map((split, i) => {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = `Lap ${watch.sw.lapBase + i + 1}`;
    const td = document.createElement('td');
    if (i === fast || i === slow) {
      const tag = document.createElement('span');
      tag.className = `lap-tag ${i === fast ? 'is-fast' : 'is-slow'}`;
      tag.textContent = i === fast ? 'Fastest' : 'Slowest';
      td.append(tag);
    }
    td.append(fmtDur(split, true));
    const total = document.createElement('td');
    total.textContent = fmtDur(laps[i], true);
    tr.append(th, td, total);
    return tr;
  });
  body.replaceChildren(...rows.reverse());
  renderLiveLap();
}
// While the stopwatch runs, the top row is the lap in progress, counting up.
function renderLiveLap() {
  const body = $('#laps-body');
  let live = $('#lap-live');
  const show = watch.mode === 'stopwatch' && watch.sw.running && watch.sw.laps.length > 0;
  if (!show) { live?.remove(); return; }
  if (!live) {
    live = document.createElement('tr');
    live.id = 'lap-live';
    live.className = 'lap-live';
    live.append(document.createElement('th'), document.createElement('td'), document.createElement('td'));
    live.firstChild.scope = 'row';
  }
  if (body.firstChild !== live) body.prepend(live);
  const laps = watch.sw.laps, now = swElapsed();
  live.children[0].textContent = `Lap ${watch.sw.lapBase + laps.length + 1}`;
  live.children[1].textContent = fmtDur(now - laps[laps.length - 1], true);
  live.children[2].textContent = fmtDur(now, true);
}
function lapsText() {
  const laps = watch.sw.laps, splits = lapSplits();
  const d = new Date();
  const at = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hourCycle: clock24() ? 'h23' : 'h12' });
  const lines = [`Stopwatch ${fmtDur(swElapsed(), true)}, ${dateFmt.format(d)} at ${at}`];
  splits.forEach((x, i) => lines.push(`Lap ${watch.sw.lapBase + i + 1}  ${fmtDur(x, true)}  (total ${fmtDur(laps[i], true)})`));
  return lines.join('\n');
}
const durationFields = [
  { input: $('#timer-hours'), label: 'hours', max: 24, factor: 60 * MIN },
  { input: $('#timer-min'), label: 'minutes', max: 1440, factor: MIN },
  { input: $('#timer-sec'), label: 'seconds', max: 59, factor: 1000 },
];
let durationEditing = false;

function readTimerDuration() {
  let ms = 0;
  for (const { input, label, max, factor } of durationFields) {
    const value = input.value === '' ? 0 : input.valueAsNumber;
    if (input.validity.badInput || !Number.isInteger(value) || value < 0 || value > max) {
      return { input, error: `Enter whole ${label} from 0 to ${max}.` };
    }
    ms += value * factor;
  }
  if (ms < 1000 || ms > TIMER_MAX) {
    const field = durationFields.find(({ input }) => Number(input.value) > 0) || durationFields[2];
    return { input: field.input, error: 'Enter a total from 1 second to 24 hours.' };
  }
  return { ms };
}

function renderDurationDraft() {
  const { ms } = readTimerDuration();
  $('#timer-duration-preview').textContent = ms ? `Duration: ${countdown(ms)}` : 'Enter a valid duration.';
  $('#timer-restore').hidden = !durationEditing;
}

function clearDurationError() {
  for (const { input } of durationFields) input.removeAttribute('aria-invalid');
  const error = $('#timer-duration-error');
  error.hidden = true;
  error.textContent = '';
}

function fillTimerFields(ms) {
  const seconds = Math.floor(ms / 1000);
  durationFields[0].input.value = String(Math.floor(seconds / 3600));
  durationFields[1].input.value = String(Math.floor(seconds / 60) % 60);
  durationFields[2].input.value = String(seconds % 60);
}

function restoreTimerFields() {
  fillTimerFields(watch.tm.set);
  durationEditing = false;
  clearDurationError();
  renderDurationDraft();
}

const presetSelect = $('#timer-preset-select');
const presetNameInput = $('#timer-preset-name');
const recentSelect = $('#timer-recent-select');
const activePreset = () => watch.presets.find(preset => preset.id === presetSelect.value);

function addTimerOption(select, value, label) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = label;
  select.append(option);
}

function renderPresetLibrary() {
  const presetKey = JSON.stringify(watch.presets);
  if (presetSelect.dataset.key !== presetKey) {
    const current = presetSelect.value;
    presetSelect.dataset.key = presetKey;
    presetSelect.replaceChildren();
    addTimerOption(presetSelect, '', 'New preset');
    for (const preset of watch.presets) addTimerOption(presetSelect, preset.id, preset.name+' · '+countdown(preset.ms));
    if (watch.presets.some(preset => preset.id === current)) presetSelect.value = current;
  }
  const current = activePreset();
  const fav = $('#timer-preset-favorite');
  fav.setAttribute('aria-pressed', String(!!current && current.id === watch.favorite));
  for (const id of ['timer-preset-load', 'timer-preset-copy', 'timer-preset-start', 'timer-preset-favorite', 'timer-preset-remove']) {
    $('#'+id).disabled = !current;
  }
  $('#timer-preset-load').disabled ||= watch.tm.running;
  $('#timer-preset-save').disabled = watch.tm.running;
  $('#timer-preset-copy').disabled ||= watch.tm.running;
  const key = watch.recent.join(',');
  if (recentSelect.dataset.key !== key) {
    recentSelect.dataset.key = key;
    recentSelect.replaceChildren();
    for (const ms of watch.recent) addTimerOption(recentSelect, String(ms), countdown(ms));
  }
  $('#timer-recent-settings').hidden = !watch.recent.length;
}

function saveNamedTimer(copy) {
  const current = activePreset();
  const name = presetName(presetNameInput.value);
  if (!name) {
    announce('Enter a name for the timer preset.');
    presetNameInput.focus();
    return;
  }
  const duration = readTimerDuration();
  if (!duration.ms) {
    announce(duration.error);
    duration.input.focus();
    return;
  }
  const replacing = current && !copy;
  if (!replacing && watch.presets.length >= MAX_TIMER_PRESETS) {
    toast(`You can keep ${MAX_TIMER_PRESETS} saved timer presets.`);
    return;
  }
  const id = replacing ? current.id : crypto.randomUUID();
  if (watch.presets.some(preset => preset.id !== id && preset.name.toLowerCase() === name.toLowerCase())) {
    announce('Choose a different preset name.');
    presetNameInput.focus();
    return;
  }
  const saved = { id, name, ms: duration.ms };
  if (replacing) watch.presets = watch.presets.map(preset => preset.id === id ? saved : preset);
  else watch.presets.push(saved);
  saveWatch();
  renderWatch();
  presetSelect.value = id;
  renderPresetLibrary();
  toast(`Saved ${name}.`);
}

function startSavedTimer(preset) {
  if (!preset) return;
  const label = preset.name+' · '+countdown(preset.ms);
  const active = watch.tm.running || (!watch.tm.done && !tmIdle());
  if (active && !confirm(`Start ${label} and replace the current timer?`)) return;
  if (!active && preset.ms >= 3 * 60 * MIN && !confirm(`Start the long timer ${label}?`)) return;
  durationEditing = false;
  startTimerFor(preset.ms, { name: preset.name, remember: true });
}

function renderTimerPart() {
  const tm = watch.tm;
  $('#timer-set').hidden = tm.running;
  $('#timer-run').hidden = !(tm.running || tm.done || !tmIdle());
  $('#timer-minus').hidden = tm.done;
  $('#timer-repeat').hidden = !tm.done;
  $('#timer-break').hidden = !(tm.done && tm.label === 'Focus');
  const quick = $('#timer-quick');
  quick.hidden = tm.running;
  const key = watch.recent.join(',');
  if (quick.dataset.key !== key) {
    quick.dataset.key = key;
    $$('[data-recent]', quick).forEach((b) => b.remove());
    watch.recent.forEach((ms) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip chip-small';
      b.dataset.recent = '1';
      b.dataset.quickMs = String(ms);
      b.textContent = countdown(ms);
      b.setAttribute('aria-label', `Start a ${countdown(ms)} timer`);
      quick.append(b);
    });
  }
  const ends = $('#timer-ends');
  const paused = !tm.running && !tm.done && !tmIdle();
  ends.hidden = !tm.running && !paused;
  if (tm.running) {
    const end = new Date(tm.end);
    const time = end.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hourCycle: clock24() ? 'h23' : 'h12' });
    const day = end.toDateString() === new Date().toDateString()
      ? ''
      : ` ${end.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}`;
    ends.textContent = `Ends${day} at ${time}.`;
  } else if (paused) ends.textContent = `Paused with ${countdown(tm.left)} remaining.`;
  renderExtras();
  const fc = $('#focus-count');
  const n = watch.focus.day === todayKey() ? watch.focus.n : 0;
  fc.hidden = !n;
  fc.textContent = n === 1 ? 'One focus session today.' : `${n} focus sessions today.`;
  if (!durationEditing) restoreTimerFields();
  renderPresetLibrary();
}
function renderWatchPanel() {
  const mode = watch.mode;
  $('#wp-laps').hidden = mode !== 'stopwatch';
  $('#wp-timer').hidden = mode !== 'timer';
  if (mode === 'stopwatch') renderLaps();
  if (mode === 'timer') renderTimerPart();
  $('#watch-sound').setAttribute('aria-pressed', String(watch.sound));
  $('#watch-24h').setAttribute('aria-pressed', String(clock24()));
  $('#watch-awake').setAttribute('aria-pressed', String(watch.awake));
  $('#watch-notify').setAttribute('aria-pressed', String(watch.notify && typeof Notification === 'function' && Notification.permission === 'granted'));
}
// Phones with a share sheet share laps and desk links; everything else copies them.
const canShare = () => typeof navigator.share === 'function' && coarsePointer.matches;
function shareOrCopy(data, copied, failText) {
  const copy = () => {
    const fail = () => toast(failText, 6000);
    try { navigator.clipboard.writeText(data.url || data.text).then(() => toast(copied), fail); } catch (e) { fail(); }
  };
  if (!canShare()) { copy(); return; }
  navigator.share(data).catch((e) => { if (!e || e.name !== 'AbortError') copy(); });
}
$('#laps-copy').textContent = canShare() ? 'Share laps' : 'Copy laps';
$('#laps-copy').addEventListener('click', () => {
  const n = watch.sw.laps.length;
  shareOrCopy({ title: 'Laps', text: lapsText() }, n === 1 ? '1 lap copied.' : `${n} laps copied.`, 'Couldn’t copy the laps in this browser.');
});
$('#timer-set').addEventListener('submit', (e) => {
  e.preventDefault();
  if (watch.tm.running) return;
  clearDurationError();
  const result = readTimerDuration();
  if (result.error) {
    const error = $('#timer-duration-error');
    result.input.setAttribute('aria-invalid', 'true');
    error.textContent = result.error;
    error.hidden = false;
    result.input.focus();
    return;
  }
  durationEditing = false;
  if (e.submitter?.id === 'timer-start') {
    startTimerFor(result.ms, { remember: true });
    wPrimary.focus({ preventScroll: true });
  } else {
    setTimerLength(result.ms);
    announce(`Timer set to ${countdown(result.ms)}.`);
  }
});
for (const { input } of durationFields) input.addEventListener('input', () => {
  durationEditing = true;
  clearDurationError();
  renderDurationDraft();
});
$('#timer-restore').addEventListener('click', () => {
  restoreTimerFields();
  durationFields[0].input.focus();
});
presetSelect.addEventListener('change', () => {
  presetNameInput.value = activePreset()?.name || '';
  renderPresetLibrary();
});
$('#timer-preset-load').addEventListener('click', () => {
  const preset = activePreset();
  if (!preset || watch.tm.running) return;
  fillTimerFields(preset.ms);
  durationEditing = true;
  clearDurationError();
  renderDurationDraft();
  durationFields[0].input.focus();
});
$('#timer-preset-save').addEventListener('click', () => saveNamedTimer(false));
$('#timer-preset-copy').addEventListener('click', () => saveNamedTimer(true));
$('#timer-preset-start').addEventListener('click', () => startSavedTimer(activePreset()));
$('#timer-preset-favorite').addEventListener('click', () => {
  const preset = activePreset();
  if (!preset) return;
  watch.favorite = watch.favorite === preset.id ? '' : preset.id;
  saveWatch();
  renderWatch();
});
$('#timer-preset-remove').addEventListener('click', () => {
  const preset = activePreset();
  if (!preset) return;
  watch.presets = watch.presets.filter(item => item.id !== preset.id);
  if (watch.favorite === preset.id) watch.favorite = '';
  presetNameInput.value = '';
  saveWatch();
  renderWatch();
  presetSelect.focus();
});
$('#timer-recent-remove').addEventListener('click', () => {
  const selected = Number(recentSelect.value);
  watch.recent = watch.recent.filter(ms => ms !== selected);
  saveWatch();
  renderWatch();
});
wFavorite.addEventListener('click', () => startSavedTimer(watch.presets.find(preset => preset.id === watch.favorite)));
$('#timer-plus').addEventListener('click', () => adjustTimerMinute(1));
$('#timer-minus').addEventListener('click', () => adjustTimerMinute(-1));
$('#timer-repeat').addEventListener('click', () => {
  const { set, label, name } = watch.tm;
  startTimerFor(set, { label, name });
  wPrimary.focus({ preventScroll: true });
});
$('#extra-form').addEventListener('submit', (e) => {
  e.preventDefault();
  primeAudio();
  const min = Math.floor(Number($('#extra-min').value) || 0);
  if (min < 1 || min > 1440) { toast('Type 1 to 1440 minutes.'); $('#extra-min').focus(); return; }
  if (watch.extra.filter((x) => !x.done).length >= 5) { toast('Five extra timers at once is the limit.'); return; }
  const name = $('#extra-name').value.trim().slice(0, 24);
  watch.extra = watch.extra.filter((x) => !x.done).concat({ id: Math.random().toString(36).slice(2, 8), name, set: min * MIN, end: Date.now() + min * MIN, done: false });
  $('#extra-name').value = '';
  saveWatch();
  renderWatch();
  syncWakeLock();
  announce(`${name || 'Timer'} running: ${countdown(min * MIN)}.`);
});
$('#extra-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-remove]');
  if (!b) return;
  watch.extra = watch.extra.filter((x) => x.id !== b.dataset.remove);
  saveWatch();
  renderWatch();
  syncWakeLock();
});
$('#timer-break').addEventListener('click', () => startTimerFor(5 * MIN, { label: 'Break' }));
$('#timer-quick').addEventListener('click', (e) => {
  const b = e.target.closest('[data-quick-ms]');
  if (!b) return;
  startTimerFor(Number(b.dataset.quickMs), { label: b.dataset.quickLabel || '' });
});
const awakeBtn = $('#watch-awake');
awakeBtn.hidden = !('wakeLock' in navigator);
awakeBtn.addEventListener('click', () => {
  watch.awake = !watch.awake;
  saveWatch();
  renderWatchPanel();
  syncWakeLock();
  toast(watch.awake ? 'The screen stays on while SPHERE is open.' : 'The screen can sleep again.');
});
// Alerts while you're in another tab: only where the browser can show them (not iPhone Safari tabs).
const notifyBtn = $('#watch-notify');
notifyBtn.hidden = typeof Notification !== 'function' || /iPhone|iPad|iPod/.test(navigator.userAgent || '');
notifyBtn.addEventListener('click', async () => {
  if (watch.notify) { watch.notify = false; saveWatch(); renderWatchPanel(); toast('Timer alerts off.'); return; }
  let perm = Notification.permission;
  if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; } }
  watch.notify = perm === 'granted';
  saveWatch();
  renderWatchPanel();
  toast(watch.notify ? 'You’ll get an alert when a timer ends while you’re in another tab.' : 'This browser blocked alerts for SPHERE. You can allow them in its site settings.', 5000);
});
$('#watch-sound').addEventListener('click', () => {
  watch.sound = !watch.sound;
  saveWatch();
  if (watch.sound) primeAudio();
  renderWatchPanel();
  toast(watch.sound ? 'Watch sound on.' : 'Watch sound off. The display still says when time’s up.');
});
$('#watch-24h').addEventListener('click', () => {
  watch.h24 = !clock24();
  timeFmt = makeTimeFmt();
  saveWatch();
  renderWatch();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { checkTimer(); renderWatch(); scheduleWatch(); }
  syncWakeLock();
});
// Another tab changed something: take its copy, so neither tab overwrites the other's stopwatch or timer.
window.addEventListener('storage', (e) => {
  if (e.key !== WATCH_KEY || e.newValue == null) return;
  let v = null;
  try { v = JSON.parse(e.newValue); } catch (err) { return; }
  Object.assign(watch, readWatch(v));
  timeFmt = makeTimeFmt();
  if (!watch.tm.done && document.title.startsWith('Time’s up')) document.title = baseTitle;
  renderWatch();
  scheduleWatch();
  syncWakeLock();
});

// --- drawing the watch on the canvas

// The face goes behind everything: a round dial with a minute track, twelve batons and a wordmark.
function drawDialFace(cx, cy) {
  const fr = S * 0.5;
  const face = ctx.createRadialGradient(cx, cy - fr * 0.25, fr * 0.1, cx, cy, fr);
  face.addColorStop(0, PAL.face[0]);
  face.addColorStop(1, PAL.face[1]);
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(cx, cy, fr, 0, TAU);
  ctx.fill();
  const lw = Math.max(1, 1.1 * sf);
  ctx.lineWidth = lw;
  ctx.strokeStyle = ink(0.3);
  ctx.beginPath();
  ctx.arc(cx, cy, fr - lw, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = ink(0.12);
  ctx.beginPath();
  ctx.arc(cx, cy, fr * 0.905, 0, TAU);
  ctx.stroke();
  // Minute track
  ctx.strokeStyle = ink(0.42);
  ctx.lineWidth = Math.max(1, 0.9 * sf);
  ctx.beginPath();
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) continue;
    const a = (i / 60) * TAU, sa = Math.sin(a), ca = Math.cos(a);
    ctx.moveTo(cx + sa * fr * 0.915, cy - ca * fr * 0.915);
    ctx.lineTo(cx + sa * fr * 0.955, cy - ca * fr * 0.955);
  }
  ctx.stroke();
  // Hour batons (twelve gets two thin straw batons, like a watch's top marker)
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU, sa = Math.sin(a), ca = Math.cos(a);
    if (i === 0) {
      ctx.strokeStyle = PAL.accent;
      ctx.lineWidth = Math.max(2, 3 * sf);
      for (const off of [-0.022, 0.022]) {
        ctx.beginPath();
        ctx.moveTo(cx + off * S, cy - fr * 0.88);
        ctx.lineTo(cx + off * S, cy - fr * 0.96);
        ctx.stroke();
      }
      continue;
    }
    const r1 = fr * (i % 3 === 0 ? 0.8 : 0.84);
    ctx.strokeStyle = ink(theme === 'light' ? 0.85 : 0.8);
    ctx.lineWidth = Math.max(2.5, (i % 3 === 0 ? 5 : 3.6) * sf);
    ctx.beginPath();
    ctx.moveTo(cx + sa * r1, cy - ca * r1);
    ctx.lineTo(cx + sa * fr * 0.955, cy - ca * fr * 0.955);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // Wordmark above six
  const wm = Math.max(10, Math.round(S * 0.034));
  ctx.font = `800 ${wm}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink(0.45);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(wm * 0.18).toFixed(1)}px`;
  ctx.fillText('SPHERE', cx, cy + fr * 0.74);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  drawTimerRing(cx, cy, fr);
}
// A running or paused timer draws its time left as a ring on the bezel, from twelve o'clock round.
let timerRing = 0;
function drawTimerRing(cx, cy, fr) {
  const tm = watch.tm;
  timerRing = 0;
  if (tm.done || !(tm.running || !tmIdle())) return;
  const left = tmLeft();
  const frac = clamp(left / Math.max(tm.set, left, 1), 0, 1);
  if (frac <= 0) return;
  timerRing = frac;
  ctx.save();
  ctx.lineWidth = Math.max(2.5, fr * 0.03);
  ctx.lineCap = 'round';
  ctx.strokeStyle = tm.running ? PAL.accent : ink(0.5);
  ctx.beginPath();
  ctx.arc(cx, cy, fr * 0.975, -Math.PI / 2, -Math.PI / 2 + frac * TAU);
  ctx.stroke();
  ctx.restore();
}

function lcdAdvance(ch, size) {
  return /[0-9]/.test(ch) ? size * 0.5 : ch === ':' || ch === '.' ? size * 0.24 : ctx.measureText(ch).width;
}

// Fixed-width digits keep the display steady as the numbers change.
function drawFixedText(text, left, y, size, color) {
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let px = left;
  for (const ch of text) {
    const w = lcdAdvance(ch, size);
    ctx.fillText(ch, px + w / 2, y);
    px += w;
  }
}

// The digital display sits between twelve o'clock and the sphere.
// Where the watch's LCD sits on the dial; the heading reading keeps out of it.
const lcdRect = (cx, cy) => ({ x: cx - S * 0.21, y: cy - S * 0.44, w: S * 0.42, h: S * 0.135 });
function drawLcd(now, cx, cy) {
  const lines = watchLines();
  const { x, y, w, h } = lcdRect(cx, cy);
  const done = watch.mode === 'timer' && watch.tm.done;
  const flash = done && motionOK() && Math.floor(now / 500) % 2 === 0;
  ctx.fillStyle = PAL.lcd;
  ctx.strokeStyle = done ? PAL.accent : ink(0.34);
  ctx.lineWidth = Math.max(1, (done ? 1.8 : 1.1) * sf);
  const r = Math.max(4, S * 0.016);
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
  ctx.fill();
  ctx.stroke();
  const mainSize = clamp(Math.round(S * 0.066), 12, 46);
  const subSize = clamp(Math.round(S * 0.032), 9, 20);
  const mainY = y + h * 0.4, subY = y + h * 0.79;
  const mainInk = flash ? PAL.accent : PAL.lcdInk;
  const available = w - r * 2;
  const mainFont = `700 ${mainSize}px "Big Shoulders Display", "Arial Narrow", sans-serif`;
  const periodFont = `700 ${Math.round(mainSize * 0.5)}px "Atkinson Hyperlegible", system-ui, sans-serif`;
  const numeric = /[0-9]/.test(lines.main);
  ctx.font = mainFont;
  const mainW = numeric ? [...lines.main].reduce((sum, ch) => sum + lcdAdvance(ch, mainSize), 0)
    : ctx.measureText(lines.main).width;
  ctx.font = periodFont;
  const gap = lines.period ? mainSize * 0.18 : 0;
  const total = mainW + gap + ctx.measureText(lines.period).width;
  const left = -total / 2;
  ctx.save();
  ctx.translate(cx, 0);
  ctx.scale(total > available ? available / total : 1, 1);
  ctx.font = mainFont;
  if (numeric) {
    drawFixedText(lines.main, left, mainY, mainSize, mainInk);
  } else {
    ctx.fillStyle = mainInk;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lines.main, left + mainW / 2, mainY);
  }
  if (lines.period) {
    ctx.font = periodFont;
    ctx.fillStyle = ink(0.75);
    ctx.textAlign = 'left';
    ctx.fillText(lines.period, left + mainW + gap, mainY + mainSize * 0.12);
  }
  ctx.restore();
  ctx.font = `700 ${subSize}px "Atkinson Hyperlegible", system-ui, sans-serif`;
  ctx.fillStyle = ink(0.72);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(lines.sub, cx, subY, available);
  // A straw dot in the corner while something runs in the background
  if ((watch.sw.running && watch.mode !== 'stopwatch') || ((watch.tm.running || extrasRunning()) && watch.mode !== 'timer')) {
    ctx.fillStyle = PAL.accent;
    ctx.beginPath();
    ctx.arc(x + w - r - 3 * sf, y + r + 3 * sf, Math.max(2.5, 3 * sf), 0, TAU);
    ctx.fill();
  }
}

// Hands on top of everything. The seconds hand sweeps; in calm mode it ticks once a second.
function drawHand(cx, cy, angle, len, tail, width, fill, edge, lume) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-width / 2, tail);
  ctx.lineTo(-width * 0.34, -len + width * 0.9);
  ctx.quadraticCurveTo(0, -len - width * 0.25, width * 0.34, -len + width * 0.9);
  ctx.lineTo(width / 2, tail);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1, width * 0.16);
  ctx.strokeStyle = edge;
  ctx.stroke();
  if (lume) {
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = lume;
    ctx.lineWidth = Math.max(1, width * 0.28);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.5);
    ctx.lineTo(0, -len + width * 1.2);
    ctx.stroke();
  }
  ctx.restore();
}
function drawHands(cx, cy) {
  const t = Date.now();
  const d = new Date(t);
  const sweep = motionOK();
  const sec = d.getSeconds() + (sweep ? d.getMilliseconds() / 1000 : 0);
  const min = d.getMinutes() + sec / 60;
  const hr = (d.getHours() % 12) + min / 60;
  const aH = (hr / 12) * TAU, aM = (min / 60) * TAU, aS = (sec / 60) * TAU;
  watchAngles = { hourDeg: aH / DEG, minuteDeg: aM / DEG, secondDeg: aS / DEG };
  const light = theme === 'light';
  const fill = light ? '#12355b' : '#eef3ff';
  const edge = light ? '#ffffff' : '#070b1d';
  ctx.save();
  ctx.shadowColor = light ? 'rgba(18, 53, 91, 0.28)' : 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 6 * sf;
  ctx.shadowOffsetY = 2 * sf;
  drawHand(cx, cy, aH, S * 0.235, S * 0.04, Math.max(5, S * 0.03), fill, edge, PAL.accent);
  drawHand(cx, cy, aM, S * 0.37, S * 0.05, Math.max(4, S * 0.022), fill, edge, PAL.accent);
  // Seconds: a thin straw needle with a counterweight and a ring near the tip
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(aS);
  ctx.strokeStyle = PAL.accent;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.4, S * 0.0055);
  ctx.beginPath();
  ctx.moveTo(0, S * 0.085);
  ctx.lineTo(0, -S * 0.43);
  ctx.stroke();
  ctx.lineWidth = Math.max(1.4, S * 0.005);
  ctx.beginPath();
  ctx.arc(0, -S * 0.355, Math.max(3, S * 0.012), 0, TAU);
  ctx.stroke();
  ctx.fillStyle = PAL.accent;
  ctx.beginPath();
  ctx.arc(0, S * 0.07, Math.max(3, S * 0.011), 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.restore();
  // Center cap
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(4, S * 0.02), 0, TAU);
  ctx.fill();
  ctx.fillStyle = PAL.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(2, S * 0.009), 0, TAU);
  ctx.fill();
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
  return motionOK() && !debugFlags.freeze && !selectedId && !spin.on && !drag && !pinch && !camGoal && !pirouette && !decide;
}

let lastDraw = 0, lastInput = 0;
['pointerdown', 'keydown', 'wheel'].forEach((t) => window.addEventListener(t, () => { lastInput = performance.now(); }, { capture: true, passive: true }));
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
  // Battery saver: while the screen is held awake on a wrist and nobody has touched the page for 10 seconds,
  // the slow things (the seconds hand, the drift) are drawn 20 times a second instead of 60.
  const busy = spin.on || decide || pirouette || camGoal || drag || pinch || introRunning || pulsing || Math.abs(velYaw) > 1e-6 || Math.abs(velPitch) > 1e-6;
  const saving = wakeLock && !busy && !dirty && now - lastInput > 10000 && now - lastDraw < 48;

  cY = Math.cos(yaw); sY = Math.sin(yaw); cP = Math.cos(pitch); sP = Math.sin(pitch);
  if (spin.on) renderSpin(false);
  if ((animating || dirty) && !saving) {
    const t0 = performance.now();
    draw(now);
    drawMs = drawMs * 0.9 + (performance.now() - t0) * 0.1;
    fpsCount += 1;
    if (now - fpsSince >= 1000) { fps = fpsCount; fpsCount = 0; fpsSince = now; }
    lastDraw = now;
    dirty = false;
  }
  if (animating && !rafId) rafId = requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ selection, the picked-marker card and the desk list
function glideTo(n) {
  const v = n.p || P(n.lat, n.lon);
  const goalYaw = Math.atan2(v[0], v[2]);
  // shortest way around
  let delta = (goalYaw - yaw) % TAU;
  if (delta > Math.PI) delta -= TAU;
  if (delta < -Math.PI) delta += TAU;
  // Desks hang their balloon beside the marker; other markers stop a little above the hub, clear of the hands.
  const lat = Math.asin(clamp(v[1] / vlen(v), -1, 1));
  camGoal = { yaw: yaw + delta, pitch: clamp(n.kind === 'desk' ? lat * 0.8 : lat - 0.3, -0.9, 1.05) };
  velYaw = 0; velPitch = 0;
}

const hashFor = (n) => (n.kind === 'desk' ? n.id : `node-${n.id}`);
function deskLink(d) {
  return `${location.origin}${location.pathname}#${hashFor(d)}`;
}

function copyLink(d) {
  const url = deskLink(d);
  shareOrCopy({ title: `${d.name} on Caveman Focus`, url }, `Link to ${d.name} copied.`, `Couldn’t copy. The link is ${url}`);
}

function noteOpened(id) {
  if (!NODE_BY_ID.has(id)) return;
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

// --- what each marker is, where it goes, what happens, and where that information comes from
const agoShort = (ts) => {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  return s < 60 ? `${s} s ago` : ago(ts);
};
const urlOf = (n) => new URL(n.url, location.href);
function spiderStateKey() {
  if ((linked || liveSample) && spiderLive && liveShared) return spiderLive.state;
  if (linked) return 'linked';
  return bridgeChecking ? 'checking' : 'off';
}
function spiderWord() {
  if ((linked || liveSample) && spiderLive && liveShared) {
    if (spiderLive.swarm) return `${LIVE_WORDS[spiderLive.state]}, a swarm of ${spiderLive.swarm.total} task${spiderLive.swarm.total === 1 ? '' : 's'}`;    // (a swarm's step number counts its finished tasks)
    return LIVE_WORDS[spiderLive.state] + (spiderLive.step ? `, step ${spiderLive.step}` : '');
  }
  if (linked) return 'Linked';
  if (bridgeChecking) return 'Checking';
  return phoneLike.matches ? 'Desktop only' : 'Not in this browser';
}
function nodeStatus(n) {
  if (n.kind === 'tool') return { level: 'works', word: 'Works', why: 'It runs right here, even offline.' };
  if (n.id === 'spider') {
    if (liveSample) return { level: 'works', word: 'Sample', why: 'Showing a sample state from the developer bay, not from Spider.' };
    if (linked && liveShared === false) return { level: 'setup', word: 'Linked', why: 'Linked, but Spider isn’t sharing what it’s doing. Turn on Settings → Connected apps → Show what Spider is doing on the SPHERE website.' };
    if (linked && liveShared === null) return { level: 'works', word: 'Linked', why: `Linked. This Spider${spiderVersion ? ` (${spiderVersion})` : ''} shares the spin; Spider 5.1 or newer can also show what it’s doing.` };
    if (linked && !spiderLive) return { level: 'works', word: 'Linked', why: 'Linked and sharing. Spider hasn’t said what it’s doing yet.' };
    if (linked) return { level: 'works', word: 'Linked', why: `${spiderWord()}${spiderLive.route ? `. The next step goes to ${LIVE_ROUTE_WORDS[spiderLive.route]}` : ''}.` };
    if (phoneLike.matches) return { level: 'missing', word: 'Not here', why: 'Spider is a desktop extension for Chrome or Edge, so there’s nothing to set up on a phone.' };
    if (bridgeChecking) return { level: 'setup', word: 'Checking', why: 'Looking for Spider in this browser.' };
    return { level: 'setup', word: 'Setup step', why: 'Spider isn’t answering in this browser. Load Spider in desktop Chrome or Edge, then press Check again.' };
  }
  if (n.id === 'millennium') return { level: 'missing', word: 'In Spider', why: 'The MILLENNIUM board is a page inside Spider. Websites can’t open extension pages: open it from Spider’s side panel.' };
  if (navigator.onLine === false) return { level: 'offline', word: 'Offline', why: n.route === 'hq' ? 'Cloud HQ opens once you’re back online.' : 'This needs a connection. The watch keeps working.' };
  if (n.route === 'hq') return { level: 'works', word: 'Works', why: 'Cloud HQ asks for your ChatGPT sign-in first.' };
  if (n.route === 'away') return { level: 'works', word: 'Works', why: 'That host decides who can come in.' };
  return { level: 'works', word: 'Works', why: 'A page on this site.' };
}
function routeText(n) {
  if (n.route === 'here') return 'Runs right here, on this device. Nothing is sent anywhere.';
  if (n.route === 'spider') return n.id === 'spider' ? 'Talks to the Spider extension in this browser. Nothing leaves this browser.' : 'Lives inside Spider on your PC. This page only links to a description of it.';
  if (n.kind === 'desk') return `Opens ${n.name} in Cloud HQ (${urlOf(n).host}), which asks for your ChatGPT sign-in first.`;
  if (n.route === 'hq') return `Opens ${urlOf(n).pathname} on this site, which passes you on to the Cloud HQ sign-in.`;
  if (n.route === 'away') return `Opens ${urlOf(n).host}, a separate site that decides who can come in.`;
  return `Opens ${urlOf(n).pathname} on this site.`;
}
function sourceText(n) {
  const set = `Link set on this page (Rev ${REVISION}).`;
  if (n.kind === 'desk') return `${set} Cloud HQ checks your sign-in; this page can’t see whether you’re signed in.`;
  if (n.kind === 'room') return n.route === 'away' ? `${set} This page doesn’t check whether that host is up.` : set;
  if (n.id === 'spin') return spin.at ? `Spin record last changed by ${spin.by || 'SPHERE'} ${ago(spin.at)}, kept in this browser${linked ? ' and in Spider' : ''}.` : 'No spin yet. Spin settings stay in this browser.';
  if (n.id === 'decide') return 'Picks at random, on this device.';
  if (n.id === 'finder') return 'Searches this page’s desks, rooms and commands. Nothing is sent.';
  if (n.kind === 'tool') return 'This device’s clock. A reload or a locked phone doesn’t lose a running time.';
  if (n.id === 'spider') {
    if (liveSample) return 'Sample state from the developer bay. Spider didn’t say this.';
    if (!linked) return `No answer from Spider in this browser${bridgeCheckedAt ? ` (checked ${agoShort(bridgeCheckedAt)})` : ''}.`;
    const live = spiderLive && liveShared ? ` It said “${spiderWord()}” ${agoShort(spiderLive.at)}.` : '';
    return `Spider${spiderVersion ? ` ${spiderVersion}` : ''} answered ${agoShort(spiderSeenAt)}, in this browser.${live}`;
  }
  return 'Spider keeps the MILLENNIUM board on your PC. This page has no copy of it.';
}
function revealDial() {
  const r = $('#dial').getBoundingClientRect();
  if (r.top < 0 || r.bottom > window.innerHeight) $('#dial').scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'center' });
}
function openTab(id, inner) {
  const tab = document.getElementById(id);
  if (!tab) return;
  tab.open = true;
  if (inner) { const d = $(inner, tab); if (d) d.open = true; }
  tab.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' });
  $('summary', tab)?.focus({ preventScroll: true });
}
// The one thing each marker does: a working action, a setup step, or nothing (its card explains).
function nodeAction(n) {
  if (n.kind === 'desk') return { label: `Open ${n.name}`, href: n.url };
  if (n.kind === 'room') return { label: n.route === 'hq' ? 'Continue to sign-in' : `Open ${n.name}`, href: n.url };
  switch (n.id) {
    case 'watch': return { label: 'Show the time', run: () => { setWatchMode('time'); revealDial(); } };
    case 'stopwatch': return { label: watch.sw.running ? 'Show the stopwatch' : 'Use the stopwatch', run: () => { setWatchMode('stopwatch'); revealDial(); } };
    case 'timer': return { label: watch.tm.running ? 'Show the timer' : 'Use the timer', run: () => { setWatchMode('timer'); revealDial(); } };
    case 'focus': return { label: 'Ready a focus timer', run: () => { setWatchMode('timer'); if (watch.tm.running) toast('A timer is already running.'); else setTimerLength(25 * MIN, 'Focus'); revealDial(); } };
    case 'spin': return { label: spin.on ? 'Stop the spin' : 'Spin', run: toggleSpin };
    case 'decide': return { label: 'Let it decide', run: letSphereDecide };
    case 'finder': return { label: 'Open the finder', run: openFinder };
    case 'spider':
      if (linked) return { label: 'Spider link details', run: () => openTab('tab-spider') };
      return phoneLike.matches ? null : { label: 'How to link Spider', run: () => openTab('tab-spider', '.howto') };
    default: return { label: 'Read about it', href: n.url };
  }
}
function activateNode(n) {
  if (!n) return;
  const act = nodeAction(n);
  if (!act) { toast(nodeStatus(n).why, 4200); return; }
  if (act.run) { act.run(); return; }
  if (navigator.onLine === false && n.route !== 'here') {
    toast(n.route === 'hq' ? 'You’re offline. Cloud HQ opens once you’re back online.' : 'You’re offline. That page opens once you’re back online.', 4500);
    return;
  }
  noteOpened(n.id);
  window.location.assign(act.href);
}
const kindTag = (n) => (n.kind === 'desk' ? `Desk ${n.key}` : n.id === 'millennium' ? 'In Spider' : KIND_NAMES[n.kind]);
const cssColor = (n) => (n.kind === 'desk' ? `var(--t${n.key})` : n.kind === 'room' ? (n.route === 'away' ? 'var(--k-away)' : 'var(--k-room)')
  : n.kind === 'tool' ? 'var(--k-tool)' : n.id === 'spider' ? `var(--st-${spiderStateKey()})` : 'var(--k-block)');
function actionEl(act, cls) {
  const el = document.createElement(act.href ? 'a' : 'button');
  el.className = cls;
  if (act.href) el.href = act.href; else { el.type = 'button'; el.addEventListener('click', act.run); }
  el.textContent = act.label;
  return el;
}
function glyphEl(n) {
  const g = document.createElement('span');
  g.className = n.kind === 'desk' ? 'balloon' : 'node-glyph';
  g.setAttribute('aria-hidden', 'true');
  g.dataset.kind = n.kind === 'spider' ? n.id : n.kind;
  if (n.route) g.dataset.route = n.route;
  if (n.kind === 'desk') g.textContent = n.key;
  return g;
}
function chipFor(n) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'chip chip-node';
  b.dataset.node = n.id;
  b.style.setProperty('--tc', cssColor(n));
  b.append(glyphEl(n), document.createTextNode(n.name));
  b.addEventListener('click', () => selectNode(n.id, { source: 'chip' }));
  return b;
}

// The card for the picked marker: desks keep their Rev E card, everything else gets the same shape.
function renderLockCard() { renderInspector(); }
const overviewSource = () => `This page, Rev ${REVISION}. Spider: ${spiderWord().toLowerCase()}.`;
function renderInspector() {
  const card = $('#lock-card');
  card.replaceChildren();
  const n = NODE_BY_ID.get(selectedId);
  const kindEl = $('#insp-kind'), serialEl = $('#insp-serial'), statusEl = $('#insp-status');
  const links = $('#insp-links');
  links.replaceChildren();
  $('#inspector').dataset.kind = n ? n.kind : 'none';
  if (!n) {
    card.classList.remove('is-locked');
    card.style.removeProperty('--tc');
    delete card.dataset.kind;
    kindEl.textContent = 'Overview';
    serialEl.textContent = 'SPH-00';
    statusEl.dataset.level = 'info';
    statusEl.textContent = `${NODES.filter(nodeShown).length} markers`;
    const p = document.createElement('p');
    p.className = 'lock-empty';
    p.textContent = coarsePointer.matches
      ? 'Tap a marker to pick it: a numbered desk, a room, a tool or Spider.'
      : 'Click a marker, press 1 to 6 for a desk, or [\u00a0and\u00a0] to step through every marker.';
    card.append(p);
    $('#insp-route').textContent = 'Pick a marker to see where it goes before you use it.';
    $('#insp-source').textContent = overviewSource();
    const title = document.createElement('p');
    title.className = 'insp-links-title';
    title.textContent = 'Start with';
    const row = document.createElement('div');
    row.className = 'chip-row';
    [NODE_BY_ID.get(prefs.home) || NODE_BY_ID.get('tasks'), NODE_BY_ID.get('spider'), NODE_BY_ID.get('updates')].forEach((x) => row.append(chipFor(x)));
    links.append(title, row);
    return;
  }
  const st = nodeStatus(n);
  kindEl.textContent = kindTag(n);
  serialEl.textContent = n.serial;
  statusEl.dataset.level = st.level;
  statusEl.textContent = st.word;
  card.classList.add('is-locked');
  card.dataset.kind = n.kind;
  card.style.setProperty('--tc', cssColor(n));
  const route = document.createElement('span');
  route.className = 'route-tag';
  route.dataset.route = n.route;
  route.textContent = ROUTE_NAMES[n.route];
  $('#insp-route').replaceChildren(route, document.createTextNode(` ${routeText(n)}`));
  $('#insp-source').textContent = sourceText(n);
  const near = [...ADJ.get(n.id)].map((id) => NODE_BY_ID.get(id));
  if (near.length) {
    const title = document.createElement('p');
    title.className = 'insp-links-title';
    title.textContent = 'Connected to';
    const row = document.createElement('div');
    row.className = 'chip-row';
    near.forEach((x) => row.append(chipFor(x)));
    links.append(title, row);
  }
  const text = document.createElement('div');
  text.className = 'lock-text';
  const h = document.createElement('h3');
  h.textContent = n.name;
  const p = document.createElement('p');
  p.textContent = n.use;
  text.append(h, p);
  if (n.kind !== 'desk') {
    const why = document.createElement('p');
    why.className = 'lock-why';
    why.dataset.level = st.level;
    why.textContent = st.why;
    text.append(why);
  }
  const ts = prefs.opened[n.id];
  if (ts) {
    const when = document.createElement('p');
    when.className = 'lock-when';
    when.textContent = `Last opened ${ago(ts)}, from this browser.`;
    text.append(when);
  }
  const actions = document.createElement('div');
  actions.className = 'lock-actions';
  const act = nodeAction(n);
  if (act) actions.append(actionEl(act, 'btn btn-quiet btn-open'));
  if (n.sub) {
    const sub = document.createElement('a');
    sub.className = 'link-plain';
    sub.href = n.sub.url;
    sub.textContent = n.sub.label;
    actions.append(sub);
  }
  const small = document.createElement('div');
  small.className = 'lock-small';
  if (n.kind === 'desk') {
    const home = document.createElement('button');
    home.type = 'button';
    home.className = 'btn btn-text';
    home.setAttribute('aria-pressed', String(prefs.home === n.id));
    home.textContent = prefs.home === n.id ? 'Home desk' : 'Make home desk';
    home.addEventListener('click', () => setHome(n.id));
    small.append(home);
  }
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'btn btn-text';
  copy.textContent = canShare() ? 'Share link' : 'Copy link';
  copy.addEventListener('click', () => copyLink(n));
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'btn btn-text';
  clear.textContent = 'Clear';
  clear.addEventListener('click', () => { selectDesk(null); canvas.focus({ preventScroll: true }); });
  small.append(copy, clear);
  actions.append(small);
  card.append(glyphEl(n), text, actions);
}

function renderRows() {
  $$('tr[data-desk]').forEach((tr) => tr.classList.toggle('is-active', tr.dataset.desk === selectedId));
}

function setHash(id) {
  try {
    history.replaceState(null, '', id ? `#${id}` : location.pathname + location.search);
  } catch (e) { /* sandboxed frame */ }
}

function inspectorInView() {
  const r = $('#inspector').getBoundingClientRect();
  return r.top < window.innerHeight - 48 && r.bottom > 72;
}
function showInspector() {
  $('#inspector').scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'nearest' });
  $('#inspector').focus({ preventScroll: true });
}

function selectNode(id, opts = {}) {
  const n = NODE_BY_ID.get(id) || null;
  const keepsHash = opts.source === 'hash' || opts.source === 'return' || opts.source === 'api';
  if (!n) {
    selectedId = null;
    camGoal = null;
    renderInspector();
    renderRows();
    renderAtlasState();
    const h = location.hash.slice(1);
    if (!keepsHash && (DESK_BY_ID.has(h) || /^node-/.test(h))) setHash(null);
    if (opts.source !== 'quiet') announce('Nothing picked.');
    wake();
    return null;
  }
  if (!nodeShown(n)) { prefs.layers[LAYER_OF[n.kind]] = true; renderLayers(); }
  const changed = selectedId !== n.id;
  selectedId = n.id;
  if (!spin.on && opts.glide !== false) glideTo(n);
  if (changed) { lockPulse = performance.now(); pickedAt = lockPulse; }
  renderInspector();
  renderRows();
  renderAtlasState();
  if (!keepsHash) setHash(hashFor(n));
  if (opts.announce !== false) {
    const act = nodeAction(n);
    announce(n.kind === 'desk'
      ? `${n.name} picked. ${n.use} Press Enter on the sphere, or use Open ${n.name}, to go there.`
      : `${n.name} picked. ${n.use} ${nodeStatus(n).why}${act ? ` Press Enter on the sphere, or use ${act.label}.` : ''}`);
  }
  if (n.kind === 'desk') {
    prefs.last = n.id;
    if (!prefs.seen.includes(n.id)) prefs.seen.push(n.id);
    if (!prefs.orbitDone && prefs.seen.length === DESKS.length) {
      prefs.orbitDone = true;
      setTimeout(() => toast('Orbit complete. You’ve visited all six desks.', 3600), 500);
    }
  }
  save(PREFS_KEY, prefs);
  // On a phone the card sits below the watch: offer a way to it.
  if (changed && (opts.source === 'pointer' || opts.source === 'key') && !inspectorInView()) {
    toast(`${n.name} picked.`, 3200, { label: 'Details', run: showInspector });
  }
  wake();
  return n;
}
function selectDesk(id, opts = {}) { return selectNode(DESK_BY_ID.has(id) ? id : null, opts); }

// [ and ] step through every marker on the sphere: desks in key order, then rooms, tools and Spider.
function stepNode(dir) {
  const list = NODES.filter(nodeShown);
  const i = list.findIndex((n) => n.id === selectedId);
  const next = i < 0 ? (dir > 0 ? list[0] : list[list.length - 1]) : list[(i + dir + list.length) % list.length];
  selectNode(next.id, { source: 'key' });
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
  d = NODE_BY_ID.get(d.id) || d;   // the finder hands over plain desk records
  if (d.kind !== 'desk') { activateNode(d); return; }
  noteOpened(d.id);
  window.location.assign(d.url);
}

// ------------------------------------------------------------------ everything on the sphere: one card per marker
const ATLAS_GROUPS = [
  ['desk', 'Desks', 'Numbered balloons. Keys 1 to 6. They open in Cloud HQ.'],
  ['room', 'Rooms and pages', 'Violet diamonds: pages on this site, and hollow ones for sister sites on their own hosts.'],
  ['tool', 'Tools on this page', 'Cyan satellites on the orbit. They run right here.'],
  ['spider', 'Spider', 'The optional extension on your PC, and what lives inside it.'],
];
function renderAtlas() {
  const host = $('#atlas-groups');
  if (!host) return;
  host.replaceChildren();
  ATLAS_GROUPS.forEach(([kind, title, blurb]) => {
    const sec = document.createElement('section');
    sec.className = 'atlas-group';
    sec.dataset.kind = kind;
    const head = document.createElement('div');
    head.className = 'atlas-head';
    const h = document.createElement('h3');
    h.textContent = title;
    const p = document.createElement('p');
    p.textContent = blurb;
    head.append(h, p);
    const grid = document.createElement('div');
    grid.className = 'atlas-grid';
    NODES.filter((n) => n.kind === kind).forEach((n) => {
      const card = document.createElement('article');
      card.className = 'node-card';
      card.dataset.node = n.id;
      card.dataset.kind = n.kind;
      card.style.setProperty('--tc', cssColor(n));
      const top = document.createElement('div');
      top.className = 'nc-head';
      const k = document.createElement('span');
      k.className = 'nc-kind';
      k.textContent = kindTag(n);
      const serial = document.createElement('span');
      serial.className = 'serial';
      serial.textContent = n.serial;
      top.append(glyphEl(n), k, serial);
      const name = document.createElement('h4');
      name.className = 'nc-name';
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'nc-pick';
      pick.textContent = n.name;
      pick.title = 'Find it on the sphere';
      pick.addEventListener('click', () => {
        selectNode(n.id, { source: 'atlas' });
        const wide = getComputedStyle($('.hero-grid')).gridTemplateColumns.split(' ').length > 1;
        (wide ? $('.hero-grid') : $('#inspector')).scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' });
      });
      name.append(pick);
      const use = document.createElement('p');
      use.className = 'nc-use';
      use.textContent = n.use;
      const tags = document.createElement('div');
      tags.className = 'nc-tags';
      const route = document.createElement('span');
      route.className = 'route-tag';
      route.dataset.route = n.route;
      route.textContent = ROUTE_NAMES[n.route];
      route.title = routeText(n);
      const status = document.createElement('span');
      status.className = 'status-tag';
      tags.append(route, status);
      const when = document.createElement('p');
      when.className = 'nc-when';
      when.dataset.opened = n.id;
      when.hidden = true;
      const acts = document.createElement('div');
      acts.className = 'nc-actions';
      card.append(top, name, use, tags, when, acts);
      previewOn(card, n.id);
      grid.append(card);
    });
    sec.append(head, grid);
    host.append(sec);
  });
  renderAtlasState();
  renderOpened();
}
// Status, action and the picked card, kept current as things change.
function renderAtlasState() {
  $$('.node-card').forEach((card) => {
    const n = NODE_BY_ID.get(card.dataset.node);
    const st = nodeStatus(n);
    const tag = $('.status-tag', card);
    tag.dataset.level = st.level;
    tag.textContent = st.word;
    tag.title = st.why;
    card.classList.toggle('is-picked', n.id === selectedId);
    card.classList.toggle('is-off', !nodeShown(n));
    if (n.id === 'spider') card.style.setProperty('--tc', cssColor(n));
    const act = nodeAction(n);
    const acts = $('.nc-actions', card);
    const cur = acts.firstElementChild;
    const want = act ? `${act.href ? 'a' : 'b'}:${act.label}` : '';
    if ((cur ? cur.dataset.sig : '') !== want) {
      acts.replaceChildren();
      if (act) {
        const el = actionEl(act, 'btn btn-quiet nc-go');
        el.dataset.sig = want;
        acts.append(el);
      } else {
        const why = document.createElement('p');
        why.className = 'nc-why';
        why.textContent = st.why;
        acts.append(why);
      }
    }
  });
}

// ------------------------------------------------------------------ layers: what the sphere shows (desks always)
function renderLayers() {
  $$('[data-layer]').forEach((b) => b.setAttribute('aria-pressed', String(prefs.layers[b.dataset.layer] !== false)));
  $$('[data-layer-count]').forEach((el) => { el.textContent = String(NODES.filter((n) => LAYER_OF[n.kind] === el.dataset.layerCount).length); });
}
function setLayer(layer, on) {
  if (!(layer in LAYER_DEFAULTS)) return;
  prefs.layers[layer] = on;
  save(PREFS_KEY, prefs);
  renderLayers();
  const n = NODE_BY_ID.get(selectedId);
  if (n && !nodeShown(n)) selectNode(null, { source: 'quiet' });
  renderInspector();
  renderAtlasState();
  wake();
}
$$('[data-layer]').forEach((b) => b.addEventListener('click', () => {
  const layer = b.dataset.layer;
  setLayer(layer, prefs.layers[layer] === false);
  const names = { rooms: 'Rooms', tools: 'Tools', spider: 'Spider', paths: 'Paths' };
  announce(`${names[layer]} ${prefs.layers[layer] ? 'shown' : 'hidden'} on the sphere.`);
}));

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

// Desk list rows and atlas cards light up their marker on the sphere
function previewOn(el, id) {
  const on = () => { previewId = id; wake(); };
  const off = () => { if (previewId === id) { previewId = null; wake(); } };
  el.addEventListener('pointerenter', on);
  el.addEventListener('pointerleave', off);
  el.addEventListener('focusin', on);
  el.addEventListener('focusout', off);
}
$$('tr[data-desk]').forEach((tr) => previewOn(tr, tr.dataset.desk));

// Remember when each desk was last opened from this page (this browser only)
function onLinkUse(e) {
  const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a || navigator.onLine === false) return;
  const id = URL_TO_DESK.get(trimSlash(a.href));
  if (id) noteOpened(id);
}
document.addEventListener('click', onLinkUse, true);
$$('.parts tbody tr[data-desk]').forEach((tr) => tr.addEventListener('click', (e) => {
  if (e.target.closest('a, button') || String(window.getSelection?.() || '')) return;   // a link, or selecting text
  $('.desk-link', tr)?.click();
}));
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
  if (!drag.moved) {
    if (Math.hypot(dx, dy) <= 5) return;
    drag.moved = true;
    // A vertical swipe over the face belongs to the page scroll.
    drag.scrolling = e.pointerType === 'touch' && Math.abs(dy) >= Math.abs(dx);
    if (drag.scrolling) return;
    canvas.classList.add('dragging');
  }
  if (drag.scrolling) return;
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
  if (e.type !== 'pointerup' || e.timeStamp - drag.lt > 80) { velYaw = 0; velPitch = 0; }
  drag = null;
  canvas.classList.remove('dragging');
  if (wasTap && e.type === 'pointerup') {
    velYaw = 0; velPitch = 0;
    const { x, y } = canvasPoint(e);
    const hit = hitTest(x, y);
    if (hit) selectNode(hit.id, { source: 'pointer' });
    else if (selectedId) selectDesk(null);
  }
  wake();
}
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('lostpointercapture', endPointer);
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
  else if (e.key === 'Enter') { if (selectedId) activateNode(NODE_BY_ID.get(selectedId)); }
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
    { id: 'theme-auto', title: 'Match this device’s light or dark setting', hint: 'Theme', keys: 'auto automatic system device match follow theme light dark daylight', run: followDeviceTheme },
    { id: 'calm', title: calm ? 'Turn calm mode off' : 'Turn calm mode on', hint: 'Fewer effects', keys: 'calm motion quiet effects animation', run: toggleCalm },
    { id: 'recenter', title: 'Recenter the sphere', hint: 'R', keys: 'recenter reset home view center', run: recenter },
    { id: 'keys', title: 'Show keyboard shortcuts', hint: '?', keys: 'keys keyboard shortcuts help hotkeys', run: openKeys },
    { id: 'spider', title: 'Check for Spider again', hint: 'Spider link', keys: 'spider extension bridge link check sync', run: probeSpiderBridge },
    { id: 'whatsnew', title: 'See what’s new', hint: `Rev ${REVISION}`, keys: 'whats new changelog revision changes', run: openWhatsNew },
    { id: 'watch-stopwatch', title: watch.sw.running ? 'Stop the stopwatch' : 'Start the stopwatch', hint: 'Watch', keys: 'stopwatch watch start stop lap chrono time it', run: () => { setWatchMode('stopwatch'); if (watch.mode === 'stopwatch') watchPrimary(); } },
    { id: 'watch-timer', title: `Start a ${countdown(watch.tm.set)} timer`, hint: 'Watch', keys: 'timer countdown alarm minutes start', run: () => startTimerFor(watch.tm.set) },
    { id: 'watch-time', title: 'Show the time and date', hint: 'Watch', keys: 'watch time clock date today', run: () => setWatchMode('time') },
    ...ROOMS.map((r) => ({ id: `go-${r.id}`, title: `Open ${r.name}`, hint: ROUTE_NAMES[r.route], keys: `${r.name} ${r.id} room page ${r.route === 'away' ? 'site lobby' : ''}`, run: () => activateNode(r) })),
    { id: 'pick-spider', title: 'Show Spider on the sphere', hint: spiderWord(), keys: 'spider extension live state status beacon what is spider doing', run: () => { selectNode('spider', { source: 'finder' }); revealDial(); } },
    { id: 'keymap', title: 'Open the key and map', hint: 'Key & map', keys: 'key legend map serial plates colours colors lines markers meaning', run: () => $('#keymap').scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' }) },
    { id: 'bay', title: 'Open the developer bay', hint: 'DEV', keys: 'developer bay debug dev tools diagnostics fps switches', run: () => { $('#bay').open = true; $('#bay').scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' }); } },
  ];
}
// "until 5pm", "at 17:30" or "5:30 pm" count down to that clock time (tomorrow, if it has passed today).
function parseUntil(q, now = new Date()) {
  const m = /^(?:(until|till|til|to|at)\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.|a|p)?$/.exec(q.toLowerCase().trim());
  if (!m || (!m[1] && !m[4])) return null;
  let hh = Number(m[2]);
  const mm = Number(m[3] || 0);
  const ap = (m[4] || '').charAt(0);
  if (ap) { if (hh < 1 || hh > 12) return null; hh = (hh % 12) + (ap === 'p' ? 12 : 0); }
  else if (hh > 23) return null;
  const at = new Date(now);
  at.setHours(hh, mm, 0, 0);
  if (at <= now) at.setDate(at.getDate() + 1);
  const ms = at - now;
  if (ms < 1000 || ms > TIMER_MAX) return null;
  return { ms, label: at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hourCycle: clock24() ? 'h23' : 'h12' }) };
}
// "10", "10 min", "timer 10", "90s", "1:30" or "1h 30m" become a timer of that length.
function parseDuration(q) {
  const t = q.toLowerCase().replace(/\b(start|set|a|an|for|timer|countdown|of)\b/g, ' ').replace(/\s+/g, ' ').trim();
  let m;
  if ((m = /^(\d{1,4}):([0-5]\d)$/.exec(t))) return (Number(m[1]) * 60 + Number(m[2])) * 1000;
  if ((m = /^(\d{1,5}) ?(s|sec|secs|seconds?)$/.exec(t))) return Number(m[1]) * 1000;
  if ((m = /^(\d{1,2}) ?(h|hr|hrs|hours?)(?: ?(\d{1,2}) ?(m|min|mins|minutes?)?)?$/.exec(t))) return (Number(m[1]) * 60 + Number(m[3] || 0)) * MIN;
  if ((m = /^(\d{1,4}) ?(m|min|mins|minutes?)?$/.exec(t))) return Number(m[1]) * MIN;
  return 0;
}

// A single omitted, added, replaced or swapped letter is enough to recover a desk name.
function oneDeskTypo(a, b) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  if (a === b) return true;
  if (a.length === b.length) {
    const diff = [...a].map((c, i) => c === b[i] ? -1 : i).filter((i) => i >= 0);
    return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]);
  }
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < longer.length; i++) if (longer.slice(0, i) + longer.slice(i + 1) === shorter) return true;
  return false;
}
function deskQueryName(c) {
  const d = DESKS.find((d) => c.id === `open-${d.id}`);
  return d ? [d.name.toLowerCase(), d.id] : [];
}
function renderMatches() {
  const q = cmdInput.value.trim().toLowerCase();
  const all = commands();
  // Every word has to appear somewhere, in any order: "photos open" finds Open Photos.
  const words = q.split(/\s+/).filter(Boolean);
  matches = q ? all.filter((c) => { const hay = `${c.title} ${c.keys}`.toLowerCase(); return words.every((w) => hay.includes(w)); }) : all;
  if (q) {
    const exact = (c) => deskQueryName(c).includes(q) ? 1 : 0;
    matches.sort((a, b) => exact(b) - exact(a));
    if (!matches.length && words.length === 1) matches = all.filter((c) => deskQueryName(c).some((name) => !name.includes(' ') && oneDeskTypo(q, name)));
  }
  const typed = q ? parseDuration(q) : 0;
  if (typed >= 1000 && typed <= TIMER_MAX) {
    matches = [{ id: 'timer-typed', title: `Start a ${countdown(typed)} timer`, hint: 'Watch', keys: q, run: () => startTimerFor(typed, { remember: true }) }, ...matches.filter((c) => c.id !== 'watch-timer')];
  }
  const until = q ? parseUntil(q) : null;
  if (until) {
    matches = [{ id: 'timer-until', title: `Count down to ${until.label}`, hint: countdown(until.ms), keys: q, run: () => { const u = parseUntil(q); if (u) startTimerFor(u.ms); } }, ...matches];
  }
  if (cmdIndex >= matches.length) cmdIndex = 0;
  cmdList.replaceChildren();
  if (!matches.length) {
    const li = document.createElement('li');
    li.className = 'cmd-empty';
    li.setAttribute('role', 'option');
    li.setAttribute('aria-disabled', 'true');
    li.textContent = `No match for “${cmdInput.value.trim()}”. Try “tasks” or “spin”.`;
    cmdList.append(li);
    $('#cmd-status').textContent = 'No matches.';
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
  $('#cmd-status').textContent = matches.length === 1 ? '1 match.' : `${matches.length} matches.`;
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
  if (e.key === ']' || e.key === '[') { stepNode(e.key === ']' ? 1 : -1); return; }
  if (e.key === ' ' && !onControl) { e.preventDefault(); toggleSpin(); return; }
  if (e.key === 'r' || e.key === 'R' || e.key === '0') { recenter(); return; }
  if (e.key === 't' || e.key === 'T') { toggleTheme(); return; }
  if (e.key === 'w' || e.key === 'W') { cycleWatchMode(); return; }
  if (e.key === 's' || e.key === 'S') { if (watch.mode !== 'time') watchPrimary(); return; }
  if (e.key === 'l' || e.key === 'L') { if (watch.mode === 'stopwatch' && watch.sw.running) watchSecondary(); return; }
  if (e.key === 'x' || e.key === 'X') {
    if ((watch.mode === 'stopwatch' && !watch.sw.running && swElapsed() > 0) || (watch.mode === 'timer' && !tmIdle())) watchSecondary();
    return;
  }
  if (e.key === 'Escape' && selectedId) { selectDesk(null); }
});

// ------------------------------------------------------------------ hash links: #tasks picks a desk, #faq-... opens an answer
function applyHash() {
  let raw;
  try { raw = decodeURIComponent(location.hash.slice(1)).toLowerCase(); }
  catch (e) { return false; }  // A malformed bookmark must not interrupt page startup.
  if (!raw) return false;
  // Watch links are one-shot: the hash is cleared, so a reload keeps whatever mode you picked after.
  const oneShot = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ok */ } };
  if (raw === 'watch' || raw === 'time' || raw === 'clock') { setWatchMode('time'); oneShot(); return true; }
  if (raw === 'stopwatch') { setWatchMode('stopwatch'); oneShot(); return true; }
  if (raw === 'focus') {
    oneShot();
    setWatchMode('timer');
    if (watch.tm.running) toast('A timer is already running.'); else setTimerLength(25 * MIN, 'Focus');
    return true;
  }
  const tmHash = /^timer(?:-(\d{1,4}))?$/.exec(raw);
  if (tmHash) {
    oneShot();
    setWatchMode('timer');
    if (tmHash[1]) {
      const ms = Number(tmHash[1]) * MIN;
      if (watch.tm.running) toast('A timer is already running.');
      else if (ms >= MIN && ms <= TIMER_MAX) setTimerLength(ms);
    }
    return true;
  }
  const id = HASH_ALIASES[raw] || raw;
  if (DESK_BY_ID.has(id)) { selectDesk(id, { source: 'hash', announce: false }); return true; }
  const nodeHash = /^node-([a-z0-9-]+)$/.exec(raw);
  if (nodeHash && NODE_BY_ID.has(nodeHash[1])) { selectNode(nodeHash[1], { source: 'hash', announce: false }); return true; }
  const el = document.getElementById(raw);
  if (el) {
    for (let node = el; node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
  }
  return false;
}
window.addEventListener('hashchange', applyHash);
document.addEventListener('click', (event) => {
  const link = event.target.closest?.('a[href^="#"]');
  if (!link) return;
  let target;
  try { target = document.getElementById(decodeURIComponent(link.hash.slice(1))); } catch (e) { return; }
  for (let node = target; node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
});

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

// On an iPhone or iPad in the browser, a one-line tip: add SPHERE to the Home Screen to wear the watch full screen.
(function homeTip() {
  const tip = $('#home-tip');
  const ua = navigator.userAgent || '';
  const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (!iOS || standalone || prefs.homeTipDone) return;
  tip.hidden = false;
  $('#home-tip-close').addEventListener('click', () => {
    prefs.homeTipDone = true;
    save(PREFS_KEY, prefs);
    tip.hidden = true;
  });
})();

// Offline: say so, and keep desk links from opening an error page.
function renderNet() {
  $('#net-note').hidden = navigator.onLine !== false;
  renderAtlasState();
  if (selectedId) renderInspector();
}
window.addEventListener('online', renderNet);
window.addEventListener('offline', renderNet);
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="https://caveman-focus-cloud-hq"]');
  if (!a || navigator.onLine !== false) return;
  e.preventDefault();
  toast('You’re offline. Cloud HQ opens once you’re back online.', 4500);
}, true);
renderNet();

// After one visit, the front door and the watch open without a signal (see sw.js).
function registerOffline() {
  try {
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch (e) { /* not allowed here, e.g. inside a preview frame */ }
}
if (document.readyState === 'complete') registerOffline(); else window.addEventListener('load', registerOffline);

$('#mast-watch').addEventListener('click', () => {
  $('#dial').scrollIntoView({ block: 'start', behavior: motionOK() ? 'smooth' : 'auto' });
  $('#watch-mode').focus({ preventScroll: true });
});

const dock = $('#mobile-dock');
if ('IntersectionObserver' in window) {
  dock.hidden = true; // Navigation now lives in the tabs.
  new IntersectionObserver(([en]) => {
    onScreen = en.isIntersecting;
    if (onScreen) wake();
    renderMastWatch();
  }).observe(canvas);
}

// ------------------------------------------------------------------ Spider's state on this page: the beacon, the Spider tab and the marker
function liveSummary() {
  if (liveSample && spiderLive) return `Sample from the developer bay, not from Spider: ${spiderWord()}.`;
  if (!linked) {
    if (bridgeChecking) return 'Spider’s state: waiting for Spider to answer.';
    return phoneLike.matches
      ? 'Spider’s state: Spider is a desktop extension, so there’s nothing to show on a phone.'
      : 'Spider’s state: Spider isn’t answering in this browser, so there’s nothing to show.';
  }
  if (liveShared === false) return 'Spider’s state: sharing is off in Spider. Turn on Settings → Connected apps → Show what Spider is doing on the SPHERE website.';
  if (!spiderLive && liveShared) return 'Spider’s state: sharing is on. Spider hasn’t said what it’s doing yet.';
  if (!spiderLive) return `Spider’s state: this Spider${spiderVersion ? ` (${spiderVersion})` : ''} doesn’t share it. Spider 5.1 or newer can.`;
  const route = spiderLive.route ? ` The next step goes to ${LIVE_ROUTE_WORDS[spiderLive.route]}.` : '';
  const swarm = spiderLive.swarm ? `: ${swarmWords(spiderLive.swarm)}` : '';
  return `Spider’s state: ${spiderWord()}${swarm}.${route} Said ${agoShort(spiderLive.at)}, by Spider${spiderVersion ? ` ${spiderVersion}` : ''} in this browser.`;
}
// The task and next step (only when Spider shares them): plain text, never markup.
function renderLiveDetails() {
  const box = $('#live-details');
  if (!box) return;
  const on = !!(spiderLive && liveShared && (spiderLive.task || spiderLive.next));
  box.hidden = !on;
  $('#live-task').textContent = on && spiderLive.task ? `Task: ${spiderLive.task}` : '';
  $('#live-next').textContent = on && spiderLive.next ? `Next step: ${spiderLive.next}` : '';
}
function renderLive() {
  const key = spiderStateKey();
  const b = $('#spider-beacon');
  if (b) {
    b.dataset.state = key;
    b.classList.toggle('is-sample', liveSample);
    const word = spiderWord();
    $('#beacon-word').textContent = `Spider: ${liveSample ? 'sample, ' : ''}${word.charAt(0).toLowerCase()}${word.slice(1)}`;
    b.title = nodeStatus(NODE_BY_ID.get('spider')).why;
  }
  const dot = $('#live-summary .sdot');
  if (dot) dot.dataset.state = key;
  const text = $('#live-text');
  if (text) text.textContent = liveSummary();
  if (selectedId === 'spider') renderInspector();
  else if (!selectedId) $('#insp-source').textContent = overviewSource();
  renderAtlasState();
  wake();
}
$('#spider-beacon').addEventListener('click', () => {
  selectNode('spider', { source: 'beacon' });
  if (!inspectorInView()) showInspector();
});
// Ages ("4 s ago") stay true while Spider is linked; only the words change, nothing is rebuilt.
setInterval(() => {
  if (document.hidden || !(linked || bridgeCheckedAt)) return;
  if (spiderLive) $('#live-text').textContent = liveSummary();
  if (selectedId === 'spider') $('#insp-source').textContent = sourceText(NODE_BY_ID.get('spider'));
}, 1000);

// ------------------------------------------------------------------ serial plates: every control on this page
// Serials never change between revisions. The Key & map lists them, the developer bay can pin them
// on the page, and the smoke test fails if a control has no plate (window.sphereSite.unplated()).
const CONTROLS = [
  { s: 'C01', sel: '.skip-link', name: 'Skip to the desks', where: 'Top of the page', does: 'Jumps past the watch to the desk list, for keyboards and screen readers.' },
  { s: 'C02', sel: '.mark', name: 'SPHERE mark', where: 'Masthead', does: 'Back to the top of this page.' },
  { s: 'C03', sel: '#spider-beacon', name: 'Spider beacon', where: 'Masthead', does: 'Shows whether Spider is linked and what it is doing. Picks Spider on the sphere.' },
  { s: 'C04', sel: '#mast-movie-controls', name: 'Movie Controls', where: 'Masthead', does: 'Opens the cinema controls on their own host.' },
  { s: 'C05', sel: '#mast-watch', name: 'Running time', where: 'Masthead', does: 'Shows a running stopwatch or timer when you scroll away, and brings the watch back.' },
  { s: 'C10', sel: '#globe', name: 'Sphere', where: 'Watch and sphere', does: 'Drag or use the arrow keys to turn it. Click a marker to pick it, double-click to open it.', key: 'Arrows, 1–6, [ ], Enter, + −' },
  { s: 'C11', sel: '#watch-mode', name: 'Mode pusher', where: 'Watch, top left', does: 'Switches between time, stopwatch and timer.', key: 'W' },
  { s: 'C12', sel: '#watch-primary', name: 'Start and stop pusher', where: 'Watch, top right', does: 'Starts or stops the stopwatch or the timer.', key: 'S' },
  { s: 'C13', sel: '#watch-secondary', name: 'Lap and reset pusher', where: 'Watch, bottom left', does: 'Records a lap while the stopwatch runs; otherwise resets.', key: 'L, X' },
  { s: 'C14', sel: '#watch-adjust', name: 'Adjust pusher', where: 'Watch, bottom right', does: 'Steps the timer length through its presets.' },
  { s: 'C15', sel: '#watch-favorite', name: 'Favorite preset', where: 'Watch face', does: 'Starts your favorite timer preset.' },
  { s: 'C20', sel: '#lock-card a, #lock-card button', name: 'Picked-card actions', where: 'Picked on the sphere', does: 'Open the picked marker, make a home desk, copy its link, or clear the pick.' },
  { s: 'C21', sel: '#insp-links button', name: 'Connected chips', where: 'Picked on the sphere', does: 'Hop to a connected marker.' },
  { s: 'C22', sel: '[data-layer]', name: 'Layer switches', where: 'Under the sphere', does: 'Show or hide rooms, tools, Spider and the paths. Desks always show.' },
  { s: 'C23', sel: '.sphere-tab > summary', name: 'Tabs', where: 'Under the sphere', does: 'Open or close each group of controls. Closing a tab never stops what it started.' },
  { s: 'C30', sel: '#find-open, [data-open-finder]', name: 'Find a desk', where: 'Desks tab', does: 'Opens the finder.', key: '/ or Ctrl K' },
  { s: 'C31', sel: '#hq-open-top, #hq-open-hero, #mobile-dock a', name: 'Open workspace', where: 'Desks and Help tabs', does: 'Opens Cloud HQ, which asks for your sign-in.' },
  { s: 'C32', sel: '.parts a', name: 'Desk links', where: 'Desks tab', does: 'Open each desk in Cloud HQ. A click anywhere on a row works too.' },
  { s: 'C40', sel: '#laps-copy, #laps-wrap', name: 'Laps', where: 'Watch tab', does: 'The lap list, newest first, and a button that copies or shares it.' },
  { s: 'C41', sel: '#timer-hours, #timer-min, #timer-sec', name: 'Timer length', where: 'Watch tab', does: 'Hours, minutes and seconds. Blank counts as zero.' },
  { s: 'C42', sel: '#timer-apply, #timer-start, #timer-restore', name: 'Set, start and restore', where: 'Watch tab', does: 'Set the length, start the timer, or put back the last length.' },
  { s: 'C43', sel: '#timer-minus, #timer-plus, #timer-repeat, #timer-break', name: 'Running timer', where: 'Watch tab', does: 'Take or add a minute, repeat a finished timer, or take a 5-minute break.' },
  { s: 'C44', sel: '#timer-quick button', name: 'Quick timers', where: 'Watch tab', does: 'Focus 25, and your recent lengths as one-tap chips.' },
  { s: 'C45', sel: '.timer-library > summary, #timer-preset-select, #timer-preset-name, #timer-preset-load, #timer-preset-save, #timer-preset-copy, #timer-preset-start, #timer-preset-favorite, #timer-preset-remove', name: 'Timer presets', where: 'Watch tab', does: 'Save named lengths, load or start one, and pin a favorite to the watch.' },
  { s: 'C46', sel: '#timer-recent-select, #timer-recent-remove', name: 'Recent lengths', where: 'Watch tab', does: 'Forget a recent length you don’t need.' },
  { s: 'C47', sel: '#extra-add > summary, #extra-name, #extra-min, #extra-start, #extra-list button', name: 'More timers', where: 'Watch tab', does: 'Named timers that run beside the main one.' },
  { s: 'C48', sel: '#watch-sound', name: 'Sound', where: 'Watch tab', does: 'The chime when a timer ends.' },
  { s: 'C49', sel: '#watch-24h', name: '24-hour clock', where: 'Watch tab', does: 'Shows the time as 24-hour.' },
  { s: 'C50', sel: '#watch-notify', name: 'Alert in other tabs', where: 'Watch tab', does: 'A system notification when a timer ends while you’re in another tab.' },
  { s: 'C51', sel: '#watch-awake', name: 'Keep screen on', where: 'Watch tab', does: 'Holds the screen awake while a stopwatch or timer runs.' },
  { s: 'C60', sel: '#calm-toggle', name: 'Calm mode', where: 'Settings tab', does: 'Fewer effects, same controls. Saves power.' },
  { s: 'C61', sel: '#theme-toggle', name: 'Daylight Ops', where: 'Settings tab', does: 'The light theme, drawn like a whiteprint.', key: 'T' },
  { s: 'C62', sel: '#cam-zoom-in, #cam-zoom-out', name: 'Zoom', where: 'Settings tab', does: 'Zoom the sphere in or out.', key: '+ −' },
  { s: 'C63', sel: '#cam-reset', name: 'Recenter', where: 'Settings tab', does: 'Turns the sphere back to its home view and lets go of the pick.', key: 'R' },
  { s: 'C64', sel: '#cam-labels', name: 'Desk names', where: 'Settings tab', does: 'Names beside the desk balloons and Spider.' },
  { s: 'C65', sel: '[data-rpm-preset], #spinspeed', name: 'Spin speed', where: 'Settings tab', does: 'Turns a minute, from 1 to 120.' },
  { s: 'C66', sel: '[data-turns-preset], #spinturns', name: 'Stop after', where: 'Settings tab', does: 'How many turns before the spin stops by itself.' },
  { s: 'C67', sel: '#spin, #spinstop, #spindir', name: 'Spin, Stop and Direction', where: 'Settings tab', does: 'Start or restart the spin, stop it, or change its direction.', key: 'Space' },
  { s: 'C68', sel: '#spinreset', name: 'Spin reset', where: 'Settings tab', does: 'Puts the spin drive back to its defaults.' },
  { s: 'C69', sel: '#decide', name: 'Let the sphere decide', where: 'Settings tab', does: 'Spins and lands on a desk for you.' },
  { s: 'C70', sel: '#bridge-recheck', name: 'Check again', where: 'Spider tab', does: 'Asks Spider in this browser to answer again.' },
  { s: 'C71', sel: '.howto > summary', name: 'How to link Spider', where: 'Spider tab', does: 'The steps to link Spider and share its state.' },
  { s: 'C72', sel: '[data-spider-cmd]', name: 'Spider buttons', where: 'Spider tab', does: 'Stop, pause or resume Spider, or ask what it’s doing. Shown only when Spider allows it (Spider 6.0: Settings → Remote control).' },
  { s: 'C80', sel: '#straight-to-tasks', name: 'Go straight to', where: 'Help tab', does: 'Opens your home desk, or Tasks.' },
  { s: 'C81', sel: '#no-secrets-link', name: 'No secrets', where: 'Help tab', does: 'Jumps to the answer about your data.' },
  { s: 'C82', sel: '#home-tip-close', name: 'Got it', where: 'Help tab, iPhone only', does: 'Hides the Add to Home Screen tip for good.' },
  { s: 'C83', sel: '.faq summary', name: 'Questions', where: 'Help tab', does: 'Plain answers. Each one opens in place.' },
  { s: 'C84', sel: '.faq a', name: 'Short links and answers', where: 'Help tab', does: 'Short links such as /tasks and /timer/10, and links between answers.' },
  { s: 'C88', sel: '#tab-caveman-focus a, #tab-caveman-focus iframe', name: 'Caveman Focus page', where: 'Caveman Focus tab', does: 'The original Caveman Focus page, in a frame or full size.' },
  { s: 'C90', sel: '#whatsnew-open', name: 'What’s new', where: 'About tab', does: 'Every revision of this page, newest first.' },
  { s: 'C91', sel: '#keys-open', name: 'All shortcuts', where: 'About tab', does: 'The keyboard shortcut sheet.', key: '?' },
  { s: 'C100', sel: '.node-card button, .node-card a', name: 'Marker cards', where: 'Everything on the sphere', does: 'Find a marker on the sphere, or use it straight away.' },
  { s: 'C101', sel: '#plates > summary, #fun > summary, .plates-wrap', name: 'Key & map sections', where: 'Key & map', does: 'The serial plates and the fun stuff.' },
  { s: 'C102', sel: '.page-map a, a[href="#keymap"]', name: 'Page map', where: 'Key & map, Help', does: 'Jumps to each part of this page, opening its tab.' },
  { s: 'C103', sel: '#bay > summary', name: 'Developer bay', where: 'Bottom of the page', does: 'Every switch, live readouts and test tools.' },
  { s: 'C104', sel: '#bay-body button, #bay-body input, #bay-body select, #bay-body summary, #bay-body [tabindex]', name: 'Bay controls', where: 'Developer bay', does: 'Switches, tools and samples. Each one says what it does.' },
  { s: 'C110', sel: '#cmd-input, #finder-close, #cmd-list li', name: 'Finder', where: 'Finder window', does: 'Type to find a desk, a room or a command. A time like 10 min starts a timer.' },
  { s: 'C111', sel: '#whatsnew button, #keysheet button', name: 'Close', where: 'What’s new and Shortcuts windows', does: 'Closes the window.' },
  { s: 'C112', sel: '.toast-action', name: 'Toast action', where: 'Bottom of the screen', does: 'Undo a reset, or jump to the details of what you picked.' },
];
const INTERACTIVE = 'a[href], button, input, select, textarea, summary, iframe, [tabindex]:not([tabindex="-1"])';
function platesFor(el) { return CONTROLS.filter((c) => el.matches(c.sel)); }
function renderPlates() {
  const body = $('#plates-body');
  if (!body) return;
  body.replaceChildren();
  const rows = [
    ...NODES.map((n) => [n.serial, n.name, `On the sphere · ${kindTag(n)}`, n.use]),
    ...CONTROLS.map((c) => [`SPH-${c.s}`, c.name + (c.key ? ` (${c.key})` : ''), c.where, c.does]),
  ];
  rows.forEach((cells) => {
    const tr = document.createElement('tr');
    cells.forEach((text, i) => {
      const cell = document.createElement(i === 0 ? 'th' : 'td');
      if (i === 0) { cell.scope = 'row'; cell.className = 'serial'; }
      cell.textContent = text;
      tr.append(cell);
    });
    body.append(tr);
  });
  $('#plates-count').textContent = `(${rows.length})`;
}
// The bay can pin every serial on the page itself.
function pinSerials(on) {
  document.body.classList.toggle('show-serials', on);
  $$('[data-serial]').forEach((el) => { delete el.dataset.serial; });
  if (on) CONTROLS.forEach((c) => $$(c.sel).forEach((el) => { if (!el.dataset.serial) el.dataset.serial = `SPH-${c.s}`; }));
}

// ------------------------------------------------------------------ the developer bay (bay.js, loaded only when opened)
// Remove it from a final version by deleting bay.js, the #bay element in index.html, this section
// and its line in tests/stamp.py. Nothing else depends on it.
const errorLog = [];
window.addEventListener('error', (e) => { errorLog.push({ at: Date.now(), text: String(e.message || 'Error').slice(0, 200) }); if (errorLog.length > 20) errorLog.shift(); });
window.addEventListener('unhandledrejection', (e) => { errorLog.push({ at: Date.now(), text: String((e.reason && e.reason.message) || e.reason || 'Rejected').slice(0, 200) }); if (errorLog.length > 20) errorLog.shift(); });
const STORAGE_KEYS = [LOCAL, CALM_KEY, THEME_KEY, PREFS_KEY, WATCH_KEY];
const bayAPI = {
  revision: REVISION,
  nodes: () => NODES,
  status: nodeStatus,
  plates: () => CONTROLS,
  storageKeys: STORAGE_KEYS,
  errors: () => errorLog.slice(),
  debugFlags,
  readouts: () => ({
    revision: REVISION,
    assets: { site: (import.meta.url.split('?v=')[1] || 'unstamped'), css: (($('link[rel="stylesheet"][href*="site.css"]') || {}).href || '').split('?v=')[1] || 'unstamped' },
    online: navigator.onLine !== false,
    offlineHelper: 'serviceWorker' in navigator ? (navigator.serviceWorker.controller ? 'running' : 'not running yet') : 'not supported',
    viewport: `${window.innerWidth}×${window.innerHeight} at ${(window.devicePixelRatio || 1).toFixed(2)}x`,
    canvas: `${canvas.width}×${canvas.height} px (${Math.round(W)}×${Math.round(H)} CSS)`,
    fps, drawMs, markers: `${projected.filter((x) => x.visible).length} visible of ${projected.length} shown, ${NODES.length} in all`,
    picked: selectedId || 'nothing', hover: hoverId || previewId || 'nothing',
    camera: `yaw ${((yaw / DEG) % 360).toFixed(1)}°, pitch ${(pitch / DEG).toFixed(1)}°, zoom ${zoom.toFixed(2)}`,
    spin: SP.describeSpin(spin), spinRecord: SP.normSpin(spin),
    watch: `${watch.mode}: ${watchLines().main}`,
    spider: { linked, version: spiderVersion || null, sharing: liveShared, sample: liveSample, state: spiderLive, word: spiderWord(), lastHeard: spiderSeenAt ? agoShort(spiderSeenAt) : 'never', messages: spiderMsgs },
    layers: Object.assign({}, prefs.layers), calm, theme, labels: showLabels,
  }),
  switches: () => [
    { id: 'calm', serial: 'SPH-B01', label: 'Calm mode', help: 'Fewer effects, same controls.', get: () => calm, set: (v) => { if (calm !== v) toggleCalm(); } },
    { id: 'theme', serial: 'SPH-B02', label: 'Daylight Ops', help: 'The light theme.', get: () => theme === 'light', set: (v) => applyTheme(v ? 'light' : 'dark', true) },
    { id: 'labels', serial: 'SPH-B03', label: 'Desk names on the sphere', help: 'Names beside the balloons and Spider.', get: () => showLabels, set: (v) => { if (showLabels !== v) $('#cam-labels').click(); } },
    { id: 'rooms', serial: 'SPH-B04', label: 'Rooms on the sphere', help: 'Violet diamonds.', get: () => prefs.layers.rooms, set: (v) => setLayer('rooms', v) },
    { id: 'tools', serial: 'SPH-B05', label: 'Tools on the sphere', help: 'Cyan satellites.', get: () => prefs.layers.tools, set: (v) => setLayer('tools', v) },
    { id: 'spider', serial: 'SPH-B06', label: 'Spider on the sphere', help: 'The emblem and MILLENNIUM.', get: () => prefs.layers.spider, set: (v) => setLayer('spider', v) },
    { id: 'paths', serial: 'SPH-B07', label: 'All paths', help: 'Off: only the picked marker’s paths.', get: () => prefs.layers.paths, set: (v) => setLayer('paths', v) },
    { id: 'sound', serial: 'SPH-B08', label: 'Timer sound', help: 'The chime when a timer ends.', get: () => watch.sound, set: (v) => { if (watch.sound !== v) $('#watch-sound').click(); } },
    { id: 'h24', serial: 'SPH-B09', label: '24-hour clock', help: 'Watch and timer end times.', get: () => clock24(), set: (v) => { if (clock24() !== v) $('#watch-24h').click(); } },
    { id: 'hit', serial: 'SPH-B10', label: 'Show hit areas', help: 'Red rings where a click picks a marker.', get: () => debugFlags.hit, set: (v) => { debugFlags.hit = v; wake(); } },
    { id: 'fps', serial: 'SPH-B11', label: 'Frame meter', help: 'Frames a second, draw time and markers, on the sphere.', get: () => debugFlags.fps, set: (v) => { debugFlags.fps = v; wake(); } },
    { id: 'freeze', serial: 'SPH-B12', label: 'Freeze the drift', help: 'The sphere stays still unless you turn it.', get: () => debugFlags.freeze, set: (v) => { debugFlags.freeze = v; wake(); } },
    { id: 'serials', serial: 'SPH-B13', label: 'Pin serials on the page', help: 'Every control shows its serial plate.', get: () => document.body.classList.contains('show-serials'), set: (v) => pinSerials(v) },
  ],
  actions: {
    recheck: probeSpiderBridge,
    recenter,
    decide: letSphereDecide,
    pirouette: () => { pirouette = { start: performance.now(), from: yaw, dur: 1500 }; camGoal = null; wake(); },
    star: () => { shooting = { start: performance.now(), x: W * 0.1, y: H * 0.08, dx: W * 0.4, dy: H * 0.16 }; wake(); },
    drop: spiderDrop,
    intro: () => { introStart = performance.now(); wake(); },
    orbitReset: () => { prefs.orbitDone = false; prefs.seen = []; save(PREFS_KEY, prefs); },
    toast: () => toast('A test toast. It goes away by itself.', 2800, { label: 'Undo', run: () => toast('Undone. Nothing changed.') }),
    sample: (state, step = 2, route = 'browser') => applyLive({ state, step, route, at: Date.now() }, true, true),
    clearSample: () => { liveSample = false; applyLive(realLive.raw, realLive.sharing, false, realLive.details); },
    forget: (key) => { try { localStorage.removeItem(key); } catch (e) { /* private mode */ } },
  },
};
const bayEl = $('#bay');
if (bayEl) {
  bayEl.addEventListener('toggle', () => {
    if (!bayEl.open || bayEl.dataset.loaded) return;
    bayEl.dataset.loaded = 'loading';
    import('./bay.js?v=967924a1cf')
      .then((m) => { m.mount($('#bay-body'), bayAPI); bayEl.dataset.loaded = 'yes'; })
      .catch(() => { $('#bay-body').textContent = 'The developer bay couldn’t load. It needs bay.js next to this page.'; delete bayEl.dataset.loaded; });
  });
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
  // Rev L: every marker, what it does, and Spider's coarse state
  nodes: () => NODES.map((n) => ({
    id: n.id, kind: n.kind, name: n.name, serial: n.serial, route: n.route, url: n.url ? new URL(n.url, location.href).href : null,
    shown: nodeShown(n), status: nodeStatus(n), action: (nodeAction(n) || {}).label || null, links: [...ADJ.get(n.id)],
  })),
  focusNode: (id) => selectNode(id, { source: 'api' }),
  picked: () => selectedId,
  layers: () => Object.assign({}, prefs.layers),
  live: () => ({ linked, version: spiderVersion || null, sharing: liveShared, sample: liveSample, state: spiderLive ? Object.assign({}, spiderLive) : null, word: spiderWord() }),
  // Spider 6.0: its buttons (only when Spider allows them) and its last answer
  command: (cmd) => sendCommand(cmd),
  commandsShown: () => commandsOn,
  lastReply: () => lastReply,
  plates: () => CONTROLS.map((c) => ({ serial: `SPH-${c.s}`, name: c.name, where: c.where, count: $$(c.sel).length })),
  unplated: () => $$(INTERACTIVE).filter((el) => !platesFor(el).length).map((el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + (el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : '')),
  watchState: () => {
    const l = watchLines();
    return {
      mode: watch.mode, text: l.main, period: l.period, sub: l.sub,
      ...watchAngles,
      stopwatch: { running: watch.sw.running, elapsed: swElapsed(), laps: watch.sw.laps.slice(), lapCount: watch.sw.lapBase + watch.sw.laps.length },
      timer: { running: watch.tm.running, left: tmLeft(), set: watch.tm.set, done: watch.tm.done, label: watch.tm.label, ring: timerRing },
      settings: { sound: watch.sound, h24: clock24(), notify: watch.notify },
      recent: watch.recent.slice(),
      extra: watch.extra.map((x) => ({ name: x.name, set: x.set, left: Math.max(0, x.end - Date.now()), done: x.done })),
      focusToday: watch.focus.day === todayKey() ? watch.focus.n : 0,
    };
  },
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
renderAtlas();
renderLayers();
renderPlates();
renderLockCard();
checkTimer(false);
checkExtras(false);
renderWatch();
scheduleWatch();
syncWakeLock();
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
// The home desk and last-opened times set in another tab show here too, and aren't overwritten by this one.
window.addEventListener('storage', (e) => {
  if (e.key !== PREFS_KEY || e.newValue == null) return;
  let v = null;
  try { v = JSON.parse(e.newValue); } catch (err) { return; }
  if (!v || typeof v !== 'object') return;
  prefs.home = DESK_BY_ID.has(v.home) ? v.home : null;
  if (v.opened && typeof v.opened === 'object') prefs.opened = Object.assign({}, prefs.opened, v.opened);
  if (typeof v.labels === 'boolean') { prefs.labels = v.labels; showLabels = v.labels; $('#cam-labels').setAttribute('aria-pressed', String(showLabels)); }
  if (v.homeTipDone) { prefs.homeTipDone = true; $('#home-tip').hidden = true; }
  renderHome();
  renderOpened();
  renderLockCard();
  wake();
});
wake();

console.info(
  '%c   .-""-.\n  /  ()  \\    SPHERE by Caveman Focus, Rev ' + REVISION + '\n  \\      /    You found the console. Hello.\n   \'-..-\'     window.sphereSite has the controls.',
  'color:#e7c35e;font-family:monospace;font-size:12px;line-height:1.4'
);
