"""📣 Ανακοινώσεις / ευχές στα links (js/tabs/announcements.js + plan.html, 2026-12-10).

1. Εφαρμογή: 💬 Μηνύματα → «📣 Ανακοινώσεις» (άδειο), Αρχική «στείλε ευχή;» + «Όχι φέτος».
2. Φόρμα Χριστουγέννων: παραλήπτες = όσοι έχουν link και δεν είναι πρώην· tr εξαιρούνται· ru στις 7/1·
   όνομα σε κλητική· σύνοψη + προεπισκόπηση· αποθήκευση → γραμμή στη λίστα, η κάρτα της Αρχικής φεύγει.
3. Ομάδα, έλεγχοι φόρμας, αλλαγή (✏️), διαγραφή.
4. Σελίδα πελάτη: «📣 Μήνυμα στο link» → φόρμα μόνο για αυτόν.
5. Link: κάρτα πάνω-πάνω με το όνομα, announcement_seen μία φορά, ✕ = κρυφή και μετά από reload,
   αγγλικά, γονιός (&g=1) χωρίς όνομα και χωρίς «την είδε».
Uses the fake in-browser Supabase — never touches real data.
"""
import datetime, json, subprocess, sys, time, urllib.request, io
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8898
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

# Σταθερή μέρα: η κάρτα «στείλε ευχή» φαίνεται μόνο λίγες μέρες πριν από τη γιορτή. Το ρολόι του browser μπαίνει στην ίδια
# μέρα (ctx.clock), ώστε το test να δίνει το ίδιο αποτέλεσμα όποτε κι αν τρέξει.
NOW = datetime.datetime(2026, 12, 14, 12, 0)
today = NOW.date()
TI = today.weekday()
DAY = [{'name': 'Πρωινό', 'foods': [{'n': 'Αυγά', 'g': 100}, {'n': 'Ψωμί ολικής', 'g': 60}]},
       {'name': 'Μεσημεριανό', 'foods': [{'n': 'Κοτόπουλο στήθος (ψητό)', 'g': 150}, {'n': 'Ρύζι λευκό (βρ.)', 'g': 150}]}]
WEEK = {str(i): DAY for i in range(7)}
def client(cid, name, tok, lang='el', **kw):
    c = {'id': cid, 'name': name, 'sex': 'F', 'age': 30, 'weight': 65, 'height': 165, 'activity': 'mod',
         'goal': 'maintain', 'allergenListsVer': 2, 'weekPlan': WEEK, 'lang': lang, 'trainDays': [False] * 7}
    if tok: c['shareToken'] = tok
    c.update(kw); return c
CLIENTS = [client('c1', 'Μαρία Κ', 'tokA'), client('c2', 'Ольга П', 'tokB', 'ru'), client('c3', 'Ayşe Y', 'tokC', 'tr'),
           client('c4', 'Ελένη Π', 'tokD', archived=True), client('c5', 'Σοφία Χ', None),
           client('c6', 'Γιάννης Μ', 'tokE', sex='M', group='Ομάδα Α'), client('c7', 'John S', 'tokF', 'en')]
BLOB = {'clients': CLIENTS, 'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
        'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-10-01T00:00:00Z'}
SERVER = {'rows': {U1: {'data': BLOB, 'version': 5}}, 'shared': {}, 'tables': {'announcements': [], 'announcement_views': []},
          'writable': ['announcements']}

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(bypass_csp=True)
        ctx.clock.set_fixed_time(NOW)
        ctx.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
        ctx.route('**/*.supabase.co/**', lambda r: r.abort())
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        pg.on('dialog', lambda d: d.accept())
        pg.add_init_script('window.__SERVER=' + json.dumps(SERVER) + ';window.__UID=' + json.dumps(U1) + ';'
            + 'if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();'
            + "localStorage.setItem('fyh_cache_owner'," + json.dumps(U1) + ");localStorage.setItem('fyh_cache_base_version','5');}")
        pg.goto(BASE, wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=15000)
        pg.wait_for_timeout(800)
        J = lambda s: pg.evaluate(s)
        rows = lambda: J('window.__SERVER.tables.announcements')
        YEAR = J("annNextHoliday('xmas').year")
        # Έλεγχος links: όλοι ζωντανοί εκτός από τον πρώην (tokD) που έχει λήξει
        J("Cloud._linkHealthCache={tokA:null,tokB:null,tokC:null,tokD:'2020-01-01T00:00:00Z',tokE:null,tokF:null}; Cloud._linkHealthChecked=true")
        check(J("annLinkOk(clients.find(x=>x.id==='c4'))") is False, 'ληγμένο link → εκτός')

        print('1. Μηνύματα + Αρχική')
        J('renderMessages()')
        pg.get_by_role('tab', name='📣 Ανακοινώσεις').click(); pg.wait_for_timeout(300)
        check('Καμία ανακοίνωση ακόμα' in pg.locator('#ann-list').inner_text(), 'άδεια λίστα με εξήγηση')
        J('ANN_HOME_DAYS=400; renderHome()'); pg.wait_for_timeout(300)
        hc = pg.locator('.ann-home-card')
        check(hc.count() == 1 and 'Χριστούγεννα' in hc.inner_text() and 'Στείλε ευχή' in hc.inner_text(), 'Αρχική: «… Χριστούγεννα — Στείλε ευχή»')
        hc.locator('.ann-home-row', has_text='Πάσχα').get_by_role('button', name='Όχι φέτος').click(); pg.wait_for_timeout(200)
        check('Πάσχα' not in pg.locator('.ann-home-card').inner_text(), '«Όχι φέτος» κρύβει μόνο αυτή τη γιορτή')
        J('renderHome()'); pg.wait_for_timeout(200)
        check('Πάσχα' not in pg.locator('.ann-home-card').inner_text(), '…και μένει κρυφή')

        print('2. Φόρμα Χριστουγέννων')
        pg.locator('.ann-home-row', has_text='Χριστούγεννα').get_by_role('button', name='📣 Στείλε ευχή').click(); pg.wait_for_timeout(300)
        m = pg.locator('#ann-overlay')
        check(m.count() == 1 and pg.locator('#ann-t-el').input_value() == 'Καλά Χριστούγεννα, {name}!', 'φόρμα με έτοιμο κείμενο')
        check(pg.locator('#ann-from').input_value() == f'{YEAR}-12-24' and pg.locator('#ann-to').input_value() == f'{YEAR}-12-27', 'κάρτα 24–27/12')
        check(pg.locator('#ann-push-date').input_value() == f'{YEAR}-12-25' and pg.locator('#ann-push-time').input_value() == '10:00', 'push 25/12 10:00')
        sm = pg.locator('#ann-sum').inner_text()
        check('4 θα το λάβουν' in sm, f'4 παραλήπτες (Μαρία, Όλγα, Γιάννης, John) — «{sm}»')
        check('1 ru στις 7/1' in sm and '1 tr εξαιρέθηκαν' in sm, '…1 ru στις 7/1 · 1 tr εξαιρέθηκε')
        check('1 χωρίς ενεργό link' in sm and 'Σοφία' in pg.locator('#ann-sum span[title]').last.get_attribute('title'), 'η Σοφία (χωρίς link) φαίνεται ως «χωρίς ενεργό link»· η πρώην Ελένη δεν μετράει καν')
        check('Καλά Χριστούγεννα, Μαρία!' in pg.locator('#ann-prev').inner_text() and 'Στέφανος Πίσινος' in pg.locator('#ann-prev').inner_text(), 'προεπισκόπηση με όνομα + υπογραφή')
        pg.locator('#ann-b-el').fill('Χρόνια πολλά, {name}! Τα λέμε του χρόνου.')
        pg.wait_for_timeout(100)
        check('Χρόνια πολλά, Μαρία!' in pg.locator('#ann-prev').inner_text(), 'η προεπισκόπηση ακολουθεί το κείμενο')
        pg.get_by_role('button', name='Προγραμματισμός').click(); pg.wait_for_timeout(500)
        r = rows()
        check(len(r) == 1 and r[0]['kind'] == 'xmas' and r[0]['icon'] == 'christmas-tree', 'αποθηκεύτηκε 1 ανακοίνωση')
        t = r[0]['targets'] if r else {}
        check(sorted(t) == ['tokA', 'tokB', 'tokE', 'tokF'], f'targets: tokA tokB tokE tokF ({sorted(t)})')
        check(t.get('tokA', {}).get('push') == f'{YEAR}-12-25T10:00' and t['tokA']['n'] == 'Μαρία' and t['tokA']['l'] == 'el', 'Μαρία: push 25/12 10:00')
        check(t.get('tokE', {}).get('n') == 'Γιάννη', 'Γιάννης → «Γιάννη» (κλητική)')
        check(t.get('tokB', {}).get('from') == f'{YEAR + 1}-01-06' and t['tokB'].get('push') == f'{YEAR + 1}-01-07T10:00', 'Όλγα (ru): 6–8/1, push 7/1')
        check(r and r[0]['texts']['el']['b'] == 'Χρόνια πολλά, {name}! Τα λέμε του χρόνου.' and r[0]['texts']['en']['t'] == 'Merry Christmas, {name}!', 'κείμενα el (δικό σου) + en (πρότυπο)')
        check(pg.locator('#ann-overlay').count() == 0, 'η φόρμα έκλεισε')
        check('Χριστούγεννα' not in (pg.locator('.ann-home-card').inner_text() if pg.locator('.ann-home-card').count() else ''), 'η κάρτα της Αρχικής έφυγε (στάλθηκε)')
        J('renderMessages()'); pg.wait_for_timeout(200)
        lt = pg.locator('#ann-list').inner_text()
        check('Καλά Χριστούγεννα' in lt and '4 πελάτες' in lt and 'ru στις 7/1' in lt, 'γραμμή στη λίστα: τίτλος, 4 πελάτες, ru στις 7/1')

        print('3. Ομάδα, έλεγχοι, αλλαγή, διαγραφή')
        J("annOpenForm({})"); pg.wait_for_timeout(200)
        pg.locator('#ann-aud').select_option('group:Ομάδα Α'); pg.wait_for_timeout(200)
        check('1 θα το λάβουν' in pg.locator('#ann-sum').inner_text(), 'ομάδα «Ομάδα Α» → 1 παραλήπτης')
        pg.get_by_role('button', name='Προγραμματισμός').click(); pg.wait_for_timeout(200)
        check(len(rows()) == 1 and pg.locator('#ann-overlay').count() == 1, 'χωρίς κείμενο → δεν αποθηκεύεται')
        pg.locator('#ann-t-el').fill('Καλή επιτυχία στο τουρνουά, {name}!')
        pg.locator('#ann-from').fill('2030-01-10'); pg.locator('#ann-to').fill('2030-01-05'); pg.wait_for_timeout(100)
        pg.get_by_role('button', name='Προγραμματισμός').click(); pg.wait_for_timeout(200)
        check(len(rows()) == 1, '«έως» πριν από «από» → δεν αποθηκεύεται')
        pg.locator('#ann-to').fill('2030-01-12'); pg.locator('#ann-push-date').fill('2030-01-11'); pg.wait_for_timeout(100)
        check('δεν έγραψες κείμενο' not in pg.locator('#ann-sum').inner_text(), 'μόνο ελληνόφωνοι → καμία προειδοποίηση γλώσσας')
        pg.locator('#ann-aud').select_option('all'); pg.wait_for_timeout(200)
        sm = pg.locator('#ann-sum').inner_text()
        check('Δεν έγραψες κείμενο για' in sm, f'δικό σου κείμενο σε όλους → προειδοποίηση ru/tr/en («{sm}»)')
        pg.locator('#ann-aud').select_option('group:Ομάδα Α'); pg.wait_for_timeout(200)
        pg.get_by_role('button', name='Προγραμματισμός').click(); pg.wait_for_timeout(500)
        r = rows()
        check(len(r) == 2 and list(r[0]['targets']) == ['tokE'] and r[0]['targets']['tokE']['push'] == '2030-01-11T10:00', 'ομάδα: αποθηκεύτηκε μόνο για τον Γιάννη')
        gid = r[0]['id']
        J(f"renderMessages()"); pg.wait_for_timeout(200)
        pg.locator('.ann-row', has_text='τουρνουά').get_by_title('Αλλαγή').click(); pg.wait_for_timeout(300)
        check(pg.locator('#ann-aud').input_value() == 'pick' and pg.locator('.ann-pick-cb[data-id="c6"]').is_checked(), 'αλλαγή: ο Γιάννης τσεκαρισμένος')
        pg.locator('.ann-pick-cb[data-id="c7"]').check(); pg.wait_for_timeout(100)
        pg.get_by_role('button', name='Αποθήκευση').click(); pg.wait_for_timeout(500)
        r = rows()
        check(len(r) == 2 and sorted(next(x for x in r if x['id'] == gid)['targets']) == ['tokE', 'tokF'], 'αλλαγή: + John, ίδια γραμμή')
        pg.locator('.ann-row', has_text='τουρνουά').get_by_title('Διαγραφή').click(); pg.wait_for_timeout(500)
        check(len(rows()) == 1 and 'τουρνουά' not in pg.locator('#ann-list').inner_text(), 'διαγραφή')

        print('4. Σελίδα πελάτη')
        J("selectClient('c1')"); pg.wait_for_timeout(500)
        chip = pg.get_by_role('button', name='📣 Μήνυμα στο link')
        check(chip.count() == 1, 'chip «📣 Μήνυμα στο link»')
        chip.click(); pg.wait_for_timeout(300)
        check(pg.locator('#ann-modal-title').inner_text() == '📣 Μήνυμα στο link' and pg.locator('.ann-pick-cb[data-id="c1"]').is_checked()
              and pg.locator('.ann-pick-cb:checked').count() == 1, 'φόρμα μόνο για τη Μαρία')
        J("annCloseForm()")
        J("selectClient('c5')"); pg.wait_for_timeout(400)
        check(J("getC().id")=='c5' and pg.get_by_role('button', name='📣 Μήνυμα στο link').count() == 0, f'πελάτης χωρίς link → όχι κουμπί ({J("getC().id")}, {pg.get_by_role("button", name="📣 Μήνυμα στο link").count()})')

        print('5. Link')
        J("Cloud.publishPlan(clients.find(x=>x.id==='c1')).then(()=>Cloud.publishPlan(clients.find(x=>x.id==='c7')))")
        pg.wait_for_timeout(800)
        shared = J('window.__SERVER.shared')
        A = {'id': 'a1', 'kind': 'xmas', 'icon': 'christmas-tree', 'name': 'Μαρία', 'lang': 'el', 'to': f'{YEAR}-12-27',
             'texts': {'el': {'t': 'Καλά Χριστούγεννα, {name}!', 'b': 'Χρόνια πολλά, {name}!'}, 'en': {'t': 'Merry Christmas, {name}!', 'b': 'Best wishes.'}},
             'sig': {'el': 'Στέφανος Πίσινος', 'en': 'Stephanos Pissinos'}}
        def link(tok, q='', anns=None):
            cp = ctx.new_page()
            cp.on('pageerror', lambda e: errors.append('plan: ' + str(e)))
            seed = f"localStorage.setItem('fyh_portal_{tok}_onboardingSeen','1');localStorage.setItem('fyh_portal_{tok}_goalHeroSeen','1');localStorage.setItem('fyh_portal_{tok}_installDismissed','1');"
            cp.add_init_script('window.__SERVER=' + json.dumps({'shared': shared, 'rpcData': {'get_announcements': anns if anns is not None else [A], 'announcement_seen': {'ok': True}}}) + ';' + seed)
            cp.goto(f'http://localhost:{PORT}/plan.html?t={tok}{q}', wait_until='domcontentloaded')
            cp.wait_for_selector('.view', timeout=8000); cp.wait_for_timeout(700)
            return cp
        calls = lambda cp, name: [c[1] for c in cp.evaluate('window.__SERVER.rpcCalls||[]') if c[0] == name]
        cp = link('tokA')
        card = cp.locator('.ann-card')
        check(card.count() == 1 and 'Καλά Χριστούγεννα, Μαρία!' in card.inner_text() and 'Στέφανος Πίσινος' in card.inner_text(), 'κάρτα με όνομα + υπογραφή')
        check(cp.evaluate("document.querySelector('.ann-card').compareDocumentPosition(document.getElementById('todayMealsCard')) & 4") > 0, '…πάνω από τα σημερινά γεύματα')
        check(cp.locator('.ann-card .ti-christmas-tree').count() == 1, 'εικονίδιο δέντρου')
        ga = calls(cp, 'get_announcements')
        check(ga and ga[0]['p_token'] == 'tokA' and ga[0]['p_today'] == today.isoformat(), 'get_announcements(token, σημερινή τοπική μέρα)')
        cp.evaluate("go('plan')"); cp.wait_for_timeout(200); cp.evaluate("go('home')"); cp.wait_for_timeout(300)
        check(len(calls(cp, 'announcement_seen')) == 1 and calls(cp, 'announcement_seen')[0] == {'p_token': 'tokA', 'p_id': 'a1'}, '«την είδε» μία φορά (όχι σε κάθε άνοιγμα της Αρχικής)')
        card.get_by_role('button', name='Κλείσιμο').click(); cp.wait_for_timeout(200)
        check(cp.locator('.ann-card').count() == 0, '✕ → έφυγε')
        cp.reload(wait_until='domcontentloaded'); cp.wait_for_selector('.view'); cp.wait_for_timeout(700)
        check(cp.locator('.ann-card').count() == 0, '…και δεν ξαναβγαίνει μετά από reload')
        cp.close()
        cp = link('tokF')
        check('Merry Christmas, Μαρία!' in cp.locator('.ann-card').inner_text() and 'Stephanos Pissinos' in cp.locator('.ann-card').inner_text(), 'αγγλικό link → αγγλικό κείμενο + υπογραφή')
        cp.close()
        cp = link('tokA', '&g=1', anns=[dict(A, id='a2')])
        ct = cp.locator('.ann-card').inner_text() if cp.locator('.ann-card').count() else ''
        check('Καλά Χριστούγεννα!' in ct and 'Μαρία' not in ct, f'γονιός: κάρτα χωρίς το όνομα του παιδιού («{ct[:40]}»)')
        check(calls(cp, 'announcement_seen') == [], 'γονιός: δεν μετράει ως «την είδε»')
        cp.close()
        cp = link('tokA', anns=[])
        check(cp.locator('.ann-card').count() == 0, 'καμία ανακοίνωση → καμία κάρτα')
        cp.close()
        br.close()
finally:
    srv.terminate()

errs = [e for e in errors if 'favicon' not in e]
check(not errs, 'κανένα σφάλμα JS' + (': ' + ' | '.join(errs[:4]) if errs else ''))
print()
print('FAILED: ' + str(len(fails)) if fails else 'ALL PASSED')
sys.exit(1 if fails else 0)
