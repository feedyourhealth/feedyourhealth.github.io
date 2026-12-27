"""Supplement fixes, phase 1 (2026-12-23). Every block fails on 4bc1afa.

1  Gap analysis: no computed dose anywhere; «παίρνει / στόχος / λείπουν» with the right unit; empty dose box = not saved;
   iron → ferritin text (4 languages) instead of a dose; ALA + DHA (and the B vitamins) → one row; no integer rounding
   before the comparison; entries of the basic list are not overwritten, and the form does not overwrite a typed dose.
2  Word / Google Docs / link: dose PER INTAKE at every time (link: snapshot.takes); an old published link still opens.
3  «Πρωτεΐνη Σκόνη» = whey by code: renal, <18, certified note, no duplicate next to whey. Recovery drink in the renal rule.
5  Old computed doses (info «Ελλείπει:», no src) reach no document/link until a new dose is written, flagged for the dietitian, never
   deleted; a typed dose / the ferritin text beats the catalogue dose of c.supps; zinc and omega-3 matched by code; basic-list iron = text.
4  tribulus, testoboost, ecdy, hgh, antiflam: not selectable, flagged for the dietitian of an old client, in no document/link.
Fake in-browser Supabase, made-up clients only.
"""
import io, json, re, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8961
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

def step(title, fn):
    """One broken block (old code) must not hide the others."""
    print(title)
    try: fn()
    except Exception as e: check(False, f'{title}: {str(e).splitlines()[0][:200]}')

DAY = [{'name': 'Μεσημεριανό', 'foods': [{'n': 'Ρύζι λευκό (βρ.)', 'g': 200}]}]   # poor day → gaps in everything
def cl(i, **kw):
    c = {'id': i, 'name': 'Δοκιμή ' + i, 'allergenListsVer': 2, 'foodExclude': [], 'protGkgSrc': 'preset', 'medConditions': {}, 'sex': 'F',
         'age': 30, 'height': 168, 'weight': 60, 'formula': 'mifflin', 'activity': 'sed', 'goal': '0', 'macroPreset': 'balanced',
         'weekPlan': {str(d): DAY for d in range(7)}, 'lang': 'el', 'shareToken': 'tok_' + i}
    c.update(kw); return c
PWD = {'supplement': 'Πρωτεΐνη Σκόνη', 'dose': '25-50 g/ημέρα', 'info': '', 'timing': 'μετά την άσκηση'}
IRON = {'supplement': 'Σίδηρος', 'dose': 'x', 'note': 'ironFerritin', 'info': '', 'timing': '', 'src': 'gap'}
def old(n, d, k): return {'supplement': n, 'dose': d, 'info': k + ' | Ελλείπει: 9.9', 'timing': 'Με το πρωινό'}
LEG = [old('Omega-3 / Fish Oil', '501g', 'Omega-3 (ALA)'), old('Σίδηρος', '37mg', 'Iron (Fe)'), old('Ψευδάργυρος (Zinc)', '27mg', 'Zinc'),
       old('Ασβέστιο', '1777mg', 'Calcium'), old('Μαγνήσιο', '222mg', 'Magnesium'), old('Β-Complex', '1.7mg', 'B1')]
LEG_DOSES = [x['dose'] for x in LEG]
D3 = {'supplement': 'Βιταμίνη D3', 'dose': '1000-2000 IU/ημέρα', 'info': '', 'timing': 'πρωί με φαγητό'}
ZN = {'supplement': 'Ψευδάργυρος', 'dose': '10-15 mg/ημέρα', 'info': '', 'timing': 'με φαγητό'}
OM = {'supplement': 'Ωμέγα-3', 'dose': '1000-2000 mg/ημέρα', 'info': '', 'timing': 'με φαγητό'}
FE18 = {'supplement': 'Σίδηρος', 'dose': '18 mg/ημέρα', 'info': '', 'timing': 'πρωί χωρίς καφές'}
def gap(n, d, tm): return {'supplement': n, 'dose': d, 'info': '', 'timing': tm, 'src': 'gap'}
GCALC, GZN, GOM = gap('Ασβέστιο', 'DOSE-B mg', 'Με το πρωινό'), gap('Ψευδάργυρος (Zinc)', 'DOSE-Z mg', 'Βραδινό'), gap('Omega-3 / Fish Oil', 'DOSE-O mg', 'Με το πρωινό')
HID = ['tribulus', 'testoboost', 'ecdy', 'hgh', 'antiflam']
HID_NAMES = ['Tribulus', 'Testoboost', 'Ecdysterone', 'HGH Boost', 'Αντιφλεγμονώδες', 'Anti-inflammatory']
CLIENTS = [
    cl('gap'),
    cl('old', selectedSupplements=[{'supplement': 'Omega-3 / Fish Oil', 'dose': '500g', 'info': 'Omega-3 (ALA) | Ελλείπει: 0.6g', 'timing': 'Με το πρωινό'},
                                   {'supplement': 'Ασβέστιο', 'dose': '800-1000 mg/ημέρα', 'info': '', 'timing': 'με φαγητό'}]),
    cl('dose', supps=['vit_d3', 'calc', 'vit_c', 'omega3', 'hmb', 'carb_gel', 'nitrate']),
    cl('doseen', lang='en', supps=['vit_d3', 'hmb', 'carb_gel']),
    cl('excl', supps=['vit_d3'], suppExclude=['vit_d3|Βραδινό']),
    cl('ren', age=45, medConditions={'renal': True}, supps=['recovery'], selectedSupplements=[PWD]),
    cl('kid', age=15, supps=['hmb'], selectedSupplements=[PWD]),
    cl('ath', sport='football', supps=[], selectedSupplements=[PWD]),
    cl('both', supps=['whey'], selectedSupplements=[PWD]),
    cl('hid', supps=HID + ['vit_c']),
    cl('leg', selectedSupplements=LEG + [D3]), cl('legen', lang='en', selectedSupplements=LEG + [D3]),
    cl('legform', selectedSupplements=LEG + [D3]),
    cl('ovr', supps=['calc', 'iron', 'coq10'], selectedSupplements=[GCALC, IRON]), cl('ovren', lang='en', supps=['calc', 'iron', 'coq10'], selectedSupplements=[GCALC, IRON]),
    cl('ovrx', supps=['calc'], suppExclude=['calc|Με το πρωινό'], selectedSupplements=[GCALC]),
    cl('dup', selectedSupplements=[ZN, OM, GZN, GOM]), cl('dupen', lang='en', selectedSupplements=[ZN, OM, GZN, GOM]),
    cl('dupsave', selectedSupplements=[ZN, OM, D3]),
    cl('fe18', selectedSupplements=[FE18]), cl('fe18en', lang='en', selectedSupplements=[FE18]), cl('fe18cat', supps=['iron'], selectedSupplements=[FE18]),
] + [cl('fe' + l, lang=l, selectedSupplements=[IRON]) for l in ('el', 'en', 'ru', 'tr')]
BLOB = {'clients': CLIENTS, 'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
        'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-12-01T00:00:00Z'}
CAPTURE = ('window.__blobs=[];URL.createObjectURL=function(b){window.__blobs.push(b);return "blob:x";};HTMLAnchorElement.prototype.click=function(){};'
           'window.__pdf=[];window.open=function(){return {document:{write:function(h){window.__pdf.push(h);},close:function(){}},print:function(){},focus:function(){}};};')
FE_EL = 'Έλεγχος φερριτίνης πριν από συμπλήρωμα σιδήρου. Δόση από γιατρό.'
FE_EN = 'Check ferritin before any iron supplement. Dose set by a doctor.'
FE = {'el': FE_EL, 'en': FE_EN, 'ru': 'Проверьте ферритин перед приёмом любых добавок железа. Дозу назначает врач.',
      'tr': 'Herhangi bir demir takviyesinden önce ferritin düzeyinizi kontrol ettirin. Dozu doktor belirler.'}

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
        pg = ctx.new_page(); pg.set_default_timeout(4000)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.add_init_script('window.__SERVER=' + json.dumps({'rows': {U1: {'data': BLOB, 'version': 5}}, 'shared': {}, 'tables': {}}) + ';window.__UID=' + json.dumps(U1)
                           + ';if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();}' + CAPTURE)
        pg.goto(BASE, wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=15000); pg.wait_for_timeout(1000)
        J = pg.evaluate
        sel = lambda cid: (J('selectClient(%s)' % json.dumps(cid)), pg.wait_for_timeout(180))   # renderMain is delayed by 100 ms
        saved = lambda cid: J('clients.find(x=>x.id===%s).selectedSupplements||[]' % json.dumps(cid))
        def groups(cid, lang='el'):
            """Word / Google Docs rows: {timing: {name: dose}}"""
            g = J('clientSuppGroups(clients.find(x=>x.id===%s),%s)' % (json.dumps(cid), json.dumps(lang)))
            return {x['timing']: {i['name']: i['dose'] for i in x['items']} for x in g['groups']}
        def gdocs(cid):
            sel(cid); J('window.__blobs=[]; exportGoogleDocs()'); pg.wait_for_function('window.__blobs.length>0', timeout=15000)
            return J('JSZip.loadAsync(window.__blobs[0]).then(z=>z.file("word/document.xml").async("string"))')
        def pdf(cid, lang='el'):
            sel(cid); J('window.__pdf=[]; exportPDF(%s)' % json.dumps(lang)); pg.wait_for_function('window.__pdf.length>0', timeout=15000)
            return J('window.__pdf.join("")')
        def snap(cid): return J('Cloud.publishPlan(clients.find(x=>x.id===%s)).then(()=>window.__SERVER.shared["tok_%s"].snapshot)' % (json.dumps(cid), cid))
        def rtf(cid):
            sel(cid); J('window.__blobs=[]; exportWord()'); pg.wait_for_function('window.__blobs.length>0', timeout=15000)
            x = J('window.__blobs[0].text()')
            return re.sub(r"\\uc0\\u(-?\d+) ", lambda m: chr(int(m[1]) % 65536), x)
        def docs(cid):
            """Everything a client can receive, as text"""
            return {'PDF el': pdf(cid), 'PDF en': pdf(cid, 'en'), 'Word': rtf(cid), 'Google Docs': gdocs(cid), 'link': json.dumps(snap(cid)['supps'], ensure_ascii=False)}
        def link(tok, shared):
            cp = ctx.new_page(); cp.set_default_timeout(8000); cp.set_viewport_size({'width': 390, 'height': 850})
            cp.on('pageerror', lambda e: errors.append('link: ' + str(e)))
            cp.add_init_script('window.__SERVER=' + json.dumps({'shared': shared}) + ";localStorage.setItem('fyh_portal_%s_onboardingSeen','1');localStorage.setItem('fyh_portal_%s_goalHeroSeen','1');" % (tok, tok))
            cp.goto(f'http://localhost:{PORT}/plan.html?t={tok}', wait_until='domcontentloaded')
            cp.wait_for_selector('#todayMealsCard'); cp.evaluate('go("supps")'); cp.wait_for_timeout(400)
            t = [x.inner_text() for x in cp.query_selector_all('.supp')]
            over = cp.evaluate('document.documentElement.scrollWidth-window.innerWidth')
            cp.close(); return t, over
        row = lambda name: J('_lastGapBasedRecs.findIndex(r=>r.supplement===%s)' % json.dumps(name))

        def t_calc():
            r = J('''(function(){var c=clients.find(x=>x.id==="gap");var a=getWeekMicronutrients(c.weekPlan);
              var pt=Object.assign({},c), gapLineText=window.gapLineText||(()=>"-");
              function one(k,v){var d={};d[k]=v;return detectMicronutrientGaps({dailyAverage:d},pt).filter(g=>g.key===k)[0]||null;}
              return {fn:typeof calculateOptimalDose, raw:Object.values(a.dailyAverage).some(v=>v%1!==0),
                b1ok:one("B1",0.9), b1low:one("B1",0.85), ca:gapLineText(one("Ca",700)), om:gapLineText(one("Omega3",0.5)), vd:gapLineText(one("VitD",5)),
                recs:matchSupplementsToGaps(detectMicronutrientGaps(a,c),SUPPS)};})()''')
            check(r['fn'] == 'undefined', 'calculateOptimalDose is gone')
            check(r['raw'], 'daily averages keep their decimals')
            check(r['b1ok'] is None and r['b1low'], 'B1 0.90/1.1 (82%) is no gap, 0.85/1.1 (77%) is a gap')
            check(r['ca'] == 'Ασβέστιο: παίρνει 700 mg, στόχος 1000 mg, λείπουν 300 mg', r['ca'])
            check(r['om'] == 'Ωμέγα-3 (ALA): παίρνει 0.5 g, στόχος 1.1 g, λείπουν 0.6 g', r['om'])
            check(r['vd'] == 'Βιταμίνη D: παίρνει 5 mcg, στόχος 15 mcg, λείπουν 10 mcg', r['vd'])
            ids = [x['supplement_id'] for x in r['recs']]
            check(sorted(ids) == sorted(['iron', 'zinc', 'magn', 'calc', 'vit_d3', 'bcomplex', 'multivit', 'omega3']), f'one row per supplement, all 8 ({ids})')
            check(not any('recommendedDose' in x or 'd' in x['timing'] for x in r['recs']), 'no computed or catalogue dose in the suggestions')
            om = next(x for x in r['recs'] if x['supplement_id'] == 'omega3')
            check(sorted((g['key'], g['unit']) for g in om['gaps']) == [('DHA', 'mg'), ('Omega3', 'g')], 'Omega-3: ALA (g) and DHA (mg) stay separate gaps in one row')
        step('1a. Gap calculation', t_calc)

        def t_modal():
            sel('gap'); J('openSupplementModal()')
            t = pg.inner_text('#supp-modal .supp-modal-content')
            check(pg.locator('#supp-modal .supp-dose').count() == 7 and all(v == '' for v in J('[...document.querySelectorAll("#supp-modal .supp-dose")].map(i=>i.value)')),
                  '7 empty dose boxes (iron has none)')
            check(FE_EL in t and 'λείπουν' in t, 'iron text and «λείπουν» visible to the dietitian')
            for n in ('Ασβέστιο', 'Ψευδάργυρος (Zinc)'): J('toggleSuppCheckbox(document.querySelector(\'[data-supp-id="supp_%d"]\'))' % row(n))
            J('saveSupplementSelection()')
            check(saved('gap') == [], 'ticked without a dose → nothing saved')
            pg.fill('#supp_dose_%d' % row('Ασβέστιο'), '300'); J('saveSupplementSelection()')
            check(saved('gap') == [], 'number without a unit → not saved')
            pg.fill('#supp_dose_%d' % row('Ασβέστιο'), 'ΔΟΣΗ-Α mg'); pg.fill('#supp_dose_%d' % row('Omega-3 / Fish Oil'), 'ΔΟΣΗ-Ω mg')
            check(J('document.getElementById("supp_%d").checked' % row('Omega-3 / Fish Oil')), 'typing a dose ticks the row')
            J('toggleSuppCheckbox(document.querySelector(\'[data-supp-id="supp_%d"]\'))' % row('Σίδηρος'))
            J('saveSupplementSelection()')
            s = {x['supplement']: x for x in saved('gap')}
            check(sorted(s) == sorted(['Ασβέστιο', 'Omega-3 / Fish Oil', 'Σίδηρος']), f'saved: only rows with a dose + iron ({list(s)})')
            check(s['Ασβέστιο']['dose'] == 'ΔΟΣΗ-Α mg' and s['Σίδηρος']['dose'] == FE_EL and not any(x['info'] for x in s.values()), 'dose exactly as typed; no gap numbers in the saved entry')
            J('applySuppsInline()') if J('!!document.getElementById("sec-suppsec-body")') else check(False, 'supplement form rendered')
            s = {x['supplement']: x['dose'] for x in saved('gap')}
            check(s.get('Ασβέστιο') == 'ΔΟΣΗ-Α mg' and s.get('Σίδηρος') == FE_EL, 'saving the form keeps the typed dose and the iron text (not «18 mg/ημέρα»)')
            d = pdf('gap')
            check('ΔΟΣΗ-Α mg' in d and FE_EL in d and 'λείπουν' not in d and 'Ελλείπει' not in d, 'PDF: typed dose + iron text, never the gap')
            sel('gap'); J('openGapAnalysisModal()'); g = pg.inner_text('#gap-analysis-modal'); J('closeGapAnalysisModal()')
            check('Ασβέστιο: παίρνει' in g and FE_EL in g and 'missing from diet' not in g, 'gap window: same lines, no dose')
        step('1b. Suggestions window', t_modal)

        def t_old():
            sel('old'); J('openSupplementModal()'); t = pg.inner_text('#supp-modal .supp-modal-content')
            check('παλιό αυτόματο υπολογισμό: 500g' in t and pg.input_value('#supp_dose_%d' % row('Omega-3 / Fish Oil')) == '', 'old computed «500g» flagged, not prefilled')
            pg.fill('#supp_dose_%d' % row('Μαγνήσιο'), 'ΔΟΣΗ-Μ mg'); J('saveSupplementSelection()')
            s = {x['supplement']: x['dose'] for x in saved('old')}
            check(s == {'Omega-3 / Fish Oil': '500g', 'Ασβέστιο': '800-1000 mg/ημέρα', 'Μαγνήσιο': 'ΔΟΣΗ-Μ mg'}, f'old computed dose kept in the data, basic-list calcium untouched ({s})')
            check('500g' not in docs('old')['link'], '…but still not shown to the client')
            sel('old'); J('openSupplementModal()'); pg.fill('#supp_dose_%d' % row('Omega-3 / Fish Oil'), 'DOSE-N mg'); J('saveSupplementSelection()')
            s = {x['supplement']: x['dose'] for x in saved('old')}
            check(s.get('Omega-3 / Fish Oil') == 'DOSE-N mg' and all('DOSE-N mg' in d for d in docs('old').values()), 'new dose written → replaces the old one and shows everywhere')
        step('1c. Old client', t_old)

        def t_iron():
            for l in ('el', 'en', 'ru', 'tr'):
                s = snap('fe' + l)['supps'][0]
                check(s['dose'] == FE[l] and s['timing'] == '', f'link {l}: {s["name"]} — {s["dose"]}')
            d = pdf('feen', 'en'); check(FE_EN in d and '>Iron<' in d, 'English PDF: Iron + English text')
            check(FE_EL in gdocs('feel'), 'Google Docs: iron text')
            t, over = link('tok_feru', J('window.__SERVER.shared'))
            check(FE['ru'] in t[0] and over <= 0, f'link page shows it without sideways scroll (overflow {over})')
        step('1d. Iron text for the client', t_iron)

        def t_doses():
            g = groups('dose')
            check(g['Με το πρωινό'] == {'Βιταμίνη D3': '1000-2000 IU', 'Ασβέστιο': '500mg', 'Βιταμίνη C': '500mg', 'Omega-3 / Fish Oil': '1000mg', 'HMB': '1g'}, f"Word/Docs breakfast: {g['Με το πρωινό']}")
            check(g['Βραδινό'] == {'Βιταμίνη D3': '1000-2000 IU', 'Ασβέστιο': '500mg', 'HMB': '1g'}, f"Word/Docs dinner: {g['Βραδινό']}")
            check(g['Κατά την προπόνηση'] == {'Gel υδατανθράκων': "1 gel (20-25g) / 20-30'"}, 'Word/Docs gel: per intake')
            x = gdocs('dose'); check('1000-2000 IU' in x and '1000-4000 IU' not in x, 'real .docx: no total D3 dose')
            e = groups('doseen', 'en')
            check(e['With breakfast'] == {'Vitamin D3': '1000-2000 IU', 'HMB': '1g'} and e['During workout'] == {'Carbohydrate gel': '1 gel (20-25g) every 20-30min'}, f'English rows ({e})')
            s = {x['name']: x for x in snap('dose')['supps']}
            check(s['HMB']['takes'] == [{'timing': 'Με το πρωινό', 'dose': '1g'}, {'timing': 'Μεσημεριανό', 'dose': '1g'}, {'timing': 'Βραδινό', 'dose': '1g'}], 'snapshot: one dose per time')
            check('takes' not in s['Νιτρικά (χυμός παντζαριού)'], 'single intake: snapshot as before')
            check('takes' not in snap('excl')['supps'][0] and groups('excl') == {'Με το πρωινό': {'Βιταμίνη D3': '1000-2000 IU'}}, 'a time removed by the dietitian is gone everywhere')
            sh = J('window.__SERVER.shared'); t, _ = link('tok_dose', sh)
            h = next(x for x in t if x.startswith('HMB'))
            check(all(q in h for q in ('Με το πρωινό: 1g', 'Μεσημεριανό: 1g', 'Βραδινό: 1g')), f'link page: {h[:90]!r}')
            for x in sh['tok_dose']['snapshot']['supps']: x.pop('takes', None)      # as published before this change
            t, _ = link('tok_dose', sh)
            check(len(t) == 7 and any('1g' in x and 'Με το πρωινό, Μεσημεριανό, Βραδινό' in x for x in t), 'already published link opens and reads as before')
        step('2. Dose per intake', t_doses)

        def t_whey():
            allnames = lambda cid: [n for v in groups(cid).values() for n in v]
            for cid, who in (('ren', 'renal'), ('kid', '<18')):
                check('Πρωτεΐνη Σκόνη' not in allnames(cid) and 'Πρωτεΐνη Σκόνη' not in pdf(cid) and 'Πρωτεΐνη Σκόνη' not in [x['name'] for x in snap(cid)['supps']],
                      f'{who}: not suggested in Word/Docs/PDF/link')
            check('Πρωτεΐνη Σκόνη' in J('getRenalSuppWarning(clients.find(x=>x.id==="ren")).names.join()'), 'renal: named in the dietitian warning')
            rec = [d for v in groups('ren').values() for n, d in v.items() if n.startswith('Recovery')][0]
            check('νεφρολόγου' in rec and snap('ren')['supps'][0]['renal'] is True, f'recovery drink in the renal rule ({rec})')
            check('πιστοποιημένα' in groups('ath')['μετά την άσκηση']['Πρωτεΐνη Σκόνη'] and snap('ath')['supps'][0]['cert'] is True, 'athlete: certified-products note')
            check(allnames('both') == ['Whey Protein'] and len(snap('both')['supps']) == 1, 'whey + «Πρωτεΐνη Σκόνη»: one line, not two')
            check(groups('kid') == {'—': {'HMB': '1g × 3/ημέρα'}} and snap('kid')['supps'][0]['dose'] == '1g × 3/ημέρα', '<18 without times: daily total, same in Word and link')
            check(J('isRenalSuppName("Κρεατίνη Μονοϋδρική")&&isRenalSuppName("Κρεατίνη")&&!isRenalSuppName("Βιταμίνη D3")'), 'old free-text names without a code are still caught')
            sel('ren')
            lab = J('(function(){var i=COMMON_SUPPS.findIndex(s=>s.name==="Πρωτεΐνη Σκόνη");return document.querySelector(\'#sec-suppsec-body [data-supp-idx="\'+i+\'"]\').closest("label").textContent;})()')
            check('νεφρολόγου' in lab, 'form: warning next to «Πρωτεΐνη Σκόνη»')
            check(J('suppIdOf("Πρωτεΐνη Σκόνη")') == 'whey', 'linked to whey by code')
        step('3. «Πρωτεΐνη Σκόνη» = whey, recovery', t_whey)

        def t_hidden():
            boxes = lambda: J('[...document.querySelectorAll("#sec-suppsec-body [data-supp-id]")].map(i=>i.getAttribute("data-supp-id"))')
            sel('dose'); check(not set(HID) & set(boxes()) and 'htp' in boxes(), 'new use: the five are not offered, the rest are')
            sel('hid'); check(set(HID) <= set(boxes()), 'old client: the dietitian still sees them')
            lab = J('document.querySelector(\'#sec-suppsec-body [data-supp-id="antiflam"]\').closest("label").textContent'); check('⛔ αποσύρθηκε' in lab, 'with a flag in the form')
            J('swTab(2)'); pg.wait_for_timeout(400); check(pg.inner_text('#supp-notes').count('⛔ αποσύρθηκε') >= 5, 'with a flag in the plan view')
            docs = {'PDF': pdf('hid'), 'PDF en': pdf('hid', 'en'), 'Google Docs': gdocs('hid'), 'Word rows': json.dumps(groups('hid'), ensure_ascii=False), 'link': json.dumps(snap('hid')['supps'], ensure_ascii=False)}
            # the PDF spice guide says «Αντιφλεγμονώδες, …» — not the supplement
            for k, d in docs.items(): check(not any(n in re.sub('(Αντιφλεγμονώδες|Anti-inflammatory), ', '', d) for n in HID_NAMES) and ('Βιταμίνη C' in d or 'Vitamin C' in d), f'{k}: none of the five, vitamin C still there')
            check(J('clients.find(x=>x.id==="hid").supps.length') == 6 and J('["tribulus","testoboost","ecdy","hgh","antiflam"].every(i=>SUPPS.some(s=>s.id===i))'), 'nothing deleted: client data and codes intact')
            sel('hid'); J('document.querySelector(\'#sec-suppsec-body [data-supp-id="hgh"]\').checked=false; applySuppsInline()'); pg.wait_for_timeout(180)
            check('hgh' not in boxes() and 'hgh' not in J('clients.find(x=>x.id==="hid").supps'), 'unticked once → cannot be picked again')
        step('4. Withdrawn supplements', t_hidden)

        def t_legacy():
            for cid in ('leg', 'legen'):
                for k, d in docs(cid).items():
                    check(not any(x in d for x in LEG_DOSES + ['Ελλείπει']) and '1000-2000 IU' in d, f'{cid} {k}: no old computed dose, D3 still there')
                check(len(snap(cid)['supps']) == 1, f'{cid} link: only D3')
            check(len(groups('leg')) == 1 and len(saved('leg')) == 7, 'nothing deleted from the client')
            sel('legform')
            t = J('document.getElementById("sec-suppsec-body").textContent')
            check(all(x in t for x in LEG_DOSES) and 'δεν εμφανίζ' in t, 'form: all old doses listed for the dietitian with a flag')
            J('applySuppsInline()'); pg.wait_for_timeout(180)
            check([x['dose'] for x in saved('legform') if 'Ελλείπει' in x['info']] == LEG_DOSES, '«Εφαρμογή» of the form keeps the old entries')
            check(not any(x['supplement'] in ('Ασβέστιο', 'Μαγνήσιο', 'Σίδηρος') and not x['info'] for x in saved('legform')), '…and does not turn them into basic-list doses')
            J('swTab(2)'); pg.wait_for_timeout(400)
            t = pg.inner_text('#supp-notes'); check(all(x in t for x in LEG_DOSES), 'plan view: flagged as well')
            J('clients.find(x=>x.id==="legform").weekPlan={0:[]}'); J('openSupplementModal()')
            check(row('Β-Complex') >= 0 and '1.7mg' in pg.inner_text('#supp-modal .supp-modal-content'), 'window: old entries always have a row to write the new dose')
            J('closeSupplementModal()')
        step('5a. Old computed doses', t_legacy)

        def t_override():
            for cid in ('ovr', 'ovren'):
                for k, d in docs(cid).items():
                    check('DOSE-B mg' in d and '500mg' not in d and '1000-1200mg' not in d, f'{cid} {k}: my calcium dose, not the catalogue one')
                    fe = FE_EN if k == 'PDF en' or (k == 'link' and cid == 'ovren') else FE_EL
                    check(d.count(fe) == 1 and '100-200mg' in d, f'{cid} {k}: ferritin text once, CoQ10 untouched')
                n = [x['name'] for x in snap(cid)['supps']]
                check(len(n) == 3 == len(set(n)), f'{cid} link: one entry each ({n})')
            for l in ('el', 'en'):
                n = [i for v in groups('ovr', l).values() for i in v]; check(len(n) == 3, f'Word/Docs rows {l}: one entry each ({n})')
            check([g['timing'] for g in J('clientSuppGroups(clients.find(x=>x.id==="ovrx"),"el")')['groups']] == ['Βραδινό'] and snap('ovrx')['supps'][0]['timing'] == 'Βραδινό',
                  'a time I removed does not come back with my dose')
        step('5b. My dose beats the catalogue', t_override)

        def t_keys():
            check(J('[suppKey("Ψευδάργυρος"),suppKey("Ωμέγα-3"),suppKey("Ψευδάργυρος (Zinc)"),suppKey("Omega-3 / Fish Oil")].join()') == 'zinc,omega3,zinc,omega3', 'zinc / omega3 by code')
            for cid in ('dup', 'dupen'):
                for k, d in docs(cid).items():
                    check('DOSE-Z mg' in d and 'DOSE-O mg' in d and '10-15 mg' not in d and '1000-2000 mg' not in d, f'{cid} {k}: two entries → the typed one wins')
                check(len(snap(cid)['supps']) == 2, f'{cid} link: one zinc, one omega-3')
            sel('dup'); J('applySuppsInline()'); pg.wait_for_timeout(180)
            check(sorted(x['dose'] for x in saved('dup')) == ['DOSE-O mg', 'DOSE-Z mg'], 'form: the typed dose stays, no second row')
            sel('dupsave'); J('openSupplementModal()')
            for n, d in (('Ψευδάργυρος (Zinc)', 'DOSE-1 mg'), ('Omega-3 / Fish Oil', 'DOSE-2 mg')): pg.fill('#supp_dose_%d' % row(n), d)
            J('saveSupplementSelection()')
            check(sorted(x['dose'] for x in saved('dupsave')) == ['1000-2000 IU/ημέρα', 'DOSE-1 mg', 'DOSE-2 mg'], f"saving replaces the basic-list twin ({[(x['supplement'], x['dose']) for x in saved('dupsave')]})")
        step('5c. Zinc / omega-3 by code', t_keys)

        def t_iron_basic():
            for cid in ('fe18', 'fe18en', 'fe18cat'):
                for k, d in docs(cid).items():
                    fe = FE_EN if k == 'PDF en' or (k == 'link' and cid == 'fe18en') else FE_EL
                    check(fe in d and '18 mg' not in d and 'χωρίς καφές' not in d, f'{cid} {k}: ferritin text instead of the stored «18 mg/ημέρα»')
                check(len(snap(cid)['supps']) == 1, f'{cid}: one iron entry')
            t, _ = link('tok_fe18en', J('window.__SERVER.shared')); check(FE_EN in t[0], 'link page shows it')
            check(J('COMMON_SUPPS.find(s=>s.name==="Σίδηρος").dosage') == FE_EL and '18 mg/ημέρα' not in J('(selectClient("fe18"),_inlSuppsSection(clients.find(x=>x.id==="fe18")))'), 'basic list itself: text, no dose')
        step('5d. Basic-list iron', t_iron_basic)

        check(not errors, f'no page errors {errors[:3]}')
        br.close()
finally:
    srv.terminate()
print('\nRESULT:', 'ALL PASSED' if not fails else f'{len(fails)} FAILED')
sys.exit(1 if fails else 0)
