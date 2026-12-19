// bay.js -- the SPHERE developer bay. Loaded only when someone opens the bay at the bottom of the page.
// Every switch on the page in one place, live readouts once a second, tools for testing, Spider
// samples that are always labelled as samples, and what this browser has stored.
// It only reads and changes things in this browser: nothing here sends anything anywhere.
// To remove it from a final version: delete this file, the #bay element in index.html, the
// "developer bay" section of site.js and the bay line in tests/stamp.py.

const el = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k.startsWith('data-') || k.startsWith('aria-') || k === 'role') node.setAttribute(k, v);
    else node[k] = v;
  }
  node.append(...kids.filter(Boolean));
  return node;
};
const section = (title, blurb, ...kids) => el('section', { class: 'bay-sec' },
  el('h3', { class: 'bay-h', text: title }), blurb ? el('p', { class: 'bay-blurb', text: blurb }) : null, ...kids);
const fmt = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));
const sizeOf = (key) => { try { const v = localStorage.getItem(key); return v == null ? null : v.length; } catch (e) { return null; } };

export function mount(host, api) {
  host.replaceChildren();
  const live = [];   // things refreshed once a second

  // --- switches: every setting on the page, plus the bay's own
  const switches = el('div', { class: 'bay-switches' });
  const switchList = api.switches();
  const drawSwitches = () => switchList.forEach((s, i) => {
    const b = switches.children[i];
    b.setAttribute('aria-pressed', String(!!s.get()));
  });
  switchList.forEach((s) => {
    switches.append(el('button', {
      type: 'button', class: 'bay-switch', 'data-serial-plate': s.serial,
      onclick: () => { s.set(!s.get()); drawSwitches(); },
    }, el('span', { class: 'bay-switch-name', text: s.label }), el('span', { class: 'bay-switch-help', text: `${s.help} ${s.serial}` })));
  });
  drawSwitches();
  live.push(drawSwitches);

  // --- live readouts
  const dl = el('dl', { class: 'bay-readouts' });
  const rows = {};
  const LABELS = {
    revision: 'Revision', assets: 'Asset versions', online: 'Online', offlineHelper: 'Offline helper', viewport: 'Viewport', canvas: 'Canvas',
    fps: 'Frames a second', drawMs: 'Draw time', markers: 'Markers', picked: 'Picked', hover: 'Under the pointer', camera: 'Camera',
    spin: 'Spin', spinRecord: 'Spin record', watch: 'Watch', spider: 'Spider', layers: 'Layers', calm: 'Calm mode', theme: 'Theme', labels: 'Desk names',
  };
  const drawReadouts = () => {
    const r = api.readouts();
    r.drawMs = `${Number(r.drawMs).toFixed(2)} ms`;
    for (const [k, v] of Object.entries(r)) {
      if (!rows[k]) {
        rows[k] = el('dd', { class: 'bay-val' });
        dl.append(el('div', { class: 'bay-row' }, el('dt', { text: LABELS[k] || k }), rows[k]));
      }
      const text = fmt(v);
      if (rows[k].textContent !== text) rows[k].textContent = text;
    }
  };
  drawReadouts();
  live.push(drawReadouts);

  // --- tools
  const tool = (label, help, run) => el('button', { type: 'button', class: 'btn btn-quiet bay-tool', title: help, onclick: run }, label);
  const A = api.actions;
  const tools = el('div', { class: 'bay-tools' },
    tool('Check Spider again', 'Says hello to Spider in this browser.', A.recheck),
    tool('Recenter', 'Home view, nothing picked.', A.recenter),
    tool('Let the sphere decide', 'Spins and lands on a desk.', A.decide),
    tool('Pirouette', 'One full turn.', A.pirouette),
    tool('Shooting star', 'One star across the night sky.', A.star),
    tool('Drop the spider', 'The masthead spider comes down its thread.', A.drop),
    tool('Replay the intro', 'Markers appear again, one by one.', A.intro),
    tool('Reset orbit complete', 'Pick all six desks again to see the message.', A.orbitReset),
    tool('Test toast', 'A message with an Undo button.', A.toast),
    tool('Copy diagnostics', 'Copies the readouts as text, for a bug report.', async () => {
      const text = JSON.stringify({ at: new Date().toISOString(), ...api.readouts(), errors: api.errors() }, null, 2);
      try { await navigator.clipboard.writeText(text); copied.textContent = 'Copied. It stays on this device until you paste it.'; }
      catch (e) { copied.textContent = 'This browser didn’t allow copying. Use Download diagnostics instead.'; }
    }),
    tool('Download diagnostics', 'Saves the readouts as a file on this device.', () => {
      const blob = new Blob([JSON.stringify({ at: new Date().toISOString(), ...api.readouts(), errors: api.errors() }, null, 2)], { type: 'application/json' });
      const a = el('a', { href: URL.createObjectURL(blob), download: `sphere-diagnostics-${Date.now()}.json` });
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    }),
  );
  const copied = el('p', { class: 'bay-note', role: 'status' });

  // --- Spider samples: always labelled as samples, never as Spider's own words
  const SAMPLES = [['idle', 0, ''], ['thinking', 1, 'ai'], ['browser', 2, 'browser'], ['desktop', 3, 'windows'], ['python', 4, 'python'], ['waiting', 5, 'clicker'], ['done', 6, ''], ['error', 6, '']];
  const samples = el('div', { class: 'bay-tools' },
    ...SAMPLES.map(([state, step, route]) => el('button', {
      type: 'button', class: 'chip chip-small bay-sample', 'data-state': state, onclick: () => A.sample(state, step, route),
    }, el('i', { class: 'sdot', 'data-state': state, 'aria-hidden': 'true' }), state)),
    el('button', { type: 'button', class: 'btn btn-text', onclick: A.clearSample }, 'Clear the sample'),
  );

  // --- storage in this browser
  const storeBody = el('tbody');
  const drawStorage = () => {
    storeBody.replaceChildren(...api.storageKeys.map((key) => {
      const n = sizeOf(key);
      return el('tr', {},
        el('th', { scope: 'row', text: key }),
        el('td', { text: n == null ? 'not set' : `${n.toLocaleString()} characters` }),
        el('td', {}, el('button', {
          type: 'button', class: 'btn btn-text', disabled: n == null,
          onclick: () => { if (window.confirm(`Forget ${key} in this browser? The page reloads after.`)) { A.forget(key); location.reload(); } },
        }, 'Forget')));
    }));
  };
  drawStorage();
  const storage = el('div', { class: 'bay-table-wrap', tabIndex: 0, role: 'region', 'aria-label': 'Stored in this browser' },
    el('table', { class: 'bay-table' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col', text: 'Key' }), el('th', { scope: 'col', text: 'Size' }), el('th', { scope: 'col', text: '' }))), storeBody));

  // --- errors caught on this page
  const errList = el('ul', { class: 'bay-errors' });
  const drawErrors = () => {
    const errs = api.errors();
    const want = errs.length ? errs.map((e) => `${new Date(e.at).toLocaleTimeString()} ${e.text}`) : ['None so far.'];
    if (errList.dataset.sig === want.join('|')) return;
    errList.dataset.sig = want.join('|');
    errList.replaceChildren(...want.map((t) => el('li', { text: t })));
  };
  drawErrors();
  live.push(drawErrors);

  // --- the plates, counted live, so a control without a plate shows up here first
  const plateInfo = el('p', { class: 'bay-note' });
  const drawPlates = () => {
    const missing = window.sphereSite && window.sphereSite.unplated ? window.sphereSite.unplated() : [];
    plateInfo.textContent = missing.length
      ? `Controls without a serial plate: ${missing.join(', ')}`
      : `Every control on the page has a serial plate (${api.plates().length} plates, ${api.nodes().length} markers).`;
  };
  drawPlates();
  live.push(drawPlates);

  host.append(
    section('Switches', 'Every setting on the page, and a few for testing. They stay in this browser.', switches),
    section('Live readouts', 'Refreshed once a second while the bay is open.', dl),
    section('Tools', 'Nothing here sends anything anywhere.', tools, copied),
    section('Spider samples', 'Shows a Spider state on the beacon and the Spider marker, marked as a sample. Clear it to go back to what Spider itself says.', samples),
    section('Stored in this browser', 'Each key, its size, and a way to forget it.', storage),
    section('Errors caught', 'The last 20, newest last.', errList),
    section('Serial plates', null, plateInfo),
    el('aside', { class: 'tab-tips bay-tips', 'aria-label': 'Tips for the developer bay' },
      el('h3', { class: 'tips-title', text: 'Tips' }),
      el('ul', {},
        el('li', { text: 'Frame meter plus Freeze the drift shows what the sphere costs to draw when it sits still. On a 4 GB laptop, calm mode is the cheapest.' }),
        el('li', { text: 'Show hit areas helps when a marker is hard to pick on a phone.' }),
        el('li', { text: 'window.sphereSite in the console has the same controls, for scripts and tests.' }),
        el('li', { text: 'To remove the bay from a final version, follow the note at the top of bay.js.' }))),
  );

  const timer = setInterval(() => {
    if (!host.isConnected) { clearInterval(timer); return; }
    const bay = host.closest('details');
    if (document.hidden || (bay && !bay.open)) return;
    live.forEach((f) => f());
  }, 1000);
}
