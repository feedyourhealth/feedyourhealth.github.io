"""H3: one-time protein % → g/kg migration on cloud load (fake Supabase, never the real project).
Checks: runs once (2nd load = no change, no upload) · grams = saved c.dayTargets protein (weekly average if
days differ; new calculation when nothing is saved OR no plan was ever published) · never overwrites a client that already has
protGkg / protGkgSrc · touches no other client field."""
import copy, json, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8931
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
NEW = ('protGkg', 'protGkgSrc', 'protMigration')
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

def cl(i, name, **kw):
    c = {'id': i, 'name': name, 'sex': 'M', 'age': 40, 'weight': 90, 'height': 178, 'activity': 'mod', 'goal': '-500',
         'macroPreset': 'loss', 'macroP': 35, 'macroF': 30, 'macroC': 35, 'allergenListsVer': 2,
         'foodExclude': ['Μανιτάρια'], 'notes': 'σημείωση', 'medConditions': {'diabetes': True}}
    c.update(kw); return c

def days(ps, k=2000):
    return [{'k': k, 'p': p, 'f': 70, 'c': 200} for p in ps]

FIX = [
    # m1: saved targets 190 g every day — the live calc would give 203 g → must keep 190
    cl('m1', 'Saved 190 (calc 203)', dayTargets=days([190] * 7), _publishedPlanHash='h1', _publishedPlanHashVer=3),
    # m2: saved protein differs per day → weekly average round(876/7)=125
    cl('m2', 'Saved varies', sex='F', weight=64, height=165, macroPreset='balanced', macroP=25, macroF=25, macroC=50, goal='0',
       dayTargets=days([120, 130, 125, 118, 132, 126, 125]), savedPlans=[{'kind': 'sent', 'date': '2026-10-01', 'sentDates': ['2026-10-01']}]),
    # m3: nothing saved → falls back to the new (H1+H2) calculation
    cl('m3', 'No saved targets', weight=82, macroPreset='strength', macroP=30, macroF=25, macroC=45, sport='crossfit', _publishedPlanHash='h3'),
    # m4: an incomplete dayTargets (a day without p) counts as nothing saved
    cl('m4', 'Broken saved targets', dayTargets=days([150] * 6) + [{'k': 2000}], prevShareTokens=['oldtok']),
    # m5: saved 78 g but NO plan ever published (half-filled profile, shareToken alone does not count) → new calculation
    cl('m5', 'Saved 78, never published', dayTargets=days([78] * 7), shareToken='tok-only-from-opening'),
    # m6 (H4): BMI 44.7 → protein reference = adjusted weight 108.9 kg; saved 251 g must stay 251 g (= 2.30 g/kg)
    cl('m6', 'Obese, saved 251', weight=153, height=185, age=46, dayTargets=days([251] * 7), _publishedPlanHash='h6'),
    cl('k1', 'Has protGkg manual', protGkg=2.0, protGkgSrc='manual'),
    cl('k2', 'Has protGkg no src', protGkg=1.7),
    cl('k3', 'Preset src only', protGkgSrc='preset'),
    cl('k4', 'Reviewed', protGkg=2.6, protGkgSrc='reviewed'),
    cl('n1', 'No weight', weight=None),
]
MIGRATE = {'m1', 'm2', 'm3', 'm4', 'm5', 'm6'}
EXPECT = {'m1': (190, 'dayTargets', 190, 190), 'm2': (125, 'dayTargets', 118, 132), 'm3': (None, 'calc', None, None), 'm4': (None, 'calc', None, None), 'm5': (None, 'calc-unpublished', None, None), 'm6': (251, 'dayTargets', 251, 251)}

def blob(clients):
    return {'clients': clients, 'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
            'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-10-01T00:00:00Z'}

def open_page(ctx, server, seed_clear):
    page = ctx.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and '[CLOUD] load' not in m.text else None)
    js = 'window.__SERVER=' + json.dumps(server) + ';window.__UID=' + json.dumps(U1) + ';'
    if seed_clear: js += 'if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();}'
    page.add_init_script(js)
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=10000)
    page.wait_for_timeout(2500)          # let any save()/upload settle
    return page

def strip(c):
    return {k: v for k, v in c.items() if k not in NEW}

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()
        def ctx():
            c = br.new_context(bypass_csp=True)
            c.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
            c.route('**/*.supabase.co/**', lambda r: r.abort())
            return c

        print('A. First load of un-migrated data')
        S = {'rows': {U1: {'data': blob(copy.deepcopy(FIX)), 'version': 5}}}
        cA = ctx(); pg = open_page(cA, S, True)
        got = {c['id']: c for c in pg.evaluate('JSON.parse(JSON.stringify(clients))')}
        fix = {c['id']: c for c in FIX}
        for i in sorted(MIGRATE):
            c = got[i]
            check(c.get('protGkgSrc') == 'migrated' and c.get('protGkg', 0) > 0 and isinstance(c.get('protMigration'), dict),
                  f'{i}: migrated ({c.get("protGkg")} g/kg, src {c.get("protGkgSrc")})')
        # 2. grams: = saved dayTargets protein (avg), else = the new calculation (same client without the new fields)
        g = pg.evaluate('''(ids)=>ids.map(function(id){var c=clients.find(x=>x.id===id);var o=JSON.parse(JSON.stringify(c));
            delete o.protGkg;delete o.protGkgSrc;delete o.protMigration;var a=calcTDEE(c),b=calcTDEE(o);
            var d=makeDayTgtDefaults(c,a).map(function(x){return x.p;});
            return {id:id,now:a.p,calc:b.p,rec:c.protMigration,days:d};})''', sorted(MIGRATE))
        for r in g:
            want, src, mn, mx = EXPECT[r['id']]
            if want is None: want = r['calc']
            m = r['rec']
            check(r['now'] == want == m['grams'] and m['source'] == src and m['dayMin'] == mn and m['dayMax'] == mx,
                  f"{r['id']}: protein {r['now']} g = expected {want} g from {src} (recorded {m['grams']} g, {m['source']}, days {m['dayMin']}–{m['dayMax']}, calc {r['calc']} g)")
            check(set(r['days']) == {want}, f"{r['id']}: every day of the new targets has {want} g protein ({r['days']})")
        check([r for r in g if r['id'] == 'm5'][0]['calc'] != 78, 'm5 fixture: saved 78 g really differs from the calculation')
        m6 = pg.evaluate('(function(){var c=clients.find(x=>x.id==="m6");var t=calcTDEE(c);return {ref:t.pRefKg,mode:t.pRefMode,gkg:c.protGkg,rec:c.protMigration.refKg};})()')
        check(m6['ref'] == 108.9 and m6['mode'] == 'adjusted' and m6['rec'] == 108.9 and abs(m6['gkg'] - 251 / 108.9) < 0.0001,
              f"m6: migrated on the adjusted reference weight ({m6})")
        # H4 reference weight at BMI >=30: the %BF exception (below Gallagher obeseLo) needs a sport set
        h4 = pg.evaluate('''(function(){
            var td=[0,1,2,3,4,5,6].map(function(d){return d===0||d===2||d===4;});
            var base={sex:'M',age:25,height:185,weight:105,bf:12,formula:'mifflin',sport:'weightlifting',activity:'sed',goal:'0',
              macroPreset:'balanced',macroP:25,macroF:25,macroC:50,trainDays:td,metActivities:[{met:6.0,mins:60,days:[0,2,4]}],medConditions:{},protGkgSrc:'preset'};
            function run(o){var c=Object.assign(JSON.parse(JSON.stringify(base)),o);var t=calcTDEE(c);
              return {ref:t.pRefKg,mode:t.pRefMode,auto:t.pRefAuto,note:t.pRefNote||'',eq:t.bmrEq,p:t.p};}
            return {lifter:run({}), lifterNoSport:run({sport:null}), lifterBf26:run({bf:26}),
              fNoSport:run({sex:'F',age:40,height:165,weight:98,bf:35,sport:null}),
              client1:run({age:46,height:185,weight:153,bf:44,sport:null}), client1Sport:run({age:46,height:185,weight:153,bf:44})};})()''')
        L = h4['lifter']
        check(L['mode'] == 'actual' and L['ref'] == 105 and L['auto'] and 'πραγματικό βάρος' in L['note'] and L['eq'] == 'cunningham' and L['p'] == 189,
              f"H4 M25 lifter 105 kg %BF 12 + sport: actual weight 105 kg, 189 g, Cunningham ({L})")
        for k, why in (('lifterNoSport', 'lifter %BF 12 without sport'), ('lifterBf26', 'lifter %BF 26 (≥ obeseLo 25)'),
                       ('fNoSport', 'F BMI 36 %BF 35 without sport'), ('client1', 'client 1 %BF 44'), ('client1Sport', 'client 1 %BF 44 with sport')):
            r = h4[k]
            check(r['mode'] == 'adjusted' and r['eq'] == 'mifflin' and r['note'] == '', f"H4 {why}: adjusted weight + Mifflin ({r})")
        check(h4['client1']['ref'] == 108.9, f"H4 client 1 adjusted reference 108.9 kg ({h4['client1']['ref']})")
        check(g[0]['calc'] != 190, f"m1 fixture really differs from the live calc ({g[0]['calc']} g vs saved 190 g)")
        # 3. never overwrites existing protGkg / protGkgSrc, nor incomplete clients
        for i in ('k1', 'k2', 'k3', 'k4', 'n1'):
            check(got[i] == fix[i], f'{i}: untouched ({ {k: got[i].get(k) for k in NEW} })')
        # 4. no other field changed on migrated clients
        for i in sorted(MIGRATE):
            diff = sorted(k for k in set(strip(got[i])) | set(fix[i]) if strip(got[i]).get(k) != fix[i].get(k))
            check(not diff, f'{i}: no other field changed {diff}')
        sv = pg.evaluate('window.__SERVER')
        check((sv.get('writes') or 0) == 1, f"exactly one upload for the migration (writes={sv.get('writes')})")
        up = {c['id']: c for c in sv['rows'][U1]['data']['clients']}
        check(all(up[i].get('protGkgSrc') == 'migrated' for i in MIGRATE), 'the upload carries the migrated values')
        dirty = pg.evaluate('localStorage.getItem("fyh_local_dirty")')
        check(dirty is None, f'nothing left dirty after the upload ({dirty})')

        print('B. Second load — same device (cache) and a fresh device')
        pg.reload(wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=10000); pg.wait_for_timeout(2500)
        got2 = {c['id']: c for c in pg.evaluate('JSON.parse(JSON.stringify(clients))')}
        sv2 = pg.evaluate('window.__SERVER')
        check(got2 == got, 'same device reload: clients identical, migration did not run again')
        check((sv2.get('writes') or 0) == 1, f"same device reload: no new upload (writes={sv2.get('writes')})")
        S2 = {'rows': {U1: copy.deepcopy(sv2['rows'][U1])}}
        cB = ctx(); pb = open_page(cB, S2, True)
        got3 = {c['id']: c for c in pb.evaluate('JSON.parse(JSON.stringify(clients))')}
        sv3 = pb.evaluate('window.__SERVER')
        check(got3 == got, 'fresh device: clients identical to the migrated cloud data')
        check((sv3.get('writes') or 0) == 0, f"fresh device: no upload (writes={sv3.get('writes')})")
        br.close()
finally:
    srv.terminate()

errors = [e for e in errors if 'favicon' not in e]
check(not errors, f'no page errors {errors[:3]}')
print('RESULT: ' + ('ALL PASSED' if not fails else f'{len(fails)} FAILED'))
sys.exit(1 if fails else 0)
