# SPHERE — the Caveman Focus front door (`cavemanfocus.si`)

Public front door for **Caveman Focus**, deployed by GitHub Pages from `main` at [https://cavemanfocus.si/](https://cavemanfocus.si/). Merging to `main` publishes it.

All private data and AI work stays inside authenticated **Caveman Focus Cloud HQ** (`https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site`). This page holds no secrets, loads nothing from other sites and has no trackers.

**Current revision L (19 Dec 2026): the Living Network.** The sphere now maps everything the front page links to: the six desks, ten rooms and pages, seven tools that run on the page, and Spider. Pick any marker to see what it is, where it goes before you use it, what will happen, and where that information comes from. Spider 5.1 or newer can show what it is doing, if its owner turns that on. Below the tabs: a card for every marker, a key and map with a serial number for every control, and a developer bay that can be removed. Rev K put the controls in tabs under the sphere; Rev H added hours, minutes, seconds and named presets to the timer.

## The idea

The page is drawn like a shop drawing of an orbit:

- **The sphere** sits inside a graduated ring, like a rotary table. The index mark at the front reads the current angle. Lines on the far side are dashed, the way hidden lines are on a drawing.
- **Numbered balloons** on the sphere are the six desks. The same numbers are the keyboard keys `1`–`6` and the rows of the parts list.
- **Temper colors** (the colors steel turns as it heats: pale straw, straw, bronze, purple, blue, gray) mark the desks in key order.
- **The footer is a title block**: drawing name, owner, revision, material, scale and shortcuts. **Revisions** go by letter, like drawing revisions (see *What's new* on the page).

- **Daylight Ops** is the same drawing as a whiteprint: blue ink on white paper. It follows the device's light or dark setting until someone picks one (button or `T`).

Rev L draws the same drawing as a **living network**, in the colours Spider 5 uses: deep-space ground, electric-blue linework, a violet haze, and gold for what you picked.

- **Markers.** Desks keep their numbered balloons. Rooms are violet diamonds (hollow for sister sites on their own hosts), tools are cyan satellites on the orbit, Spider is the spider emblem in its state colour, and MILLENNIUM is a gray block because it lives inside Spider. Paths join what belongs together; the picked marker's paths turn gold. **Layers** under the dial switch rooms, tools, Spider and paths on or off (desks always stay).
- **The panel beside the dial** (under it on phones) shows the picked marker: its serial, where it goes (*This page*, *cavemanfocus.si*, *Cloud HQ · sign-in*, *Its own host* or *Spider*), what happens (*Works*, *Setup step*, *Not here* or *Offline*, always as a word), the source and age of what it says, and what it connects to. Every marker leads to a working action, a setup step, or an explanation of what is missing.
- **Everything on the sphere** lists one card per marker. **Key & map** explains every marker, line, route, outcome, Spider state and temper colour, maps how SPHERE connects to Cloud HQ, this site, sister sites and Spider, and lists a **serial plate** for every control (`SPH-D` desks, `R` rooms, `T` tools, `S` Spider, `C` controls, `B` bay switches). Serials never change between revisions.
- **Tips** close every tab. Only pages already linked from this page are on the map.

Type is Big Shoulders Display (headlines and readouts) and Atkinson Hyperlegible (everything else), both served from `fonts/` under the SIL Open Font License.

## What this browser remembers

Everything below stays in `localStorage` on the visitor's device. Nothing is sent anywhere.

| Key | What |
|---|---|
| `sphereSpin` | The shared spin record (also synced with Spider) |
| `sphereCalmMode` | Calm mode on or off |
| `sphereTheme` | `light` or `dark`, once chosen. Unset means the page follows the device |
| `sphereFrontDoor` | Visit count, last and home desk, desks visited, label toggle, which layers the sphere shows, when each desk, room or tool was last opened, and today's spin count |
| `sphereWatch` | The watch mode, and the stopwatch and timer, stored as start and end times so a reload or a locked phone doesn't lose them |

## Files

| File | What it is |
|---|---|
| `index.html` | The page, plus meta tags, link previews and the `spider-sphere-site` marker |
| `site.css` | Design tokens and layout; responsive down to 320px; calm mode, reduced motion and print styles |
| `site.js` | Sphere renderer (2D canvas, no libraries), markers and paths, the picked-marker panel, spin drive, Spider handshake and live state, finder, keyboard, serial plates and the `window.sphereSite` API |
| `bay.js` | The developer bay, loaded only when someone opens it. Optional: see *The developer bay* below |
| `spin.js` | Shared spin engine. **Must stay byte-identical** to `spider/extension/lib/spin.js` |
| `404.html` | "Lost in space" page for wrong addresses (uses absolute paths) |
| `fonts/` | Self-hosted woff2 fonts and their licenses |
| `favicon.svg`, `favicon.ico`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `manifest.webmanifest` | Icons and install manifest |
| `og-image.png` | 1200×630 link preview |
| `robots.txt`, `sitemap.xml` | For search engines |
| `CNAME`, `.nojekyll` | GitHub Pages domain and plain static serving |
| `tests/smoke_test.py` | Headless check of the page and the Spider handshake. It runs `tests/more_checks.py` too |
| `tests/stamp.py` | Writes the `?v=` content hashes and the offline list into `index.html`, `site.js` and `sw.js` |
| `.github/workflows/smoke.yml` | Runs the smoke test on every pull request and push to `main`, and checks `spin.js` against Spider's copy |

## Contract with Spider (do not break)

- `<meta name="spider-sphere-site" content="1">` wakes Spider's `extension/sphere-bridge.js` on this page.
- Messages go over `window.postMessage` on channel `spider-sphere`. The site sends `hello` and `set` with `from: 'site'`, and Spider answers with `ready` and `state` with `from: 'spider'`.
- **Optional, Spider 5.1 and newer:** Spider adds `sharing: true | false` and `live: { state, step, route, at } | null` to `state`, and sends `type: 'live'` when either changes. `live` stays `null` and `sharing` stays `false` until its owner turns on *Settings → Connected apps → Show what Spider is doing on the SPHERE website*, which is off by default. Spider's part on this page never reads Spider's settings; it only gets that yes or no. The site keeps those four fields and nothing else: a known state word (`idle`, `thinking`, `research`, `browser`, `desktop`, `python`, `tools`, `waiting`, `paused`, `done`, `error`, `loop`), a step number from 0 to 999, a known route (`browser`, `windows`, `clicker`, `python`, `tools`, `ai`, `you`) and a time no later than now. Anything else becomes `idle`, 999 or no route. A Spider that sends neither field still links for the spin, and the page says 5.1 can show more.
- **Optional, Spider 6.1 and newer:** in a swarm (several tasks at once), `live` may also carry `swarm: { working, waiting, done, total }`, four whole numbers. The site keeps them only when `total` is 1 to 99, cuts each part so the parts never add up to more than `total`, and drops anything else in it. It says them as "Thinking, a swarm of 4 tasks: 2 working, 1 waiting for you, 1 finished"; in a swarm, Spider's step number counts its finished tasks, so the beacon says "a swarm of 4 tasks" instead of a step.
- The spin record is `sphereSpin` (in `chrome.storage.local` for Spider, `localStorage` here). The newest `at` wins, so updates never loop.
- `spin.js` is shared byte-for-byte with Spider.
- Spider's tests call this script API:

```js
window.sphereSite.spin({ turns: 30, rpm: 20 });   // start a spin
window.sphereSite.stopSpin();
window.sphereSite.spinState();                     // { on, rpm, dir, target, base, since, at, by, turns, text, linked, yaw }
window.sphereSite.focusBeacon('workbench');        // tasks, notes, links, images, workbench, hq
window.sphereSite.beacons();
window.sphereSite.revision;                        // 'L'
// Rev L
window.sphereSite.nodes();                         // every marker: id, kind, name, serial, route, url, shown, status, action, links
window.sphereSite.focusNode('timer');              // pick any marker
window.sphereSite.picked();                        // the picked marker's id, or null
window.sphereSite.layers();                        // { rooms, tools, spider, paths }
window.sphereSite.live();                          // { linked, version, sharing, sample, state, word }
window.sphereSite.plates();                        // the serial plates of the page's controls
window.sphereSite.unplated();                      // controls with no plate (the smoke test wants none)
```

Desk ids and every Cloud HQ link are unchanged from Rev C. `#tasks`, `#notes`, `#links`, `#images` (or `#photos`), `#workbench` and `#hq` in the address pick that desk on load, and `#node-<id>` (for example `#node-timer`) picks any other marker.

## The developer bay

The **Developer bay** at the bottom of the page has every switch in one place (calm mode, Daylight Ops, the layers, sound, 24-hour clock, hit areas, a frame meter, freezing the drift, serial plates pinned on the page), live readouts, test tools, Spider samples that are always labelled as samples, what this browser stores (with a way to forget each key), the errors the page caught and a serial-plate check. It only reads and changes things in this browser. `bay.js` loads only when someone opens the bay.

To remove it from a final version, delete `bay.js`, the `#bay` element in `index.html`, the *developer bay* section of `site.js` and the two bay lines in `tests/stamp.py`, then drop the bay checks from `run6` in `tests/more_checks.py`. Nothing else depends on it.

## Run it locally

```sh
python3 -m http.server 8000      # from this folder, then open http://127.0.0.1:8000/
```

Modules need an `http://` address; opening the file directly won't work.

## Check it

```sh
pip install playwright && python3 -m playwright install chromium
python3 tests/stamp.py           # after editing site.js, site.css, spin.js or bay.js: refresh the ?v= versions and sw.js
python3 tests/smoke_test.py      # serves this folder, loads it at 5 sizes in both themes, checks the Spider handshake
```

It fails on console errors, missing files, sideways scrolling, a missing or extra `h1`, a broken handshake, or a broken feature (theme, home desk, shortcuts, last opened, Let the sphere decide, and the watch: time, date, hands, stopwatch, timer, keeping the screen awake, and the whole face fitting on a phone's first screen). Rev L adds: a card for every marker, a route and an outcome on every card, no dead ends, a serial plate for every control, the layers, `[` `]` and Enter, `#node-` links, Spider's live state (only the four coarse fields are kept), the key and the bay. GitHub Actions runs it on every pull request (see `.github/workflows/smoke.yml`), and the screenshots are kept as a build artifact.

**Lighthouse baseline** (3 Dec 2026, Rev E, local run). Scores are performance / accessibility / best practices / SEO:

- Phone: 98 / 100 / 100 / 100
- Desktop: 100 / 100 / 100 / 100

## Ship and roll back

- **Ship:** merge to `main`. GitHub Pages publishes within a few minutes. Then open the site and press `/`, `1` and `Space` to check it.
- **Roll back:** revert the merge commit on `main` (`git revert -m 1 <merge-sha>` and push, or use GitHub's *Revert* button on the pull request). Pages republishes the previous version.
