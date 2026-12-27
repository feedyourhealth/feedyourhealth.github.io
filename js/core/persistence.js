// js/core/persistence.js
// State persistence core, extracted from js/app-part1.js (module split wave 4).
// deepClone, safeStorageGet/Set, LOGGER; the debounced save (_doSave/save/saveNow +
// beforeunload flush); the multi-tab write lock (…_tabLockTick + its top-level start);
// rolling snapshots + restoreFromSnapshot/recoverSavedPlansFor; the File System Access
// backup-folder path; the auto-save / portal-poll intervals; exportData.
// Loads after data/* + lib/helpers.js + calc/plan-energy.js, before app-part1.js. Its
// runtime refs to clients/customTemplates/TMPLS/TRACKING_DATA resolve from app-part1.js
// globals by the time anything here is actually called.

function deepClone(obj){
  try {
    return JSON.parse(JSON.stringify(obj));
  } catch(e){
    console.warn('[deepClone] failed, returning safe default:', e && e.message);
    return Array.isArray(obj) ? [] : (obj && typeof obj === 'object' ? {} : null);
  }
}

/* ── Safe Storage Wrappers ────────────────────────────────────────────────────
   Protects against: Safari private mode, quota exceeded, storage disabled
*/
function safeStorageGet(key, defaultVal) {
  try {
    var val = localStorage.getItem(getStorageKey(key));
    return val ? JSON.parse(val) : (defaultVal || null);
  } catch(e) {
    console.warn('⚠️ Storage read failed for key: ' + key, e.message);
    // ✅ PHASE 1: Better error reporting
    if(e.name === 'SyntaxError') {
      console.error('❌ Corrupted data for key: ' + key + '. Clearing and using defaults.');
      try {
        localStorage.removeItem(getStorageKey(key));
      } catch(clearErr) {
        console.error('Could not clear corrupted key', clearErr);
      }
    }
    return defaultVal || null;
  }
}

var _quotaToastShown = false;

// Κλειδιά που δεν διαβάζει πια κανείς και απλώς πιάνουν χώρο στο localStorage:
//   fyh_leads           — η σελίδα «🤝 Leads» αφαιρέθηκε (2026-09-23)
//   cloud_<user>_<key>  — getStorageKey() (app-part4.js) δεν βάζει πια πρόθεμα (cloudUsername πάντα null)
(function _dropDeadStorageKeys(){
  try{
    var dead = /^cloud_.+_(fyh_clients|fyh_custom_tmpls|dietologist_tracking|savedCombos|tipsLibrary|recipeMeta|favoriteMeals)$/;
    Object.keys(localStorage).forEach(function(k){
      if(k === 'fyh_leads' || dead.test(k)) localStorage.removeItem(k);
    });
  }catch(e){}
})();

function safeStorageSet(key, val) {
  try {
    localStorage.setItem(getStorageKey(key), JSON.stringify(val));
    return true;
  } catch(e) {
    console.warn('⚠️ Storage write failed for key: ' + key, e.message);

    // ✅ PHASE 1: QUOTA EXCEEDED HANDLING
    if(e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      // Μία φορά ανά φόρτωση: το autosave των 30" ξαναδοκιμάζει, και το ίδιο μήνυμα κάθε 30"
      // δεν λέει τίποτα καινούριο. Τα δεδομένα συνεχίζουν να ανεβαίνουν στο cloud από τη μνήμη.
      if(!_quotaToastShown){
        _quotaToastShown = true;
        showErrorToast('❌ Ο τοπικός χώρος αποθήκευσης του browser γέμισε.\nΟι αλλαγές συνεχίζουν να αποθηκεύονται στο cloud.');
      }
      console.error('💾 localStorage quota exceeded. Current size:',
        Object.keys(localStorage).reduce(function(sum, key) {
          return sum + (localStorage.getItem(key) || '').length;
        }, 0) + ' bytes');
      return false;
    }

    // Data stays in memory but won't persist — tell the user instead of failing silently
    try { showErrorToast('❌ Η αποθήκευση απέτυχε: ' + (e.message || 'άγνωστο σφάλμα')); } catch(e2){}
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════════
// LOGGER & VALIDATION SYSTEM — Error tracking, warnings, and data validation
// ═══════════════════════════════════════════════════════════════════════════════════

var LOGGER={
  errors:[],
  warnings:[],
  infos:[],

  // Log levels
  ERROR:function(msg,data){
    var entry={timestamp:new Date().toLocaleTimeString(),msg:msg,data:data,type:'ERROR'};
    this.errors.push(entry);
    console.error('[ERROR] '+msg,data||'');
    return entry;
  },

  WARN:function(msg,data){
    var entry={timestamp:new Date().toLocaleTimeString(),msg:msg,data:data,type:'WARN'};
    this.warnings.push(entry);
    console.warn('[WARN] '+msg,data||'');
    return entry;
  },

  INFO:function(msg,data){
    var entry={timestamp:new Date().toLocaleTimeString(),msg:msg,data:data,type:'INFO'};
    this.infos.push(entry);
    console.log('[INFO] '+msg,data||'');
    return entry;
  },

  DEBUG:function(msg,data){
    console.log('[DEBUG] '+msg,data||'');
  },

  // Get audit trail
  getAuditTrail:function(){
    return{
      errors:this.errors.slice(-20),
      warnings:this.warnings.slice(-20),
      infos:this.infos.slice(-20),
      total:{errors:this.errors.length,warnings:this.warnings.length,infos:this.infos.length}
    };
  },

  // Clear logs
  clear:function(){
    this.errors=[];this.warnings=[];this.infos=[];
  },

  // Export logs
  exportLogs:function(){
    return JSON.stringify(this.getAuditTrail(),null,2);
  }
};

// Data integrity check
/* ── Autosave system ──────────────────────────────────────────────────────────
   save()     = debounced 800ms — καλείται σε κάθε αλλαγή, δεν σπαταλά πόρους
   saveNow()  = άμεσα — για import/backup, beforeunload
   Toast "✓ Αποθηκεύτηκε" εμφανίζεται μετά από κάθε αποθήκευση
*/
var _saveTimer=null;
var _lastLocalSaveSig=null; // clients+templates όπως γράφτηκαν τελευταία στο localStorage
function _doSave(){
  // 🔒 CROSS-TAB LOCK: a tab that doesn't hold the edit lock never writes — see the lock
  // system below (_tabLockTick/_isLockOwner). Silently skipping here (instead of e.g.
  // throwing) is deliberate: reads/navigation must keep working in a read-only tab, only
  // persistence is suppressed.
  if(!_isLockOwner){
    console.warn('[LOCK] save skipped — this tab does not hold the edit lock (see cross-tab banner)');
    return;
  }
  // Τίποτα δεν άλλαξε (π.χ. το autosave των 30" χωρίς επεξεργασία) → καμία εγγραφή, κανένα snapshot.
  // Το Cloud.save() καλείται πάντα: κάνει δικό του έλεγχο και πιάνει και combos/tips/στοιχεία επικοινωνίας.
  var sig=null;
  try { sig=JSON.stringify(clients)+'\u0000'+JSON.stringify(customTemplates); } catch(e){}
  if(sig!==null && sig===_lastLocalSaveSig){
    try { if(window.Cloud) window.Cloud.save(); } catch(e){ console.warn('[CLOUD] save hook', e && e.message); }
    return;
  }
  var okClients=safeStorageSet('fyh_clients', clients);
  var okTmpls=safeStorageSet('fyh_custom_tmpls', customTemplates);
  if(okClients && okTmpls) _lastLocalSaveSig=sig;   // αν απέτυχε (π.χ. γεμάτος χώρος) ξαναδοκιμάζει στο επόμενο
  try { _rollingSnapshot(); } catch(e){ console.warn('[BACKUP] snapshot hook', e && e.message); }
  try { _writeFileBackup(false); } catch(e){ console.warn('[BACKUP] file hook', e && e.message); }
  try { if(window.Cloud) window.Cloud.save(); } catch(e){ console.warn('[CLOUD] save hook', e && e.message); }
  if(!okClients || !okTmpls) return; // storage write failed — safeStorageSet already told the user, don't also claim success
  // Βήμα 6: χωρίς δεύτερο «✓ Αποθηκεύτηκε» πάνω δεξιά σε κάθε αλλαγή — την αποθήκευση την επιβεβαιώνει
  // ένα μικρό «✓ Αποθηκεύτηκε» κάτω στη μέση όταν φτάσει στο cloud (#cloud-save-toast, app-part7.js).
}
function save(){
  clearTimeout(_saveTimer);_saveTimer=setTimeout(_doSave,800);
  // ⚠️ IF + «Βάση πλάνου» (diet-panels.js): κάθε αλλαγή τύπου διατροφής/βάσης περνά από εδώ
  try{ if(typeof refreshTmplIfWarn==='function') refreshTmplIfWarn(); }catch(e){}
}
function saveNow(){clearTimeout(_saveTimer);_doSave();}
window.addEventListener('beforeunload',function(){
  saveNow();
  // Cloud.save() (called from _doSave above) only *schedules* a push 1500ms later — that
  // debounce almost never gets to fire before the tab actually tears down, so an edit made
  // right before closing/reloading can silently never reach the cloud (audit finding Ε3).
  // Bypass the debounce (not the serialization) here — _queuePush() sends it immediately if
  // nothing else is in flight, same as calling _pushNow() directly used to, but without racing
  // an already-in-flight push from moments earlier (2026-09-11 fix, see app-part7.js).
  try{ if(window.Cloud && typeof Cloud._queuePush==='function') Cloud._queuePush(); }catch(e){}
});

// ═══════════════════════════════════════════════════════════════════════════════════
// 🔒 CROSS-TAB EDIT LOCK (2026-08-04, audit finding Ε4 — actually fixed, not just flagged)
// Two open tabs on the same device used to both write the whole 'fyh_clients' array with no
// version check — whichever saved last silently erased the other's edits, with only a passive
// warning toast (no actual prevention). Now: exactly ONE tab may hold the "edit lock" at a
// time (tracked via a heartbeat in localStorage, since tabs can't otherwise coordinate). Any
// OTHER tab opened on the same device goes read-only automatically — _doSave() (above) refuses
// to persist anything while _isLockOwner is false — and shows a banner with a manual
// "Ανάλαβε εδώ" override for when the lock-holding tab was actually closed/crashed.
// ═══════════════════════════════════════════════════════════════════════════════════
var TAB_LOCK_KEY='fyh_active_tab_lock';
var TAB_LOCK_TICK_MS=4000;   // heartbeat renewal / stale-lock retry interval
var TAB_LOCK_STALE_MS=9000;  // >2 missed heartbeats ⇒ previous owner tab probably closed/crashed
var _tabId=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
var _isLockOwner=false;

function _readTabLock(){
  try{ var raw=localStorage.getItem(TAB_LOCK_KEY); return raw?JSON.parse(raw):null; }catch(e){ return null; }
}
function _writeTabLock(){
  try{ localStorage.setItem(TAB_LOCK_KEY, JSON.stringify({tabId:_tabId, ts:Date.now()})); }catch(e){}
}
function _releaseTabLockIfOwner(){
  if(!_isLockOwner) return;
  try{
    var lock=_readTabLock();
    if(lock && lock.tabId===_tabId) localStorage.removeItem(TAB_LOCK_KEY);
  }catch(e){}
}

function _showTabLockBanner(){
  var b=document.getElementById('tab-lock-banner');
  if(!b){
    b=document.createElement('div');
    b.id='tab-lock-banner';
    b.style.cssText='position:fixed;top:0;left:0;right:0;z-index:99999;background:#c62828;color:#fff;'
      +'padding:10px 16px;text-align:center;font-size:13px;font-weight:600;display:flex;'
      +'align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;box-shadow:0 2px 8px rgba(0,0,0,.25)';
    b.innerHTML='⚠️ Το Dietologist είναι ήδη ανοιχτό σε άλλη καρτέλα — εδώ είναι ΜΟΝΟ ΓΙΑ ΑΝΑΓΝΩΣΗ, οι αλλαγές ΔΕΝ αποθηκεύονται.'
      +' <button id="tab-lock-takeover-btn" style="background:var(--card-bg);color:#c62828;border:none;border-radius:6px;'
      +'padding:4px 10px;font-weight:700;cursor:pointer">Ανάλαβε εδώ</button>';
    document.body.appendChild(b);
    document.getElementById('tab-lock-takeover-btn').addEventListener('click', function(){
      // ✅ audit fix (2026-08-16): was native confirm() — the only spot in the app not using the
      // styled dialog everyone else uses (showConfirmDialog, app-part2.js), so it ignored dark mode
      // and looked out of place. showConfirmDialog is defined in app-part2.js, loaded before this
      // banner can ever be clicked (user interaction, not parse time), so it's always available here.
      showConfirmDialog('Αν αναλάβεις εδώ, η άλλη καρτέλα θα γίνει read-only. Τυχόν μη αποθηκευμένες αλλαγές εκεί θα χαθούν. Συνέχεια;', function(){
        _writeTabLock();
        _isLockOwner=true;
        _hideTabLockBanner();
      }, {title:'Ανάληψη καρτέλας', confirmLabel:'Ανάλαβε εδώ', icon:'⚠️'});
    });
  }
  b.style.display='flex';
}
function _hideTabLockBanner(){
  var b=document.getElementById('tab-lock-banner');
  if(b) b.style.display='none';
}

function _tabLockTick(){
  var lock=_readTabLock();
  var stale=!lock || (Date.now()-(lock.ts||0))>TAB_LOCK_STALE_MS;
  if(!lock || lock.tabId===_tabId || stale){
    // Free, ours already, or the previous owner went silent long enough to assume gone —
    // claim/renew it.
    _writeTabLock();
    if(!_isLockOwner){ _isLockOwner=true; _hideTabLockBanner(); }
  } else if(_isLockOwner){
    // We thought we were the owner but a fresher heartbeat from a different tab is present
    // (shouldn't normally happen since we renew every tick, but stay safe) — step down.
    _isLockOwner=false;
    _showTabLockBanner();
  } else {
    _showTabLockBanner();
  }
}
_tabLockTick();
setInterval(_tabLockTick, TAB_LOCK_TICK_MS);

// Near-instant reaction when ANOTHER tab explicitly clicks "Ανάλαβε εδώ" (don't wait for the
// next tick) — otherwise a just-preempted tab could still slip in one more save before noticing.
window.addEventListener('storage', function(e){
  if(e.key !== TAB_LOCK_KEY) return;
  var lock=_readTabLock();
  if(lock && lock.tabId!==_tabId && _isLockOwner){
    _isLockOwner=false;
    _showTabLockBanner();
    if(typeof showErrorToast === 'function'){
      showErrorToast('⚠️ Μια άλλη καρτέλα ανέλαβε την επεξεργασία εδώ.\nΑυτή η καρτέλα είναι πλέον μόνο για ανάγνωση.');
    }
  } else if(lock && lock.tabId===_tabId && !_isLockOwner){
    _isLockOwner=true;
    _hideTabLockBanner();
  }
});

window.addEventListener('beforeunload', _releaseTabLockIfOwner);

// ═══════════════════════════════════════════════════════════════════════════════════
// 🛡️ AUTOMATIC BACKUP SYSTEM
// Three layers of protection against data loss (cache-clear / corruption / mistakes):
//   1) Rolling in-app snapshots (instant restore, last 5)
//   2) Silent backups to a real disk folder (survives cache-clear) via File System Access
//   3) One-click restore
// ═══════════════════════════════════════════════════════════════════════════════════

// Canonical backup object shared by every backup path.
function _buildBackupObj(){
  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    clients: clients,
    customTemplates: customTemplates,
    trackingData: (typeof TRACKING_DATA !== 'undefined' ? TRACKING_DATA : null),
    totalClients: (clients ? clients.length : 0),
    // 2026-10-22: όλα τα υπόλοιπα δεδομένα του διαιτολόγου, ώστε ένα αρχείο backup να αρκεί
    // μόνο του για πλήρη επαναφορά (ακόμα κι αν χαθεί το Supabase). Βλ. _applyBackupData.
    savedCombos: (typeof getSavedCombos === 'function' ? getSavedCombos() : safeStorageGet('savedCombos', [])),
    tipsLibrary: (typeof getTipsLibrary === 'function' ? getTipsLibrary() : safeStorageGet('tipsLibrary', [])),
    recipeMeta: (typeof getRecipeMeta === 'function' ? getRecipeMeta() : safeStorageGet('recipeMeta', {})),
    favoriteMeals: (typeof getFavoriteMeals === 'function' ? getFavoriteMeals() : safeStorageGet('favoriteMeals', [])),
    customRecipes: (window.customRecipes || []),
    trainers: safeStorageGet('fyh_trainers', []),
    clinicContact: _currentClinicContact()
  };
}

// 2026-11-22: ό,τι έστειλαν οι πελάτες από τον σύνδεσμο (check-ins, μηνύματα/βάρος, αξιολογήσεις,
// «Αυτό έφαγα», προπονήσεις, «Όχι για μένα», συμπληρώματα) ζει ΜΟΝΟ στο Supabase. Μπαίνει στα αρχεία backup
// (φάκελος + «Εξαγωγή») ως ΑΡΧΕΙΟ ανάγνωσης, ώστε να μη χαθεί αν πάθει κάτι η βάση. Δεν επαναφέρεται
// (_applyBackupData αγνοεί το κλειδί) και δεν μπαίνει στα snapshots (θα τα φούσκωνε). Παίρνει ό,τι είναι
// ήδη φορτωμένο στη μνήμη (ανανεώνεται κάθε 2 λεπτά) — καμία επιπλέον κλήση στη βάση.
// 2026-12-27: ό,τι δεν έχει φορτώσει ποτέ ΛΕΙΠΕΙ από το αντικείμενο (όχι ψεύτικο κενό {}) και γράφεται στο `incomplete`.
function _portalBackupData(){
  var C = window.Cloud, any = false;
  if(!C) return null;
  var o = {
    note: 'Αρχείο δεδομένων από τον σύνδεσμο πελάτη (ανά token). Μόνο για ανάγνωση — δεν επαναφέρεται.',
    savedAt: new Date().toISOString()
  };
  _BACKUP_SOURCES.forEach(function(s){
    if(!s.cache) return;
    var v = C[s.cache];
    if(!v || typeof v !== 'object' || !(C.srcLoaded(s.key) || Object.keys(v).length)) return;
    o[s.key] = v; any = true;
  });
  return any ? o : null;
}
function _buildFileBackupObj(){
  var o = _buildBackupObj();
  var p = _portalBackupData();
  if(p) o.portalData = p;
  var miss = _backupMissing().map(function(s){ return s.key; });
  if(miss.length){
    o.incomplete = miss;
    if(miss.indexOf('customRecipes') >= 0 && !o.customRecipes.length) delete o.customRecipes;
  }
  return o;
}

// Ό,τι πρέπει να έχει φορτώσει ΕΠΙΤΥΧΩΣ πριν γραφτεί κανονικό backup στον δίσκο.
var _BACKUP_SOURCES = [
  { key:'clients',       el:'πελάτες',                  en:'clients' },
  { key:'customRecipes', el:'δικές σου συνταγές',       en:'your own recipes',      load:'_loadCustomRecipes' },
  { key:'checkins',      el:'check-ins πελατών',        en:'client check-ins',      load:'refreshCheckinsCache',     cache:'_checkinsCache' },
  { key:'clientLogs',    el:'μηνύματα/βάρη πελατών',    en:'client notes/weights',  load:'refreshClientLogsCache',   cache:'_clientLogsCache' },
  { key:'planFeedback',  el:'αξιολογήσεις πλάνου',      en:'plan feedback',         load:'refreshPlanFeedbackCache', cache:'_planFeedbackCache' },
  { key:'mealLog',       el:'«Αυτό έφαγα»',             en:'meal log',              load:'refreshMealLogCache',      cache:'_mealLogCache' },
  { key:'workoutLog',    el:'προπονήσεις',              en:'workouts',              load:'refreshWorkoutLogCache',   cache:'_workoutLogCache' },
  { key:'altRejects',    el:'«Όχι για μένα»',           en:'“Not for me” list',     load:'refreshAltRejectCache',    cache:'_altRejCache' },
  { key:'suppLog',       el:'συμπληρώματα που πήραν',   en:'supplement log',        load:'refreshSuppLogCache',      cache:'_suppLogCache' }
];
function _backupMissing(){
  var C = window.Cloud;
  return _BACKUP_SOURCES.filter(function(s){ return !(C && typeof C.srcLoaded === 'function' && C.srcLoaded(s.key)); });
}
// Αποτύπωμα περιεχομένου (cyrb53, 53 bit) + μήκος. Σκέτο μήκος δεν έφτανε: βάρος 73→74 = ίδιο μήκος → κανένα backup.
function _contentHash(v){
  var s = JSON.stringify(v) || '', h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for(var i = 0, ch; i < s.length; i++){
    ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return s.length + '.' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
function _portalDataSignature(){
  var p = _portalBackupData();
  if(!p) return '';
  try { return ':' + [p.checkins, p.clientLogs, p.planFeedback, p.workoutLog, p.mealLog, p.altRejects, p.suppLog].map(_contentHash).join(':'); }
  catch(e){ return ''; }
}

function _currentClinicContact(){
  var C = (window.Cloud && window.Cloud.CLINIC) || {};
  function ls(k){ try { return localStorage.getItem(k) || ''; } catch(e){ return ''; } }
  return { wa: C.wa || ls('fyh-clinic-wa'), tel: C.tel || ls('fyh-clinic-tel'), email: C.email || ls('fyh-clinic-email') };
}

// Lightweight signature to detect real changes (so we don't back up identical data).
function _dataSignature(){
  try {
    return clients.length + ':' + [clients, customTemplates, safeStorageGet('savedCombos', []), safeStorageGet('tipsLibrary', []),
      safeStorageGet('recipeMeta', {}), safeStorageGet('favoriteMeals', []), window.customRecipes || [], safeStorageGet('fyh_trainers', [])].map(_contentHash).join(':');
  }
  catch(e){ return String(Date.now()); }
}

// ── Επαναφορά από αντίγραφο (αρχείο .json, φάκελος backup ή snapshot) ─────────────────
// mode 'replace': ό,τι υπάρχει στο αντίγραφο αντικαθιστά το τρέχον. Κλειδιά που ΔΕΝ υπάρχουν
//   στο αντίγραφο (παλιότερα backups) μένουν όπως είναι — ποτέ δεν σβήνονται.
// mode 'merge': προστίθενται μόνο όσα λείπουν (πελάτες/templates/combos/tips/αγαπημένα ανά id).
// Οι δικές σου συνταγές ζουν σε δικό τους πίνακα στο cloud: και στα δύο modes ανεβαίνουν ΜΟΝΟ
// όσες λείπουν (ίδιο όνομα = υπάρχει ήδη) — ποτέ δεν σβήνεται ή αλλάζει υπάρχουσα.
function _mergeById(base, incoming, keyFn){
  var out = (base || []).slice(), seen = {};
  out.forEach(function(x){ var k = x && keyFn(x); if(k) seen[k] = true; });
  (incoming || []).forEach(function(x){
    var k = x && keyFn(x);
    if(!x || (k && seen[k])) return;
    if(k) seen[k] = true;
    out.push(x);
  });
  return out;
}
function _byId(x){ return x.id; }

function _applyBackupData(d, mode){
  d = d || {};
  var merge = (mode === 'merge');
  var res = { clients: 0, templates: 0, combos: 0, tips: 0, recipesPending: 0 };

  if(Array.isArray(d.clients)){
    clients = merge ? _mergeById(clients, d.clients, _byId) : d.clients;
  }
  if(Array.isArray(d.customTemplates)){
    customTemplates = merge ? _mergeById(customTemplates, d.customTemplates, _byId) : d.customTemplates;
  }
  if(d.trackingData && typeof d.trackingData === 'object' && typeof TRACKING_DATA !== 'undefined'){
    var curEmpty = !TRACKING_DATA || !(TRACKING_DATA.plans || []).length;
    if(!merge || curEmpty){
      TRACKING_DATA = d.trackingData;
      if(typeof saveTrackingData === 'function') saveTrackingData(); else safeStorageSet('dietologist_tracking', TRACKING_DATA);
    }
  }
  if(Array.isArray(d.savedCombos) && typeof setSavedCombos === 'function'){
    setSavedCombos(merge ? mergeSavedComboLists(getSavedCombos(), d.savedCombos) : d.savedCombos);
  }
  if(Array.isArray(d.tipsLibrary) && typeof setTipsLibrary === 'function'){
    // Αν δεν έχουν αποθηκευτεί ποτέ tips εδώ (π.χ. νέος υπολογιστής), το getTipsLibrary() δίνει τα
    // προεπιλεγμένα — αυτά ΔΕΝ ενώνονται με του backup, αλλιώς θα εμφανίζονταν διπλά.
    var tipsSaved = safeStorageGet('tipsLibrary', null) !== null;
    setTipsLibrary((merge && tipsSaved) ? _mergeById(getTipsLibrary(), d.tipsLibrary, _byId) : d.tipsLibrary);
  }
  if(d.recipeMeta && typeof d.recipeMeta === 'object' && typeof saveRecipeMetaAll === 'function'){
    var meta = d.recipeMeta;
    if(merge){
      meta = Object.assign({}, getRecipeMeta());
      Object.keys(d.recipeMeta).forEach(function(k){ if(!(k in meta)) meta[k] = d.recipeMeta[k]; });
    }
    saveRecipeMetaAll(meta);
  }
  if(Array.isArray(d.favoriteMeals) && typeof saveFavoriteMeals === 'function'){
    saveFavoriteMeals(merge ? _mergeById(getFavoriteMeals(), d.favoriteMeals, function(x){ return x.key; }) : d.favoriteMeals);
  }
  if(Array.isArray(d.trainers)){
    safeStorageSet('fyh_trainers', merge ? _mergeById(safeStorageGet('fyh_trainers', []), d.trainers, _byId) : d.trainers);
  }
  if(d.clinicContact && typeof d.clinicContact === 'object'){
    var cur = _currentClinicContact();
    ['wa','tel','email'].forEach(function(k){
      var v = d.clinicContact[k] || '';
      if(!v || (merge && cur[k])) return;           // merge: κρατάμε ό,τι έχει ήδη συμπληρωθεί
      try { localStorage.setItem('fyh-clinic-' + k, v); } catch(e){}
      if(window.Cloud && window.Cloud.CLINIC) window.Cloud.CLINIC[k] = v;
    });
  }
  if(Array.isArray(d.customRecipes) && d.customRecipes.length && window.Cloud && typeof window.Cloud.saveCustomRecipe === 'function'){
    var have = {};
    (window.customRecipes || []).forEach(function(r){ if(r && r.name) have[String(r.name).trim().toLowerCase()] = true; });
    var missing = d.customRecipes.filter(function(r){
      var k = r && r.name && String(r.name).trim().toLowerCase();
      if(!k || have[k]) return false;
      have[k] = true;
      return true;
    });
    res.recipesPending = missing.length;
    // Σειριακά, για να μη γίνουν διπλο-εισαγωγές αν πατηθεί δεύτερη φορά πριν τελειώσει.
    missing.reduce(function(p, r){
      return p.then(function(){ return window.Cloud.saveCustomRecipe(r); });
    }, Promise.resolve()).then(function(){
      if(missing.length && typeof showSuccessToast === 'function') showSuccessToast('✅ Επαναφέρθηκαν ' + missing.length + ' δικές σου συνταγές.');
    });
  }

  res.clients = clients.length;
  res.templates = customTemplates.length;
  res.combos = (typeof getSavedCombos === 'function') ? getSavedCombos().length : 0;
  res.tips = (typeof getTipsLibrary === 'function') ? getTipsLibrary().length : 0;
  return res;
}

function _backupRestoreSummary(r){
  return r.clients + ' πελάτες, ' + r.templates + ' templates, ' + r.combos + ' συνδυασμοί, ' + r.tips + ' tips'
    + (r.recipesPending ? ', ' + r.recipesPending + ' συνταγές ανεβαίνουν' : '');
}

// ── Layer 1: Rolling in-app snapshots ──────────────────────────────────────────────
// 2026-10-15: τα snapshots ζουν πλέον στο IndexedDB, όχι στο localStorage. Κάθε snapshot είναι
// ένα πλήρες αντίγραφο (πελάτες+templates+tracking ≈ 2,4 MB σε πραγματικό λογαριασμό) και το
// localStorage έχει όριο ~5 MB για όλο το site: χωρούσε μόνο 1 snapshot και αυτό έτρωγε τον χώρο
// του ίδιου του fyh_clients → «Χώρος αποθήκευσης ανεπαρκής» σε κάθε autosave. Το IndexedDB έχει
// όριο εκατοντάδων MB. Αν δεν είναι διαθέσιμο (π.χ. ιδιωτική περιήγηση σε παλιό Safari) πέφτουμε
// πίσω στο localStorage όπως πριν. Όλες οι πράξεις περνούν από μία ουρά (_snapQueue) ώστε η
// μεταφορά των παλιών snapshots να ολοκληρώνεται πριν από οποιαδήποτε νέα εγγραφή/ανάγνωση.
var _BACKUP_SNAP_KEY = 'fyh_snapshots';
var _BACKUP_SNAP_MAX = 5;
var _SNAP_DB = 'fyh_snapshots_db';
var _lastSnapSig = null;
var _snapQueue = Promise.resolve();

function _snapEnqueue(fn){
  _snapQueue = _snapQueue.then(fn).catch(function(e){ console.warn('[BACKUP] snapshot queue', e && e.message); });
  return _snapQueue;
}

function _snapDbOpen(){
  return new Promise(function(resolve, reject){
    try{
      if(typeof indexedDB === 'undefined' || !indexedDB){ reject(new Error('no indexedDB')); return; }
      var req = indexedDB.open(_SNAP_DB, 1);
      req.onupgradeneeded = function(){ req.result.createObjectStore('s'); };
      req.onsuccess = function(){ resolve(req.result); };
      req.onerror = function(){ reject(req.error || new Error('indexedDB open failed')); };
      req.onblocked = function(){ reject(new Error('indexedDB open blocked')); };
    }catch(e){ reject(e); }
  });
}

function _snapIdbGet(){
  return _snapDbOpen().then(function(db){
    return new Promise(function(resolve, reject){
      var g = db.transaction('s','readonly').objectStore('s').get('snaps');
      g.onsuccess = function(){ db.close(); resolve(Array.isArray(g.result) ? g.result : []); };
      g.onerror = function(){ db.close(); reject(g.error); };
    });
  });
}

function _snapIdbPut(snaps){
  return _snapDbOpen().then(function(db){
    return new Promise(function(resolve, reject){
      var tx = db.transaction('s','readwrite');
      tx.objectStore('s').put(snaps, 'snaps');
      tx.oncomplete = function(){ db.close(); resolve(); };
      tx.onerror = tx.onabort = function(){ db.close(); reject(tx.error || new Error('indexedDB write failed')); };
    });
  });
}

function _snapLegacyGet(){
  try { return JSON.parse(localStorage.getItem(_BACKUP_SNAP_KEY)) || []; } catch(e){ return []; }
}

// Παλιός τρόπος (localStorage) — μόνο όταν το IndexedDB δεν λειτουργεί.
function _snapLegacyPut(snaps){
  snaps = snaps.slice();
  while(snaps.length){
    try { localStorage.setItem(_BACKUP_SNAP_KEY, JSON.stringify(snaps)); return; }
    catch(e){ snaps.shift(); }
  }
}

// Διαβάζει τα snapshots (παλιότερο πρώτο). cb(snaps)
function _snapRead(cb){
  _snapEnqueue(function(){
    return _snapIdbGet().then(function(s){ cb(s); }, function(){ cb(_snapLegacyGet()); });
  });
}

// Μία φορά ανά φόρτωση: όσα snapshots έχουν μείνει στο localStorage περνούν στο IndexedDB.
// Το παλιό κλειδί σβήνεται ΜΟΝΟ αφού το IndexedDB ξαναδιαβαστεί και περιέχει κάθε ένα από αυτά.
function _migrateLegacySnapshots(){
  _snapEnqueue(function(){
    var legacy = _snapLegacyGet();
    if(!legacy.length) return;
    return _snapIdbGet().then(function(existing){
      var seen = {};
      existing.forEach(function(s){ seen[s.ts] = true; });
      var merged = legacy.filter(function(s){ return s && !seen[s.ts]; }).concat(existing);
      merged.sort(function(a,b){ return String(a.ts).localeCompare(String(b.ts)); });
      while(merged.length > _BACKUP_SNAP_MAX) merged.shift();
      return _snapIdbPut(merged).then(_snapIdbGet).then(function(check){
        var have = {};
        check.forEach(function(s){ have[s.ts] = true; });
        var keptAll = merged.every(function(s){ return have[s.ts]; });
        if(!keptAll){ console.warn('[BACKUP] snapshot migration not verified — legacy copy kept'); return; }
        try { localStorage.removeItem(_BACKUP_SNAP_KEY); } catch(e){}
        console.log('[BACKUP] ' + legacy.length + ' snapshot(s) moved from localStorage to IndexedDB');
      });
    }, function(e){ console.warn('[BACKUP] IndexedDB unavailable — snapshots stay in localStorage', e && e.message); });
  });
}
_migrateLegacySnapshots();

// Σβήνει όλα τα snapshots αυτού του browser (αλλαγή λογαριασμού — βλ. Cloud._wipeLocalCache).
function _clearAllSnapshots(){
  _lastSnapSig = null;
  try { localStorage.removeItem(_BACKUP_SNAP_KEY); } catch(e){}
  _snapEnqueue(function(){ return _snapIdbPut([]).catch(function(){}); });
}

function _rollingSnapshot(){
  try {
    var sig = _dataSignature();
    if(sig === _lastSnapSig) return;             // nothing changed since last snapshot
    if(!clients || clients.length === 0) return; // never overwrite good snapshots with empty data
    // Το αντίγραφο παίρνεται ΤΩΡΑ (σύγχρονα): π.χ. το _resolveLoadConflict αμέσως μετά αντικαθιστά
    // τα clients με του cloud, οπότε η async εγγραφή δεν πρέπει να διαβάσει την τρέχουσα κατάσταση.
    var entry = { ts: new Date().toISOString(), count: clients.length, sig: sig, data: deepClone(_buildBackupObj()) };
    _lastSnapSig = sig;
    _snapEnqueue(function(){
      return _snapIdbGet().then(function(snaps){
        snaps.push(entry);
        while(snaps.length > _BACKUP_SNAP_MAX) snaps.shift();
        // Αν δεν χωράει (πολύ απίθανο στο IndexedDB), πετάμε το παλιότερο και ξαναδοκιμάζουμε.
        function attempt(){
          return _snapIdbPut(snaps).catch(function(e){
            if(snaps.length > 1){ snaps.shift(); return attempt(); }
            throw e;
          });
        }
        return attempt();
      }, function(){
        var snaps = _snapLegacyGet();
        snaps.push(entry);
        while(snaps.length > _BACKUP_SNAP_MAX) snaps.shift();
        _snapLegacyPut(snaps);
      });
    });
  } catch(e){ console.warn('[BACKUP] snapshot failed', e && e.message); }
}

function restoreFromSnapshot(){
  _snapRead(_restoreFromSnapshotList);
}
function _restoreFromSnapshotList(snaps){
  if(!snaps.length){ showErrorToast('Δεν υπάρχουν διαθέσιμα snapshots ακόμη.\nΘα δημιουργηθούν αυτόματα καθώς δουλεύετε.'); return; }
  var rev = snaps.slice().reverse(); // newest first

  // ⚠️ "Αντικατάσταση ΟΛΩΝ των δεδομένων" — same confirm step as before, unchanged.
  function confirmAndRestore(chosen){
    showConfirmDialog('⚠️ Θα αντικατασταθούν ΟΛΑ τα τρέχοντα δεδομένα με το snapshot της '
        + new Date(chosen.ts).toLocaleString('el-GR') + ' (' + chosen.count + ' πελάτες).\n\nΣυνέχεια;', function(){
      var d = chosen.data || {};
      if(!Array.isArray(d.clients)) d.clients = [];
      if(!Array.isArray(d.customTemplates)) d.customTemplates = [];
      var r = _applyBackupData(d, 'replace');
      _doSave();
      curId = null;
      if(typeof renderSB === 'function') renderSB();
      if(typeof renderMain === 'function') renderMain();
      showSuccessToast('✅ Επαναφορά ολοκληρώθηκε: ' + _backupRestoreSummary(r) + '.');
    }, {confirmLabel:'Αντικατάσταση'});
  }

  // Button-per-snapshot chooser (was a "type the number" prompt — error-prone for a
  // destructive action). One click per snapshot, date/time + client count as the label.
  var old = document.getElementById('snapshot-restore-overlay');
  if(old) old.remove();
  var ov = document.createElement('div');
  ov.id = 'snapshot-restore-overlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:100000;display:flex;align-items:center;justify-content:center;padding:18px';
  ov.onclick = function(e){ if(e.target === ov) ov.remove(); };
  var box = document.createElement('div');
  box.style.cssText = 'background:#fff;border-radius:14px;max-width:420px;width:100%;padding:22px;box-shadow:0 10px 40px rgba(0,0,0,.25);max-height:92vh;overflow:auto';
  var h = '<div style="display:flex;align-items:center;gap:10px;margin-bottom:6px"><span style="font-size:22px">↩️</span>'
    + '<div style="font-size:17px;font-weight:700;color:#014545">Επαναφορά από snapshot</div></div>'
    + '<div style="font-size:12.5px;color:#5a8a82;margin-bottom:14px">Διάλεξε ποιο αντίγραφο θα φορτωθεί. Θα ζητηθεί επιβεβαίωση πριν αντικατασταθούν τα τρέχοντα δεδομένα.</div>';
  rev.forEach(function(s, i){
    h += '<button type="button" data-i="' + i + '" style="display:block;width:100%;text-align:left;margin-bottom:8px;padding:10px 12px;'
      + 'background:#f4f8f6;border:1px solid #c5ddd8;border-radius:10px;cursor:pointer;font-family:inherit;font-size:13px;color:#014545">'
      + '<b>' + esc(new Date(s.ts).toLocaleString('el-GR')) + '</b>'
      + (i === 0 ? ' <span style="color:#5a8a82;font-weight:400">(πιο πρόσφατο)</span>' : '')
      + '<br><span style="font-size:12px;color:#5a8a82">' + (s.count || 0) + ' πελάτες</span></button>';
  });
  h += '<div style="text-align:right;margin-top:10px"><button type="button" id="snapshot-restore-cancel" class="btn" '
    + 'style="background:#eee;color:#555;border:none;border-radius:6px;padding:8px 14px;cursor:pointer">Άκυρο</button></div>';
  box.innerHTML = h;
  ov.appendChild(box);
  document.body.appendChild(ov);
  box.querySelector('#snapshot-restore-cancel').onclick = function(){ ov.remove(); };
  box.querySelectorAll('button[data-i]').forEach(function(b){
    b.onclick = function(){
      var chosen = rev[parseInt(b.getAttribute('data-i'), 10)];
      ov.remove();
      if(chosen) confirmAndRestore(chosen);
    };
  });
}

// ── Επαναφορά από αρχείο δίσκου (Layer 2) ────────────────────────────────────────────
// Το "↩️ Επαναφορά (snapshot)" πάνω σκύβει μόνο στα τελευταία _BACKUP_SNAP_MAX (5)
// αλλαγές αυτής της καρτέλας — σε μια ενεργή μέρα δουλειάς μπορεί να καλύπτουν μόλις
// λίγα λεπτά. Ο φάκελος δίσκου (chooseBackupFolder()) όμως κρατάει ΕΝΑ αρχείο ΑΝΑ ΜΕΡΑ
// για πολλές εβδομάδες πίσω — real ιστορικό βάθος, αλλά μέχρι τώρα δεν υπήρχε κουμπί να
// το χρησιμοποιήσει κανείς χωρίς να ανοίξει τα .json με το χέρι. Ίδιο UX μοτίβο με το
// restoreFromSnapshot() (κουμπί-ανά-ημερομηνία, ίδιο confirm βήμα), διαβάζει όμως από
// τον ήδη-εξουσιοδοτημένο _backupDirHandle αντί από localStorage.
function restoreFromDiskBackup(){
  if(!backupFolderSupported()){
    showErrorToast('Ο browser σας δεν υποστηρίζει αυτόματο backup σε φάκελο.\n\nΧρησιμοποιήστε Chrome/Edge.');
    return;
  }
  if(!_backupDirHandle){
    showErrorToast('Δεν έχεις συνδέσει φάκελο αυτόματου backup ακόμη.\n\nΠάτα πρώτα «📂 Αυτόματο backup σε φάκελο».');
    return;
  }
  _ensureDirPermission(function(granted){
    if(!granted){ showErrorToast('Δεν δόθηκε πρόσβαση στον φάκελο backup.'); return; }
    _listDiskBackupNames(function(names){
      if(!names.length){ showErrorToast('Δεν βρέθηκαν ημερήσια αρχεία backup στον φάκελο ακόμη.'); return; }
      _showDiskBackupChooser(names);
    });
  });
}

// Απαριθμεί "Dietologist_Backup_YYYY-MM-DD.json" (αγνοεί το "_latest" — δεν είναι ξεχωριστή
// ημέρα), πιο πρόσφατο πρώτα. directoryHandle.values() είναι async iterator — οδηγείται
// χειροκίνητα με .then() (ίδιο idiom με τα υπόλοιπα helpers εδώ), όχι με for-await, ώστε να
// μη χρειάζεται async function σε ένα αρχείο αλλιώς καθαρά ES5.
function _listDiskBackupNames(cb){
  var names=[];
  try{
    var it=_backupDirHandle.values();
    (function step(){
      it.next().then(function(res){
        if(res.done){ names.sort().reverse(); cb(names); return; }
        var entry=res.value;
        if(entry.kind==='file' && /^Dietologist_Backup_\d{4}-\d{2}-\d{2}\.json$/.test(entry.name)) names.push(entry.name);
        step();
      }).catch(function(e){ console.warn('[BACKUP] list disk', e && e.message); names.sort().reverse(); cb(names); });
    })();
  }catch(e){ console.warn('[BACKUP] list disk', e && e.message); cb(names); }
}

function _showDiskBackupChooser(names){
  var old=document.getElementById('disk-backup-restore-overlay');
  if(old) old.remove();
  var ov=document.createElement('div');
  ov.id='disk-backup-restore-overlay';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:100000;display:flex;align-items:center;justify-content:center;padding:18px';
  ov.onclick=function(e){ if(e.target===ov) ov.remove(); };
  var box=document.createElement('div');
  box.style.cssText='background:#fff;border-radius:14px;max-width:420px;width:100%;padding:22px;box-shadow:0 10px 40px rgba(0,0,0,.25);max-height:92vh;overflow:auto';
  var h='<div style="display:flex;align-items:center;gap:10px;margin-bottom:6px"><span style="font-size:22px">📂</span>'
    +'<div style="font-size:17px;font-weight:700;color:#014545">Επαναφορά από αρχείο δίσκου</div></div>'
    +'<div style="font-size:12.5px;color:#5a8a82;margin-bottom:14px">Ημερήσια αντίγραφα από τον φάκελο backup. Διάλεξε ημερομηνία — θα ζητηθεί επιβεβαίωση πριν αντικατασταθούν τα τρέχοντα δεδομένα.</div>';
  names.forEach(function(name, i){
    var m=name.match(/(\d{4}-\d{2}-\d{2})/);
    h+='<button type="button" data-name="'+name+'" style="display:block;width:100%;text-align:left;margin-bottom:8px;padding:10px 12px;'
      +'background:#f4f8f6;border:1px solid #c5ddd8;border-radius:10px;cursor:pointer;font-family:inherit;font-size:13px;color:#014545">'
      +'<b>'+esc(m?m[1]:name)+'</b>'+(i===0?' <span style="color:#5a8a82;font-weight:400">(πιο πρόσφατο)</span>':'')+'</button>';
  });
  h+='<div style="text-align:right;margin-top:10px"><button type="button" id="disk-backup-restore-cancel" class="btn" '
    +'style="background:#eee;color:#555;border:none;border-radius:6px;padding:8px 14px;cursor:pointer">Άκυρο</button></div>';
  box.innerHTML=h;
  ov.appendChild(box);
  document.body.appendChild(ov);
  box.querySelector('#disk-backup-restore-cancel').onclick=function(){ ov.remove(); };
  box.querySelectorAll('button[data-name]').forEach(function(b){
    b.onclick=function(){
      var name=b.getAttribute('data-name');
      ov.remove();
      _confirmAndRestoreFromDisk(name);
    };
  });
}

function _confirmAndRestoreFromDisk(name){
  var m=name.match(/(\d{4}-\d{2}-\d{2})/);
  var dateLabel=m?m[1]:name;
  showConfirmDialog('⚠️ Θα διαβαστεί το αντίγραφο της '+esc(dateLabel)+' και θα αντικαταστήσει ΟΛΑ τα τρέχοντα δεδομένα.\n\nΣυνέχεια;', function(){
    _backupDirHandle.getFileHandle(name).then(function(fh){ return fh.getFile(); }).then(function(file){ return file.text(); }).then(function(text){
      var d;
      try{ d=JSON.parse(text); }catch(e){ showErrorToast('❌ Το αρχείο backup είναι κατεστραμμένο/μη αναγνώσιμο.'); return; }
      if(!Array.isArray(d.clients)) d.clients=[];
      if(!Array.isArray(d.customTemplates)) d.customTemplates=[];
      var r=_applyBackupData(d, 'replace');
      _doSave();
      curId=null;
      if(typeof renderSB==='function') renderSB();
      if(typeof renderMain==='function') renderMain();
      showSuccessToast('✅ Επαναφορά ολοκληρώθηκε από '+esc(dateLabel)+': '+_backupRestoreSummary(r)+'.');
    }).catch(function(e){ console.error('[BACKUP] restore disk', e); showErrorToast('❌ Αποτυχία ανάγνωσης: '+(e&&e.message||'άγνωστο σφάλμα')); });
  }, {confirmLabel:'Αντικατάσταση'});
}

// Στοχευμένη ανάκτηση: ψάχνει ΜΟΝΟ τα savedPlans ενός πελάτη μέσα στα τοπικά snapshots
// και τα προσθέτει πίσω, χωρίς να πειράξει κανέναν άλλο πελάτη ή δεδομένο (σε αντίθεση
// με το restoreFromSnapshot() που αντικαθιστά τα πάντα).
function recoverSavedPlansFor(clientId){
  _snapRead(function(snaps){ _recoverSavedPlansFrom(clientId, snaps); });
}
function _recoverSavedPlansFrom(clientId, snaps){
  if(!snaps.length){ showErrorToast('Δεν βρέθηκαν τοπικά snapshots σε αυτόν τον υπολογιστή/browser.'); return; }
  var rev=snaps.slice().reverse(); // πιο πρόσφατο πρώτα
  var found=null;
  for(var i=0;i<rev.length;i++){
    var snapClients=(rev[i].data&&rev[i].data.clients)||[];
    var sc=null;
    for(var j=0;j<snapClients.length;j++){ if(snapClients[j].id===clientId){ sc=snapClients[j]; break; } }
    if(sc && sc.savedPlans && sc.savedPlans.length){ found={snap:rev[i],client:sc}; break; }
  }
  if(!found){ showErrorToast('Ελέγχθηκαν '+snaps.length+' τοπικά snapshots — κανένα δεν έχει αποθηκευμένα πλάνα για αυτόν τον πελάτη.'); return; }
  var c=getC();
  if(!c||c.id!==clientId){ showErrorToast('Σφάλμα: δεν βρέθηκε ο τρέχων πελάτης.'); return; }
  var existing=c.savedPlans||[];
  var existingIds={}; existing.forEach(function(p){existingIds[p.id]=true;});
  var toAdd=found.client.savedPlans.filter(function(p){return !existingIds[p.id];});
  if(!toAdd.length){ showErrorToast('Βρέθηκε snapshot της '+new Date(found.snap.ts).toLocaleString('el-GR')+', αλλά δεν έχει επιπλέον πλάνα από όσα ήδη υπάρχουν.'); return; }
  showConfirmDialog('Βρέθηκαν '+toAdd.length+' αποθηκευμένα πλάνα σε τοπικό snapshot της '+new Date(found.snap.ts).toLocaleString('el-GR')+' που λείπουν τώρα από τον πελάτη.\n\nΝα προστεθούν πίσω (δεν πειράζεται τίποτα άλλο σε κανέναν πελάτη);', function(){
    c.savedPlans=existing.concat(toAdd).sort(function(a,b){return (a.number||0)-(b.number||0);});
    save();
    var s4=document.getElementById('s4'); if(s4) s4.innerHTML=buildPlanHistoryHtml(c);
    showSuccessToast('✅ Επαναφέρθηκαν '+toAdd.length+' πλάνα από το snapshot της '+new Date(found.snap.ts).toLocaleString('el-GR')+'.');
  }, {confirmLabel:'Προσθήκη'});
}

// ── Layer 2: Silent backups to a real disk folder (File System Access API) ──────────
var _backupDirHandle = null;
var _BACKUP_DIR_DB = 'fyh_backup_db';
var _lastFileBackupSig = null;
var _lastFileBackupTime = 0;

function backupFolderSupported(){ return typeof window.showDirectoryPicker === 'function'; }

// Tiny IndexedDB helpers to remember the chosen folder across reloads.
function _idbGet(cb){
  try{
    var req = indexedDB.open(_BACKUP_DIR_DB, 1);
    req.onupgradeneeded = function(){ req.result.createObjectStore('h'); };
    req.onsuccess = function(){
      try{
        var tx = req.result.transaction('h','readonly');
        var g = tx.objectStore('h').get('dir');
        g.onsuccess = function(){ cb(g.result || null); };
        g.onerror = function(){ cb(null); };
      }catch(e){ cb(null); }
    };
    req.onerror = function(){ cb(null); };
  }catch(e){ cb(null); }
}
function _idbSet(val){
  try{
    var req = indexedDB.open(_BACKUP_DIR_DB, 1);
    req.onupgradeneeded = function(){ req.result.createObjectStore('h'); };
    req.onsuccess = function(){
      try{ req.result.transaction('h','readwrite').objectStore('h').put(val, 'dir'); }catch(e){}
    };
  }catch(e){}
}

function chooseBackupFolder(){
  if(!backupFolderSupported()){
    showErrorToast('Ο browser σας δεν υποστηρίζει αυτόματο backup σε φάκελο.\n\n'
      + 'Χρησιμοποιήστε «Αντίγραφο ασφαλείας (.json)» χειροκίνητα, ή ανοίξτε την εφαρμογή σε Chrome/Edge.');
    return;
  }
  window.showDirectoryPicker({ mode:'readwrite' }).then(function(handle){
    _backupDirHandle = handle;
    _idbSet(handle);
    _writeFileBackup(true);
    showSuccessToast('✅ Συνδέθηκε φάκελος backup.\n\nΑπό εδώ και πέρα αποθηκεύεται αυτόματα αντίγραφο σε κάθε αλλαγή '
      + '(Dietologist_Backup_latest.json + ημερήσιο αρχείο).');
  }).catch(function(e){ if(e && e.name !== 'AbortError') console.warn('[BACKUP] folder pick', e && e.message); });
}

function _ensureDirPermission(cb){
  if(!_backupDirHandle){ cb(false); return; }
  try{
    _backupDirHandle.queryPermission({ mode:'readwrite' }).then(function(p){
      if(p === 'granted'){ cb(true); return; }
      _backupDirHandle.requestPermission({ mode:'readwrite' })
        .then(function(p2){ cb(p2 === 'granted'); })
        .catch(function(){ cb(false); });
    }).catch(function(){ cb(false); });
  }catch(e){ cb(false); }
}

// Επιστρέφει Promise<boolean>: true μόνο αν το αρχείο γράφτηκε ΚΑΙ έκλεισε (close) χωρίς σφάλμα.
function _writeToDir(name, content){
  try{
    return _backupDirHandle.getFileHandle(name, { create:true })
      .then(function(fh){ return fh.createWritable(); })
      .then(function(w){ return w.write(content).then(function(){ return w.close(); }); })
      .then(function(){ return true; })
      .catch(function(e){ console.warn('[BACKUP] write ' + name, e && e.message); return false; });
  }catch(e){ console.warn('[BACKUP] write ' + name, e && e.message); return Promise.resolve(false); }
}

// Χωρίς κλικ του χρήστη ο browser ΔΕΝ επιτρέπει requestPermission() — παλιά το αυτόματο
// backup το καλούσε από το autosave, αποτύγχανε και σταματούσε σιωπηλά (κενό 23/11→08/12).
// Τώρα: στο παρασκήνιο μόνο queryPermission· αν δεν υπάρχει άδεια → banner με κουμπί (κλικ).
function _queryDirPermission(cb){
  if(!_backupDirHandle){ cb(false); return; }
  try{
    _backupDirHandle.queryPermission({ mode:'readwrite' })
      .then(function(p){ cb(p === 'granted'); })
      .catch(function(){ cb(false); });
  }catch(e){ cb(false); }
}

// ── 💾 Ποτέ ελλιπές αρχείο στη θέση του κανονικού (2026-12-27) ─────────────────────────
// Το backup της 27/12 γράφτηκε μόλις ήρθαν τα check-ins, πριν από το «Αυτό έφαγα» και τις δικές του συνταγές.
// Τώρα: λείπει κάτι → το περιμένουμε/ζητάμε, μία νέα προσπάθεια, και αν αποτύχει ξανά γράφεται ΧΩΡΙΣΤΟ
// αρχείο «ΕΛΛΙΠΕΣ» (ένα ανά περιστατικό). Ημερήσιο + latest μένουν άθικτα, δεν μετρά ως επιτυχία, banner λέει
// τι λείπει. Ξαναδοκιμάζει κάθε 2 λεπτά· μόλις φορτώσουν όλα → πλήρες backup.
var _BK_MS = { retry:5000, again:120000, timeout:45000 };
var _bkRun = null;             // όσοι περιμένουν το τρέχον φόρτωμα (done callbacks)
var _bkAgainT = null;          // επόμενη προσπάθεια μετά από ελλιπές
var _bkIncompleteName = null, _bkIncompleteSig = null, _bkMissingShown = [];

function _backupLoadSource(s){
  var C = window.Cloud;
  return new Promise(function(resolve){
    var p = C._srcBusy[s.key];
    if(!p){ try{ p = s.load ? C[s.load]() : C._retryLoadNow(); }catch(e){ console.warn('[BACKUP] load ' + s.key, e && e.message); } }
    var t = setTimeout(function(){
      // Κρέμασε: την επόμενη φορά νέο αίτημα. ΟΧΙ για τους πελάτες — δύο παράλληλα Cloud.load() θα μπορούσαν
      // να εφαρμόσουν παλιά απάντηση πάνω σε νεότερες αλλαγές· εκεί ξαναδοκιμάζει το ίδιο το Cloud.
      if(s.load && C._srcBusy[s.key] === p) delete C._srcBusy[s.key];
      resolve();
    }, _BK_MS.timeout);
    var end = function(){ clearTimeout(t); resolve(); };
    Promise.resolve(p).then(end, end);
  });
}
// Πρώτα οι πελάτες (από αυτούς βγαίνουν τα tokens), μετά ό,τι λείπει ακόμα.
function _backupLoadMissing(){
  var cl = _backupMissing().filter(function(s){ return s.key === 'clients'; });
  return Promise.all(cl.map(_backupLoadSource)).then(function(){
    return Promise.all(_backupMissing().filter(function(s){ return s.key !== 'clients'; }).map(_backupLoadSource));
  });
}
function _backupLoadThenWrite(done){
  if(_bkRun){ _bkRun.push(done); return; }
  _bkRun = [done];
  clearTimeout(_bkAgainT); _bkAgainT = null;
  function finish(ok){ var w = _bkRun || []; _bkRun = null; w.forEach(function(d){ d(ok); }); }
  function attempt(n){
    _backupLoadMissing().then(function(){
      if(!_backupMissing().length){ _writeFullBackup(true, finish); return; }
      if(n < 2){ setTimeout(function(){ attempt(n + 1); }, _BK_MS.retry); return; }
      _writeIncompleteBackup(function(){
        _bkAgainT = setTimeout(function(){ _bkAgainT = null; _backupLoadThenWrite(function(){}); }, _BK_MS.again);
        finish(false);
      });
    });
  }
  setTimeout(function(){ attempt(1); }, 0);   // όχι σύγχρονα: το goToApp τρέχει λίγο πριν ξεκινήσει το Cloud.load()
}
// Καλείται όποτε τελειώνει κάποιο φόρτωμα (app-part7.js): αν ήταν το τελευταίο που έλειπε, πλήρες backup τώρα.
function _backupSourceSettled(){
  if(_bkAgainT && !_bkRun && !_backupMissing().length) _writeFullBackup(true);
}
function _writeIncompleteBackup(done){
  _queryDirPermission(function(granted){
    if(!granted){ _setDiskBackupState('noperm'); done(); return; }
    _bkMissingShown = _backupMissing();
    if(_bkIncompleteName && _backupNoClients()){ _setDiskBackupState('incomplete'); done(); return; }   // μην πατήσεις «ΕΛΛΙΠΕΣ» που έχει πελάτες
    var sig = _bkMissingShown.map(function(s){ return s.key; }).join() + '|' + _dataSignature() + _portalDataSignature();
    if(sig === _bkIncompleteSig){ _setDiskBackupState('incomplete'); done(); return; }
    if(!_bkIncompleteName){
      var d = new Date(), z = function(n){ return (n < 10 ? '0' : '') + n; };
      _bkIncompleteName = 'Dietologist_Backup_ΕΛΛΙΠΕΣ_' + d.getFullYear() + '-' + z(d.getMonth()+1) + '-' + z(d.getDate())
        + '_' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + '.json';
    }
    _writeToDir(_bkIncompleteName, JSON.stringify(_buildFileBackupObj(), null, 2)).then(function(ok){
      _bkIncompleteSig = ok ? sig : null;
      _setDiskBackupState(ok ? 'incomplete' : 'error');
      done();
    });
  });
}

// Άδεια λίστα πελατών = ΠΟΤΕ κανονικό backup, ακόμα κι αν όλα φόρτωσαν επιτυχώς: ένα άδειο αρχείο θα πατούσε το
// σημερινό ημερήσιο και το latest. true = αρνήθηκε (done(false), δεν μετρά ως επιτυχία).
function _backupNoClients(){ return !Array.isArray(clients) || !clients.length; }
function _backupRefuseEmpty(done){
  if(!_backupNoClients()) return false;
  if(_diskBackupState === 'incomplete' && window.Cloud._loaded === true && Array.isArray(clients) && !_backupMissing().length) _diskBackupState = 'unknown';   // δεν λείπει πια κάτι
  _renderDiskBackupBanner();
  done(false);
  return true;
}
// done(ok) προαιρετικό: true = γράφτηκαν και τα δύο αρχεία.
function _writeFileBackup(force, done){
  done = done || function(){};
  if(!_backupDirHandle || !(window.Cloud && window.Cloud.user)){ done(false); return; }
  if(window.Cloud._loaded === true && _backupRefuseEmpty(done)) return;
  if(_backupMissing().length){
    if(!force && _bkAgainT){ done(false); return; }      // μόλις γράφτηκε ελλιπές· η επόμενη προσπάθεια είναι ήδη προγραμματισμένη
    _backupLoadThenWrite(done); return;
  }
  _writeFullBackup(force, done);
}
// Μόνο όταν _backupMissing() είναι άδειο.
function _writeFullBackup(force, done){
  done = done || function(){};
  if(_backupRefuseEmpty(done)) return;
  var sig = _dataSignature() + _portalDataSignature();   // + νέα check-ins/μηνύματα πελατών (portalData)
  var now = Date.now();
  if(!force && sig === _lastFileBackupSig){ done(false); return; }          // no change since last file backup
  if(!force && (now - _lastFileBackupTime) < 60000){ done(false); return; } // throttle: at most once per minute
  _queryDirPermission(function(granted){
    if(!granted){ _setDiskBackupState('noperm'); done(false); return; }
    if(_backupRefuseEmpty(done)) return;             // άδειασε όσο περιμέναμε την άδεια
    var json = JSON.stringify(_buildFileBackupObj(), null, 2);
    _lastFileBackupSig = sig;
    _lastFileBackupTime = now;
    Promise.all([
      _writeToDir('Dietologist_Backup_latest.json', json),                                  // always-current copy
      _writeToDir('Dietologist_Backup_' + new Date().toISOString().slice(0,10) + '.json', json) // daily rotating copy
    ]).then(function(r){
      var ok = r[0] && r[1];
      if(ok){
        try{ localStorage.setItem(_DISK_OK_KEY, new Date().toISOString()); }catch(e){}
        clearTimeout(_bkAgainT); _bkAgainT = null; _bkIncompleteName = _bkIncompleteSig = null;
      }
      else { _lastFileBackupSig = null; }      // ξαναδοκίμασε στην επόμενη αλλαγή
      _setDiskBackupState(ok ? 'ok' : 'error');
      done(ok);
    });
  });
}

// ═══════════════════════════════════════════════════════════════════════════════════
// 🔴 ΥΓΕΙΑ BACKUP ΔΙΣΚΟΥ (2026-12-21)
// Banner όταν (α) ο browser έχασε την άδεια για τον φάκελο, (β) η εγγραφή απέτυχε, ή
// (γ) το τελευταίο ΕΠΙΤΥΧΗΜΕΝΟ backup στον δίσκο είναι > 2 ημερών. Μόνο σε browser όπου
// έχει ήδη συνδεθεί φάκελος (κινητό / άλλος υπολογιστής χωρίς φάκελο → τίποτα).
// Κουμπί = κλικ χρήστη → requestPermission() επιτρέπεται → backup αμέσως.
// ═══════════════════════════════════════════════════════════════════════════════════
var _DISK_OK_KEY = 'fyh_disk_backup_ok_at';      // ISO: τελευταία επιτυχημένη εγγραφή (αυτός ο browser)
var _DISK_STALE_MS = 2*24*3600*1000;
var _diskBackupState = 'unknown';                 // 'unknown' | 'ok' | 'noperm' | 'error' | 'incomplete'
var _diskBannerSnoozeUntil = 0;

function _setDiskBackupState(s){ _diskBackupState = s; _renderDiskBackupBanner(); }

function _diskBackupLastOk(){
  try{ var v = localStorage.getItem(_DISK_OK_KEY); var t = v ? Date.parse(v) : NaN; return isNaN(t) ? null : t; }catch(e){ return null; }
}

// Τι πρέπει να δείξει το banner τώρα: null | 'noperm' | 'error' | 'incomplete' | 'stale'
function _diskBackupProblem(){
  if(!backupFolderSupported() || !_backupDirHandle) return null;
  if(_diskBackupState === 'noperm') return 'noperm';
  if(_diskBackupState === 'error') return 'error';
  if(_diskBackupState === 'incomplete') return 'incomplete';
  var last = _diskBackupLastOk();
  if(last !== null && (Date.now() - last) > _DISK_STALE_MS) return 'stale';
  return null;
}

function _diskBackupBannerText(kind){
  var last = _diskBackupLastOk();
  var days = last !== null ? Math.floor((Date.now() - last) / 86400000) : null;
  var lastEl = last !== null ? new Date(last).toLocaleDateString('el-GR') + ' (πριν ' + days + (days === 1 ? ' ημέρα)' : ' ημέρες)') : 'άγνωστο';
  var lastEn = last !== null ? new Date(last).toLocaleDateString('en-GB') + ' (' + days + (days === 1 ? ' day ago)' : ' days ago)') : 'unknown';
  if(kind === 'noperm') return {
    el:'⚠️ Το αυτόματο backup στον δίσκο έχει σταματήσει: ο browser δεν έχει πια άδεια για τον φάκελο backup. Τελευταίο επιτυχημένο: ' + lastEl + '.',
    en:'Automatic disk backup has stopped: the browser no longer has access to the backup folder. Last successful: ' + lastEn + '.',
    btnEl:'🔓 Δώσε ξανά πρόσβαση', btnEn:'Grant access' };
  if(kind === 'error') return {
    el:'⚠️ Η τελευταία εγγραφή backup στον δίσκο απέτυχε. Τελευταίο επιτυχημένο: ' + lastEl + '.',
    en:'The last disk backup write failed. Last successful: ' + lastEn + '.',
    btnEl:'💾 Δοκίμασε ξανά', btnEn:'Retry' };
  if(kind === 'incomplete') return {
    el:'⚠️ Ελλιπές backup στον δίσκο. Δεν φόρτωσαν: ' + _bkMissingShown.map(function(s){ return s.el; }).join(', ')
      + '. Γράφτηκε χωριστό αρχείο «ΕΛΛΙΠΕΣ»· τα κανονικά backup δεν άλλαξαν. Ξαναδοκιμάζει μόνο του. Τελευταίο πλήρες: ' + lastEl + '.',
    en:'Incomplete disk backup. Not loaded: ' + _bkMissingShown.map(function(s){ return s.en; }).join(', ')
      + '. Saved as a separate “ΕΛΛΙΠΕΣ” file; your normal backups were not changed. Retrying automatically. Last full backup: ' + lastEn + '.',
    btnEl:'💾 Δοκίμασε ξανά', btnEn:'Retry' };
  return {
    el:'⚠️ Κανένα backup στον δίσκο εδώ και ' + days + ' ημέρες (τελευταίο: ' + lastEl + ').',
    en:'No disk backup for ' + days + ' days (last: ' + lastEn + ').',
    btnEl:'💾 Backup τώρα', btnEn:'Back up now' };
}

function _renderDiskBackupBanner(){
  if(!document.body) return;
  var kind = _diskBackupProblem();
  var b = document.getElementById('disk-backup-banner');
  if(!kind || Date.now() < _diskBannerSnoozeUntil){ if(b) b.style.display = 'none'; return; }
  var t = _diskBackupBannerText(kind);
  if(!b){
    b = document.createElement('div');
    b.id = 'disk-backup-banner';
    b.setAttribute('role', 'alert');
    b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99998;background:#9a5b00;color:#fff;'
      + 'padding:10px 16px;font-size:13px;display:flex;align-items:center;justify-content:center;gap:12px;'
      + 'flex-wrap:wrap;box-shadow:0 -2px 8px rgba(0,0,0,.25)';
    document.body.appendChild(b);
  }
  b.setAttribute('data-kind', kind);
  b.innerHTML = '<div style="max-width:760px"><div style="font-weight:600">' + esc(t.el) + '</div>'
    + '<div style="opacity:.85;font-size:12px;margin-top:2px">' + esc(t.en) + '</div></div>'
    + '<button type="button" id="disk-backup-fix-btn" style="background:#fff;color:#9a5b00;border:none;border-radius:6px;'
    + 'padding:6px 12px;font-weight:700;cursor:pointer">' + esc(t.btnEl) + ' / ' + esc(t.btnEn) + '</button>'
    + '<button type="button" id="disk-backup-later-btn" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);'
    + 'border-radius:6px;padding:6px 10px;cursor:pointer">Αργότερα / Later</button>';
  b.style.display = 'flex';
  document.getElementById('disk-backup-fix-btn').onclick = diskBackupFixNow;
  document.getElementById('disk-backup-later-btn').onclick = function(){
    _diskBannerSnoozeUntil = Date.now() + 4*3600*1000;    // ξαναεμφανίζεται σε 4 ώρες αν δεν λυθεί
    b.style.display = 'none';
  };
}

// Από κλικ (banner): ζητά άδεια → γράφει backup αμέσως. Αν αρνηθεί → διάλεξε φάκελο ξανά.
function diskBackupFixNow(){
  if(!_backupDirHandle){ chooseBackupFolder(); return; }
  _ensureDirPermission(function(granted){
    if(!granted){ chooseBackupFolder(); return; }
    var emptyList = function(){ return window.Cloud && window.Cloud._loaded === true && _backupNoClients(); };
    if(!emptyList() && _backupMissing().length) showSuccessToast('⏳ Φορτώνω ό,τι λείπει… / Loading what is missing…');
    _writeFileBackup(true, function(ok){
      if(ok) showSuccessToast('✅ Backup στον δίσκο ολοκληρώθηκε. / Disk backup done.');
      else if(emptyList()) showErrorToast('⚠️ Η λίστα πελατών είναι άδεια, γι’ αυτό δεν γράφτηκε backup. Τα υπάρχοντα αρχεία δεν άλλαξαν. / Your client list is empty, so no backup was written. Your existing files were not changed.');
      else if(_backupMissing().length) showErrorToast('❌ Κάποια δεδομένα δεν φόρτωσαν ακόμα, δεν γράφτηκε πλήρες backup. Θα ξαναδοκιμάσει μόνο του. / Some data has not loaded, no full backup yet. It will retry automatically.');
      else showErrorToast('❌ Το backup στον δίσκο απέτυχε ξανά. Διάλεξε φάκελο από τις Ρυθμίσεις. / Disk backup failed again — choose the folder in Settings.');
    });
  });
}

// Περιοδικός έλεγχος: ενημερώνει την άδεια και, αν είναι «μπαγιάτικο» αλλά υπάρχει άδεια,
// γράφει backup μόνο του (π.χ. ανοίγεις μετά από Σαββατοκύριακο χωρίς να αλλάξεις τίποτα).
function _checkDiskBackupHealth(){
  if(!backupFolderSupported() || !_backupDirHandle){ _renderDiskBackupBanner(); return; }
  _queryDirPermission(function(granted){
    if(!granted){ _setDiskBackupState('noperm'); return; }
    if(_diskBackupState === 'noperm') _diskBackupState = 'unknown';
    var last = _diskBackupLastOk();
    var stale = last === null || (Date.now() - last) > _DISK_STALE_MS;
    var missing = _backupMissing().length > 0;
    if(stale || missing) _writeFileBackup(stale && !missing);
    if(!stale || missing) _renderDiskBackupBanner();
  });
}

// On load, silently restore the previously chosen folder handle (re-grant happens on next user click).
document.addEventListener('DOMContentLoaded', function(){
  if(!backupFolderSupported()) return;
  _idbGet(function(handle){
    if(handle){
      _backupDirHandle = handle;
      // Αν η εφαρμογή άνοιξε πριν βρεθεί ο φάκελος, το backup του goToApp δεν έτρεξε
      var app = document.getElementById('app-container');
      if(app && app.style.display === 'flex') _writeFileBackup(false);
    }
    // 🔴 υγεία backup δίσκου: πρώτος έλεγχος αφού φορτώσουν τα δεδομένα, μετά κάθε 30'
    setTimeout(_checkDiskBackupHealth, 20000);
    setInterval(_checkDiskBackupHealth, 30*60*1000);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════════
// AUTO-SAVE INTERVAL (Every 30 seconds)
// ═══════════════════════════════════════════════════════════════════════════════════
var _autoSaveInterval=null;
function startAutoSaveInterval(){
  if(_autoSaveInterval) clearInterval(_autoSaveInterval);
  _autoSaveInterval=setInterval(function(){
    // Save without user intervention
    _doSave();
    console.log('[AUTO-SAVE] Saved at ' + new Date().toLocaleTimeString());
  }, 30000);  // 30 seconds
}
function stopAutoSaveInterval(){
  if(_autoSaveInterval){
    clearInterval(_autoSaveInterval);
    _autoSaveInterval=null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════════
// PORTAL-MESSAGE POLL INTERVAL (every 2 minutes, while logged in)
// ═══════════════════════════════════════════════════════════════════════════════════
// 2026-08-23: πριν, τα portal caches (client_logs/plan_feedback/checkins/link-health — ό,τι
// γράφει ο πελάτης από το δικό του link) ανανεώνονταν ΜΟΝΟ μία φορά στο login και όποτε ο
// διαιτολόγος πατούσε χειροκίνητα "🔄 Ανανέωση" — ούτε καν το άνοιγμα του "💬 Μηνύματα" tab ή
// του "📝 Ραντεβού" tab έκανε νέο fetch, απλά ξαναζωγράφιζε ό,τι ήδη υπήρχε στη μνήμη. Αν ο
// πελάτης έγραφε κάτι ενώ ο διαιτολόγος είχε ήδη ανοιχτή την εφαρμογή, δεν εμφανιζόταν πουθενά
// (badge/tab) μέχρι νέο login ή χειροκίνητη ανανέωση — αυτό ανέφερε ο χρήστης ως "μηνύματα που
// δεν φαίνονται". Κάθε refresh*Cache() ήδη ξανασχεδιάζει μόνο του ό,τι χρειάζεται όταν τελειώσει
// (renderSB/renderHome/#s3b, βλ. js/app-part2.js), οπότε αυτό το interval απλά τα ξανατρέχει
// περιοδικά στο παρασκήνιο — καμία αλλαγή στο ίδιο το UI αν δεν βρεθεί κάτι νέο.
var _portalPollInterval=null, _portalPollTick=0;
function startPortalPollInterval(){
  if(_portalPollInterval) clearInterval(_portalPollInterval);
  _portalPollInterval=setInterval(function(){
    if(!window.Cloud || !window.Cloud.enabled) return;
    if(typeof window.Cloud.refreshClientLogsCache==='function') window.Cloud.refreshClientLogsCache();
    if(typeof window.Cloud.refreshPlanFeedbackCache==='function') window.Cloud.refreshPlanFeedbackCache();
    if(typeof window.Cloud.refreshCheckinsCache==='function') window.Cloud.refreshCheckinsCache();
    if(typeof window.Cloud.refreshLinkHealthCache==='function') window.Cloud.refreshLinkHealthCache();
    if(typeof window.Cloud.refreshIntakeStatuses==='function') window.Cloud.refreshIntakeStatuses();
    if(typeof window.Cloud.refreshFoodDiaryStatuses==='function') window.Cloud.refreshFoodDiaryStatuses();
    if(typeof window.Cloud.refreshWorkoutLogCache==='function') window.Cloud.refreshWorkoutLogCache();
    if(typeof window.Cloud.refreshClientErrors==='function') window.Cloud.refreshClientErrors();
    // «ποια γεύματα έφαγε» + «Όχι για μένα»: κάθε 15 λεπτά (κάθε 8ος γύρος), όχι κάθε 2 — είναι
    // μεγαλύτεροι πίνακες και χρειάζονται κυρίως για το backup του φακέλου (portalData).
    _portalPollTick=(_portalPollTick+1)%8;
    if(_portalPollTick===0){
      if(typeof window.Cloud.refreshMealLogCache==='function') window.Cloud.refreshMealLogCache();
      if(typeof window.Cloud.refreshAltRejectCache==='function') window.Cloud.refreshAltRejectCache();
      if(typeof window.Cloud.refreshSuppLogCache==='function') window.Cloud.refreshSuppLogCache();
    }
  }, 120000);  // 2 λεπτά
}
function stopPortalPollInterval(){
  if(_portalPollInterval){
    clearInterval(_portalPollInterval);
    _portalPollInterval=null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════════════
// EXPORT/IMPORT FUNCTIONALITY
// ═══════════════════════════════════════════════════════════════════════════════════

function exportData(){
  // Create export object with timestamp
  // Ίδιο πλήρες περιεχόμενο με τα αυτόματα backups (βλ. _buildBackupObj).
  var exportObj=deepClone(_buildFileBackupObj());   // + portalData (αρχείο συνδέσμου πελατών)
  exportObj.backupCount=(safeStorageGet('backup_count') || 0) + 1;

  // Create blob and download
  var dataStr=JSON.stringify(exportObj, null, 2);
  var blob=new Blob([dataStr], {type:'application/json'});
  var url=URL.createObjectURL(blob);
  var link=document.createElement('a');
  link.href=url;
  link.download='Dietologist_Backup_' + (exportObj.incomplete ? 'ΕΛΛΙΠΕΣ_' : '') + new Date().toISOString().split('T')[0] + '.json';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  // Show confirmation
  var t=document.getElementById('autosave-toast');
  if(t){
    t.innerHTML='✅ Δεδομένα εξαγωγής με επιτυχία';
    t.style.opacity='1';
    clearTimeout(t._ft);
    t._ft=setTimeout(function(){t.innerHTML='💾 Αυτόματη αποθήκευση...'; t.style.opacity='0';},2000);
  }

  console.log('[EXPORT] Created backup with ' + clients.length + ' clients');
}

