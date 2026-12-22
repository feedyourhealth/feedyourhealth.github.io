"""📐 Πίνακας ιστορικού μετρήσεων (12-22): Ημ/νία · Βάρος · 5 σημεία δερματοπτυχών (mm) + ✏️/✕.
Λίπος%/LBM/σημειώσεις/ύπνος δεν εμφανίζονται πια εκεί· Γάμπα/Στήθος/Μεσομάσχαλο μόνο αν υπάρχουν."""
import json, subprocess, sys, time, urllib.request, io
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8899
U1 = 'user-111'
fails, errors = [], []
def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

def entry(date, w, **kw):
    e = {'date': date, 'weight': w, 'bf': 0, 'waist': 0, 'hip': 0, 'arm': 0, 'sleep': 3, 'energy': 2, 'compliance': 7, 'notes': 'ΣΗΜΕΙΩΣΗ-ΤΕΣΤ'}
    e.update(kw); return e
base = {'sex': 'M', 'height': 178, 'activity': 'mod', 'goal': 'maintain', 'allergenListsVer': 2, 'foodExclude': [], 'weekPlan': {}}
an = dict(base, id='an', name='Ανδρέας Δοκιμή', age=30, weight=69.1, bf=11.3, weightLog=[
    entry('2026-09-02', 71.6, bf=13.4, sfProtocol='jp4', bfMethod='caliper', sfFields={'abdomen': 18, 'suprailiac': 11, 'tricep': 8, 'thigh': 12}),
    entry('2026-09-30', 71.1, bf=13.0, bfMethod='bia'),
    entry('2026-11-26', 69.1, bf=11.3, sfProtocol='jp4', bfMethod='caliper', sfFields={'tricep': 7, 'subscapular': 10, 'abdomen': 14, 'suprailiac': 9, 'thigh': 12}),
])
ki = dict(base, id='ki', name='Κική Δοκιμή', sex='F', age=14, weight=47, height=158, weightLog=[
    entry('2026-10-01', 47, bf=20, sfProtocol='slaughter', bfMethod='caliper', sfFields={'tricep': 12, 'calf': 14}),
])
S = {'rows': {U1: {'data': {'clients': [an, ki]}, 'version': 1}}}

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
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.add_init_script('window.__SERVER=' + json.dumps(S) + ';window.__UID=' + json.dumps(U1) + ';localStorage.clear();')
        pg.goto(f'http://localhost:{PORT}/Dietologist.html', wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=10000)
        pg.wait_for_timeout(800)
        J = lambda js: pg.evaluate(js)
        HEAD = '[...document.querySelectorAll("#s3 table.tracker-table thead th")].map(t=>t.textContent.trim())'
        ROWS = '[...document.querySelectorAll("#s3 table.tracker-table tbody tr")].map(r=>[...r.cells].map(c=>c.textContent.trim()))'

        print('1. Ενήλικας: 7 στήλες + ✏️/✕')
        J('selectClient("an"); renderMain(); swTab(3);'); pg.wait_for_timeout(600)
        h = J(HEAD)
        check(h == ['Ημ/νία', 'Βάρος', 'Τρικέφαλος', 'Υποπλάτιο', 'Κοιλιά', 'Υπερλαγόνιο', 'Μηρός', ''], f'headers {h}')
        rows = J(ROWS)
        check(len(rows) == 3, f'3 rows ({len(rows)})')
        check(rows[0][0] == '2026-11-26' and rows[0][2:7] == ['7', '10', '14', '9', '12'], f'newest row = ergometric 5 sites {rows[0]}')
        check(rows[1][0] == '2026-09-30' and rows[1][2:7] == ['—'] * 5, f'BIA row = all dashes {rows[1]}')
        check(rows[2][2:7] == ['8', '—', '18', '11', '12'], f'manual JP4 row: subscapular dash {rows[2]}')
        check(rows[0][1].startswith('69.1 kg'), f'weight shown {rows[0][1]}')
        txt = J('document.querySelector("#s3 table.tracker-table").textContent')
        check('ΣΗΜΕΙΩΣΗ-ΤΕΣΤ' not in txt and '%' not in txt and '⭐' not in txt, 'no notes / %BF / sleep in the table')
        check(J('document.querySelectorAll("#s3 table.tracker-table button.met-del").length') == 6, 'edit+delete buttons on every row')

        print('2. ✏️ ανοίγει τη μέτρηση στη φόρμα')
        J('document.querySelectorAll("#s3 table.tracker-table button.met-del")[0].click()'); pg.wait_for_timeout(400)
        check(J('_weightEditIdx') == 2, 'editing newest entry')

        print('3. Ανήλικη (Slaughter): προστίθεται στήλη Γάμπα')
        J('cancelWeightEdit(); selectClient("ki"); renderMain(); swTab(3);'); pg.wait_for_timeout(600)
        h = J(HEAD)
        check(h[-2] == 'Γάμπα' and len(h) == 9, f'calf column appended {h}')
        rows = J(ROWS)
        check(rows[0][2] == '12' and rows[0][7] == '14', f'tricep 12, calf 14 {rows[0]}')
        pg.screenshot(path=str(Path(__file__).parent / '_skinfold_table_ki.png'))
        J('selectClient("an"); renderMain(); swTab(3);'); pg.wait_for_timeout(600)
        J('document.querySelector("#s3 table.tracker-table").scrollIntoView({block:"center"})'); pg.wait_for_timeout(200)
        pg.locator('#s3 table.tracker-table').screenshot(path=str(Path(__file__).parent / '_skinfold_table.png'))
        br.close()
finally:
    srv.terminate()
real = [e for e in errors if 'supabase.co' not in e and 'ERR_FAILED' not in e and 'net::' not in e]
check(not real, f'no page errors {real[:3]}')
print('\nFAILS:', len(fails))
sys.exit(1 if fails else 0)
