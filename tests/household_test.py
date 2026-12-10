"""🏠 Νοικοκυριό: σύνδεση/αποχώρηση, «↔️ Εφαρμογή σε…» με κλίμακα + αποκλεισμούς, link κουζίνας (kouzina.html)."""
import json, subprocess, sys, time, urllib.request, io
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8893
U1 = 'user-111'
fails, errors = [], []
def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

def plan(k, dinner_extra=None):
    """k = συντελεστής μερίδας (μεγαλύτερο παιδί → μεγαλύτερες μερίδες)."""
    days = {}
    for d in range(7):
        dinner = [{'n': 'Σολομός (ψητός)', 'g': round(120 * k)}, {'n': 'Πατάτες', 'g': round(150 * k)}]
        if dinner_extra and d == 1: dinner.append({'n': dinner_extra, 'g': 20})
        days[str(d)] = [
            {'name': 'Πρωινό', 'foods': [{'n': 'Γιαούρτι 2%', 'g': round(200 * k)}, {'n': 'Μπανάνα', 'g': 120}]},
            {'name': 'Μεσημεριανό', 'foods': [{'n': 'Κοτόπουλο στήθος (ψητό)', 'g': round(150 * k)}, {'n': 'Ρύζι άσπρο (βρ.)', 'g': round(150 * k)}]},
            {'name': 'Ενδιάμεσο', 'foods': [{'n': 'Μήλο', 'g': 150}]},
            {'name': 'Βραδινό', 'foods': dinner},
        ]
    return days

base = {'sex': 'M', 'age': 15, 'weight': 60, 'height': 172, 'activity': 'active', 'goal': 'maintain', 'allergenListsVer': 2, 'foodExclude': []}
ni = dict(base, id='ni', name='Νίκος Παπαδόπουλος', weekPlan=plan(1.4, dinner_extra='Αμύγδαλα'))
el = dict(base, id='el', name='Ελένη Παπαδοπούλου', sex='F', age=12, weight=40, height=150, activity='mod', allergyGroups=['nuts'], weekPlan=plan(0.9))
gi = dict(base, id='gi', name='Γιώργος Παπαδόπουλος', age=17, weight=70, height=180, weekPlan=plan(1.2))
ma = dict(base, id='ma', name='Μαρία Άσχετη', sex='F', age=40, weight=70, height=165, weekPlan=plan(1.0))
S = {'rows': {U1: {'data': {'clients': [ni, el, gi, ma], 'customTemplates': []}, 'version': 1}}}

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
        def ensure_week():
            J('(()=>{ if(!document.getElementById("week-con")){var d=document.createElement("div");d.id="week-con";document.body.appendChild(d);} renderWeekTable(); })()')
            return pg.inner_text('#week-con')
        def C(cid): return J(f'clients.find(x=>x.id==="{cid}")')

        print('1. Σύνδεση μελών')
        J('selectClient("ni"); renderMain();'); pg.wait_for_timeout(400)
        sec = J('document.getElementById("main").textContent')
        ph = J('[...document.querySelectorAll("#main input[list=hh-cand-list]")].map(i=>i.placeholder).join("|")')
        check('🏠 Νοικοκυριό' in sec and 'Σύνδεση με πελάτη' in ph, 'client form shows the household section with the «Σύνδεση με πελάτη» search field')
        check('Link κουζίνας' not in sec, 'no kitchen-link button before a household exists')
        J('hhAddMember("el")'); pg.wait_for_timeout(300)
        J('hhAddMember("gi")'); pg.wait_for_timeout(300)
        n, e, g, m = C('ni'), C('el'), C('gi'), C('ma')
        check(n['householdId'] and n['householdId'] == e['householdId'] == g['householdId'], 'Νίκος, Ελένη, Γιώργος share one householdId')
        check(not m.get('householdId'), 'unrelated client untouched')
        check(n['householdName'] == 'Οικογένεια Παπαδόπουλος', f"default name from surname ({n['householdName']})")
        sec = J('document.getElementById("main").textContent')
        check('Ελένη Παπαδοπούλου' in sec and 'Link κουζίνας' in sec, 'section lists members + kitchen-link button')
        opts = J('[...document.querySelectorAll("#hh-cand-list option")].map(o=>o.value).join("|")')
        check('Προσθήκη μέλους' in J('[...document.querySelectorAll("#main input[list=hh-cand-list]")].map(i=>i.placeholder).join("|")'), 'search field says «Προσθήκη μέλους» once a household exists')
        check('Μαρία' in opts and 'Ελένη' not in opts, 'add-member list offers only clients not in a household')
        # αναζήτηση με επώνυμο χωρίς τόνους → προστίθεται· μετά αφαιρείται ξανά για τα επόμενα βήματα
        J('(()=>{ const i=document.querySelector("#main input[list=hh-cand-list]"); i.value="ασχετη"; hhPickCandidate(i); })()'); pg.wait_for_timeout(300)
        check(C('ma').get('householdId') == C('ni')['householdId'], 'search by surname without accents («ασχετη») adds Μαρία')
        J('hhClear(clients.find(x=>x.id==="ma")); save(); renderMain();'); pg.wait_for_timeout(300)
        J('(()=>{ const i=document.querySelector("#main input[list=hh-cand-list]"); i.value="ξξξ"; hhPickCandidate(i); })()'); pg.wait_for_timeout(200)
        check(not C('ma').get('householdId'), 'no match → nobody added')

        print('2. Πλάνο: μπάρα + μενού')
        wk = ensure_week()
        check('τρώει μαζί με' in wk and 'Ελένη' in wk, 'plan bar above the week table')
        html = J('document.getElementById("week-con").innerHTML')
        check('Εφαρμογή ημέρας σε' in html and 'Εφαρμογή σε…' in html, 'day ⋮ and meal ⋮ menus offer «↔️ Εφαρμογή σε…»')
        check('🏠 Κοινό' not in wk, 'no «Κοινό» badge before anything is shared')

        print('3. Εφαρμογή ενός γεύματος (Δευτέρα μεσημεριανό) με κλίμακα')
        before_el = C('el')['weekPlan']
        J('openHouseholdApply("meal",0,1)'); pg.wait_for_timeout(200)
        cbs = J('[...document.querySelectorAll(".hh-apply-cb")].map(c=>({id:c.value,on:c.checked,dis:c.disabled}))')
        check(len(cbs) == 2 and all(c['on'] for c in cbs), f'both other members pre-checked ({cbs})')
        J('confirmHouseholdApply("meal",0,1)'); pg.wait_for_timeout(300)
        n, e, g = C('ni'), C('el'), C('gi')
        src = n['weekPlan']['0'][1]; dst = e['weekPlan']['0'][1]
        check([f['n'] for f in dst['foods']] == [f['n'] for f in src['foods']], 'Ελένη got the same foods')
        kc = J('(()=>{const k=m=>m.foods.reduce((s,f)=>s+cm(f.n,f.g).k,0);'
               'const c=x=>clients.find(y=>y.id===x);'
               'return {src:k(c("ni").weekPlan[0][1]), el:k(c("el").weekPlan[0][1])};})()')
        old_el = J('(()=>{const m=' + json.dumps(before_el['0'][1]) + ';return m.foods.reduce((s,f)=>s+cm(f.n,f.g).k,0);})()')
        check(abs(kc['el'] - old_el) / old_el < 0.06, f"Ελένη's meal kcal kept ≈ her old meal ({kc['el']:.0f} vs {old_el:.0f}), not Νίκος's ({kc['src']:.0f})")
        check(src.get('hhKey') and src['hhKey'] == dst.get('hhKey') == g['weekPlan']['0'][1].get('hhKey'), 'same hhKey on all 3 copies')
        check(e['weekPlan']['1'] == before_el['1'] and e['weekPlan']['0'][0] == before_el['0'][0], 'other meals/days of Ελένη untouched')
        wk = ensure_week()
        check(wk.count('🏠 Κοινό') == 1, 'one «🏠 Κοινό» badge in Νίκος\'s grid')
        check(bool(J('document.getElementById("hh-undo-toast")')), 'undo toast shown')

        print('4. Αναίρεση')
        J('document.querySelector("#hh-undo-toast button").click()'); pg.wait_for_timeout(200)
        check(C('el')['weekPlan'] == before_el and not C('ni')['weekPlan']['0'][1].get('hhKey'), 'undo restored Ελένη and removed the source mark')

        print('5. Αλλεργία: προειδοποίηση + όλη η εβδομάδα παραλείπει την ημέρα με αμύγδαλα για την Ελένη')
        J('openHouseholdApply("meal",1,3)'); pg.wait_for_timeout(200)
        txt = pg.inner_text('#hh-apply-overlay')
        cbs = {c['id']: c for c in J('[...document.querySelectorAll(".hh-apply-cb")].map(c=>({id:c.value,on:c.checked}))')}
        check('Δεν τρώει: Αμύγδαλα' in txt and not cbs['el']['on'] and cbs['gi']['on'], 'Τρίτη dinner: Ελένη warned + unchecked, Γιώργος checked')
        J('document.getElementById("hh-apply-overlay").remove()')
        J('openHouseholdApply("meal",0,3)'); pg.wait_for_timeout(200)
        J('document.getElementById("hh-apply-week").checked=true; confirmHouseholdApply("meal",0,3)'); pg.wait_for_timeout(300)
        e = C('el'); g = C('gi')
        el_almonds = [d for d in range(7) if any(f['n'] == 'Αμύγδαλα' for f in e['weekPlan'][str(d)][3]['foods'])]
        check(not el_almonds, f'no almonds copied to Ελένη ({el_almonds})')
        check(e['weekPlan']['1'][3]['foods'] == before_el['1'][3]['foods'], 'Ελένη\'s Τρίτη dinner left as it was (skipped)')
        check(all(e['weekPlan'][str(d)][3].get('hhKey') for d in (0, 2, 3, 4, 5, 6)), 'Ελένη got the other 6 dinners')
        check(any(f['n'] == 'Αμύγδαλα' for f in g['weekPlan']['1'][3]['foods']), 'Γιώργος (no allergy) got Τρίτη dinner incl. almonds')
        toast = pg.inner_text('#hh-undo-toast')
        check('Παραλείφθηκαν' in toast and 'Ελένη (Τρίτη: Αμύγδαλα)' in toast, f'toast names the skipped day ({toast[:120]!r})')
        J('document.getElementById("hh-undo-toast").remove()')

        print('6. Link κουζίνας: snapshot')
        snap = J('buildKitchenSnapshot(getC())')
        sj = json.dumps(snap, ensure_ascii=False)
        check(snap['kind'] == 'kitchen' and snap['members'] == ['Νίκος', 'Γιώργος', 'Ελένη'] or sorted(snap['members']) == ['Γιώργος', 'Ελένη', 'Νίκος'], f"members = first names only ({snap['members']})")
        check(len(snap['days'][0]['meals']) == 1 and len(snap['days'][0]['meals'][0]['plates']) == 3, 'Δευτέρα: 1 shared meal (dinner) with 3 plates')
        check(len(snap['days'][1]['meals']) == 1 and len(snap['days'][1]['meals'][0]['plates']) == 2, 'Τρίτη: dinner shared by 2 (Ελένη skipped)')
        m0 = snap['days'][0]['meals'][0]
        salmon_tot = next(t['g'] for t in m0['total'] if t['n'].startswith('Σολομός'))
        plates_g = J('(()=>{let s=0;["ni","el","gi"].forEach(id=>{s+=clients.find(x=>x.id===id).weekPlan[0][3].foods.find(f=>f.n.startsWith("Σολομός")).g;});return s;})()')
        check(salmon_tot == plates_g, f'«μαγειρέψτε συνολικά» salmon = sum of plates ({salmon_tot} = {plates_g})')
        check('Ξηροί καρποί' in ' '.join(snap['allergyWarn']), f"table-wide allergy warning ({snap['allergyWarn']})")
        for bad in ['weight', 'kcal', 'Παπαδοπούλου', 'Παπαδόπουλος ', 'bf', 'goal']:
            check(f'"{bad}"' not in sj and (bad not in ('Παπαδοπούλου',) or bad not in sj), f'snapshot has no «{bad}»')
        check('Γιαούρτι 2%' in snap['shopDays'][0] and 'Μήλο' in snap['shopDays'][0], 'shopping includes individual meals (breakfast, snack)')

        print('6β. Αυτόματη εύρεση ίδιων γευμάτων (πλάνα φτιαγμένα χωριστά)')
        strip = lambda wp: {d: [[(f['n'], f['g']) for f in m['foods']] for m in wp[d]] for d in wp}
        grams_before = {cid: strip(C(cid)['weekPlan']) for cid in ('ni', 'el', 'gi')}
        found = J('(()=>{const f=hhFindSameMeals(getC());return {e:f.exact.length,n:f.near.map(r=>[r.d,r.slot,r.refs.map(x=>x.who).sort().join(",")])};})()')
        check(found['e'] == 21, f"21 identical unshared meals found (breakfast/lunch/snack × 7) ({found['e']})")
        check(found['n'] == [[1, 'Βραδινό', 'Γιώργος,Ελένη,Νίκος']], f"1 near-match: Τρίτη dinner, Ελένη without almonds ({found['n']})")
        J('openKitchenLinkModal()'); pg.wait_for_timeout(200)
        cbs = J('[...document.querySelectorAll(".kit-same-cb")].map(c=>c.checked)')
        ktxt = pg.inner_text('#kitchen-overlay')
        check(cbs.count(True) == 21 and cbs.count(False) == 1, f'modal: 21 pre-checked + 1 near unchecked ({cbs.count(True)}/{cbs.count(False)})')
        check('Βρέθηκαν 21 γεύματα' in ktxt and 'Δεν υπάρχουν ακόμη κοινά' not in ktxt, 'modal shows the «Βρέθηκαν» box')
        check('Σημείωσε 21 γεύματα ως κοινά' in ktxt, 'button counts the checked rows')
        J('document.querySelector(".kit-same-cb:not(:checked)").click()'); pg.wait_for_timeout(100)
        check('Σημείωσε 22 γεύματα' in pg.inner_text('#kit-same-btn'), 'ticking the near row updates the count')
        pg.click('#kit-same-btn'); pg.wait_for_timeout(300)
        snap = J('buildKitchenSnapshot(getC())')
        check(len(snap['days'][0]['meals']) == 4 and all(len(m['plates']) == 3 for m in snap['days'][0]['meals']), 'Δευτέρα: all 4 meals now shared by 3')
        tue = [m for m in snap['days'][1]['meals'] if m['slot'] == 'Βραδινό'][0]
        el_plate = [p for p in tue['plates'] if p['who'] == 'Ελένη'][0]
        check(len(tue['plates']) == 3 and not any('Αμύγδαλα' in i['n'] for i in el_plate['items']), 'Τρίτη dinner shared by 3, Ελένη\'s plate still without almonds')
        check(all(strip(C(cid)['weekPlan']) == grams_before[cid] for cid in grams_before), 'no food or gram changed')
        check(J('hhFindSameMeals(getC()).exact.length') == 0, 'nothing left to suggest')
        ktxt = pg.inner_text('#kitchen-overlay')
        check('22 γεύματα σημειώθηκαν' in ktxt and 'κοινά γεύματα αυτή την εβδομάδα' in ktxt, 'modal re-opens with confirmation + shared count')
        pg.click('#kitchen-overlay >> text=Αναίρεση'); pg.wait_for_timeout(300)
        snap = J('buildKitchenSnapshot(getC())')
        check(len(snap['days'][0]['meals']) == 1 and len(snap['days'][1]['meals'][0]['plates']) == 2, 'undo: back to only the dinners shared')
        check(not C('el')['weekPlan']['1'][3].get('hhKey') and not C('ni')['weekPlan']['0'][0].get('hhKey'), 'undo removed the new marks')
        check(C('ni')['weekPlan']['1'][3].get('hhKey') == C('gi')['weekPlan']['1'][3].get('hhKey'), 'undo restored Νίκος/Γιώργος\'s previous Τρίτη key')
        check(J('hhFindSameMeals(getC()).exact.length') == 21, 'suggestions are back after undo')
        J('document.getElementById("kitchen-overlay").remove()')

        print('7. Δημοσίευση + kouzina.html')
        J('openKitchenLinkModal()'); pg.wait_for_timeout(200)
        J('createKitchenLink()'); pg.wait_for_timeout(800)
        url = J('(document.getElementById("kitchen-url")||{}).value||""')
        tok = C('ni').get('kitchenToken')
        check(url.endswith('kouzina.html?t=' + str(tok)) and tok == C('el').get('kitchenToken') == C('gi').get('kitchenToken'), f'link created, one token on all members ({url[-40:]})')
        server = J('window.__SERVER')
        check(server['shared'][tok]['snapshot']['kind'] == 'kitchen' and server['shared'][tok]['client_name'] == 'Οικογένεια Παπαδόπουλος', 'shared_plans row written')
        kp = ctx.new_page()
        kp.on('pageerror', lambda e: errors.append('kouzina: ' + str(e)))
        kp.on('console', lambda m: errors.append('kouzina: ' + m.text) if m.type == 'error' else None)
        kp.add_init_script('window.__SERVER=' + json.dumps(server) + ';window.__UID=null;')
        kp.goto(f'http://localhost:{PORT}/kouzina.html?t={tok}', wait_until='domcontentloaded')
        kp.wait_for_selector('.tabs', timeout=5000)
        kp.evaluate('setDay(0)'); kp.wait_for_timeout(100)
        t = kp.inner_text('#root')
        check('Οικογένεια Παπαδόπουλος' in t and 'Μαγειρέψτε συνολικά' in t and 'Μοιράστε στα πιάτα' in t, 'kouzina.html renders the shared meal')
        check('Ελένη' in t and 'Αλλεργίες στο σπίτι' in t, 'plates by first name + allergy banner')
        check('Μεσημεριανό' not in t and 'Πρωινό' not in t, 'individual meals are NOT shown')
        # ωμό → μαγειρεμένο στο «Μαγειρέψτε συνολικά»
        salmon_g = J('buildKitchenSnapshot(getC()).days[6].meals[0].total.find(t=>t.n.startsWith("Σολομός")).g')
        raw = round(salmon_g * 1.22 / 5) * 5
        kp.evaluate('setDay(6)'); kp.wait_for_timeout(100)
        t6 = kp.inner_text('#root')
        check(f'{raw} γρ. ωμός' in t6 and f'→ ~{salmon_g} γρ. έτοιμο' in t6, f'Sunday (not batched) salmon shown as raw weight ({raw} γρ. ωμός → {salmon_g})')
        check('από το 🍳 μαγείρεμα παραπάνω' in t, 'Monday: batched salmon not counted twice in the meal card')
        kp.evaluate('setDay(0)'); kp.wait_for_timeout(100)
        # μαγείρεψε μια φορά για 2–3 μέρες (ρύζι κάθε μέρα → Δευ–Τετ). «Σήμερα μαγείρεψε» αν η Δευτέρα είναι σήμερα.
        check('αγείρεψε και για τις επόμενες μέρες' in t and 'Ρύζι άσπρο' in t and 'για Δευ · Τρι · Τετ' in t, 'Monday: cook rice once for Δευ–Τετ')
        bp = kp.evaluate('batchPlan().map(b=>b.name+":"+b.days.join(""))')
        check('Σολομός:01' in bp and 'Σολομός:23' in bp and 'Ρύζι άσπρο:012' in bp, f'fish batched for 2 days, rice for 3 ({bp[:6]})')
        kp.evaluate('setDay(1)'); kp.wait_for_timeout(100)
        t1 = kp.inner_text('#root')
        check('Έτοιμο από το ψυγείο' in t1 and 'Σολομός' in t1, 'Tuesday: salmon/rice «Έτοιμο από το ψυγείο»')
        kp.evaluate('setDay(2)'); kp.wait_for_timeout(100)
        t2 = kp.inner_text('#root')
        check('κατέβασέ τα στο ψυγείο' in t2 and 'Κοτόπουλο' in t2.split('κατέβασέ τα')[1], 'Wednesday: thaw reminder for Thursday\'s chicken')
        check('Σολομός' not in t2.split('κατέβασέ τα')[1], 'no thaw reminder for salmon already cooked Wednesday')
        kp.evaluate('setView("week")'); kp.wait_for_timeout(100)
        check('Μαγείρεψε μια φορά, φτάνει για 2–3 μέρες' in kp.inner_text('#root'), 'week view lists the batch-cooking plan')
        kp.evaluate('setDay(0)'); kp.wait_for_timeout(100)
        kp.click('text=Ψώνια'); kp.wait_for_timeout(100)
        t_all = kp.inner_text('#root')
        check('Γιαούρτι' in t_all and 'Σολομός' in t_all and '0 από' in t_all, 'shopping list (whole week) with all foods')
        kp.click('text=1ο ψώνιο'); kp.wait_for_timeout(100)
        kp.click('.chk >> nth=0'); kp.wait_for_timeout(100)
        check('1 από' in kp.inner_text('#root'), 'split «1ο ψώνιο» + ticking works')
        kp.close()
        J('document.getElementById("kitchen-overlay").remove()')

        print('8. Αποχώρηση μελών — τα πλάνα δεν αλλάζουν')
        plans_before = {cid: C(cid)['weekPlan'] for cid in ('ni', 'el', 'gi')}
        J('hhLeave("gi")'); pg.wait_for_timeout(200)
        pg.click('#confirmBtn'); pg.wait_for_timeout(900)
        g = C('gi')
        check(not g.get('householdId') and not g.get('kitchenToken'), 'Γιώργος unlinked')
        check(all(not m.get('hhKey') for d in g['weekPlan'] for m in g['weekPlan'][d]), 'Γιώργος\'s meals lost only the «κοινό» mark')
        strip = lambda wp: {d: [[(f['n'], f['g']) for f in m['foods']] for m in wp[d]] for d in wp}
        check(strip(g['weekPlan']) == strip(plans_before['gi']), 'Γιώργος\'s foods/grams unchanged')
        check(C('ni')['householdId'] == C('el')['householdId'], 'Νίκος + Ελένη still linked')
        snap2 = J('window.__SERVER.shared[' + json.dumps(tok) + '].snapshot')
        check('Γιώργος' not in json.dumps(snap2, ensure_ascii=False), 'kitchen link republished without Γιώργος')
        J('selectClient("ni"); renderMain(); hhLeave("el")'); pg.wait_for_timeout(200)
        pg.click('#confirmBtn'); pg.wait_for_timeout(900)
        check(not C('ni').get('householdId') and not C('el').get('householdId'), 'household of 1 dissolves')
        exp = J('window.__SERVER.shared[' + json.dumps(tok) + '].expires_at')
        check(exp < time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime()), f'kitchen link expired ({exp})')
        check(strip(C('ni')['weekPlan']) == strip(plans_before['ni']) and strip(C('el')['weekPlan']) == strip(plans_before['el']), 'Νίκος + Ελένη foods/grams unchanged')
        wk = ensure_week()
        check('τρώει μαζί με' not in wk and 'Εφαρμογή σε' not in J('document.getElementById("week-con").innerHTML'), 'plan bar + menu items gone')

        print('9. «Κοινό» μόνο την ίδια μέρα (ανταλλαγή / αντιγραφή ημέρας)')
        J('selectClient("ni"); renderMain(); hhAddMember("el"); hhAddMember("gi");'); pg.wait_for_timeout(300)
        J('openHouseholdApply("meal",0,3); confirmHouseholdApply("meal",0,3)'); pg.wait_for_timeout(200)
        J('var t=document.getElementById("hh-undo-toast"); if(t) t.remove();')
        check(ensure_week().count('🏠 Κοινό') == 1, 'Monday dinner marked shared')
        J('swapPlanDays(getC(),0,2); save();')
        snap = J('buildKitchenSnapshot(getC())')
        check(ensure_week().count('🏠 Κοινό') == 0, 'after Νίκος swaps Δευ↔Τετ: no «Κοινό» badge (others eat it Monday)')
        check([p['who'] for p in snap['days'][0]['meals'][0]['plates']] == ['Γιώργος', 'Ελένη'] and not snap['days'][2]['meals'], 'kitchen: Monday = Γιώργος + Ελένη only, Wednesday nothing')
        J('swapPlanDays(getC(),0,2); getC().weekPlan[4]=deepClone(getC().weekPlan[0]); save();')
        check(ensure_week().count('🏠 Κοινό') == 1, 'Monday copied to Friday (Νίκος only): badge only on Monday')
        J('hhUnshareMeal(4,3)')
        check(C('ni')['weekPlan']['0'][3].get('hhKey') and C('el')['weekPlan']['0'][3].get('hhKey'), '«Όχι πια κοινό» on Friday leaves Monday shared')
        J('getC().weekPlan[0].push(deepClone(getC().weekPlan[0][3])); save();')
        snap = J('buildKitchenSnapshot(getC())')
        check(len(snap['days'][0]['meals'][0]['plates']) == 3, 'same key twice on one day for Νίκος → still one plate')
        J('getC().weekPlan[0].pop(); save();')

        print('10. Αλλεργίες: μόνο οι ομάδες στο link κουζίνας')
        J('clients.find(x=>x.id==="el").allergies="πενικιλίνη, ακτινίδιο"')
        warn = J('buildKitchenSnapshot(getC()).allergyWarn')
        check(warn == ['Ξηροί καρποί'], f'free-text allergies not shown ({warn})')

        print('10β. Κοινό που διαφέρει + 📅 Εβδομάδα νοικοκυριού')
        J('selectClient("ni"); renderMain();'); pg.wait_for_timeout(300)
        J('openHouseholdApply("meal",4,1)'); pg.wait_for_timeout(200)
        J('confirmHouseholdApply("meal",4,1)'); pg.wait_for_timeout(300)
        J('document.getElementById("hh-undo-toast") && document.getElementById("hh-undo-toast").remove()')
        check(J('hhSharedDrift(getC(), getC().weekPlan[4][1], 4)') == [], 'freshly shared Friday lunch: shared, no drift')
        check(J('hhDriftList(getC()).length') == 0, 'no drift anywhere yet')
        # η Ελένη αλλάζει ρύζι → πατάτες στο δικό της πλάνο
        J('(()=>{ const m=clients.find(x=>x.id==="el").weekPlan[4][1]; m.foods.forEach(f=>{ if(f.n==="Ρύζι άσπρο (βρ.)") f.n="Πατάτες"; }); save(); })()')
        dr = J('hhSharedDrift(getC(), getC().weekPlan[4][1], 4)')
        check(len(dr) == 1 and dr[0]['who'] == 'Ελένη' and dr[0]['only'] == ['Ρύζι άσπρο (βρ.)'] and dr[0]['miss'] == ['Πατάτες'], f'drift detected for Ελένη only ({dr})')
        check(J('hhDriftList(getC()).length') == 1, 'drift list: one shared meal (counted once, not per member)')
        wk = ensure_week()
        html = J('document.getElementById("week-con").innerHTML')
        check('Κοινό — διαφέρει' in wk and 'κοινό διαφέρει' in wk, 'week table: orange badge + count in the household bar')
        check('hhRealignMeal(4,1)' in html and 'hhRealignMeal(0,' not in html, '«🔄 Κάνε τους άλλους ίδιους» only on the drifted meal')
        J('openKitchenLinkModal()'); pg.wait_for_timeout(200)
        kw = J('(document.querySelector("#kitchen-overlay .kit-drift-warn")||{}).textContent||""')
        check('Παρασκευή' in kw and 'Μεσημεριανό' in kw, f'kitchen-link modal warns before publishing ({kw[:60]})')
        J('document.getElementById("kitchen-overlay").remove()')
        J('openHouseholdWeek()'); pg.wait_for_timeout(200)
        kinds = J('[...document.querySelectorAll("#hh-week-overlay .hhw-meal")].map(e=>e.dataset.kind)')
        txt = pg.inner_text('#hh-week-overlay')
        check(kinds.count('drift') == 3, f'week view: 3 Friday lunches orange (Νίκος, Ελένη, Γιώργος) ({kinds.count("drift")} drift / {kinds.count("ok")} ok)')
        check(all(n in txt for n in ['Νίκος', 'Ελένη', 'Γιώργος', 'Δευτέρα', 'Κυριακή', 'Κ1']), 'week view: member columns, 7 days, Κ-numbers')
        J('hhWeekOpen("el")'); pg.wait_for_timeout(400)
        check(J('getC().id') == 'el' and J('curTab') == 2 and not J('document.getElementById("hh-week-overlay")'), 'click → Ελένη\'s plan tab opens, overlay closes')
        J('selectClient("ni"); renderMain();'); pg.wait_for_timeout(300); ensure_week()
        J('hhRealignMeal(4,1)'); pg.wait_for_timeout(300)
        check(J('document.getElementById("confirmDialog").getAttribute("data-open")') == 'true', 'realign asks for confirmation')
        pg.click('#confirmBtn'); pg.wait_for_timeout(400)
        e = C('el')['weekPlan']['4'][1]
        check([f['n'] for f in e['foods']] == [f['n'] for f in C('ni')['weekPlan']['4'][1]['foods']] and J('hhDriftList(getC()).length') == 0, 'after realign: Ελένη has Νίκος\'s foods again, no drift')
        check(e['foods'][0]['g'] < C('ni')['weekPlan']['4'][1]['foods'][0]['g'], 'realign kept Ελένη\'s smaller portions (scaled)')
        J('document.querySelector("#hh-undo-toast button").click()'); pg.wait_for_timeout(300)
        check(J('hhDriftList(getC()).length') == 1, 'undo brings the difference back')
        J('hhUnshareMeal(4,1)'); pg.wait_for_timeout(200)
        check(J('hhDriftList(getC()).length') == 0 and 'Κοινό — διαφέρει' not in ensure_week(), '«Όχι πια κοινό» also clears the warning')

        print('10γ. Αλλαγή τροφίμου σε κοινό γεύμα → ερώτηση')
        def share(d, mi):
            J(f'openHouseholdApply("meal",{d},{mi})'); J(f'confirmHouseholdApply("meal",{d},{mi})'); pg.wait_for_timeout(150)
            J('document.getElementById("hh-undo-toast") && document.getElementById("hh-undo-toast").remove()')
        def set_food(cid, d, mi, old, new):
            J(f'(()=>{{ const m=clients.find(x=>x.id==="{cid}").weekPlan[{d}][{mi}]; m.foods.forEach(f=>{{ if(f.n==={json.dumps(old)}) f.n={json.dumps(new)}; }}); save(); }})()')
        prompt_open = lambda: bool(J('document.getElementById("hh-edit-overlay")'))
        share(5, 1); ensure_week(); pg.wait_for_timeout(100)
        check(not prompt_open(), 'sharing itself never asks')
        el_chicken = C('el')['weekPlan']['5'][1]['foods'][0]['g']
        set_food('ni', 5, 1, 'Ρύζι άσπρο (βρ.)', 'Πατάτες (βρ.)'); ensure_week(); pg.wait_for_timeout(150)
        txt = pg.inner_text('#hh-edit-overlay') if prompt_open() else ''
        cbs = J('[...document.querySelectorAll(".hh-edit-cb")].map(c=>c.checked)')
        check('Αυτό το γεύμα είναι κοινό' in txt and 'Ρύζι άσπρο → Πατάτες' in txt and cbs == [True, True], f'swap in Νίκος\'s shared Saturday lunch → prompt, both others checked ({cbs})')
        J('hhEditApply()'); pg.wait_for_timeout(300)
        e, g = C('el')['weekPlan']['5'][1], C('gi')['weekPlan']['5'][1]
        check([f['n'] for f in e['foods']] == [f['n'] for f in g['foods']] == ['Κοτόπουλο στήθος (ψητό)', 'Πατάτες (βρ.)'], 'Ελένη + Γιώργος got Πατάτες')
        check(e['foods'][0]['g'] == el_chicken, f'Ελένη kept HER chicken grams ({e["foods"][0]["g"]} = {el_chicken})')
        check(e['foods'][1]['g'] < C('ni')['weekPlan']['5'][1]['foods'][1]['g'], 'Ελένη\'s new food scaled to her portion')
        check(J('hhDriftList(getC()).length') == 0 and not prompt_open() and bool(J('document.getElementById("hh-undo-toast")')), 'still shared, no drift, undo toast')
        J('document.getElementById("hh-undo-toast").remove()')
        J('getC().weekPlan[5][1].foods[0].g += 30; save();'); ensure_week(); pg.wait_for_timeout(150)
        check(not prompt_open(), 'grams-only change → no question')
        set_food('ni', 5, 1, 'Πατάτες (βρ.)', 'Ρύζι άσπρο (βρ.)'); ensure_week(); pg.wait_for_timeout(150)
        check(prompt_open(), 'second swap asks again')
        J('document.getElementById("hh-edit-only").click()'); pg.wait_for_timeout(200)
        check(not prompt_open() and J('hhDriftList(getC()).length') == 1 and 'Κοινό — διαφέρει' in ensure_week(), '«Μόνο στον Νίκο» → only here, meal turns «⚠️ διαφέρει»')
        pg.wait_for_timeout(100)
        check(not prompt_open(), 'no repeated question after «Μόνο εδώ»')
        J('hhUnshareMeal(5,1)')
        # αλλεργία: νέο τρόφιμο που η Ελένη δεν τρώει → εκείνη ξετσεκαρισμένη
        share(6, 3); ensure_week()
        J('getC().weekPlan[6][3].foods.push({n:"Αμύγδαλα",g:20}); save();'); ensure_week(); pg.wait_for_timeout(150)
        txt = pg.inner_text('#hh-edit-overlay') if prompt_open() else ''
        rows = J('[...document.querySelectorAll(".hh-edit-cb")].map(c=>({on:c.checked, t:c.closest("label").textContent}))')
        el_row = [r for r in rows if 'Ελένη' in r['t']]
        check('προστέθηκε Αμύγδαλα' in txt and el_row and not el_row[0]['on'] and 'Δεν τρώει' in el_row[0]['t'], f'added almonds → Ελένη flagged + unchecked ({rows})')
        J('hhEditApply()'); pg.wait_for_timeout(300)
        check('Αμύγδαλα' in [f['n'] for f in C('gi')['weekPlan']['6'][3]['foods']] and 'Αμύγδαλα' not in [f['n'] for f in C('el')['weekPlan']['6'][3]['foods']], 'Γιώργος got the almonds, Ελένη did not')
        J('document.getElementById("hh-undo-toast") && document.getElementById("hh-undo-toast").remove()')
        J('hhUnshareMeal(6,3)')
        # μαζική αλλαγή (2 κοινά γεύματα μαζί) → καμία ερώτηση
        share(6, 0); share(6, 1); ensure_week()
        set_food('ni', 6, 0, 'Μπανάνα', 'Μήλο'); set_food('ni', 6, 1, 'Ρύζι άσπρο (βρ.)', 'Πατάτες (βρ.)'); ensure_week(); pg.wait_for_timeout(150)
        check(not prompt_open() and J('hhDriftList(getC()).length') == 2, 'bulk change of 2 shared meals → no question, both just turn orange')
        J('hhUnshareMeal(6,0); hhUnshareMeal(6,1);')

        print('10δ. Link κουζίνας: «⟳ έχει αλλαγές»')
        J('openKitchenLinkModal(); createKitchenLink()'); pg.wait_for_timeout(800)
        J('document.getElementById("kitchen-overlay").remove()')
        check(J('kitchenStaleInfo(getC()).changes.length') == 0 and 'έχει αλλαγές' not in ensure_week(), 'right after publishing: no «έχει αλλαγές»')
        J('clients.find(x=>x.id==="el").weekPlan[1][0].foods[0].g += 25; save();')
        wk = ensure_week()
        check('έχει αλλαγές' in wk, 'Ελένη\'s Tuesday changed → badge on «🏠 Link κουζίνας» in Νίκος\'s plan bar')
        J('openKitchenLinkModal()'); pg.wait_for_timeout(200)
        st = J('(document.getElementById("kit-stale")||{}).textContent||""')
        check('Ελένη: Τρίτη' in st and 'Νίκος' not in st, f'kitchen modal lists what changed ({st[:90]})')
        J('createKitchenLink()'); pg.wait_for_timeout(800)
        check(not J('document.getElementById("kit-stale")') and J('kitchenStaleInfo(getC()).changes.length') == 0, '«Ενημέρωση συνδέσμου» clears it')
        J('document.getElementById("kitchen-overlay").remove()')
        check('έχει αλλαγές' not in ensure_week(), 'badge gone after update')

        print('11. Διαγραφή μέλους (κάδος)')
        J('openKitchenLinkModal(); createKitchenLink()'); pg.wait_for_timeout(800)
        J('document.getElementById("kitchen-overlay").remove()')
        tok = C('ni')['kitchenToken']
        def del_client(cid):
            J(f'deleteClient("{cid}")'); pg.wait_for_timeout(300)
            if J('document.getElementById("confirmDialog").getAttribute("data-open")') == 'true':
                pg.click('#confirmBtn')
            pg.wait_for_timeout(800)
        del_client('gi')
        snap = J('window.__SERVER.shared[' + json.dumps(tok) + '].snapshot')
        check(C('gi').get('deleted') and sorted(snap['members']) == ['Ελένη', 'Νίκος'], f"link republished without the deleted Γιώργος ({snap['members']})")
        del_client('el')
        exp = J('window.__SERVER.shared[' + json.dumps(tok) + '].expires_at')
        check(exp < time.strftime('%Y-%m-%dT%H:%M:%S', time.gmtime()), 'only Νίκος left → kitchen link expired')
        J('selectClient("ni"); renderMain();'); pg.wait_for_timeout(300)
        sec = J('document.getElementById("main").textContent')
        html = J('(()=>{ if(!document.getElementById("week-con")){var d=document.createElement("div");d.id="week-con";document.body.appendChild(d);} renderWeekTable(); return document.getElementById("week-con").innerHTML; })()')
        check('Σύνδεση με πελάτη' in J('[...document.querySelectorAll("#main input[list=hh-cand-list]")].map(i=>i.placeholder).join("|")') and 'Link κουζίνας' not in sec, 'Νίκος alone: section shows «Σύνδεση με πελάτη», no kitchen button')
        check('Εφαρμογή σε' not in html and 'τρώει μαζί με' not in html, 'Νίκος alone: no «Εφαρμογή σε…» / plan bar')
        J('restoreClient("el")'); pg.wait_for_timeout(300)
        check(J('hhOthers(clients.find(x=>x.id==="ni")).map(x=>x.id)') == ['el'], 'restoring Ελένη from the trash puts her back in the household')
        br.close()
finally:
    srv.terminate()

real_errors = [x for x in errors if 'favicon' not in x]
check(not real_errors, f'no console/page errors ({real_errors[:3]})')
print('\nFAILED: %d' % len(fails) if fails else '\nALL OK')
sys.exit(1 if fails else 0)
