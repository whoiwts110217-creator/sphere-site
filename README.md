# SPHERE website

The Caveman Focus sphere, and a desk of windows on top of it. With Spider in the
same browser, this page and Spider's SPHERE keep the same spin: change it here
and SPHERE follows, change it on SPHERE and this page follows. The top of the
page says whether it is linked. The desk does not send notes, files, or scripts
to Spider. Spider's bridge only passes the spin.

`spin.js` is a copy of Spider's `extension/lib/spin.js`. Keep them identical
(Spider test 69 checks this).

## The desk

Open the page and the sphere is the desktop. Spin starts on the right. On a wide
window, Notes starts at the lower left.

- **Start** (or Ctrl+/ or Alt+S) opens apps, search, and Private HQ. Esc closes it.
- Drag a window by its title. Double-click the title to fill the desk. Drag to an
  edge or corner to snap. Ctrl+Alt and an arrow does the same. Ctrl+Alt+W closes
  the focused window. Ctrl+Alt+] cycles. Ctrl+S saves the note or script in front.
- **Notes, Files, Tasks, Links** stay in this browser (IndexedDB for files,
  local storage for the lists and window positions).
- **Python** runs in the page. Run uses a small desk Python (print, arithmetic,
  lists, if, for-range). Full Python loads [Pyodide](https://pyodide.org) from
  the jsDelivr CDN the first time you press it. Spider's own workbench is the
  helper on your PC. This site does not call it.
- **Shell** is a command line for the same files (`help` lists commands). `spin`
  and `link` use the real spin card and `sphereSite`.
- **Web** opens an address beside the sphere. Some sites refuse to be embedded.
- **Worker** says whether Spider is linked, and what that does and does not share.
- **HQ** is the old private desks, including Dust shortcuts:
  https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site
- On a narrow screen, windows fill the desk and the taskbar switches between them.

## Open it on this PC

Double-click `serve.py`, or run:

```
python serve.py
```

Then open http://127.0.0.1:8000 in Edge or Chrome. `serve.py` is `python -m http.server`
that always sends `.js` as JavaScript (on some Windows PCs Python reads `text/plain` for
`.js` from the registry, and the browser then refuses to run the page's code).

## Put it on your own address

Upload the page anywhere that serves static files. GitHub Pages for this repo
serves https://cavemanfocus.si from `main` (`CNAME` is already set). Merging to
`main` publishes it. There is no build step and no secret.

Spider already lists `https://cavemanfocus.si/*` and `https://www.cavemanfocus.si/*`
in `content_scripts`. The bridge (`extension/sphere-bridge.js`) only wakes on a
page that has `<meta name="spider-sphere-site">`, and it only passes the spin.

Without Spider, the spin is kept in this browser and shared by its tabs of this site.

## For scripts

`window.sphereSite.spin({ turns: 30, rpm: 20 })`, `sphereSite.stopSpin()`, `sphereSite.spinState()`.

`window.sphereDesk.open('notes')` opens a desk window. `sphereDesk.run(code)` runs desk Python.
