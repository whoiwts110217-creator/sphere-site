"""Stamp asset versions after editing site.js, site.css or spin.js:  python3 tests/stamp.py

Adds ?v=<content hash> to the CSS and JS links, so a phone never mixes a new page with
old code from its cache, and writes the offline list and version into sw.js.
The smoke test fails if a stamp is out of date."""
import hashlib, json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SHELL_FILES = ["cgi-sys/defaultwebpage.cgi/index.html", "404.html", "fonts/big-shoulders-display.woff2", "fonts/atkinson-hyperlegible-400.woff2",
               "fonts/atkinson-hyperlegible-700.woff2", "favicon.svg", "favicon-32.png", "apple-touch-icon.png",
               "icon-192.png", "manifest.webmanifest"]


def digest(name):
    return hashlib.sha256((ROOT / name).read_bytes()).hexdigest()[:10]


def stamp(check_only=False):
    problems = []

    def apply(name, pattern, new):
        text = (ROOT / name).read_text()
        found = re.findall(pattern, text)
        if not found:
            raise SystemExit(f"stamp: no match for {pattern} in {name}")
        if check_only:
            if any(f != new for f in found):
                problems.append(f"{name}: {found[0]} should be {new}")
            return
        (ROOT / name).write_text(re.sub(pattern, new, text))

    spin = digest("spin.js")
    stopwatch = digest("stopwatch.js")
    apply("site.js", r"from '\./stopwatch\.js(?:\?v=[0-9a-f]+)?'", f"from './stopwatch.js?v={stopwatch}'")
    clock = digest("clock.js")
    apply("site.js", r"from '\./clock\.js(?:\?v=[0-9a-f]+)?'", f"from './clock.js?v={clock}'")
    apply("site.js", r"from '\./spin\.js(?:\?v=[0-9a-f]+)?'", f"from './spin.js?v={spin}'")
    apply("index.html", r'href="spin\.js(?:\?v=[0-9a-f]+)?"', f'href="spin.js?v={spin}"')
    site, css = digest("site.js"), digest("site.css")
    apply("index.html", r'href="site\.js(?:\?v=[0-9a-f]+)?"', f'href="site.js?v={site}"')
    apply("index.html", r'src="site\.js(?:\?v=[0-9a-f]+)?"', f'src="site.js?v={site}"')
    apply("index.html", r'href="site\.css(?:\?v=[0-9a-f]+)?"', f'href="site.css?v={css}"')
    apply("404.html", r'href="/site\.css(?:\?v=[0-9a-f]+)?"', f'href="/site.css?v={css}"')
    shell = ["./", f"site.css?v={css}", f"site.js?v={site}", f"spin.js?v={spin}", f"clock.js?v={clock}", f"stopwatch.js?v={stopwatch}"] + SHELL_FILES
    version = hashlib.sha256("".join([css, site, spin] + [digest(f) for f in SHELL_FILES]).encode()).hexdigest()[:10]
    apply("sw.js", r"const VERSION = '[0-9a-f]*';", f"const VERSION = '{version}';")
    apply("sw.js", r"const SHELL = \[.*?\];", "const SHELL = " + json.dumps(shell) + ";")
    return problems


if __name__ == "__main__":
    if "--check" in sys.argv:
        bad = stamp(check_only=True)
        print("\n".join(bad) or "stamps are current")
        sys.exit(1 if bad else 0)
    stamp()
    print("stamped")
