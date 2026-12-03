# SPHERE — Caveman Focus Orbital Workspace (`cavemanfocus.si`)

Public interactive 3D SPHERE front door for **Caveman Focus**, deployed via GitHub Pages at [https://cavemanfocus.si/](https://cavemanfocus.si/).

All private data and AI workflows remain strictly inside authenticated **Caveman Focus Cloud HQ** (`https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site`).

## Architecture & Files

The site is pure static HTML, CSS, and ES modules with zero build step and zero runtime dependencies:

- `index.html` — Orbital workspace layout, accessible navigation dock (`Tasks`, `Notes`, `Links`, `Images`, `Workbench`, and `Full Workspace & Dust`), Quick Jump command palette (`/` or `Ctrl+K`), and `<meta name="spider-sphere-site" content="1">` bridge marker.
- `site.css` — Responsive dark orbital design system, glass surfaces, and `prefers-reduced-motion` support.
- `site.js` — 60fps 3D geodesic sphere projection, interactive orbital beacons, smooth camera slerp/inertia, honest Spider 3.0 handshake, and Spin Drive controller.
- `spin.js` — Shared deterministic clock-based spin state engine (kept byte-for-byte identical to `spider/extension/lib/spin.js`).
- `CNAME` / `.nojekyll` — GitHub Pages domain (`cavemanfocus.si`) and static serving configuration.

## Spider 3.0 Live Spin Sync

- With **Spider 3.0+** loaded in desktop Chrome or Edge (`https://cavemanfocus.si/*` is pre-listed in `extension/manifest.json`), `extension/sphere-bridge.js` wakes on `<meta name="spider-sphere-site">` and bidirectionally syncs `sphereSpin` (`chrome.storage.local`) with this page.
- Without Spider (for example on iPhone, Safari, or another browser profile), the site runs cleanly in **Standalone · Local Browser Sync** mode (`localStorage` sync across tabs) while all Cloud HQ desks remain directly accessible.

## Script & Test API

```js
window.sphereSite.spin({ turns: 30, rpm: 20 });
window.sphereSite.stopSpin();
window.sphereSite.spinState();
window.sphereSite.focusBeacon('workbench');
```
