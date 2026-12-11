"""📒📷🎯 Ημερολόγιο: φωτογραφίες γευμάτων (ανέβασμα → μικρογραφία → διαιτολόγος βλέπει/μεγεθύνει, «σβήστηκαν
μετά από 30 μέρες», σβήσιμο από τον πελάτη) + στόχοι (editor → πελάτης σημειώνει → πίνακας/κάρτα)."""
import json, subprocess, sys, time, urllib.request, io, zlib, struct, tempfile
from datetime import date, timedelta
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8897
U1 = 'user-111'
fails, errors = [], []
def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

def png(w, h, rgb):
    raw = b''.join(b'\x00' + bytes(rgb) * w for _ in range(h))
    def ch(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw)) + ch(b'IEND', b'')
tmp = Path(tempfile.mkdtemp())
IMG = tmp / 'meal.png'; IMG.write_bytes(png(1600, 1200, (200, 120, 40)))
BAD = tmp / 'bad.jpg'; BAD.write_bytes(b'not an image')

base = {'sex': 'F', 'age': 34, 'weight': 70, 'height': 165, 'activity': 'mod', 'goal': '-300', 'allergenListsVer': 2, 'foodExclude': []}
ma = dict(base, id='ma', name='Μαρία Κωνσταντίνου', phone='99123456')
S = {'rows': {U1: {'data': {'clients': [ma], 'customTemplates': []}, 'version': 1}}}

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(bypass_csp=True, viewport={'width': 1400, 'height': 1000})
        ctx.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
        ctx.route('**/*.supabase.co/**', lambda r: r.abort())
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append('app: ' + str(e)))
        pg.on('console', lambda m: errors.append('app: ' + m.text) if m.type == 'error' else None)
        pg.add_init_script('if(!window.__SERVER){window.__SERVER=' + json.dumps(S) + ';window.__UID=' + json.dumps(U1) + ';localStorage.clear();}')
        pg.goto(f'http://localhost:{PORT}/Dietologist.html', wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=10000)
        pg.wait_for_timeout(800)
        J = lambda js: pg.evaluate(js)
        J('selectClient("ma"); swTab(1); renderMain();'); pg.wait_for_timeout(300)
        J('openFoodDiaryModal()'); pg.click('#fd-create-btn'); pg.wait_for_selector('#fd-url', timeout=4000)
        J('document.getElementById("fd-send-overlay").remove(); renderMain();'); pg.wait_for_timeout(200)
        tok = J('getC().diaryToken'); today = J('foodDiaryTodayStr()')

        print('1. Στόχοι από τον διαιτολόγο')
        check('🎯 Στόχοι' in pg.inner_text('#sec-food-diary'), 'card has «🎯 Στόχοι» button')
        J('openFoodDiaryGoals()'); pg.wait_for_selector('#fd-gl-presets', timeout=4000)
        pg.click('#fd-gl-presets button[data-p="0"]')   # protein (meal, 3)
        pg.click('#fd-gl-presets button[data-p="1"]')   # fruit (count, 2)
        pg.fill('#fd-gl-txt', 'Όσπρια'); pg.select_option('#fd-gl-kind', 'day'); pg.click('#fd-gl-add')
        check(pg.locator('#fd-gl-presets button:disabled').count() == 8 and pg.is_disabled('#fd-gl-add'), 'max 3 goals → everything else disabled')
        pg.click('#fd-gl-msgs button[data-m="0"]')
        pg.click('#fd-gl-save'); pg.wait_for_timeout(500)
        row = J(f'window.__SERVER.diaries["{tok}"]')
        check([g['id'] for g in row['goals']][:2] == ['protein', 'fruit'] and row['goals'][2]['kind'] == 'day' and len(row['goals']) == 3, 'goals saved to the diary row')
        check('σιγά σιγά' in row['goal_msg'], 'goal message saved')

        def client_page(server):
            cp = ctx.new_page()
            cp.on('pageerror', lambda e: errors.append('imerologio: ' + str(e)))
            cp.on('console', lambda m: errors.append('imerologio: ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
            cp.add_init_script('window.__SERVER=' + json.dumps(server) + ';')
            cp.goto(f'http://localhost:{PORT}/imerologio.html?t={tok}', wait_until='domcontentloaded')
            cp.wait_for_selector('#meals .meal', timeout=5000)
            return cp

        print('2. Ο πελάτης: κάρτα στόχων + σημειώσεις')
        cp = client_page({'diaries': J('window.__SERVER.diaries')})
        g = cp.inner_text('#goals')
        check('Οι στόχοι σου' in g and 'Πρωτεΐνη σε κάθε κύριο γεύμα' in g and 'σιγά σιγά' in g, 'goal card with message')
        check(cp.locator('.gtag[data-g="protein"]').count() == 0, 'no «Είχε πρωτεΐνη» tags on empty meals')
        cp.fill('#m-breakfast', 'Αυγά'); cp.fill('#m-lunch', 'Κοτόπουλο'); cp.locator('#m-lunch').blur(); cp.wait_for_timeout(200)
        check(cp.locator('.gtag[data-g="protein"]').count() == 2, 'tag appears on the 2 meals that have something')
        cp.click('.gtag[data-g="protein"][data-k="breakfast"]'); cp.click('.gtag[data-g="protein"][data-k="lunch"]')
        cp.click('#goals button[data-g="fruit"][data-d="1"]'); cp.click('#goals button[data-g="fruit"][data-d="1"]')
        oid = row['goals'][2]['id']
        cp.click(f'#goals .gtog[data-g="{oid}"]')
        cp.wait_for_timeout(1500)
        ent = cp.evaluate('window.__SERVER.diaries[%s].entries[%s]' % (json.dumps(tok), json.dumps(today)))
        check(ent.get('g', {}).get('protein') == ['breakfast', 'lunch'] and ent['g'].get('fruit') == 2 and ent['g'].get(oid) == 1, f'ticks saved in entries.g ({ent.get("g")})')
        check('2/2' in cp.inner_text('#goals') and '2/3' in cp.inner_text('#goals'), 'counter 2/2 + meals 2/3 shown')

        print('3. Φωτογραφία από τον πελάτη')
        with cp.expect_file_chooser() as fc: cp.click('#meals [data-cam="breakfast"]')
        fc.value.set_files(str(IMG))
        cp.wait_for_function('document.querySelectorAll(\'.meal[data-k="breakfast"] .ph img\').length===1 && !document.querySelector(".ph.up")', timeout=6000)
        st = cp.evaluate('window.__SERVER.storage')
        path = list(st.keys())[0]
        pid = row['id']
        check(path.startswith(pid + '/') and path.endswith('.jpg') and st[path]['type'] == 'image/jpeg', f'uploaded to <pid>/<uuid>.jpg as JPEG ({path[-14:]})')
        check(st[path]['size'] < 600000, f'resized on the phone ({st[path]["size"]//1024} KB)')
        ph = cp.evaluate('window.__SERVER.fdPhotos')
        check(len(ph) == 1 and ph[0]['slot'] == 'breakfast' and ph[0]['thumb'].startswith('data:image/jpeg') and len(ph[0]['thumb']) < 90000, 'photo row with a small thumbnail')
        check(cp.evaluate('window.__SERVER.diaries[%s].entries[%s].ph.breakfast' % (json.dumps(tok), json.dumps(today))) == 1, 'entries.ph counts it')
        check('meal done' in cp.get_attribute('.meal[data-k="breakfast"]', 'class') or 'done' in cp.get_attribute('.meal[data-k="breakfast"]', 'class'), 'meal with only a photo counts as done')
        with cp.expect_file_chooser() as fc: cp.click('#meals [data-cam="lunch"]')
        fc.value.set_files(str(BAD)); cp.wait_for_timeout(600)
        check('Δεν διαβάστηκε' in cp.inner_text('.meal[data-k="lunch"]'), 'unreadable file → friendly message, nothing uploaded')
        cp.fill('#m-dinner', 'Σαλάτα'); cp.wait_for_timeout(1400)
        check(cp.evaluate('window.__SERVER.diaries[%s].entries[%s].ph.breakfast' % (json.dumps(tok), json.dumps(today))) == 1, 'a later text save keeps the photo count')
        check('30 μέρες' in cp.inner_text('#footnote'), 'footnote: photos deleted after 30 days')
        for i in range(2):
            with cp.expect_file_chooser() as fc: cp.click('#meals [data-cam="breakfast"]')
            fc.value.set_files(str(IMG))
            cp.wait_for_function('(window.__SERVER.fdPhotos||[]).length===%d && !document.querySelector(".ph.up")' % (i + 2), timeout=8000)
        check(cp.locator('.meal[data-k="breakfast"] .ph img').count() == 3 and cp.locator('#meals [data-cam="breakfast"]').count() == 0, '3 photos max → camera button gone')

        print('4. Ο διαιτολόγος βλέπει φωτογραφίες + στόχους')
        J('window.__SERVER.diaries=' + json.dumps(cp.evaluate('window.__SERVER.diaries')) + '; window.__SERVER.fdPhotos=' + json.dumps(cp.evaluate('window.__SERVER.fdPhotos')) + '; window.__SERVER.storage=' + json.dumps(cp.evaluate('window.__SERVER.storage')))
        J('Cloud.refreshFoodDiaryStatuses()'); pg.wait_for_timeout(400); J('renderMain()'); pg.wait_for_timeout(200)
        card = pg.inner_text('#sec-food-diary')
        check('📷 3 φωτογραφίες' in card, 'card: «📷 3 φωτογραφίες»')
        check('Πρωτεΐνη 0/1' in card and 'Φρούτα 1/1' in card, f'card: goal line ({[l for l in card.splitlines() if "🎯" in l]})')
        J('openFoodDiaryViewer()'); pg.wait_for_selector(f'#fd-tbl td.cell[data-c="{today}|breakfast"] .fd-th img', timeout=5000)
        check(pg.locator(f'#fd-tbl td.cell[data-c="{today}|breakfast"] .fd-th img').count() == 3, 'thumbnails in the table cell')
        tbl = pg.inner_text('#fd-tbl')
        check('Πρωτεΐνη' in tbl and '2/3' in tbl and 'Όσπρια' in tbl and '✓' in tbl, 'goal rows under the table')
        check(pg.locator('#fd-tbl td.g1').count() == 1 and pg.locator('#fd-tbl td.g2').count() == 2, 'goal cells coloured (partly / achieved)')
        pg.click(f'#fd-tbl td.cell[data-c="{today}|breakfast"]')
        pg.click('#fd-big button >> nth=0'); pg.wait_for_selector('#fd-lb img', timeout=4000)
        check(pg.get_attribute('#fd-lb img', 'src').startswith('data:image/') and 'Σβήνεται αυτόματα' in pg.inner_text('#fd-lb'), 'full-size photo opens (downloaded → data URL) with auto-delete date')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(100)
        check(pg.locator('#fd-lb').count() == 0 and pg.locator('#fd-overlay').count() == 1, 'Esc closes the photo, viewer stays')

        print('5. Μετά από 30 μέρες: η φωτογραφία σβήστηκε, το κείμενο μένει')
        J('window.__SERVER.fdPhotos=window.__SERVER.fdPhotos.slice(1)')
        pg.click("#fd-box button:has-text(\"Ανανέωση\")"); pg.wait_for_timeout(700)
        check('1 σβήστηκε' in pg.inner_text(f'#fd-tbl td.cell[data-c="{today}|breakfast"]'), 'viewer: «📷 1 σβήστηκε (30 μέρες)»')
        J('closeFoodDiaryViewer()')
        cp.evaluate('window.__SERVER.fdPhotos=window.__SERVER.fdPhotos.slice(1)')
        sv = {'diaries': cp.evaluate('window.__SERVER.diaries'), 'fdPhotos': cp.evaluate('window.__SERVER.fdPhotos'), 'storage': cp.evaluate('window.__SERVER.storage')}
        cp.close(); cp = client_page(sv); cp.wait_for_selector('.meal[data-k="breakfast"] .ph img', timeout=5000)
        check('σβήστηκε αυτόματα μετά από 30 μέρες' in cp.inner_text('.meal[data-k="breakfast"]'), 'client: «1 φωτογραφία σβήστηκε αυτόματα…»')

        print('6. Ο πελάτης σβήνει φωτογραφία')
        cp.on('dialog', lambda d: d.accept())
        n0 = cp.locator('.meal[data-k="breakfast"] .ph img').count()
        cp.click('.meal[data-k="breakfast"] .ph >> nth=0'); cp.wait_for_selector('.phview .del')
        check('Σβήνεται αυτόματα στις' in cp.inner_text('.phview'), 'photo view shows the auto-delete date')
        cp.click('.phview .del'); cp.wait_for_timeout(500)
        check(cp.locator('.meal[data-k="breakfast"] .ph img').count() == n0 - 1 and len(cp.evaluate('window.__SERVER.fdPhotos')) == n0 - 1, 'deleted on the page and on the server')

        print('7. Upload αποτυγχάνει → μήνυμα, τίποτα μισό')
        cp.evaluate('window.__SERVER.storageFail=true')
        cnt = len(cp.evaluate('window.__SERVER.fdPhotos'))
        with cp.expect_file_chooser() as fc: cp.click('#meals [data-cam="snack2"]')
        fc.value.set_files(str(IMG))
        cp.wait_for_function('document.querySelector(\'.meal[data-k="snack2"] .pherr\')', timeout=8000)
        check('δεν ανέβηκε' in cp.inner_text('.meal[data-k="snack2"]') and len(cp.evaluate('window.__SERVER.fdPhotos')) == cnt, 'storage refused → «δεν ανέβηκε», no photo row')

        print('8. English link')
        srv2 = {'diaries': cp.evaluate('window.__SERVER.diaries'), 'fdPhotos': cp.evaluate('window.__SERVER.fdPhotos')}
        srv2['diaries'][tok]['lang'] = 'en'
        cp.close(); cp = client_page(srv2)
        t = cp.inner_text('#root')
        check('Your goals' in t and 'Protein at every main meal' in t and 'Had protein' in t and '📷 Photo' in t, 'goals + photo button in English')
        br.close()
finally:
    srv.terminate()

errs = [e for e in errors if 'favicon' not in e]
check(not errs, 'no console errors' + (': ' + ' | '.join(errs[:5]) if errs else ''))
print('\nFAILED: %d' % len(fails) if fails else '\nALL OK')
sys.exit(1 if fails else 0)
