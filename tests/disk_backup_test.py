"""💾 Backup δίσκου (2026-12-21): υγεία + banner, ανίχνευση αλλαγών.

2a  Banner όταν χαθεί η άδεια του φακέλου / αποτύχει η εγγραφή / το τελευταίο επιτυχημένο
    backup είναι > 2 ημερών· κουμπί με ΕΝΑ κλικ ξαναζητά άδεια και γράφει αμέσως· el + en·
    στο παρασκήνιο ΠΟΤΕ requestPermission (ο browser το αρνείται χωρίς κλικ)· κανένα banner
    όπου δεν έχει συνδεθεί φάκελος· ποτέ backup πριν φορτώσουν τα δεδομένα.
    Η αλλαγή ανιχνεύεται από το ΠΕΡΙΕΧΟΜΕΝΟ, όχι από το μήκος: βάρος 73→74, check-in 3→4.

Ο φάκελος είναι ψεύτικος (in-page FileSystemDirectoryHandle) και το Supabase ψεύτικο —
δεν αγγίζει ποτέ πραγματικά δεδομένα ή αρχεία.
"""
import json, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parent.parent
FAKE = (Path(__file__).parent / 'fake_supabase.js').read_text(encoding='utf-8')
PORT = 8931
BASE = f'http://localhost:{PORT}/Dietologist.html'
U1 = 'user-111'
fails, errors = [], []

def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

def cl(i, name):
    return {'id': i, 'name': name, 'sex': 'F', 'age': 30, 'weight': 65, 'height': 165, 'activity': 'mod', 'goal': 'maintain', 'allergenListsVer': 2}

BLOB = {'clients': [cl('c1', 'Alpha'), cl('c2', 'Beta')], 'customTemplates': [],
        'trackingData': {'plans': [], 'recipes': {}, 'patterns': {}, 'lastUpdated': None},
        'updatedAt': '2026-10-01T00:00:00Z'}

# Ψεύτικος φάκελος: ίδια API με το File System Access (queryPermission/requestPermission/
# getFileHandle/createWritable/values). requestPermission πετυχαίνει ΜΟΝΟ με ενεργό κλικ
# (navigator.userActivation.isActive), όπως ο πραγματικός Chrome.
FAKE_FS = r'''
window.__FS={files:{}, perm:'granted', reqAnswer:'granted', failWrite:false, reqCalls:0, reqNoGesture:0, pickerCalls:0};
window.__mkHandle=function(){ return {
  kind:'directory', name:'bk',
  queryPermission:function(){ return Promise.resolve(__FS.perm); },
  requestPermission:function(){ __FS.reqCalls++;
    if(!(navigator.userActivation && navigator.userActivation.isActive)){ __FS.reqNoGesture++; return Promise.reject(new DOMException('User activation is required','SecurityError')); }
    __FS.perm=__FS.reqAnswer; return Promise.resolve(__FS.perm); },
  getFileHandle:function(name,o){
    if(!(name in __FS.files) && !(o&&o.create)) return Promise.reject(new DOMException('not found','NotFoundError'));
    return Promise.resolve({kind:'file', name:name,
      getFile:function(){ return Promise.resolve(new File([__FS.files[name]||''], name)); },
      createWritable:function(){ var buf=''; return Promise.resolve({
        write:function(c){ if(__FS.failWrite) return Promise.reject(new Error('disk full')); buf+=c; return Promise.resolve(); },
        close:function(){ __FS.files[name]=buf; return Promise.resolve(); } }); } }); },
  values:function(){ var n=Object.keys(__FS.files), i=0; var it={ next:function(){ return Promise.resolve(i<n.length?{done:false,value:{kind:'file',name:n[i++]}}:{done:true}); } };
    it[Symbol.asyncIterator]=function(){ return it; }; return it; }
}; };
window.showDirectoryPicker=function(){ __FS.pickerCalls++; __FS.perm='granted'; return Promise.resolve(__mkHandle()); };
'''

def banner(page):
    return page.evaluate('''(()=>{var b=document.getElementById("disk-backup-banner");
      if(!b||b.style.display==="none") return null; return {kind:b.getAttribute("data-kind"), text:b.innerText};})()''')

def days_ago(n):
    return f'new Date(Date.now()-{n}*86400000).toISOString()'

srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--directory', str(REPO)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try: urllib.request.urlopen(f'http://localhost:{PORT}/', timeout=1); break
        except Exception: time.sleep(0.2)
    with sync_playwright() as p:
        br = p.chromium.launch()

        def open_page(with_picker=True):
            c = br.new_context(bypass_csp=True)
            c.route('**/vendor/supabase-js.min.js*', lambda r: r.fulfill(status=200, content_type='application/javascript', body=FAKE))
            c.route('**/*.supabase.co/**', lambda r: r.abort())
            pg = c.new_page()
            pg.on('pageerror', lambda e: errors.append(str(e)))
            pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            S = {'rows': {U1: {'data': BLOB, 'version': 5}}}
            pg.add_init_script('window.__SERVER=' + json.dumps(S) + ';window.__UID=' + json.dumps(U1) + ';'
                + 'if(!sessionStorage.__seeded){sessionStorage.__seeded=1;localStorage.clear();}' + (FAKE_FS if with_picker else ''))
            pg.goto(BASE, wait_until='domcontentloaded')
            pg.wait_for_function('window.Cloud && Cloud._loaded===true && clients.length===2', timeout=15000)
            pg.wait_for_timeout(800)
            return pg

        page = open_page()
        page.evaluate('_backupDirHandle=__mkHandle();null')

        print('2a-1. Υπάρχει άδεια, κανένα backup ακόμη → ο έλεγχος γράφει μόνος του, κανένα banner')
        page.evaluate('_checkDiskBackupHealth()')
        page.wait_for_function('Object.keys(__FS.files).length===2', timeout=5000)
        page.wait_for_timeout(200)
        names = sorted(page.evaluate('Object.keys(__FS.files)'))
        check(names[0].startswith('Dietologist_Backup_2') and names[1] == 'Dietologist_Backup_latest.json', 'γράφτηκαν latest + ημερήσιο')
        check(page.evaluate('!!localStorage.getItem("fyh_disk_backup_ok_at")'), 'καταγράφηκε η ώρα επιτυχίας')
        check(banner(page) is None, 'κανένα banner όταν όλα πάνε καλά')

        print('2a-2. Τελευταίο επιτυχημένο πριν 3 ημέρες, υπάρχει άδεια → γράφει ξανά, κανένα banner')
        page.evaluate('__FS.files={};localStorage.setItem("fyh_disk_backup_ok_at",' + days_ago(3) + ');_checkDiskBackupHealth()')
        page.wait_for_function('Object.keys(__FS.files).length===2', timeout=5000)
        page.wait_for_timeout(200)
        check(banner(page) is None, 'μπαγιάτικο + άδεια → backup αυτόματα, χωρίς banner')

        print('2a-3. Ο browser έχασε την άδεια → banner (el+en), χωρίς requestPermission στο παρασκήνιο')
        page.evaluate('__FS.perm="prompt";__FS.reqCalls=0;__FS.files={};localStorage.setItem("fyh_disk_backup_ok_at",' + days_ago(15) + ');'
                      'clients[0].name="Alpha2";_lastFileBackupTime=0;saveNow();null')
        page.wait_for_timeout(500)
        b = banner(page)
        check(b is not None and b['kind'] == 'noperm', 'banner «χάθηκε η άδεια» μετά από αλλαγή')
        check(b is not None and 'δεν έχει πια άδεια' in b['text'] and 'no longer has access' in b['text'], 'κείμενο ελληνικά ΚΑΙ αγγλικά')
        check(b is not None and '15 ημέρες' in b['text'] and '15 days ago' in b['text'], 'δείχνει πόσες ημέρες πριν ήταν το τελευταίο')
        check(page.evaluate('__FS.reqCalls') == 0, 'καμία requestPermission χωρίς κλικ')
        check(page.evaluate('Object.keys(__FS.files).length') == 0, 'τίποτα δεν γράφτηκε χωρίς άδεια')
        page.evaluate('_checkDiskBackupHealth()'); page.wait_for_timeout(300)
        check((banner(page) or {}).get('kind') == 'noperm', 'ο περιοδικός έλεγχος κρατά το banner')

        print('2a-4. Ένα κλικ στο κουμπί → άδεια → backup αμέσως → το banner φεύγει')
        page.click('#disk-backup-fix-btn')
        page.wait_for_function('Object.keys(__FS.files).length===2', timeout=5000)
        page.wait_for_timeout(300)
        check(page.evaluate('__FS.reqCalls') == 1 and page.evaluate('__FS.reqNoGesture') == 0, 'requestPermission ΜΙΑ φορά, μέσα σε κλικ')
        check(banner(page) is None, 'banner κρύφτηκε')
        check('Alpha2' in page.evaluate('__FS.files["Dietologist_Backup_latest.json"]'), 'το backup έχει την τελευταία αλλαγή')
        age = page.evaluate('Date.now()-Date.parse(localStorage.getItem("fyh_disk_backup_ok_at"))')
        check(age < 10000, 'η ώρα επιτυχίας ανανεώθηκε')

        print('2a-5. Αρνείται την άδεια στο κλικ → ανοίγει επιλογή φακέλου')
        page.evaluate('__FS.perm="prompt";__FS.reqAnswer="denied";__FS.pickerCalls=0;clients[0].name="Alpha3";_lastFileBackupTime=0;saveNow();null')
        page.wait_for_timeout(400)
        page.click('#disk-backup-fix-btn'); page.wait_for_timeout(600)
        check(page.evaluate('__FS.pickerCalls') == 1, 'άρνηση → «διάλεξε φάκελο»')
        page.wait_for_timeout(400)
        check(banner(page) is None, 'νέος φάκελος → backup → χωρίς banner')

        print('2a-6. Η εγγραφή αποτυγχάνει → banner «απέτυχε» → «Δοκίμασε ξανά» το λύνει')
        page.evaluate('__FS.perm="granted";__FS.failWrite=true;clients[0].name="Alpha4";_lastFileBackupTime=0;saveNow();null')
        page.wait_for_timeout(500)
        b = banner(page)
        check(b is not None and b['kind'] == 'error' and 'απέτυχε' in b['text'] and 'failed' in b['text'], 'banner αποτυχίας el+en')
        page.evaluate('__FS.failWrite=false;null')
        if b is None:            # χωρίς banner δεν υπάρχει κουμπί: μην κρύψεις τους επόμενους ελέγχους
            page.evaluate('_writeFileBackup(true);null')
        else: page.click('#disk-backup-fix-btn')
        page.wait_for_function('(__FS.files["Dietologist_Backup_latest.json"]||"").indexOf("Alpha4")>=0', timeout=5000)
        page.wait_for_timeout(300)
        check(banner(page) is None, 'μετά το «Δοκίμασε ξανά» το banner φεύγει')

        print('2a-10. Αλλαγή με ΙΔΙΟ μήκος (βάρος 73→74, check-in 3→4) → γράφει backup· καμία αλλαγή → δεν γράφει')
        page.evaluate('clients[0].weight=73;_lastFileBackupTime=0;saveNow();null'); page.wait_for_timeout(400)
        LATEST = 'JSON.parse(__FS.files["Dietologist_Backup_latest.json"]||"{}")'
        page.evaluate('__FS.files={};clients[0].weight=74;_lastFileBackupTime=0;saveNow();null'); page.wait_for_timeout(400)
        check(page.evaluate(LATEST + '.clients?.[0].weight') == 74, 'βάρος 73→74 → νέο backup με 74')
        page.evaluate('__FS.files={};_lastFileBackupTime=0;saveNow();null'); page.wait_for_timeout(400)
        check(page.evaluate('Object.keys(__FS.files).length') == 0, 'χωρίς αλλαγή → καμία εγγραφή')
        page.evaluate('Cloud._checkinsLoaded=Cloud._clientLogsLoaded=Cloud._planFeedbackLoaded=true;Cloud._checkinsCache={t1:[{energy:3}]};_lastFileBackupTime=0;_writeFileBackup(false);null'); page.wait_for_timeout(300)
        page.evaluate('__FS.files={};Cloud._checkinsCache={t1:[{energy:4}]};_lastFileBackupTime=0;_writeFileBackup(false);null'); page.wait_for_timeout(300)
        check(page.evaluate(LATEST + '.portalData?.checkins.t1[0].energy') == 4, 'check-in πελάτη 3→4 → νέο backup')
        r = page.evaluate('''(async()=>{clients[0].weight=75;_rollingSnapshot();clients[0].weight=76;_rollingSnapshot();await _snapQueue;
          var s=await _snapIdbGet();return s.slice(-2).map(x=>x.data.clients[0].weight);})()''')
        check(r == [75, 76], f'snapshots: 75 και 76 κρατήθηκαν και τα δύο ({r})')

        print('2a-7. Μπαγιάτικο αλλά τα δεδομένα δεν έχουν φορτώσει → banner, ΠΟΤΕ άδειο backup')
        page.evaluate('__FS.files={};window.__keep=clients;clients=[];localStorage.setItem("fyh_disk_backup_ok_at",' + days_ago(3) + ');_checkDiskBackupHealth()')
        page.wait_for_timeout(400)
        b = banner(page)
        check(b is not None and b['kind'] == 'stale' and '3 ημέρες' in b['text'] and '3 days' in b['text'], 'banner «κανένα backup εδώ και 3 ημέρες»')
        check(page.evaluate('Object.keys(__FS.files).length') == 0, 'δεν γράφτηκε άδειο αρχείο')
        page.click('#disk-backup-fix-btn'); page.wait_for_timeout(400)
        check(page.evaluate('Object.keys(__FS.files).length') == 0, 'ούτε από το κουμπί όσο δεν έχουν φορτώσει')
        page.evaluate('clients=window.__keep;null')

        print('2a-8. «Αργότερα» κρύβει το banner για 4 ώρες')
        page.evaluate('_diskBannerSnoozeUntil=0;_renderDiskBackupBanner()')
        page.click('#disk-backup-later-btn')
        page.evaluate('_renderDiskBackupBanner()')
        check(banner(page) is None, 'κρυμμένο μετά το «Αργότερα»')
        page.evaluate('_diskBannerSnoozeUntil=Date.now()-1;_renderDiskBackupBanner()')
        check((banner(page) or {}).get('kind') == 'stale', 'ξαναεμφανίζεται όταν λήξει')

        print('2a-9. Browser χωρίς συνδεδεμένο φάκελο → ποτέ banner')
        page.evaluate('_backupDirHandle=null;_diskBackupState="unknown";_checkDiskBackupHealth()'); page.wait_for_timeout(200)
        check(banner(page) is None, 'χωρίς φάκελο σε αυτόν τον browser → τίποτα')
        page.context.close()

        page2 = open_page(with_picker=False)
        page2.evaluate('localStorage.setItem("fyh_disk_backup_ok_at",' + days_ago(9) + ');_checkDiskBackupHealth()'); page2.wait_for_timeout(200)
        check(banner(page2) is None, 'browser χωρίς File System Access (κινητό/Firefox) → τίποτα')
        page2.context.close()
        br.close()
finally:
    srv.terminate()

errs = [e for e in errors if 'favicon' not in e]
if errs:
    print('Console/page errors:'); [print('  ' + e[:200]) for e in errs]
print('\nRESULT:', 'FAIL' if fails or errs else 'PASS', f'({len(fails)} failed checks, {len(errs)} errors)')
sys.exit(1 if fails or errs else 0)
