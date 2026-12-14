"""UI audit: open every screen of the static build with a fake signed-in session and canned API
answers, then report

  * layout problems: sideways scroll, controls outside the screen or hugging its edge,
    tap targets under 40px, clipped button text, overlapping controls
  * dead ends: links to pages that don't exist, buttons that do nothing when pressed
    (no navigation, no request, no change on the page)

Run from web/ after `npm run build`:
    python3 -m http.server 4173 -d out &   # serve the build
    python3 tools/ui-audit/audit.py [--clicks] [--only /path]
Exit code 1 when anything is found. Needs Python Playwright with Chrome.
"""

import json
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).parent
BASE = "http://127.0.0.1:4173"
API = "http://localhost:8000"
FIX = json.loads((HERE / "fixtures.json").read_text())
IDS = FIX.pop("_ids")

SESSION = {
    "access_token": "fake",
    "refresh_token": "fake",
    "token_type": "bearer",
    "expires_in": 3600,
    "expires_at": int(time.time()) + 3600,
    "user": {
        "id": "00000000-0000-0000-0000-0000000000a1",
        "aud": "authenticated",
        "role": "authenticated",
        "app_metadata": {"provider": "kakao"},
        "user_metadata": {},
        "created_at": "2026-12-01T00:00:00Z",
    },
}

# (path, signed in)
SCREENS = [
    ("/login", False),
    ("/", True),
    ("/training", True),
    ("/training/new", True),
    (f"/training/build?id={IDS['s1']}", True),
    (f"/training/run?id={IDS['s1']}", True),
    ("/drills", True),
    (f"/drills/view?id={IDS['drill']}", True),
    ("/schedule", True),
    (f"/schedule/view?id={IDS['t1']}", True),
    (f"/schedule/view?id={IDS['f1']}", True),
    ("/schedule/edit", True),
    (f"/schedule/edit?id={IDS['t1']}", True),
    ("/records", True),
    (f"/records/logs?id={IDS['log']}", True),
    ("/records/log", True),
    ("/videos", True),
    ("/videos/add", True),
    (f"/videos/view?id={IDS['v1']}", True),
    ("/settings", True),
    ("/admin/drills", True),
    ("/teams/new", True),
    (f"/teams/manage?id={IDS['team']}", True),
    (f"/teams/edit?id={IDS['team']}", True),
    ("/onboarding/profile", True),
    ("/onboarding/team", True),
    (f"/invite?code={IDS['inv']}", True),
]
VIEWPORTS = {"mobile": (390, 844), "desktop": (1280, 800)}

LAYOUT_JS = r"""
() => {
  const vw = document.documentElement.clientWidth;
  const out = [];
  if (document.documentElement.scrollWidth > vw + 1) out.push(`sideways scroll: page is ${document.documentElement.scrollWidth}px wide`);
  const ctl = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button]')]
    .filter(e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('[aria-hidden=true]'); });
  const pinned = e => { for (let n = e; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return n; } return null; };
  const scroller = e => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if (o === 'auto' || o === 'scroll') return n; } return null; };
  const name = e => (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.name || e.tagName).trim().replace(/\s+/g,' ').slice(0, 40);
  for (const e of ctl) {
    const r = e.getBoundingClientRect();
    const sc = scroller(e);
    if (sc) { const b = sc.getBoundingClientRect(); if (b.right > vw + 1 || b.left < -1) out.push(`off screen: scroll row around "${name(e)}"`); }
    else if (r.right > vw + 1 || r.left < -1) out.push(`off screen: "${name(e)}" (${Math.round(r.left)}–${Math.round(r.right)}px)`);
    else if (vw < 700 && (r.left < 8 || r.right > vw - 8) && !e.closest('nav, header, [data-edge-ok]') && r.width < vw)
      out.push(`hugs the edge: "${name(e)}" (${Math.round(r.left)}–${Math.round(r.right)}px of ${vw})`);
    const tag = e.tagName;
    if ((tag === 'BUTTON' || e.getAttribute('role') === 'button') && r.height < 40 && !e.closest('[data-small-ok]'))
      out.push(`small tap target: "${name(e)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
    if (tag === 'BUTTON' && e.scrollWidth > e.clientWidth + 2 && !e.matches('.truncate, [class*=truncate]'))
      out.push(`clipped text: "${name(e)}"`);
  }
  const btns = ctl.filter(e => e.tagName === 'BUTTON' || e.tagName === 'A');
  for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
    const a = btns[i], b = btns[j];
    if (a.contains(b) || b.contains(a)) continue;
    if (pinned(a) !== pinned(b)) continue; // page content scrolling under a fixed bar is fine
    const r = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    const w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
    if (w > 4 && h > 4) out.push(`overlap: "${name(a)}" and "${name(b)}"`);
  }
  return [...new Set(out)];
}
"""

CONTROLS_JS = r"""
() => [...document.querySelectorAll('button, a[href]')]
  .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !e.disabled && !e.closest('nav'); })
  .map((e, i) => (e.setAttribute('data-audit-i', String(i)), { i, tag: e.tagName, href: e.getAttribute('href'),
    on: e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-current') !== null || e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-checked') === 'true',
    name: (e.getAttribute('aria-label') || e.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 40) }))
"""


def known_routes() -> set[str]:
    out = HERE.parent.parent / "out"
    routes = set()
    for f in out.rglob("index.html"):
        rel = "/" + str(f.parent.relative_to(out)).replace("\\", "/")
        routes.add("/" if rel == "/." else rel.rstrip("/"))
    return routes


def open_page(browser, path, signed_in, size, record):
    ctx = browser.new_context(viewport={"width": size[0], "height": size[1]}, locale="ko-KR")
    if signed_in:
        token = json.dumps(json.dumps(SESSION))
        ctx.add_init_script(f"localStorage.setItem('sb-example-auth-token', {token})")

    def api(route):
        req = route.request
        record.append(req.method)
        key = req.method + " " + req.url.replace(API, "").split("?")[0]
        body = FIX.get(key)
        if body is None:
            route.fulfill(status=200 if req.method != "GET" else 404, json={} if req.method != "GET" else {"detail": "없음"})
        else:
            route.fulfill(status=200, json=body)

    ctx.route(f"{API}/**", api)
    ctx.route("https://example.supabase.co/**", lambda r: r.fulfill(status=200, json={}))
    ctx.route("https://**/*kakao*/**", lambda r: r.fulfill(status=200, body=""))
    page = ctx.new_page()
    page.goto(BASE + path)
    page.wait_for_timeout(1300)
    return ctx, page


def main() -> int:
    clicks = "--clicks" in sys.argv
    only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
    routes = known_routes()
    problems: list[str] = []
    report: dict[str, list] = {}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for path, signed_in in SCREENS:
            if only and not path.startswith(only):
                continue
            for vp, size in VIEWPORTS.items():
                ctx, page = open_page(browser, path, signed_in, size, [])
                for msg in page.evaluate(LAYOUT_JS):
                    problems.append(f"[{vp}] {path}: {msg}")
                if vp == "mobile":
                    controls = page.evaluate(CONTROLS_JS)
                    for c in controls:
                        if c["href"] and c["href"].startswith("/"):
                            target = c["href"].split("?")[0].split("#")[0].rstrip("/") or "/"
                            if target not in routes:
                                problems.append(f"[link] {path}: \"{c['name']}\" goes to missing page {c['href']}")
                ctx.close()
            if clicks:
                ctx, page = open_page(browser, path, signed_in, VIEWPORTS["mobile"], [])
                # an option that is already chosen does nothing when pressed again, by design
                controls = [c for c in page.evaluate(CONTROLS_JS) if c["tag"] == "BUTTON" and not c["on"]]
                ctx.close()
                outcomes = []
                for c in controls:
                    reqs: list[str] = []
                    ctx, page = open_page(browser, path, signed_in, VIEWPORTS["mobile"], reqs)
                    before_url, before_html = page.url, page.content()
                    chose: list[bool] = []
                    page.on("filechooser", lambda fc: chose.append(True))
                    reqs.clear()
                    try:
                        target = [b for b in page.evaluate(CONTROLS_JS) if b["name"] == c["name"] and b["tag"] == "BUTTON"]
                        if not target:
                            ctx.close()
                            continue
                        page.locator(f'[data-audit-i="{target[0]["i"]}"]').click(timeout=3000)
                        page.wait_for_timeout(700)
                    except Exception as e:  # noqa: BLE001
                        outcomes.append((c["name"], f"could not click ({type(e).__name__})"))
                        ctx.close()
                        continue
                    moved = page.url != before_url
                    changed = page.content() != before_html
                    sent = [m for m in reqs if m != "GET"]
                    what = "opens file picker" if chose else "navigates" if moved else "sends " + ",".join(sent) if sent else "changes page" if changed else "NOTHING"
                    outcomes.append((c["name"], what + (f" → {page.url.replace(BASE, '')}" if moved else "")))
                    if what == "NOTHING":
                        problems.append(f"[dead] {path}: button \"{c['name']}\" does nothing")
                    ctx.close()
                report[path] = outcomes
        browser.close()
    (HERE / "last-report.json").write_text(json.dumps({"problems": problems, "clicks": report}, ensure_ascii=False, indent=1))
    for line in problems:
        print(line)
    print(f"{len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
