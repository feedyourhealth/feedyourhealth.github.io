"""💾 Ποτέ ελλιπές backup στη θέση του κανονικού (2026-12-27).

Αιτία: το αρχείο της 27/12 γράφτηκε μόλις ήρθαν τα check-ins, πριν από το «Αυτό έφαγα» και τις δικές του συνταγές.
1  Κανονικό backup μόνο αφού φορτώσουν ΕΠΙΤΥΧΩΣ και τα 9 (πελάτες, συνταγές, 7 πίνακες του link). 0 εγγραφές = εντάξει, ΕΚΤΟΣ από 0 πελάτες: τότε ποτέ κανονικό backup.
2  Αποτυχία → νέα προσπάθεια· αν πετύχει → πλήρες, κανένα «ΕΛΛΙΠΕΣ».
3  Δεύτερη αποτυχία → χωριστό αρχείο «ΕΛΛΙΠΕΣ», ημερήσιο + latest άθικτα, δεν μετρά ως επιτυχία, banner el+en με το τι λείπει.
4  Μόλις φορτώσουν όλα → πλήρες backup, το banner φεύγει.
5  client_supp_log μέσα στο backup· νέο link πελάτη διαβάζεται πριν γραφτεί κανονικό αρχείο.
Ψεύτικο Supabase + ψεύτικος φάκελος, εικονικοί πελάτες.
"""
import io, json, os, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
HERE = Path(__file__).resolve().parent
FAKE = (HERE / 'fake_supabase.js').read_text(encoding='utf-8')
FAKE_FS = (HERE / 'fake_fs.js').read_text(encoding='utf-8')
PORT = 8973
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

def step(title, fn):
    print(title)
    try: fn()
    except Exception as e: check(False, f'{title}: {str(e).splitlines()[0][:200]}')

def cl(i): return {'id': i, 'name': 'Δοκιμή ' + i, 'sex': 'F', 'age': 30, 'weight': 65, 'height': 165, 'activity': 'mod', 'goal': 'maintain', 'allergenListsVer': 2, 'shareToken': 'tok_' + i}
def blob(cs): return {'clients': cs, 'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [], 'updatedAt': '2026-10-01T00:00:00Z'}
D = '2026-12-01'
TABLES = {'custom_recipes': [{'id': 'r1', 'dietitian_id': U1, 'name': 'Συνταγή Δ', 'foods': []}],
          'checkins': [{'token': 'tok_c1', 'date': D, 'meals_done': 3, 'meals_total': 5}],
          'client_logs': [{'token': 'tok_c1', 'date': D, 'note': 'n'}],
          'plan_feedback': [{'token': 'tok_c1', 'week_start': D, 'lunch': 4}],
          'client_meal_log': [{'token': 'tok_c1', 'date': D, 'meals_map': {'0': True}}],
          'client_workout_log': [{'token': 'tok_c1', 'date': D, 'data': {'d': True}}],
          'client_alt_reject': [{'token': 'tok_c1', 'updated_at': D, 'data': {}}],
          'client_supp_log': [{'token': 'tok_c1', 'date': D, 'supps_map': {'Ω3': True}}]}
KEY = {'checkins': 'checkins', 'client_logs': 'clientLogs', 'plan_feedback': 'planFeedback', 'client_meal_log': 'mealLog',
       'client_workout_log': 'workoutLog', 'client_alt_reject': 'altRejects', 'client_supp_log': 'suppLog'}
SEED = {'Dietologist_Backup_latest.json': 'ΠΑΛΙΟ-LATEST'}   # + το σημερινό ημερήσιο, παρακάτω

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(HERE.parent)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()

        def open_page(tables=TABLES, clients=None, cached=False, **server):
            cs = [cl('c1'), cl('c2')] if clients is None else clients
            c = br.new_context(bypass_csp=True)
            c.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
            c.route('**/*.supabase.co/**', lambda r: r.abort())
            pg = c.new_page(); pg.set_default_timeout(8000)
            pg.on('pageerror', lambda e: errors.append(str(e)))
            S = {'rows': {U1: {'data': blob(cs), 'version': 5}}, 'tables': tables, 'shared': {}}; S.update(server)
            seed = 'localStorage.clear();' + ('' if not cached else
                "localStorage.setItem('fyh_clients'," + json.dumps(json.dumps(cs)) + ");localStorage.setItem('fyh_cache_owner','" + U1 + "');localStorage.setItem('fyh_cache_base_version','5');")
            pg.add_init_script('window.__SERVER=' + json.dumps(S) + ';window.__UID=' + json.dumps(U1) + ';if(!sessionStorage.__seeded){sessionStorage.__seeded=1;' + seed + '}' + FAKE_FS
                + '__FS.files=' + json.dumps(SEED) + ';__FS.files["Dietologist_Backup_"+new Date().toISOString().slice(0,10)+".json"]="ΠΑΛΙΟ-ΗΜΕΡΗΣΙΟ";'
                # ο φάκελος «θυμάται» τη σύνδεση από την αρχή· σύντομες αναμονές για τις νέες προσπάθειες
                + 'document.addEventListener("DOMContentLoaded",function(){_backupDirHandle=__mkHandle();if(window._BK_MS){_BK_MS.retry=250;_BK_MS.again=700;_BK_MS.timeout=1500;}});')
            pg.goto(BASE, wait_until='domcontentloaded')
            pg.wait_for_function('window.Cloud && Cloud.user && document.getElementById("app-container").style.display==="flex"')
            return pg
        def files(pg):
            f = pg.evaluate('__FS.files'); day = pg.evaluate('new Date().toISOString().slice(0,10)')
            return {'latest': f['Dietologist_Backup_latest.json'], 'day': f[f'Dietologist_Backup_{day}.json'], 'inc': {k: v for k, v in f.items() if 'ΕΛΛΙΠΕΣ' in k}, 'n': len(f)}
        def untouched(f): return f['latest'] == 'ΠΑΛΙΟ-LATEST' and f['day'] == 'ΠΑΛΙΟ-ΗΜΕΡΗΣΙΟ'
        def banner(pg):
            return pg.evaluate('(()=>{var b=document.getElementById("disk-backup-banner");return b&&b.style.display!=="none"?b.innerText:""})()')
        okat = lambda pg: pg.evaluate('localStorage.getItem("fyh_disk_backup_ok_at")')
        def full(pg, what):
            pg.wait_for_function('__FS.files["Dietologist_Backup_latest.json"][0]==="{"')
            pg.wait_for_timeout(150); f = files(pg); o = json.loads(f['latest']); pd = o.get('portalData') or {}
            miss = [k for t, k in KEY.items() if 'tok_c1' not in (pd.get(k) or {})] + ([] if o['customRecipes'] else ['customRecipes']) + ([] if len(o['clients']) == 2 else ['clients'])
            check(not miss and f['day'] == f['latest'], f'{what}: πλήρες latest + ημερήσιο (λείπουν: {miss})')
            check(okat(pg) and banner(pg) == '', f'{what}: μετρά ως επιτυχία, κανένα banner')
            return f

        def t_slow():
            for cached in (True, False):
                for t in ('client_meal_log', 'custom_recipes'):
                    pg = open_page(cached=cached, slowTables={t: 650}); w = f'{"από cache" if cached else "χωρίς cache"}, αργεί {t}'
                    pg.wait_for_timeout(450)
                    if cached or t != 'custom_recipes':   # χωρίς cache η εφαρμογή ανοίγει αφού έρθουν οι συνταγές
                        check(untouched(files(pg)), f'{w}: δεν γράφεται τίποτα πριν φορτώσουν όλα')
                    f = full(pg, w); check(not f['inc'], f'{w}: κανένα «ΕΛΛΙΠΕΣ»')
                    n = [c for c in pg.evaluate('__SERVER.calls') if c.startswith('client_meal_log')]; check(len(n) == 2, f'{w}: καμία διπλή ανάγνωση ({len(n)})')
                    pg.context.close()
        step('1. Κάτι αργεί να φορτώσει (η περίπτωση της 27/12)', t_slow)

        def t_empty():
            pg = open_page(tables={})
            pg.wait_for_function('__FS.files["Dietologist_Backup_latest.json"][0]==="{"'); o = json.loads(files(pg)['latest'])
            check(o['customRecipes'] == [] and all(o['portalData'][k] == {} for k in KEY.values()) and not files(pg)['inc'] and banner(pg) == '', 'όλοι οι πίνακες άδειοι → κανονικό backup'); pg.context.close()
            # ── 0 πελάτες: ΠΟΤΕ κανονικό backup, ούτε με επιτυχή φόρτωση ──
            ALLOK = '_BACKUP_SOURCES.every(s=>Cloud.srcLoaded(s.key))&&!_bkRun'
            CALL = lambda fn: 'new Promise(r=>' + fn + '(true,r))'
            pg = open_page(tables={}, clients=[]); pg.wait_for_function(ALLOK); pg.wait_for_timeout(300)
            check(untouched(files(pg)) and not okat(pg), '0 πελάτες με επιτυχή φόρτωση → ημερήσιο + latest άθικτα, δεν μετρά ως επιτυχία')
            check(pg.evaluate(CALL('_writeFileBackup')) is False and pg.evaluate(CALL('_writeFullBackup')) is False and untouched(files(pg)), '0 πελάτες: _writeFileBackup και _writeFullBackup → done(false)')
            pg.context.close()

            pg = open_page(); full(pg, 'πριν αδειάσει η λίστα'); ok0 = okat(pg)
            pg.evaluate('for(const k in __FS.files) __FS.files[k]=k.indexOf("latest")>0?"ΠΑΛΙΟ-LATEST":"ΠΑΛΙΟ-ΗΜΕΡΗΣΙΟ";window.__keep=clients;clients=[];_lastFileBackupTime=0;saveNow();null'); pg.wait_for_timeout(300)
            check(untouched(files(pg)) and okat(pg) == ok0, 'η λίστα αδειάζει μετά τη φόρτωση + αποθήκευση → τίποτα δεν πατιέται')
            for what, js in (('άδεια λίστα', 'clients=[]'), ('null', 'clients=null'), ('όχι πίνακας', 'clients={}')):
                r = [pg.evaluate('(()=>{' + js + ';return ' + CALL(fn) + '.finally(()=>{clients=[]})})()') for fn in ('_writeFileBackup', '_writeFullBackup')]
                check(r == [False, False] and untouched(files(pg)) and okat(pg) == ok0, f'{what}: done(false) και από τις δύο ({r})')
            pg.evaluate('localStorage.setItem("fyh_disk_backup_ok_at",new Date(Date.now()-3*864e5).toISOString());_checkDiskBackupHealth()'); pg.wait_for_timeout(300)
            check('3 days' in banner(pg) and untouched(files(pg)), 'μπαγιάτικο + άδεια λίστα → banner, τίποτα δεν γράφεται')
            if banner(pg): pg.click('#disk-backup-fix-btn'); pg.wait_for_timeout(300)
            m = pg.evaluate('(document.getElementById("errorToast")||{}).textContent||""')
            check('Η λίστα πελατών είναι άδεια' in m and 'client list is empty' in m and untouched(files(pg)), f'κουμπί → σωστό μήνυμα el+en ({m[:60]})')
            pg.evaluate('clients=window.__keep;clients[0].weight=72;_lastFileBackupTime=0;saveNow();null'); full(pg, 'οι πελάτες επανήλθαν'); pg.context.close()

            pg = open_page(slowTables={'client_meal_log': 650}); pg.evaluate('clients=[];null'); pg.wait_for_function(ALLOK); pg.wait_for_timeout(300)
            check(untouched(files(pg)) and not okat(pg), 'αδειάζει ΕΝΩ φορτώνουν τα υπόλοιπα → πάλι τίποτα'); pg.context.close()

            pg = open_page(failTables={'client_meal_log': -1}); pg.wait_for_function('Object.keys(__FS.files).some(k=>k.indexOf("ΕΛΛΙΠΕΣ")>=0)')
            pg.evaluate('clients=[];null'); pg.wait_for_timeout(1500)
            inc = [json.loads(v) for v in files(pg)['inc'].values()]
            check(len(inc) == 1 and len(inc[0]['clients']) == 2 and untouched(files(pg)), 'υπάρχον «ΕΛΛΙΠΕΣ» με πελάτες δεν πατιέται από άδεια λίστα'); pg.context.close()
        step('2. 0 εγγραφές με επιτυχία', t_empty)

        def t_retry():
            for t in ('client_meal_log', 'custom_recipes', 'client_supp_log'):
                pg = open_page(failTables={t: 1}); f = full(pg, f'{t} αποτυγχάνει 1 φορά')
                check(not f['inc'], f'{t}: η νέα προσπάθεια πέτυχε, κανένα «ΕΛΛΙΠΕΣ»'); pg.context.close()
        step('3. Μία αποτυχία → νέα προσπάθεια', t_retry)

        NAMES = {'custom_recipes': ('συνταγές', 'recipes'), 'checkins': ('check-ins', 'check-ins'), 'client_logs': ('μηνύματα', 'notes'), 'plan_feedback': ('αξιολογήσεις', 'feedback'),
                 'client_meal_log': ('Αυτό έφαγα', 'meal log'), 'client_workout_log': ('προπονήσεις', 'workouts'), 'client_alt_reject': ('Όχι για μένα', 'Not for me'), 'client_supp_log': ('συμπληρώματα', 'supplement')}
        def t_fail():
            for t, (el, en) in NAMES.items():
                pg = open_page(failTables={t: -1})
                try: pg.wait_for_function('Object.keys(__FS.files).some(k=>k.indexOf("ΕΛΛΙΠΕΣ")>=0)', timeout=3000)
                except Exception: pass
                pg.wait_for_timeout(200); f = files(pg); b = banner(pg); o = json.loads(next(iter(f['inc'].values()), '{}'))
                check(untouched(f) and len(f['inc']) == 1, f'{t}: μόνο χωριστό «ΕΛΛΙΠΕΣ», ημερήσιο + latest άθικτα')
                k = KEY.get(t, 'customRecipes'); has = k in o or k in o.get('portalData', {})
                check(o.get('incomplete') == [k] and not has and len(o.get('clients', [])) == 2, f'{t}: το αρχείο γράφει τι λείπει ({o.get("incomplete")})')
                check(el in b and en in b and 'Ελλιπές' in b and 'Incomplete' in b and not okat(pg), f'{t}: banner el+en με το τι λείπει, δεν μετρά ως επιτυχία')
                if t == 'client_meal_log':
                    if os.environ.get('SHOT'): pg.screenshot(path=os.environ['SHOT'])
                    check(pg.evaluate('new Promise(r=>_listDiskBackupNames(r))') == [k for k in pg.evaluate('Object.keys(__FS.files)') if k[19:20].isdigit()], 'η «Επαναφορά» δεν προσφέρει το ελλιπές')
                    pg.evaluate('clients[0].weight=71;_lastFileBackupTime=0;saveNow();null'); pg.wait_for_timeout(300)
                    check(untouched(files(pg)), 'αποθήκευση όσο λείπει κάτι → δεν πατά το κανονικό')
                    pg.wait_for_function('Object.entries(__FS.files).some(([k,v])=>k.indexOf("ΕΛΛΙΠΕΣ")>=0&&JSON.parse(v).clients[0].weight===71)')
                    check(True, '…αλλά η αλλαγή μπαίνει στο «ΕΛΛΙΠΕΣ»')
                    pg.click('#disk-backup-fix-btn'); pg.wait_for_timeout(400); check(untouched(files(pg)) and el in banner(pg), 'κουμπί όσο αποτυγχάνει → πάλι όχι κανονικό')
                pg.evaluate('__SERVER.failTables={};null'); full(pg, f'{t} επανήλθε')
                pg.context.close()
        step('4. Αποτυχία και στη νέα προσπάθεια → «ΕΛΛΙΠΕΣ», μετά πλήρες', t_fail)

        def t_clients():
            pg = open_page(cached=True, failLoads=99)
            try: pg.wait_for_function('Object.keys(__FS.files).some(k=>k.indexOf("ΕΛΛΙΠΕΣ")>=0)', timeout=7000)
            except Exception: pass
            pg.wait_for_timeout(200); b = banner(pg)
            check(untouched(files(pg)) and len(files(pg)['inc']) == 1 and 'πελάτες' in b and 'clients' in b, 'δεν φόρτωσαν οι πελάτες → «ΕΛΛΙΠΕΣ» με το τοπικό cache, banner')
            pg.evaluate('__SERVER.failLoads=0;Cloud._retryLoadNow();null'); full(pg, 'πελάτες επανήλθαν'); pg.context.close()
            pg = open_page(slowTables={'client_meal_log': 60000})
            try: pg.wait_for_function('Object.keys(__FS.files).some(k=>k.indexOf("ΕΛΛΙΠΕΣ")>=0)', timeout=7000)
            except Exception: pass
            check(untouched(files(pg)) and len(files(pg)['inc']) == 1, 'αίτημα που κρεμάει (Supabase κάτω) → μετρά ως αποτυχία')
            pg.evaluate('__SERVER.slowTables={};null'); full(pg, 'μετά το κρέμασμα'); pg.context.close()
        step('5. Πελάτες / αίτημα που κρεμάει', t_clients)

        def t_supp():
            pg = open_page(); full(pg, 'κανονική μέρα')
            check(json.loads(files(pg)['latest'])['portalData'].get('suppLog') == {'tok_c1': TABLES['client_supp_log']}, 'client_supp_log ολόκληρο στο backup')
            pg.evaluate('__FS.files["Dietologist_Backup_latest.json"]="x";__SERVER.tables.client_supp_log[0].supps_map={"Ω4":true};Cloud.refreshSuppLogCache().then(()=>{_lastFileBackupTime=0;_writeFileBackup(false)});null')
            pg.wait_for_function('__FS.files["Dietologist_Backup_latest.json"].indexOf("Ω4")>0'); check(True, 'νέο τσεκάρισμα συμπληρώματος → νέο backup'); pg.context.close()
        step('6. client_supp_log', t_supp)

        def t_newlink():
            pg = open_page(); full(pg, 'πριν το νέο link')
            pg.evaluate('__FS.files["Dietologist_Backup_latest.json"]="x";__SERVER.tables.client_meal_log.push({token:"tok_new",date:"2026-12-02",meals_map:{"1":true}});clients[1].shareToken="tok_new";_lastFileBackupTime=0;saveNow();null')
            pg.wait_for_function('__FS.files["Dietologist_Backup_latest.json"].length>1'); o = json.loads(files(pg)['latest'])
            check('tok_new' in o['portalData']['mealLog'] and 'incomplete' not in o and not files(pg)['inc'], 'νέο link πελάτη → διαβάζεται πρώτα, μετά κανονικό backup'); pg.context.close()
        step('7. Νέο link πελάτη στη μέση της μέρας', t_newlink)
        check(not errors, f'no page errors {errors[:3]}')
        br.close()
finally:
    srv.terminate()
print('\nRESULT:', 'ALL PASSED' if not fails else f'{len(fails)} FAILED')
sys.exit(1 if fails else 0)
