"""Production landing smoke. Legacy control checks stay in smoke_test.py for the signed-in UI."""
import functools, http.server, os, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

SITE = Path(sys.argv[1]).resolve()
OUT = Path(sys.argv[2]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
GATE = "https://caveman-miscellaneous.david-smith-1726.chatgpt.site"
GARDEN = "https://garden-of-stillness.david-smith-1726.chatgpt.site/"
class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
server = http.server.ThreadingHTTPServer(("127.0.0.1",0), functools.partial(Handler,directory=str(SITE)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f"http://127.0.0.1:{server.server_address[1]}"
with sync_playwright() as pw:
    browser=pw.chromium.launch(**({"executable_path":os.environ["CHROME"]} if os.environ.get("CHROME") else {}))
    for name,w,h,mobile in [("desktop",1440,900,False),("laptop",1280,760,False),("tablet",820,1180,True),("phone",390,844,True),("tiny",320,640,True)]:
        context=browser.new_context(viewport={"width":w,"height":h},is_mobile=mobile,has_touch=mobile,color_scheme="light",reduced_motion="reduce")
        page=context.new_page()
        errors=[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.on("response",lambda response:errors.append(f"{response.status} {response.url}") if response.status>=400 else None)
        assert page.goto(base).ok
        page.locator(".skyfield img").evaluate("(img)=>img.decode()")
        assert page.locator("nav[aria-label='Main tabs'] a:visible").evaluate_all("(a)=>a.map(x=>x.getAttribute('href'))")==["/updates.html","/cody.html","/miscellaneous/"]
        assert page.locator("h1").count()==1
        assert page.locator("html").get_attribute("data-theme")=="dark"
        assert page.evaluate("getComputedStyle(document.documentElement).colorScheme")=="dark"
        assert page.locator(".skyfield img").evaluate("(e)=>e.naturalWidth === 2048 && e.naturalHeight === 1029")
        assert page.locator(".skyfield img").evaluate("(e)=>getComputedStyle(e).animationName")=="none"
        assert page.locator(".sky-caption").inner_text().find("infrared")>=0
        assert page.evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth")
        assert not any(word in page.locator("body").inner_text().lower() for word in ["redhawk","red hawk","movie controls","poho"])
        assert not errors, errors
        page.screenshot(path=str(OUT/f"{name}.png"),full_page=True)
        print(f"PASS {name} public landing, sky, dark, reduced motion, layout")
        context.close()
    context=browser.new_context(service_workers="block")
    page=context.new_page()
    page.goto(base+"/updates.html")
    assert not any(word in page.locator("body").inner_text().lower() for word in ["redhawk","red hawk","poho"])
    assert page.locator(f"a[href='/miscellaneous/'], a[href='miscellaneous/'],a[href^='{GATE}']").count()>0
    page.goto(base+"/cody.html")
    assert page.locator("form").get_attribute("action")==GARDEN
    # Intercept only the off-site navigation. The actual authorization is on the private host;
    # these assertions protect the routing without logging into or changing it.
    page.route(GATE+"/**",lambda route:route.fulfill(status=200,body="Private gateway mock"))
    for path,expected in [("/miscellaneous/",GATE+"/"),("/poho/",GATE+"/?view=poho"),("/#timer-10",GATE+"/timer/10"),("/#tab-poho",GATE+"/?view=tab-poho")]:
        page.goto(base+path,wait_until="domcontentloaded")
        page.wait_for_url(expected)
        print(f"PASS {path} routes to sign-in boundary")
    context.close()
    browser.close()
print("Public navigation smoke complete. Private-host entitlement requires separate verification.")
