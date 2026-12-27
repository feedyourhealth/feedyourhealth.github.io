"""🫘 H5 — νεφρική επιβάρυνση (KDIGO 2024), 2026-12-18.

1. Υπολογισμός: πελάτης 1 (153 kg, ΔΜΣ 44,7) με νεφρικό → πρωτεΐνη 0,8 × 108,9 = 87 g (προεπιλογή KDIGO),
   όριο νατρίου 2000 mg, ΚΑΝΕΝΑΣ αυτόματος στόχος ενυδάτωσης («σύμφωνα με τον νεφρολόγο»).
2. Χειροκίνητο g/kg ενώ είναι ενεργό το νεφρικό = οδηγία νεφρολόγου (0,6 → 65 g)· >1,3 → σκληρή προειδοποίηση·
   ↺ πίσω στο 0,8. Παλιά χειροκίνητη τιμή (πριν το νεφρικό) δεν υπερισχύει.
3. Νεφρικό + εγκυμοσύνη: καμία αυτόματη αλλαγή πρωτεΐνης/νατρίου, μόνο προειδοποίηση.
4. Μη νεφρικοί πελάτες: ενυδάτωση ίδια με πριν (βάρος×35, +500 ml/ώρα προπόνησης).
5. Προβολή πλάνου + PDF: προειδοποίηση κρεατίνης/πρωτεΐνης σε σκόνη· PDF/link με απλή διατύπωση για τον
   πελάτη (χωρίς KDIGO / g/kg / εσωτερικούς όρους).
6. Link πελάτη: χωρίς στόχο νερού, σημείωση νεφρολόγου, προειδοποίηση συμπληρωμάτων.
7. Νεφρικό: κρεατίνη/πρωτεΐνη σε σκόνη ΟΧΙ ως προτεινόμενα (c.selectedSupplements) σε πλάνο/PDF/link· όσα
   πρόσθεσε ο διαιτολόγος (c.supps) μένουν με προειδοποίηση δίπλα. Δόσεις για τον πελάτη σε g/mg, όχι ανά κιλό.
8. Καφεΐνη (EFSA 2015): ενήλικες ≤400 mg/ημ., δόση ~200 mg (εκτός αν ορίσει άλλη ο διαιτολόγος)· εγκυμοσύνη/
   θηλασμός ≤200 mg/ημ.· <18 ≤3 mg/kg/ημ. — 153 kg ενήλικας, 78 kg αθλητής, έγκυος, 15χρονη.
9. Ανήλικοι: ΟΛΑ τα εργογόνα (κρεατίνη, καφεΐνη, β-αλανίνη, πρωτεΐνη σε σκόνη…) ΟΧΙ ως προτεινόμενα· αν τα
   προσθέσει ο διαιτολόγος → «⚠️ ανήλικος — μόνο με ενημέρωση γονέα» στην οθόνη του, κείμενο πελάτη χωρίς χρονισμό
   για απόδοση (καφεΐνη ≤3 mg/kg/ημ.). Βιταμίνες/ηλεκτρολύτες ανεπηρέαστα. Περίπτωση: 16χρονος ποδοσφαιριστής.
   Και συμπληρώματα ύπνου (5-HTP, GABA, ZMA, βαλεριάνα, μελατονίνη). Recovery drink μένει: «σοκολατούχο γάλα» πρώτο.
10. Ενισχυτές ορμονών (tribulus, testoboost, ecdysterone, HGH boost): ΠΟΤΕ ως πρόταση σε καμία ηλικία· αν τα προσθέσει
   ο διαιτολόγος → «⚠️ χωρίς τεκμηρίωση · κίνδυνος doping». Αθλητής: δίπλα σε κάθε εργογόνο στα κείμενα πελάτη
   «μόνο πιστοποιημένα προϊόντα (Informed Sport / NSF Certified for Sport)».
Uses the fake in-browser Supabase — never touches real data. Optional argv[1] = folder for screenshots.
"""
import json, subprocess, sys, time, urllib.request, io
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8933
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
C1 = cl('r1', 'Τεστ Πελάτης 1', sex='M', age=46, height=185, weight=153, bf=44, formula='mifflin', activity='sed', goal='-500',
        macroPreset='loss', macroP=35, macroF=30, macroC=35, trainDays=td([0, 2, 4]),
        metActivities=[{'id': 'hiking_pack', 'name': 'Πεζοπορία με σακίδιο', 'met': 7.8, 'mins': 50, 'days': [0, 2, 4]}],
        medConditions={'renal': True}, supps=['creatine', 'whey', 'vit_d3'], weekPlan=WEEK, shareToken='tokR', lang='el',
        selectedSupplements=[{'supplement': 'Φυτική πρωτεΐνη (μπιζέλι/σόγια)', 'dose': '0.3-0.4g/kg', 'info': ''},
                             {'supplement': 'Omega-3 (EPA+DHA)', 'dose': '1-2 g/ημέρα', 'info': ''}])
C2 = cl('r2', 'Τεστ Ποδοσφαιριστής', sex='M', age=22, height=180, weight=78, bf=11, formula='mifflin', sport='football', activity='sed',
        goal='0', macroPreset='balanced', trainDays=td([0, 1, 3, 4, 5]), trainHoursPerDay=1.5,
        metActivities=[{'met': 7.0, 'mins': 90, 'days': [0, 1, 3, 4]}, {'met': 10.0, 'mins': 90, 'days': [5]}],
        supps=['whey', 'caffeine'], weekPlan=WEEK, shareToken='tokF', lang='el')
C3 = cl('r3', 'Τεστ Κολυμβήτρια', sex='F', age=15, height=165, weight=55, formula='mifflin', sport='swimming', activity='sed', goal='0',
        macroPreset='balanced', trainDays=td([0, 1, 2, 3, 4]), metActivities=[{'met': 5.8, 'mins': 90, 'days': [0, 1, 2, 3, 4]}],
        supps=['caffeine'], weekPlan=WEEK, shareToken='tokM', lang='el')
C5 = cl('r5', 'Τεστ Ανήλικος 2', sex='M', age=16, height=175, weight=65, formula='mifflin', sport='football', activity='sed', goal='0',
        macroPreset='balanced', trainDays=td([0, 2, 4]), metActivities=[{'met': 7.0, 'mins': 90, 'days': [0, 2, 4]}],
        weekPlan=WEEK, shareToken='tokN', lang='el',
        selectedSupplements=[{'supplement': 'Καφεΐνη', 'dose': '3-6mg/kg', 'info': ''}, {'supplement': 'Κρεατίνη', 'dose': '5 g/ημέρα', 'info': ''},
                             {'supplement': 'Whey Protein', 'dose': '0.25-0.40g/kg', 'info': ''}, {'supplement': 'Β-Αλανίνη', 'dose': '3-6 g', 'info': ''},
                             {'supplement': 'Βιταμίνη D3', 'dose': '1000 IU', 'info': ''}, {'supplement': 'Ηλεκτρολύτες', 'dose': '500 ml', 'info': ''}])
C4 = cl('r4', 'Τεστ Έγκυος', sex='F', age=32, height=165, weight=70, prePregnancyWeight=64, pregnant=True, gestationalWeek=20,
        formula='mifflin', activity='sed', goal='0', macroPreset='balanced', trainDays=td([1, 3, 5]),
        metActivities=[{'met': 5.0, 'mins': 30, 'days': [1, 3, 5]}], medConditions={'renal': True})
BLOB = {'clients': [C1, C2, C3, C4, C5], 'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
        'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-12-01T00:00:00Z'}
SERVER = {'rows': {U1: {'data': BLOB, 'version': 5}}, 'shared': {}, 'tables': {}}
INTERNAL = ('KDIGO', 'g/kg', 'προσαρμοσμένο', 'βάρος αναφοράς', 'εκτός εύρους')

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
            + 'if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();}'
            + 'window.__pdf=[];window.open=function(){return {document:{write:function(h){window.__pdf.push(h);},close:function(){}},print:function(){},focus:function(){}};};')
        pg.goto(BASE, wait_until='domcontentloaded')
        pg.wait_for_function('window.Cloud && Cloud._loaded===true', timeout=15000)
        pg.wait_for_timeout(1000)
        J = lambda s: pg.evaluate(s)
        T = lambda cid: J('(function(){var c=clients.find(x=>x.id===%s),t=calcTDEE(c);var L=getProtocolNutrientLimits(c);'
                          'return {p:t.p,src:t.pSrc,ref:t.pRefKg,gkg:t.protGperKg,hyd:t.hydBase,hydT:t.hydTrain,auto:t.hydAuto,note:t.hydNote||"",'
                          'na:L?L.na:null,w:t.warnings.map(function(w){return w.msg;})};})()' % json.dumps(cid))

        print('1. Client 1 + renal: calculation')
        t = T('r1')
        check(t['p'] == 87 and t['src'] == 'renal' and t['ref'] == 108.9, f"protein 0.8 × 108.9 kg = 87 g, KDIGO default ({t['p']} g, {t['src']}, ref {t['ref']})")
        check(t['na'] == 2000, f"sodium limit 2000 mg ({t['na']})")
        check(t['hyd'] is None and t['auto'] is False and t['note'] == 'σύμφωνα με τον νεφρολόγο', f"no automatic hydration target ({t['hyd']}, {t['note']})")
        check(not any('ελάχιστο 1.2' in w for w in t['w']), 'no "<1.2 low for weight loss" warning')
        check(not any('1.3 g/kg' in w for w in t['w']), 'no >1.3 alert at 0.8 g/kg')

        print('2. Manual g/kg (nephrologist) + hard warning + back to default')
        J('selectClient("r1"); renderMain(); swTab(1); var _b=document.getElementById("sec-macros-body"); if(!_b||_b.style.display==="none")toggleSec("macros");')
        pg.wait_for_timeout(600)
        mac = J('document.getElementById("sec-macros").innerText')
        check('KDIGO 2024 προεπιλογή' in mac, 'macros section shows source «KDIGO 2024 προεπιλογή»')
        check('Νάτριο' in mac and '2.000 mg' in mac and 'σύμφωνα με τον νεφρολόγο' in mac and 'eGFR <45' in mac,
              'renal box: sodium <2.000 mg, hydration per nephrologist, K/P text')
        if SHOTS: pg.locator('#sec-macros').screenshot(path=str(SHOTS / 'h5_app_macros.png'))
        pg.fill('#inp-prot-gkg', '0.6'); pg.dispatch_event('#inp-prot-gkg', 'change'); pg.wait_for_timeout(500)
        t = T('r1')
        check(t['p'] == 65 and t['src'] == 'renal-manual', f"typed 0.6 → 65 g, source nephrologist ({t['p']} g, {t['src']})")
        check('σύμφωνα με νεφρολόγο' in J('document.getElementById("sec-macros").innerText'), 'label «σύμφωνα με νεφρολόγο»')
        J('setProteinGkg("1.5")'); pg.wait_for_timeout(300)
        t = T('r1')
        check(t['p'] == 163 and any('1.3 g/kg' in w for w in t['w']), f"1.5 g/kg → hard warning >1.3 ({t['p']} g)")
        J('proteinUsePresetDefault()'); pg.wait_for_timeout(300)
        t = T('r1')
        check(t['p'] == 87 and t['src'] == 'renal', f"↺ back to KDIGO default ({t['p']} g, {t['src']})")
        J('(function(){var c=clients.find(x=>x.id==="r1");c.protGkg=2.0;c.protGkgSrc="manual";delete c.protGkgRenal;})()')
        t = T('r1')
        check(t['p'] == 87 and t['src'] == 'renal', f"older manual 2.0 (typed before renal) does not override 0.8 ({t['p']} g)")
        J('(function(){var c=clients.find(x=>x.id==="r1");c.protGkg=null;c.protGkgSrc="preset";})()')

        print('3. Renal + pregnancy: nothing automatic')
        t = T('r4')
        check(t['src'] != 'renal' and t['p'] == 70, f"protein stays on pregnancy preset 1.1 × 64 = 70 g ({t['p']} g, {t['src']})")
        check(t['na'] is None, f"no automatic sodium limit ({t['na']})")
        check(any('απαιτείται νεφρολόγος/μαιευτήρας' in w for w in t['w']), 'warning «απαιτείται νεφρολόγος/μαιευτήρας» in targets')
        pf = J('getPregnancySafetyFlags(clients.find(x=>x.id==="r4")).map(function(f){return f.msg;}).join(" | ")')
        check('απαιτείται νεφρολόγος/μαιευτήρας' in pf, 'pregnancy safety flags carry the renal warning')

        print('4. Non-renal clients: hydration unchanged')
        t2, t3 = T('r2'), T('r3')
        check(t2['hyd'] == 2730 and t2['hydT'] == 3480 and t2['auto'] is True, f"client 2: 78×35 = 2730 / +1.5 h×500 = 3480 ({t2['hyd']}/{t2['hydT']})")
        check(t3['hyd'] == 1925 and t3['hydT'] == 2425, f"client 3: 55×35 = 1925 / 2425 ({t3['hyd']}/{t3['hydT']})")
        check(t2['na'] is None, 'client 2: no sodium limit')

        print('5. Checkbox, plan view, PDF')
        J('swTab(1)'); pg.wait_for_timeout(300)
        check(J('!!document.getElementById("chk-renal-modal")'), 'renal checkbox present in Ιατρικές Συνθήκες')
        J('swTab(2)'); pg.wait_for_timeout(800)
        sn = J('(document.getElementById("supp-notes")||{}).innerText||""')
        check('μόνο με έγκριση νεφρολόγου' in sn and 'Κρεατίνη' in sn and 'Whey' in sn, f"plan view: creatine/whey warning ({sn[-120:]!r})")
        if SHOTS: pg.locator('#supp-notes').screenshot(path=str(SHOTS / 'h5_app_supps.png'))
        J('window.__pdf=[]; exportPDF("el")'); pg.wait_for_timeout(1500)
        pdf = J('window.__pdf.join("")')
        check('Μην ξεκινήσετε κρεατίνη ή πρωτεΐνη σε σκόνη χωρίς έγκριση του νεφρολόγου σας' in pdf, 'PDF (el): supplement warning, client wording')
        check('Πρόσληψη υγρών σύμφωνα με τις οδηγίες του νεφρολόγου σας' in pdf, 'PDF (el): hydration note, client wording')
        pdf_int = [x for x in INTERNAL if x in pdf]
        check(not pdf_int, f"PDF (el): no internal labels {pdf_int}")
        check('g/kg' not in pdf and 'mg/kg' not in pdf, 'PDF (el): no per-kg doses')
        check('Φυτική πρωτεΐνη' not in pdf, 'PDF (el): recommended plant protein NOT listed for renal client')
        check('Omega-3 (EPA+DHA)' in pdf, 'PDF (el): other recommendations still listed')
        check('Whey Protein (27-44g) ⚠️ μόνο με έγκριση του νεφρολόγου σας' in pdf, 'PDF (el): whey added by dietitian → grams (0.25-0.40 × 108.9) + warning next to it')
        check('Κρεατίνη (3-5g) ⚠️ μόνο με έγκριση του νεφρολόγου σας' in pdf, 'PDF (el): creatine added by dietitian → warning next to it')
        check('ml  /  Προπόνηση' not in pdf, 'PDF (el): no automatic hydration numbers')
        if SHOTS:
            sp = ctx.new_page(); sp.set_content(J('window.__pdf[window.__pdf.length-1]')); sp.wait_for_timeout(800)
            sp.screenshot(path=str(SHOTS / 'h5_pdf_el.png'), full_page=True); sp.close()
        J('window.__pdf=[]; exportPDF("en")'); pg.wait_for_timeout(1500)
        pdfe = J('window.__pdf.join("")')
        check('Do not start creatine or protein powder' in pdfe and 'Fluid intake as advised by your nephrologist' in pdfe, 'PDF (en): client wording')

        print('6. Client link')
        snap = J('Cloud.publishPlan(clients.find(x=>x.id==="r1")).then(()=>window.__SERVER.shared["tokR"].snapshot)')
        hy = snap.get('hydration') or {}
        check(hy.get('baseMl') is None and hy.get('renal') is True and snap.get('renalSuppWarn') is True, f"snapshot: no water target, renal flags ({hy})")
        snaptxt = json.dumps(snap, ensure_ascii=False)
        check('KDIGO' not in snaptxt and 'νεφρολόγ' not in snaptxt, 'snapshot carries flags only, no internal text')
        shared = J('window.__SERVER.shared')
        cp = ctx.new_page(); cp.set_viewport_size({'width': 420, 'height': 900})
        cp.on('pageerror', lambda e: errors.append('plan: ' + str(e)))
        cp.add_init_script('window.__SERVER=' + json.dumps({'shared': shared}) + ';'
                           + "localStorage.setItem('fyh_portal_tokR_onboardingSeen','1');localStorage.setItem('fyh_portal_tokR_goalHeroSeen','1');")
        cp.goto(f'http://localhost:{PORT}/plan.html?t=tokR', wait_until='domcontentloaded')
        cp.wait_for_selector('#todayMealsCard', timeout=8000); cp.wait_for_timeout(500)
        body = cp.evaluate('document.body.innerText')
        check('Πρόσληψη υγρών σύμφωνα με τις οδηγίες του νεφρολόγου σας' in body, 'link: hydration note on the water card')
        wtxt = cp.evaluate('(document.querySelector(".water")||{}).innerText||""')
        check(' / ' not in wtxt, f"link: no water goal shown ({wtxt.strip()[:60]!r})")
        check('Στόχος βάσει βάρους' not in body and '+500 ml' not in body, 'link: no weight-based hydration protocol card')
        check(not any(x in body for x in INTERNAL), f"link: no internal labels {[x for x in INTERNAL if x in body]}")
        if SHOTS: cp.screenshot(path=str(SHOTS / 'h5_link_today.png'), full_page=True)
        cp.evaluate('go("supps")'); cp.wait_for_timeout(500)
        st = cp.evaluate('document.body.innerText')
        check('Μην ξεκινήσετε κρεατίνη ή πρωτεΐνη σε σκόνη χωρίς έγκριση του νεφρολόγου σας' in st, 'link: supplement warning in Συμπληρώματα')
        check(st.count('Μόνο με έγκριση του νεφρολόγου σας') == 2, f"link: warning next to creatine and whey ({st.count('Μόνο με έγκριση του νεφρολόγου σας')})")
        check('Φυτική πρωτεΐνη' not in st and 'Omega-3' in st, 'link: recommended plant protein hidden, other recommendation kept')
        check('27-44g' in st and 'g/kg' not in st, 'link: whey dose in grams, no g/kg')
        if SHOTS: cp.screenshot(path=str(SHOTS / 'h5_link_supps.png'), full_page=True)
        cp.close()

        print('7. Plan view + non-renal client doses in grams')
        J('selectClient("r1"); renderMain(); swTab(2);'); pg.wait_for_timeout(600)
        sn = J('(document.getElementById("supp-notes")||{}).innerText||""')
        check(sn.count('⚠️ μόνο με έγκριση νεφρολόγου') == 2, f"plan view: warning next to creatine and whey ({sn.count('⚠️ μόνο με έγκριση νεφρολόγου')})")
        rows = J('Array.from(document.querySelectorAll("#supp-notes .supp-note-row")).map(function(r){return r.innerText;}).join(" | ")')
        check('Φυτική πρωτεΐνη' not in rows and 'Κρεατίνη' in rows, f"plan view: recommended plant protein not a row (only named in the dietitian warning)")
        snapF = J('Cloud.publishPlan(clients.find(x=>x.id==="r2")).then(()=>window.__SERVER.shared["tokF"].snapshot)')
        doses = {x['name']: x['dose'] for x in snapF.get('supps', [])}
        CAF_EL = 'έως 200 mg περίπου 60 λεπτά πριν την προπόνηση (όχι πάνω από 400 mg συνολικά την ημέρα)'
        check(doses.get('Whey Protein') == '20-31g' and doses.get('Καφεΐνη') == CAF_EL and not any(x.get('renal') for x in snapF['supps']),
              f"client 2 (78 kg, not renal): link doses whey 20-31g, caffeine capped text ({doses})")
        J('selectClient("r2"); window.__pdf=[]; exportPDF("el")'); pg.wait_for_timeout(1500)
        pdf2 = J('window.__pdf.join("")')
        check('20-31g' in pdf2 and 'Καφεΐνη: ' + CAF_EL in pdf2 and 'g/kg' not in pdf2 and 'mg/kg' not in pdf2 and '468' not in pdf2,
              'client 2 PDF: whey in grams, «Καφεΐνη: έως 200 mg … (όχι πάνω από 400 mg …)», no per-kg, no uncapped 468 mg')

        print('8. Caffeine caps (EFSA 2015)')
        K = lambda cid, extra='': J('(function(){var c=JSON.parse(JSON.stringify(clients.find(x=>x.id===%s)));%s;var k=caffeinePlan(c);return [k.single,k.daily,k.group,caffeineDoseText(c,"el")];})()' % (json.dumps(cid), extra))
        k1 = K('r1'); check(k1[:3] == [200, 400, 'adult'], f"153 kg adult: 6 mg/kg = 918 → dose 200 mg, ≤400 mg/day ({k1[:3]})")
        k2 = K('r2'); check(k2[:3] == [200, 400, 'adult'] and k2[3] == CAF_EL, f"78 kg athlete: 468 → 200 mg, ≤400 mg/day ({k2[:3]})")
        k4 = K('r4'); check(k4[:3] == [200, 200, 'pregnancy'] and 'όχι πάνω από 200 mg' in k4[3], f"pregnant: ≤200 mg/day ({k4[:3]})")
        kl = K('r2', 'c.lactating=true'); check(kl[:3] == [200, 200, 'lactation'], f"lactation: ≤200 mg/day (L4) ({kl[:3]})")
        k3 = K('r3'); check(k3[:3] == [165, 165, 'minor'], f"15-year-old 55 kg: ≤3 mg/kg/day = 165 mg ({k3[:3]})")
        ko = K('r2', 'c.caffeineDoseMg=300'); check(ko[:2] == [300, 400], f"adult, dietitian sets 300 mg → 300, still ≤400 ({ko[:2]})")
        ko = K('r2', 'c.caffeineDoseMg=500'); check(ko[:2] == [400, 400], f"adult, dietitian 500 mg → capped 400 ({ko[:2]})")
        ko = K('r4', 'c.caffeineDoseMg=300'); check(ko[:2] == [200, 200], f"pregnant, dietitian 300 mg → capped 200 ({ko[:2]})")
        ko = K('r3', 'c.caffeineDoseMg=250'); check(ko[:2] == [165, 165], f"15-year-old, dietitian 250 mg → capped 165 ({ko[:2]})")
        J('selectClient("r2"); renderMain(); swTab(2);'); pg.wait_for_timeout(600)
        cf = J('(document.querySelector("#supp-notes .supp-caffeine")||{}).innerText||""')
        check('200 mg' in cf and 'όριο ημέρας 400 mg' in cf, f"plan view: caffeine dose + daily limit with override box ({cf.strip()[:80]!r})")
        check('Καφεΐνη ≤200 mg/ημ.' in J('MEDICAL_PROTOCOLS.lactation.notes') and J('MEDICAL_PROTOCOLS.lactation.restrictions.maxCaffeineMg') == 200, 'lactation protocol text + limit 200 mg (L4)')
        check('νεφρολόγ' not in pdf2, 'client 2 PDF: no renal text')

        print('9. Minors and caffeine')
        check(k3[3] == 'όχι πάνω από 165 mg την ημέρα', f"15-year-old client text: daily limit only, no training advice ({k3[3]!r})")
        J('selectClient("r3"); renderMain(); swTab(2);'); pg.wait_for_timeout(600)
        sn3 = J('(document.getElementById("supp-notes")||{}).innerText||""')
        check(sn3.count('⚠️ ανήλικος — μόνο με ενημέρωση γονέα') == 2 and 'όριο ημέρας 165 mg' in sn3, f"dietitian view: minor warning on caffeine row + dose line ({sn3.count('ανήλικος')})")
        snapM = J('Cloud.publishPlan(clients.find(x=>x.id==="r3")).then(()=>window.__SERVER.shared["tokM"].snapshot)')
        cafM = [x for x in snapM.get('supps', []) if x['name'] == 'Καφεΐνη']
        check(len(cafM) == 1 and cafM[0]['dose'] == 'όχι πάνω από 165 mg την ημέρα' and cafM[0]['timing'] == '', f"link (manual caffeine, 15 y): limit only, no timing ({cafM})")
        J('window.__pdf=[]; exportPDF("el")'); pg.wait_for_timeout(1500)
        pdf3 = J('window.__pdf.join("")')
        check('όχι πάνω από 165 mg την ημέρα' in pdf3 and 'πριν την προπόνηση' not in pdf3 and 'mg/kg' not in pdf3, 'PDF (15 y): caffeine with daily limit only, no training advice')
        snapN = J('Cloud.publishPlan(clients.find(x=>x.id==="r5")).then(()=>window.__SERVER.shared["tokN"].snapshot)')
        namesN = [x['name'] for x in snapN.get('supps', [])]
        check(not any(x in ' '.join(namesN) for x in ('Καφεΐνη', 'Κρεατίνη', 'Whey', 'Αλανίνη')) and any('D3' in n for n in namesN) and 'Ηλεκτρολύτες' in namesN,
              f"link (16 y footballer): recommended caffeine/creatine/whey/β-alanine hidden, vitamin D3 + electrolytes kept ({namesN})")
        J('selectClient("r5"); window.__pdf=[]; exportPDF("el")'); pg.wait_for_timeout(1500)
        pdf5 = J('window.__pdf.join("")')
        check(not any(x in pdf5 for x in ('Καφεΐνη', 'Κρεατίνη', 'Whey', 'Αλανίνη')) and 'Βιταμίνη D3' in pdf5 and 'Ηλεκτρολύτες' in pdf5,
              'PDF (16 y): recommended ergogenic aids hidden, D3 + electrolytes kept')
        J('selectClient("r5"); renderMain(); swTab(1);'); pg.wait_for_timeout(500)
        sb = J('(document.getElementById("sportSuppsContainer")||{}).innerText||""')
        check('Κρεατίνη ⚠️ ανήλικος — μόνο με ενημέρωση γονέα' in sb and 'Κρεατίνη ⭐' not in sb and 'Καφεΐνη ⚠️ ανήλικος' in sb,
              f"sport box (16 y football): creatine/caffeine show the minor warning, no ⭐ ({sb[:140]!r})")
        tip = J('document.body.innerText')
        check('ISSN Position Stand 2017' not in tip, '16 y: no creatine recommendation tip in alerts')
        # manual creatine (dietitian adds it) → allowed, warning in dietitian view, plain client text without timing
        J('(function(){var c=clients.find(x=>x.id==="r5");c.supps=["creatine","electro"];selectClient("r5");renderMain();swTab(2);})()'); pg.wait_for_timeout(600)
        sn5 = J('Array.from(document.querySelectorAll("#supp-notes .supp-note-row")).map(function(r){return r.innerText;}).join(" | ")')
        check('Κρεατίνη (3-5g) ⚠️ ανήλικος — μόνο με ενημέρωση γονέα' in sn5 and 'Ηλεκτρολύτες' in sn5 and sn5.count('ανήλικος') == 1,
              f"16 y, creatine added manually: dietitian view warns, electrolytes no warning ({sn5[:160]!r})")
        snapN2 = J('Cloud.publishPlan(clients.find(x=>x.id==="r5")).then(()=>window.__SERVER.shared["tokN"].snapshot)')
        cr = [x for x in snapN2.get('supps', []) if x['name'] == 'Κρεατίνη']
        el_ = [x for x in snapN2.get('supps', []) if x['name'] == 'Ηλεκτρολύτες']
        check(len(cr) == 1 and cr[0]['dose'] == '3-5g' and cr[0]['timing'] == '' and el_ and el_[0]['timing'] != '',
              f"link: manual creatine shown plain (dose, no timing); electrolytes keep their timing ({cr}, {el_})")
        J('window.__pdf=[]; exportPDF("el")'); pg.wait_for_timeout(1500)
        pdf5b = J('window.__pdf.join("")')
        check('Κρεατίνη' in pdf5b and 'Κρεατίνη (3-5g)' not in pdf5b and 'ανήλικος' not in pdf5b,
              'PDF: manual creatine only in the list (not in the timing table), no internal minor label')

        # sleep supplements (<18) + recovery drink with chocolate milk first
        J('(function(){var c=clients.find(x=>x.id==="r5");c.supps=["gaba","recovery"];c.selectedSupplements=[{supplement:"Βαλεριάνα",dose:"",info:""},'
          '{supplement:"Μελατονίνη",dose:"1 mg",info:""},{supplement:"ZMA",dose:"",info:""},{supplement:"Βιταμίνη D3",dose:"1000 IU",info:""}];selectClient("r5");renderMain();swTab(2);})()')
        pg.wait_for_timeout(600)
        sn6 = J('Array.from(document.querySelectorAll("#supp-notes .supp-note-row")).map(function(r){return r.innerText;}).join(" | ")')
        check('GABA ⚠️ ανήλικος — μόνο με ενημέρωση γονέα' in sn6, f"16 y, GABA added manually: minor warning in dietitian view ({sn6[:120]!r})")
        snapN3 = J('Cloud.publishPlan(clients.find(x=>x.id==="r5")).then(()=>window.__SERVER.shared["tokN"].snapshot)')
        n3 = {x['name']: x for x in snapN3.get('supps', [])}
        check(not any(k in n3 for k in ('Βαλεριάνα', 'Μελατονίνη', 'ZMA')) and 'Βιταμίνη D3' in n3, f"16 y: recommended valerian/melatonin/ZMA hidden, D3 kept ({list(n3)})")
        rec = [v for k, v in n3.items() if k.startswith('Recovery')]
        check(rec and rec[0]['dose'].startswith('πρώτη επιλογή: σοκολατούχο γάλα') and 'g/kg' not in rec[0]['dose'],
              f"16 y recovery drink kept, «σοκολατούχο γάλα» first ({rec[0]['dose'] if rec else None!r})")
        J('(function(){var c=clients.find(x=>x.id==="r2");var t=JSON.parse(JSON.stringify(c));t.age=30;var r=suppClientDose("recovery","~1g/kg CHO",t,"el");window.__rec=r;})()')
        check(not J('window.__rec').startswith('πρώτη επιλογή'), 'adult recovery drink: no chocolate-milk prefix')

        print('10. Hormone boosters (all ages) + certified products for athletes')
        J('(function(){var c=clients.find(x=>x.id==="r2");c.supps=["whey","caffeine","ecdy","vit_d3"];c.selectedSupplements=[{supplement:"Tribulus",dose:"",info:""},'
          '{supplement:"HGH Boost",dose:"",info:""},{supplement:"Β-Αλανίνη",dose:"3-6 g",info:""}];selectClient("r2");renderMain();swTab(2);})()')
        pg.wait_for_timeout(600)
        sn7 = J('Array.from(document.querySelectorAll("#supp-notes .supp-note-row")).map(function(r){return r.innerText;}).join(" | ")')
        check('Ecdysterone ⚠️ χωρίς τεκμηρίωση · κίνδυνος doping' in sn7 and sn7.count('κίνδυνος doping') == 1, f"adult, ecdysterone added manually: doping warning in dietitian view ({sn7[:160]!r})")
        snapF2 = J('Cloud.publishPlan(clients.find(x=>x.id==="r2")).then(()=>window.__SERVER.shared["tokF"].snapshot)')
        f2 = {x['name']: x for x in snapF2.get('supps', [])}
        check('Tribulus' not in f2 and 'HGH Boost' not in f2 and 'Β-Αλανίνη' in f2, f"adult: recommended tribulus/HGH boost hidden, β-alanine kept ({list(f2)})")
        check(f2['Whey Protein'].get('cert') and f2['Καφεΐνη'].get('cert') and 'Ecdysterone' not in f2 and f2['Β-Αλανίνη'].get('cert') and not f2['Βιταμίνη D3'].get('cert'),
              'athlete link: certified-products flag on whey/caffeine/β-alanine, not on vitamin D3; ecdysterone withdrawn (2026-12-23)')
        snapR = J('Cloud.publishPlan(clients.find(x=>x.id==="r1")).then(()=>window.__SERVER.shared["tokR"].snapshot)')
        check(not any(x.get('cert') for x in snapR.get('supps', [])), 'no sport set (client 1): no certified-products note')
        J('window.__pdf=[]; exportPDF("el")'); pg.wait_for_timeout(1500)
        pdf7 = J('window.__pdf.join("")')
        CERT = 'μόνο πιστοποιημένα προϊόντα (Informed Sport / NSF Certified for Sport)'
        check('Whey Protein (20-31g) — ' + CERT in pdf7 and 'Tribulus' not in pdf7 and 'κίνδυνος doping' not in pdf7 and 'Βιταμίνη D3 (1000-2000 IU) — ' not in pdf7,
              'athlete PDF: certified note next to whey, tribulus hidden, no internal doping label, none on vitamin D3')
        cp = ctx.new_page(); cp.set_viewport_size({'width': 420, 'height': 900})
        cp.add_init_script('window.__SERVER=' + json.dumps({'shared': J('window.__SERVER.shared')}) + ';'
                           + "localStorage.setItem('fyh_portal_tokF_onboardingSeen','1');localStorage.setItem('fyh_portal_tokF_goalHeroSeen','1');")
        cp.goto(f'http://localhost:{PORT}/plan.html?t=tokF', wait_until='domcontentloaded')
        cp.wait_for_selector('#todayMealsCard', timeout=8000); cp.evaluate('go("supps")'); cp.wait_for_timeout(500)
        stF = cp.evaluate('document.body.innerText')
        check(stF.count('Μόνο πιστοποιημένα προϊόντα (Informed Sport / NSF Certified for Sport)') == 3, f"athlete link: certified note on the 3 ergogenic items ({stF.count('Μόνο πιστοποιημένα')})")
        if SHOTS: cp.screenshot(path=str(SHOTS / 'h5_link_athlete_supps.png'), full_page=True)
        cp.close()

        print('11. Nephrologist hydration value')
        J('(function(){var c=clients.find(x=>x.id==="r1");selectClient("r1");setHydNephroMl("1500");})()'); pg.wait_for_timeout(300)
        t = T('r1')
        check(t['hyd'] == 1500 and t['hydT'] == 1500 and t['auto'] is False, f"nephrologist 1500 ml used every day ({t['hyd']}/{t['hydT']})")
        snap = J('Cloud.publishPlan(clients.find(x=>x.id==="r1")).then(()=>window.__SERVER.shared["tokR"].snapshot)')
        check((snap.get('hydration') or {}).get('baseMl') == 1500, f"snapshot carries 1500 ml ({snap.get('hydration')})")
        br.close()
finally:
    srv.terminate()
check(not errors, f'no page errors {errors[:3]}')
print('RESULT: ' + ('ALL PASSED' if not fails else f'{len(fails)} FAILED'))
sys.exit(1 if fails else 0)
