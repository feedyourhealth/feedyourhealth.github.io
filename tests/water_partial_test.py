"""Νερό: αναλογικό ποσοστό (2026-12-22) — 6/12 ποτήρια = 50%, όχι 0. Το σερί θέλει ολόκληρο τον στόχο.
Ίδιος κανόνας σε app (ckPillarStats), link (plan.html pillarStats), syntonismos.html.
Uses the fake in-browser Supabase — never touches real data.
"""
import datetime, json, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8941
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

today = datetime.date.today()
TI = today.weekday()
OTHER = (TI + 2) % 7
def dk(n): return (today - datetime.timedelta(days=n)).isoformat()

DAY = [
    {'name': 'Πρωινό', 'foods': [{'n': 'Αυγά', 'g': 100}, {'n': 'Ψωμί ολικής', 'g': 60}]},
    {'name': 'Μεσημεριανό', 'foods': [{'n': 'Κοτόπουλο στήθος (ψητό)', 'g': 150}, {'n': 'Ρύζι λευκό (βρ.)', 'g': 150}]},
    {'name': 'Βραδινό', 'foods': [{'n': 'Αυγά', 'g': 100}, {'n': 'Ψωμί ολικής', 'g': 40}]},
]
WEEK = {str(i): DAY for i in range(7)}
def client(cid, tok, train, mets, lang='el'):
    td = [i in train for i in range(7)]
    return {'id': cid, 'name': 'Test ' + cid, 'sex': 'F', 'age': 30, 'weight': 65, 'height': 165, 'activity': 'mod',
            'goal': 'maintain', 'allergenListsVer': 2, 'shareToken': tok, 'weekPlan': WEEK, 'lang': lang,
            'trainDays': td, 'metActivities': mets}
RUN = {'id': 'run8', 'name': 'Τρέξιμο', 'met': 8.3, 'mins': 45, 'time': '18:30', 'days': [TI]}
BLOB = {'clients': [client('c1', 'tokA', [TI], [RUN]), client('c2', 'tokB', [OTHER], []),
                    client('c3', 'tokC', [TI], [RUN], 'en')],
        'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
        'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-10-01T00:00:00Z'}
CK = {'token': 'tokA', 'date': dk(0), 'meals_done': 3, 'meals_total': 3, 'water_glasses': 6, 'water_goal': 12, 'supps_done': 0, 'supps_total': 0}
SERVER = {'rows': {U1: {'data': BLOB, 'version': 5}}, 'shared': {}, 'tables': {'checkins': [CK]}}
RULES = [(0, 12, 0), (6, 12, 50), (11, 12, 92), (12, 12, 100), (15, 12, 100)]

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(bypass_csp=True)
        ctx.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
        ctx.route('**/*.supabase.co/**', lambda r: r.abort())
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.add_init_script('window.__SERVER=' + json.dumps(SERVER) + ';window.__UID=' + json.dumps(U1) + ';'
            + 'if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();'
            + "localStorage.setItem('fyh_cache_owner'," + json.dumps(U1) + ");localStorage.setItem('fyh_cache_base_version','5');}")
        pg.goto(BASE, wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=15000)
        pg.wait_for_timeout(800)
        J = lambda s: pg.evaluate(s)
        print('1. App')
        for g, t, pct in RULES:
            r = dict(CK, water_glasses=g, water_goal=t, meals_total=0)
            got = J('(r=>[ckOverallScore(ckPillarStats([r])),ckIsGoodDay(r)])(%s)' % json.dumps(r))
            check(got == [pct, g >= t], f'{g}/{t} -> {got}')
        check(J('ckPillarStats([%s]).watTot' % json.dumps(dict(CK, water_goal=0))) == 0, 'no goal (renal): pillar ignored')
        J('swTab(10)'); pg.wait_for_timeout(1500)
        J('openProgressClient("c1")'); pg.wait_for_timeout(400)
        row = pg.inner_text('.pr-wk tbody tr')
        check('50%' in row and '75%' in row, f'weekly table: water 50%, score 75% ({row!r})')
        check(J("homeActivityPillarsHtml(ckPillarStats([%s]))" % json.dumps(CK)).count('💧 50%') == 1, 'home tooltip 💧 50%')
        check(J("progressWeakestPillarTxt(ckPillarStats([%s]))" % json.dumps(CK)) == '💧 50%', 'weakest pillar 💧 50%')
        card = J("(()=>{for(const n of Object.getOwnPropertyNames(window)){const f=window[n];if(typeof f==='function'&&/📲 Πρόοδος πελάτη/.test(String(f))&&/ckPillarStats/.test(String(f)))return f(clients[0])}return ''})()")
        check('50% · όλος ο στόχος 0/1 μέρες' in (card or ''), 'client card: 50% + full days')

        print('2. Link')
        J('Cloud.publishPlan(clients[0])'); pg.wait_for_timeout(600)
        shared = J('window.__SERVER.shared')
        cp = ctx.new_page()
        cp.on('pageerror', lambda e: errors.append('plan: ' + str(e)))
        cp.add_init_script('window.__SERVER=' + json.dumps({'shared': shared}) + ";localStorage.setItem('fyh_portal_tokA_onboardingSeen','1');localStorage.setItem('fyh_portal_tokA_goalHeroSeen','1');")
        cp.goto(f'http://localhost:{PORT}/plan.html?t=tokA', wait_until='domcontentloaded')
        cp.wait_for_selector('#todayMealsCard', timeout=8000)
        goal = cp.evaluate('checkinSummaryFor(todayKey()).p_water_goal')
        n = goal - 1
        cp.locator('.water .glass').nth(n - 1).click(); cp.wait_for_timeout(700)
        sent = [c for c in cp.evaluate('window.__SERVER.rpcCalls||[]') if c[0] == 'submit_checkin']
        check(sent and sent[-1][1]['p_water_glasses'] == n, f'tap {n}/{goal} glasses is sent to the dietitian')
        st = cp.evaluate('pillarStats([new Date()])')
        check(abs(st['watSum'] - n / goal) < 1e-9 and st['watDone'] == 0, f'link pillar {n}/{goal} partial')
        cp.evaluate('go("prog")'); cp.wait_for_timeout(300)
        week = round(cp.evaluate('(s=>s.watSum/s.watTot*100)(pillarStats(weekDatesOffset(0),{upToToday:true}))'))
        check(f'{week}%' in cp.inner_text('.view.active') and week > 0, f'progress tab shows water {week}%')
        cp.close()

        print('3. Συντονισμός')
        sp = ctx.new_page()
        sp.goto(f'http://localhost:{PORT}/syntonismos.html', wait_until='domcontentloaded'); sp.wait_for_timeout(500)
        for g, t, pct in RULES:
            r = dict(CK, water_glasses=g, water_goal=t, meals_total=0)
            check(sp.evaluate('r=>overallScore(pillarStats([r]))', r) == pct, f'{g}/{t} -> {pct}')
        br.close()
finally:
    srv.terminate()

errs = [e for e in errors if 'favicon' not in e]
if errs: print('\nconsole errors:', *errs[:10], sep='\n  ')
print(f"\n{'PASS' if not fails and not errs else 'FAIL'} — {len(fails)} failed checks, {len(errs)} console errors")
sys.exit(1 if fails or errs else 0)
