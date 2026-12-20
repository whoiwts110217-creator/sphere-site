"""More front-door checks, run by smoke_test.py (so CI covers them).

Each section checks one improvement from the ledger. Call run(browser, BASE, OUT, check, SITE)."""
import datetime
import json, struct
from pathlib import Path

HQ = "https://caveman-focus-cloud-hq.whoiwts110217.chatgpt.site"
PHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, is_mobile=True, locale="en-US", timezone_id="America/Detroit")
IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"
# Count oscillators and capture clipboard writes, so sound and copying can be checked headless.
PROBES = """
window.__osc = 0; window.__copied = [];
(() => { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { const o = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__osc++; return o.apply(this, arguments); }; } })();
try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied.push(String(t)); } } }); } catch (e) {}
"""


def png_size(path):
    with open(path, "rb") as fh:
        head = fh.read(24)
    return struct.unpack(">II", head[16:24])


def tall_enough(page, selector, min_h=44, min_w=0):
    return page.evaluate("""([sel, h, w]) => { const els = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length);
        return {n: els.length, small: els.filter((e) => { const r = e.getBoundingClientRect(); return r.height < h - 0.5 || r.width < w - 0.5; })
          .map((e) => (e.id || e.textContent.trim().slice(0, 20)) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height))}; }""", [selector, min_h, min_w])


def run(browser, BASE, OUT, check, SITE):
    state = lambda page: page.evaluate("window.sphereSite.watchState()")

    # ---------------------------------------------------------------- short links on the 404 page
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    ctx.route(HQ + "/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<title>HQ</title>"))
    ctx.route(HQ, lambda r: r.fulfill(status=200, content_type="text/html", body="<title>HQ</title>"))
    page = ctx.new_page()
    page.goto(BASE + "tasks")
    page.wait_for_url(HQ + "/?desk=tasks", timeout=5000)
    ok1 = page.url == HQ + "/?desk=tasks"
    page.goto(BASE + "photos/")
    page.wait_for_url(HQ + "/?desk=images", timeout=5000)
    check("short links: /tasks and /photos open those desks", ok1 and page.url == HQ + "/?desk=images", page.url)
    page.goto(BASE + "stopwatch")
    page.wait_for_url(BASE, timeout=5000)
    page.wait_for_timeout(600)
    sw_mode = state(page)["mode"]
    page.goto(BASE + "timer/10")
    page.wait_for_url(BASE, timeout=5000)
    page.wait_for_timeout(600)
    st = state(page)
    check("short links: /stopwatch and /timer/10 open the watch that way", sw_mode == "stopwatch" and st["mode"] == "timer" and st["timer"]["set"] == 600000, f"{sw_mode} / {st['mode']} {st['timer']['set']}")
    check("watch links are one-shot: the address loses the #, so a reload keeps your choice", page.url == BASE, page.url)
    # Recover the legacy hosting URL without changing the stored timer duration.
    page.goto(BASE + "cgi-sys/defaultwebpage.cgi")
    page.wait_for_url(BASE, timeout=5000)
    page.wait_for_function("window.sphereSite && window.sphereSite.watchState().mode === 'time'", timeout=5000)
    recovered = state(page)
    check("legacy hosting URL recovers to the watch and keeps the timer preset", page.url == BASE and recovered["mode"] == "time" and recovered["timer"]["set"] == 600000, page.url)
    page.goto(BASE + "no-such-page")
    page.wait_for_timeout(300)
    where = page.evaluate("(() => { const p = document.getElementById('lost-path'); return p && !p.hidden ? document.getElementById('lost-where').textContent : ''; })()")
    check("404: says which address wasn't found", where == "/no-such-page", where)
    small = tall_enough(page, "a", 44, 44)
    check("404 phone: every link is at least 44px tall", small["n"] >= 8 and not small["small"], json.dumps(small))
    ctx.close()

    ctx = browser.new_context(**PHONE, color_scheme="light")
    page = ctx.new_page()
    page.goto(BASE + "missing", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    look = page.evaluate("""(() => { const c = document.querySelector('.l-body'); const f = getComputedStyle(c).fill;
        const n = f.match(/\\d+/g).slice(0, 3).map(Number); return {fill: f, light: n.reduce((a, b) => a + b, 0) > 600, meta: document.querySelector('meta[name=theme-color]').content}; })()""")
    page.screenshot(path=str(OUT / "phone-404-light.png"))
    check("404 in Daylight Ops: the drawing and Safari's bar turn light", look["light"] and look["meta"] == "#f4f7fb", json.dumps(look))
    ctx.close()

    # ---------------------------------------------------------------- Safari's bar color before any script runs
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, color_scheme="light")
    page = ctx.new_page()
    page.route("**/site.js*", lambda r: r.abort())
    page.goto(BASE, wait_until="domcontentloaded")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    meta = page.evaluate("document.querySelector('meta[name=theme-color]').content")
    check("theme color: Daylight Ops tints Safari's bar from the first paint", meta == "#f4f7fb", meta)
    check("home screen: the icon is named SPHERE on iPhone", page.evaluate("document.querySelector('meta[name=apple-mobile-web-app-title]')?.content") == "SPHERE")
    ctx.close()

    # ---------------------------------------------------------------- app manifest: maskable icons and shortcuts
    man = json.loads((SITE / "manifest.webmanifest").read_text())
    mask = [i for i in man["icons"] if i.get("purpose") == "maskable"]
    sizes_ok = all((SITE / i["src"]).exists() and "%dx%d" % png_size(SITE / i["src"]) == i["sizes"] for i in man["icons"] if i["type"] == "image/png")
    check("manifest: maskable icons for Android home screens", len(mask) == 2 and sizes_ok and man.get("id") == "/", json.dumps(mask))
    sc = man.get("shortcuts", [])
    check("manifest: home screen shortcuts for the stopwatch and timers", [s["url"] for s in sc] == ["./#stopwatch", "./#timer", "./#timer-10"])

    # ---------------------------------------------------------------- watch hash links
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE + "#stopwatch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(500)
    a = state(page)["mode"]
    page.goto(BASE + "#timer", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    b = state(page)["mode"]
    page.goto(BASE + "#watch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    c = state(page)["mode"]
    check("hash links: #stopwatch, #timer and #watch pick the watch mode", (a, b, c) == ("stopwatch", "timer", "time"), f"{a} {b} {c}")
    page.goto(BASE + "#timer-25", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    st = state(page)
    check("hash links: #timer-25 sets a 25-minute timer", st["mode"] == "timer" and st["timer"]["set"] == 25 * 60000 and not st["timer"]["running"], json.dumps(st["timer"]))
    ctx.close()

    # ---------------------------------------------------------------- phone tap targets, one check per area
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(700)
    r = tall_enough(page, ".parts a")
    check("phone: desk names and the Job Rooms link are 44px tall", r["n"] == 7 and not r["small"], json.dumps(r))
    r = tall_enough(page, "#straight-to-tasks")
    check("phone: the Go straight to link is 44px tall", r["n"] == 1 and not r["small"], json.dumps(r))
    r1, r2 = tall_enough(page, "#spinreset"), tall_enough(page, ".chip-small", 44, 44)
    check("phone: spin Reset and the turn chips are 44px or more", not r1["small"] and r2["n"] == 4 and not r2["small"], json.dumps([r1, r2]))
    r = tall_enough(page, ".title-block button")
    check("phone: What's new and All shortcuts are 44px tall", r["n"] >= 1 and not r["small"], json.dumps(r))
    page.evaluate("window.sphereSite.focusBeacon('workbench')")
    page.wait_for_timeout(500)
    r = tall_enough(page, "#lock-card a, #lock-card button")
    check("phone: every button in the picked-desk card is 44px tall", r["n"] == 5 and not r["small"], json.dumps(r))
    sizes = page.evaluate("[...document.querySelectorAll('#spinturns, #cmd-input, #timer-min, #timer-sec')].map((e) => parseFloat(getComputedStyle(e).fontSize))")
    check("phone: typing in any box doesn't make Safari zoom (16px text or more)", len(sizes) == 4 and min(sizes) >= 16, json.dumps(sizes))
    page.click("#find-open")
    page.wait_for_timeout(200)
    r = tall_enough(page, "#finder-close, #cmd-list li")
    check("phone: the finder's Close and every result are 44px tall", r["n"] >= 10 and not r["small"], json.dumps(r))
    page.keyboard.press("Escape")
    ctx.close()

    # ---------------------------------------------------------------- iPhone: Add to Home Screen tip
    ctx = browser.new_context(**PHONE, user_agent=IPHONE_UA, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(400)
    shown = page.is_visible("#home-tip")
    page.screenshot(path=str(OUT / "iphone-home-tip.png"))
    page.click("#home-tip-close")
    page.reload(wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    check("iPhone: a tip explains Add to Home Screen, and Got it hides it for good", shown and not page.is_visible("#home-tip"))
    ctx.close()
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    check("iPhone tip: not shown on other phones", not page.is_visible("#home-tip"))
    ctx.close()

    # ---------------------------------------------------------------- the watch panel
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    ctx.add_init_script(PROBES)
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "#stopwatch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(500)
    empty = page.is_visible("#laps-empty")
    page.tap("#watch-primary")
    for wait in (250, 450, 150):
        page.wait_for_timeout(wait)
        page.tap("#watch-secondary")
    page.wait_for_timeout(100)
    rows = page.evaluate("[...document.querySelectorAll('#laps-body tr:not(#lap-live)')].map((tr) => tr.innerText.replace(/\\s+/g, ' ').trim())")
    page.screenshot(path=str(OUT / "phone-laps.png"))
    check("laps: the list shows every lap, newest first", empty and len(rows) == 3 and rows[0].startswith("Lap 3") and rows[2].startswith("Lap 1"), json.dumps(rows))
    check("laps: the fastest and slowest laps are marked", any("Fastest" in x for x in rows) and any("Slowest" in x for x in rows), json.dumps(rows))
    page.tap("#laps-copy")
    page.wait_for_timeout(200)
    copied = page.evaluate("window.__copied.slice(-1)[0] || ''")
    check("laps: Copy laps puts them on the clipboard", copied.startswith("Stopwatch ") and "Lap 1  " in copied and "Lap 3  " in copied, copied[:80])
    page.tap("#watch-primary")
    page.tap("#watch-mode")
    page.wait_for_timeout(150)
    page.fill("#timer-min", "7")
    page.fill("#timer-sec", "30")
    page.tap("#timer-start")
    page.wait_for_timeout(1200)
    st = state(page)
    check("timer: type minutes and seconds, then start", st["timer"]["running"] and st["timer"]["set"] == 450000 and st["text"] in ("07:29", "07:28"), json.dumps(st["timer"]) + " " + st["text"])
    title = page.title()
    check("timer: the tab title counts down while it runs", title.startswith("07:2") and " left · " in title, title)
    before = state(page)["timer"]["left"]
    page.tap("#timer-plus")
    page.wait_for_timeout(100)
    after = state(page)["timer"]["left"]
    check("timer: Add 1 minute while it runs", 59000 <= after - before <= 61000, f"{before} -> {after}")
    page.tap("#watch-primary")
    page.tap("#watch-secondary")
    page.reload(wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(400)
    check("timer: a typed length survives a reload", state(page)["timer"]["set"] == 450000, str(state(page)["timer"]["set"]))
    # Sound off: a finished timer makes no sound; sound on: it does.
    page.tap("#watch-sound")
    page.fill("#timer-min", "0")
    page.fill("#timer-sec", "1")
    page.tap("#timer-start")
    page.wait_for_timeout(1700)
    quiet = page.evaluate("window.__osc")
    off_pressed = page.get_attribute("#watch-sound", "aria-pressed")
    page.tap("#watch-sound")
    page.tap("#timer-start")
    page.wait_for_timeout(1700)
    loud = page.evaluate("window.__osc")
    check("sound: the Sound switch silences the timer chime, and turns it back on", off_pressed == "false" and quiet == 0 and loud > 0 and state(page)["settings"]["sound"], f"off={quiet} on={loud}")
    page.tap("#watch-mode")
    page.wait_for_timeout(100)
    page.tap("#watch-24h")
    page.wait_for_timeout(150)
    st = page.evaluate("(() => { const s = window.sphereSite.watchState(); return {text: s.text, period: s.period, h: new Date().getHours(), h24: s.settings.h24}; })()")
    check("clock: the 24-hour switch shows 24-hour time", st["h24"] and st["period"] == "" and int(st["text"].split(":")[0]) == st["h"], json.dumps(st))
    page.reload(wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    check("clock: the 24-hour choice is remembered", state(page)["settings"]["h24"] is True and state(page)["period"] == "")
    page.tap("#watch-mode")
    page.tap("#watch-mode")
    page.fill("#timer-min", "0")
    page.fill("#timer-sec", "2")
    # Start 0.1 s past a clock second: the old once-a-second tick would then finish about 0.9 s late.
    late = page.evaluate("""() => new Promise((done) => setTimeout(() => { const t0 = Date.now(); document.getElementById('timer-start').click();
        const iv = setInterval(() => { if (window.sphereSite.watchState().timer.done) { clearInterval(iv); done(Date.now() - t0 - 2000); } }, 4); }, (1100 - Date.now() % 1000) % 1000))""")
    check("timer: ends on the dot, not up to a second late", -5 <= late <= 120, f"{late}ms late")
    check("watch panel: no page errors", not errs, "; ".join(errs[:3]))
    ctx.close()

    # ---------------------------------------------------------------- keyboard and finder for the watch
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(500)
    page.mouse.click(5, 300)
    page.keyboard.press("w")
    page.keyboard.press("s")
    page.wait_for_timeout(300)
    page.keyboard.press("l")
    page.keyboard.press("s")
    page.wait_for_timeout(100)
    mid = state(page)
    page.keyboard.press("x")
    page.wait_for_timeout(100)
    end = state(page)
    sheet = page.inner_text("#keysheet")
    check("keys: W, S, L and X run the watch, and the shortcut sheet lists them",
          mid["mode"] == "stopwatch" and not mid["stopwatch"]["running"] and len(mid["stopwatch"]["laps"]) == 1 and mid["stopwatch"]["elapsed"] > 200
          and end["stopwatch"]["elapsed"] == 0 and all(k in sheet for k in ("Switch the watch", "Record a lap", "Reset the stopwatch")), json.dumps(mid["stopwatch"]))
    page.keyboard.press("/")
    page.keyboard.type("timer 12")
    page.wait_for_timeout(150)
    first = page.inner_text("#cmd-list li:first-child")
    page.keyboard.press("Enter")
    page.wait_for_timeout(300)
    st = state(page)
    check("finder: typing 'timer 12' starts a 12-minute timer", "Start a 12:00 timer" in first and st["timer"]["running"] and st["timer"]["set"] == 720000, first)
    ctx.close()


# ==================================================================== batch 3
NOTIFY_PROBE = """
window.__notes = []; window.__hidden = false;
Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden });
class FakeNote { constructor(t, o) { window.__notes.push({ title: t, body: (o || {}).body || '' }); } }
FakeNote.permission = 'granted'; FakeNote.requestPermission = async () => 'granted';
window.Notification = FakeNote;
"""


def ring_pixel(page):
    """Colour of the bezel at three o'clock, where the timer ring passes."""
    return page.evaluate("""(() => { const c = document.getElementById('globe'); const r = c.getBoundingClientRect();
        const k = c.width / r.width, S = Math.min(r.width, r.height), fr = S * 0.5;
        const x = Math.round((r.width / 2 + fr * 0.975) * k), y = Math.round((r.height / 2) * k);
        const d = c.getContext('2d').getImageData(x - 1, y - 1, 3, 3).data; let best = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] - d[i + 2] > best[0] + best[1] - best[2]) best = [d[i], d[i + 1], d[i + 2]];
        return best; })()""")


def run3(browser, BASE, OUT, check, SITE):
    state = lambda page: page.evaluate("window.sphereSite.watchState()")

    # Countdown ring on the bezel, focus timer and break, recent timers, clock-time countdowns
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    ctx.add_init_script(PROBES)
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "#timer-10", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(400)
    before = ring_pixel(page)
    page.tap("#watch-primary")
    page.wait_for_timeout(500)
    after = ring_pixel(page)
    st = state(page)
    page.screenshot(path=str(OUT / "phone-timer-ring.png"))
    straw = after[0] > 150 and after[1] > 120 and after[2] < 140
    check("timer ring: the time left shows as a ring on the bezel", straw and not (before[0] > 150 and before[2] < 140) and 0.95 < st["timer"]["ring"] <= 1, f"{before} -> {after}, ring {st['timer']['ring']:.3f}")
    page.tap("#watch-secondary")
    page.wait_for_timeout(200)
    page.tap("#timer-focus")
    page.wait_for_timeout(300)
    st = state(page)
    check("focus: Focus 25 starts a 25-minute focus timer", st["timer"]["running"] and st["timer"]["set"] == 1500000 and st["timer"]["label"] == "Focus" and st["sub"] == "Focus running", json.dumps(st["timer"]) + " " + st["sub"])
    # Let it finish quickly: rewrite its end time, as a returning visit would find it
    page.evaluate("(() => { const w = JSON.parse(localStorage.getItem('sphereWatch')); w.tm.end = Date.now() + 600; localStorage.setItem('sphereWatch', JSON.stringify(w)); })()")
    page.reload(wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.wait_for_function("window.sphereSite.watchState().timer.done", timeout=4000)
    page.wait_for_timeout(200)
    st = state(page)
    brk = page.is_visible("#timer-break")
    fc = page.inner_text("#focus-count") if page.is_visible("#focus-count") else ""
    check("focus: when it ends, you get a Take a 5-minute break button", brk and st["sub"].startswith("Focus"), st["sub"])
    check("focus: today's focus sessions are counted", st["focusToday"] == 1 and fc == "One focus session today.", fc)
    page.tap("#timer-break")
    page.wait_for_timeout(200)
    st = state(page)
    check("focus: the break is a 5-minute timer named Break", st["timer"]["running"] and st["timer"]["set"] == 300000 and st["timer"]["label"] == "Break", json.dumps(st["timer"]))
    page.tap("#watch-primary")
    page.tap("#watch-secondary")
    page.wait_for_timeout(150)
    for v in ("3", "4"):
        page.fill("#timer-min", v)
        page.fill("#timer-sec", "0")
        page.tap("#timer-start")
        page.wait_for_timeout(150)
        page.tap("#watch-primary")
        page.tap("#watch-secondary")
        page.wait_for_timeout(150)
    chips = page.evaluate("[...document.querySelectorAll('#timer-quick [data-recent]')].map((b) => b.textContent)")
    page.click("#timer-quick [data-recent]")
    page.wait_for_timeout(150)
    st = state(page)
    check("recent timers: typed lengths come back as one-tap chips", chips == ["04:00", "03:00"] and st["timer"]["running"] and st["timer"]["set"] == 240000, json.dumps(chips))
    page.tap("#watch-primary")
    page.tap("#watch-secondary")
    check("timer panel: no page errors", not errs, "; ".join(errs[:3]))
    ctx.close()

    # A typed duration can be reviewed or saved without starting a countdown.
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE + "#timer-5", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.fill("#timer-hours", "2")
    page.fill("#timer-min", "15")
    page.fill("#timer-sec", "")
    check("duration preview treats a cleared field as zero", "2:15:00" in page.inner_text("#timer-duration-preview"))
    page.fill("#timer-sec", "60")
    page.tap("#timer-apply")
    check("out-of-range seconds are explained on the focused field", page.get_attribute("#timer-sec", "aria-invalid") == "true"
          and page.evaluate("document.activeElement.id") == "timer-sec"
          and "0 to 59" in page.inner_text("#timer-duration-error"))
    check("a rejected duration preserves the configured countdown", state(page)["timer"]["set"] == 300000)
    page.tap("#timer-restore")
    check("restore recovers the configured clock fields", page.input_value("#timer-hours") == "0" and page.input_value("#timer-min") == "5")
    page.fill("#timer-min", "90")
    page.tap("#timer-apply")
    check("setting duration preserves total-minute entry and leaves the timer idle", state(page)["timer"]["set"] == 5400000
          and not state(page)["timer"]["running"]
          and page.input_value("#timer-hours") == "1" and page.input_value("#timer-min") == "30")
    page.tap(".timer-library summary")
    page.fill("#timer-preset-name", "Bench timer")
    page.tap("#timer-preset-save")
    check("a named preset uses the reviewed duration", "Bench timer · 1:30:00" in page.inner_text("#timer-preset-select"))
    page.tap("#timer-preset-favorite")
    page.reload(wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    check("the favorite preset survives reload on the face", page.inner_text("#watch-favorite") == "Bench timer")
    page.tap("#watch-favorite")
    check("starting remains a separate deliberate timer action", state(page)["timer"]["running"] and state(page)["timer"]["set"] == 5400000)
    check("the countdown identifies the active preset", "Bench timer running" in page.inner_text("#watch-readout"))
    ctx.close()

    # Minute adjustments preserve the configured repeat and show a cross-date deadline.
    ctx = browser.new_context(**PHONE)
    page = ctx.new_page()
    page.clock.install(time=datetime.datetime.fromisoformat("2026-12-04T23:58:00-05:00"))
    page.goto(BASE + "#timer-5", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.tap("#timer-start")
    check("the end time includes the day when a timer crosses midnight", "Dec 5" in page.inner_text("#timer-ends"))
    deadline = lambda: page.evaluate("JSON.parse(localStorage.getItem('sphereWatch')).tm.end")
    before = deadline()
    page.tap("#timer-plus")
    check("adding a minute moves the deadline while preserving the configured length",
          deadline() == before + 60000 and state(page)["timer"]["set"] == 300000)
    page.tap("#timer-minus")
    check("subtracting a minute restores the previous deadline", deadline() == before)
    page.tap("#watch-primary")
    check("paused timers show their remaining time instead of an end date", "Paused with" in page.inner_text("#timer-ends"))
    page.fill("#timer-min", "0")
    page.fill("#timer-sec", "20")
    page.tap("#timer-start")
    page.tap("#timer-minus")
    check("subtracting near zero leaves a valid one-second countdown",
          deadline() - page.evaluate("Date.now()") in range(1, 1001))
    page.clock.fast_forward(2000)
    page.tap("#timer-repeat")
    check("a completed timer repeats its configured length",
          state(page)["timer"]["running"] and state(page)["timer"]["set"] == 20000)
    ctx.close()

    # Finder: count down to a clock time
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark", locale="en-US", timezone_id="America/Detroit")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    target = page.evaluate("(() => { const d = new Date(Date.now() + 2 * 3600e3); return {h: d.getHours(), m: d.getMinutes()}; })()")
    h12 = target["h"] % 12 or 12
    q = f"until {h12}:{target['m']:02d} {'pm' if target['h'] >= 12 else 'am'}"
    page.mouse.click(5, 300)
    page.keyboard.press("/")
    page.keyboard.type(q)
    page.wait_for_timeout(150)
    first = page.inner_text("#cmd-list li:first-child")
    page.keyboard.press("Enter")
    page.wait_for_timeout(200)
    st = state(page)
    left = st["timer"]["left"]
    check("finder: 'until 3:45 pm' counts down to that time", first.startswith("Count down to") and st["timer"]["running"] and 2 * 3600e3 - 61000 <= left <= 2 * 3600e3, f"{q!r}: {first!r}, left {left}")
    ctx.close()

    # Stopwatch: the lap in progress counts up at the top of the list
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE + "#stopwatch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.tap("#watch-primary")
    page.wait_for_timeout(200)
    page.tap("#watch-secondary")
    page.wait_for_timeout(250)
    a = page.evaluate("(() => { const r = document.querySelector('#laps-body tr'); return r && r.id === 'lap-live' ? r.innerText : ''; })()")
    page.wait_for_timeout(400)
    b = page.evaluate("(() => { const r = document.querySelector('#laps-body tr'); return r && r.id === 'lap-live' ? r.innerText : ''; })()")
    page.tap("#watch-primary")
    page.wait_for_timeout(150)
    gone = page.evaluate("!document.getElementById('lap-live')")
    check("laps: the lap in progress counts up at the top while it runs", a.startswith("Lap 2") and b.startswith("Lap 2") and a != b and gone, f"{a!r} / {b!r}")
    ctx.close()

    # Landscape phone: the whole watch face fits
    ctx = browser.new_context(viewport={"width": 844, "height": 390}, device_scale_factor=2, has_touch=True, is_mobile=True, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(500)
    box = page.evaluate("(() => { const r = document.querySelector('.dial-stage').getBoundingClientRect(); return {top: r.top, bottom: r.bottom, vh: innerHeight}; })()")
    page.screenshot(path=str(OUT / "landscape-top.png"))
    check("landscape phone: the whole watch face is on the first screen", box["top"] >= 0 and box["bottom"] <= box["vh"], json.dumps(box))
    ctx.close()

    # Two tabs stay in step
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
    p1, p2 = ctx.new_page(), ctx.new_page()
    p1.goto(BASE + "#stopwatch", wait_until="networkidle")
    p2.goto(BASE, wait_until="networkidle")
    p1.click("#watch-primary")
    p1.wait_for_timeout(500)
    seen = p2.evaluate("window.sphereSite.watchState().stopwatch")
    p2.locator("#tab-watch > summary").click()
    p2.click("#watch-24h")
    p2.wait_for_timeout(300)
    still = p1.evaluate("window.sphereSite.watchState().stopwatch.running")
    check("two tabs: a stopwatch started in one shows in the other, and isn't undone by it", seen["running"] and still, json.dumps(seen))
    p1.mouse.click(5, 300)
    p1.keyboard.press("t")
    p1.wait_for_timeout(300)
    theme1, theme2 = p1.get_attribute("html", "data-theme"), p2.get_attribute("html", "data-theme")
    check("two tabs: Daylight Ops switches in every open tab", theme1 == theme2 == "light", f"{theme1} {theme2}")
    p1.evaluate("window.sphereSite.focusBeacon('notes')")
    p1.wait_for_timeout(600)
    p1.locator("#tab-desks > summary").click()
    p1.click("#lock-card button:has-text('Make home desk')")
    p1.wait_for_timeout(300)
    p2.evaluate("""document.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a && a.href.includes('chatgpt.site')) e.preventDefault(); })""")
    p2.locator("#tab-desks > summary").click()
    p2.click("tr[data-desk=tasks] .desk-link")
    p2.locator("#tab-help > summary").click()
    p2.wait_for_timeout(300)
    stored = p2.evaluate("JSON.parse(localStorage.getItem('sphereFrontDoor')).home")
    link = p2.inner_text("#straight-to-tasks")
    check("two tabs: a home desk set in one tab shows in the other and isn't lost", stored == "notes" and link == "Go straight to Notes", f"{stored} / {link}")
    ctx.close()

    # Alerts in other tabs (where the browser supports them)
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
    ctx.add_init_script(NOTIFY_PROBE)
    page = ctx.new_page()
    page.goto(BASE + "#timer", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    vis = page.is_visible("#watch-notify")
    page.click("#watch-notify")
    page.wait_for_timeout(200)
    on = page.get_attribute("#watch-notify", "aria-pressed")
    page.fill("#timer-min", "0")
    page.fill("#timer-sec", "1")
    page.click("#timer-start")
    page.evaluate("window.__hidden = true")
    page.wait_for_timeout(1600)
    notes = page.evaluate("window.__notes")
    check("alerts: with Alert in other tabs on, a timer that ends while you're away notifies you", vis and on == "true" and len(notes) == 1 and notes[0]["title"] == "Time’s up", json.dumps(notes))
    ctx.close()
    ctx = browser.new_context(**PHONE, user_agent=IPHONE_UA, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    check("alerts: the switch is hidden on iPhone, where Safari tabs can't show them", not page.is_visible("#watch-notify"))
    ctx.close()


def run3b(browser, BASE, OUT, check, SITE):
    state = lambda page: page.evaluate("window.sphereSite.watchState()")
    import stamp
    bad = stamp.stamp(check_only=True)
    check("assets: every CSS and JS link carries its current version, so phones never mix old and new", not bad, "; ".join(bad) + (" (run python3 tests/stamp.py)" if bad else ""))

    # Offline: after one visit, the page and the watch open without a connection
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_function("navigator.serviceWorker && navigator.serviceWorker.controller", timeout=10000)
    revision = page.evaluate("window.sphereSite.revision")
    ctx.set_offline(True)
    page.reload(wait_until="load")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(800)
    ok = page.evaluate("rev => window.sphereSite?.revision === rev", revision)
    page.evaluate("window.sphereSite.watchState()")
    note = page.is_visible("#net-note")
    page.screenshot(path=str(OUT / "phone-offline.png"))
    check("offline: after one visit, the page and the watch open without a signal", ok and not errs, "; ".join(errs[:2]))
    page.click("#straight-to-tasks")
    page.wait_for_timeout(300)
    stayed = page.url.startswith(BASE)
    toast = page.inner_text("#toast") if page.is_visible("#toast") else ""
    check("offline: the page says so, and desk links explain instead of failing", note and stayed and "offline" in toast, toast)
    ctx.set_offline(False)
    page.evaluate("window.dispatchEvent(new Event('online'))")
    page.wait_for_timeout(100)
    check("offline: the note goes away when the connection is back", not page.is_visible("#net-note"))
    ctx.close()

    # A running timer says when it ends
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE + "#timer-10", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.tap("#watch-primary")
    page.wait_for_timeout(200)
    ends = page.inner_text("#timer-ends") if page.is_visible("#timer-ends") else ""
    want = page.evaluate("new Date(Date.now() + 600000 - 250).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})")
    check("timer: shows the clock time it will end", ends == f"Ends at {want}.", f"{ends!r} vs {want!r}")
    keys = page.evaluate("getComputedStyle(document.querySelector('.tb-keys')).display")
    check("phone: the footer skips keyboard shortcuts on touch-only phones", keys == "none", keys)
    ctx.close()
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    check("desktop: the footer still lists the keyboard shortcuts", page.evaluate("getComputedStyle(document.querySelector('.tb-keys')).display") != "none")
    ctx.close()


def run3c(browser, BASE, OUT, check, SITE):
    state = lambda page: page.evaluate("window.sphereSite.watchState()")
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE + "#stopwatch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.click("#watch-primary")
    page.wait_for_timeout(1300)
    title = page.title()
    check("stopwatch: the tab title shows the running time", title.startswith("Stopwatch 00:01 · "), title)
    page.evaluate("window.scrollTo(0, document.querySelector('#desks').offsetTop)")
    page.wait_for_timeout(500)
    chip = page.inner_text("#mast-watch-text") if page.is_visible("#mast-watch") else ""
    page.click("#mast-watch")
    page.wait_for_timeout(900)
    back = page.evaluate("(() => { const r = document.getElementById('globe').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })()")
    check("masthead: scrolled away, it shows the running stopwatch, and a tap brings the watch back", chip.startswith("00:0") and back, chip)
    page.click("#watch-primary")
    ctx.close()

    fits = []
    for w, h in ((320, 640), (390, 844)):
        ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, has_touch=True, is_mobile=True, color_scheme="dark")
        page = ctx.new_page()
        page.goto(BASE + "#timer-10", wait_until="networkidle")
        page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
        page.wait_for_timeout(300)
        page.tap("#watch-primary")
        page.evaluate("window.scrollTo(0, 1600)")
        page.wait_for_timeout(500)
        fits.append((w, page.is_visible("#mast-watch"), page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth"),
                     page.evaluate("Math.round(document.querySelector('.masthead-actions').getBoundingClientRect().right)")))
        page.screenshot(path=str(OUT / f"mast-watch-{w}.png"))
        ctx.close()
    check("masthead: the running timer fits the masthead on small phones", all(s and o <= 0 and r <= w for w, s, o, r in fits), json.dumps(fits))

    # When time's up, the watch shows it even if it was on the clock
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE + "#timer", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.fill("#timer-min", "0")
    page.fill("#timer-sec", "1")
    page.click("#timer-start")
    page.click("#watch-mode")
    page.wait_for_timeout(200)
    was = state(page)["mode"]
    page.wait_for_timeout(1400)
    st = state(page)
    check("timer: when time's up, the watch switches from the clock to show it", was == "time" and st["mode"] == "timer" and st["text"] == "Time’s up", f"{was} -> {st['mode']} {st['text']}")
    ctx.close()

    # /focus and #focus ready a 25-minute focus timer
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE + "focus")
    page.wait_for_url(BASE, timeout=5000)
    page.wait_for_timeout(500)
    st = state(page)
    check("short links: /focus readies a 25-minute focus timer", st["mode"] == "timer" and st["timer"]["set"] == 1500000 and st["timer"]["label"] == "Focus" and not st["timer"]["running"] and st["sub"] == "Focus", json.dumps(st["timer"]) + " " + st["sub"])
    ctx.close()

    # Windows high contrast: pressed buttons stay visibly pressed
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, forced_colors="active")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    outs = page.evaluate("[...document.querySelectorAll('button[aria-pressed=true]')].filter((b) => b.getClientRects().length).map((b) => getComputedStyle(b).outlineStyle)")
    check("high contrast: pressed buttons keep a visible outline", len(outs) >= 3 and all(o == "solid" for o in outs), json.dumps(outs))
    ctx.close()

    # FAQ about the watch, and the finder telling screen readers how many matches
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE + "#faq-watch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    opened = page.evaluate("document.getElementById('faq-watch').open")
    text = page.inner_text("#faq-watch")
    check("questions: a plain answer on how the watch behaves when a phone locks", opened and "locks" in text and "Add to Home Screen" in text)
    page.mouse.click(5, 300)
    page.keyboard.press("/")
    page.keyboard.type("note")
    page.wait_for_timeout(200)
    n = page.evaluate("document.querySelectorAll('#cmd-list [role=option]:not([aria-disabled])').length")
    status = page.inner_text("#cmd-status")
    page.keyboard.type("zzzz")
    page.wait_for_timeout(150)
    none = page.inner_text("#cmd-status")
    check("finder: screen readers hear how many matches there are", status == (f"{n} matches." if n != 1 else "1 match.") and none == "No matches.", f"{status} / {none}")
    ctx.close()


SHARE_PROBE = "window.__shared = []; navigator.share = async (d) => { window.__shared.push(d); };"
WAKE_PROBE = "window.__wake = []; Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: async () => { window.__wake.push('on'); return {release: async () => { window.__wake.push('off'); }, addEventListener() {}}; }}});"


def run4(browser, BASE, OUT, check, SITE):
    import re
    state = lambda page: page.evaluate("window.sphereSite.watchState()")

    # Undo a reset; the chime repeats until you touch the page
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    ctx.add_init_script(PROBES)
    page = ctx.new_page()
    page.goto(BASE + "#stopwatch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.tap("#watch-primary")
    page.wait_for_timeout(300)
    page.tap("#watch-secondary")
    page.wait_for_timeout(300)
    page.tap("#watch-primary")
    before = state(page)["stopwatch"]
    page.tap("#watch-secondary")
    page.wait_for_timeout(150)
    reset = state(page)["stopwatch"]
    page.click("#toast .toast-action")
    page.wait_for_timeout(150)
    after = state(page)["stopwatch"]
    check("undo: an accidental stopwatch reset can be undone", reset["elapsed"] == 0 and after["elapsed"] == before["elapsed"] and after["laps"] == before["laps"], json.dumps([before, after]))
    page.goto(BASE + "#timer-10", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.tap("#watch-primary")
    page.wait_for_timeout(1200)
    page.tap("#watch-secondary")
    page.wait_for_timeout(150)
    page.click("#toast .toast-action")
    page.wait_for_timeout(150)
    st = state(page)["timer"]
    check("undo: a timer reset by mistake keeps running after Undo", st["running"] and 590000 <= st["left"] <= 599500, json.dumps(st))
    page.tap("#watch-primary")
    page.tap("#watch-secondary")
    page.fill("#timer-min", "0")
    page.fill("#timer-sec", "1")
    page.tap("#timer-start")
    page.wait_for_timeout(1500)
    first = page.evaluate("window.__osc")
    page.wait_for_timeout(5300)
    second = page.evaluate("window.__osc")
    page.keyboard.press("Shift")
    page.wait_for_timeout(5300)
    third = page.evaluate("window.__osc")
    check("chime: it repeats until you touch the page or press a key", first > 0 and second >= 2 * first and third == second, f"{first} -> {second} -> {third}")
    ctx.close()

    # Phones share laps and desk links through the share sheet
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    ctx.add_init_script(SHARE_PROBE)
    page = ctx.new_page()
    page.goto(BASE + "#stopwatch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.tap("#watch-primary")
    page.wait_for_timeout(200)
    page.tap("#watch-secondary")
    page.tap("#watch-primary")
    label = page.inner_text("#laps-copy")
    page.tap("#laps-copy")
    page.wait_for_timeout(150)
    page.evaluate("window.sphereSite.focusBeacon('images')")
    page.wait_for_timeout(500)
    link_label = page.inner_text("#lock-card .lock-small button:nth-child(2)")
    page.tap("#lock-card .lock-small button:nth-child(2)")
    page.wait_for_timeout(150)
    shared = page.evaluate("window.__shared")
    check("share: on phones, laps go to the share sheet", label == "Share laps" and shared and shared[0]["text"].startswith("Stopwatch "), f"{label} {json.dumps(shared)[:120]}")
    check("share: on phones, a desk link goes to the share sheet", link_label == "Share link" and len(shared) == 2 and shared[1].get("url", "").endswith("#images"), f"{link_label} {json.dumps(shared)[-120:]}")
    ctx.close()

    # Keep screen on
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    ctx.add_init_script(WAKE_PROBE)
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    vis = page.is_visible("#watch-awake")
    page.tap("#watch-awake")
    page.wait_for_timeout(200)
    on = page.evaluate("window.__wake.slice()")
    page.reload(wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(400)
    kept = page.evaluate("window.__wake.slice()")
    page.tap("#watch-awake")
    page.wait_for_timeout(200)
    off = page.evaluate("window.__wake.slice()")
    check("watch: Keep screen on holds the screen awake, and is remembered", vis and on == ["on"] and kept == ["on"] and off == ["on", "off"], json.dumps([on, kept, off]))
    ctx.close()

    # The whole desk row opens its desk
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="dark")
    ctx.route(HQ + "/**", lambda r: r.fulfill(status=200, content_type="text/html", body="<title>HQ</title>"))
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.click("tr[data-desk=notes] td:last-child")
    page.wait_for_url(HQ + "/?desk=notes", timeout=5000)
    check("desks: clicking anywhere on a desk row opens that desk", page.url == HQ + "/?desk=notes", page.url)
    ctx.close()

    # Questions: the short links, listed where people can find them
    keys = set(re.findall(r"'?([a-z0-9-]+)'?: (?:HQ|ROOMS|'/)", (SITE / "404.html").read_text()))
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.goto(BASE + "#faq-links", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    paths = page.evaluate("[...document.querySelectorAll('#faq-links a')].map((a) => new URL(a.href).pathname)")
    ctx.close()
    ctx = browser.new_context(**PHONE)
    page = ctx.new_page()
    page.goto(BASE + "#faq-links", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(200)
    r = tall_enough(page, "#faq-links a", 44, 44)
    check("phone: the short links in Questions are easy to tap", r["n"] >= 10 and not r["small"], json.dumps(r))
    listed = [p.strip("/").split("/")[0] for p in paths]
    check("questions: the short links are listed, and each one works", len(paths) >= 10 and all(k in keys for k in listed), json.dumps([p for p, k in zip(paths, listed) if k not in keys]))
    ctx.close()


def run4b(browser, BASE, OUT, check, SITE):
    import os
    w, h = png_size(SITE / "og-image.png")
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.goto(BASE, wait_until="domcontentloaded")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    alt = page.evaluate("document.querySelector('meta[property=\"og:image:alt\"]').content")
    ctx.close()
    check("link previews: show the watch, at 1200x630 and small enough for messaging apps",
          (w, h) == (1200, 630) and os.path.getsize(SITE / "og-image.png") < 300_000 and "watch" in alt, f"{w}x{h}, {os.path.getsize(SITE / 'og-image.png')} bytes, alt: {alt[:60]}")


def run4c(browser, BASE, OUT, check, SITE):
    state = lambda page: page.evaluate("window.sphereSite.watchState()")
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    ctx.add_init_script(PROBES)
    page = ctx.new_page()
    page.clock.install()
    errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    page.goto(BASE + "#timer-10", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.tap("#watch-primary")
    page.click("#extra-add summary")
    page.fill("#extra-name", "Primer")
    page.fill("#extra-min", "30")
    page.click("#extra-start")
    page.wait_for_timeout(300)
    row = page.inner_text("#extra-list li").replace("\n", " ").replace("\t", " ")
    st = state(page)
    check("more timers: a named timer runs beside the main one", st["timer"]["running"] and len(st["extra"]) == 1 and row.startswith("Primer") and ("29:5" in row or "30:00" in row), row)
    page.tap("#watch-primary")   # pause the main timer; only Primer runs on
    page.clock.fast_forward("30:02")
    page.wait_for_timeout(400)
    toast = page.inner_text("#toast") if page.is_visible("#toast") else ""
    row = page.inner_text("#extra-list li").replace("\n", " ").replace("\t", " ")
    check("more timers: each one chimes and says its name when it ends", "Primer: time’s up." in toast and "Time’s up" in row and page.evaluate("window.__osc") > 0, f"{toast!r} / {row!r}")
    page.click("#extra-list [data-remove]")
    page.wait_for_timeout(150)
    page.screenshot(path=str(OUT / "phone-more-timers.png"))
    check("more timers: Clear removes a finished one", state(page)["extra"] == [] and not page.is_visible("#extra-list"))
    check("more timers: no page errors", not errs, "; ".join(errs[:3]))
    ctx.close()

    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    phone = page.evaluate("[getComputedStyle(document.querySelector('.spider-phone')).display, getComputedStyle(document.querySelector('#bridge-panel .panel-actions')).display]")
    ctx.close()
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    desk = page.evaluate("[getComputedStyle(document.querySelector('.spider-phone')).display, getComputedStyle(document.querySelector('#bridge-panel .panel-actions')).display]")
    ctx.close()
    check("phone: the Spider panel shrinks to one line, since Spider is a desktop extension", phone == ["block", "none"] and desk[0] == "none" and desk[1] != "none", json.dumps([phone, desk]))


def run5(browser, BASE, OUT, check, SITE):
    # Battery saver: on a wrist with the screen held awake, an untouched page draws 20 times a second
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, reduced_motion="no-preference", color_scheme="dark")
    ctx.add_init_script(WAKE_PROBE + "window.__frames = 0; const _cr = CanvasRenderingContext2D.prototype.clearRect; CanvasRenderingContext2D.prototype.clearRect = function () { window.__frames++; return _cr.apply(this, arguments); };")
    page = ctx.new_page()
    page.goto(BASE + "#stopwatch", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.tap("#watch-primary")
    fps = lambda: page.evaluate("new Promise((r) => { const a = window.__frames; setTimeout(() => r(window.__frames - a), 1000); })")
    busy = fps()
    page.wait_for_timeout(10500)
    idle = fps()
    page.keyboard.press("Shift")
    back = fps()
    page.tap("#watch-primary")
    check("battery: with the screen held awake and nobody touching it, the watch draws 20 times a second", busy >= 40 and 12 <= idle <= 24 and back >= 40, f"{busy} -> {idle} -> {back} frames a second")
    ctx.close()

    # Back to automatic: Daylight Ops follows the device again
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, color_scheme="light")
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.mouse.click(5, 300)
    page.keyboard.press("t")
    page.wait_for_timeout(150)
    forced = page.get_attribute("html", "data-theme")
    page.keyboard.press("/")
    page.keyboard.type("match device")
    page.wait_for_timeout(150)
    page.keyboard.press("Enter")
    page.wait_for_timeout(150)
    stored = page.evaluate("localStorage.getItem('sphereTheme')")
    page.reload(wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    after = page.get_attribute("html", "data-theme")
    check("theme: the finder can hand Daylight Ops back to the device's setting", forced == "dark" and stored is None and after == "light", f"{forced} / {stored} / {after}")
    page.mouse.click(5, 300)
    page.keyboard.press("/")
    page.keyboard.type("photos open")
    page.wait_for_timeout(150)
    first = page.inner_text("#cmd-list li:first-child")
    check("finder: every word counts, in any order ('photos open' finds Open Photos)", first.startswith("Open Photos"), first)
    page.locator("#cmd-input").fill("phots")
    check("finder: a small spelling error still finds Photos", page.inner_text("#cmd-list li:first-child").startswith("Open Photos"))
    page.locator("#cmd-input").fill("taks")
    check("finder: a missing letter or transposition still finds Tasks", page.inner_text("#cmd-list li:first-child").startswith("Open Tasks"))
    page.locator("#cmd-input").fill("notes")
    check("finder: an exact desk name is ranked first", page.inner_text("#cmd-list li:first-child").startswith("Open Notes"))
    page.keyboard.press("Escape")
    ctx.close()

    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(BASE + "#%E0%A4%A", wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_function("window.sphereSite && window.sphereSite.watchState().mode === 'time'")
    page.locator("#find-open").click()
    check("malformed bookmark: startup and finder remain usable", page.locator("#finder").is_visible() and not errors, str(errors))
    ctx.close()


def run5b(browser, BASE, OUT, check, SITE):
    state = lambda page: page.evaluate("window.sphereSite.watchState()")
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    ctx.add_init_script(PROBES)
    laps = list(range(1000, 100000, 1000))[:99]
    ctx.add_init_script("if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('sphereWatch', JSON.stringify({mode: 'stopwatch', sw: {running: true, start: Date.now() - 100000, acc: 0, laps: %s}, tm: {}})); }" % json.dumps(laps))
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    page.wait_for_timeout(300)
    page.tap("#watch-secondary")
    page.wait_for_timeout(120)
    page.tap("#watch-secondary")
    page.wait_for_timeout(150)
    st = state(page)
    top = page.evaluate("document.querySelector('#laps-body tr:not(#lap-live) th').textContent")
    check("laps: past 99 laps, the numbers keep counting (Lap 101, not Lap 99)", st["stopwatch"]["lapCount"] == 101 and len(st["stopwatch"]["laps"]) == 99 and top == "Lap 101" and st["sub"].startswith("Lap 101"), f"{st['stopwatch']['lapCount']} {top} {st['sub']}")
    page.tap("#watch-primary")
    page.tap("#laps-copy")
    page.wait_for_timeout(150)
    copied = page.evaluate("window.__copied.slice(-1)[0] || ''").split("\n")[0]
    today = page.evaluate("new Date().toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'})")
    check("laps: copied laps say the date and time they were taken", today in copied and " at " in copied, copied)
    ctx.close()
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    page = ctx.new_page()
    page.goto(BASE, wait_until="networkidle")
    page.evaluate("document.querySelectorAll('.sphere-tab').forEach(tab => tab.open = true)")
    ph = page.get_attribute("#cmd-input", "placeholder")
    sheet = page.evaluate("document.getElementById('keysheet').textContent")
    check("finder: it says you can type a time like 10 min or until 5 pm", "10 min" in ph and "until 5 pm" in sheet, ph)
    ctx.close()


# A stand-in for Spider 5.1's sphere-bridge.js: the spin as before, plus the coarse live state
# (a state word, a step number and a route) when the owner shares it. version and live are set per test.
LIVE_SPIDER = """
(() => {
  const CH = 'spider-sphere';
  window.__fake = { version: '5.1.0-test', spin: null, live: null, sharing: null, siteTypes: [], commands: null, sent: [] };
  const post = (type, extra) => {
    const f = window.__fake;
    const m = Object.assign({ channel: CH, from: 'spider', type, version: f.version }, extra || {});
    if (type === 'state') m.state = f.spin;
    if (f.sharing !== null) { m.live = f.live; m.sharing = f.sharing; if (f.details) m.details = true; }
    if (f.commands !== null) m.commands = f.commands;
    window.postMessage(m, location.origin);
  };
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (e.source !== window || !m || m.channel !== CH || m.from !== 'site') return;
    window.__fake.siteTypes.push(m.type);
    if (m.type === 'hello') post('state');
    if (m.type === 'set' && m.state) window.__fake.spin = m.state;
    // Spider 6.0: a button pressed on the site; Spider answers in one line
    if (m.type === 'command') { window.__fake.sent.push(m.command); post('reply', { id: m.id, ok: true, text: 'Spider did ' + m.command + '.' }); }
  });
  window.__livePush = (live, sharing, details) => { window.__fake.live = live; window.__fake.sharing = sharing; window.__fake.details = details === true; post('live'); };
  window.__cmdPush = (on) => { window.__fake.commands = on; post('live'); };
  document.addEventListener('DOMContentLoaded', () => post('ready'));
})();
"""


def run6(browser, BASE, OUT, check, SITE):
    """Rev L, the Living Network: every marker has a card, a route, an outcome and a serial;
    Spider's coarse state shows when Spider shares it; the key, the plates and the bay."""
    def watch_errors(page):
        errs = []
        page.on("console", lambda m: errs.append(f"console.{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: errs.append(f"pageerror: {e}"))
        return errs

    # ---------------------------------------------------------------- desktop, no Spider in this browser
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark", locale="en-US")
    ctx.add_init_script(PROBES)
    page = ctx.new_page()
    errs = watch_errors(page)
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(900)
    nodes = page.evaluate("window.sphereSite.nodes()")
    plates = page.evaluate("window.sphereSite.plates()")
    kinds = sorted(set(n["kind"] for n in nodes))
    check("map: the sphere carries the six desks plus rooms, tools and Spider", len(nodes) >= 25 and kinds == ["desk", "room", "spider", "tool"] and sum(n["kind"] == "desk" for n in nodes) == 6, f"{len(nodes)} {kinds}")
    serials = [n["serial"] for n in nodes] + [p["serial"] for p in plates]
    check("map: every marker and every control has its own serial", len(serials) == len(set(serials)) and all(s.startswith("SPH-") for s in serials), json.dumps([s for s in serials if serials.count(s) > 1][:6]))
    cards = page.evaluate("""[...document.querySelectorAll('.node-card')].map((c) => ({id: c.dataset.node, route: (c.querySelector('.route-tag') || {}).textContent || '',
        level: (c.querySelector('.status-tag') || {dataset: {}}).dataset.level || '', act: (c.querySelector('.nc-actions a, .nc-actions button') || {}).textContent || '',
        why: (c.querySelector('.nc-why') || {}).textContent || ''}))""")
    check("map: one card per marker in Everything on the sphere", sorted(c["id"] for c in cards) == sorted(n["id"] for n in nodes), f"{len(cards)} cards")
    check("map: every card says where it goes before you use it", all(c["route"].strip() for c in cards), json.dumps([c["id"] for c in cards if not c["route"].strip()]))
    dead = [c["id"] for c in cards if c["level"] not in ("works", "setup", "missing", "offline") or not (c["act"].strip() or c["why"].strip())]
    check("map: every marker leads to a working action, a setup step or an explanation", not dead, json.dumps(dead))
    away = [n for n in nodes if n["route"] == "away"]
    check("map: links to other hosts are marked as their own host", len(away) == 3 and all(not n["url"].startswith(BASE) for n in away), json.dumps([n["url"] for n in away]))
    hrefs = page.evaluate("[...document.querySelectorAll('a[href]')].map((a) => a.href)") + [n["url"] or "" for n in nodes]
    check("map: the private playtest and Lantern Ridge stay off the page", not [h for h in hrefs if "/cue" in h or "lantern-ridge" in h], "")

    # The panel beside the sphere: a room, a tool and Spider
    # Picked the way a person does it: the card's name in Everything on the sphere.
    # (The API, like Rev K's focusBeacon, leaves the address alone.)
    page.click(".node-card[data-node='poho-lobby'] .nc-pick")
    page.wait_for_timeout(500)
    insp = page.evaluate("({serial: document.querySelector('#insp-serial').textContent, route: document.querySelector('#insp-route').textContent, source: document.querySelector('#insp-source').textContent, hash: location.hash})")
    check("inspector: a sister site shows its host before you go, and where that comes from", insp["serial"] == "SPH-R05" and "poho-guest-lobby" in insp["route"] and "own host" in insp["route"].lower() and "Rev" in insp["source"], json.dumps(insp))
    check("inspector: picking a marker gives it a link of its own", insp["hash"] == "#node-poho-lobby", insp["hash"])
    page.click("#lock-card .lock-small button:has-text('Copy link')")
    page.wait_for_timeout(150)
    copied = page.evaluate("window.__copied.slice(-1)[0] || ''")
    check("inspector: Copy link copies the marker's own link", copied.endswith("#node-poho-lobby"), copied)
    page.evaluate("window.sphereSite.focusNode('stopwatch')")
    page.wait_for_timeout(300)
    page.click("#lock-card .btn-open")
    page.wait_for_timeout(200)
    check("inspector: a tool's button runs it right here", page.evaluate("window.sphereSite.watchState().mode") == "stopwatch")
    page.evaluate("window.sphereSite.focusNode('spider')")
    page.wait_for_timeout(300)
    sp = page.evaluate("({level: document.querySelector('#insp-status').dataset.level, act: (document.querySelector('#lock-card .btn-open') || {}).textContent || ''})")
    check("inspector: Spider without a link is a setup step, with the steps one click away", sp["level"] == "setup" and sp["act"] == "How to link Spider", json.dumps(sp))
    page.click("#lock-card .btn-open")
    page.wait_for_timeout(300)
    check("inspector: How to link Spider opens the steps", page.evaluate("document.getElementById('tab-spider').open && document.querySelector('#tab-spider .howto').open"))
    page.evaluate("document.getElementById('tab-spider').open = false; window.scrollTo(0, 0)")
    page.wait_for_timeout(300)

    # Keys: [ and ] step through every marker; Enter uses the picked one
    page.keyboard.press("Escape")
    page.focus("#globe")
    seen = []
    for _ in range(len(nodes)):
        page.keyboard.press("]")
        seen.append(page.evaluate("window.sphereSite.picked()"))
    page.keyboard.press("]")
    again = page.evaluate("window.sphereSite.picked()")
    page.keyboard.press("[")
    back = page.evaluate("window.sphereSite.picked()")
    check("keys: ] steps through every marker and comes back round, [ steps back", sorted(seen) == sorted(n["id"] for n in nodes) and again == seen[0] and back == seen[-1], f"{len(set(seen))} seen, {again}, {back}")
    page.evaluate("window.sphereSite.focusNode('timer')")
    page.wait_for_timeout(200)
    page.focus("#globe")
    page.keyboard.press("Enter")
    page.wait_for_timeout(200)
    check("keys: Enter on the sphere uses the picked tool", page.evaluate("window.sphereSite.watchState().mode") == "timer")

    # Layers: what the sphere shows, remembered in this browser
    page.click("[data-layer=rooms]")
    page.wait_for_timeout(200)
    st = page.evaluate("({layers: window.sphereSite.layers(), off: document.querySelectorAll('.node-card.is-off').length, shown: window.sphereSite.nodes().filter((n) => n.shown).length})")
    check("layers: Rooms off takes the ten rooms off the sphere and marks their cards", not st["layers"]["rooms"] and st["off"] == 10 and st["shown"] == len(nodes) - 10, json.dumps(st))
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(500)
    kept = page.evaluate("window.sphereSite.layers().rooms")
    page.evaluate("window.sphereSite.focusNode('updates')")
    page.wait_for_timeout(200)
    check("layers: the choice is remembered, and picking a hidden room brings rooms back", kept is False and page.evaluate("window.sphereSite.layers().rooms") is True and page.evaluate("window.sphereSite.picked()") == "updates")
    page.goto(BASE + "#node-stopwatch", wait_until="networkidle")
    page.wait_for_timeout(500)
    check("hash: #node-stopwatch picks the stopwatch on the sphere", page.evaluate("window.sphereSite.picked()") == "stopwatch")

    # The key, the plates and the bay
    key = page.evaluate("""({cards: document.querySelectorAll('.legend-card').length, routes: [...document.querySelectorAll('.legend-card .route-tag')].map((e) => e.dataset.route),
        levels: [...document.querySelectorAll('.legend-card .status-tag')].map((e) => e.dataset.level), spokes: document.querySelectorAll('.map-spoke').length})""")
    check("key: explains every marker, line, route, outcome, Spider state and temper colour, with a map", key["cards"] == 6 and sorted(key["routes"]) == sorted(set(n["route"] for n in nodes)) and sorted(key["levels"]) == ["missing", "offline", "setup", "works"] and key["spokes"] == 4, json.dumps(key))
    page.evaluate("document.querySelectorAll('details').forEach((d) => { d.open = true; })")
    try:
        page.wait_for_function("!!document.querySelector('#bay-body .bay-sec')", timeout=6000)
    except Exception:
        pass
    page.wait_for_timeout(300)
    unplated = page.evaluate("window.sphereSite.unplated()")
    check("plates: every control on the page has a serial plate, the developer bay's too", unplated == [], json.dumps(unplated[:6]))
    rows = page.evaluate("document.querySelectorAll('#plates-body tr').length")
    check("plates: the Key & map lists every marker and control", rows == len(nodes) + len(plates), f"{rows} rows")
    empty = [p["serial"] for p in page.evaluate("window.sphereSite.plates()") if p["count"] == 0 and p["serial"] != "SPH-C112"]
    check("plates: no plate names a control that isn't on the page", not empty, json.dumps(empty))
    bay = page.evaluate("({switches: document.querySelectorAll('.bay-switch').length, readouts: document.querySelectorAll('.bay-row').length, keys: [...document.querySelectorAll('.bay-table tbody th')].map((e) => e.textContent)})")
    check("bay: opens with every switch, live readouts and what this browser stores", bay["switches"] >= 13 and bay["readouts"] >= 15 and "sphereFrontDoor" in bay["keys"], json.dumps(bay))
    page.click(".bay-switch:has-text('Desk names on the sphere')")
    page.wait_for_timeout(150)
    off = page.get_attribute("#cam-labels", "aria-pressed")
    page.click(".bay-switch:has-text('Desk names on the sphere')")
    check("bay: a switch changes the setting it names", off == "false" and page.get_attribute("#cam-labels", "aria-pressed") == "true", off)
    page.click(".bay-sample[data-state=waiting]")
    page.wait_for_timeout(200)
    sample = page.evaluate("({word: document.querySelector('#beacon-word').textContent, state: document.querySelector('#spider-beacon').dataset.state, live: window.sphereSite.live(), text: document.querySelector('#live-text').textContent})")
    page.click("#bay-body button:has-text('Clear the sample')")
    page.wait_for_timeout(200)
    cleared = page.evaluate("window.sphereSite.live()")
    check("bay: a Spider sample shows on the beacon, always labelled as a sample", sample["state"] == "waiting" and "sample" in sample["word"].lower() and sample["live"]["sample"] is True and "not from Spider" in sample["text"], json.dumps(sample)[:200])
    check("bay: clearing the sample goes back to what Spider itself says", cleared["sample"] is False and cleared["state"] is None, json.dumps(cleared))
    page.screenshot(path=str(OUT / "revl-desktop-bay.png"), full_page=False)
    check("Rev L desktop: no console errors, warnings or page errors", not errs, "; ".join(errs[:4]))
    ctx.close()

    # ---------------------------------------------------------------- an older Spider: the spin only
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
    ctx.add_init_script(LIVE_SPIDER.replace("'5.1.0-test'", "'4.3.0-test'"))
    page = ctx.new_page()
    errs = watch_errors(page)
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(900)
    live = page.evaluate("window.sphereSite.live()")
    text = page.evaluate("document.querySelector('#live-text').textContent")   # the Spider tab starts closed
    check("live: an older Spider is linked for the spin, and the page says 5.1 can show more", live["linked"] and live["sharing"] is None and "5.1" in text, text)
    check("live: an older Spider gets no setup nag on its marker", page.evaluate("window.sphereSite.nodes().find((n) => n.id === 'spider').status.level") == "works")
    ctx.close()

    # ---------------------------------------------------------------- Spider 5.1, sharing what it's doing
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
    ctx.add_init_script(LIVE_SPIDER)
    page = ctx.new_page()
    errs2 = watch_errors(page)
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(700)
    page.evaluate("window.__livePush({state: 'desktop', step: 3, route: 'windows', at: Date.now() - 3000, task: 'Secret task words', url: 'https://example.com/private', typed: 'hunter2'}, true)")
    page.wait_for_timeout(400)
    got = page.evaluate("""({beacon: document.querySelector('#spider-beacon').dataset.state, word: document.querySelector('#beacon-word').textContent,
        text: document.querySelector('#live-text').textContent, live: window.sphereSite.live(), body: document.body.innerText})""")
    check("live: Spider's state word and step show on the beacon and in the Spider tab", got["beacon"] == "desktop" and "Windows" in got["word"] and "step 3" in got["word"] and "Windows" in got["text"], got["word"] + " / " + got["text"])
    check("live: only the state word, step, route and time are kept", sorted((got["live"]["state"] or {}).keys()) == ["at", "route", "state", "step"], json.dumps(got["live"]))
    check("live: the task, the page and anything typed never reach the page", "Secret task" not in got["body"] and "example.com/private" not in got["body"] and "hunter2" not in got["body"])
    page.evaluate("window.sphereSite.focusNode('spider')")
    page.wait_for_timeout(300)
    insp = page.evaluate("({status: document.querySelector('#insp-status').textContent, why: document.querySelector('#lock-card .lock-why').textContent, source: document.querySelector('#insp-source').textContent})")
    check("live: the Spider marker's card says what it's doing and how old that is", "step 3" in insp["why"] and "ago" in insp["source"] and "5.1.0-test" in insp["source"], json.dumps(insp))
    hid = page.evaluate("document.getElementById('live-details').hidden")
    check("live: without Spider's details switch, no task or next step box", hid is True)
    # Spider 6.0, "Also show the task and next step on the SPHERE website": plain text, cut short, nothing else
    page.evaluate("window.__livePush({state: 'browser', step: 4, route: 'browser', at: Date.now(), task: 'Find the price of <b>milk</b>\\n on example.com ' + 'x'.repeat(300), next: 'Click Search', url: 'https://example.com/private', typed: 'hunter2'}, true, true)")
    page.wait_for_timeout(300)
    det = page.evaluate("""({hidden: document.getElementById('live-details').hidden, task: document.getElementById('live-task').textContent,
        next: document.getElementById('live-next').textContent, bold: document.querySelectorAll('#live-details b').length,
        keys: Object.keys(window.sphereSite.live().state).sort(), body: document.body.innerText})""")
    check("details: with Spider's second switch, the task and next step show as plain text, cut to 120 characters",
          det["hidden"] is False and det["task"].startswith("Task: Find the price of <b>milk</b> on example.com") and len(det["task"]) <= len("Task: ") + 120
          and det["next"] == "Next step: Click Search" and det["bold"] == 0, json.dumps({k: det[k] for k in ("hidden", "task", "next", "bold")}))
    check("details: still no page address or typed words", det["keys"] == ["at", "next", "route", "state", "step", "task"] and "example.com/private" not in det["body"] and "hunter2" not in det["body"], json.dumps(det["keys"]))
    page.evaluate("window.__livePush({state: 'browser', step: 5, route: 'browser', at: Date.now(), task: 'Find the price of milk', next: 'Click Buy'}, true, false)")
    page.wait_for_timeout(300)
    gone = page.evaluate("({hidden: document.getElementById('live-details').hidden, keys: Object.keys(window.sphereSite.live().state).sort(), body: document.body.innerText})")
    check("details: switched off in Spider, the box goes and the words are dropped", gone["hidden"] is True and gone["keys"] == ["at", "route", "state", "step"] and "Click Buy" not in gone["body"], json.dumps(gone["keys"]))
    page.evaluate("window.__livePush({state: 'hacking', step: 5000, route: 'mars', at: Date.now() + 999999}, true)")
    page.wait_for_timeout(300)
    odd = page.evaluate("(() => { const s = window.sphereSite.live().state; return {state: s.state, step: s.step, route: s.route, future: s.at > Date.now()}; })()")
    check("live: an unknown state, a huge step or a future time is cleaned up", odd == {"state": "idle", "step": 999, "route": "", "future": False}, json.dumps(odd))
    page.evaluate("window.__livePush({state: 'waiting', step: 4, route: 'you', at: Date.now()}, true)")
    page.wait_for_timeout(300)
    you = page.evaluate("document.querySelector('#live-text').textContent")
    check("live: a question for you shows as one, not as a blank route", "a question" in you and "nothing runs" in you, you)
    # Spider 6.1, a swarm: how many tasks are working, waiting for you and finished; numbers only, cleaned up
    page.evaluate("window.__livePush({state: 'thinking', step: 1, route: '', at: Date.now(), swarm: {working: 2, waiting: 1, done: 1, total: 4}}, true)")
    page.wait_for_timeout(300)
    sw = page.evaluate("({text: document.querySelector('#live-text').textContent, word: document.querySelector('#beacon-word').textContent, s: window.sphereSite.live().state})")
    check("swarm: Spider's swarm shows in numbers: working, waiting for you, finished",
          "Thinking, a swarm of 4 tasks: 2 working, 1 waiting for you, 1 finished." in sw["text"] and "a swarm of 4 tasks" in sw["word"] and "step 1" not in sw["word"]
          and sw["s"]["swarm"] == {"working": 2, "waiting": 1, "done": 1, "total": 4}, json.dumps(sw))
    page.evaluate("window.__livePush({state: 'waiting', step: 0, at: Date.now(), swarm: {working: 50, waiting: -3, done: 'x', total: 500, task: 'Secret swarm words', tids: ['T-1']}}, true)")
    page.wait_for_timeout(300)
    odd = page.evaluate("({s: window.sphereSite.live().state.swarm, body: document.body.innerText})")
    check("swarm: odd numbers are cleaned up (at most 99, parts never more than the total, nothing else kept)",
          odd["s"] == {"working": 50, "waiting": 0, "done": 0, "total": 99} and "Secret swarm" not in odd["body"], json.dumps(odd["s"]))
    page.evaluate("window.__livePush({state: 'thinking', step: 0, at: Date.now(), swarm: {working: 9, waiting: 9, done: 9, total: 3}}, true)")
    page.wait_for_timeout(300)
    over = page.evaluate("window.sphereSite.live().state.swarm")
    check("swarm: the parts never add up to more than the total", over == {"working": 0, "waiting": 0, "done": 3, "total": 3}, json.dumps(over))
    page.evaluate("window.__livePush({state: 'thinking', step: 2, at: Date.now(), swarm: {working: 1, total: 0}}, true)")
    page.wait_for_timeout(300)
    none = page.evaluate("({keys: Object.keys(window.sphereSite.live().state).sort(), text: document.querySelector('#live-text').textContent})")
    check("swarm: no tasks, no swarm", none["keys"] == ["at", "route", "state", "step"] and "swarm" not in none["text"], json.dumps(none))
    page.evaluate("window.__livePush(null, false)")
    page.wait_for_timeout(300)
    off = page.evaluate("({level: window.sphereSite.nodes().find((n) => n.id === 'spider').status.level, text: document.querySelector('#live-text').textContent, beacon: document.querySelector('#spider-beacon').dataset.state})")
    check("live: sharing turned off in Spider is a setup step that names the switch", off["level"] == "setup" and "Connected apps" in off["text"] and off["beacon"] == "linked", json.dumps(off))
    page.evaluate("window.__livePush(null, true)")
    page.wait_for_timeout(300)
    said = page.evaluate("document.querySelector('#live-text').textContent")
    check("live: sharing on before Spider says anything is not an error", "hasn’t said" in said, said)
    types = page.evaluate("window.__fake.siteTypes")
    check("live: the page only ever says hello and sets the spin", types and set(types) <= {"hello", "set"}, json.dumps(types))
    # Spider 6.0: Stop, Pause, Resume and "What's it doing?", only when Spider allows them
    page.evaluate("document.getElementById('tab-spider').open = true")
    hidden = page.evaluate("[document.getElementById('spider-remote').hidden, window.sphereSite.commandsShown()]")
    check("remote: no Spider buttons until Spider allows them", hidden == [True, False], json.dumps(hidden))
    page.evaluate("window.__cmdPush(true)")
    page.wait_for_timeout(300)
    shown = page.evaluate("[document.getElementById('spider-remote').hidden, window.sphereSite.commandsShown()]")
    page.click("[data-spider-cmd=stop]")
    page.wait_for_timeout(300)
    rc = page.evaluate("({sent: window.__fake.sent, reply: document.getElementById('spider-reply').textContent, last: window.sphereSite.lastReply()})")
    check("remote: allowed, the buttons show; Stop goes to Spider and its answer shows here",
          shown == [False, True] and rc["sent"] == ["stop"] and rc["reply"] == "Spider did stop." and rc["last"] == "Spider did stop.", json.dumps([shown, rc]))
    page.evaluate("window.__cmdPush(false)")
    page.wait_for_timeout(300)
    check("remote: switched off in Spider, the buttons go", page.evaluate("document.getElementById('spider-remote').hidden") is True)
    page.evaluate("document.getElementById('tab-spider').open = false")
    check("Rev L with Spider: no console errors, warnings or page errors", not (errs + errs2), "; ".join((errs + errs2)[:4]))
    ctx.close()

    # ---------------------------------------------------------------- a phone
    ctx = browser.new_context(**PHONE, color_scheme="dark")
    page = ctx.new_page()
    errs = watch_errors(page)
    page.goto(BASE, wait_until="networkidle")
    page.wait_for_timeout(700)
    beacon = page.evaluate("getComputedStyle(document.getElementById('spider-beacon')).display")
    page.evaluate("window.sphereSite.focusNode('spider')")
    page.wait_for_timeout(300)
    sp = page.evaluate("({level: document.querySelector('#insp-status').dataset.level, why: document.querySelector('#lock-card .lock-why').textContent, buttons: document.querySelectorAll('#lock-card .btn-open').length})")
    check("phone: no Spider beacon on a touch-only phone, and the Spider card explains why", beacon == "none" and sp["level"] == "missing" and "desktop extension" in sp["why"] and sp["buttons"] == 0, json.dumps([beacon, sp]))
    r = tall_enough(page, ".node-card button, .node-card a, .chip-layer, .chip-node, #insp-links button")
    check("phone: card buttons, layer switches and marker chips are 44px tall", r["n"] >= 30 and not r["small"], json.dumps(r)[:240])
    page.evaluate("document.getElementById('atlas').scrollIntoView()")
    page.wait_for_timeout(300)
    page.keyboard.press("]")
    page.wait_for_timeout(300)
    toast = page.evaluate("({text: document.getElementById('toast').textContent, action: (document.querySelector('.toast-action') || {}).textContent || ''})")
    if toast["action"] == "Details":
        page.click(".toast-action")
        page.wait_for_timeout(700)
    shown = page.evaluate("(() => { const r = document.getElementById('inspector').getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; })()")
    check("phone: picking from further down offers Details, which brings the card into view", toast["action"] == "Details" and shown, json.dumps(toast))
    check("Rev L phone: no console errors, warnings or page errors", not errs, "; ".join(errs[:4]))
    ctx.close()
