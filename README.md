# SPHERE — the Caveman Focus front door (`cavemanfocus.si`)

Public front door for **Caveman Focus**, deployed by GitHub Pages from `main` at [https://cavemanfocus.si/](https://cavemanfocus.si/). Merging to `main` publishes it.

All private data and AI work stays inside authenticated **Caveman Focus Cloud HQ** (`https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site`). This page holds no secrets, loads nothing from other sites and has no trackers.

**Current revision: D (3 Dec 2026).** A rebuild of the page, with the Spider contract below kept exactly.

## The idea

The page is drawn like a shop drawing of an orbit:

- **The sphere** sits inside a graduated ring, like a rotary table. The index mark at the front reads the current angle. Lines on the far side are dashed, the way hidden lines are on a drawing.
- **Numbered balloons** on the sphere are the six desks. The same numbers are the keyboard keys `1`–`6` and the rows of the parts list.
- **Temper colors** (the colors steel turns as it heats: pale straw, straw, bronze, purple, blue, gray) mark the desks in key order.
- **The footer is a title block**: drawing name, owner, revision, material, scale and shortcuts. **Revisions** go by letter, like drawing revisions (see *What's new* on the page).

Type is Big Shoulders Display (headlines and readouts) and Atkinson Hyperlegible (everything else), both served from `fonts/` under the SIL Open Font License.

## Files

| File | What it is |
|---|---|
| `index.html` | The page, plus meta tags, link previews and the `spider-sphere-site` marker |
| `site.css` | Design tokens and layout; responsive down to 320px; calm mode, reduced motion and print styles |
| `site.js` | Sphere renderer (2D canvas, no libraries), spin drive, Spider handshake, finder, keyboard and the `window.sphereSite` API |
| `spin.js` | Shared spin engine. **Must stay byte-identical** to `spider/extension/lib/spin.js` |
| `404.html` | "Lost in space" page for wrong addresses (uses absolute paths) |
| `fonts/` | Self-hosted woff2 fonts and their licenses |
| `favicon.svg`, `favicon.ico`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `manifest.webmanifest` | Icons and install manifest |
| `og-image.png` | 1200×630 link preview |
| `robots.txt`, `sitemap.xml` | For search engines |
| `CNAME`, `.nojekyll` | GitHub Pages domain and plain static serving |
| `tests/smoke_test.py` | Headless check of the page and the Spider handshake |

## Contract with Spider (do not break)

- `<meta name="spider-sphere-site" content="1">` wakes Spider's `extension/sphere-bridge.js` on this page.
- Messages go over `window.postMessage` on channel `spider-sphere`. The site sends `hello` and `set` with `from: 'site'`, and Spider answers with `ready` and `state` with `from: 'spider'`.
- The spin record is `sphereSpin` (in `chrome.storage.local` for Spider, `localStorage` here). The newest `at` wins, so updates never loop.
- `spin.js` is shared byte-for-byte with Spider.
- Spider's tests call this script API:

```js
window.sphereSite.spin({ turns: 30, rpm: 20 });   // start a spin
window.sphereSite.stopSpin();
window.sphereSite.spinState();                     // { on, rpm, dir, target, base, since, at, by, turns, text, linked, yaw }
window.sphereSite.focusBeacon('workbench');        // tasks, notes, links, images, workbench, hq
window.sphereSite.beacons();
window.sphereSite.revision;                        // 'D'
```

Desk ids and every Cloud HQ link are unchanged from Rev C. `#tasks`, `#notes`, `#links`, `#images` (or `#photos`), `#workbench` and `#hq` in the address pick that desk on load.

## Run it locally

```sh
python3 -m http.server 8000      # from this folder, then open http://127.0.0.1:8000/
```

Modules need an `http://` address; opening the file directly won't work.

## Check it

```sh
pip install playwright && python3 -m playwright install chromium
python3 tests/smoke_test.py      # serves this folder, loads it at 5 sizes, checks the Spider handshake
```

It fails on console errors, missing files, sideways scrolling, a missing or extra `h1`, or a broken handshake.

## Ship and roll back

- **Ship:** merge to `main`. GitHub Pages publishes within a few minutes. Then open the site and press `/`, `1` and `Space` to check it.
- **Roll back:** revert the merge commit on `main` (`git revert -m 1 <merge-sha>` and push, or use GitHub's *Revert* button on the pull request). Pages republishes the previous version.
