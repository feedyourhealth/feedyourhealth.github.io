"""The food-diary photo flow must work under the page's REAL Content-Security-Policy.

The other diary tests run with bypass_csp=True (they need eval for wait_for_function),
which hid a live bug on 2026-12-14: img-src had no `blob:`, so the phone photo could
never be decoded (URL.createObjectURL -> <img> blocked) and every upload failed with
«Δεν διαβάστηκε η φωτογραφία». This test loads imerologio.html with CSP enforced and
runs the same decode + resize steps the page uses.
"""
import subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parent.parent
PORT = 8898
fails = 0

def check(cond, msg):
    global fails
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails += 1

JS = """async () => {
  const cv = document.createElement('canvas'); cv.width = 40; cv.height = 30;
  cv.getContext('2d').fillRect(0, 0, 40, 30);
  const file = await new Promise(r => cv.toBlob(r, 'image/jpeg', .8));
  // same helpers the page uses for a picked photo
  try {
    const im = await loadImage(file);
    const big = await toBlob(shrink(im.img, 1280), 0.72);
    im.done();
    return big && big.size > 0 ? 'ok' : 'no blob';
  } catch (e) { return 'error: ' + e.message; }
}"""

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.1)
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context()              # CSP enforced, no bypass
        ctx.route('**/*.supabase.co/**', lambda r: r.abort())
        pg = ctx.new_page()
        violations = []
        pg.on('console', lambda m: violations.append(m.text) if 'Content Security Policy' in m.text else None)
        pg.goto(f'http://localhost:{PORT}/imerologio.html')
        pg.wait_for_timeout(500)
        print('imerologio.html under real CSP')
        check(pg.evaluate("typeof loadImage === 'function' && typeof shrink === 'function'"), 'photo helpers present')
        res = pg.evaluate(JS)
        check(res == 'ok', f'phone photo decodes and resizes ({res})')
        check(not [v for v in violations if 'img-src' in v], 'no img-src CSP violation')
        br.close()
finally:
    srv.terminate()

print('\nPASS' if not fails else f'\n{fails} FAILED')
sys.exit(1 if fails else 0)
