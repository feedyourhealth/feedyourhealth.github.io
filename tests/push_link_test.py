"""🔔 Ειδοποιήσεις στο link (js/plan-push.js + push-sw.js, 2026-12-04).

1. Snapshot: day.fast = ορθόδοξη νηστεία χωρίς εξαίρεση κρέατος/ψαριού/αυγών/γαλακτοκομικών εκείνη τη μέρα.
2. Link: κάρτα «Θες να σου θυμίζω;» + γκρι καμπανάκι → «Ναι» → save_push_sub (endpoint/κλειδιά/ζώνη/ρυθμίσεις),
   πράσινο καμπανάκι, η κάρτα φεύγει.
3. Ρυθμίσεις: ομάδες, μόνο ό,τι αφορά τον πελάτη, διακόπτες + ώρες ησυχίας → update_push_prefs,
   «Απενεργοποίηση όλων» → delete_push_sub, η κάρτα δεν ξαναβγαίνει.
4. Άνοιγμα από ειδοποίηση: push_opened(pl), ξαναγράφει τη συσκευή (prefs null)· παύση φαίνεται στις ρυθμίσεις.
5. Οθόνες: &go=catchup (συμπλήρωση χαμένων ημερών → save_supp/meal_checkin), &go=workout (φωτισμένη προπόνηση),
   &go=tomorrow (Πλάνο αύριο + «Νηστεία»), &go=prog + κάρτα «30 μέρες».
6. «Όχι τώρα» κρατιέται· αγγλικά· iPhone χωρίς οθόνη Αφετηρίας = οδηγίες· χωρίς υποστήριξη = τίποτα.
7. push-sw.js: δείχνει την ειδοποίηση και ανοίγει το σωστό url.
Uses the fake in-browser Supabase and a fake push service — never touches real data.
"""
import datetime, json, subprocess, sys, time, urllib.request, io, unicodedata
from pathlib import Path
from playwright.sync_api import sync_playwright
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8897
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

today = datetime.date.today()
TI = today.weekday()
TOM = (TI + 1) % 7
def dk(n): return (today - datetime.timedelta(days=n)).isoformat()

DAY = [
    {'name': 'Πρωινό', 'foods': [{'n': 'Αυγά', 'g': 100}, {'n': 'Ψωμί ολικής', 'g': 60}]},
    {'name': 'Μεσημεριανό', 'foods': [{'n': 'Κοτόπουλο στήθος (ψητό)', 'g': 150}, {'n': 'Ρύζι λευκό (βρ.)', 'g': 150}]},
    {'name': 'Βραδινό', 'foods': [{'n': 'Αυγά', 'g': 100}, {'n': 'Ψωμί ολικής', 'g': 40}]},
]
WEEK = {str(i): DAY for i in range(7)}
SUPP = [{'supplement': 'Βιταμίνη D3', 'dose': '1000 IU', 'timing': 'Με το πρωινό'}]
def client(cid, tok, lang='el', **kw):
    c = {'id': cid, 'name': 'Μαρία ' + cid, 'sex': 'F', 'age': 30, 'weight': 65, 'height': 165, 'activity': 'mod',
         'goal': 'maintain', 'allergenListsVer': 2, 'shareToken': tok, 'weekPlan': WEEK, 'lang': lang,
         'trainDays': [i == TI for i in range(7)], 'selectedSupplements': SUPP,
         'metActivities': [{'id': 'run8', 'name': 'Τρέξιμο', 'met': 8.3, 'mins': 45, 'time': '18:30', 'days': [TI]}]}
    c.update(kw); return c
# c2: νηστεία μόνο αύριο (όλες οι άλλες μέρες εξαίρεση «Κρέας»), + μια μέρα με εξαίρεση ΜΟΝΟ λαδιού (= παραμένει νηστεία)
EXC = {str(d): ['Κρέας'] for d in range(7) if d != TOM}
BLOB = {'clients': [client('c1', 'tokA'), client('c2', 'tokB', dietType='orthodox_fasting', dietExceptionDays=dict(EXC, **{str(TOM): ['Λάδια']})),
                    client('c3', 'tokC', 'en')],
        'customTemplates': [], 'savedCombos': [], 'tipsLibrary': [],
        'clinicContact': {'wa': '', 'tel': '', 'email': ''}, 'updatedAt': '2026-10-01T00:00:00Z'}
SERVER = {'rows': {U1: {'data': BLOB, 'version': 5}}, 'shared': {}, 'tables': {}}
PUSH_OK = {'save_push_sub': {'ok': True, 'prefs': {'off': {}, 'from': '08:00', 'to': '21:30'}, 'paused': False},
           'update_push_prefs': {'ok': True}, 'delete_push_sub': {'ok': True}, 'push_opened': {'ok': True}}

# Ψεύτικη υπηρεσία ειδοποιήσεων του browser: άδεια + subscription κρατιούνται στο localStorage της σελίδας.
FAKE_PUSH = r"""
(function(){
  if(window.__noPush){ try{ delete window.PushManager; }catch(e){} return; }
  function mkSub(){ return {endpoint:'https://push.example.test/ep1', toJSON:function(){ return {endpoint:this.endpoint,keys:{p256dh:'PUBKEY',auth:'AUTHKEY'}}; },
    unsubscribe:function(){ window.__pushSub=null; localStorage.removeItem('__pushSub'); return Promise.resolve(true); } }; }
  window.__pushSub = localStorage.getItem('__pushSub') ? mkSub() : null;
  var reg={ pushManager:{ getSubscription:function(){ return Promise.resolve(window.__pushSub); },
    subscribe:function(o){ window.__subOpts={u:o.userVisibleOnly,k:o.applicationServerKey&&o.applicationServerKey.length}; window.__pushSub=mkSub(); localStorage.setItem('__pushSub','1'); return Promise.resolve(window.__pushSub); } } };
  window.PushManager=window.PushManager||function(){};
  Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{
    register:function(u){ window.__swUrl=u; return Promise.resolve(reg); },
    getRegistration:function(){ return Promise.resolve(window.__pushSub?reg:undefined); },
    ready:Promise.resolve(reg)}});
  window.Notification=function(){};
  Object.defineProperty(window.Notification,'permission',{get:function(){ return localStorage.getItem('__perm')||'default'; }});
  window.Notification.requestPermission=function(){ var a=window.__permAnswer||'granted'; localStorage.setItem('__perm',a); return Promise.resolve(a); };
})();
"""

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
        def publish(cid):
            return J('Cloud.publishPlan(clients.find(x=>x.id===%s)).then(()=>window.__SERVER.shared[clients.find(x=>x.id===%s).shareToken].snapshot)' % (json.dumps(cid), json.dumps(cid)))

        print('1. Snapshot')
        sA, sB, sC = publish('c1'), publish('c2'), publish('c3')
        check([d.get('fast') for d in sA['days']] == [False] * 7, 'κανονική διατροφή: καμία μέρα νηστείας')
        check([d.get('fast') for d in sB['days']] == [i == TOM for i in range(7)], f"νηστεία μόνο αύριο (εξαίρεση μόνο λαδιού = νηστεία) ({[d.get('fast') for d in sB['days']]})")
        check(sA['supps'] and sA['supps'][0]['name'], 'συμπλήρωμα στο snapshot')
        shared = J('window.__SERVER.shared')

        def link(tok, q='', extra=None, ls=None, pre=''):
            srvc = {'shared': shared, 'rpcData': PUSH_OK}
            if extra: srvc.update(extra)
            cp = ctx.new_page()
            cp.on('pageerror', lambda e: errors.append('plan: ' + str(e)))
            cp.on('console', lambda m: errors.append('plan: ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
            seed = ''.join(f"localStorage.setItem('fyh_portal_{t}_onboardingSeen','1');localStorage.setItem('fyh_portal_{t}_goalHeroSeen','1');localStorage.setItem('fyh_portal_{t}_installDismissed','1');" for t in ('tokA', 'tokB', 'tokC'))
            seed += ''.join(f"localStorage.setItem({json.dumps(k)},{json.dumps(v)});" for k, v in (ls or {}).items())
            cp.add_init_script(pre + 'window.__SERVER=' + json.dumps(srvc) + ';' + seed)
            cp.add_init_script(FAKE_PUSH)
            cp.goto(f'http://localhost:{PORT}/plan.html?t={tok}{q}', wait_until='domcontentloaded')
            cp.wait_for_selector('#todayMealsCard, .plan-grid, .view', timeout=8000)
            cp.wait_for_timeout(500)
            return cp
        def reset():  # ίδιο origin = κοινό localStorage ανάμεσα στις σελίδες· καθαρίζουμε ό,τι άφησε το προηγούμενο σενάριο
            J("Object.keys(localStorage).filter(k=>/^fyh_portal_tok|^__p/.test(k)).forEach(k=>localStorage.removeItem(k))")
        calls = lambda cp, name: [c[1] for c in cp.evaluate('window.__SERVER.rpcCalls||[]') if c[0] == name]

        print('2. Ενεργοποίηση')
        cp = link('tokA')
        check(cp.locator('#push-bell').count() == 1 and cp.locator('#push-bell .ti-bell-off').count() == 1, 'γκρι καμπανάκι στην μπάρα')
        card = cp.locator('.push-card')
        check(card.count() == 1 and 'Θες να σου θυμίζω;' in card.inner_text(), 'κάρτα «Θες να σου θυμίζω;» στην Αρχική')
        check(cp.evaluate("document.querySelector('.push-card').compareDocumentPosition(document.getElementById('todayMealsCard')) & 4") > 0, '…πάνω από τα σημερινά γεύματα')
        card.get_by_role('button', name='Ναι, ενεργοποίηση').click(); cp.wait_for_timeout(600)
        sv = calls(cp, 'save_push_sub')
        check(sv and sv[-1]['p_endpoint'] == 'https://push.example.test/ep1' and sv[-1]['p_p256dh'] == 'PUBKEY' and sv[-1]['p_auth'] == 'AUTHKEY', 'save_push_sub: endpoint + κλειδιά')
        check(sv and sv[-1]['p_token'] == 'tokA' and sv[-1]['p_tz'] and sv[-1]['p_prefs'] == {'off': {}, 'from': '08:00', 'to': '21:30'}, f"…token, ζώνη ώρας, προεπιλογές ({sv and sv[-1]['p_tz']})")
        check(cp.evaluate('window.__subOpts') == {'u': True, 'k': 65}, 'subscribe: userVisibleOnly + δημόσιο κλειδί 65 bytes')
        check(cp.evaluate('window.__swUrl') == 'push-sw.js', 'service worker = push-sw.js')
        check(cp.locator('#push-bell.on .ti-bell-ringing').count() == 1, 'πράσινο καμπανάκι')
        check(cp.locator('.push-card').count() == 0, 'η κάρτα έφυγε')
        check(cp.locator('.push-toast').count() == 1, 'μήνυμα «Έτοιμο!»')

        print('3. Ρυθμίσεις')
        cp.locator('#push-bell').click(); cp.wait_for_timeout(200)
        sh = cp.locator('.push-sheet')
        txt = sh.inner_text()
        U = lambda x: ''.join(ch for ch in unicodedata.normalize('NFD', x.upper()) if unicodedata.category(ch) != 'Mn')
        check(all(U(s) in U(txt) for s in ('Υπενθυμίσεις', 'Χρήσιμα', 'Πρόοδος', 'Συμπληρώματα', 'Μέρα προπόνησης', 'Ώρες ησυχίας')), '3 ομάδες + προπόνηση + συμπληρώματα + ώρες ησυχίας')
        check('Νηστεία αύριο' not in txt, 'όχι «Νηστεία αύριο» σε πελάτη χωρίς νηστεία')
        check(sh.locator('input[type=checkbox]:checked').count() == sh.locator('input[type=checkbox]').count() == 9, 'όλα ανοιχτά (9)')
        sh.locator('label.push-row', has_text='Βραδινή υπενθύμιση').click()
        sh.locator('select[data-q=to]').select_option('22:30'); cp.wait_for_timeout(800)
        up = calls(cp, 'update_push_prefs')
        check(up and up[-1]['p_prefs']['off'] == {'evening': True} and up[-1]['p_prefs']['to'] == '22:30' and up[-1]['p_endpoint'] == 'https://push.example.test/ep1', 'update_push_prefs: βραδινή κλειστή, «Όχι μετά τις 22:30»')
        sh.locator('.push-off').click(); cp.wait_for_timeout(500)
        check(calls(cp, 'delete_push_sub') and cp.locator('#push-bell .ti-bell-off').count() == 1, '«Απενεργοποίηση όλων» → delete_push_sub, γκρι καμπανάκι')
        check(cp.locator('.push-card').count() == 0, 'η κάρτα δεν ξαναβγαίνει μετά την απενεργοποίηση')
        cp.locator('#push-bell').click(); cp.wait_for_timeout(200)
        check(cp.locator('.sheet .push-card').count() == 1, 'γκρι καμπανάκι → ξανά η ερώτηση')
        cp.close()

        print('4. Άνοιγμα από ειδοποίηση')
        LSON = {'__perm': 'granted', '__pushSub': '1'}
        cp = link('tokA', '&go=prog&src=push&pl=7', ls=LSON, extra={'rpcData': dict(PUSH_OK, save_push_sub={'ok': True, 'prefs': {'off': {'meals': True}, 'from': '09:00', 'to': '21:30'}, 'paused': True})})
        cp.wait_for_timeout(300)
        sv = calls(cp, 'save_push_sub')
        check(sv and sv[-1]['p_prefs'] is None and sv[-1]['p_token'] == 'tokA', 'ήδη ενεργές: ξαναγράφει τη συσκευή με το τωρινό token, χωρίς να πειράξει τις ρυθμίσεις')
        op = calls(cp, 'push_opened')
        check(op and op[-1]['p_log_id'] == 7 and op[-1]['p_endpoint'] == 'https://push.example.test/ep1', 'push_opened(pl=7)')
        check(cp.evaluate('curTab()') == 'prog', '&go=prog → Πρόοδος')
        cp.locator('#push-bell').click(); cp.wait_for_timeout(200)
        check(cp.locator('.push-paused').count() == 1, 'σε παύση → μήνυμα στις ρυθμίσεις')
        check(cp.locator('label.push-row', has_text='Γεύματα').locator('input').is_checked() is False and cp.locator('select[data-q=from]').input_value() == '09:00', 'ρυθμίσεις από τον server (γεύματα κλειστά, 09:00)')
        cp.close()

        print('5. Οθόνες')
        y1, y2 = dk(1), dk(2)
        cp = link('tokA', '&go=catchup&k=supps', ls=dict(LSON, fyh_portal_tokA_supps=json.dumps({dk(4): {'Βιταμίνη D3': True}})))
        sh = cp.locator('.push-sheet')
        check(sh.count() == 1 and 'Τα συμπληρώματά σου' in sh.inner_text(), '&go=catchup&k=supps → «Τα συμπληρώματά σου»')
        check(sh.locator('.push-day').count() == 4 and 'Σήμερα' in sh.inner_text() and 'Χθες' in sh.inner_text(), '3 χαμένες μέρες + σήμερα')
        check(sh.locator('input[data-m]').count() == 0, 'μόνο συμπληρώματα (όχι γεύματα)')
        sh.locator(f'input[data-d="{y1}"]').check(); sh.locator(f'input[data-d="{y2}"]').check()
        sh.locator('.push-save').click(); cp.wait_for_timeout(1200)
        lg = cp.evaluate("JSON.parse(localStorage.getItem('fyh_portal_tokA_supps')||'{}')")
        check(lg.get(y1) == {'Βιταμίνη D3': True} and lg.get(y2) == {'Βιταμίνη D3': True}, 'αποθηκεύτηκαν χθες + προχθές')
        ss = calls(cp, 'save_supp_checkin')
        check({c['p_date'] for c in ss} >= {y1, y2}, 'save_supp_checkin για τις 2 μέρες')
        cp.close()
        cp = link('tokA', '&go=catchup', ls=LSON)
        check(cp.locator('.push-sheet input[data-m]').count() > 0 and cp.locator('.push-sheet input[data-s]').count() > 0, '&go=catchup (χωρίς k) → γεύματα ΚΑΙ συμπληρώματα')
        cp.locator('.push-sheet input[data-m]').first.check(); cp.locator('.push-save').click(); cp.wait_for_timeout(1200)
        check(calls(cp, 'save_meal_checkin'), 'γεύμα → save_meal_checkin')
        cp.close()
        cp = link('tokA', '&go=workout', ls=LSON); cp.wait_for_timeout(200)
        check(cp.locator('#todayMealsCard.deeplink-hl').count() == 1 and cp.locator('#todayMealsCard .wk-row.push-hl').count() == 1, '&go=workout → κάρτα γευμάτων + φωτισμένη «Προπόνηση»')
        cp.close()
        cp = link('tokB', '&go=tomorrow', ls=LSON)
        check(cp.evaluate('curTab()') == 'plan' and cp.evaluate('curDay') == TOM, '&go=tomorrow → Πλάνο, αυριανή μέρα')
        bn = cp.locator('.push-banner')
        check(bn.count() == 1 and 'Αύριο' in bn.inner_text() and 'Νηστεία' in bn.inner_text(), 'πάνω: «Αύριο, …» + «Νηστεία»')
        cp.locator('.daypills .pill').nth(TI).click(); cp.wait_for_timeout(150)
        check(cp.locator('.push-banner').count() == 0, 'σε άλλη μέρα η ετικέτα φεύγει')
        cp.close()
        cp = link('tokA', '&go=tomorrow', ls=LSON)
        check('Νηστεία' not in cp.locator('.push-banner').inner_text() and 'ετοίμασε' in cp.locator('.push-banner').inner_text(), 'χωρίς νηστεία: «ετοίμασε ό,τι χρειάζεται από απόψε»')
        cp.close()
        reset()
        logs = {dk(i): {'0': True} for i in range(0, 34) if i % 3 != 1}
        cp = link('tokA', '&go=prog', ls=dict(LSON, fyh_portal_tokA_meals=json.dumps(logs)))
        mc = cp.locator('.card', has_text='Οι τελευταίες 30 μέρες')
        n = sum(1 for i in range(30) if i % 3 != 1)
        check(mc.count() == 1 and f'{n}/30' in mc.inner_text() and mc.locator('.push-month span.on').count() == n, f'κάρτα «30 μέρες»: {n}/30')
        cp.close()
        cp = link('tokA', '&go=prog', ls=dict(LSON, fyh_portal_tokA_meals=json.dumps({dk(i): {'0': True} for i in range(0, 10)})))
        check(cp.locator('.card', has_text='Οι τελευταίες 30 μέρες').count() == 0, 'λιγότερο από 4 εβδομάδες ιστορικό → όχι κάρτα')
        cp.close()

        print('6. Όχι τώρα / γλώσσες / συσκευές')
        reset()
        cp = link('tokA')
        cp.locator('.push-card').get_by_role('button', name='Όχι τώρα').click(); cp.wait_for_timeout(300)
        check(cp.locator('.push-card').count() == 0, '«Όχι τώρα» → κρύβεται')
        cp.reload(); cp.wait_for_selector('#todayMealsCard'); cp.wait_for_timeout(500)
        check(cp.locator('.push-card').count() == 0 and cp.locator('#push-bell').count() == 1, '…και μετά από ξαναφόρτωμα (το καμπανάκι μένει)')
        cp.close()
        reset()
        cp = link('tokA', pre='window.__permAnswer="denied";')
        cp.locator('.push-card').get_by_role('button', name='Ναι, ενεργοποίηση').click(); cp.wait_for_timeout(400)
        check('μπλοκαρισμένες' in cp.locator('.push-card .push-msg').inner_text() and not calls(cp, 'save_push_sub'), 'άρνηση άδειας → εξήγηση, τίποτα στον server')
        cp.close()
        reset()
        cp = link('tokA', extra={'rpcData': dict(PUSH_OK, save_push_sub={'ok': False, 'reason': 'not_found'})})
        cp.locator('.push-card').get_by_role('button', name='Ναι, ενεργοποίηση').click(); cp.wait_for_timeout(500)
        check('Δοκίμασε ξανά' in cp.locator('.push-card .push-msg').inner_text() and cp.locator('#push-bell .ti-bell-off').count() == 1 and cp.evaluate('window.__pushSub') is None, 'ο server αρνήθηκε → «δοκίμασε ξανά», η συσκευή ξε-εγγράφεται')
        cp.close()
        cp = link('tokC')
        check('Want me to remind you?' in cp.locator('.push-card').inner_text() and cp.locator('#push-bell[aria-label="Notifications"]').count() == 1, 'αγγλικά')
        cp.close()
        reset()
        cp = link('tokA', pre='window.__noPush=true;')
        check(cp.locator('.push-card').count() == 0 and cp.locator('#push-bell:not([hidden])').count() == 0, 'browser χωρίς ειδοποιήσεις → ούτε κάρτα ούτε καμπανάκι')
        cp.close()
        ios = br.new_context(bypass_csp=True, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', viewport={'width': 390, 'height': 844})
        ios.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
        ip = ios.new_page()
        ip.on('pageerror', lambda e: errors.append('ios: ' + str(e)))
        ip.add_init_script('window.__noPush=true;window.__SERVER=' + json.dumps({'shared': shared, 'rpcData': PUSH_OK}) + ";localStorage.setItem('fyh_portal_tokA_onboardingSeen','1');localStorage.setItem('fyh_portal_tokA_goalHeroSeen','1');localStorage.setItem('fyh_portal_tokA_installDismissed','1');")
        ip.add_init_script(FAKE_PUSH)
        ip.goto(f'http://localhost:{PORT}/plan.html?t=tokA', wait_until='domcontentloaded'); ip.wait_for_selector('#todayMealsCard'); ip.wait_for_timeout(500)
        t = ip.locator('.push-card').inner_text() if ip.locator('.push-card').count() else ''
        check('οθόνη Αφετηρίας' in t and ip.locator('.push-card').get_by_role('button', name='Δες πώς').count() == 1, 'iPhone σε Safari → οδηγίες «οθόνη Αφετηρίας» + «Δες πώς»')
        ip.locator('.push-card').get_by_role('button', name='Δες πώς').click(); ip.wait_for_timeout(200)
        check(ip.locator('.sheet', has_text='Κοινοποίηση').count() >= 1 or ip.locator('.sheet').count() >= 1, '«Δες πώς» → φύλλο οδηγιών')
        hb = ip.evaluate("(()=>{const h=document.querySelector('.hdr-top');return h.scrollWidth<=h.clientWidth+1})()")
        check(hb, 'μπάρα χωράει σε 390px με το καμπανάκι')
        ios.close()

        print('7. push-sw.js')
        sw = (REPO / 'push-sw.js').read_text(encoding='utf-8')
        res = pg.evaluate("""(src)=>{
          const L={}, shown=[], opened=[]; let waited=[];
          const self={addEventListener:(t,f)=>L[t]=f, skipWaiting(){}, clients:{claim(){return Promise.resolve()},
            matchAll:()=>Promise.resolve([]), openWindow:(u)=>{opened.push(u);return Promise.resolve()}},
            registration:{showNotification:(t,o)=>{shown.push([t,o]);return Promise.resolve()}}};
          new Function('self',src)(self);
          L.push({data:{json:()=>({title:'Τα συμπληρώματά σου',body:'Δεν έχεις…',url:'https://x/plan.html?t=tokA&go=catchup',tag:'supps'})},waitUntil:p=>waited.push(p)});
          L.notificationclick({notification:{close(){},data:{url:'https://x/plan.html?t=tokA&go=catchup'}},waitUntil:p=>waited.push(p)});
          return Promise.all(waited).then(()=>({shown,opened}));
        }""", sw)
        check(res['shown'] and res['shown'][0][0] == 'Τα συμπληρώματά σου' and res['shown'][0][1]['icon'] == 'img/push-icon-192.png' and res['shown'][0][1]['tag'] == 'supps', 'push → ειδοποίηση με τίτλο, εικονίδιο, tag')
        check(res['opened'] == ['https://x/plan.html?t=tokA&go=catchup'], 'πάτημα → ανοίγει το link στο σωστό σημείο')
        check((REPO / 'img/push-icon-192.png').exists() and (REPO / 'img/push-badge-96.png').exists(), 'εικονίδια υπάρχουν')
        br.close()
finally:
    srv.terminate()

errs = [e for e in errors if 'favicon' not in e]
check(not errs, 'no console errors' + ('' if not errs else ': ' + ' | '.join(errs[:5])))
print()
print('FAILED: ' + str(len(fails)) if fails else 'ALL PASSED')
sys.exit(1 if fails else 0)
