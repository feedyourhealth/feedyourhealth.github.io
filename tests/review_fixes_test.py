"""Independent review of H1–H6 (2026-12-18) — fixes H-1, H-2, M-1, M-2, M-3, M-3a + Low items.

H-1  Word (.rtf) + Google Docs (.docx) supplements = same rules as PDF/link (clientSuppGroups): renal (recommended
     protein powders hidden, «μόνο με έγκριση του νεφρολόγου σας» + plain warning), <18 (ergogenic recommendations
     hidden, a manual creatine without training timing), hormone boosters never recommended, caffeine EFSA caps,
     doses in g/mg, certified-products note for athletes, no internal labels.
H-2  Link check-in: renal client without nephrologist value → p_water_goal 0 (column is integer NOT NULL default 0).
M-1  Renal + <18 → no automatic protein OR sodium change + «ανήλικος με νεφρική επιβάρυνση — απαιτείται νεφρολόγος».
M-2  Missing age = adult (H4 adjusted weight still applies) + «Λείπει ημερομηνία γέννησης»; missing height warning.
M-3  Pregnancy / lactation: range lower bound = 1.1 / 1.3; the preset default is not flagged «εκτός εύρους».
M-3a Cached start: the client is rendered and save() runs BEFORE the cloud load finishes → the protein migration
     still uses the saved dayTargets grams (190 g), not a re-rendered value.
Low  recovery-drink CHO on actual weight · <18 caffeine without weight → no dose line · keto text for the
     protein+fat>target alert · Lipometria PDF for <18 shows «FAO/WHO/UNU 1985» · nephrologist value with renal
     turned off → «τιμή νεφρολόγου — νεφρικό ανενεργό».
Uses the fake in-browser Supabase — never touches real data.
"""
import json, re, subprocess, sys, time, urllib.request, io
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8937
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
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
    c = {'id': i, 'name': name, 'allergenListsVer': 2, 'foodExclude': [], 'protGkgSrc': 'preset', 'medConditions': {},
         'formula': 'mifflin', 'activity': 'sed', 'goal': '0', 'macroPreset': 'balanced', 'weekPlan': WEEK, 'lang': 'el'}
    c.update(kw); return c

CLIENTS = [
    # renal adult, BMI 44.7 → protein reference 108.9 kg
    cl('r1', 'Νεφρικός', sex='M', age=46, height=185, weight=153, bf=44, goal='-500', macroPreset='loss', medConditions={'renal': True},
       supps=['creatine', 'whey', 'vit_d3'], shareToken='tokR',
       selectedSupplements=[{'supplement': 'Φυτική πρωτεΐνη (μπιζέλι/σόγια)', 'dose': '0.3-0.4g/kg', 'info': ''},
                            {'supplement': 'Omega-3 (EPA+DHA)', 'dose': '1-2 g/ημέρα', 'info': ''}]),
    # 16 y footballer: ergogenic recommendations hidden, a manual creatine stays without timing
    cl('m5', 'Ανήλικος', sex='M', age=16, height=175, weight=65, sport='football', trainDays=td([0, 2, 4]), supps=['creatine'],
       selectedSupplements=[{'supplement': 'Καφεΐνη', 'dose': '3-6mg/kg', 'info': ''}, {'supplement': 'Whey Protein', 'dose': '0.25-0.40g/kg', 'info': ''},
                            {'supplement': 'Βιταμίνη D3', 'dose': '1000 IU', 'info': ''}]),
    # adult athlete: caffeine capped, certified note, tribulus recommendation hidden
    cl('a2', 'Αθλητής', sex='M', age=22, height=180, weight=78, bf=11, sport='football', trainDays=td([0, 1, 3, 4]), supps=['whey', 'caffeine'],
       selectedSupplements=[{'supplement': 'Tribulus Terrestris', 'dose': '500 mg', 'info': ''}]),
    # obese athlete with recovery drink + whey: CHO on actual weight, whey on reference weight
    cl('ob', 'Δρομέας ΔΜΣ 39', sex='M', age=35, height=175, weight=120, sport='running', supps=['recovery', 'whey']),
    # M-1 renal minor
    cl('rm', 'Νεφρικός ανήλικος', sex='F', age=15, height=165, weight=55, sport='swimming', medConditions={'renal': True}),
    # M-2 missing age (BMI 44.7) and missing height
    cl('na', 'Χωρίς ηλικία', sex='M', age=None, height=185, weight=153),
    cl('nh', 'Χωρίς ύψος', sex='F', age=40, height=None, weight=90),
    # M-3 lactating on balanced, pregnant migrated below floor
    cl('lc', 'Θηλάζουσα', sex='F', age=31, height=168, weight=66, lactating=True, lactationStartDate='2026-10-01'),
    cl('pg', 'Έγκυος', sex='F', age=32, height=165, weight=70, prePregnancyWeight=64, pregnant=True, gestationalWeek=20,
       protGkg=1.0, protGkgSrc='migrated'),
    # Low: minor caffeine without weight · keto alert · nephrologist value with renal off
    cl('mw', 'Ανήλικος χωρίς βάρος', sex='M', age=15, height=170, weight=None, supps=['caffeine']),
    cl('kt', 'Κετογονική', sex='M', age=40, height=178, weight=85, dietType='keto', macroPreset='custom', macroP=25, macroF=60, macroC=15,
       goal='-500', protGkg=3.5, protGkgSrc='manual'),   # 298 g + carbs 15% + fat floor 43 g > target
    cl('nf', 'Πρώην νεφρικός', sex='M', age=50, height=175, weight=80, protGkg=0.6, protGkgSrc='manual', protGkgRenal=True),
]
BLOB = {'clients': CLIENTS, 'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
        'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-12-01T00:00:00Z'}
INTERNAL = ('KDIGO', 'g/kg', 'mg/kg', 'βάρος αναφοράς', 'εκτός εύρους', 'κίνδυνος doping', 'ενημέρωση γονέα', 'νεφρική επιβάρυνση)')

def rtf_text(rtf):
    units = []
    def flush(out):
        if units:
            out.append(b''.join(u.to_bytes(2, 'little') for u in units).decode('utf-16-le', 'replace')); units.clear()
    out, i = [], 0
    for m in re.finditer(r'\\uc0\\u(-?\d+) ?|([^\\]+)|(\\[a-z]+-?\d* ?)|(\\.)', rtf):
        if m.group(1) is not None:
            units.append(int(m.group(1)) & 0xFFFF)
        else:
            flush(out)
            if m.group(2): out.append(m.group(2))
            elif m.group(4) and m.group(4)[1] in '\\{}': out.append(m.group(4)[1])
    flush(out)
    return ''.join(out)

CAPTURE = ('window.__blobs=[];URL.createObjectURL=function(b){window.__blobs.push(b);return "blob:x";};'
           'HTMLAnchorElement.prototype.click=function(){};'
           'window.__pdf=[];window.open=function(){return {document:{write:function(h){window.__pdf.push(h);},close:function(){}},print:function(){},focus:function(){}};};')

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(40):
        try: urllib.request.urlopen(BASE, timeout=1); break
        except Exception: time.sleep(0.25)
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(bypass_csp=True, viewport={'width': 1400, 'height': 1000})
        ctx.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
        ctx.route('**/*.supabase.co/**', lambda r: r.abort())
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        SERVER = {'rows': {U1: {'data': BLOB, 'version': 5}}, 'shared': {}, 'tables': {}}
        pg.add_init_script('window.__SERVER=' + json.dumps(SERVER) + ';window.__UID=' + json.dumps(U1) + ';'
                           + 'if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();}' + CAPTURE)
        pg.goto(BASE, wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=15000)
        pg.wait_for_timeout(1000)
        J = lambda s: pg.evaluate(s)
        T = lambda cid: J('(function(){var c=clients.find(x=>x.id===%s),t=calcTDEE(c);return {p:t.p,src:t.pSrc,ref:t.pRefKg,mode:t.pRefMode,'
                          'gkg:t.pGkg,out:t.pOutOfRange,range:t.pRange,nephro:t.pNephroInactive,w:t.warnings.map(function(w){return w.msg;})};})()' % json.dumps(cid))

        def word(cid):
            J('window.__blobs=[]; selectClient(%s); exportWord()' % json.dumps(cid)); pg.wait_for_timeout(400)
            return rtf_text(J('window.__blobs[0].text()'))
        def gdocs(cid):
            J('window.__blobs=[]; selectClient(%s); exportGoogleDocs()' % json.dumps(cid))
            pg.wait_for_function('window.__blobs.length>0', timeout=15000)
            return J('JSZip.loadAsync(window.__blobs[0]).then(function(z){return z.file("word/document.xml").async("string");})'
                     '.then(function(x){return x.replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,"\\"");})')
        def supp_part(txt):
            i = txt.find('Πρωτόκολλο Συμπληρωμάτων')
            return txt[i:] if i >= 0 else ''

        print('H-1. Word + Google Docs use the PDF/link supplement rules')
        for kind, fn in (('Word', word), ('GDocs', gdocs)):
            s = supp_part(fn('r1'))
            check('Whey Protein - 27-44g — ⚠️ μόνο με έγκριση του νεφρολόγου σας' in s, f'{kind} renal: whey in grams (× 108.9 kg) + nephrologist note')
            check('Κρεατίνη' in s and s.count('μόνο με έγκριση του νεφρολόγου σας') >= 2, f'{kind} renal: creatine kept with note')
            check('Φυτική πρωτεΐνη' not in s and 'Omega-3' in s, f'{kind} renal: recommended plant protein hidden, omega-3 kept')
            check('Μην ξεκινήσετε κρεατίνη ή πρωτεΐνη σε σκόνη χωρίς έγκριση του νεφρολόγου σας' in s, f'{kind} renal: plain warning paragraph')
            check(not [x for x in INTERNAL if x in s], f'{kind} renal: no internal labels {[x for x in INTERNAL if x in s]}')
            s = supp_part(fn('m5'))
            check('Καφεΐνη' not in s and 'Whey' not in s and 'Βιταμίνη D3' in s, f'{kind} <18: ergogenic recommendations hidden, D3 kept')
            m = re.search(r'—\s+Κρεατίνη', s)
            check('Κρεατίνη' in s and m is not None and "60' πριν" not in s and 'Αμέσως μετά' not in s, f'{kind} <18: manual creatine listed without training timing')
            check('ενημέρωση γονέα' not in s, f'{kind} <18: no internal minor label')
            s = supp_part(fn('a2'))
            check('έως 200 mg περίπου 60 λεπτά πριν την προπόνηση (όχι πάνω από 400 mg συνολικά την ημέρα)' in s, f'{kind} athlete: caffeine capped (not 234-468 mg)')
            check('Whey Protein - 20-31g — μόνο πιστοποιημένα προϊόντα (Informed Sport / NSF Certified for Sport)' in s, f'{kind} athlete: whey in grams + certified note')
            check('Tribulus' not in s and 'mg/kg' not in s and 'g/kg' not in s, f'{kind} athlete: tribulus hidden, no per-kg doses')

        print('H-2. Link check-in: no water goal → 0')
        snap = J('Cloud.publishPlan(clients.find(x=>x.id==="r1")).then(()=>window.__SERVER.shared["tokR"].snapshot)')
        cp = ctx.new_page()
        cp.on('pageerror', lambda e: errors.append('plan: ' + str(e)))
        cp.add_init_script('window.__SERVER=' + json.dumps({'shared': J('window.__SERVER.shared')}) + ';'
                           + "localStorage.setItem('fyh_portal_tokR_onboardingSeen','1');localStorage.setItem('fyh_portal_tokR_goalHeroSeen','1');")
        cp.goto(f'http://localhost:{PORT}/plan.html?t=tokR', wait_until='domcontentloaded')
        cp.wait_for_selector('#todayMealsCard', timeout=8000); cp.wait_for_timeout(400)
        ci = cp.evaluate('checkinSummaryFor(todayKey())')
        check(ci is not None and ci['p_water_goal'] == 0, f"renal link: p_water_goal 0, not null/8 ({ci and ci['p_water_goal']})")
        cp.close()
        snapA = J('Cloud.publishPlan(clients.find(x=>x.id==="a2")).then(()=>window.__SERVER.shared[clients.find(x=>x.id==="a2").shareToken].snapshot)')
        tokA = J('clients.find(x=>x.id==="a2").shareToken')
        cp = ctx.new_page()
        cp.add_init_script('window.__SERVER=' + json.dumps({'shared': J('window.__SERVER.shared')}) + ';'
                           + f"localStorage.setItem('fyh_portal_{tokA}_onboardingSeen','1');localStorage.setItem('fyh_portal_{tokA}_goalHeroSeen','1');")
        cp.goto(f'http://localhost:{PORT}/plan.html?t={tokA}', wait_until='domcontentloaded')
        cp.wait_for_selector('#todayMealsCard', timeout=8000); cp.wait_for_timeout(400)
        ci = cp.evaluate('checkinSummaryFor(todayKey())')
        check(ci is not None and ci['p_water_goal'] >= 6, f"normal link: water goal unchanged ({ci and ci['p_water_goal']})")
        cp.close()

        print('M-1. Renal + <18: no automatic protein change')
        t = T('rm')
        check(t['src'] == 'preset' and t['p'] == 77, f"protein stays on the swimming preset 1.4 × 55 = 77 g ({t['p']} g, {t['src']})")
        check(any('Ανήλικος με νεφρική επιβάρυνση — απαιτείται νεφρολόγος' in w for w in t['w']), 'warning «ανήλικος με νεφρική επιβάρυνση — απαιτείται νεφρολόγος»')
        check(not any('1.3 g/kg' in w for w in t['w']), 'no adult >1.3 g/kg renal alert for a minor')
        na = J('(function(){var L=getProtocolNutrientLimits(clients.find(x=>x.id==="rm"));return L?L.na:null;})()')
        check(na is None, f"renal minor: no automatic sodium limit either (salt-wasting possible) ({na})")
        check(any('πρωτεΐνης ή νατρίου' in w for w in t['w']), 'warning names protein AND sodium')
        J('selectClient("rm"); renderMain(); swTab(1); var _b=document.getElementById("sec-macros-body"); if(!_b||_b.style.display==="none")toggleSec("macros");')
        pg.wait_for_timeout(400)
        mac = J('document.getElementById("sec-macros").innerText')
        check('χωρίς αυτόματο όριο' in mac and '2.000 mg' not in mac, 'renal box (minor): sodium «χωρίς αυτόματο όριο», no 2.000 mg')
        na1 = J('getProtocolNutrientLimits(clients.find(x=>x.id==="r1")).na')
        check(na1 == 2000, f"adult renal: sodium <2000 mg unchanged ({na1})")
        t = T('r1')
        check(t['p'] == 87 and t['src'] == 'renal', f"adult renal unchanged: 0.8 × 108.9 = 87 g ({t['p']}, {t['src']})")

        print('M-2. Missing age = adult, missing height warning')
        t = T('na')
        check(t['mode'] == 'adjusted' and t['ref'] == 108.9, f"no age, BMI 44.7 → adjusted 108.9 kg (was: treated as minor → 153) ({t['mode']}, {t['ref']})")
        check(any('Λείπει ημερομηνία γέννησης' in w for w in t['w']), 'warning «λείπει ημερομηνία γέννησης»')
        check(J('isMinorClient(clients.find(x=>x.id==="na"))') is False, 'isMinorClient agrees: adult')
        t = T('nh')
        check(any('Λείπει ύψος — πρωτεΐνη σε πραγματικό βάρος' in w for w in t['w']) and t['ref'] == 90, f"no height: warning + actual weight ({t['ref']})")
        t = T('a2')
        check(not any('Λείπει' in w for w in t['w']), 'complete client: no missing-data warnings')

        print('M-3. Pregnancy / lactation floor in the range')
        t = T('lc')
        check(t['gkg'] == 1.3 and t['out'] is False and t['range']['lo'] == 1.3, f"lactating, balanced: 1.3 g/kg default, range from 1.3, not flagged ({t['gkg']}, {t['range']}, {t['out']})")
        t = T('pg')
        check(t['range']['lo'] == 1.1 and t['out'] is True, f"pregnant, migrated 1.0 g/kg: below the 1.1 floor → flagged ({t['range']}, {t['out']})")
        J('selectClient("pg"); proteinUsePresetDefault();'); pg.wait_for_timeout(300)
        t = T('pg')
        check(t['gkg'] == 1.1 and t['out'] is False and t['p'] == 70, f"pregnant → default 1.1 × 64 = 70 g, not flagged ({t['gkg']}, {t['p']}, {t['out']})")

        print('Low items')
        d = J('(function(){var c=clients.find(x=>x.id==="ob");return {rec:suppClientDose("recovery","1g/kg CHO + 20-30g πρωτεΐνη",c,"el"),'
              'whey:suppClientDose("whey","0.25-0.40g/kg",c,"el"),ref:proteinRefWeight(c).kg};})()')
        check(d['rec'] == '120g CHO + 20-30g πρωτεΐνη', f"recovery drink CHO on actual 120 kg ({d['rec']})")
        exp = f"{round(0.25*d['ref'])}-{round(0.40*d['ref'])}g"
        check(d['whey'] == exp and d['ref'] < 120, f"whey on the reference weight {d['ref']} kg ({d['whey']} = {exp})")
        cd = J('caffeineDoseText(clients.find(x=>x.id==="mw"),"el")')
        check(cd == '', f"<18 without weight: no caffeine dose line ({cd!r})")
        J('selectClient("mw"); renderMain(); swTab(2);'); pg.wait_for_timeout(500)
        sn = J('(document.getElementById("supp-notes")||{}).innerText||""')
        check('0 mg' not in sn and 'ανήλικος χωρίς βάρος' in sn, f"plan view: «ανήλικος χωρίς βάρος», no 0 mg ({sn[-120:]!r})")
        t = T('kt')
        kw = [w for w in t['w'] if w.startswith('🔴')]
        check(kw and kw[0].startswith('🔴 Κετογονική') and 'βγαίνουν 0' not in kw[0], f"keto alert names the total, not «carbs 0» ({kw[:1]})")
        t = T('nf')
        check(t['nephro'] is True and t['p'] == 48, f"nephrologist 0.6 kept with renal off, flagged ({t['p']} g)")
        J('selectClient("nf"); renderMain(); swTab(1); var _b=document.getElementById("sec-macros-body"); if(!_b||_b.style.display==="none")toggleSec("macros");')
        pg.wait_for_timeout(500)
        check('τιμή νεφρολόγου — νεφρικό ανενεργό' in J('document.getElementById("sec-macros").innerText'), 'macros: badge «τιμή νεφρολόγου — νεφρικό ανενεργό»')
        check(T('r1')['nephro'] is False, 'no badge while renal is on')
        J('window.__pdf=[]; selectClient("rm"); exportLipometriaPDF()'); pg.wait_for_timeout(800)
        lp = ''.join(J('window.__pdf'))
        check('FAO/WHO/UNU 1985' in lp and 'Schofield' not in lp, 'Lipometria PDF (<18): «FAO/WHO/UNU 1985»')
        J('window.__pdf=[]; selectClient("a2"); exportLipometriaPDF()'); pg.wait_for_timeout(800)
        lp = ''.join(J('window.__pdf'))
        check('FAO/WHO/UNU' not in lp and 'Cunningham' in lp, 'Lipometria PDF (adult athlete): its own equation (Cunningham)')
        pg.close()

        print('M-3a. Cached start: render + save() before the cloud load ends → saved grams kept')
        LEG = {'id': 'lg', 'name': 'Παλιός πελάτης', 'allergenListsVer': 2, 'foodExclude': [], 'medConditions': {},
               'sex': 'M', 'age': 30, 'height': 180, 'weight': 80, 'bf': 15, 'formula': 'mifflin', 'activity': 'mod', 'goal': '0',
               'macroPreset': 'balanced', 'macroP': 25, 'macroF': 25, 'macroC': 50, 'weekPlan': WEEK, '_publishedPlanHash': 'h1',
               'dayTargets': [{'k': 2900, 'p': 190, 'f': 80, 'c': 380} for _ in range(7)]}
        blob2 = dict(BLOB, clients=[LEG])
        S2 = {'rows': {U1: {'data': blob2, 'version': 5}}, 'shared': {}, 'tables': {}, 'latency': 2500}
        pc = ctx.new_page()
        pc.on('pageerror', lambda e: errors.append('cached: ' + str(e)))
        pc.add_init_script('window.__SERVER=' + json.dumps(S2) + ';window.__UID=' + json.dumps(U1) + ';'
                           + 'if(!sessionStorage.__seeded2){sessionStorage.__seeded2=1;localStorage.clear();'
                           + 'localStorage.setItem("fyh_clients",' + json.dumps(json.dumps([LEG])) + ');'
                           + 'localStorage.setItem("fyh_cache_owner",' + json.dumps(U1) + ');localStorage.setItem("fyh_cache_base_version","5");}')
        pc.goto(BASE, wait_until='domcontentloaded')
        pc.wait_for_function('window.Cloud && Cloud.user && window.clients && clients.length===1 && typeof renderMain==="function"', timeout=15000)
        pc.wait_for_timeout(300)
        early = pc.evaluate('(function(){var loaded=Cloud._loaded; selectClient("lg"); renderMain(); swTab(1); var c=getC();'
                            'var t=calcTDEE(c); getDayTgtEff(c,t); save(); return {loaded:loaded, calc:t.p, dt:c.dayTargets[0].p, dirty:Cloud._isDirty()};})()')
        check(early['loaded'] is False, f"render + save() happened before the cloud load finished ({early})")
        check(early['calc'] != 190, f"fixture: the new calculation differs from the saved 190 g ({early['calc']} g)")
        check(early['dt'] == 190, f"rendering a not-yet-migrated client does not rewrite c.dayTargets ({early['dt']} g)")
        pc.wait_for_function('Cloud._loaded===true && clients[0].protGkgSrc==="migrated"', timeout=20000)
        pc.wait_for_function('(window.__SERVER.rows["user-111"].data.clients[0]||{}).protMigration', timeout=30000)
        r = pc.evaluate('(function(){var c=clients[0],t=calcTDEE(c);return {g:c.protMigration.grams,src:c.protMigration.source,p:t.p,'
                        'srv:window.__SERVER.rows["user-111"].data.clients[0].protMigration};})()')
        check(r['g'] == 190 and r['src'] == 'dayTargets' and r['p'] == 190, f"migration kept the saved 190 g ({r['g']} g, {r['src']}, now {r['p']} g)")
        check(r['srv'] and r['srv'].get('grams') == 190, f"cloud row carries the migration with 190 g ({r['srv']})")
        after = pc.evaluate('(function(){var c=clients[0];renderMain();return c.dayTargets[0].p;})()')
        check(after == 190, f"after the migration, rendering writes dayTargets again with the same grams ({after})")
        pc.close()
        br.close()
finally:
    srv.terminate()

if errors: print('PAGE ERRORS:', errors[:5])
print(f"\n{'FAIL' if fails or errors else 'PASS'} — {len(fails)} failed checks, {len(errors)} page errors")
sys.exit(1 if fails or errors else 0)
