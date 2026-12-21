"""⏰ Intermittent Fasting: σειρά γευμάτων + προειδοποίηση «Βάση πλάνου» (2026-12-21).

1. reorderMealsToStandardSequence: κάθε ενδιάμεσο μένει στη ζώνη του προτύπου
   (πριν το μεσημεριανό / ανάμεσα / μετά το βραδινό), όχι «το 1ο = πρωινό σνακ».
2. genPlan: IF + Προεπιλεγμένο → Μεσημεριανό → Ενδιάμεσο → Βραδινό και τις 7 μέρες·
   Μεσογειακή με 2 ενδιάμεσα όπως πριν· Παρασκευή Νηστείας με το σνακ μετά το μεσημεριανό.
3. ⚠️ IF + μη προεπιλεγμένη βάση: προειδοποίηση el/en, ενημερώνεται όταν αλλάζει η βάση ΚΑΙ
   όταν αλλάζει ο τύπος διατροφής· «Επιστροφή στο Προεπιλεγμένο» την κρύβει.
4. Η προειδοποίηση δουλεύει με το ΠΡΑΓΜΑΤΙΚΟ CSP της σελίδας (inline onclick).
5. ⏰ Αλλαγή τύπου σε IF ενώ υπάρχει βάση → modal «Να γυρίσει η βάση στο Προεπιλεγμένο;»
   (Ναι → βάση κενή + toast + πλάνο 3 γευμάτων · Όχι/Esc → τίποτα · χωρίς βάση / ήδη IF → κανένα modal)·
   showConfirmDialog: cancelLabel γυρίζει σε «Ακύρωση», confirmStyle='safe' πράσινο, αλλιώς κόκκινο.
"""
import json, subprocess, sys, time, urllib.request, io
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8917
U1 = 'user-111'
fails, errors = [], []
def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

B, S, L, D = 'Πρωινό', 'Ενδιάμεσο', 'Μεσημεριανό', 'Βραδινό'
WARN_EL = 'παρακάμπτει το πρότυπο Intermittent Fasting'
WARN_EN = 'overrides the Intermittent Fasting template'

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()

        def open_page(bypass_csp=True):
            ctx = br.new_context(bypass_csp=bypass_csp, viewport={'width': 1400, 'height': 1000})
            ctx.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
            ctx.route('**/*.supabase.co/**', lambda r: r.abort())
            pg = ctx.new_page()
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            S0 = {'rows': {U1: {'data': {'clients': []}, 'version': 1}}, 'tables': {}}
            pg.add_init_script('window.__SERVER=' + json.dumps(S0) + ';window.__UID=' + json.dumps(U1) + ';localStorage.clear();')
            pg.goto(f'http://localhost:{PORT}/Dietologist.html', wait_until='domcontentloaded')
            # wait_for_function χρειάζεται eval → μπλοκάρεται από το πραγματικό CSP (βλ. diary_csp_test.py)·
            # evaluate() δεν περνά από eval, οπότε poll με αυτό.
            for _ in range(100):
                if pg.evaluate('!!(window.Cloud && Cloud._loaded===true)'): break
                pg.wait_for_timeout(100)
            else:
                raise RuntimeError('Cloud δεν φόρτωσε σε 10s')
            pg.wait_for_timeout(800)
            return ctx, pg

        def new_client(pg, diet, tmpl=None):
            cid = pg.evaluate('''(a)=>{addClient("IF test "+a.diet); var c=clients[clients.length-1];
                Object.assign(c,{sex:"F",age:32,weight:68,height:166,activity:"mod",goal:"-500",goalMain:"loss",dietType:a.diet,selectedTemplate:a.tmpl});
                selectClient(c.id); swTab(1); return c.id;}''', {'diet': diet, 'tmpl': tmpl})
            pg.wait_for_timeout(300)
            return cid

        def gen(pg, cid):
            pg.evaluate('genPlan()')
            for _ in range(3):
                pg.wait_for_timeout(300)
                if pg.get_attribute('#confirmDialog', 'data-open') == 'true': pg.click('#confirmBtn')
            pg.wait_for_timeout(300)
            return pg.evaluate('(id)=>{var c=clients.find(x=>x.id===id); return [0,1,2,3,4,5,6].map(d=>(c.weekPlan[d]||[]).map(m=>m.name));}', cid)

        CANCEL = '#confirmDialog button[onclick="closeConfirmDialog()"]'
        def dlg_open(pg):
            return pg.get_attribute('#confirmDialog', 'data-open') == 'true'
        def dlg_msg(pg):
            return pg.evaluate('document.getElementById("confirmMessage").textContent')
        def cur_tmpl(pg, cid):
            return pg.evaluate('(id)=>clients.find(x=>x.id===id).selectedTemplate', cid)
        BTNS_JS = '''(function(){var c=document.querySelector('#confirmDialog button[onclick="closeConfirmDialog()"]'),o=document.getElementById("confirmBtn");
            return [o.textContent, c.textContent, getComputedStyle(o).backgroundColor];})()'''
        MODAL_EL = 'θα παρακάμψει το πρότυπο Intermittent Fasting και θα προσθέσει πρωινό. Να γυρίσει η βάση στο «Προεπιλεγμένο»;'
        MODAL_EN = 'will override the Intermittent Fasting template and add breakfast. Reset the plan base to Default?'

        def warn_text(pg):
            # Η «Βάση πλάνου» ζει στην καρτέλα στοιχείων του πελάτη (renderMain)
            return pg.evaluate('(function(){var w=document.getElementById("tmpl-if-warn"); return w?w.textContent:null;})()')

        ctx, pg = open_page()

        print('1. reorderMealsToStandardSequence (καθαρή συνάρτηση)')
        def reorder(names):
            return pg.evaluate('(n)=>reorderMealsToStandardSequence([n.map(x=>({name:x,foods:[]}))])[0].map(m=>m.name)', names)
        cases = [
            ([L, S, D], [L, S, D], 'IF: Μεσημεριανό → Ενδιάμεσο → Βραδινό'),
            ([B, S, L, S, D], [B, S, L, S, D], 'κανονική 5 γευμάτων: ίδια'),
            ([B, L, S, D], [B, L, S, D], 'Παρασκευή Νηστείας: σνακ μετά το μεσημεριανό'),
            ([B, L, D, S], [B, L, D, S], 'σνακ μετά το βραδινό μένει τελευταίο'),
            ([B, S, S, L, D], [B, S, S, L, D], '2 σνακ πριν το μεσημεριανό: κανένα μετά το βραδινό'),
            ([L, B, D, S], [B, L, D, S], 'ανακατεμένη σειρά: κύρια γεύματα στη θέση τους, σνακ μετά το βραδινό'),
            ([B, S, D], [B, S, D], 'χωρίς μεσημεριανό: σνακ ανάμεσα σε πρωινό και βραδινό'),
        ]
        for inp, exp, msg in cases:
            got = reorder(inp)
            check(got == exp, f'{msg} ({" → ".join(got)})')
        got = reorder([B, S, L, 'Pre-workout', S, D])
        check(len(got) == 6 and got[:5] == [B, S, L, S, D] and got[5] == 'Pre-workout', f'κανένα γεύμα δεν χάνεται, άγνωστο slot στο τέλος ({got})')

        print('2. genPlan')
        cid = new_client(pg, 'intermittent_fasting')
        days = gen(pg, cid)
        check(all(d == [L, S, D] for d in days), f'IF + Προεπιλεγμένο: Μεσημεριανό → Ενδιάμεσο → Βραδινό ×7 ({days[0]})')
        check(not any(B in d for d in days), 'IF + Προεπιλεγμένο: κανένα Πρωινό')

        cid_m = new_client(pg, 'mediterranean')
        days = gen(pg, cid_m)
        check(all(d == [B, S, L, S, D] for d in days), f'Μεσογειακή: Πρωινό → Ενδιάμεσο → Μεσημεριανό → Ενδιάμεσο → Βραδινό ×7 ({days[0]})')

        cid_o = new_client(pg, 'orthodox_fasting')
        days = gen(pg, cid_o)
        check(days[4] == [B, L, S, D], f'Νηστεία Παρασκευή: Πρωινό → Μεσημεριανό → Ενδιάμεσο → Βραδινό ({days[4]})')
        check(all(days[d] == [B, S, L, S, D] for d in (0, 1, 2, 3, 5, 6)), 'Νηστεία, οι άλλες 6 μέρες όπως πριν')

        print('3. Προειδοποίηση «Βάση πλάνου»')
        cid = new_client(pg, 'intermittent_fasting')
        t = warn_text(pg)
        check(t is not None, 'υπάρχει θέση για την προειδοποίηση κάτω από τη «Βάση πλάνου»')
        check(t == '', 'IF + Προεπιλεγμένο: καμία προειδοποίηση')
        pg.select_option('#tmpl-sel-drop', '__kcal_kcal2000'); pg.wait_for_timeout(200)
        t = warn_text(pg) or ''
        check(WARN_EL in t and WARN_EN in t, 'IF → 📊 2000 kcal: προειδοποίηση σε ελληνικά + αγγλικά')
        days = gen(pg, cid)
        check(any(B in d for d in days), 'επιβεβαίωση: με 2000 kcal βάση το πλάνο όντως έχει Πρωινό')
        t = warn_text(pg) or ''
        check(WARN_EL in t, 'η προειδοποίηση μένει και μετά τη δημιουργία πλάνου')
        pg.click('.tmpl-if-reset'); pg.wait_for_timeout(200)
        check(pg.evaluate('(id)=>clients.find(x=>x.id===id).selectedTemplate', cid) is None, '↩️ επιστροφή: selectedTemplate = Προεπιλεγμένο')
        check(pg.input_value('#tmpl-sel-drop') == '', '↩️ επιστροφή: το dropdown δείχνει «Προεπιλεγμένο»')
        check((warn_text(pg) or '') == '', '↩️ επιστροφή: η προειδοποίηση φεύγει')

        print('4. Αλλαγή τύπου διατροφής μετά τη βάση')
        cid = new_client(pg, 'normal')
        pg.select_option('#tmpl-sel-drop', '__kcal_kcal2000'); pg.wait_for_timeout(200)
        check((warn_text(pg) or '') == '', 'Κανονική + 2000 kcal: καμία προειδοποίηση')
        pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(200)
        check(dlg_open(pg), 'setDietType → IF με βάση: ανοίγει το modal (→ «Όχι»)')
        pg.click(CANCEL); pg.wait_for_timeout(200)
        t = warn_text(pg) or ''
        check(WARN_EL in t, 'setDietType → IF: η προειδοποίηση εμφανίζεται')
        pg.evaluate('setDietType("normal")'); pg.wait_for_timeout(200)
        check((warn_text(pg) or '') == '', 'setDietType → Κανονική: η προειδοποίηση φεύγει')
        # Η διαδρομή της φόρμας «Διατροφή & αποφυγές» (saveDietSettings)
        has_modal = pg.evaluate('!!document.getElementById("dietType-modal")')
        if not has_modal:
            pg.evaluate('typeof openDietModal==="function" && openDietModal()'); pg.wait_for_timeout(300)
            has_modal = pg.evaluate('!!document.getElementById("dietType-modal")')
        check(has_modal, 'βρέθηκε το πεδίο «Τύπος διατροφής» της φόρμας')
        if has_modal:
            pg.evaluate('document.getElementById("dietType-modal").value="intermittent_fasting"; saveDietSettings()'); pg.wait_for_timeout(400)
            check(dlg_open(pg), 'saveDietSettings → IF με βάση: ανοίγει το modal (→ «Όχι»)')
            if dlg_open(pg): pg.click(CANCEL); pg.wait_for_timeout(200)
            check(WARN_EL in (warn_text(pg) or ''), 'saveDietSettings → IF: η προειδοποίηση εμφανίζεται')

        print('6. ⏰ Modal «Να γυρίσει η βάση στο Προεπιλεγμένο;»')
        # 6α. showConfirmDialog: cancelLabel/confirmStyle δεν «κολλάνε» από κλήση σε κλήση
        def plain_dialog(opts_js):
            pg.evaluate('showConfirmDialog("x", function(){}' + (', ' + opts_js if opts_js else '') + ')'); pg.wait_for_timeout(100)
            r = pg.evaluate(BTNS_JS)
            pg.evaluate('closeConfirmDialog()')
            return r[1:]
        RED, GREEN = 'rgb(198, 40, 40)', 'rgb(46, 125, 50)'
        r = plain_dialog(None)
        check(r == ['Ακύρωση', RED], f'showConfirmDialog χωρίς opts: «Ακύρωση» + κόκκινο ({r})')
        r = plain_dialog('{cancelLabel:"Όχι τώρα", confirmStyle:"safe"}')
        check(r == ['Όχι τώρα', GREEN], f'με cancelLabel + confirmStyle="safe": δικό του κείμενο + πράσινο ({r})')
        r = plain_dialog('{confirmLabel:"Διαγραφή"}')
        check(r == ['Ακύρωση', RED], f'ξανά χωρίς cancelLabel/confirmStyle: γυρίζει «Ακύρωση» + κόκκινο ({r})')
        pg.evaluate('document.body.classList.add("dark-mode")')
        r = plain_dialog('{confirmStyle:"safe"}'); r2 = plain_dialog(None)
        pg.evaluate('document.body.classList.remove("dark-mode")')
        check(r[1] == GREEN and r2[1] == RED, f'dark mode: safe πράσινο, τα υπόλοιπα κόκκινα ({r[1]} / {r2[1]})')

        # 6β. Ναι → βάση κενή + toast + πλάνο 3 γευμάτων
        cid = new_client(pg, 'normal', '__kcal_kcal2000'); pg.evaluate('renderMain()'); pg.wait_for_timeout(200)
        pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(300)
        check(dlg_open(pg), 'Κανονική + 2000 kcal → IF: ανοίγει το modal')
        m = dlg_msg(pg)
        check('(📊 ' in m and '2000' in m and MODAL_EL in m and MODAL_EN in m, f'μήνυμα με όνομα βάσης + ελληνικά + αγγλικά ({m[:70]}…)')
        btns = pg.evaluate(BTNS_JS)
        check(btns[0] == 'Ναι, επαναφορά · Yes, reset' and btns[1] == 'Όχι, κράτα τη βάση · No, keep base', f'κουμπιά «Ναι, επαναφορά» / «Όχι, κράτα τη βάση» ({btns[:2]})')
        check(btns[2] == GREEN, f'το «Ναι» είναι πράσινο ({btns[2]})')
        pg.click('#confirmBtn'); pg.wait_for_timeout(300)
        check(not dlg_open(pg), 'Ναι: το modal κλείνει')
        check(cur_tmpl(pg, cid) is None, 'Ναι: selectedTemplate = Προεπιλεγμένο')
        check(pg.input_value('#tmpl-sel-drop') == '', 'Ναι: το dropdown δείχνει «Προεπιλεγμένο»')
        check((warn_text(pg) or '') == '', 'Ναι: η προειδοποίηση φεύγει')
        toast = pg.evaluate('[document.getElementById("successToastText").textContent, document.getElementById("successToast").style.display]')
        check('Η βάση επανήλθε στο Προεπιλεγμένο. Πάτα «Δημιουργία πλάνου» για νέο πλάνο IF.' in toast[0]
              and "Plan base reset to Default. Click 'Create plan' for a new IF plan." in toast[0] and toast[1] == 'block', f'Ναι: toast ελληνικά + αγγλικά ({toast[0][:50]}…)')
        days = gen(pg, cid)
        check(all(d == [L, S, D] for d in days), f'Ναι → Δημιουργία πλάνου: Μεσημεριανό → Ενδιάμεσο → Βραδινό ×7 ({days[0]})')

        # 6γ. Όχι → τίποτα· Esc → το ίδιο
        for how in ('Όχι', 'Esc'):
            cid = new_client(pg, 'normal', '__kcal_kcal2000'); pg.evaluate('renderMain()'); pg.wait_for_timeout(200)
            pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(300)
            check(dlg_open(pg), f'{how}: ανοίγει το modal')
            if how == 'Όχι': pg.click(CANCEL)
            else: pg.keyboard.press('Escape')
            pg.wait_for_timeout(300)
            check(not dlg_open(pg), f'{how}: το modal κλείνει')
            check(cur_tmpl(pg, cid) == '__kcal_kcal2000', f'{how}: η βάση μένει 2000 kcal')
            check(pg.evaluate('(id)=>clients.find(x=>x.id===id).dietType', cid) == 'intermittent_fasting', f'{how}: ο τύπος μένει IF')
            check(WARN_EL in (warn_text(pg) or ''), f'{how}: η προειδοποίηση μένει ορατή')
        days = gen(pg, cid)
        check(any(B in d for d in days), 'Όχι/Esc → Δημιουργία πλάνου: το πλάνο ακολουθεί τη βάση (έχει Πρωινό)')

        # 6δ. κανένα modal: χωρίς βάση / ήδη IF / αλλαγή σε άλλο τύπο
        cid = new_client(pg, 'normal'); pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(300)
        check(not dlg_open(pg), 'αλλαγή σε IF χωρίς βάση: κανένα modal')
        cid = new_client(pg, 'intermittent_fasting', '__kcal_kcal2000'); pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(300)
        check(not dlg_open(pg), 'ήδη IF + βάση, setDietType(IF) ξανά: κανένα modal')
        pg.evaluate('renderMain()'); pg.wait_for_timeout(200)
        if not pg.evaluate('!!document.getElementById("dietType-modal")'):
            pg.evaluate('typeof openDietModal==="function" && openDietModal()'); pg.wait_for_timeout(300)
        pg.evaluate('document.getElementById("dietType-modal").value="intermittent_fasting"; saveDietSettings()'); pg.wait_for_timeout(400)
        check(not dlg_open(pg), 'ήδη IF + βάση, saveDietSettings: κανένα modal')
        cid = new_client(pg, 'normal', '__kcal_kcal2000'); pg.evaluate('setDietType("vegan")'); pg.wait_for_timeout(300)
        check(not dlg_open(pg), 'αλλαγή σε άλλο τύπο (vegan) με βάση: κανένα modal')

        # 6ε. ⭐ πρότυπο με HTML στο όνομα → απλό κείμενο
        pg.evaluate('''customTemplates.push({id:"ct_xss_test", name:'<b id="xssb">X</b> & "Y"', goal:"loss", days:deepClone(TMPLS.mediterranean), dietType:"normal"})''')
        cid = new_client(pg, 'normal', 'ct_xss_test'); pg.evaluate('renderMain()'); pg.wait_for_timeout(200)
        pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(300)
        m = dlg_msg(pg)
        check('(⭐ <b id="xssb">X</b> & "Y")' in m, f'⭐ όνομα με HTML εμφανίζεται αυτούσιο ως κείμενο ({m[:60]}…)')
        check(pg.evaluate('!document.getElementById("xssb")'), 'κανένα στοιχείο <b> δεν δημιουργήθηκε')
        pg.click(CANCEL); pg.wait_for_timeout(200)

        # 6στ. αλλαγή πελάτη πριν το «Ναι» → δεν αγγίζει κανέναν
        cid_a = new_client(pg, 'normal', '__kcal_kcal2000'); pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(300)
        cid_b = new_client(pg, 'normal', '__kcal_kcal2500')
        pg.evaluate('executeConfirm()'); pg.wait_for_timeout(300)
        check(cur_tmpl(pg, cid_a) == '__kcal_kcal2000' and cur_tmpl(pg, cid_b) == '__kcal_kcal2500',
              f'αλλαγή πελάτη πριν το «Ναι»: καμία βάση δεν αλλάζει ({cur_tmpl(pg, cid_a)}, {cur_tmpl(pg, cid_b)})')
        ctx.close()

        print('5. Πραγματικό CSP (χωρίς bypass)')
        ctx, pg = open_page(bypass_csp=False)
        csp_errs = []
        pg.on('console', lambda m: csp_errs.append(m.text) if 'Content Security Policy' in m.text else None)
        cid = new_client(pg, 'intermittent_fasting', '__kcal_kcal2000')
        pg.evaluate('renderMain()'); pg.wait_for_timeout(300)
        check(WARN_EL in (warn_text(pg) or ''), 'CSP: η προειδοποίηση εμφανίζεται')
        pg.click('.tmpl-if-reset'); pg.wait_for_timeout(300)
        check(pg.evaluate('(id)=>clients.find(x=>x.id===id).selectedTemplate', cid) is None, 'CSP: το inline onclick του κουμπιού τρέχει')
        cid = new_client(pg, 'normal', '__kcal_kcal2000'); pg.evaluate('renderMain()'); pg.wait_for_timeout(300)
        pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(300)
        check(dlg_open(pg), 'CSP: ανοίγει το modal')
        pg.click(CANCEL); pg.wait_for_timeout(200)
        check(not dlg_open(pg) and cur_tmpl(pg, cid) == '__kcal_kcal2000', 'CSP: «Όχι» δουλεύει')
        pg.evaluate('setDietType("normal")'); pg.evaluate('setDietType("intermittent_fasting")'); pg.wait_for_timeout(300)
        pg.click('#confirmBtn'); pg.wait_for_timeout(300)
        check(cur_tmpl(pg, cid) is None, 'CSP: «Ναι» δουλεύει')
        check(not csp_errs, 'καμία παραβίαση CSP ' + (str(csp_errs[:2]) if csp_errs else ''))
        ctx.close()
        br.close()
finally:
    srv.terminate()

real_errors = [e for e in errors if 'favicon' not in e and 'Failed to load resource' not in e]
check(not real_errors, 'χωρίς JS errors ' + (str(real_errors[:3]) if real_errors else ''))
print('\nFAILED: %d' % len(fails) if fails else '\nALL OK')
sys.exit(1 if fails else 0)
