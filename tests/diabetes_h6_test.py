"""🩺 H6 — διαβήτης, 2026-12-18.

a) Α55, ΔΜΣ 31, ΣΔ τύπου 2, χωρίς νεφρικό → πρωτεΐνη από g/kg ΠΡΟΣΑΡΜΟΣΜΕΝΟΥ βάρους, ΟΧΙ 35%· η ενεργοποίηση
   του διαβήτη από το παράθυρο δεν αλλάζει πια τα μακροθρεπτικά (applyProtocolMacros αφαιρέθηκε)· υδατάνθρακες
   εκτός 40–50% → μόνο ήπια προειδοποίηση με κανόνες ποιότητας (ίνες ≥30 g).
b) Ίδιος + νεφρικό → κανόνες H5: 0,8 g/kg, νάτριο 2000 mg, χωρίς αυτόματη ενυδάτωση.
c) Έγκυος με GDM → το κατώτατο 175 g υδατανθράκων ισχύει (alert)· όχι προειδοποίηση 40–50%.
d) Διαβητικός πελάτης με παλιό 35% που μετατρέπεται (H3) κρατά τα γραμμάρια πρωτεΐνης του.
e) Carb-loading: ανώτατο 50% των θερμίδων για διαβητικό.
Uses the fake in-browser Supabase — never touches real data.
"""
import json, subprocess, sys, time, urllib.request, io
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8934
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
SHOTS = Path(sys.argv[1]) if len(sys.argv) > 1 else None
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

td = lambda ds: [i in ds for i in range(7)]
DAY = [
    {'name': 'Πρωινό', 'foods': [{'n': 'Αυγά', 'g': 100}, {'n': 'Ψωμί ολικής', 'g': 60}]},
    {'name': 'Μεσημεριανό', 'foods': [{'n': 'Κοτόπουλο στήθος (ψητό)', 'g': 150}, {'n': 'Ρύζι λευκό (βρ.)', 'g': 150}]},
    {'name': 'Βραδινό', 'foods': [{'n': 'Αυγά', 'g': 100}, {'n': 'Ψωμί ολικής', 'g': 40}]},
]
WEEK = {str(i): DAY for i in range(7)}
def cl(i, name, **kw):
    c = {'id': i, 'name': name, 'allergenListsVer': 2, 'foodExclude': [], 'protGkgSrc': 'preset', 'medConditions': {}}
    c.update(kw); return c
C1 = cl('d1', 'Τεστ ΣΔ2', sex='M', age=55, height=175, weight=95, formula='mifflin', activity='light', goal='-300',
        macroPreset='balanced', macroP=25, macroF=30, macroC=45, trainDays=td([]), medConditions={})
C2 = cl('d2', 'Τεστ ΣΔ2 νεφρικό', sex='M', age=55, height=175, weight=95, formula='mifflin', activity='light', goal='-300',
        macroPreset='balanced', macroP=25, macroF=30, macroC=45, trainDays=td([]), medConditions={'diabetes': True, 'renal': True})
C3 = cl('d3', 'Τεστ GDM', sex='F', age=31, height=162, weight=62, prePregnancyWeight=58, pregnant=True, gestationalWeek=26,
        formula='mifflin', activity='sed', goal='0', macroPreset='custom', macroP=20, macroF=50, macroC=30, trainDays=td([]),
        medConditions={'diabetes': True})
# d) παλιός διαβητικός: 35/40/25 από την applyProtocolMacros, δημοσιευμένο πλάνο, αποθηκευμένοι στόχοι 150 g
C4 = cl('d4', 'Τεστ ΣΔ2 παλιός', sex='F', age=60, height=165, weight=88, formula='mifflin', activity='sed', goal='-300',
        macroPreset='custom', macroP=35, macroF=25, macroC=40, trainDays=td([]), medConditions={'diabetes': True},
        _publishedPlanHash='abc', dayTargets=[{'k': 1700, 'p': 150, 'f': 47, 'c': 170} for _ in range(7)])
del C4['protGkgSrc']
C5 = cl('d5', 'Τεστ ΣΔ1 δρομέας', sex='M', age=35, height=180, weight=75, formula='mifflin', activity='sed', goal='0', sport='running',
        macroPreset='balanced', trainDays=td([0, 2, 4]), metActivities=[{'met': 9.8, 'mins': 60, 'days': [0, 2, 4]}],
        medConditions={'diabetes': True})
BLOB = {'clients': [C1, C2, C3, C4, C5], 'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
        'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-12-01T00:00:00Z'}
SERVER = {'rows': {U1: {'data': BLOB, 'version': 5}}, 'shared': {}, 'tables': {}}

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
        pg.add_init_script('window.__SERVER=' + json.dumps(SERVER) + ';window.__UID=' + json.dumps(U1) + ';'
            + 'if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();}')
        pg.goto(BASE, wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=15000)
        pg.wait_for_timeout(1000)
        J = lambda s: pg.evaluate(s)
        T = lambda cid: J('(function(){var c=clients.find(x=>x.id===%s),t=calcTDEE(c);var L=getProtocolNutrientLimits(c);'
                          'return {bmr:t.bmr,bm:t.bmrMethod||t.method||"",ex:t.exerciseDaily,tdee:t.tdee,k:t.target,p:t.p,c:t.carb,f:t.f,src:t.pSrc,ref:t.pRefKg,'
                          'gkg:t.protGperKg,hyd:t.hydBase,hydT:t.hydTrain,auto:t.hydAuto,na:L?L.na:null,'
                          'w:t.warnings.map(function(w){return w.type+"|"+w.msg;})};})()' % json.dumps(cid))
        TABLE = {}

        print('a) M55, BMI 31, type 2 diabetes, no renal')
        check(J('typeof applyProtocolMacros') == 'undefined', 'applyProtocolMacros removed')
        before = T('d1')
        J('selectClient("d1"); renderMain(); openMedicalConditionsModal();'); pg.wait_for_timeout(300)
        J('document.getElementById("chk-diabetes-modal").checked=true; saveMedicalConditions();'); pg.wait_for_timeout(500)
        c1 = J('(function(){var c=clients.find(x=>x.id==="d1");return {d:!!c.medConditions.diabetes,P:c.macroP,F:c.macroF,C:c.macroC,pre:c.macroPreset};})()')
        check(c1['d'] and (c1['P'], c1['F'], c1['C'], c1['pre']) == (25, 30, 45, 'balanced'), f"turning diabetes on does not touch macros ({c1})")
        t = T('d1'); TABLE['a'] = t
        check(t['ref'] == 80.3 and t['src'] == 'preset', f"protein on adjusted weight 80.3 kg (Devine), preset g/kg ({t['p']} g = {t['gkg']} × {t['ref']}, {t['src']})")
        check(t['p'] == before['p'], f"protein grams identical before/after diabetes ({before['p']} → {t['p']})")
        ppct = round(t['p'] * 4 / t['k'] * 100)
        check(ppct < 33, f"protein is not 35% of kcal ({ppct}%)")
        cpct = round(t['c'] * 4 / t['k'] * 100)
        dw = [w for w in t['w'] if 'Διαβήτης: υδατάνθρακες' in w]
        if 40 <= cpct <= 50:
            check(not dw, f"carbs {cpct}% inside 40–50%: no warning")
        else:
            check(dw and dw[0].startswith('warn|') and 'ίνες ≥30 g' in dw[0], f"carbs {cpct}% → soft warning with quality rules ({dw})")
        # force carbs out of range → soft warning only, nothing auto-changed
        J('(function(){var c=clients.find(x=>x.id==="d1");c.macroF=20;})()')
        t2 = T('d1'); cp2 = round(t2['c'] * 4 / t2['k'] * 100)
        dw2 = [w for w in t2['w'] if 'Διαβήτης: υδατάνθρακες' in w]
        check(cp2 > 50 and len(dw2) == 1 and dw2[0].startswith('warn|') and 'οδηγός 40–50%' in dw2[0] and 'ίνες ≥30 g' in dw2[0] and 'όχι όριο' in dw2[0],
              f"carbs {cp2}% → one soft (warn, not alert) message with fibre ≥30 g ({dw2})")
        check(t2['c'] * 4 + t2['p'] * 4 + t2['f'] * 9 - t2['k'] < 15 and cp2 > 50, 'carbs are NOT capped automatically')
        J('(function(){var c=clients.find(x=>x.id==="d1");c.macroF=30;})()')
        check(J('getProtocolFiberTarget(clients.find(x=>x.id==="d1")).g') == 30, 'fibre target 30 g/day from the protocol')
        J('swTab(1)'); pg.wait_for_timeout(500)
        # the test client was created with an explicit 'balanced' preset → 1.0 g/kg. Through the app, choosing
        # «Απώλεια» (ΚΥΡΙΟΣ ΣΤΟΧΟΣ) maps a fresh client to the 'loss' preset → 1.4 g/kg (1.2–1.6).
        gl = J('(function(){var c=clients.find(x=>x.id==="d1");delete c.macroPreset;delete c._macroPresetManual;selectClient("d1");'
               'applyGoalMacros("loss");var t=calcTDEE(c);return {pre:c.macroPreset,p:t.p,gkg:t.pGkg,ref:t.pRefKg,lo:t.pRange&&t.pRange.lo,hi:t.pRange&&t.pRange.hi};})()')
        check(gl['pre'] == 'loss' and gl['gkg'] == 1.4 and gl['ref'] == 80.3 and gl['p'] == 112 and (gl['lo'], gl['hi']) == (1.2, 1.6),
              f"goal «Απώλεια» via the app → 'loss' preset 1.4 × 80.3 = 112 g, range 1.2–1.6 ({gl})")

        print('b) same + renal → H5 rules')
        t = T('d2'); TABLE['b'] = t
        check(t['p'] == round(0.8 * 80.3) and t['src'] == 'renal', f"0.8 × 80.3 = {round(0.8*80.3)} g ({t['p']} g, {t['src']})")
        check(t['na'] == 2000, f"sodium 2000 mg ({t['na']})")
        check(t['hyd'] is None and t['auto'] is False, f"no automatic hydration target ({t['hyd']})")

        print('c) pregnant + gestational diabetes → 175 g floor')
        t = T('d3'); TABLE['c'] = t
        gdm = [w for w in t['w'] if '175g' in w]
        check(t['c'] < 175 and gdm and gdm[0].startswith('alert|'), f"carbs {t['c']} g < 175 → GDM alert ({gdm})")
        check(not any('Διαβήτης: υδατάνθρακες' in w for w in t['w']), 'no 40–50% soft warning in pregnancy')
        J('(function(){var c=clients.find(x=>x.id==="d3");c.macroF=30;})()')
        t3 = T('d3')
        check(t3['c'] >= 175 and not any('175g' in w for w in t3['w']), f"carbs {t3['c']} g ≥ 175 → no GDM alert")

        print('d) migrated diabetic client keeps protein grams')
        m = J('(function(){var c=clients.find(x=>x.id==="d4");var r=migrateClientProteinGkg(c);var t=calcTDEE(c);'
              'return {r:r,src:c.protGkgSrc,g:c.protMigration&&c.protMigration.grams,from:c.protMigration&&c.protMigration.fromPct,p:t.p,P:c.macroP};})()')
        # η μετατροπή τρέχει ήδη αυτόματα στη φόρτωση από το cloud (Cloud._afterLoadMigrations) → r=false εδώ
        check(m['src'] == 'migrated' and m['g'] == 150 and m['from'] == 35 and m['p'] == 150,
              f"old 35% diabetic client → migrated on load, keeps 150 g ({m})")
        TABLE['d'] = T('d4')

        print('e) carb-loading capped at 50% for diabetes')
        LOAD = ('(function(F){var c=JSON.parse(JSON.stringify(clients.find(x=>x.id==="d5")));if(F){c.macroPreset="custom";c.macroF=F;}'
                'var orig=window.getCarbLoadDayIndexes;var t=calcTDEE(c);window.getCarbLoadDayIndexes=function(){return [];};var n=makeDayTgtDefaults(c,t)[2];'
                'window.getCarbLoadDayIndexes=function(){return [2];};var d=makeDayTgtDefaults(c,t)[2];window.getCarbLoadDayIndexes=orig;'
                'return {k:d.k,c:d.c,pct:Math.round(d.c*4/d.k*100),nc:n.c,npct:Math.round(n.c*4/n.k*100),cap:getProtocolCarbCapPct(c),w:c.weight};})(%s)')
        lo = J(LOAD % '55')
        check(lo['cap'] == 50 and lo['npct'] < 50 and lo['c'] > lo['nc'] and 48 <= lo['pct'] <= 50,
              f"normal day {lo['nc']} g ({lo['npct']}%) → carb-load day {lo['c']} g = {lo['pct']}% (capped at 50%, not 10 g/kg = {10*lo['w']} g)")
        hi = J(LOAD % 'null')
        check(hi['npct'] > 50 and hi['c'] == hi['nc'], f"normal day already {hi['npct']}% → carb-loading adds nothing ({hi['nc']} → {hi['c']} g)")
        cl6 = J('(function(){var c=JSON.parse(JSON.stringify(clients.find(x=>x.id==="d5")));c.medConditions={};var t=calcTDEE(c);'
                'var o=window.getCarbLoadDayIndexes;window.getCarbLoadDayIndexes=function(){return [2];};var r=makeDayTgtDefaults(c,t);window.getCarbLoadDayIndexes=o;return {c:r[2].c};})()')
        check(cl6['c'] == 750, f"without diabetes: carb-loading 10 g/kg = 750 g ({cl6['c']})")
        check(not errors, f"no page errors {errors}")

        print('\nTABLE')
        for k, t in TABLE.items():
            print(f"  {k}: BMR {t['bmr']} {t['bm']} | ex {t['ex']} | TDEE {t['tdee']} | target {t['k']} | P {t['p']} g = {t['gkg']} × {t['ref']} [{t['src']}] "
                  f"| C {t['c']} g ({round(t['c']*4/t['k']*100)}%) | F {t['f']} g | hyd {t['hyd']}/{t['hydT']} | Na {t['na']}")
        br.close()
finally:
    srv.terminate()
print('RESULT: ' + ('ALL PASSED' if not fails else f'{len(fails)} FAILED'))
sys.exit(1 if fails else 0)
