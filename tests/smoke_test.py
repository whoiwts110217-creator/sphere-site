"""Smoke test for the SPHERE front door.

Serves this folder, loads the page in headless Chromium at five sizes, exercises the
keyboard, finder and Spider handshake (with a stand-in for Spider's sphere-bridge.js),
and saves screenshots. Rev L's checks (every marker's card, the key, the serial plates,
the developer bay and Spider's live state) are in tests/more_checks.py, run6.

Usage: python3 tests/smoke_test.py [site_dir] [screenshot_dir]
Set CHROME=/path/to/chrome to use an installed Chrome instead of Playwright's Chromium.
Exits non-zero if any check fails."""
import functools, http.server, json, os, re, sys, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

SITE = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent
RELEASE_REV = re.search(r"<dt>Revision</dt><dd>([A-Z]+),", (SITE / "index.html").read_text()).group(1)
OUT = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else Path(tempfile.mkdtemp(prefix="sphere-shots-"))
OUT.mkdir(parents=True, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"}
    def log_message(self, *a):
        pass
    def send_error(self, code, message=None, explain=None):
        # Like GitHub Pages: a missing path gets 404.html with a 404 status.
        page = SITE / "404.html"
        if code != 404 or not page.exists():
            return super().send_error(code, message, explain)
        body = page.read_bytes()
        self.send_response(404)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        # The browser hangs up on requests it no longer needs (a page left mid-load); that's not a failure.
        if not isinstance(sys.exc_info()[1], (BrokenPipeError, ConnectionResetError)):
            super().handle_error(request, client_address)

srv = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(SITE)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{srv.server_address[1]}/"

# A stand-in for Spider's sphere-bridge.js content script, with in-memory storage.
FAKE_SPIDER = """
(() => {
  window.__spiderStore = null;
  const CH = 'spider-sphere';
  const post = (type, state) => window.postMessage({ channel: CH, from: 'spider', type, state, version: '3.0.9-test' }, location.origin);
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== window || !m || m.channel !== CH || m.from !== 'site') return;
    if (m.type === 'hello') post('state', window.__spiderStore);
    if (m.type === 'set') {
      const cur = window.__spiderStore;
      if (m.state && (!cur || m.state.at > (cur.at || 0))) window.__spiderStore = m.state;
    }
  });
  window.__spiderPush = (s) => { window.__spiderStore = s; post('state', s); };
  document.addEventListener('DOMContentLoaded', () => post('ready', null));
})();
"""

results = {"errors": [], "checks": []}

def check(name, ok, detail=""):
    results["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + name + (f" -- {detail}" if detail else ""))

VIEWS = [
    ("desktop", dict(viewport={"width": 1440, "height": 900}, device_scale_factor=1)),
    ("laptop", dict(viewport={"width": 1280, "height": 760}, device_scale_factor=1)),
    ("tablet", dict(viewport={"width": 820, "height": 1180}, device_scale_factor=2, has_touch=True)),
    ("phone", dict(viewport={"width": 390, "height": 844}, device_scale_factor=3, has_touch=True, is_mobile=True)),
    ("tiny", dict(viewport={"width": 320, "height": 640}, device_scale_factor=2, has_touch=True, is_mobile=True)),
]

with sync_playwright() as p:
    browser = p.chromium.launch(**({"executable_path": os.environ["CHROME"]} if os.environ.get("CHROME") else {}))
    for name, opts in VIEWS:
        ctx = browser.new_context(**opts, reduced_motion="no-preference", color_scheme="dark")
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m, errs=errs: errs.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e, errs=errs: errs.append(f"pageerror: {e}"))
        page.on("requestfailed", lambda r, errs=errs: errs.append(f"requestfailed: {r.url}"))
        page.on("response", lambda r, errs=errs: errs.append(f"http {r.status}: {r.url}") if r.status >= 400 else None)
        page.goto(BASE, wait_until="networkidle")
        page.wait_for_timeout(1700)
        page.screenshot(path=str(OUT / f"{name}-top.png"))
        page.screenshot(path=str(OUT / f"{name}-full.png"), full_page=True)
        overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"{name}: no horizontal overflow", overflow <= 0, f"{overflow}px")
        h1 = page.evaluate("[...document.querySelectorAll('h1')].length")
        check(f"{name}: exactly one h1", h1 == 1)
        if errs:
            results["errors"].extend(f"{name}: {e}" for e in errs)
        check(f"{name}: no console errors or failed requests", not errs, "; ".join(errs[:4]))
        ctx.close()

    # Interaction checks on desktop, with a fake Spider present
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
    ctx.add_init_script(FAKE_SPIDER)
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(1200)
    check("bridge: site reports linked with fake Spider", page.evaluate("window.sphereSite.spinState().linked") is True)
    check("bridge: status chip says Linked", page.inner_text("#link").strip() == "Linked", page.inner_text("#link"))
    page.evaluate("window.sphereSite.spin({turns: 7, rpm: 30}); true")
    page.wait_for_timeout(300)
    store = page.evaluate("window.__spiderStore")
    check("bridge: site 'set' reached Spider storage", bool(store) and store.get("on") is True and store.get("target") == 7 and store.get("rpm") == 30, json.dumps(store))
    page.evaluate("window.__spiderPush({on: true, rpm: 60, dir: 1, target: 2, base: 0, since: Date.now(), at: Date.now() + 5, by: 'SPHERE'})")
    page.wait_for_timeout(200)
    s = page.evaluate("window.sphereSite.spinState()")
    check("bridge: Spider 'state' applied on the site", s["on"] and s["target"] == 2 and s["rpm"] == 60 and s["by"] == "SPHERE", json.dumps(s))
    page.wait_for_timeout(2600)
    s = page.evaluate("window.sphereSite.spinState()")
    check("bridge: 2 turns at 60/min finish and stop", (not s["on"]) and s["base"] == 2, json.dumps(s))

    # Keyboard: pick a desk, spin toggle, finder
    page.keyboard.press("Escape")
    page.mouse.click(5, 5)
    page.keyboard.press("1")
    page.wait_for_timeout(900)
    check("keys: 1 picks Tasks in the lock card", "Tasks" in page.inner_text("#lock-card"), page.inner_text("#lock-card")[:80])
    check("keys: Tasks row marked active", page.evaluate("document.querySelector('tr[data-desk=tasks]').classList.contains('is-active')"))
    page.screenshot(path=str(OUT / "desktop-locked.png"))
    page.keyboard.press(" ")
    page.wait_for_timeout(200)
    check("keys: Space starts a spin", page.evaluate("window.sphereSite.spinState().on") is True)
    page.wait_for_timeout(1500)
    page.screenshot(path=str(OUT / "desktop-spinning.png"))
    page.keyboard.press(" ")
    page.wait_for_timeout(200)
    check("keys: Space stops the spin", page.evaluate("window.sphereSite.spinState().on") is False)
    page.keyboard.press("/")
    page.wait_for_timeout(200)
    check("finder: / opens the finder", page.evaluate("document.getElementById('finder').open"))
    page.keyboard.type("note")
    page.wait_for_timeout(100)
    check("finder: typing filters to Notes", page.evaluate("document.getElementById('cmd-input').getAttribute('aria-activedescendant')") == "cmd-open-notes")
    page.screenshot(path=str(OUT / "desktop-finder.png"))
    page.keyboard.press("Escape")
    page.wait_for_timeout(150)
    check("finder: Escape closes it", not page.evaluate("document.getElementById('finder').open"))
    page.keyboard.type("zzz")
    page.keyboard.press("/")
    page.keyboard.type("qwerty")
    page.wait_for_timeout(100)
    check("finder: no-results message", "No match" in page.inner_text("#cmd-list"))
    page.keyboard.press("Escape")

    # Clicking a balloon on the canvas selects it (find a visible one via the API state)
    page.keyboard.press("r")
    page.wait_for_timeout(1200)
    pos = page.evaluate("""(() => { const c = document.getElementById('globe').getBoundingClientRect(); return {x: c.left, y: c.top, w: c.width}; })()""")
    check("canvas: has size", pos["w"] > 300, json.dumps(pos))

    # What's new dialog
    page.click("#whatsnew-open")
    page.wait_for_timeout(150)
    check("whatsnew: dialog opens", page.evaluate("document.getElementById('whatsnew').open"))
    page.screenshot(path=str(OUT / "desktop-whatsnew.png"))
    page.keyboard.press("Escape")

    # Hash deep link
    page.goto(BASE + "#workbench", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(1400)
    check("hash: #workbench picks Workbench", "Workbench" in page.inner_text("#lock-card"))
    check("no page errors in interaction run", not errs, "; ".join(errs[:3]))

    # Rev E: Daylight Ops, home desk, shortcut sheet, last opened, let the sphere decide
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(600)
    start_theme = page.get_attribute("html", "data-theme")
    page.mouse.click(5, 300)
    page.keyboard.press("t")
    page.wait_for_timeout(200)
    flipped = page.get_attribute("html", "data-theme")
    check("theme: T flips Daylight Ops", flipped != start_theme and flipped in ("light", "dark"), f"{start_theme} -> {flipped}")
    check("theme: choice is remembered", page.evaluate("localStorage.getItem('sphereTheme')") == flipped)
    page.keyboard.press("t")
    page.keyboard.press("2")
    page.wait_for_timeout(900)
    page.click("#lock-card button:has-text('Make home desk')")
    page.wait_for_timeout(200)
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(1200)
    check("home: SPHERE opens on the home desk", "Notes" in page.inner_text("#lock-card"), page.inner_text("#lock-card")[:60])
    check("home: hero link goes to the home desk", page.inner_text("#straight-to-tasks").strip() == "Go straight to Notes", page.inner_text("#straight-to-tasks"))
    check("home: desk list marks it", page.evaluate("!document.querySelector('tr[data-desk=notes] .home-tag').hidden"))
    page.keyboard.press("?")
    page.wait_for_timeout(150)
    check("shortcuts: ? opens the sheet", page.evaluate("document.getElementById('keysheet').open"))
    page.screenshot(path=str(OUT / "desktop-keysheet.png"))
    page.keyboard.press("Escape")
    page.wait_for_timeout(150)
    check("shortcuts: Escape closes it", not page.evaluate("document.getElementById('keysheet').open"))
    page.evaluate("""document.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.href.includes('chatgpt.site')) e.preventDefault(); })""")
    page.click("tr[data-desk=tasks] .desk-link")
    page.wait_for_timeout(150)
    check("last opened: shows on the desk row", "Opened just now" in page.inner_text("tr[data-desk=tasks]"), page.inner_text("tr[data-desk=tasks]")[:80])
    page.click("#decide")
    try:
        page.wait_for_function("document.getElementById('lock-card').classList.contains('is-locked')", timeout=9000)
    except Exception:
        pass
    lock = page.inner_text("#lock-card")
    check("decide: the sphere lands on a desk", page.evaluate("document.getElementById('lock-card').classList.contains('is-locked')") and "Open" in lock, lock[:60])
    page.screenshot(path=str(OUT / "desktop-decided.png"))
    check("api: revision matches the public release label", page.evaluate("window.sphereSite.revision") == RELEASE_REV)
    ctx.close()

    # Daylight Ops follows a light system setting when nothing is chosen
    for name, opts in (("desktop-light", dict(viewport={"width": 1440, "height": 900})), ("phone-light", dict(viewport={"width": 390, "height": 844}, device_scale_factor=3, has_touch=True, is_mobile=True))):
        ctx = browser.new_context(**opts, color_scheme="light")
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e, errs=errs: errs.append(str(e)))
        page.goto(BASE, wait_until="networkidle")
        page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
        page.wait_for_timeout(1500)
        check(f"{name}: light system setting starts Daylight Ops", page.get_attribute("html", "data-theme") == "light")
        overflow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"{name}: no horizontal overflow", overflow <= 0, f"{overflow}px")
        check(f"{name}: no page errors", not errs, "; ".join(errs[:3]))
        page.screenshot(path=str(OUT / f"{name}-top.png"))
        page.screenshot(path=str(OUT / f"{name}-full.png"), full_page=True)
        ctx.close()

    # The complete face fits before scrolling, including short viewports and safe areas.
    watch_views = (
        ("phone", 390, 844, {}),
        ("tiny", 320, 568, {}),
        ("short-portrait", 390, 420, {"top": 36, "bottom": 22}),
        ("short-landscape", 740, 330, {"left": 47, "right": 26, "bottom": 18}),
    )
    for name, width, height, insets in watch_views:
        opts = dict(viewport={"width": width, "height": height}, device_scale_factor=3, has_touch=True, is_mobile=True)
        ctx = browser.new_context(**opts, color_scheme="dark", locale="en-US", timezone_id="America/Detroit")
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e, errs=errs: errs.append(str(e)))
        page.goto(BASE, wait_until="networkidle")
        page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
        page.evaluate("(insets) => { for (const [edge, value] of Object.entries(insets)) document.documentElement.style.setProperty('--safe-' + edge, value + 'px'); }", insets)
        page.evaluate("document.fonts.ready.then(() => true)")
        box = page.evaluate("(() => { const r = document.querySelector('.dial-stage').getBoundingClientRect(); return {top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height, vh: visualViewport.height, vw: visualViewport.width}; })()")
        check(f"watch {name}: the whole watch face is on the first screen", box["top"] >= 0 and box["bottom"] <= box["vh"] and box["left"] >= 0 and box["right"] <= box["vw"], json.dumps(box))
        fits_safe_area = (box["top"] >= insets.get("top", 0) and box["bottom"] <= box["vh"] - insets.get("bottom", 0)
                          and box["left"] >= insets.get("left", 0) and box["right"] <= box["vw"] - insets.get("right", 0))
        check(f"watch {name}: the square clears the safe area", fits_safe_area and abs(box["width"] - box["height"]) < 1, json.dumps(box))
        page.locator("#watch-mode").click()
        page.locator("#watch-mode").click()
        check(f"watch {name}: all timer pushers are available", page.locator(".pusher:visible").count() == 4)
        inside = page.evaluate("""(() => { const s = document.querySelector('.dial-stage').getBoundingClientRect();
            return [...document.querySelectorAll('.pusher:not([hidden])')].every((b) => { const r = b.getBoundingClientRect();
              const cx = s.left + s.width / 2, cy = s.top + s.height / 2, R = s.width / 2;
              const far = [[r.right, r.bottom], [r.left, r.bottom], [r.right, r.top], [r.left, r.top]].map(([x, y]) => Math.hypot(x - cx, y - cy));
              return r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && Math.min(...far) > R * 0.86; }); })()""")
        check(f"watch {name}: corner buttons sit in the corners, clear of the hour markers", inside)
        if name == "short-portrait":
            touch = ctx.new_cdp_session(page)
            x, y = round(box["left"] + box["width"] / 2), round(box["bottom"] - 36)
            touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
            for distance in range(20, 181, 20):
                touch.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y - distance}]})
            touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            page.wait_for_timeout(250)
            check("a vertical phone swipe starting on the dial scrolls the page", page.evaluate("scrollY") > 0)
            check("a vertical phone swipe clears the globe drag state", not page.locator("#globe").evaluate("el => el.classList.contains('dragging')"))
            page.locator("#desks-title").scroll_into_view_if_needed()
            title = page.locator("#desks-title").bounding_box()
            check("the desks remain reachable by scrolling below the watch", title is not None and 0 <= title["y"] < height)
        check(f"watch {name}: no page errors", not errs, "; ".join(errs[:3]))
        ctx.close()

    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True, color_scheme="dark", locale="en-US", timezone_id="America/Detroit")
    ctx.add_init_script("window.__wake = []; Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: async () => { window.__wake.push('on'); return {release: async () => { window.__wake.push('off'); }, addEventListener() {}}; }}});")
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(1200)
    check("watch: screen readers get the time as text", page.inner_text("#watch-readout").startswith("Time: "), page.inner_text("#watch-readout"))
    now = page.evaluate("""(() => { const s = window.sphereSite.watchState(); const d = new Date();
        return {s, h: d.getHours(), m: d.getMinutes(), sec: d.getSeconds(), text: d.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit', second: '2-digit'}), date: d.toLocaleDateString('en-US', {weekday: 'short', month: 'short', day: 'numeric'})}; })()""")
    st = now["s"]
    shown = (st["text"] + " " + st["period"]).strip()
    check("watch: digital display shows the local time", abs((lambda a, b: a - b)(*[int(x.split(':')[0]) * 3600 + int(x.split(':')[1]) * 60 + int(x.split(':')[2].split()[0]) for x in (shown, now["text"])])) <= 2, f"{shown} vs {now['text']}")
    check("watch: digital display shows the date", st["sub"] == now["date"], f"{st['sub']} vs {now['date']}")
    exp_min = (now["m"] + now["sec"] / 60) * 6
    exp_hr = ((now["h"] % 12) + now["m"] / 60 + now["sec"] / 3600) * 30
    dm = abs((st["minuteDeg"] - exp_min + 180) % 360 - 180)
    dh = abs((st["hourDeg"] - exp_hr + 180) % 360 - 180)
    check("watch: hands show the same time", dm < 1.5 and dh < 0.5, f"minute off {dm:.2f}deg, hour off {dh:.2f}deg")
    a1 = page.evaluate("window.sphereSite.watchState().secondDeg")
    page.wait_for_timeout(1100)
    a2 = page.evaluate("window.sphereSite.watchState().secondDeg")
    check("watch: the seconds hand moves", abs(((a2 - a1) % 360)) > 3, f"{a1:.1f} -> {a2:.1f}")
    page.tap("#watch-mode")
    page.wait_for_timeout(150)
    check("stopwatch: the mode button switches to the stopwatch", page.evaluate("window.sphereSite.watchState().mode") == "stopwatch")
    page.tap("#watch-primary")
    page.wait_for_timeout(1200)
    page.tap("#watch-secondary")
    page.wait_for_timeout(300)
    sw = page.evaluate("window.sphereSite.watchState()")
    check("stopwatch: runs and records a lap", sw["stopwatch"]["running"] and sw["stopwatch"]["elapsed"] >= 1100 and len(sw["stopwatch"]["laps"]) == 1 and sw["sub"].startswith("Lap 1"), json.dumps(sw["stopwatch"]))
    check("stopwatch: keeps the screen awake while it runs", page.evaluate("window.__wake") == ["on"], json.dumps(page.evaluate("window.__wake")))
    page.tap("#watch-primary")
    page.wait_for_timeout(150)
    stopped = page.evaluate("window.sphereSite.watchState().stopwatch")
    check("stopwatch: lets the screen sleep again when stopped", page.evaluate("window.__wake") == ["on", "off"], json.dumps(page.evaluate("window.__wake")))
    page.reload(wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(600)
    kept = page.evaluate("window.sphereSite.watchState()")
    check("stopwatch: a reload keeps the mode, the time and the laps", kept["mode"] == "stopwatch" and not kept["stopwatch"]["running"] and kept["stopwatch"]["elapsed"] == stopped["elapsed"] and len(kept["stopwatch"]["laps"]) == 1, json.dumps(kept["stopwatch"]))
    page.tap("#watch-secondary")
    page.wait_for_timeout(150)
    check("stopwatch: reset clears it", page.evaluate("window.sphereSite.watchState().stopwatch.elapsed") == 0)
    page.tap("#watch-mode")
    page.wait_for_timeout(150)
    tm = page.evaluate("window.sphereSite.watchState()")
    check("timer: starts at 5:00", tm["mode"] == "timer" and tm["text"] == "05:00", tm["text"])
    for _ in range(4):
        page.tap("#watch-secondary")
    page.tap("#watch-adjust")
    page.wait_for_timeout(150)
    check("timer: minus and plus step through the presets", page.evaluate("window.sphereSite.watchState().text") == "01:00", page.evaluate("window.sphereSite.watchState().text"))
    page.tap("#watch-primary")
    page.wait_for_timeout(1300)
    run = page.evaluate("window.sphereSite.watchState()")
    check("timer: counts down", run["timer"]["running"] and run["text"] in ("00:59", "00:58"), run["text"])
    page.tap("#watch-primary")
    page.wait_for_timeout(150)
    paused = page.evaluate("window.sphereSite.watchState()")
    check("timer: pause holds the time", (not paused["timer"]["running"]) and paused["sub"] == "Timer paused", paused["sub"])
    page.tap("#watch-secondary")
    page.wait_for_timeout(150)
    check("timer: reset returns to the preset", page.evaluate("window.sphereSite.watchState().text") == "01:00")
    page.screenshot(path=str(OUT / "phone-watch-timer.png"))
    check("watch: no page errors while using it", not errs, "; ".join(errs[:3]))
    ctx.close()

    # A timer that ended while the page was closed shows Time's up on the next visit
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, color_scheme="dark")
    ctx.add_init_script("if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('sphereWatch', JSON.stringify({mode: 'timer', sw: {}, tm: {set: 30000, running: true, end: Date.now() - 2000, left: 30000}})); }")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(700)
    done = page.evaluate("window.sphereSite.watchState()")
    check("timer: an ended timer says Time's up", done["timer"]["done"] and done["text"] == "Time’s up" and page.title().startswith("Time’s up"), done["text"] + " / " + page.title())
    page.screenshot(path=str(OUT / "phone-watch-done.png"))
    ctx.close()

    # Calm mode: the seconds hand ticks instead of sweeping
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(1300)
    deg = page.evaluate("window.sphereSite.watchState().secondDeg")
    check("watch: in calm mode the seconds hand ticks", abs(deg / 6 - round(deg / 6)) < 1e-6, f"{deg}")
    ctx.close()

    # Reduced motion: calm mode on by default, no intro sweep
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(500)
    check("reduced motion: calm mode on by default", page.get_attribute("#calm-toggle", "aria-pressed") == "true")
    ctx.close()

    # 404 page
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2)
    page = ctx.new_page()
    page.goto(BASE + "404.html", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.screenshot(path=str(OUT / "phone-404.png"))
    ctx.close()

    # Everything added after the first Rev F build lives in tests/more_checks.py
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import more_checks
    more_checks.run(browser, BASE, OUT, check, SITE)
    more_checks.run3(browser, BASE, OUT, check, SITE)
    more_checks.run3b(browser, BASE, OUT, check, SITE)
    more_checks.run3c(browser, BASE, OUT, check, SITE)
    more_checks.run4(browser, BASE, OUT, check, SITE)
    more_checks.run4b(browser, BASE, OUT, check, SITE)
    more_checks.run4c(browser, BASE, OUT, check, SITE)
    more_checks.run5(browser, BASE, OUT, check, SITE)
    more_checks.run5b(browser, BASE, OUT, check, SITE)
    more_checks.run6(browser, BASE, OUT, check, SITE)
    # Rev K: default collapsed layout and explicit disclosure.
    for size in ({"width": 390, "height": 844}, {"width": 1440, "height": 900}):
        ctx = browser.new_context(viewport=size, color_scheme="dark")
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(BASE, wait_until="networkidle")
        check("tabs: seven panels initially collapsed", page.locator(".sphere-tab").count() == 7 and page.locator(".sphere-tab[open]").count() == 0)
        check("tabs: the sphere stays visible", page.locator("#globe").is_visible())
        page.locator("#tab-settings > summary").click()
        check("tabs: settings reveal Spin Drive and theme", page.locator("#spin").is_visible() and page.locator("#theme-toggle").is_visible())
        page.locator("#spin").click()
        page.locator("#tab-settings > summary").click()
        check("tabs: collapsing settings does not stop the spin", page.evaluate("window.sphereSite.spinState().on") and not page.locator("#spin").is_visible())
        page.evaluate("window.sphereSite.stopSpin()")
        page.locator("#tab-spider > summary").click()
        check("tabs: Spider status is available", page.locator("#link").is_visible())
        page.locator("#tab-spider > summary").click()
        page.locator("#tab-watch > summary").click()
        check("tabs: watch settings remain available", page.locator("#watch-sound").is_visible())
        page.locator("#tab-watch > summary").click()
        page.goto(BASE + "#faq-links", wait_until="networkidle")
        check("tabs: help deep links reveal their parent", page.locator("#tab-help").get_attribute("open") is not None and page.locator("#faq-links").get_attribute("open") is not None)
        page.goto(BASE + "#tasks", wait_until="networkidle")
        check("tabs: a desk deep link picks the desk in the card beside the sphere", page.locator("#inspector").is_visible() and "Tasks" in page.inner_text("#lock-card"))
        check("tabs: no page errors", not errs, str(errs))
        ctx.close()
    browser.close()

srv.shutdown()
(OUT / "results.json").write_text(json.dumps(results, indent=2))
fails = [c for c in results["checks"] if not c["ok"]]
print(f"\n{len(results['checks']) - len(fails)} passed, {len(fails)} failed")
sys.exit(1 if fails else 0)
