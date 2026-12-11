"""⚠️ Καταγραφή σφαλμάτων (2026-12-04): js/error-reporter.js + 🔔 «Τεχνικά προβλήματα».

1. Link (plan.html): JS σφάλμα / promise → log_client_error με σωστή σελίδα + token, url ΧΩΡΙΣ ?t=,
   ίδιο σφάλμα μόνο μία φορά, θόρυβος («Script error.», extension) αγνοείται, όριο ανά φόρτωση.
2. Link: σφάλμα μέσα στο boot/render (ο πελάτης βλέπει «Πρόβλημα σύνδεσης») → αναφέρεται με where=boot.
3. Όλες οι σελίδες πελατών + η εφαρμογή φορτώνουν το error-reporter.js ΠΡΙΝ το supabase-js.
4. Εφαρμογή: γραμμές client_errors → ομαδοποιημένες κάρτες στο 🔔, όνομα πελάτη από το token,
   μετρούν στο badge, «✓ Το είδα» τις σβήνει, ρύθμιση «Όχι» τις κρύβει.
Uses the fake in-browser Supabase — never touches real data.
"""
import datetime, json, re, subprocess, sys, time, urllib.request, io, os
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8911
U1 = 'user-111'
SHOTS = os.environ.get('NOTIF_SHOTS')
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

print('3. Script tags')
for f in ['plan', 'stoxoi', 'imerologio', 'kouzina', 'gymnastis', 'metriseis', 'intake', 'syntonismos', 'Dietologist']:
    html = (REPO / (f + '.html')).read_text(encoding='utf-8')
    i, j = html.find('js/error-reporter.js'), html.find('vendor/supabase-js.min.js')
    check(0 < i < j, f'{f}.html loads error-reporter before supabase-js')

now = datetime.datetime.now(datetime.timezone.utc)
iso = lambda mins: (now - datetime.timedelta(minutes=mins)).isoformat()
def client(cid, name, tok):
    return {'id': cid, 'name': name, 'sex': 'F', 'age': 30, 'weight': 65, 'height': 165, 'activity': 'mod',
            'goal': 'maintain', 'allergenListsVer': 2, 'shareToken': tok}
BLOB = {'clients': [client('c1', 'Μαρία Κωνσταντίνου', 'tokA'), client('c2', 'Γιώργος Παπάς', 'tokB')],
        'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
        'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-10-01T00:00:00Z'}
UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
UA_AND = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'
ERR_ROWS = [
    {'id': 1, 'created_at': iso(5), 'token': 'tokA', 'page': 'plan', 'kind': 'error', 'message': "Cannot read properties of undefined (reading 'meals')", 'source': 'plan.html:1234:5', 'stack': 'TypeError: x\n at renderDay', 'ua': UA_IOS, 'build': 'abc', 'extra': {}},
    {'id': 2, 'created_at': iso(60), 'token': 'tokB', 'page': 'plan', 'kind': 'error', 'message': "Cannot read properties of undefined (reading 'meals')", 'source': 'plan.html:1234:5', 'stack': None, 'ua': UA_AND, 'build': 'abc', 'extra': {}},
    {'id': 3, 'created_at': iso(90), 'token': 'tokA', 'page': 'plan', 'kind': 'error', 'message': "Cannot read properties of undefined (reading 'meals')", 'source': 'plan.html:1234:5', 'stack': None, 'ua': UA_IOS, 'build': 'abc', 'extra': {}},
    {'id': 4, 'created_at': iso(300), 'token': None, 'page': 'app', 'kind': 'promise', 'message': 'save failed', 'source': None, 'stack': None, 'ua': 'Windows NT Chrome/120', 'build': 'abc', 'extra': {}},
]
SERVER = {'rows': {U1: {'data': BLOB, 'version': 5}}, 'shared': {}, 'tables': {'client_errors': ERR_ROWS}}

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(bypass_csp=True, viewport={'width': 1366, 'height': 900})
        ctx.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
        ctx.route('**/*.supabase.co/**', lambda r: r.abort())

        # ── 1. link ───────────────────────────────────────────────────────
        print('1. Link: αναφορά σφαλμάτων')
        pg = ctx.new_page()
        pg.add_init_script('window.__SERVER={shared:{}};')
        pg.goto(f'http://localhost:{PORT}/plan.html?t=tokA', wait_until='load')
        pg.wait_for_timeout(1800)
        J = lambda s: pg.evaluate(s)
        calls = lambda: [c for c in (J('window.__SERVER.rpcCalls||[]') or []) if c[0] == 'log_client_error']
        check(J('typeof window.fyhReportError') == 'function', 'fyhReportError exposed')
        base = len(calls())
        J("setTimeout(()=>{ throw new Error('boom-1'); },0)"); pg.wait_for_timeout(300)
        J("setTimeout(()=>{ throw new Error('boom-1'); },0)"); pg.wait_for_timeout(300)
        J("setTimeout(()=>{ Promise.reject(new Error('rej-1')); },0)"); pg.wait_for_timeout(300)
        J("window.dispatchEvent(new ErrorEvent('error',{message:'Script error.'}))"); pg.wait_for_timeout(100)
        J("window.dispatchEvent(new ErrorEvent('error',{message:'ext boom',filename:'chrome-extension://abc/x.js'}))"); pg.wait_for_timeout(200)
        new = calls()[base:]
        msgs = [c[1]['p_info']['message'] for c in new]
        check(msgs.count('boom-1') == 1, f'same error reported once ({msgs})')
        check('rej-1' in msgs, 'unhandled promise reported')
        check(not any('Script error' in m or 'ext boom' in m for m in msgs), 'noise ignored')
        b1 = [c for c in new if c[1]['p_info']['message'] == 'boom-1'][0][1]
        check(b1['p_token'] == 'tokA' and b1['p_page'] == 'plan', f'page + token ({b1["p_page"]}, {b1["p_token"]})')
        check(b1['p_info']['url'].endswith('/plan.html') and 'tokA' not in b1['p_info']['url'], f'url without ?t= ({b1["p_info"]["url"]})')
        check(b1['p_info']['kind'] == 'error' and 'boom-1' in (b1['p_info']['stack'] or ''), 'kind + stack (source is empty for eval-ed test code)')
        for k in range(10): J(f"setTimeout(()=>{{ throw new Error('flood-{k}'); }},0)")
        pg.wait_for_timeout(500)
        check(len(calls()) - base <= 6, f'max 6 per page load ({len(calls()) - base})')
        pg.close()

        print('2. Link: σφάλμα στο boot/render')
        pg = ctx.new_page()
        pg.add_init_script("window.__SERVER={shared:{},rpcData:{get_shared_plan:{snapshot:{lang:'el',days:[{meals:'x'}]},updated_at:'x'}}};")  # meals όχι πίνακας → το render σκάει
        pg.goto(f'http://localhost:{PORT}/plan.html?t=tokB', wait_until='load')
        pg.wait_for_timeout(1800)
        bc = [c for c in (pg.evaluate('window.__SERVER.rpcCalls||[]') or []) if c[0] == 'log_client_error']
        check(any((c[1]['p_info'].get('extra') or {}).get('where') == 'boot' and c[1]['p_token'] == 'tokB' for c in bc), f'boot failure reported ({[c[1]["p_info"]["message"] for c in bc]})')
        check('Πρόβλημα σύνδεσης' in pg.inner_text('#app'), 'client still sees the friendly message')
        pg.close()

        print('3. Link: ληγμένο vs ανύπαρκτο token (2026-12-11)')
        past = '2026-01-01T00:00:00Z'
        pg = ctx.new_page()
        pg.add_init_script("window.__SERVER={shared:{tokX:{snapshot:{days:[]},updated_at:'x',expires_at:'" + past + "'}}};")
        pg.goto(f'http://localhost:{PORT}/plan.html?t=tokX', wait_until='load')
        pg.wait_for_timeout(1200)
        rep = [c for c in (pg.evaluate('window.__SERVER.rpcCalls||[]') or []) if c[0] == 'log_client_error']
        check('Ο σύνδεσμος έληξε' in pg.inner_text('#app'), 'expired link → «Ο σύνδεσμος έληξε»')
        check(not rep, f'expired link NOT reported to 🔔 ({len(rep)})')
        pg.close()
        pg = ctx.new_page()
        pg.add_init_script("window.__SERVER={shared:{}};")
        pg.goto(f'http://localhost:{PORT}/plan.html?t=tokMissing', wait_until='load')
        pg.wait_for_timeout(1200)
        rep = [c for c in (pg.evaluate('window.__SERVER.rpcCalls||[]') or []) if c[0] == 'log_client_error']
        check('Το πλάνο δεν βρέθηκε' in pg.inner_text('#app'), 'unknown token → «δεν βρέθηκε»')
        check(any((c[1]['p_info'].get('extra') or {}).get('where') == 'get_shared_plan' for c in rep), 'unknown token IS reported to 🔔')
        pg.close()
        for page, txt in (('stoxoi.html', 'targets'), ('kouzina.html', 'kitchen')):
            pg = ctx.new_page()
            pg.add_init_script("window.__SERVER={shared:{tokY:{snapshot:{kind:'" + txt + "'},updated_at:'x',expires_at:'" + past + "'}}};")
            pg.goto(f'http://localhost:{PORT}/{page}?t=tokY', wait_until='load')
            pg.wait_for_timeout(1000)
            check('έληξε' in pg.inner_text('body'), f'{page}: expired → «έληξε»')
            pg.close()

        # ── 4. app ────────────────────────────────────────────────────────
        print('4. Εφαρμογή: 🔔 Τεχνικά προβλήματα')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.add_init_script('window.__SERVER=' + json.dumps(SERVER) + ';window.__UID=' + json.dumps(U1) + ';'
            + 'if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();'
            + "localStorage.setItem('fyh_cache_owner'," + json.dumps(U1) + ");localStorage.setItem('fyh_cache_base_version','5');}")
        pg.goto(f'http://localhost:{PORT}/Dietologist.html', wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=15000)
        J = lambda s: pg.evaluate(s)
        J('Cloud.refreshClientErrors()'); pg.wait_for_timeout(500)
        badge = lambda: J("(()=>{var b=document.getElementById('notif-bell-badge');return b.style.display==='none'?0:+b.textContent})()")
        check(len(J('Cloud.clientErrors()')) == 4, 'cache filled from client_errors')
        check(badge() == 2, f'badge counts 2 error groups ({badge()})')
        pg.click('#notif-bell'); pg.wait_for_timeout(500)
        cards = pg.locator('#notif-panel .nt-err-card')
        check(cards.count() == 2, f'2 grouped cards ({cards.count()})')
        t0 = cards.nth(0).inner_text()
        check('Πλάνο (link)' in t0 and '3 φορές' in t0, f'plan group: 3 times')
        check('Μαρία Κωνσταντίνου' in t0 and 'Γιώργος Παπάς' in t0, 'client names resolved from tokens')
        cards.nth(0).locator('summary').click(); pg.wait_for_timeout(150)
        t0 = cards.nth(0).inner_text()
        check('iPhone Safari' in t0 and 'Android Chrome' in t0 and 'plan.html:1234:5' in t0, 'details: devices + source')
        check('Εφαρμογή (εσύ)' in cards.nth(1).inner_text(), 'app error labelled')
        if SHOTS: pg.screenshot(path=os.path.join(SHOTS, 'notif-errors.png'))
        cards.nth(0).get_by_role('button', name='✓ Το είδα').click(); pg.wait_for_timeout(400)
        check(pg.locator('#notif-panel .nt-err-card').count() == 1 and badge() == 1, 'dismiss → 1 card, badge 1')
        check('client_errors:delete' in (J('window.__SERVER.calls') or []), 'dismiss deletes rows in the DB')
        pg.click('#notif-panel [aria-label="Ρυθμίσεις ειδοποιήσεων"]'); pg.wait_for_timeout(200)
        pg.locator('#notif-panel .nt-set-row', has_text='Τεχνικό πρόβλημα').get_by_role('button', name='Όχι').click(); pg.wait_for_timeout(200)
        check(badge() == 0, 'setting Όχι → no badge')
        pg.click('#notif-panel [aria-label="Πίσω"]'); pg.wait_for_timeout(200)
        check(pg.locator('#notif-panel .nt-err-card').count() == 0, 'setting Όχι → no cards')
        br.close()
finally:
    srv.terminate()

real = [e for e in errors if 'favicon' not in e]
check(not real, f'no page errors in app ({real[:3]})')
print('\nFAILED: ' + str(len(fails)) if fails else '\nALL PASS')
sys.exit(1 if fails else 0)
