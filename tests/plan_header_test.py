"""📌 plan.html: κεφαλίδα μίας γραμμής (2026-12-22).

Φεύγει με το scroll, οι μέρες μένουν πάνω, μενού ⋮ (θέμα/ανανέωση/PDF/ημερομηνία), αλλαγή μέρας και
καρτέλας ξεκινούν από πάνω, χωράει σε 360px σε el/en/ru/tr, με μεγάλο όνομα και στα δύο θέματα.
Uses the fake in-browser Supabase — never touches real data.
"""
import json, subprocess, sys, time, urllib.request, io
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8931
U1 = 'user-111'
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

DAY = [{'name': n, 'foods': [{'n': 'Αυγά', 'g': 100}, {'n': 'Ψωμί ολικής', 'g': 60}, {'n': 'Ρύζι λευκό (βρ.)', 'g': 150}]}
       for n in ('Πρωινό', 'Ενδιάμεσο', 'Μεσημεριανό', 'Ενδιάμεσο', 'Βραδινό')]
LANGS = ('el', 'en', 'ru', 'tr')
def client(lang):
    return {'id': lang, 'name': 'Κωνσταντίνα Δοκιμή' if lang == 'el' else 'Konstantina Test', 'sex': 'F', 'age': 30, 'weight': 65, 'height': 165,
            'activity': 'mod', 'goal': 'maintain', 'allergenListsVer': 2, 'shareToken': 'tok' + lang, 'lang': lang,
            'weekPlan': {str(i): DAY for i in range(7)}}
SERVER = {'rows': {U1: {'data': {'clients': [client(l) for l in LANGS], 'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
          'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-10-01T00:00:00Z'}, 'version': 5}}, 'shared': {}, 'tables': {}}

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()
        def context(**kw):
            cx = br.new_context(bypass_csp=True, **kw)
            cx.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
            cx.route('**/*.supabase.co/**', lambda r: r.abort())
            return cx
        pg = context().new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.add_init_script('window.__SERVER=' + json.dumps(SERVER) + ';window.__UID=' + json.dumps(U1) + ";localStorage.setItem('fyh_cache_owner','" + U1 + "');localStorage.setItem('fyh_cache_base_version','5');")
        pg.goto(f'http://localhost:{PORT}/Dietologist.html', wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=15000); pg.wait_for_timeout(500)
        for l in LANGS: pg.evaluate('Cloud.publishPlan(clients.find(x=>x.id===%s))' % json.dumps(l))
        pg.wait_for_timeout(300)
        shared = pg.evaluate('window.__SERVER.shared')

        def link(l, w=390, h=760, scheme='light', q=''):
            cx = context(viewport={'width': w, 'height': h}, color_scheme=scheme)
            cp = cx.new_page()
            cp.on('pageerror', lambda e: errors.append(l + ': ' + str(e)))
            cp.add_init_script('window.__SERVER=' + json.dumps({'shared': shared}) + f";localStorage.setItem('fyh_portal_tok{l}_onboardingSeen','1');localStorage.setItem('fyh_portal_tok{l}_goalHeroSeen','1');")
            cp.goto(f'http://localhost:{PORT}/plan.html?t=tok{l}{q}', wait_until='domcontentloaded')
            cp.wait_for_selector('#hdr-more', timeout=8000); cp.wait_for_timeout(400)
            return cx, cp
        top = lambda cp, s: cp.evaluate("s=>document.querySelector(s).getBoundingClientRect().top", s)

        print('1. Scroll, μέρες, καρτέλες')
        cx, cp = link('el')
        cp.locator('.nav [data-tab=plan]').click(); cp.wait_for_timeout(150)
        h = cp.evaluate("document.querySelector('.hdr').offsetHeight")
        check(h <= 64, f'header is one line ({h}px, was 170)')
        if SHOTS: cp.screenshot(path=str(SHOTS / 'top.png'))
        cp.evaluate('window.scrollTo(0,400)'); cp.wait_for_timeout(150)
        check(cp.evaluate("document.querySelector('.hdr').getBoundingClientRect().bottom") < 0, 'header scrolls away')
        check(abs(top(cp, '.daypills')) < 1, f"day pills stay on top ({top(cp, '.daypills')})")
        if SHOTS: cp.screenshot(path=str(SHOTS / 'scrolled.png'))
        cp.locator('.daypills .pill').nth(3).click(); cp.wait_for_timeout(150)
        check(cp.locator('.daypills .pill.on').inner_text() == 'Πέμ' and abs(cp.evaluate('scrollY') - h) <= 1 and abs(top(cp, '.daypills')) < 1, 'new day starts from its beginning')
        cp.locator('.nav [data-tab=shop]').click(); cp.wait_for_timeout(150)
        check(cp.evaluate('scrollY') == 0, 'new tab starts from the top')
        cx.close()

        print('2. Μενού ⋮')
        cx, cp = link('el')
        vis = lambda: cp.locator('#hdr-menu').is_visible()
        check(not vis(), 'closed at start')
        cp.locator('#hdr-more').click(); check(vis() and cp.locator('#hdr-more').get_attribute('aria-expanded') == 'true', 'opens')
        t = cp.locator('#hdr-menu').inner_text()
        check('ενημερωμένο πλάνο' in t and 'PDF' in t and 'Ενημερώθηκε' in t, f'refresh, PDF, date ({t!r})')
        cp.locator('#refresh-btn').click(); cp.wait_for_timeout(400)
        check(vis() and cp.locator('#refresh-btn').is_enabled(), 'refresh works, menu stays')
        cp.keyboard.press('Escape'); check(not vis(), 'Escape closes')
        cp.locator('#hdr-more').click(); cp.mouse.click(60, 600); check(not vis(), 'tap outside closes')
        cp.evaluate('window.print=()=>{window.__printed=1}'); cp.locator('#hdr-more').click(); cp.locator('#hdr-menu .ti-printer').click(); cp.wait_for_timeout(1200)
        check(cp.evaluate('window.__printed') == 1 and not vis(), 'PDF prints and closes the menu')
        cx.close()

        print('3. Γλώσσες × θέμα στα 360px')
        for l in LANGS:
            for scheme in ('light', 'dark'):
                cx, cp = link(l, 360, 740, scheme)
                bad = []
                for tab in cp.evaluate("[...document.querySelectorAll('.nav button')].map(b=>b.dataset.tab)"):
                    cp.locator(f'.nav [data-tab={tab}]').click(); cp.wait_for_timeout(60)
                    bad += cp.evaluate("""t=>{const o=[],d=document.documentElement;if(d.scrollWidth>innerWidth)o.push(t+' page '+d.scrollWidth);
                      for(const s of ['.hdr h1','.hdr .sub']){const e=document.querySelector(s);if(e.scrollWidth>e.clientWidth)o.push(t+' cut '+e.textContent)}return o}""", tab)
                cp.locator('.nav [data-tab=plan]').click(); cp.locator('#hdr-more').click(); cp.wait_for_timeout(60)
                m = cp.evaluate("(()=>{const r=document.querySelector('#hdr-menu').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()")
                check(not bad and m, f'{l}/{scheme}: nothing cut, menu fits {bad}')
                if SHOTS: cp.screenshot(path=str(SHOTS / f'{l}-{scheme}.png'))
                cx.close()

        print('4. Υπολογιστής · link υπενθύμισης')
        cx, cp = link('el', 1200, 800)
        cp.locator('.nav [data-tab=plan]').click(); cp.locator('#hdr-more').click(); cp.wait_for_timeout(100)
        check(cp.locator('#hdr-menu').is_visible() and cp.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'desktop: menu opens, no overflow')
        check(cp.evaluate("[...document.querySelectorAll('#hdr-menu button')].every(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})"), 'desktop: nav bar does not cover the menu')
        if SHOTS: cp.screenshot(path=str(SHOTS / 'desktop.png'))
        cx.close()
        cx, cp = link('el', q='&go=today'); cp.wait_for_timeout(400)
        y = top(cp, '#todayMealsCard'); check(-1 <= y <= 60, f'reminder link lands on today’s meals ({y:.0f}px)')
        cx.close(); br.close()
finally:
    srv.terminate()
check(not errors, f'no page errors {errors[:3]}')
print('FAILED: %d' % len(fails) if fails else 'ALL OK'); sys.exit(1 if fails else 0)
