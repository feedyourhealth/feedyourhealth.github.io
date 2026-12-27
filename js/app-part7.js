(function(){
  var Cloud = {
    enabled:false, sb:null, user:null, _t:null, _loaded:false, _authMode:'signin', _loadRetries:0,
    // Optimistic-locking version for user_data. 0 = "no row loaded/known yet" (safe to
    // plain-upsert, e.g. brand-new dietitian). >0 = last version we know the cloud row is
    // at; _pushNow() only writes if the row is still at exactly this version, otherwise
    // another tab/device saved first and we must not silently overwrite it.
    _version:0,

    init:function(){
      var self=this;
      try{
        if(!window.supabase || !window.SUPABASE_URL){
          // Συνήθως στιγμιαίο πρόβλημα internet ακριβώς όταν άνοιξε η σελίδα (π.χ. το wifi συνδέεται ακόμα) —
          // ξαναπροσπάθησε μόνο του μέχρι 3 φορές με αυξανόμενη καθυστέρηση πριν δείξουμε λάθος στον χρήστη.
          if(window.SUPABASE_URL && this._loadRetries<3){
            this._loadRetries++;
            console.warn('[CLOUD] supabase-js δεν φορτώθηκε, νέα προσπάθεια '+this._loadRetries+'/3...');
            setTimeout(function(){
              var s=document.createElement('script');
              s.src='vendor/supabase-js.min.js';
              s.onload=function(){ self.init(); };
              s.onerror=function(){ self.init(); };
              document.head.appendChild(s);
            }, 1200*this._loadRetries);
            return;
          }
          console.warn('[CLOUD] supabase-js δεν φορτώθηκε — τοπική λειτουργία');
          this._showLoadError();
          this._fallback();
          return;
        }
        this.sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_KEY);
        this.enabled = true;
        // Ανίχνευση επαναφοράς κωδικού (ο χρήστης ήρθε από link στο email)
        var isRecovery = (location.hash && location.hash.indexOf('type=recovery') !== -1);
        this.sb.auth.onAuthStateChange(function(event,session){
          if(event === 'PASSWORD_RECOVERY'){ self._recovery = true; self._showNewPassword(); return; }
          // Κράτα το self.user συγχρονισμένο με το πραγματικό session (το SDK ανανεώνει το token μόνο του στο παρασκήνιο).
          if(event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN'){ if(session && session.user) self.user = session.user; return; }
          if(event === 'SIGNED_OUT'){ self.user = null; return; }
        });
        this.sb.auth.getSession().then(function(res){
          if(self._recovery || isRecovery){ self._showNewPassword(); return; }  // μη μπεις στην app — όρισε κωδικό πρώτα
          var session = (res && res.data) ? res.data.session : null;
          if(session && session.user){ self.user = session.user; self._loadThenEnter(); }
          else { self._showLogin(); }
        }).catch(function(e){ console.error('[CLOUD] getSession', e); self._showLogin(); });
      }catch(e){ console.error('[CLOUD] init', e); this._fallback(); }
    },

    _fallback:function(){
      if(window.clients && window.clients.length > 0){ if(typeof goToApp==='function') goToApp(); }
      else { this._showLogin(); }
    },

    _showLogin:function(){
      var g=document.getElementById('app-loading-gate'); if(g) g.style.display='none';
      var lp=document.getElementById('login-page'), ac=document.getElementById('app-container');
      if(lp) lp.style.display='flex';
      if(ac) ac.style.display='none';
    },

    _enterApp:function(){ if(typeof goToApp==='function') goToApp(); if(typeof initOnboarding==='function') initOnboarding(); },

    // Μετά από επιτυχές login/session: αν υπάρχει ήδη τοπικό cache πελατών, μπες ΑΜΕΣΩΣ
    // στην εφαρμογή δείχνοντάς το και τράβα το cloud blob στο παρασκήνιο — μόλις έρθει,
    // ξανα-ζωγράφισε ό,τι άλλαξε. Χωρίς cache (πρώτη φορά σε αυτόν τον browser / νέος
    // λογαριασμός) κρατάμε την παλιά σειρά: περίμενε το load() πριν δείξεις κάτι, αλλιώς
    // ο χρήστης βλέπει άδεια λίστα που «γεμίζει» ένα κλάσμα του δευτερολέπτου μετά.
    _loadThenEnter:function(){
      var self=this;
      // Cache άλλου λογαριασμού σε αυτόν τον browser (π.χ. μετά από σύνδεση σε δοκιμαστικό) — σβήσ' το
      // ΠΡΙΝ φανεί ή προλάβει να ανέβει. Τα δεδομένα εκείνου του λογαριασμού είναι ασφαλή στο cloud του.
      var owner=this._ls(this._OWNER_KEY);
      if(owner && owner!==this.user.id){
        console.warn('[CLOUD] Το τοπικό cache ανήκει σε άλλο λογαριασμό — καθαρίζεται.');
        this._wipeLocalCache(false);
      }
      var haveCache=false;
      try{
        var cc=JSON.parse(localStorage.getItem('fyh_clients')||'null');
        haveCache=Array.isArray(cc)&&cc.length>0;
      }catch(e){}
      if(!haveCache){
        // Άδειο cache = δικό μας από εδώ και πέρα, ώστε ό,τι γραφτεί πριν τελειώσει το load() να μετρά ως τοπική αλλαγή.
        if(!owner || owner!==this.user.id){ this._ls(this._OWNER_KEY,this.user.id); this._ls(this._BASE_KEY,0); }
        this.load().then(function(){ self._afterLoadMigrations(); self._enterApp(); });
        return;
      }
      // Καθαρό cache = ό,τι συγχρονίστηκε τελευταία — βάση για το «άλλαξε κάτι;» όσο φορτώνει το cloud.
      if(this._cacheIsMine() && !this._isDirty()) this._lastSyncedSig=this._blobSig();
      this._enterApp();
      this.load({background:true}).then(function(){ self._afterBackgroundLoad(); });
    },

    // Εφάπαξ ενημερώσεις δεδομένων που πρέπει να γίνουν πάνω στα ΤΡΕΧΟΝΤΑ δεδομένα του cloud — ποτέ πριν
    // τελειώσει το load(), ούτε όσο περιμένει απάντηση ο διάλογος «Δύο εκδοχές δεδομένων».
    _afterLoadMigrations:function(){
      if(!this._loaded || this._conflictPending) return;
      try{ if(typeof runAllergenListMigration==='function') runAllergenListMigration(); }
      catch(e){ console.error('[MIGRATION] allergen lists', e); }
      try{ if(typeof runFoodRenameMigration==='function') runFoodRenameMigration(); }
      catch(e){ console.error('[MIGRATION] food renames', e); }
      // H3 (2026-12-18): εφάπαξ μετατροπή πρωτεΐνης % → g/kg (ίδια γραμμάρια) — βλ. day-targets.js
      try{ if(typeof runProteinGkgMigration==='function') runProteinGkgMigration(); }
      catch(e){ console.error('[MIGRATION] protein g/kg', e); }
    },

    // Το cloud blob ήρθε αφού ο χρήστης έβλεπε ήδη το cache — συγχρόνισε την οθόνη.
    _afterBackgroundLoad:function(){
      this._afterLoadMigrations();
      try{
        if(typeof renderSB==='function') renderSB();
        if(typeof renderHome==='function') renderHome();
        // Αν είναι ανοιχτή καρτέλα πελάτη, ξαναφτιάξ' την — ΕΚΤΟΣ αν ο χρήστης
        // πληκτρολογεί εκείνη τη στιγμή σε πεδίο του #main (μη του «κόψεις» την επεξεργασία·
        // το load() έχει ήδη κρατήσει τα τοπικά σε αυτή την περίπτωση — βλ. guard εκεί).
        var ae=document.activeElement;
        var typing=!!(ae && ae.closest && ae.closest('#main') && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName||''));
        if(typeof curId!=='undefined' && curId && typeof renderMain==='function' && !typing) renderMain();
      }catch(e){ console.warn('[CLOUD] afterBackgroundLoad', e && e.message); }
    },

    _msg:function(text,isError){
      var el=document.getElementById('cloud-login-msg');
      if(el){ el.textContent=text||''; el.style.color=isError?'#c0392b':'#027a48'; }
    },

    // Το module του cloud (supabase-js, φορτώνει από CDN) απέτυχε να φορτώσει — συνήθως στιγμιαίο πρόβλημα
    // internet ακριβώς όταν άνοιξε η σελίδα. Δείχνουμε ένα ξεκάθαρο μήνυμα με σύνδεσμο "Δοκίμασε ξανά" αντί
    // να αφήνουμε τον χρήστη να βλέπει μόνο το γενικό "Λάθος email ή κωδικός" όταν πατήσει Σύνδεση.
    _showLoadError:function(){
      var el=document.getElementById('cloud-login-msg');
      if(el){
        el.innerHTML='⚠️ Δεν φορτώθηκε η σύνδεση με το cloud (πρόβλημα internet κατά το άνοιγμα). <a href="#" onclick="event.preventDefault();window.Cloud.retryLoad();">Δοκίμασε ξανά</a>';
        el.style.color='#c0392b';
      }
    },
    retryLoad:function(){
      this._loadRetries=0;
      this._msg('Επανασύνδεση...');
      this.init();
    },

    // Εναλλαγή καρτέλας: 'signin' (σύνδεση) ή 'signup' (νέος λογαριασμός)
    setAuthMode:function(mode){
      this._authMode = mode;
      this._msg('');
      var base='flex:1;padding:10px;border:none;border-radius:8px;font-size:14px;font-weight:700;cursor:pointer;';
      var active='background:var(--card-bg);color:#025857;box-shadow:0 1px 3px rgba(0,0,0,.12);';
      var inactive='background:transparent;color:#7aa6a2;box-shadow:none;';
      var ti=document.getElementById('tab-signin'), tu=document.getElementById('tab-signup');
      var btn=document.getElementById('cloud-primary-btn');
      var hint=document.getElementById('signup-hint'), forgot=document.getElementById('forgot-row');
      var pw=document.getElementById('cloud-pw');
      if(mode==='signup'){
        if(ti) ti.style.cssText=base+inactive;
        if(tu) tu.style.cssText=base+active;
        if(btn) btn.textContent='+ Δημιουργία Λογαριασμού';
        if(hint) hint.style.display='block';
        if(forgot) forgot.style.display='none';
        if(pw) pw.setAttribute('autocomplete','new-password');
      } else {
        if(ti) ti.style.cssText=base+active;
        if(tu) tu.style.cssText=base+inactive;
        if(btn) btn.textContent='✓ Σύνδεση';
        if(hint) hint.style.display='none';
        if(forgot) forgot.style.display='block';
        if(pw) pw.setAttribute('autocomplete','current-password');
      }
    },

    // Το κουμπί/Enter: καλεί signIn ή signUp ανάλογα με την καρτέλα
    submit:function(){
      var email=((document.getElementById('cloud-email')||{}).value||'').trim();
      var pw=(document.getElementById('cloud-pw')||{}).value||'';
      if(this._authMode==='signup') this.signUp(email,pw);
      else this.signIn(email,pw);
    },

    // ── 📲 ΔΗΜΟΣΙΕΥΣΗ ΠΛΑΝΟΥ (client portal) ────────────────────────────────
    // Η σταθερή διεύθυνση του portal (το link που στέλνεται στον πελάτη)
    PORTAL_BASE:'https://feedyourhealth.github.io/plan.html',
    // Πόσες μέρες μένει ενεργός ο σύνδεσμος πριν λήξει αυτόματα (κάθε ξαναδημοσίευση τον ανανεώνει).
    LINK_EXPIRE_DAYS:50,
    // Αλλάζει μόνο αν αλλάξει ο ίδιος ο αλγόριθμος του _hashPlan — έτσι ένα ήδη-δημοσιευμένο πλάνο με
    // hash από ΠΑΛΙΟ αλγόριθμο δεν φαίνεται ψευδώς "ξεπερασμένο" μόλις ανέβει νέος κώδικας (βλ. isStale).
    HASH_VER:2,
    // Στοιχεία επικοινωνίας γραφείου που εμφανίζονται στο κουμπί «Ρώτησέ με» του πελάτη.
    // Συμπληρώνονται από τον διαιτολόγο στις Ρυθμίσεις → «Στοιχεία επικοινωνίας» (βλ. saveClinicContact()),
    // όχι εδώ — έτσι ώστε το κουμπί να εμφανίζεται πραγματικά στον πελάτη μόλις μπουν στοιχεία.
    CLINIC:{
      wa:localStorage.getItem('fyh-clinic-wa')||'',
      tel:localStorage.getItem('fyh-clinic-tel')||'',
      email:localStorage.getItem('fyh-clinic-email')||''
    },

    publishPlan:function(c){
      var self=this;
      if(!this.enabled || !this.user){ return Promise.reject(new Error('Πρέπει να είσαι συνδεδεμένος στο cloud για να δημοσιεύσεις πλάνο.')); }
      if(!c){ return Promise.reject(new Error('Δεν υπάρχει επιλεγμένος πελάτης.')); }
      // 🧩 Μενού επιλογών: ανήλικος/χωρίς στόχους δεν παίρνει μενού (mixCanUse) — καλύτερα σφάλμα από
      // ένα link που θα έδειχνε το κρυμμένο παλιό ημερήσιο πλάνο.
      if(c.planMode==='mix'&&typeof mixCanUse==='function'){ var _mc=mixCanUse(c); if(!_mc.ok) return Promise.reject(new Error(_mc.why)); }
      var snap;
      // ⭐ 2026-11-12: πρώτα φρέσκα «Αυτό έφαγα» αυτού του πελάτη (client_meal_log), ώστε οι εναλλακτικές
      // του νέου link να βγουν με βάση τις προτιμήσεις του (clientAltPreferences, meal-library.js).
      // Αν η ανάγνωση αποτύχει, η δημοσίευση συνεχίζει κανονικά με ό,τι υπάρχει ήδη στο cache.
      // 👎 2026-11-17: και φρέσκα «Όχι για μένα» (client_alt_reject), ώστε να μην ξαναπροταθούν.
      // ⏱️ 2026-12-17: όταν η βάση δεν απαντά (Supabase 522, βλ. outage 11-19/12-17) τα αιτήματα κρέμονταν
      // για πάντα και το modal έμενε στο «Δημοσίευση…» χωρίς μήνυμα. Οι προτιμήσεις είναι προαιρετικές
      // (μετά από 8″ συνεχίζουμε με το cache)· session + εγγραφή έχουν όριο και βγάζουν καθαρό σφάλμα.
      var DB_DOWN='Η βάση δεν απαντά αυτή τη στιγμή — ο σύνδεσμος ΔΕΝ στάλθηκε. Δοκίμασε ξανά σε λίγα λεπτά.';
      var limit=function(p,ms,onTimeout){
        return new Promise(function(resolve,reject){
          var done=false, t=setTimeout(function(){ if(done) return; done=true; if(onTimeout instanceof Error) reject(onTimeout); else resolve(onTimeout); },ms);
          Promise.resolve(p).then(function(v){ if(done) return; done=true; clearTimeout(t); resolve(v); },function(e){ if(done) return; done=true; clearTimeout(t); reject(e); });
        });
      };
      return limit(Promise.all([this.refreshMealLogFor(c), this.refreshAltRejectFor(c)]),8000,null).then(function(){
        snap=self._buildSnapshot(c);
        // Ξαναέλεγξε το session ΠΡΙΝ γράψεις — αν έχει λήξει στο παρασκήνιο (π.χ. καρτέλα ανοιχτή πολλή ώρα),
        // εδώ το πιάνουμε και δίνουμε καθαρό μήνυμα αντί για ακατανόητο σφάλμα RLS από τη βάση.
        return limit(self.sb.auth.getSession(),15000,new Error(DB_DOWN));
      }).then(function(res){
        var session=(res&&res.data)?res.data.session:null;
        if(!session || !session.user){
          self.user=null; self._showLogin();
          throw new Error('Η σύνδεσή σου στο cloud έχει λήξει. Συνδέσου ξανά και ξαναπροσπάθησε.');
        }
        self.user=session.user;
        var doWrite=function(tok,isRetry){
          var expiresAt=new Date(Date.now()+self.LINK_EXPIRE_DAYS*86400000).toISOString();
          var row={token:tok, dietitian_id:session.user.id, snapshot:snap, client_name:c.name||'', updated_at:new Date().toISOString(), expires_at:expiresAt};
          return limit(self.sb.from('shared_plans').upsert(row,{onConflict:'token'}),25000,new Error(DB_DOWN)).then(function(res2){
            if(res2.error){
              var isRlsErr=/row-level security/i.test(res2.error.message||'');
              // Αν αποτύχει λόγω κανόνα ασφαλείας ΚΑΙ δεν έχουμε ξαναδοκιμάσει ήδη: ίσως το υπάρχον token
              // δείχνει σε γραμμή που δημιουργήθηκε από ΑΛΛΟΝ λογαριασμό (π.χ. παλιό/δοκιμαστικό) — δοκίμασε
              // με ΝΕΟ token ώστε να γίνει καθαρή νέα εγγραφή αντί για update πάνω σε ξένη γραμμή.
              if(isRlsErr && !isRetry){
                var newTok=genSecureToken();
                self.rememberOldShareToken(c,tok);
                c.shareToken=newTok;
                return doWrite(newTok,true);
              }
              if(isRlsErr){
                var detail=[res2.error.code,res2.error.details,res2.error.hint].filter(Boolean).join(' — ');
                throw new Error('Δεν επιτρέπεται η αποθήκευση του συνδέσμου (κανόνας ασφαλείας της βάσης). Χρειάζεται έλεγχος στο Supabase.'+(detail?' ['+detail+']':''));
              }
              // Οποιοδήποτε άλλο σφάλμα (δίκτυο, άλλος περιορισμός της βάσης) — μεταφρασμένο μήνυμα
              // αντί για το ακατέργαστο res2.error να φτάσει αυτούσιο (συχνά στα αγγλικά) σε
              // ελληνικό toast (audit finding Ε9). Το τεχνικό μήνυμα μένει σε παρένθεση για debugging.
              if(/failed to fetch|networkerror|load failed|timeout|\b52\d\b/i.test(res2.error.message||'')) throw new Error(DB_DOWN);
              throw new Error('Απέτυχε η δημοσίευση του πλάνου. Δοκίμασε ξανά.'+(res2.error.message?' ['+res2.error.message+']':''));
            }
            c._publishedPlanHash=self._planHashFor(c);   // ώστε να ξέρουμε αν ο σύνδεσμος «μπαγιατεύει» μετά από επόμενη επεξεργασία
            c._publishedPlanHashVer=self.HASH_VER;
            // 📊 η έκδοση που πήρε ο πελάτης μπαίνει πάντα στο Ιστορικό πλάνων (js/client-editor/plan-history.js)
            var hist=null;
            // 🧩 σε Μενού επιλογών το κρυμμένο ημερήσιο πλάνο ΔΕΝ γράφεται ως «σταλμένο» — το μενού κρατιέται στο c.mixSent
            try{
              if(c.planMode==='mix'){ if(typeof recordMixSent==='function') recordMixSent(c); }
              else if(typeof recordPlanSent==='function') hist=recordPlanSent(c);
            }catch(e){ console.warn('[plan-history] record failed',e); }
            // Νέο πλάνο σε Πρώην / Σε παύση ⇒ ξανά Ενεργός (js/client-list/lifecycle.js)
            try{ if(typeof lcBackToActive==='function') lcBackToActive(c,'στάλθηκε νέο πλάνο'); }catch(e){}
            try{ if(typeof save==='function') save(); }catch(e){}   // κράτα το shareToken στο cloud
            return {url:self.PORTAL_BASE+'?t='+tok, expiresAt:expiresAt, history:hist};
          });
        };
        var tok=c.shareToken;
        if(!tok){ tok=genSecureToken(); c.shareToken=tok; }
        return doWrite(tok,false);
      });
    },

    unpublishPlan:function(c){
      if(!this.enabled || !this.user || !c || !c.shareToken) return Promise.resolve();
      var tok=c.shareToken, self=this;
      // ✅ 2026-10-02: ΛΗΞΗ αντί για διαγραφή της γραμμής. Η βάση σου δείχνει τα checkins ενός token
      // μόνο όσο υπάρχει η γραμμή του στο shared_plans (εκεί είναι το dietitian_id) — με delete, όλο το
      // ιστορικό τήρησης του παλιού λινκ γινόταν αόρατο ακόμα κι αν κρατούσαμε το token. Με expires_at
      // στο παρελθόν το plan.html δείχνει «Ο σύνδεσμος έληξε» (ίδιο αποτέλεσμα για τον πελάτη), αλλά
      // τα checkins του μένουν ορατά σε σένα μέσω c.prevShareTokens.
      var past=new Date(Date.now()-60000).toISOString();
      return this.sb.from('shared_plans').update({expires_at:past}).eq('token',tok).select('token').then(function(res){
        if(!res.error && res.data && res.data.length) return res;
        return self.sb.from('shared_plans').delete().eq('token',tok);   // fallback: η παλιά συμπεριφορά
      }).then(function(res){
        if(res.error) throw res.error;
        self.rememberOldShareToken(c,tok);
        delete c.shareToken;
        delete c._publishedPlanHash;
        delete c._publishedPlanHashVer;
        try{ if(typeof save==='function') save(); }catch(e){}
      });
    },

    // ── 📐 ΣΥΝΔΕΣΜΟΣ ΜΕΤΡΗΣΕΩΝ (metriseis.html) ─────────────────────────────
    // Ανεξάρτητο live link μόνο για τη σωματική σύνθεση — δικό του token (c.lipoToken),
    // δικός του μικρός πίνακας (lipo_snapshots, sql/2026-09-04_lipo_snapshots.sql), ΧΩΡΙΣ
    // λήξη (σε αντίθεση με το shared_plans/50 μέρες — η ιδέα είναι να μη χρειάζεται ποτέ
    // re-send: κάθε νέα μέτρηση απλώς ξαναδημοσιεύει στο ίδιο link). Δουλεύει ακόμα κι αν
    // ο πελάτης δεν έχει καθόλου πλάνο. Βλ. [[dietologist-lipometria-report-redesign]].
    LIPO_BASE:'https://feedyourhealth.github.io/metriseis.html',

    publishLipoSnapshot:function(c){
      var self=this;
      if(!this.enabled || !this.user){ return Promise.reject(new Error('Πρέπει να είσαι συνδεδεμένος στο cloud για να στείλεις σύνδεσμο μετρήσεων.')); }
      if(!c){ return Promise.reject(new Error('Δεν υπάρχει επιλεγμένος πελάτης.')); }
      var snap;
      try{ snap=this._buildLipoSnapshot(c); }catch(e){ return Promise.reject(e); }
      return this.sb.auth.getSession().then(function(res){
        var session=(res&&res.data)?res.data.session:null;
        if(!session || !session.user){
          self.user=null; self._showLogin();
          throw new Error('Η σύνδεσή σου στο cloud έχει λήξει. Συνδέσου ξανά και ξαναπροσπάθησε.');
        }
        self.user=session.user;
        var lang=(['en','ru','tr'].indexOf(c.lang)>-1)?c.lang:'el';
        var doWrite=function(tok,isRetry){
          var row={token:tok, dietitian_id:session.user.id, client_id:c.id||'', client_name:c.name||'', lang:lang, snapshot:snap, updated_at:new Date().toISOString()};
          return self.sb.from('lipo_snapshots').upsert(row,{onConflict:'token'}).then(function(res2){
            if(res2.error){
              var isRlsErr=/row-level security/i.test(res2.error.message||'');
              // Ίδιο fallback με το publishPlan: token από παλιά/ξένη γραμμή → δοκίμασε με ΝΕΟ token.
              if(isRlsErr && !isRetry){
                var newTok=genSecureToken();
                c.lipoToken=newTok;
                return doWrite(newTok,true);
              }
              if(isRlsErr){
                var detail=[res2.error.code,res2.error.details,res2.error.hint].filter(Boolean).join(' — ');
                throw new Error('Δεν επιτρέπεται η αποθήκευση του συνδέσμου μετρήσεων (κανόνας ασφαλείας της βάσης). Χρειάζεται έλεγχος στο Supabase.'+(detail?' ['+detail+']':''));
              }
              throw new Error('Απέτυχε η δημοσίευση των μετρήσεων. Δοκίμασε ξανά.'+(res2.error.message?' ['+res2.error.message+']':''));
            }
            try{ if(typeof save==='function') save(); }catch(e){}   // κράτα το lipoToken στο cloud
            return {url:self.LIPO_BASE+'?t='+tok};
          });
        };
        var tok=c.lipoToken;
        if(!tok){ tok=genSecureToken(); c.lipoToken=tok; }
        return doWrite(tok,false);
      });
    },

    // "🔄 Νέο link": σβήνει την τρέχουσα γραμμή και το token — η επόμενη sendLipoLink φτιάχνει
    // καθαρό, καινούριο link (ο παλιός σταματάει να δουλεύει αμέσως). Ανεξάρτητο από
    // unpublishPlan/shareToken.
    rotateLipoLink:function(c){
      if(!this.enabled || !this.user || !c || !c.lipoToken) return Promise.resolve();
      var tok=c.lipoToken;
      return this.sb.from('lipo_snapshots').delete().eq('token',tok).then(function(res){
        if(res.error) throw res.error;
        delete c.lipoToken;
        try{ if(typeof save==='function') save(); }catch(e){}
      });
    },

    // Μικρό, αυτοτελές payload — ό,τι χρειάζεται το metriseis.html και ΤΙΠΟΤΑ άλλο (χωρίς
    // εβδομαδιαίο πλάνο, λίστα ψώνια ή μηνύματα — βλ. σχόλιο πίνακα στο sql/). Λίγα KB ακόμα
    // και για πολυετή πελάτη.
    _buildLipoSnapshot:function(c){
      var wl=(c.weightLog||[]).slice().sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:0;});
      var log=wl.map(function(e){
        return {date:e.date, kg:e.weight, bf:(e.bf>0?e.bf:null), bfMethod:e.bfMethod||null, sfProtocol:e.sfProtocol||null, sfFields:e.sfFields||null};
      });
      // Χωρίς καμία καταχώρηση tracker: ίδιο fallback με το exportLipometriaPDF — ένα στιγμιότυπο
      // από τα στοιχεία της καρτέλας (c.weight/c.bf) ώστε το link να μη δείχνει κενό, με flag
      // profileOnly ώστε το metriseis.html να το επισημάνει (⚠ στοιχεία προφίλ, όχι μέτρηση).
      var profileOnly=false;
      if(!log.length && (c.weight||c.bf)){
        log=[{date:new Date().toISOString().slice(0,10), kg:c.weight||null, bf:(c.bf>0?c.bf:null), bfMethod:null, sfProtocol:null, sfFields:null}];
        profileOnly=true;
      }
      // Μέση ημερήσια πρωτεΐνη του πλάνου — ίδιος υπολογισμός με το buildSuggestion() του
      // exportLipometriaPDF (js/reports/exports.js) — υπολογισμένη εδώ γιατί το metriseis.html
      // δεν έχει πρόσβαση στα FOODS/cm().
      var planProtG=null;
      if(c.weekPlan && typeof cm==='function'){
        var pT=0,pN=0;
        for(var pd=0;pd<7;pd++){
          var dm=c.weekPlan[pd]; if(!dm||!dm.length) continue;
          var dp=0; dm.forEach(function(m){ (m.foods||[]).forEach(function(f){ dp+=cm(f.n,f.g).p; }); });
          pT+=dp; pN++;
        }
        if(pN) planProtG=Math.round(pT/pN);
      }
      return {
        v:1,
        name:c.name||'', sex:c.sex||'M', age:c.age||null, height:c.height||null,
        goalBF:(typeof bfGoalTarget==='function')?bfGoalTarget(c):(c.goalBF||null),
        goalWeight:(c.goalWeight||c.targetWeight||null), goal:c.goal||null,
        planProtG:planProtG,
        planGeneratedAt:c.planGeneratedAt||null,
        log:log,
        profileOnly:profileOnly
      };
    },

    // ── 📋 ΕΡΩΤΗΜΑΤΟΛΟΓΙΟ ΕΙΣΑΓΩΓΗΣ (intake.html) ──────────────────────────
    // Ξεχωριστός πίνακας client_intake (μία γραμμή ανά αποστολή, μοτίβο custom_recipes):
    // ο διαιτολόγος διαβάζει/γράφει τις δικές του γραμμές απευθείας (RLS)· ο πελάτης
    // (χωρίς λογαριασμό) μπαίνει μόνο από τα RPC get_intake / submit_intake. Ο σύνδεσμος
    // ΔΕΝ λήγει· status: 'sent' → 'submitted' (μία φορά, κλειδώνει) και νέα αποστολή
    // γυρίζει την παλιά γραμμή σε 'superseded'. Βλ. sql/2026-08-30_client_intake.sql.
    INTAKE_BASE:'https://feedyourhealth.github.io/intake.html',

    // Φτιάχνει ΝΕΟ σύνδεσμο ερωτηματολογίου για τον πελάτη. Αν υπάρχει ήδη ενεργός
    // ('sent'), τον κάνει 'superseded' πρώτα. lang: 'el' | 'en'. Resolve → {url, token}.
    sendIntake:function(c, lang){
      var self=this;
      if(!this.enabled || !this.user){ return Promise.reject(new Error('Πρέπει να είσαι συνδεδεμένος στο cloud για να στείλεις ερωτηματολόγιο.')); }
      if(!c || !c.id){ return Promise.reject(new Error('Δεν υπάρχει επιλεγμένος πελάτης.')); }
      var lg=(lang==='en')?'en':'el';
      return this.sb.auth.getSession().then(function(res){
        var session=(res&&res.data)?res.data.session:null;
        if(!session || !session.user){
          self.user=null; self._showLogin();
          throw new Error('Η σύνδεσή σου στο cloud έχει λήξει. Συνδέσου ξανά και ξαναπροσπάθησε.');
        }
        self.user=session.user;
        var uid=session.user.id;
        // 1) όσα ενεργά ('sent') → 'superseded'
        return self.sb.from('client_intake').update({status:'superseded'})
          .eq('dietitian_id',uid).eq('client_id',c.id).eq('status','sent').then(function(){
            // 2) νέα γραμμή
            var tok=genSecureToken();
            var prefill={ name:c.name||'', birthDate:c.birthDate||'', heightCm:(c.height!=null?c.height:null) };
            var row={ token:tok, dietitian_id:uid, client_id:c.id, client_name:c.name||'', status:'sent', lang:lg, prefill:prefill };
            return self.sb.from('client_intake').insert(row).then(function(res2){
              if(res2.error){
                var detail=[res2.error.code,res2.error.details,res2.error.hint].filter(Boolean).join(' — ');
                if(/row-level security/i.test(res2.error.message||''))
                  throw new Error('Δεν επιτρέπεται η αποθήκευση (κανόνας ασφαλείας της βάσης). Χρειάζεται έλεγχος στο Supabase.'+(detail?' ['+detail+']':''));
                if(/client_intake|does not exist|relation/i.test(res2.error.message||''))
                  throw new Error('Ο πίνακας client_intake δεν βρέθηκε — τρέξε το sql/2026-08-30_client_intake.sql στο Supabase.'+(detail?' ['+detail+']':''));
                throw new Error('Απέτυχε η δημιουργία του συνδέσμου. Δοκίμασε ξανά.'+(res2.error.message?' ['+res2.error.message+']':''));
              }
              c.intakeToken=tok;
              c.intakeLang=lg;
              c.intakeStatus='sent';
              c.intakeSentAt=new Date().toISOString();
              delete c.intakeSubmittedAt;
              delete c.intakeApplied; // Phase 2c: νέο ερωτηματολόγιο ⇒ ξανά μη-εφαρμοσμένο
              c._intakeFetchedAt=Date.now();
              try{ if(typeof save==='function') save(); }catch(e){}
              return { url:self.INTAKE_BASE+'?t='+tok, token:tok };
            });
          });
      });
    },

    // Διαβάζει την τρέχουσα κατάσταση του ενεργού συνδέσμου του πελάτη από τη βάση.
    // Ενημερώνει c.intakeStatus / c.intakeSubmittedAt. Resolve → true αν κάτι άλλαξε
    // σε σχέση με την cache (ώστε ο caller να ξανακάνει render), αλλιώς false.
    fetchIntakeStatus:function(c){
      var self=this;
      if(!this.enabled || !this.user || !c || !c.intakeToken) return Promise.resolve(false);
      return this.sb.from('client_intake').select('status,submitted_at').eq('token',c.intakeToken).maybeSingle().then(function(res){
        c._intakeFetchedAt=Date.now();
        if(res.error || !res.data) return false;
        var changed = (c.intakeStatus!==res.data.status) || (c.intakeSubmittedAt!==res.data.submitted_at);
        c.intakeStatus=res.data.status;
        c.intakeSubmittedAt=res.data.submitted_at||null;
        if(changed){ try{ if(typeof save==='function') save(); }catch(e){} }
        return changed;
      }).catch(function(){ return false; });
    },

    // Μαζικός έλεγχος κατάστασης για ΟΛΑ τα εκκρεμή ('sent') ερωτηματολόγια σε μία κλήση —
    // τροφοδοτεί το σήμα «εκκρεμεί» στην Αρχική (Upgrades Phase 2d) χωρίς να περιμένει να
    // ανοίξει ο διαιτολόγος κάθε πελάτη. Ενημερώνει c.intakeStatus/c.intakeSubmittedAt όπου
    // άλλαξε, ξανασχεδιάζει roster + Αρχική. Resolve → true αν κάτι άλλαξε.
    refreshIntakeStatuses:function(){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve(false);
      var pend=(window.clients||[]).filter(function(c){ return c && c.intakeToken && c.intakeStatus==='sent' && !c.deleted; });
      if(!pend.length) return Promise.resolve(false);
      var tokens=pend.map(function(c){ return c.intakeToken; });
      return this.sb.from('client_intake').select('token,status,submitted_at').in('token',tokens).then(function(res){
        if(res.error){ console.error('[CLOUD] refreshIntakeStatuses', res.error); return false; }
        var byTok={}; (res.data||[]).forEach(function(r){ byTok[r.token]=r; });
        var changed=false;
        pend.forEach(function(c){
          var r=byTok[c.intakeToken]; if(!r) return;
          if(c.intakeStatus!==r.status || c.intakeSubmittedAt!==(r.submitted_at||null)){
            c.intakeStatus=r.status; c.intakeSubmittedAt=r.submitted_at||null; c._intakeFetchedAt=Date.now(); changed=true;
          }
        });
        if(changed){
          try{ if(typeof save==='function') save(); }catch(e){}
          if(typeof renderSB==='function') renderSB();
          if(curId===null && curTab===0 && typeof renderHome==='function') renderHome();
        }
        return changed;
      }).catch(function(e){ console.error('[CLOUD] refreshIntakeStatuses network', e && e.message); return false; });
    },

    // Διαβάζει τις ΠΛΗΡΕΙΣ απαντήσεις (payload jsonb) του υποβληθέντος ερωτηματολογίου —
    // για το read-back panel στην καρτέλα πελάτη (Upgrades Phase 2b). Δεν γράφει τίποτα
    // στον πελάτη· ο caller (js/client-editor/intake.js) κρατά runtime-only cache ώστε το
    // whole-blob save στο cloud να μη φουσκώνει. Resolve → payload object | null.
    fetchIntakePayload:function(c){
      if(!this.enabled || !this.user || !c || !c.intakeToken) return Promise.resolve(null);
      return this.sb.from('client_intake').select('payload,status').eq('token',c.intakeToken).maybeSingle().then(function(res){
        if(res.error || !res.data || res.data.status!=='submitted') return null;
        return res.data.payload||null;
      }).catch(function(){ return null; });
    },

    // ── 📒 ΗΜΕΡΟΛΟΓΙΟ ΦΑΓΗΤΟΥ (imerologio.html) ──────────────────────────
    // Πίνακας food_diary (μία γραμμή ανά αποστολή, ίδιο μοτίβο με client_intake): ο
    // διαιτολόγος διαβάζει/γράφει απευθείας (RLS)· ο πελάτης μόνο μέσω των RPC
    // get_food_diary / save_food_diary_day. 4 εβδομάδες από start_date (= μέρα αποστολής).
    // entries = του πελάτη, comments = δικά μας (τα βλέπει ο πελάτης), notes = μόνο δικά μας.
    // Βλ. sql/2026-10-19_food_diary.sql.
    FOOD_DIARY_BASE:'https://feedyourhealth.github.io/imerologio.html',
    FOOD_DIARY_WEEKS:4,

    _sessionUid:function(){
      var self=this;
      return this.sb.auth.getSession().then(function(res){
        var session=(res&&res.data)?res.data.session:null;
        if(!session || !session.user){
          self.user=null; self._showLogin();
          throw new Error('Η σύνδεσή σου στο cloud έχει λήξει. Συνδέσου ξανά και ξαναπροσπάθησε.');
        }
        self.user=session.user;
        return session.user.id;
      });
    },
    _diaryErr:function(err, fallback){
      var detail=[err.code,err.details,err.hint].filter(Boolean).join(' — ');
      if(/row-level security/i.test(err.message||''))
        return new Error('Δεν επιτρέπεται η αποθήκευση (κανόνας ασφαλείας της βάσης). Χρειάζεται έλεγχος στο Supabase.'+(detail?' ['+detail+']':''));
      if(/food_diary|does not exist|relation/i.test(err.message||''))
        return new Error('Ο πίνακας food_diary δεν βρέθηκε — τρέξε το sql/2026-10-19_food_diary.sql στο Supabase.'+(detail?' ['+detail+']':''));
      return new Error(fallback+(err.message?' ['+err.message+']':''));
    },

    // ΝΕΟ ημερολόγιο για τον πελάτη: όσα ενεργά ('active') → 'superseded', νέα γραμμή με
    // start_date = σήμερα. lang: 'el' | 'en'. Resolve → {url, token}.
    sendFoodDiary:function(c, lang){
      var self=this;
      if(!this.enabled || !this.user){ return Promise.reject(new Error('Πρέπει να είσαι συνδεδεμένος στο cloud για να στείλεις ημερολόγιο.')); }
      if(!c || !c.id){ return Promise.reject(new Error('Δεν υπάρχει επιλεγμένος πελάτης.')); }
      var lg=(lang==='en')?'en':'el';
      return this._sessionUid().then(function(uid){
        return self.sb.from('food_diary').update({status:'superseded'})
          .eq('dietitian_id',uid).eq('client_id',c.id).eq('status','active').then(function(){
            var tok=genSecureToken();
            var start=foodDiaryTodayStr();
            var row={ token:tok, dietitian_id:uid, client_id:c.id, client_name:c.name||'', status:'active', lang:lg, start_date:start, weeks:self.FOOD_DIARY_WEEKS };
            return self.sb.from('food_diary').insert(row).then(function(res){
              if(res.error) throw self._diaryErr(res.error,'Απέτυχε η δημιουργία του ημερολογίου. Δοκίμασε ξανά.');
              c.diaryToken=tok;
              c.diaryLang=lg;
              c.diaryStatus='active';
              c.diaryStart=start;
              c.diaryWeeks=self.FOOD_DIARY_WEEKS;
              c.diarySentAt=new Date().toISOString();
              c.diaryDays=0;
              delete c.diaryLastEntryAt;
              delete c.diarySeenAt;
              try{ if(typeof save==='function') save(); }catch(e){}
              return { url:self.FOOD_DIARY_BASE+'?t='+tok, token:tok };
            });
          });
      });
    },

    // Ολόκληρη η γραμμή του τρέχοντος ημερολογίου (entries + comments + notes). Ενημερώνει
    // τα σύντομα πεδία στον πελάτη (status / diaryDays / diaryLastEntryAt) — τα ίδια τα
    // κείμενα ΔΕΝ μπαίνουν στο blob του πελάτη. Resolve → row | null.
    fetchFoodDiary:function(c){
      if(!this.enabled || !this.user || !c || !c.diaryToken) return Promise.resolve(null);
      return this.sb.from('food_diary').select('id,status,lang,start_date,weeks,entries,comments,notes,goals,goal_msg,photo_count,sent_at,last_entry_at')
        .eq('token',c.diaryToken).maybeSingle().then(function(res){
          if(res.error || !res.data) return null;
          foodDiaryApplySummary(c,res.data);
          return res.data;
        }).catch(function(){ return null; });
    },

    // Μαζικός έλεγχος για όλα τα ενεργά ημερολόγια — τροφοδοτεί την κουκκίδα «νέα καταγραφή»
    // στην κάρτα χωρίς να ανοίξει ο διαιτολόγος κάθε πελάτη. Resolve → true αν κάτι άλλαξε.
    refreshFoodDiaryStatuses:function(){
      if(!this.enabled || !this.user) return Promise.resolve(false);
      var act=(window.clients||[]).filter(function(c){ return c && c.diaryToken && c.diaryStatus==='active' && !c.deleted; });
      if(!act.length) return Promise.resolve(false);
      return this.sb.from('food_diary').select('id,token,status,start_date,weeks,entries,goals,photo_count,last_entry_at').in('token',act.map(function(c){return c.diaryToken;})).then(function(res){
        if(res.error){ console.error('[CLOUD] refreshFoodDiaryStatuses', res.error); return false; }
        var byTok={}; (res.data||[]).forEach(function(r){ byTok[r.token]=r; });
        var changed=false;
        act.forEach(function(c){ var r=byTok[c.diaryToken]; if(r && foodDiaryApplySummary(c,r)) changed=true; });
        if(changed){
          try{ if(typeof save==='function') save(); }catch(e){}
          if(typeof getC==='function' && act.indexOf(getC())>=0 && typeof renderMain==='function' && !document.getElementById('fd-overlay')) renderMain();
        }
        return changed;
      }).catch(function(e){ console.error('[CLOUD] refreshFoodDiaryStatuses network', e && e.message); return false; });
    },

    // Γράφει μόνο στήλες του διαιτολόγου (ο πελάτης δεν τις αγγίζει ποτέ): comments, notes,
    // goals (🎯 έως 3 στόχοι) και goal_msg (μήνυμα κάτω από τους στόχους, το βλέπει ο πελάτης).
    saveFoodDiaryField:function(c, field, value){
      var self=this;
      if(['comments','notes','goals','goal_msg'].indexOf(field)<0) return Promise.reject(new Error('bad field'));
      if(!this.enabled || !this.user || !c || !c.diaryToken) return Promise.reject(new Error('Πρέπει να είσαι συνδεδεμένος στο cloud.'));
      var upd={}; upd[field]=(field==='goal_msg')?String(value||''):(field==='goals'?(value||[]):(value||{}));
      return this.sb.from('food_diary').update(upd).eq('token',c.diaryToken).then(function(res){
        if(res.error) throw self._diaryErr(res.error,'Δεν αποθηκεύτηκε. Δοκίμασε ξανά.');
        return true;
      });
    },

    // 📷 Φωτογραφίες γευμάτων (sql/2026-12-11_food_diary_photos_goals.sql): γραμμές με μικρογραφία
    // για ένα εύρος ημερών· η πλήρης φωτογραφία είναι σε ιδιωτικό bucket και κατεβαίνει μόνο όταν
    // την ανοίξεις (download → data: URL, γιατί η CSP της εφαρμογής δέχεται μόνο data: εικόνες).
    FOOD_DIARY_PHOTO_BUCKET:'food-diary-photos',
    fetchFoodDiaryPhotos:function(c, from, to){
      if(!this.enabled || !this.user || !c || !c.diaryId) return Promise.resolve([]);
      return this.sb.from('food_diary_photo').select('id,day,slot,path,thumb,created_at')
        .eq('diary_id',c.diaryId).gte('day',from).lte('day',to).order('created_at',{ascending:true})
        .then(function(res){
          if(res.error){ console.error('[CLOUD] fetchFoodDiaryPhotos', res.error); return []; }
          return (res.data||[]).filter(function(r){ return r.day>=from && r.day<=to; });
        }).catch(function(){ return []; });
    },
    downloadFoodDiaryPhoto:function(path){
      if(!this.enabled || !this.user) return Promise.reject(new Error('Πρέπει να είσαι συνδεδεμένος στο cloud.'));
      return this.sb.storage.from(this.FOOD_DIARY_PHOTO_BUCKET).download(path).then(function(res){
        if(res.error || !res.data) throw new Error('Η φωτογραφία δεν κατέβηκε'+(res.error&&res.error.message?' ['+res.error.message+']':''));
        return new Promise(function(ok,ko){
          var fr=new FileReader(); fr.onload=function(){ ok(fr.result); }; fr.onerror=function(){ ko(new Error('Η φωτογραφία δεν διαβάστηκε.')); };
          fr.readAsDataURL(res.data);
        });
      });
    },

    // ⏹ Τερματισμός: το λινκ μένει μόνο για ανάγνωση.
    endFoodDiary:function(c){
      var self=this;
      if(!this.enabled || !this.user || !c || !c.diaryToken) return Promise.reject(new Error('Πρέπει να είσαι συνδεδεμένος στο cloud.'));
      return this.sb.from('food_diary').update({status:'ended'}).eq('token',c.diaryToken).then(function(res){
        if(res.error) throw self._diaryErr(res.error,'Δεν έγινε ο τερματισμός. Δοκίμασε ξανά.');
        c.diaryStatus='ended';
        try{ if(typeof save==='function') save(); }catch(e){}
        return true;
      });
    },

    // JSON.stringify με ταξινομημένα keys σε κάθε επίπεδο — έτσι το hash δεν αλλάζει μόνο και μόνο επειδή
    // η σειρά των keys άλλαξε (π.χ. το jsonb column στο Supabase ΔΕΝ εγγυάται διατήρηση της αρχικής σειράς
    // keys όταν αποθηκεύει/επιστρέφει ένα object — ένα Cloud.load() μετά τη δημοσίευση θα έδειχνε "ξεπερασμένο"
    // σύνδεσμο ακόμα κι αν το πλάνο είναι byte-για-byte το ίδιο περιεχόμενο).
    _stableStringify:function(v){
      if(v===null || typeof v!=='object') return JSON.stringify(v);
      var self=this;
      if(Array.isArray(v)) return '['+v.map(function(x){return self._stableStringify(x);}).join(',')+']';
      var keys=Object.keys(v).sort();
      return '{'+keys.map(function(k){ return JSON.stringify(k)+':'+self._stableStringify(v[k]); }).join(',')+'}';
    },
    // Απλό, μη κρυπτογραφικό hash — μόνο για να εντοπίζουμε ότι το πλάνο άλλαξε μετά τη δημοσίευση, χωρίς να διπλασιάζουμε το αποθηκευμένο μέγεθος με ολόκληρο clone.
    _hashPlan:function(weekPlan){
      var str=this._stableStringify(weekPlan||{}), h=0;
      for(var i=0;i<str.length;i++){ h=(Math.imul(31,h)+str.charCodeAt(i))|0; }
      return h;
    },

    // Το πλάνο δημοσιεύτηκε αλλά έχει επεξεργαστεί έκτοτε — ο σύνδεσμος του πελάτη δείχνει παλιά δεδομένα.
    // Αν το αποθηκευμένο hash είναι από ΠΑΛΙΟΤΕΡΗ έκδοση του αλγορίθμου (_publishedPlanHashVer δεν ταιριάζει
    // με το τρέχον HASH_VER), δεν το θεωρούμε "ξεπερασμένο" — απλά δεν ξέρουμε ακόμα, μέχρι την επόμενη
    // πραγματική δημοσίευση να ξαναγράψει hash+version με τον τρέχοντα αλγόριθμο.
    isStale:function(c){
      return !!(c && c.shareToken && c._publishedPlanHash!=null && c._publishedPlanHashVer===this.HASH_VER && this._planHashFor(c)!==c._publishedPlanHash);
    },
    // Τι «είναι» το link του πελάτη: το ημερήσιο πλάνο, ή (🧩 Μενού επιλογών) λίστες + στόχοι γευμάτων.
    // Αλλαγή τύπου (ημερήσιο ↔ μενού) αλλάζει το hash → το link φαίνεται «ξεπερασμένο», σωστά.
    _planHashFor:function(c){
      if(c&&c.planMode==='mix'&&c.mixMenu&&typeof mixHashInput==='function') return this._hashPlan(mixHashInput(c));
      return this._hashPlan(c&&c.weekPlan);
    },

    // Μετατρέπει τον πελάτη σε καθαρό read-only snapshot για το portal.
    _buildSnapshot:function(c){
      var t=(typeof calcTDEE==='function')?calcTDEE(c):{};
      // lang-aware helpers — μεταφράζουν ονόματα τροφίμων/γευμάτων/ημερών μία φορά, στη γλώσσα του
      // πελάτη (c.lang), κατά το publish. Το plan.html είναι standalone αρχείο χωρίς πρόσβαση στη
      // βάση FOODS/EN_MEAL_NAMES, οπότε η μετάφραση περιεχομένου ΠΡΕΠΕΙ να γίνει εδώ, όχι client-side.
      // Σκόπιμα ΔΕΝ μεταφράζεται το matchTimeBucket (πρωί/μεσημέρι/απόγευμα/βράδυ) — το plan.html's
      // MATCH_TIME_H lookup είναι keyed σε αυτές τις ελληνικές λέξεις για τον υπολογισμό πριν/μετά
      // τον αγώνα· μια μεταφρασμένη τιμή θα έσπαγε σιωπηλά αυτόν τον υπολογισμό.
      // lang: γενικεύτηκε από binary isEn ώστε να καλύπτει ru/tr (βλ. [[dietologist-ru-tr-portal-prep]]) —
      // κάθε άγνωστη/λείπουσα τιμή c.lang πέφτει σε 'el', ποτέ σε μισομεταφρασμένη κατάσταση.
      var lang=(['en','ru','tr'].indexOf(c.lang)>-1)?c.lang:'el';
      var EN_DOW=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
      var RU_DOW=['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
      var TR_DOW=['Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi','Pazar'];
      var EL_DOW=['Δευτέρα','Τρίτη','Τετάρτη','Πέμπτη','Παρασκευή','Σάββατο','Κυριακή'];
      var DAYS=({el:EL_DOW,en:EN_DOW,ru:RU_DOW,tr:TR_DOW})[lang];
      function fName(n){return (lang!=='el'&&typeof FOODS!=='undefined'&&FOODS[n]&&FOODS[n][lang])||n;}
      var MEAL_NAME_DICTS={en:(typeof EN_MEAL_NAMES!=='undefined'?EN_MEAL_NAMES:null),ru:(typeof RU_MEAL_NAMES!=='undefined'?RU_MEAL_NAMES:null),tr:(typeof TR_MEAL_NAMES!=='undefined'?TR_MEAL_NAMES:null)};
      var MEAL_FALLBACK={el:'Γεύμα',en:'Meal',ru:'Приём пищи',tr:'Öğün'};
      function mLabel(n){var dict=MEAL_NAME_DICTS[lang]; return (n&&dict&&dict[n])||n||MEAL_FALLBACK[lang];}
      var TIMES={
        'Πρωινό':(c.mealTimes&&c.mealTimes.breakfast)||'08:00',
        'Ενδιάμεσο':(c.mealTimes&&c.mealTimes.snack)||'11:00',
        'Δεκατιανό':(c.mealTimes&&c.mealTimes.snack)||'11:00',
        'Μεσημεριανό':(c.mealTimes&&c.mealTimes.lunch)||'13:00',
        'Απογευματινό':(c.mealTimes&&c.mealTimes.snack2)||'17:00',
        'Βραδινό':(c.mealTimes&&c.mealTimes.dinner)||'20:00'
      };
      function shortName(n){return String(n||'').replace(/\s*\([^)]*\)\s*/g,' ').replace(/\s+/g,' ').trim();}
      function macro(n,g){return (typeof cm==='function')?cm(n,g):{k:0,p:0,c:0,f:0};}
      // Στρογγύλεμα γραμμαρίων για τον σύνδεσμο: ≥100 → δεκάδα, ≥20 → πεντάδα, κάτω από 20 ως έχει.
      function linkRoundG(g){ g=+g||0; return g>=100?Math.round(g/10)*10:(g>=20?Math.round(g/5)*5:Math.round(g)); }
      // Όνομα πιάτου για την κάρτα γεύματος του συνδέσμου (βλ. dm.forEach παρακάτω). `foods` = τα ήδη
      // μεταφρασμένα τρόφιμα του snapshot (ίδια σειρά με meal.foods).
      // «&» και όχι «με»: τα ονόματα τροφίμων είναι σε ονομαστική («Φακές με Τόνος» ✗).
      function linkMealTitle(meal,foods){
        var mf=meal.foods||[];
        var topOf=function(list){var b=null,bk=-1;list.forEach(function(f){var k=macro(f.n,f.g).k||0;if(k>bk){bk=k;b=f.n;}});return b;};
        if(lang==='el'&&meal.recipeId&&typeof findRecipeById==='function'){
          var r=null; try{r=findRecipeById(meal.recipeId);}catch(e){}
          // Μόνο αν η συνταγή ταιριάζει ακόμα με το γεύμα (τα υλικά μπορεί να άλλαξαν μετά): το κύριο
          // υλικό της συνταγής είναι στο γεύμα, το κύριο υλικό του γεύματος είναι στη συνταγή, και
          // τουλάχιστον τα μισά υλικά της συνταγής υπάρχουν.
          if(r&&r.name&&(r.foods||[]).length){
            var names=mf.map(function(f){return f.n;}),rn=r.foods.map(function(x){return x.n;});
            var hit=rn.filter(function(n){return names.indexOf(n)>=0;}).length;
            if(hit*2>=rn.length&&names.indexOf(topOf(r.foods))>=0&&rn.indexOf(topOf(mf))>=0) return r.name;
          }
        }
        var idx=mf.map(function(f,i){return {i:i,k:macro(f.n,f.g).k||0,g:+f.g||0};});
        var main=idx.filter(function(x){return x.g>=20;});
        if(!main.length) main=idx;
        main=main.sort(function(a,b){return b.k-a.k;}).slice(0,2).sort(function(a,b){return a.i-b.i;});
        var nm=main.map(function(x){return foods[x.i]?shortName(foods[x.i].name):'';}).filter(Boolean);
        return nm.join(' & ');
      }

      // Αποκλεισμοί/αλλεργίες του πελάτη — ίδια λίστα με αυτή που ήδη φιλτράρει τον γεννήτορα πλάνου,
      // ώστε μια «εναλλακτική» πρόταση από τη βιβλιοθήκη ΑΛΛΟΥ πελάτη να μην περιέχει κάτι που αυτός αποφεύγει.
      var altExcl=(c.foodExclude||[]).slice();
      if(c.foodExclusions && Array.isArray(c.foodExclusions)){
        c.foodExclusions.forEach(function(food){ if(altExcl.indexOf(food)===-1)altExcl.push(food); });
      }
      if(c.allergies && typeof parseAllergies==='function'){
        parseAllergies(c.allergies).forEach(function(a){ if(altExcl.indexOf(a)===-1)altExcl.push(a); });
      }
      // Φίλτρο εναλλακτικών = η ΙΔΙΑ πλήρης λίστα που χρησιμοποιεί το genPlan (+ «Όχι…» στις Προτιμήσεις
      // + ιατρικά πρωτόκολλα). Ξεχωριστή από το altExcl, γιατί εκείνο τροφοδοτεί και τα chips
      // «Το πλάνο σου, προσαρμοσμένο» — δεν θέλουμε 40 νέα chips από μια φράση «όχι κρέας».
      var altFilterExcl=altExcl.slice();
      if(typeof buildEffectiveExclusionList==='function'){
        buildEffectiveExclusionList(c).forEach(function(x){ if(altFilterExcl.indexOf(x)===-1)altFilterExcl.push(x); });
      }
      // + απαγορευμένες κατηγορίες του τύπου διατροφής (ίδιοι κανόνες/εξαιρέσεις ημέρας με το
      // applyDietTypeCategorySafetyNet) — ώστε ένα πρότυπο με λάθος ετικέτα να μη φτάσει στον πελάτη.
      var altForbidCats=(typeof DIET_TYPE_FORBIDDEN_CATS!=='undefined'&&DIET_TYPE_FORBIDDEN_CATS[c.dietType])||[];
      function altBlockedByDiet(foods,d){
        if(!altForbidCats.length||typeof foodBlockedByDietCats!=='function')return false;
        var catEx=(c.dietExceptionDays&&(c.dietExceptionDays[d]||c.dietExceptionDays[String(d)]))||[];
        var foodEx=(c.dietFoodExceptionDays&&(c.dietFoodExceptionDays[d]||c.dietFoodExceptionDays[String(d)]))||[];
        var dayCats=altForbidCats.filter(function(cat){ return catEx.indexOf(cat)===-1; });
        return (foods||[]).some(function(f){ return foodEx.indexOf(f.n)===-1 && foodBlockedByDietCats(f.n,c.dietType,dayCats); });
      }
      // 🔔 day.fast — ορθόδοξη νηστεία και ΚΑΜΙΑ εξαίρεση «πιάτου» (κρέας/ψάρι/αυγά/γαλακτοκομικά) τη μέρα d.
      // Ίδια λίστα κατηγοριών με το DISH_LEVEL_EXC_CATS του genPlan (το λάδι μόνο δεν «σπάει» τη νηστεία).
      var FAST_BREAK_CATS=['Κρέας','Ψάρια','Αυγά/Γαλακτ.','Γαλακτοκομικά'];
      function isFastDay(d){
        if(c.dietType!=='orthodox_fasting')return false;
        var catEx=(c.dietExceptionDays&&(c.dietExceptionDays[d]||c.dietExceptionDays[String(d)]))||[];
        var foodEx=(c.dietFoodExceptionDays&&(c.dietFoodExceptionDays[d]||c.dietFoodExceptionDays[String(d)]))||[];
        if(catEx.some(function(cat){return FAST_BREAK_CATS.indexOf(cat)!==-1;}))return false;
        if(foodEx.some(function(fn){var fd=(typeof FOODS!=='undefined')&&FOODS[fn];return fd&&FAST_BREAK_CATS.indexOf(fd.cat)!==-1;}))return false;
        return true;
      }
      // Δεξαμενή εναλλακτικών — χτίζεται ΜΙΑ φορά για όλη την εβδομάδα (βλ. buildAlternatesPool).
      var altPool=null, altWeekSeen={};   // altWeekSeen: τι έχει ήδη προταθεί αυτή την εβδομάδα (ποικιλία, 2026-11-17)
      if(typeof buildAlternatesPool==='function'){ try{ altPool=buildAlternatesPool(c, altFilterExcl); }catch(e){ console.error('[snapshot] alternates pool failed:',e); } }

      // #1 — ομαδοποίηση των auto-αποκλεισμένων μιας κατηγορίας (π.χ. "όχι κόκκινο κρέας" → 14 ονόματα)
      // σε ΕΝΑ chip, ώστε η κάρτα «Το πλάνο σου, προσαρμοσμένο» στο plan.html να μη δείχνει 16 κόκκινα
      // chips. Στοιχείο = string (μεμονωμένο) ή {label, items:[...]} (ομάδα ≥3 τροφίμων της κατηγορίας).
      // Το plan.html δέχεται και τα δύο + παλιά snapshots (καθαρό array με strings).
      var EXCL_GROUP_DEFS=[
        {lbl:{el:'Κόκκινο κρέας',en:'Red meat',ru:'Красное мясо',tr:'Kırmızı et'},
         fn:(typeof redMeatFoodsList==='function'?redMeatFoodsList:null)},
        {lbl:{el:'Γαλακτοκομικά',en:'Dairy',ru:'Молочные продукты',tr:'Süt ürünleri'},
         fn:(typeof dairyFoodsList==='function'?dairyFoodsList:null)}
      ];
      var groupedExcl=(function(){
        var out=[], taken={};
        // ⚠️ Αλλεργίες πρώτες, ως ομάδες — δεν βρίσκονται στο altExcl (δεν γράφονται στο c.foodExclude,
        // βλ. ALLERGY_GROUP_DEFS στο js/plan-gen/exclusions.js).
        if(typeof clientAllergyKeys==='function'){
          var ALG_PFX={el:'Αλλεργία: ',en:'Allergy: ',ru:'Аллергия: ',tr:'Alerji: '};
          clientAllergyKeys(c).forEach(function(k){
            var ad=allergyDef(k), items=(QUICK_EXCL[ad.group]||[]);
            items.forEach(function(x){ taken[x]=1; });
            out.push({label:(ALG_PFX[lang]||ALG_PFX.el)+(lang==='el'?ad.label:(ad.lbl[lang]||ad.label)), items:items.map(function(x){ return shortName(fName(x)); })});
          });
        }
        EXCL_GROUP_DEFS.forEach(function(g){
          if(!g.fn)return;
          var glist=[]; try{ glist=g.fn()||[]; }catch(e){ glist=[]; }
          var hit=altExcl.filter(function(x){ return glist.indexOf(x)>-1 && !taken[x]; });
          if(hit.length>=3){
            hit.forEach(function(x){ taken[x]=1; });
            out.push({label:(g.lbl[lang]||g.lbl.el), items:hit.map(function(x){ return shortName(fName(x)); })});
          }
        });
        altExcl.forEach(function(x){ if(!taken[x]) out.push(shortName(fName(x))); });
        return out;
      })();

      // ── Ημερήσια πλάνα ──
      var wp=c.weekPlan||{};
      // gLbl/tUnit: μεταφράζουν το "γρ." και τις μονάδες μέτρησης (φλ./τεμ./κ.σ./κ.γ./χούφτα κτλ, μέσω
      // του υπάρχοντος EN_UNITS) στην αγγλική έκδοση του πλάνου — πριν ο τρίτος tuFn ήταν πάντα identity,
      // οπότε οι ποσότητες έμεναν ελληνικές ακόμα και σε isEn=true (πραγματικό bug, βρέθηκε σε QA).
      var gLbl=({el:'γρ.',en:'g',ru:'г',tr:'g'})[lang];
      var UNIT_DICTS={en:(typeof EN_UNITS!=='undefined'?EN_UNITS:null),ru:(typeof RU_UNITS!=='undefined'?RU_UNITS:null),tr:(typeof TR_UNITS!=='undefined'?TR_UNITS:null)};
      function tUnit(u){var dict=UNIT_DICTS[lang]; return (dict&&dict[u])||u;}
      var fmtQ=(typeof fmtFoodQty==='function')?function(f){return fmtFoodQty(f,gLbl,tUnit);}:function(f){return {main:Math.round(f.g)+' '+gLbl,sub:''};};

      // 🥤 CHO Training Protocol (Phase 3) — per-training-day pre/during/post carb guidance,
      // pre-translated here (plan.html has no calc access). Emitted only when the dietitian has
      // opted the client in (c.choProtocol.enabled). Numbers come from the same computeCHOTargets
      // the dietitian sees in the day-targets panel.
      var CHO_TXT={
        el:{title:'Η διατροφή σου γύρω από την προπόνηση',pre:'Πριν',during:'Κατά',post:'Μετά',
          hBefore:'πριν',everyHr:'κάθε ώρα',within:'μέσα σε',mn:'′',perHr:'g/ώρα',approx:'~',
          na:'δεν χρειάζεται (σύντομη συνεδρία)',
          durEg:'π.χ. αθλητικό ποτό ή gel + νερό',
          why:'Γεμάτες αποθήκες ενέργειας πριν, σταθερή ενέργεια στη διάρκεια, γρήγορη ανάκαμψη μετά — χωρίς βάρος στο στομάχι.',
          note:'Το «Πριν» και το «Μετά» δεν είναι επιπλέον φαγητό. Είναι οδηγός για το πώς να τοποθετήσεις τα γεύματα του πλάνου σου γύρω από την προπόνηση.',
          foot:'Το «Κατά» είναι το μόνο που παίρνεις εκτός γευμάτων, και μόνο σε μεγάλη προπόνηση.'},
        en:{title:'Fuelling around your training',pre:'Before',during:'During',post:'After',
          hBefore:'before',everyHr:'every hour',within:'within',mn:' min',perHr:'g/hr',approx:'~',
          na:'not needed (short session)',
          durEg:'e.g. a sports drink or a gel + water',
          why:'Full energy stores before you start, steady energy through the session, fast recovery afterwards — without a heavy stomach.',
          note:'“Before” and “After” are not extra food. They are a guide for how to place the meals of your plan around your training.',
          foot:'“During” is the only thing you take outside your meals, and only in a long session.'},
        ru:{title:'Питание вокруг тренировки',pre:'До',during:'Во время',post:'После',
          hBefore:'до',everyHr:'каждый час',within:'в течение',mn:' мин',perHr:'г/час',approx:'~',
          na:'не требуется (короткая сессия)',
          durEg:'напр. спортивный напиток или гель + вода',
          why:'Полные запасы энергии до старта, ровная энергия во время, быстрое восстановление после — без тяжести в желудке.',
          note:'«До» и «После» — это не дополнительная еда. Это ориентир, как распределить приёмы пищи из вашего плана вокруг тренировки.',
          foot:'«Во время» — единственное, что вы принимаете помимо приёмов пищи, и только на длительной тренировке.'},
        tr:{title:'Antrenman çevresinde beslenme',pre:'Önce',during:'Sırasında',post:'Sonra',
          hBefore:'önce',everyHr:'her saat',within:'içinde',mn:' dk',perHr:'g/saat',approx:'~',
          na:'gerekmez (kısa seans)',
          durEg:'örn. spor içeceği veya jel + su',
          why:'Başlamadan önce dolu enerji depoları, seans boyunca istikrarlı enerji, sonrasında hızlı toparlanma — mideyi ağırlaştırmadan.',
          note:'“Önce” ve “Sonra” ekstra yemek değildir. Planındaki öğünleri antrenmanın çevresine nasıl yerleştireceğini gösteren bir rehberdir.',
          foot:'“Sırasında” öğünlerin dışında aldığın tek şeydir, o da yalnızca uzun antrenmanda.'}
      };
      var choTxt=CHO_TXT[lang]||CHO_TXT.el;
      function buildDayCho(dayIdx){
        if(!c.choProtocol||!c.choProtocol.enabled||typeof computeCHOTargets!=='function')return null;
        var cr=null; try{cr=computeCHOTargets(c,t,dayIdx);}catch(e){cr=null;}
        if(!cr||(!cr.isTrainingDay&&!cr.isMatchDay))return null;
        var leadH=Math.max(1,Math.round((cr.pre.leadMin||120)/60));
        return {
          title:choTxt.title, sessionStart:cr.sessionStart||'', why:choTxt.why, note:choTxt.note, foot:cr.during.applicable?choTxt.foot:'',
          pre:{grams:cr.pre.grams, time:cr.pre.timeLabel||'', label:choTxt.pre, sub:leadH+'h '+choTxt.hBefore},
          during:cr.during.applicable
            ? {applicable:true, perHour:cr.during.gramsPerHour, total:cr.during.totalGrams,
               label:choTxt.during, sub:choTxt.everyHr, unit:choTxt.perHr, approx:choTxt.approx, eg:choTxt.durEg}
            : {applicable:false, label:choTxt.during, sub:choTxt.na, eg:''},
          post:{grams:cr.post.grams, time:cr.post.timeLabel||'', label:choTxt.post,
                sub:choTxt.within+' '+(cr.post.windowMin||30)+choTxt.mn}
        };
      }

      // 🏃 Προπονήσεις της μέρας για τη γραμμή «Προπόνηση» του link (2026-11-12): [{n,m,t}] από τις
      // «Προπονήσεις (MET)» — n = όνομα (μόνο ελληνικά· τα MET ονόματα δεν έχουν μετάφραση, οπότε σε
      // en/ru/tr μένει κενό και το link γράφει τη γενική λέξη), m = λεπτά, t = ώρα. Μέρα προπόνησης
      // χωρίς MET (μόνο συντελεστής δραστηριότητας) → μία κενή εγγραφή με την ώρα από trainTimesByDay.
      function buildDayWorkouts(dayIdx){
        if(!(c.trainDays&&c.trainDays[dayIdx])) return [];
        var out=[];
        (c.metActivities||[]).forEach(function(ma){
          if(!ma||!(ma.days||[]).some(function(x){return +x===dayIdx;})) return;
          out.push({n:lang==='el'?(ma.name||''):'', m:+ma.mins||0, t:ma.time||''});
        });
        if(!out.length) out.push({n:'', m:0, t:(c.trainTimesByDay&&c.trainTimesByDay[dayIdx])||''});
        out.sort(function(a,b){return (a.t||'99')<(b.t||'99')?-1:1;});
        return out;
      }

      var days=[];
      for(var d=0; d<7; d++){
        var dm=wp[d]||[];
        var meals=[], dayK=0, dP=0,dC=0,dF=0,dFi=0;
        // Bug: κάθε μέρα έχει (συνήθως) ΔΥΟ γεύματα με το ίδιο literal name 'Ενδιάμεσο' (πρωινό +
        // απογευματινό ενδιάμεσο — genPlan() τα δημιουργεί έτσι, βλ. [[dietologist-reordermeals-bug]]),
        // και σπανιότερα τρίτο (π.χ. διπλή προπόνηση στην ίδια μέρα), αλλά το TIMES lookup παρακάτω γίνεται
        // by-name, οπότε όλα έπαιρναν την ίδια ώρα (c.mealTimes.snack) στο client link, ενώ το modal
        // «Ώρες Γευμάτων» έχει ξεχωριστά πεδία snack/snack2/snack3. snackSeen μετράει πόσα 'Ενδιάμεσο'/
        // 'Δεκατιανό' έχουμε ήδη περάσει μέσα στην ίδια μέρα ώστε το καθένα να πάρει τη σωστή ώρα.
        // Όσπρια χωρίς "(βρ.)" στο όνομα (LEGUME_FOODS_LST): οι τιμές τους είναι για βρασμένα, οπότε
        // το plan.html δείχνει «βρασμένο βάρος» δίπλα στην ποσότητα — αλλιώς ο πελάτης ζυγίζει ξερά (~2,3×).
        function ckFood(o,n){ if(typeof LEGUME_FOODS_LST!=='undefined'&&LEGUME_FOODS_LST.indexOf(n)>=0)o.ck=1; return o; }
        var snackSeen=0;
        dm.forEach(function(meal){
          var foods=[], mk=0,mp=0,mc=0,mf=0,mfi=0;
          (meal.foods||[]).forEach(function(f){
            var v=macro(f.n,f.g);
            mk+=v.k; mp+=v.p; mc+=v.c; mf+=v.f; mfi+=(v.fi||0);
            // Στρογγυλές ποσότητες ΜΟΝΟ για τον σύνδεσμο (2026-11-22): 207 → 210 γρ., 47 → 45 γρ.· οι
            // θερμίδες/μακρο (mk…) μένουν από τα ακριβή γραμμάρια. «<¼ φλ. (15γρ.)» → σκέτο «15γρ.».
            var gR=linkRoundG(f.g);
            var q=fmtQ({n:f.n,g:gR,u:f.u});
            if(/^<¼/.test(q.main)) q={main:gR+gLbl,sub:''};
            foods.push(ckFood({name:fName(f.n), qty:q.main, sub:q.sub||'', g:gR},f.n));
          });
          dayK+=mk; dP+=mp; dC+=mc; dF+=mf; dFi+=mfi;
          // Τίτλος κάρτας = όνομα πιάτου (2026-11-22), όχι τα 3 πρώτα υλικά με ποσότητες (τα υλικά
          // γράφονται ήδη από κάτω). Ο τίτλος της συνταγής όταν το γεύμα είναι συνταγή (μόνο ελληνικά —
          // οι συνταγές δεν έχουν μετάφραση), αλλιώς τα 2 κύρια υλικά (περισσότερες θερμίδες, ≥20 γρ.).
          var title=linkMealTitle(meal,foods);
          var alternates=[], altSpares=[];
          if(altPool){
            // 6 = 3 ορατές + 3 ρεζέρβες (altSpares): όταν ο πελάτης πατά 👎 «Όχι για μένα» σε μία, το
            // plan.html βάζει αμέσως την επόμενη ρεζέρβα στη θέση της (2026-11-17). Μόνο οι 3 μετράνε στην ποικιλία.
            pickMealAlternates(altPool, meal, c, mk, 6, function(foods){ return altBlockedByDiet(foods,d); }, altWeekSeen, 3).forEach(function(a, ai){
              var af=[], ak=0, ap=0, ac=0, aF=0;
              (a.foods||[]).forEach(function(f){
                var v=macro(f.n,f.g);
                ak+=v.k; ap+=v.p; ac+=v.c; aF+=v.f;
                var q=fmtQ(f);
                af.push(ckFood({name:shortName(fName(f.n)), qty:q.main, sub:q.sub||''},f.n));
              });
              var altTitle=af.map(function(x){return x.name;}).slice(0,3).join(', ')+(af.length>3?'…':'');
              // el/k/macros (2026-10-12): για το «Αυτό έφαγα» — el = ελληνικός τίτλος (ό,τι βλέπει ο
              // διαιτολόγος στην Πρόοδο, ανεξάρτητα από τη γλώσσα του link), k = [[τρόφιμο,γρ.]] ώστε το
              // «Βάλε στο πλάνο» να ξέρει ακριβώς τι να βάλει, macros = για τα σύνολα της Αρχικής του πελάτη.
              (ai<3?alternates:altSpares).push({name:altTitle, el:mealShortTitle(a.foods), kcal:Math.round(ak),
                macros:{p:Math.round(ap),c:Math.round(ac),f:Math.round(aF)},
                k:(a.foods||[]).map(function(f){return [f.n,Math.round(f.g)];}), foods:af});
            });
          }
          var mealTime;
          if(meal.name==='Ενδιάμεσο'||meal.name==='Δεκατιανό'){
            snackSeen++;
            // 1η εμφάνιση→snack, 2η→snack2, 3η+→snack3 (π.χ. διπλή προπόνηση στην ίδια μέρα). Πάνω
            // από 3 'Ενδιάμεσα' στην ίδια μέρα είναι εξαιρετικά σπάνιο· η 4η+ επαναχρησιμοποιεί το snack3.
            if(snackSeen>=3) mealTime=(c.mealTimes&&c.mealTimes.snack3)||'21:00';
            else if(snackSeen===2) mealTime=(c.mealTimes&&c.mealTimes.snack2)||'17:00';
            else mealTime=TIMES[meal.name]||'';
          } else {
            mealTime=TIMES[meal.name]||'';
          }
          meals.push({
            label:mLabel(meal.name),
            time:mealTime,
            title:title,
            elTitle:mealShortTitle(meal.foods),   // ελληνικός τίτλος + slot: καταγράφονται με το «Αυτό έφαγα»
            slot:meal.name||'',
            // Όνομα έτοιμου/branded πιάτου — γραμμή-τίτλος πάνω από τα υλικά ώστε ο πελάτης να το
            // παραγγείλει με το όνομά του. Μένει αυτούσιο σε κάθε γλώσσα (brand name, δεν μεταφράζεται).
            dishLabel:(meal.dishLabels&&meal.dishLabels.length)?meal.dishLabels.join(' + '):'',
            kcal:Math.round(mk),
            macros:{p:Math.round(mp),c:Math.round(mc),f:Math.round(mf)},
            foods:foods,
            alternates:alternates,
            altSpares:altSpares   // 👎 ρεζέρβες — το plan.html τις δείχνει μόνο όταν κρυφτεί κάποια από τις 3
          });
        });
        days.push({
          label:DAYS[d],
          isTrain:!!(c.trainDays&&c.trainDays[d]),
          isMatch:!!(c.matchDays&&c.matchDays[d]),
          matchTime:c.matchTimeBucket||'απόγευμα',
          kcal:Math.round(dayK),
          macros:{p:Math.round(dP),c:Math.round(dC),f:Math.round(dF)},
          fiber:Math.round(dFi*10)/10,
          cho:buildDayCho(d),
          workouts:buildDayWorkouts(d),
          // 🔔 μέρα νηστείας (ορθόδοξη νηστεία χωρίς εξαίρεση κρέατος/ψαριού/αυγών/γαλακτοκομικών εκείνη
          // τη μέρα — ίδιος κανόνας με το genPlan). Τη διαβάζει το scripts/push_notify.py για την
          // ειδοποίηση «Αύριο νηστεύεις» και το plan.html για την ετικέτα στο Πλάνο.
          fast:isFastDay(d),
          meals:meals
        });
      }

      // ── Λίστα ψώνια (ίδια λογική με το PDF) ──
      // rawLabel: μεταφράζει τα ελάχιστα ελληνικά γένη/πληθυντικούς του COOKED_TO_RAW.label
      // ('ωμό'/'ωμά'/'ωμές'/'ωμή'/'ωμός'/'ξερά'/'ξερές'/'ξερή'/'τεμ.'/'κονσέρβα (στρ.)') σε μία
      // ενιαία αγγλική λέξη — δεν χρειάζεται γραμματικό γένος στα αγγλικά.
      var EN_RAW_LABEL={'ωμό':'raw','ωμά':'raw','ωμές':'raw','ωμή':'raw','ωμός':'raw','ξερά':'dried','ξερές':'dried','ξερή':'dried','τεμ.':'pc.','κονσέρβα (στρ.)':'canned (drained)'};
      var RU_RAW_LABEL={'ωμό':'сырое','ωμά':'сырые','ωμές':'сырые','ωμή':'сырая','ωμός':'сырой','ξερά':'сушёные','ξερές':'сушёные','ξερή':'сушёная','τεμ.':'шт.','κονσέρβα (στρ.)':'консерв. (без жидк.)'};
      var TR_RAW_LABEL={'ωμό':'çiğ','ωμά':'çiğ','ωμές':'çiğ','ωμή':'çiğ','ωμός':'çiğ','ξερά':'kurutulmuş','ξερές':'kurutulmuş','ξερή':'kurutulmuş','τεμ.':'adet','κονσέρβα (στρ.)':'konserve (süzülmüş)'};
      var RAW_LABEL_DICTS={en:EN_RAW_LABEL,ru:RU_RAW_LABEL,tr:TR_RAW_LABEL};
      function rawLabel(lbl){var dict=RAW_LABEL_DICTS[lang]; return (dict&&dict[lbl])||lbl;}
      function shopRound(g){if(g<100)return Math.ceil(g/10)*10;if(g<500)return Math.ceil(g/25)*25;if(g<1000)return Math.ceil(g/50)*50;return Math.ceil(g/100)*100;}
      function shopDisp(g){if(g>=1000)return decSep((Math.round(g/100)/10).toFixed(1))+' kg';return g+' g';}
      // decSep: μόνο τα αγγλικά χρησιμοποιούν τελεία ως δεκαδικό διαχωριστικό — ελληνικά, ρωσικά και
      // τουρκικά χρησιμοποιούν κόμμα, άρα η λογική ήδη ήταν σωστή για ru/tr (isEn=false → κόμμα) χωρίς αλλαγή εδώ.
      function decSep(s){return lang==='en'?s:String(s).replace('.',',');}
      var totals={};
      for(var sd=0; sd<7; sd++){ (wp[sd]||[]).forEach(function(m){(m.foods||[]).forEach(function(f){totals[f.n]=(totals[f.n]||0)+f.g;});}); }
      var slCats=['Κρέας','Ψάρια','Αυγά/Γαλακτ.','Δημητριακά','Όσπρια','Λαχανικά','Φρούτα','Ξηροί καρποί','Λάδια','Συνταγές FYH'];
      var CAT_NAME_DICTS={en:(typeof EN_CAT_NAMES!=='undefined'?EN_CAT_NAMES:null),ru:(typeof RU_CAT_NAMES!=='undefined'?RU_CAT_NAMES:null),tr:(typeof TR_CAT_NAMES!=='undefined'?TR_CAT_NAMES:null)};
      var CAT_FALLBACK={en:{'Άλλα':'Other'},ru:{'Άλλα':'Другое'},tr:{'Άλλα':'Diğer'}};
      function catLabel(cat){var dict=CAT_NAME_DICTS[lang],fb=CAT_FALLBACK[lang]; return (dict&&dict[cat])||(fb&&fb[cat])||cat;}
      var byCat={};
      Object.keys(totals).forEach(function(name){
        var cat=(typeof FOODS!=='undefined'&&FOODS[name]&&FOODS[name].cat)||'Άλλα';
        var planG=Math.round(totals[name]);
        var conv=(typeof COOKED_TO_RAW!=='undefined')?COOKED_TO_RAW[name]:null;
        var buy,raw='';
        if(conv&&conv.isEgg){ buy=Math.ceil(planG/55)+' '+rawLabel('τεμ.'); raw='('+planG+' g)'; }
        else if(conv){ buy=shopDisp(shopRound(planG*conv.f)); raw=rawLabel(conv.label); }
        else { buy=shopDisp(shopRound(planG)); }
        (byCat[cat]=byCat[cat]||[]).push({name:shortName(fName(name)), buy:buy, raw:raw});
      });
      var shopping=[];
      slCats.concat(['Άλλα']).forEach(function(cat){ if(byCat[cat]&&byCat[cat].length) shopping.push({cat:cat,catLabel:catLabel(cat),items:byCat[cat]}); });

      // 🧩 Μενού επιλογών: οι μέρες γίνονται «θέσεις γευμάτων» με τους στόχους τους (+ ποσότητες στο mix),
      // ίδια μορφή days[].meals ώστε Αρχική/σκορ/check-in να δουλεύουν. Χωρίς λίστα ψώνια (απόφαση 23/11).
      // Οι πληροφορίες της μέρας που δεν είναι πλάνο (προπόνηση, CHO, ημέρα αγώνα) μένουν από πάνω.
      var mixPart=null;
      if(c.planMode==='mix'&&c.mixMenu&&typeof mixSnapshotPart==='function'){
        mixPart=mixSnapshotPart(c,lang);
        if(mixPart){
          days=days.map(function(dd,i){
            var mx=mixPart.days[i];
            return {label:dd.label,isTrain:dd.isTrain,isMatch:false,matchTime:dd.matchTime,kcal:mx.kcal,macros:mx.macros,
              fiber:0,cho:dd.cho,workouts:dd.workouts,fast:dd.fast,oilOk:mx.oilOk,meals:mx.meals};
          });
          shopping=[];
        }
      }

      // ── Συμπληρώματα (ίδια λογική με το PDF: Page 1 c.supps + Page 2 c.selectedSupplements) ──
      // EN_SUPP_TIMING: οι λίγες σταθερές ώρες λήψης (ti.t) που εμφανίζονται σε ΟΛΑ τα SUPPS — δεν
      // υπάρχει ανά-item αγγλική εκδοχή τους στη βάση (μόνο τα ονόματα έχουν nameEn), οπότε μεταφράζονται εδώ.
      // Οι 6 τελευταίες τιμές κάθε dict (πρωί με φαγητό.../μετά την άσκηση) είναι τα ελεύθερα timing
      // strings του COMMON_SUPPS (js/app-part5.js) — το «ήδη λαμβάνει» Page-1 modal, ξεχωριστό από
      // τα SUPP_TIMINGS του SUPPS array παραπάνω.
      var EN_SUPP_TIMING={'2-3 ώρες πριν προπόνηση':'2-3h before training',"60' πριν προπόνηση/αγώνα":"60' before training/race",'Κατά την προπόνηση':'During training','Αμέσως μετά προπόνηση':'Right after training','Βραδινό':'Dinner','Με το πρωινό':'With breakfast','Μεσημεριανό':'Lunch',"Πριν προπόνηση (30')":"Before training (30')",'Πριν το πρωινό':'Before breakfast','Πριν τον ύπνο':'Before bed','πρωί με φαγητό':'Morning, with food','με φαγητό':'With food','βράδυ':'Evening','οποιαδήποτε ώρα':'Any time','με γεύμα':'With a meal','μετά την άσκηση':'After training','πρωί χωρίς καφές':'Morning, no coffee'};
      var RU_SUPP_TIMING={'2-3 ώρες πριν προπόνηση':'За 2-3 ч до тренировки',"60' πριν προπόνηση/αγώνα":'За 60 мин до тренировки/старта','Κατά την προπόνηση':'Во время тренировки','Αμέσως μετά προπόνηση':'Сразу после тренировки','Βραδινό':'Ужин','Με το πρωινό':'С завтраком','Μεσημεριανό':'Обед',"Πριν προπόνηση (30')":'За 30 мин до тренировки','Πριν το πρωινό':'Перед завтраком','Πριν τον ύπνο':'Перед сном','πρωί με φαγητό':'Утром, с едой','με φαγητό':'С едой','βράδυ':'Вечером','οποιαδήποτε ώρα':'В любое время','με γεύμα':'Во время еды','μετά την άσκηση':'После тренировки','πρωί χωρίς καφές':'Утром, без кофе'};
      var TR_SUPP_TIMING={'2-3 ώρες πριν προπόνηση':'Antrenmandan 2-3 saat önce',"60' πριν προπόνηση/αγώνα":'Antrenman/yarıştan 60dk önce','Κατά την προπόνηση':'Antrenman sırasında','Αμέσως μετά προπόνηση':'Antrenmandan hemen sonra','Βραδινό':'Akşam yemeği','Με το πρωινό':'Kahvaltıyla birlikte','Μεσημεριανό':'Öğle yemeği',"Πριν προπόνηση (30')":'Antrenmandan 30dk önce','Πριν το πρωινό':'Kahvaltıdan önce','Πριν τον ύπνο':'Yatmadan önce','πρωί με φαγητό':'Sabah, yemekle birlikte','με φαγητό':'Yemekle birlikte','βράδυ':'Akşam','οποιαδήποτε ώρα':'Günün her saati','με γεύμα':'Bir öğünle birlikte','μετά την άσκηση':'Antrenmandan sonra','πρωί χωρίς καφές':'Sabah, kahvesiz'};
      var SUPP_TIMING_DICTS={en:EN_SUPP_TIMING,ru:RU_SUPP_TIMING,tr:TR_SUPP_TIMING};
      function suppTime(t){var dict=SUPP_TIMING_DICTS[lang]; return (dict&&dict[t])||t;}
      // nameField/doseField/dField: το SUPPS literal ονομάζει τα μεταφρασμένα πεδία nameEn/nameRu/nameTr
      // (dose: doseEn/doseRu/doseTr, timing[].d: dEn/dRu/dTr) — bare suffix, ίδιο μοτίβο με το FOODS[n][lang]
      // παραπάνω αλλά με "name"/"dose"/"d" ως πρόθεμα αντί για ξεχωριστό κλειδί ανά γλώσσα.
      var LANG_SUFFIX={en:'En',ru:'Ru',tr:'Tr'};
      var suppSfx=LANG_SUFFIX[lang]||'';
      var supps=[];
      // Step 1: όσα λαμβάνει ήδη (από τα checkboxes, με ώρες λήψης)
      (c.supps||[]).forEach(function(id){
        var sx=null; if(typeof SUPPS!=='undefined') SUPPS.forEach(function(x){if(x.id===id)sx=x;});
        if(!sx||isHiddenSupp(id)||suppOverridden(c,id))return;
        var tk=suppTakes(c,sx,lang);
        if(!tk.length)return;
        if(caffeineHiddenFor(c,id))return;   // <18 χωρίς βάρος: καφεΐνη κρυμμένη
        // <18 εργογόνα: χωρίς «πριν/μετά την προπόνηση» → συνολική δόση, καμία ώρα
        var noTime=minorErgoFor(c,id), first=(tk.filter(function(x){return x.dose;})[0]||{}).dose;
        // takes: δόση ΑΝΑ ΛΗΨΗ όταν οι ώρες είναι πάνω από μία. dose/timing μένουν όπως πριν (παλιό plan.html σε cache)
        // H5: δόση σε g/mg (όχι ανά κιλό)· νεφρικό + κρεατίνη/πρωτεΐνη/recovery → σημάδι για προειδοποίηση δίπλα
        supps.push({name:suppLoc(sx,'name',lang), dose:(noTime?'':first)||suppClientDose(id,suppLoc(sx,'dose',lang),c,lang),
          timing:noTime?'':tk.map(function(x){return suppTime(x.t);}).join(', '),
          takes:(!noTime&&tk.length>1&&first)?tk.map(function(x){return {timing:suppTime(x.t),dose:x.dose};}):undefined,
          renal:!!(isRenalClient(c)&&isRenalSuppId(id)), cert:suppCertFor(c,id)});
      });
      // Step 2: προτεινόμενα από την ανάλυση κενών — saveSupplementSelection() (client-editor/
      // modals.js) αποθηκεύει πλέον και su.timing (η ώρα λήψης της σύστασης), μεταφράζεται εδώ
      // με το ίδιο suppTime() dictionary όπως τα Step 1 supps.
      clientSelectedSupps(c).forEach(function(su){
        var nm=su.supplement;
        if(renalHidesRecommended(c,nm)||caffeineHiddenFor(c,nm))return;   // H5: όχι ως πρόταση σε νεφρικό — μόνο η προειδοποίηση
        supps.push({name:suppClientName(nm,lang), dose:suppSelectedDose(su,c,lang), note:su.note||undefined, timing:su.timing?suppTime(su.timing):'', cert:suppCertFor(c,nm)});
      });

      // ── Πρόοδος ──
      var wl=(c.weightLog||[]).slice().sort(function(a,b){return a.date<b.date?-1:1;});
      var log=wl.map(function(e){
        var bf=e.bf>0?e.bf:null;
        var lbm=bf?+(e.weight*(1-bf/100)).toFixed(1):null;
        return {date:e.date, kg:e.weight, bf:bf, lbm:lbm};
      });
      var lastE=wl.length?wl[wl.length-1]:null;
      var lastLog=log.length?log[log.length-1]:null;
      var progress={
        start: log.length?log[0].kg:(c.weight||null),
        current: log.length?log[log.length-1].kg:(c.weight||null),
        goal: c.goalWeight||c.targetWeight||null,
        goalBF: c.goalBF||null,
        log: log,
        waist:(lastE&&lastE.waist)||null,
        bodyfat:(lastLog&&lastLog.bf)||c.bf||null,
        lbm:(lastLog&&lastLog.lbm)||c.lbm||null,
        showBFBands: !!c.portalShowBFBands,
        // #4 — αναλυτικές μετρήσεις (ΔΜΣ/WHtR/ζώνες) στην καρτέλα Πρόοδος του πελάτη. Default OFF:
        // ο πελάτης βλέπει μόνο βάρος/στόχο/απλή σύνθεση εκτός αν ο διαιτολόγος το ανοίξει ρητά.
        showAnalysis: !!c.portalShowAnalysis
      };

      // H5: getHydrationTarget — νεφρικό: μόνο η τιμή του νεφρολόγου (ίδια κάθε μέρα), αλλιώς κανένας στόχος
      var _hy=getHydrationTarget(c);
      var hb=_hy.ml, ht=_hy.trainMl;
      var hm=_hy.auto?hb+800:hb; // ημέρα αγώνα: μεγαλύτερη απώλεια υγρών από απλή προπόνηση

      // ── Λίστα ανταλλαγής φρούτων ── κρύβεται σε κετογονική δίαιτα, όπου τα φρούτα δεν προβλέπονται.
      var fruits=[];
      if(c.dietType!=='keto' && typeof FX!=='undefined'){
        FX.forEach(function(fx){
          var kcal=(typeof FOODS!=='undefined'&&FOODS[fx.n])?Math.round(FOODS[fx.n].k*fx.g/100):null;
          var porField=(suppSfx&&fx['por'+suppSfx])||fx.por;
          fruits.push({name:fName(fx.n), portion:porField, g:fx.g, kcal:kcal});
        });
      }

      var clinic=this.CLINIC||{};
      var hasContact=!!(clinic.wa||clinic.tel||clinic.email);
      return {
        v:1,
        lang:c.lang||'el',
        name:c.name||'',
        sex:c.sex||'M',
        age:c.age||null,
        height:c.height||null,
        publishedAt:new Date().toISOString(),
        coachNote:((typeof portalNoteFor==='function')?portalNoteFor(c):(c.portalNote||'')).trim(),
        contact:hasContact?{wa:clinic.wa||'',tel:clinic.tel||'',email:clinic.email||''}:null,
        // #5 — το metriseis.html ανοίγει από την καρτέλα Πρόοδος του πλάνου (ίδιο origin, δικό του
        // token). null όσο ο διαιτολόγος δεν έχει δημοσιεύσει έντυπο μετρήσεων για τον πελάτη.
        lipoToken:c.lipoToken||null,
        targets:{kcal:Math.round(t.target||0), p:Math.round(t.p||0), c:Math.round(t.carb||0), f:Math.round(t.f||0)},
        hydration:{baseMl:hb, trainMl:ht, matchMl:hm, glassMl:250, renal:!!_hy.renal},
        days:days,
        shopping:shopping,
        supps:supps,
        // H5: νεφρικό + κρεατίνη/πρωτεΐνη σε σκόνη → το link δείχνει απλή προειδοποίηση (μεταφρασμένη στο plan.html)
        renalSuppWarn:!!((typeof getRenalSuppWarning==='function')&&getRenalSuppWarning(c)),
        fruits:fruits,
        progress:progress,
        exclusions:groupedExcl,
        // 🧩 Μενού επιλογών (js/plan-gen/mix-snapshot.js): το plan.html δείχνει καρτέλα «Μενού» αντί για
        // «Πλάνο»/«Ψώνια». Παλιά links δεν έχουν mode → ημερήσιο όπως πάντα.
        mode:mixPart?'mix':'daily',
        mix:mixPart?mixPart.mix:undefined,
        // Βιβλιοθήκη tips (tab "📚 Tips") — μία κοινή λίστα, ίδια για όλους τους πελάτες, οπότε
        // περνάει αυτούσια (όχι φιλτραρισμένη ανά c.*), εκτός από τα tips με visible:false
        // ("Ορατό στους πελάτες" off — π.χ. πρόχειρο υπό συγγραφή), που δεν πρέπει να φτάσουν σε
        // κανέναν πελάτη. Το plan.html διαλέγει titleEn/bodyEn/... ανάλογα με c.lang (tipField(),
        // ίδιο μοτίβο suffix με τα supps παραπάνω). Παλιά shared_plans links (πριν το feature)
        // δεν είχαν αυτό το πεδίο — το plan.html πέφτει τότε στο παλιό στατικό FAQ μέχρι ο
        // πελάτης να ξαναπάρει link.
        tips:(typeof getTipsLibrary==='function'?getTipsLibrary().filter(function(t){return t.visible!==false;}):[])
      };
    },

    // ✅ audit fix (2026-08-16): the submit button used to stay clickable for the whole network
    // round-trip — only the status text changed to "Σύνδεση..." — so a fast double-click/double-Enter
    // could fire two concurrent signIn/signUp requests. Mirrors the disabled-during-request pattern
    // already used elsewhere in the app (e.g. the portal "💾 Αποθήκευση ρυθμίσεων" button).
    _setAuthBusy:function(busy){
      var btn=document.getElementById('cloud-primary-btn');
      if(btn) btn.disabled=busy;
    },

    signUp:function(email,pw){
      var self=this;
      if(!this.enabled){ this._showLoadError(); return; }
      if(!email||!pw){ this._msg('Συμπλήρωσε email και κωδικό.',true); return; }
      if(pw.length<10){ this._msg('Ο κωδικός θέλει τουλάχιστον 10 χαρακτήρες.',true); return; }
      this._msg('Δημιουργία λογαριασμού...');
      this._setAuthBusy(true);
      this.sb.auth.signUp({email:email,password:pw}).then(function(res){
        if(res.error){ self._setAuthBusy(false); self._msg(self._translateError(res.error.message),true); return; }
        if(res.data && res.data.session){ self.user=res.data.user; self._msg(''); self._loadThenEnter(); }
        else { self._setAuthBusy(false); self._msg('✅ Έλεγξε το email σου για επιβεβαίωση και μετά πάτα «Σύνδεση».'); }
      }).catch(function(e){ self._setAuthBusy(false); self._msg(self._translateError(e&&e.message), true); });
    },

    signIn:function(email,pw){
      var self=this;
      if(!this.enabled){ this._showLoadError(); return; }
      if(!email||!pw){ this._msg('Συμπλήρωσε email και κωδικό.',true); return; }
      this._msg('Σύνδεση...');
      this._setAuthBusy(true);
      this.sb.auth.signInWithPassword({email:email,password:pw}).then(function(res){
        if(res.error){
          self._setAuthBusy(false);
          var m=(res.error.message||'').toLowerCase();
          if(m.indexOf('invalid login credentials')>=0){ self._msg('Λάθος email ή κωδικός. Πρώτη φορά εδώ; Πάτα «Νέος λογαριασμός» πάνω. ☝️',true); }
          else { self._msg(self._translateError(res.error.message),true); }
          return;
        }
        self.user=res.data.user; self._msg('');
        self._loadThenEnter();
      }).catch(function(e){ self._setAuthBusy(false); self._msg(self._translateError(e&&e.message), true); });
    },

    signOut:function(){
      var self=this;
      if(!this.sb){ location.reload(); return; }
      // Με το 30" throttle του save() μπορεί να εκκρεμεί push — στείλ' το πριν σβήσει το session.
      var flush=Promise.resolve();
      if(this._t){ clearTimeout(this._t); this._t=null; }
      if(this.user && this._loaded && this._canWrite()) flush=this._queuePush().catch(function(){});
      var bail=new Promise(function(r){ setTimeout(r,8000); });
      Promise.race([flush,bail]).then(function(){
        return self.sb.auth.signOut();
      }).then(function(){ self.user=null; location.reload(); }).catch(function(){ location.reload(); });
    },

    // 👁️ Εμφάνιση/απόκρυψη κωδικού
    togglePw:function(){
      var el=document.getElementById('cloud-pw');
      if(el) el.type = (el.type==='password') ? 'text' : 'password';
    },

    // 🔑 Ξέχασα τον κωδικό → στέλνει email με link επαναφοράς
    forgotPassword:function(){
      var self=this;
      if(!this.enabled){ this._showLoadError(); return; }
      var email=(document.getElementById('cloud-email')||{}).value;
      email=(email||'').trim();
      if(!email){ this._msg('Γράψε πρώτα το email σου πάνω, μετά πάτα «Ξέχασα τον κωδικό».',true); return; }
      this._msg('Αποστολή link επαναφοράς...');
      this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }).then(function(res){
        if(res.error){ self._msg(self._translateError(res.error.message),true); return; }
        self._msg('✅ Σου στείλαμε email με link για νέο κωδικό. Έλεγξε τα εισερχόμενά σου (και τα spam).');
      }).catch(function(e){ self._msg(self._translateError(e&&e.message), true); });
    },

    // Δείχνει τη φόρμα «νέος κωδικός» (όταν ο χρήστης έρθει από το email)
    _showNewPassword:function(){
      var g=document.getElementById('app-loading-gate'); if(g) g.style.display='none';
      var lp=document.getElementById('login-page'), ac=document.getElementById('app-container');
      if(lp) lp.style.display='flex';
      if(ac) ac.style.display='none';
      var ls=document.getElementById('cloud-login-section'), rs=document.getElementById('cloud-recovery-section');
      if(ls) ls.style.display='none';
      if(rs) rs.style.display='block';
    },

    // Αποθήκευση νέου κωδικού
    setNewPassword:function(pw){
      var self=this;
      var rmsg=function(t,e){ var el=document.getElementById('cloud-recovery-msg'); if(el){ el.textContent=t||''; el.style.color=e?'#c0392b':'#027a48'; } };
      if(!pw || pw.length<10){ rmsg('Ο κωδικός θέλει τουλάχιστον 10 χαρακτήρες.',true); return; }
      rmsg('Αποθήκευση...');
      this.sb.auth.updateUser({ password: pw }).then(function(res){
        if(res.error){ rmsg(self._translateError(res.error.message),true); return; }
        rmsg('✅ Ο κωδικός άλλαξε! Μπαίνεις...');
        try{ history.replaceState(null,'',location.origin+location.pathname); }catch(e){}
        if(res.data && res.data.user){ self.user=res.data.user; self._loadThenEnter(); }
        else { setTimeout(function(){ location.reload(); }, 900); }
      }).catch(function(e){ rmsg(self._translateError(e&&e.message), true); });
    },

    // 🇬🇷 Μετάφραση συνηθισμένων σφαλμάτων Supabase στα ελληνικά
    _translateError:function(msg){
      msg = msg || 'Κάτι πήγε στραβά.';
      var m = msg.toLowerCase();
      if(m.indexOf('invalid login credentials')>=0) return 'Λάθος email ή κωδικός.';
      if(m.indexOf('already registered')>=0 || m.indexOf('already been registered')>=0 || m.indexOf('user already')>=0) return 'Υπάρχει ήδη λογαριασμός με αυτό το email. Πάτα «Σύνδεση».';
      if(m.indexOf('is invalid')>=0 || m.indexOf('invalid email')>=0 || m.indexOf('unable to validate email')>=0) return 'Μη έγκυρο email — έλεγξε ότι το έγραψες σωστά.';
      if(m.indexOf('password should be at least')>=0 || m.indexOf('at least 6')>=0 || m.indexOf('at least 10')>=0) return 'Ο κωδικός θέλει τουλάχιστον 10 χαρακτήρες.';
      if(m.indexOf('email not confirmed')>=0) return 'Δεν έχεις επιβεβαιώσει το email σου. Έλεγξε τα εισερχόμενά σου.';
      if(m.indexOf('rate limit')>=0 || m.indexOf('too many')>=0) return 'Πολλές προσπάθειες. Περίμενε λίγο και ξαναδοκίμασε.';
      if(m.indexOf('network')>=0 || m.indexOf('failed to fetch')>=0) return 'Πρόβλημα σύνδεσης. Έλεγξε το internet σου.';
      return 'Σφάλμα: ' + msg;
    },

    // ── 🔐 Τοπικό cache ↔ cloud (2026-10-14) ──────────────────────────────────────────
    // Τρία μικρά κλειδιά στο localStorage αποφασίζουν ποια δεδομένα «κερδίζουν» όταν ανοίγει η εφαρμογή:
    //   fyh_cache_owner        — σε ποιον λογαριασμό ανήκει το τοπικό cache (πριν: σε κανέναν, οπότε μια
    //                            σύνδεση με άλλο λογαριασμό στον ίδιο browser ανέβαζε εκεί τους ξένους πελάτες)
    //   fyh_cache_base_version — σε ποια έκδοση του cloud βασίζεται το cache
    //   fyh_local_dirty        — '1' όσο υπάρχουν αλλαγές εδώ που ΔΕΝ έχουν ανέβει ακόμα
    // Αντικαθιστούν τον παλιό έλεγχο ώρας (fyh_local_updated_at > d.updatedAt): το autosave των 30"
    // ανανέωνε εκείνη την ώρα ακόμα και χωρίς αλλαγές, οπότε ένας υπολογιστής με δεδομένα μιας εβδομάδας
    // έμοιαζε «νεότερος» και τα ανέβαζε πάνω σε ό,τι είχε γίνει στο μεταξύ από άλλη συσκευή.
    _OWNER_KEY:'fyh_cache_owner', _BASE_KEY:'fyh_cache_base_version', _DIRTY_KEY:'fyh_local_dirty',
    _lastSyncedSig:null,   // JSON του blob όπως είναι τώρα στο cloud — ίδιο ⇒ τίποτα να ανέβει
    _changeSeq:0,          // αυξάνεται σε κάθε πραγματική αλλαγή — για να μη σβηστεί το dirty από push που ξεκίνησε πριν από αυτήν
    _loadFailCount:0, _loadRetryT:null,

    _ls:function(k,v){
      try{
        if(v===undefined) return localStorage.getItem(k);
        if(v===null) localStorage.removeItem(k); else localStorage.setItem(k,String(v));
      }catch(e){}
      return null;
    },
    // Μόνο η καρτέλα που κρατά το edit lock (js/core/persistence.js) ανεβάζει ή αγγίζει τα κλειδιά συγχρονισμού.
    _canWrite:function(){ return (typeof _isLockOwner==='undefined') || !!_isLockOwner; },
    _cacheIsMine:function(){ return !!(this.user && this._ls(this._OWNER_KEY)===this.user.id); },
    _isDirty:function(){ return this._cacheIsMine() && this._ls(this._DIRTY_KEY)==='1'; },
    _markSynced:function(ver){
      if(!this._canWrite() || !this.user) return;
      this._ls(this._OWNER_KEY,this.user.id);
      this._ls(this._BASE_KEY,ver||0);
      this._ls(this._DIRTY_KEY,null);
    },

    _blobBody:function(){
      return {
        clients: window.clients||[],
        customTemplates: window.customTemplates||[],
        trackingData: (typeof window.TRACKING_DATA!=='undefined'?window.TRACKING_DATA:null),
        recipeMeta: (typeof getRecipeMeta==='function'?getRecipeMeta():null),
        savedCombos: (typeof safeStorageGet==='function'?safeStorageGet('savedCombos',[]):[]),
        tipsLibrary: (typeof safeStorageGet==='function'?safeStorageGet('tipsLibrary',[]):[]),
        // ⭐ Αγαπημένα γεύματα — ως 2026-10-22 ζούσαν μόνο στο localStorage (χάνονταν σε νέο υπολογιστή).
        favoriteMeals: (typeof safeStorageGet==='function'?safeStorageGet('favoriteMeals',[]):[]),
        // 🔔 Τι να μου λέει το καμπανάκι (js/tabs/notifications.js) — ίδιο σε όλες τις συσκευές.
        notifPrefs: (typeof safeStorageGet==='function'?safeStorageGet('notifPrefs',{}):{}),
        // 🏋️ Γυμναστές/προπονητές (js/tabs/trainers.js)
        trainers: (typeof safeStorageGet==='function'?safeStorageGet('fyh_trainers',[]):[]),
        // Clinic contact (WhatsApp/phone/email shown to the client in the plan's «Ρώτησέ με»
        // sheet) used to be localStorage-only, so publishing from another browser/device gave
        // the client a contact-less link. Rides along in the same blob now; self.CLINIC is
        // kept in sync by saveClinicContact() and is re-seeded from d.clinicContact on load().
        clinicContact: {
          wa:(this.CLINIC&&this.CLINIC.wa)||'',
          tel:(this.CLINIC&&this.CLINIC.tel)||'',
          email:(this.CLINIC&&this.CLINIC.email)||''
        }
      };
    },
    _blobSig:function(){ try{ return JSON.stringify(this._blobBody()); }catch(e){ return null; } },

    // Σβήνει ό,τι έχει μείνει τοπικά από ΑΛΛΟΝ λογαριασμό (μόνο από αυτόν τον browser — ποτέ από το cloud).
    // keepSnapshots: για παλιό cache χωρίς owner (πριν από αυτή την αλλαγή) κρατάμε τα snapshots,
    // αφού το πιθανότερο είναι να είναι του ίδιου του χρήστη.
    _wipeLocalCache:function(keepSnapshots){
      var keys=['fyh_clients','fyh_custom_tmpls','savedCombos','tipsLibrary','recipeMeta','favoriteMeals','fyh_trainers',
        'dietologist_tracking','TRACKING_DATA','notifPrefs','fyh-clinic-wa','fyh-clinic-tel','fyh-clinic-email',
        'fyh_local_updated_at',this._OWNER_KEY,this._BASE_KEY,this._DIRTY_KEY];
      keys.forEach(function(k){ try{ localStorage.removeItem(k); }catch(e){} });
      // Τα snapshots ζουν στο IndexedDB (js/core/persistence.js) — σβήνονται από εκεί και από το παλιό κλειδί.
      if(!keepSnapshots && typeof _clearAllSnapshots==='function') _clearAllSnapshots();
      window.clients=[];
      window.customTemplates=[];
      if(typeof window.TRACKING_DATA!=='undefined') window.TRACKING_DATA={plans:[],recipes:{},patterns:{},lastUpdated:null};
      window._savedCombosCache=null;
      window._tipsLibraryCache=null;
      if(this.CLINIC){ this.CLINIC.wa=''; this.CLINIC.tel=''; this.CLINIC.email=''; }
      if(typeof curId!=='undefined') window.curId=null;
      this._lastSyncedSig=null;
    },

    // Περνά τα δεδομένα του cloud στη μνήμη + στο τοπικό cache και σημειώνει «συγχρονισμένο στην έκδοση ver».
    _applyCloudData:function(d,ver){
      var self=this;
      d=d||{};
      try{
        window.clients=Array.isArray(d.clients)?d.clients:[];
        if(typeof mergeDuplicateGroupNames==='function') mergeDuplicateGroupNames(window.clients);
        window.customTemplates=Array.isArray(d.customTemplates)?d.customTemplates:[];
        if(d.trackingData && typeof window.TRACKING_DATA!=='undefined') window.TRACKING_DATA=d.trackingData;
        if(d.recipeMeta && typeof saveRecipeMetaAll==='function') saveRecipeMetaAll(d.recipeMeta);
        if(typeof safeStorageSet==='function'){
          safeStorageSet('fyh_clients', window.clients);
          safeStorageSet('fyh_custom_tmpls', window.customTemplates);
          // Saved combos live outside `clients` (own localStorage key, shared across
          // clients) so they need their own restore here — otherwise they never
          // travel across devices even though they now ride along in the same blob.
          if(Array.isArray(d.savedCombos)){
            safeStorageSet('savedCombos', d.savedCombos);
            // getSavedCombos() (js/plan-gen/combos-tips.js) caches this in memory; writing straight
            // to storage here would otherwise leave stale data behind that cache.
            window._savedCombosCache = d.savedCombos;
          }
          if(Array.isArray(d.tipsLibrary)){
            safeStorageSet('tipsLibrary', d.tipsLibrary);
            window._tipsLibraryCache = d.tipsLibrary;
          }
          // Παλιό blob χωρίς favoriteMeals → κρατάμε τα τοπικά (ποτέ δεν σβήνονται) και ανεβαίνουν παρακάτω.
          if(Array.isArray(d.favoriteMeals)) safeStorageSet('favoriteMeals', d.favoriteMeals);
          if(d.notifPrefs && typeof d.notifPrefs==='object') safeStorageSet('notifPrefs', d.notifPrefs);
          if(Array.isArray(d.trainers)) safeStorageSet('fyh_trainers', d.trainers);
        }
        // Clinic contact — raw localStorage keys (read by loadSettingsPanel + _buildSnapshot
        // via self.CLINIC) plus the in-memory self.CLINIC object so a publish right after
        // load already carries it without a page reload.
        if(d.clinicContact && typeof d.clinicContact==='object'){
          try{
            localStorage.setItem('fyh-clinic-wa', d.clinicContact.wa||'');
            localStorage.setItem('fyh-clinic-tel', d.clinicContact.tel||'');
            localStorage.setItem('fyh-clinic-email', d.clinicContact.email||'');
          }catch(e){}
          if(self.CLINIC){ self.CLINIC.wa=d.clinicContact.wa||''; self.CLINIC.tel=d.clinicContact.tel||''; self.CLINIC.email=d.clinicContact.email||''; }
        }
      }catch(e){ console.error('[CLOUD] apply data', e); }
      self._version=ver||0;
      self._markSynced(ver);
      self._lastSyncedSig=self._blobSig();
      // Τα τοπικά αγαπημένα δεν υπάρχουν ακόμα στο cloud → το επόμενο save() (autosave 30") τα ανεβάζει.
      if(!Array.isArray(d.favoriteMeals) && typeof safeStorageGet==='function' && (safeStorageGet('favoriteMeals',[])||[]).length) self._lastSyncedSig=null;
      if(typeof curId!=='undefined' && curId && !window.clients.some(function(c){ return c.id===curId; })) window.curId=null;
    },

    // Και οι δύο πλευρές άλλαξαν (εδώ: αλλαγές που δεν ανέβηκαν· στο cloud: νεότερη έκδοση από άλλη
    // συσκευή). Ασφαλής προεπιλογή: δείξε τα δεδομένα του cloud, κράτα τα τοπικά σε snapshot + στη μνήμη,
    // και ρώτα ποια θα μείνουν. Ποτέ σιωπηλή αντικατάσταση προς οποιαδήποτε κατεύθυνση.
    _resolveLoadConflict:function(d,ver){
      var self=this;
      self._conflictPending=true;
      try{ if(typeof _rollingSnapshot==='function') _rollingSnapshot(); }catch(e){}
      var local={
        clients:(typeof deepClone==='function')?deepClone(window.clients||[]):JSON.parse(JSON.stringify(window.clients||[])),
        customTemplates:(typeof deepClone==='function')?deepClone(window.customTemplates||[]):JSON.parse(JSON.stringify(window.customTemplates||[]))
      };
      self._applyCloudData(d,ver);
      var count=function(arr){ return (arr||[]).filter(function(c){ return c && !c.deleted; }).length; };
      var nLocal=count(local.clients), nCloud=count(window.clients);
      setTimeout(function(){
        if(typeof showConfirmDialog!=='function') return;
        showConfirmDialog('Σε αυτόν τον υπολογιστή υπήρχαν αλλαγές που δεν είχαν ανέβει στο cloud, ενώ στο μεταξύ τα δεδομένα άλλαξαν και από άλλη συσκευή.\n\n'
          +'Τώρα βλέπεις τα δεδομένα του cloud ('+nCloud+' πελάτες). Αυτά του υπολογιστή ('+nLocal+' πελάτες) φυλάχτηκαν και σε snapshot (Ρυθμίσεις → Επαναφορά).\n\n'
          +'Ποια θέλεις να κρατήσεις;', function(){
          self._conflictPending=false; self._afterLoadMigrations();
          if(typeof showSuccessToast==='function') showSuccessToast('✅ Κράτησες τα δεδομένα του cloud.');
        }, {title:'Δύο εκδοχές δεδομένων', icon:'🔀', confirmLabel:'Κράτα του cloud',
          secondary:{label:'Κράτα αυτού του υπολογιστή', onClick:function(){
            window.clients=local.clients;
            window.customTemplates=local.customTemplates;
            if(typeof curId!=='undefined') window.curId=null;
            if(typeof saveNow==='function') saveNow();   // → Cloud.save() → push πάνω στην έκδοση που μόλις φορτώθηκε
            self._conflictPending=false; self._afterLoadMigrations();
            try{
              if(typeof renderSB==='function') renderSB();
              if(typeof renderHome==='function') renderHome();
            }catch(e){}
            if(typeof showSuccessToast==='function') showSuccessToast('✅ Κράτησες τα δεδομένα αυτού του υπολογιστή — ανεβαίνουν στο cloud.');
          }}});
      },600);
    },

    // Η ανάγνωση από το cloud απέτυχε: ΠΟΤΕ push όσο δεν ξέρουμε τι υπάρχει εκεί (πριν, η έκδοση έμενε 0
    // και το επόμενο save έκανε τυφλό upsert του τοπικού cache πάνω στο cloud). Ξαναδοκιμάζει μόνο του.
    _onLoadFailed:function(err){
      var self=this;
      console.error('[CLOUD] load', err);
      self._loaded=false;
      self._loadFailCount++;
      var el=document.getElementById('cloud-load-error');
      if(!el){
        el=document.createElement('div');
        el.id='cloud-load-error';
        el.style.cssText='position:fixed;bottom:20px;right:20px;background:#c62828;color:#fff;padding:10px 16px;border-radius:8px;font-size:13px;z-index:99999;box-shadow:0 4px 12px rgba(0,0,0,.25);max-width:300px;line-height:1.4;';
        el.innerHTML='⚠️ Δεν φορτώθηκαν τα δεδομένα από το cloud. Οι αλλαγές σου μένουν σε αυτόν τον υπολογιστή μέχρι να συνδεθεί — ξαναδοκιμάζω αυτόματα.<br><a href="#" id="cloud-load-retry" style="color:#fff;text-decoration:underline;font-weight:600;">Δοκίμασε τώρα</a>';
        document.body.appendChild(el);
        var link=el.querySelector('#cloud-load-retry');
        if(link) link.addEventListener('click',function(e){ e.preventDefault(); self._retryLoadNow(); });
      }
      el.style.display='block';
      clearTimeout(self._loadRetryT);
      var delay=Math.min(60, 5*Math.pow(2, Math.min(self._loadFailCount-1, 4)))*1000;   // 5, 10, 20, 40, 60, 60… δευτ.
      self._loadRetryT=setTimeout(function(){ self._retryLoadNow(); }, delay);
    },
    _retryLoadNow:function(){
      var self=this;
      clearTimeout(self._loadRetryT);
      return self.load({background:true}).then(function(){ if(self._loaded) self._afterBackgroundLoad(); });
    },
    _hideLoadFailed:function(){
      clearTimeout(this._loadRetryT);
      this._loadFailCount=0;
      var el=document.getElementById('cloud-load-error');
      if(el) el.style.display='none';
    },

    load:function(opts){
      var self=this;
      return new Promise(function(resolve){
        if(!self.user){ resolve(); return; }
        self.sb.from('user_data').select('data, version').eq('user_id',self.user.id).maybeSingle().then(function(res){
          if(res.error){ self._onLoadFailed(res.error); resolve(); return; }
          self._hideLoadFailed();
          var row=(res && res.data)?res.data:null;
          var d=(row && row.data)?row.data:null;
          var cloudVer=(row && typeof row.version==='number')?row.version:0;
          var owner=self._ls(self._OWNER_KEY);
          var mine=self._cacheIsMine();
          var dirty=self._isDirty();
          var baseVer=mine?(parseInt(self._ls(self._BASE_KEY),10)||0):0;
          var haveLocal=!!(window.clients && window.clients.length);
          var cloudHasClients=!!(d && Array.isArray(d.clients) && d.clients.length);
          var finish=function(){ self._loadCustomRecipes().then(resolve); };

          // Το τοπικό cache δεν είναι αποδεδειγμένα αυτού του λογαριασμού → ποτέ δεν ανεβαίνει.
          // Ξένο cache σβήνεται· παλιό cache χωρίς owner αντικαθίσταται από το cloud παρακάτω
          // (σβήνεται μόνο αν το cloud είναι άδειο, ώστε να μη μείνει να φαίνεται/ανέβει σε νέο λογαριασμό).
          if(haveLocal && !mine){
            console.warn('[CLOUD] Το τοπικό cache '+(owner?'ανήκει σε άλλο λογαριασμό':'δεν έχει owner (παλιά έκδοση)')+' — δεν ανεβαίνει, παίρνω τα δεδομένα του cloud.');
            if(owner || !row) self._wipeLocalCache(!owner);
            haveLocal=false;
          }

          if(!row){
            // Κανένα blob στο cloud ακόμα (νέος λογαριασμός). Ανεβαίνει μόνο δικό του cache, με insert.
            self._version=0; self._loaded=true;
            if(haveLocal){ self._queuePush().then(finish); return; }
            self._markSynced(0); self._lastSyncedSig=null;
            finish(); return;
          }
          if(dirty && baseVer===cloudVer){
            // Αλλαγές εδώ πάνω στην ΤΡΕΧΟΥΣΑ έκδοση του cloud — κανείς άλλος δεν έγραψε στο μεταξύ. Ανέβασέ τες.
            console.warn('[CLOUD] Τοπικές αλλαγές που δεν είχαν ανέβει (έκδοση '+cloudVer+') — τις ανεβάζω.');
            self._version=cloudVer; self._loaded=true;
            self._queuePush().then(finish); return;
          }
          if(haveLocal && (dirty || !cloudHasClients)){
            console.warn('[CLOUD] Σύγκρουση: τοπικές αλλαγές βάσει έκδοσης '+baseVer+', cloud στην '+cloudVer+'.');
            self._resolveLoadConflict(d,cloudVer);
            self._loaded=true; finish(); return;
          }
          // Η συνηθισμένη περίπτωση: τίποτα μη-ανεβασμένο εδώ → τα δεδομένα του cloud είναι τα σωστά.
          self._applyCloudData(d,cloudVer);
          self._loaded=true; finish();
        }).catch(function(e){ self._onLoadFailed(e); resolve(); });
      });
    },

    _pushNow:function(){
      var self=this;
      return new Promise(function(resolve){
        if(!self.user){ resolve(); return; }
        // Ποτέ push πριν μάθουμε τι έχει το cloud, ούτε από καρτέλα μόνο-για-ανάγνωση.
        if(!self._loaded || !self._canWrite()){ resolve({ok:true,skipped:true}); return; }
        var body=self._blobBody();
        var sig=JSON.stringify(body);
        if(sig===self._lastSyncedSig){ resolve({ok:true,skipped:true}); return; }   // τίποτα καινούριο
        var seq=self._changeSeq;
        self._lastPushAt=Date.now();
        body.updatedAt=new Date().toISOString();
        var blob=body;
        var done=function(ver){
          self._version=ver;
          self._lastSyncedSig=sig;
          if(self._canWrite()){
            self._ls(self._OWNER_KEY,self.user.id);
            self._ls(self._BASE_KEY,ver);
            // Αν έγινε κι άλλη αλλαγή όσο «πετούσε» αυτό το push, μένει dirty για το επόμενο.
            if(seq===self._changeSeq) self._ls(self._DIRTY_KEY,null);
          }
          resolve({ok:true});
        };
        var expected=self._version||0;
        if(!expected){
          // Καμία γραμμή στο cloud (νέος λογαριασμός) — INSERT, όχι upsert: αν στο μεταξύ υπάρχει ήδη
          // γραμμή, αποτυγχάνει ως σύγκρουση αντί να τη γράψει από πάνω.
          self.sb.from('user_data').insert({user_id:self.user.id, data:blob, updated_at:new Date().toISOString(), version:1}).then(function(res){
            if(res.error){
              if(res.error.code==='23505'){ console.warn('[CLOUD] push conflict — υπάρχει ήδη γραμμή στο cloud.'); resolve({ok:false,conflict:true}); return; }
              console.error('[CLOUD] push', res.error); resolve({ok:false,error:res.error}); return;
            }
            done(1);
          }).catch(function(err){ console.error('[CLOUD] push', err); resolve({ok:false,error:err}); });
          return;
        }
        // 🔒 Optimistic lock: only write if the cloud row is still at the version we last
        // saw. If another tab/device saved in between, this UPDATE matches zero rows —
        // that's a real conflict, and the caller must NOT retry with the same blob (it
        // would silently clobber whatever the other tab/device just wrote).
        self.sb.from('user_data')
          .update({data:blob, updated_at:new Date().toISOString(), version:expected+1})
          .eq('user_id',self.user.id).eq('version',expected)
          .select('version').then(function(res){
            if(res.error){ console.error('[CLOUD] push', res.error); resolve({ok:false,error:res.error}); return; }
            if(!res.data || !res.data.length){
              console.warn('[CLOUD] push conflict — cloud row is no longer at version '+expected+' (saved elsewhere).');
              resolve({ok:false,conflict:true});
              return;
            }
            done(res.data[0].version);
          }).catch(function(err){ console.error('[CLOUD] push', err); resolve({ok:false,error:err}); });
      });
    },

    // Custom (δικές του) συνταγές του διαιτολόγου — δικός τους πίνακας `custom_recipes` (όχι μέσα στο
    // ενιαίο user_data blob), γιατί εδώ ταιριάζει καλύτερα ένα upsert-ανά-συνταγή αντί για ολόκληρο
    // ξαναγράψιμο του blob σε κάθε μικρή αλλαγή. Ποτέ δεν πετάει σφάλμα προς τα έξω — αν αποτύχει,
    // η οθόνη Συνταγές απλά δείχνει μόνο τη στατική βιβλιοθήκη, όπως και σήμερα.
    _loadCustomRecipes:function(){
      var self=this;
      var seq=self._recipesSeq=(self._recipesSeq||0)+1;   // αργοπορημένη παλιά απάντηση δεν πατά νεότερη
      return new Promise(function(resolve){
        if(!self.user){ window.customRecipes=[]; resolve(); return; }
        self.sb.from('custom_recipes').select('*').eq('dietitian_id',self.user.id).then(function(res){
          if(seq!==self._recipesSeq){ resolve(); return; }
          if(res.error){ console.error('[CLOUD] loadCustomRecipes', res.error); window.customRecipes=window.customRecipes||[]; resolve(); return; }
          window.customRecipes=(res.data||[]).map(function(row){
            return {
              id:'custom_'+row.id, dbId:row.id, name:row.name, foods:row.foods||[], kcal:row.kcal||0,
              macro:row.macro||{p:0,f:0,c:0}, tags:row.tags||[], instructions:row.instructions||'',
              prepTimeMin:row.prep_time_min||null, source:'custom'
            };
          });
          self._srcDone('customRecipes',[]);
          resolve();
        }).catch(function(e){ console.error('[CLOUD] loadCustomRecipes', e); window.customRecipes=window.customRecipes||[]; resolve(); });
      });
    },
    saveCustomRecipe:function(recipeData){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve({ok:false,error:'Δεν είσαι συνδεδεμένος'});
      var row={
        dietitian_id:self.user.id, name:recipeData.name, foods:recipeData.foods||[], kcal:recipeData.kcal||0,
        macro:recipeData.macro||{p:0,f:0,c:0}, tags:recipeData.tags||[], instructions:recipeData.instructions||'',
        prep_time_min:recipeData.prepTimeMin||null, updated_at:new Date().toISOString()
      };
      return self.sb.from('custom_recipes').insert(row).select().single().then(function(res){
        if(res.error){ console.error('[CLOUD] saveCustomRecipe', res.error); return {ok:false,error:res.error}; }
        var saved={
          id:'custom_'+res.data.id, dbId:res.data.id, name:res.data.name, foods:res.data.foods||[], kcal:res.data.kcal||0,
          macro:res.data.macro||{p:0,f:0,c:0}, tags:res.data.tags||[], instructions:res.data.instructions||'',
          prepTimeMin:res.data.prep_time_min||null, source:'custom'
        };
        window.customRecipes=(window.customRecipes||[]).concat([saved]);
        return {ok:true,recipe:saved};
      }).catch(function(e){ console.error('[CLOUD] saveCustomRecipe', e); return {ok:false,error:e}; });
    },
    // Επεξεργασία υπάρχουσας δικής του συνταγής — ίδιο μοτίβο με το saveCustomRecipe, αλλά UPDATE
    // στη γραμμή αντί για INSERT. Το RLS policy ("for all") ήδη καλύπτει το UPDATE· το
    // eq('dietitian_id',...) εδώ είναι άμυνα-σε-βάθος, όπως και στο deleteCustomRecipe.
    updateCustomRecipe:function(dbId, recipeData){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve({ok:false,error:'Δεν είσαι συνδεδεμένος'});
      var patch={
        name:recipeData.name, foods:recipeData.foods||[], kcal:recipeData.kcal||0,
        macro:recipeData.macro||{p:0,f:0,c:0}, tags:recipeData.tags||[], instructions:recipeData.instructions||'',
        prep_time_min:recipeData.prepTimeMin||null, updated_at:new Date().toISOString()
      };
      return self.sb.from('custom_recipes').update(patch).eq('id',dbId).eq('dietitian_id',self.user.id).select().single().then(function(res){
        if(res.error){ console.error('[CLOUD] updateCustomRecipe', res.error); return {ok:false,error:res.error}; }
        var saved={
          id:'custom_'+res.data.id, dbId:res.data.id, name:res.data.name, foods:res.data.foods||[], kcal:res.data.kcal||0,
          macro:res.data.macro||{p:0,f:0,c:0}, tags:res.data.tags||[], instructions:res.data.instructions||'',
          prepTimeMin:res.data.prep_time_min||null, source:'custom'
        };
        window.customRecipes=(window.customRecipes||[]).map(function(r){ return r.dbId===res.data.id ? saved : r; });
        return {ok:true,recipe:saved};
      }).catch(function(e){ console.error('[CLOUD] updateCustomRecipe', e); return {ok:false,error:e}; });
    },
    deleteCustomRecipe:function(dbId){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve({ok:false,error:'Δεν είσαι συνδεδεμένος'});
      // eq('dietitian_id',...) εδώ είναι άμυνα-σε-βάθος πέρα από το RLS policy — δεν αλλάζει τη
      // λειτουργικότητα (η RLS ήδη το επιβάλλει), αλλά κάνει το intent ρητό στον ίδιο τον κώδικα.
      return self.sb.from('custom_recipes').delete().eq('id',dbId).eq('dietitian_id',self.user.id).then(function(res){
        if(res.error){ console.error('[CLOUD] deleteCustomRecipe', res.error); return {ok:false,error:res.error}; }
        return {ok:true};
      }).catch(function(e){ console.error('[CLOUD] deleteCustomRecipe', e); return {ok:false,error:e}; });
    },

    // Καλείται από κάθε αποθήκευση. Φρουρά _loaded: ποτέ overwrite πριν φορτώσει το cloud.
    save:function(){
      var self=this;
      if(!this.enabled || !this.user || !this._canWrite()) return;
      // Ανεβαίνει μόνο ό,τι πραγματικά άλλαξε — πριν, το autosave των 30" έστελνε ολόκληρο το blob
      // κάθε φορά (~960 εγγραφές σε ένα 8ωρο) και κάθε μία ανέβαζε το version, προκαλώντας ψεύτικες
      // συγκρούσεις σε δεύτερη ανοιχτή συσκευή.
      var sig=this._blobSig();
      if(sig!==null && sig===this._lastSyncedSig) return;
      this._changeSeq++;
      // Σημάδι «υπάρχουν αλλαγές εδώ που δεν ανέβηκαν» — επιβιώνει από reload/κλείσιμο, ώστε το
      // επόμενο load() να ξέρει αν τα τοπικά πρέπει να ανέβουν ή να αντικατασταθούν από το cloud.
      this._ls(this._DIRTY_KEY,'1');
      if(!this._loaded) return;   // ανεβαίνουν μόλις τελειώσει το load() (εκείνο αποφασίζει)
      // 2026-11-19: κάθε push ξαναγράφει ΟΛΟ το blob (~10 MB) — με 1,5" debounce μια μισάωρη
      // επεξεργασία πλάνου έκανε δεκάδες τέτοιες εγγραφές κι εξάντλησε το Disk IO budget του Nano
      // (το project έγινε Unhealthy). Τώρα: το πολύ ένα push ανά _PUSH_MIN_GAP. Αν υπάρχει ήδη
      // προγραμματισμένο push, δεν το μετατοπίζουμε — όταν φύγει, στέλνει ό,τι ισχύει εκείνη τη
      // στιγμή. Κλείσιμο/κρύψιμο καρτέλας στέλνει αμέσως (visibilitychange + beforeunload), και το
      // _DIRTY_KEY εγγυάται ότι ό,τι δεν πρόλαβε ανεβαίνει στο επόμενο load().
      if(this._t) return;
      var since=Date.now()-(this._lastPushAt||0);
      var wait=Math.max(1500, this._PUSH_MIN_GAP-since);
      this._t=setTimeout(function(){ self._t=null; self._queuePush(); },wait);
    },
    _PUSH_MIN_GAP:30000,

    // ⚠️ 2026-09-11 fix: πριν, αυτό το .then() ζούσε ανώνυμο μέσα στο save() — δύο αλλαγές
    // αρκετά κοντά (π.χ. μια χειροκίνητη αποθήκευση ακριβώς τη στιγμή που πέφτει το 30"
    // autosave interval) σκανδάλιζαν δύο _pushNow() που "πετούσαν" ταυτόχρονα. Το δεύτερο
    // διάβαζε το self._version ΠΡΙΝ προλάβει να ενημερωθεί από το πρώτο (το network round-trip
    // δεν έχει επιστρέψει ακόμα) — άρα το optimistic-lock update του απέτυχε σαν "conflict",
    // δείχνοντας ψευδώς το πορτοκαλί «άλλη συσκευή/tab» μήνυμα ενώ ήταν η ΙΔΙΑ καρτέλα. Το
    // _pushChain σειριοποιεί: κάθε push περιμένει να ΟΛΟΚΛΗΡΩΘΕΙ (και να ενημερώσει
    // self._version) το προηγούμενο πριν διαβάσει τη δική του expected τιμή — πραγματικά
    // ταυτόχρονα conflicts (άλλη συσκευή) εξακολουθούν να ανιχνεύονται κανονικά.
    _queuePush:function(){
      var self=this;
      var chain=self._pushChain || Promise.resolve();
      self._pushChain=chain.then(function(){ return self._pushNow(); }).then(function(result){
        if(result && result.ok===false){
          self._syncFailed=true;
          if(result.conflict){ self._showConflictError(); } else { self._showSyncError(); }
          return;
        }
        self._syncFailed=false;
        self._hideSyncError();
        self._hideConflictError();
        var t=document.getElementById('cloud-save-toast');
        if(t){ t.style.opacity='1'; clearTimeout(t._ft); t._ft=setTimeout(function(){ t.style.opacity='0'; },1500); }
      });
      return self._pushChain;
    },

    // ⚠️ Εμφανίζεται ΜΟΝΙΜΑ (όχι σαν φευγαλέο toast) όσο η τελευταία αποθήκευση στο cloud αποτυγχάνει —
    // ώστε ο διαιτολόγος να μην πιστεύει ότι οι αλλαγές είναι ασφαλείς ενώ έμειναν μόνο τοπικά.
    _showSyncError:function(){
      var el=document.getElementById('cloud-sync-error');
      if(!el){
        el=document.createElement('div');
        el.id='cloud-sync-error';
        el.style.cssText='position:fixed;bottom:20px;right:20px;background:#c62828;color:#fff;padding:10px 16px;border-radius:8px;font-size:13px;z-index:99999;box-shadow:0 4px 12px rgba(0,0,0,.25);max-width:280px;line-height:1.4;';
        el.textContent='⚠️ Δεν συγχρονίστηκε με το cloud — οι αλλαγές είναι προς το παρόν μόνο σε αυτόν τον υπολογιστή';
        document.body.appendChild(el);
      }
      el.style.display='block';
    },
    _hideSyncError:function(){
      var el=document.getElementById('cloud-sync-error');
      if(el) el.style.display='none';
    },

    // ⚠️ Διαφορετικό μήνυμα από το _showSyncError: εδώ δεν είναι πρόβλημα δικτύου — κάποια
    // άλλη συσκευή/tab αποθήκευσε ήδη νεότερα δεδομένα. Ξαναδοκιμάζοντας το ίδιο save θα
    // ξαναπετύχαινε το ίδιο conflict (σωστά — καλύτερα να μπλοκάρει παρά να τα αντικαταστήσει
    // σιωπηλά), οπότε δίνουμε στον διαιτολόγο ρητή επιλογή να φορτώσει τα πιο πρόσφατα.
    _showConflictError:function(){
      var el=document.getElementById('cloud-conflict-error');
      if(!el){
        el=document.createElement('div');
        el.id='cloud-conflict-error';
        el.style.cssText='position:fixed;bottom:20px;right:20px;background:#8a5a00;color:#fff;padding:10px 16px;border-radius:8px;font-size:13px;z-index:99999;box-shadow:0 4px 12px rgba(0,0,0,.25);max-width:300px;line-height:1.4;';
        el.innerHTML='⚠️ Έγιναν αλλαγές σε άλλη συσκευή/tab — οι αλλαγές σου εδώ δεν αποθηκεύτηκαν, για να μη σβήσουν κάτι νεότερο.<br><a href="#" id="cloud-conflict-reload" style="color:#fff;text-decoration:underline;font-weight:600;">Φόρτωσε τα πιο πρόσφατα δεδομένα</a>';
        document.body.appendChild(el);
        var link=el.querySelector('#cloud-conflict-reload');
        if(link) link.addEventListener('click',function(e){ e.preventDefault(); Cloud.forceReloadFromCloud(); });
      }
      el.style.display='block';
    },
    _hideConflictError:function(){
      var el=document.getElementById('cloud-conflict-error');
      if(el) el.style.display='none';
    },

    // Ο διαιτολόγος επέλεξε ρητά να πετάξει τις τοπικές, μη-αποθηκευμένες αλλαγές του και να
    // δει τα πιο πρόσφατα δεδομένα του cloud (μετά από conflict). Σε αντίθεση με load(), εδώ
    // ΔΕΝ ελέγχουμε τοπικές αλλαγές — ο σκοπός είναι ακριβώς να αντικατασταθούν τα τοπικά
    // (μένουν πρώτα σε snapshot, για κάθε ενδεχόμενο).
    forceReloadFromCloud:function(){
      var self=this;
      this._hideConflictError();
      this.sb.from('user_data').select('data, version').eq('user_id',self.user.id).maybeSingle().then(function(res){
        if(res.error){ console.error('[CLOUD] forceReloadFromCloud', res.error); return; }
        var row=(res && res.data)?res.data:null;
        var d=(row && row.data)?row.data:null;
        if(!d) return;
        try{ if(typeof _rollingSnapshot==='function') _rollingSnapshot(); }catch(e){}
        self._applyCloudData(d, (row && typeof row.version==='number')?row.version:0);
        self._loaded=true;
        try{
          if(typeof renderSB==='function') renderSB();
          if(typeof renderHome==='function') renderHome();
          if(typeof renderMain==='function') renderMain();
        }catch(e){ console.error('[CLOUD] forceReloadFromCloud render', e); }
        if(typeof showSuccessToast==='function') showSuccessToast('✅ Φορτώθηκαν τα πιο πρόσφατα δεδομένα από το cloud.');
      }).catch(function(e){ console.error('[CLOUD] forceReloadFromCloud', e); });
    },

    // ── Ανάγνωση ΟΛΩΝ των γραμμών ενός πίνακα για πολλά tokens (2026-10-02) ──
    // Το Supabase (PostgREST max-rows) επιστρέφει έως 1000 γραμμές ανά αίτημα και κόβει ΣΙΩΠΗΛΑ τις
    // υπόλοιπες. Τα fetchAll* παρακάτω ζητούσαν όλους τους πελάτες μαζί με order ascending, οπότε μόλις
    // το σύνολο ξεπερνούσε τις 1000 χάνονταν οι ΠΙΟ ΠΡΟΣΦΑΤΕΣ μέρες — πελάτες που συμπλήρωναν κανονικά
    // φαίνονταν «καμία συμμετοχή». Τώρα: tokens σε ομάδες (κρατά το URL του .in() μικρό) και σελίδες των
    // 1000 μέχρι να έρθει άδεια σελίδα. Επιστρέφει {token:[rows]} ή null αν απέτυχε κάποιο αίτημα
    // (ώστε ο caller να ΜΗΝ αντικαταστήσει ένα καλό cache με μισά δεδομένα).
    _PAGE:1000, _TOKEN_CHUNK:60,
    _fetchAllByToken:function(table,cols,tokens,orderCol,label){
      var self=this, byToken={}, chunks=[];
      for(var i=0;i<tokens.length;i+=this._TOKEN_CHUNK) chunks.push(tokens.slice(i,i+this._TOKEN_CHUNK));
      function page(chunk,from){
        return self.sb.from(table).select(cols).in('token',chunk)
          .order(orderCol,{ascending:true}).order('token',{ascending:true})
          .range(from,from+self._PAGE-1).then(function(res){
            if(res.error) throw res.error;
            var rows=res.data||[];
            rows.forEach(function(r){ (byToken[r.token]=byToken[r.token]||[]).push(r); });
            // Συνεχίζει μέχρι ΑΔΕΙΑ σελίδα (όχι «μικρότερη από 1000»): αν το max-rows του project είναι
            // ρυθμισμένο χαμηλότερα, μια γεμάτη σελίδα θα έμοιαζε «τελευταία» και θα κόβαμε ξανά.
            return rows.length?page(chunk,from+rows.length):null;
          });
      }
      return chunks.reduce(function(p,chunk){ return p.then(function(){ return page(chunk,0); }); },Promise.resolve())
        .then(function(){ return byToken; })
        .catch(function(e){ console.error('[CLOUD] '+label, e && (e.message||e)); return null; });
    },

    // ── 💾 Τι έχει φορτώσει ΕΠΙΤΥΧΩΣ (2026-12-27) ── Το backup δίσκου (persistence.js) περιμένει όλα αυτά.
    // Γράφεται μόνο σε επιτυχία (0 γραμμές = επιτυχία, σφάλμα = όχι), ανά λογαριασμό και με τα tokens που
    // καλύφθηκαν: νέο link πελάτη που δεν έχει διαβαστεί ακόμα → η πηγή μετρά ξανά ως «λείπει».
    _srcOk:{}, _srcBusy:{},
    _srcDone:function(key,tokens){
      var m={}; (tokens||[]).forEach(function(t){ m[t]=1; });
      this._srcOk[key]={uid:this.user&&this.user.id, toks:m};
    },
    srcLoaded:function(key){
      var self=this, r=this._srcOk[key];
      if(key==='clients') return this._loaded===true;
      if(!r || !this.user || r.uid!==this.user.id) return false;
      if(key==='customRecipes') return true;
      return (Array.isArray(window.clients)?window.clients:[]).every(function(c){
        if(c.deleted) return true;
        var t=(key==='clientLogs'||key==='planFeedback')?(c.shareToken?[c.shareToken]:[]):self.checkinTokensFor(c);
        return t.every(function(x){ return r.toks[x]; });
      });
    },

    // ── 📈 ΠΡΟΟΔΟΣ ΠΕΛΑΤΗ (διάβασμα των checkins που στέλνει το plan.html) ──
    _checkinsCache:{},
    // Μία κλήση για όλους τους πελάτες μαζί (πιο γρήγορο από μία-μία).
    fetchAllCheckins:function(tokens){
      var self=this;
      if(!this.enabled || !this.user || !tokens || !tokens.length) return Promise.resolve({});
      return this._fetchAllByToken('checkins','token,date,meals_done,meals_total,water_glasses,water_goal,supps_done,supps_total',tokens,'date','fetchAllCheckins');
    },
    // Ξαναφορτώνει το cache και ξανασχεδιάζει τη λίστα πελατών (badges).
    refreshCheckinsCache:function(){
      var self=this;
      var tokens=[];
      (window.clients||[]).forEach(function(c){ if(!c.deleted) tokens=tokens.concat(self.checkinTokensFor(c)); });
      if(!tokens.length){ self._checkinsLoaded=true; self._srcDone('checkins',[]); return Promise.resolve(); }
      return this.fetchAllCheckins(tokens).then(function(byToken){
        if(!byToken) return;   // αποτυχία — κράτα το προηγούμενο cache αντί για μισά/κενά δεδομένα
        self._checkinsCache=byToken;
        self._srcDone('checkins',tokens);
        // 2026-11-22 Ενεργός/Σε παύση/Πρώην (js/client-list/lifecycle.js): οι προτάσεις «Πρώην» περιμένουν
        // να έρθουν και τα 3 caches (αλλιώς η «τελευταία δραστηριότητα» θα έβγαινε ψευδώς παλιά), και
        // ένας Πρώην που ξαναέκανε check-in επιστρέφει μόνος του στους Ενεργούς.
        self._checkinsLoaded=true;
        if(typeof lcAfterPortalRefresh==='function') lcAfterPortalRefresh();
        // νέα check-ins → και στο αρχείο backup του φακέλου (portalData, persistence.js· throttle 1/λεπτό)
        if(typeof _writeFileBackup==='function') try{ _writeFileBackup(false); }catch(e){}
        if(typeof renderSB==='function') renderSB();
        if(curId===null && curTab===0 && typeof renderHome==='function') renderHome();
        // ✅ 2026-08-01: το feedback πελάτη (progress/notes/plan-feedback) μετακόμισε στο "📝 Ραντεβού"
        // (#s3b) — πρέπει να ξανασχεδιάζεται εκείνο, όχι πια το #s3 (Ανθρωπομετρία) που δεν το περιέχει πια.
        var s3b=document.getElementById('s3b');
        if(s3b && typeof getC==='function' && typeof buildAppointmentsHtml==='function'){
          var cur=getC(); if(cur) s3b.innerHTML=buildAppointmentsHtml(cur);if(typeof ovRefresh==='function')ovRefresh();
        }
      });
    },
    // ── Παλιά λινκ πελάτη (2026-10-02) ──
    // Τα checkins είναι κλειδωμένα ανά token, όχι ανά πελάτη. Όταν το λινκ αλλάζει («🔄 Καθαρισμός &
    // νέο σύνδεσμος», μαζική ανανέωση στις Ρυθμίσεις, RLS-retry στο publishPlan) το παλιό token
    // ξεχνιόταν, και μαζί όλο το ιστορικό τήρησης — οι γραμμές έμεναν στη βάση αλλά αόρατες.
    // c.prevShareTokens τα κρατά (παλιότερο πρώτο) ώστε το checkinsFor να ενώνει όλο το ιστορικό.
    // Οι εγγραφές από ΠΡΙΝ από αυτή την αλλαγή δεν ανακτώνται — το παλιό token δεν είχε κρατηθεί πουθενά.
    rememberOldShareToken:function(c,tok){
      if(!c || !tok || tok===c.shareToken) return;
      if(!c.prevShareTokens) c.prevShareTokens=[];
      if(c.prevShareTokens.indexOf(tok)<0) c.prevShareTokens.push(tok);
    },
    checkinTokensFor:function(c){
      if(!c) return [];
      var t=(c.prevShareTokens||[]).slice();
      if(c.shareToken && t.indexOf(c.shareToken)<0) t.push(c.shareToken);
      return t;
    },
    // Τα checkins ενός πελάτη από ΟΛΑ τα λινκ του (από το cache — refreshCheckinsCache πρέπει να έχει
    // τρέξει πρώτα), ταξινομημένα κατά ημερομηνία. Αν δύο λινκ έχουν την ίδια μέρα (μέρα αλλαγής),
    // κερδίζει το νεότερο λινκ.
    checkinsFor:function(c){
      var self=this, toks=this.checkinTokensFor(c);
      if(toks.length===1) return this._checkinsCache[toks[0]] || [];
      var byDate={};
      toks.forEach(function(t){ (self._checkinsCache[t]||[]).forEach(function(r){ byDate[r.date]=r; }); });
      return Object.keys(byDate).sort().map(function(k){return byDate[k];});
    },

    // ── 📥 ΒΑΡΟΣ & ΣΗΜΕΙΩΣΕΙΣ ΠΕΛΑΤΗ (client_logs — γράφει το plan.html χωρίς login) ──
    _clientLogsCache:{},
    fetchAllClientLogs:function(tokens){
      var self=this;
      if(!this.enabled || !this.user || !tokens || !tokens.length) return Promise.resolve({});
      return this._fetchAllByToken('client_logs','token,date,weight_kg,note',tokens,'date','fetchAllClientLogs');
    },
    refreshClientLogsCache:function(){
      var self=this;
      var tokens=(window.clients||[]).filter(function(c){return c.shareToken && !c.deleted;}).map(function(c){return c.shareToken;});
      if(!tokens.length){ self._clientLogsLoaded=true; self._srcDone('clientLogs',[]); return Promise.resolve(); }
      return this.fetchAllClientLogs(tokens).then(function(byToken){
        if(!byToken) return;   // αποτυχία — κράτα το προηγούμενο cache αντί για μισά/κενά δεδομένα
        self._clientLogsCache=byToken;
        self._srcDone('clientLogs',tokens);
        self._clientLogsLoaded=true;   // βλ. refreshCheckinsCache (lifecycle.js)
        if(typeof lcAfterPortalRefresh==='function') lcAfterPortalRefresh();
        // ✅ 2026-08-01: πριν έλειπε από εδώ (μόνο το refreshCheckinsCache το έκανε) — το 💬 badge στη
        // λίστα πελατών/Αρχική διαβάζει clientHasNewClientNote() που εξαρτάται ΑΚΡΙΒΩΣ από αυτό το
        // cache, οπότε χωρίς αυτό το badge έμενε στο παλιό αποτέλεσμα μέχρι να τρέξει τυχαία κάποιο
        // άλλο re-render.
        if(typeof renderSB==='function') renderSB();
        if(curId===null && curTab===0 && typeof renderHome==='function') renderHome();
        // ✅ 2026-08-01: το feedback πελάτη (progress/notes/plan-feedback) μετακόμισε στο "📝 Ραντεβού"
        // (#s3b) — πρέπει να ξανασχεδιάζεται εκείνο, όχι πια το #s3 (Ανθρωπομετρία) που δεν το περιέχει πια.
        var s3b=document.getElementById('s3b');
        if(s3b && typeof getC==='function' && typeof buildAppointmentsHtml==='function'){
          var cur=getC(); if(cur) s3b.innerHTML=buildAppointmentsHtml(cur);if(typeof ovRefresh==='function')ovRefresh();
        }
      });
    },
    // Πλήρες ιστορικό καταχωρήσεων του πελάτη (μέτρα δικά του, χωριστά από το επίσημο weightLog
    // του διαιτολόγου — μόνο για σύγκριση, δεν πειράζει ποτέ τα δικά σου δεδομένα). Πιο πρόσφατα πρώτα.
    allClientLogsFor:function(c){
      if(!c || !c.shareToken) return [];
      var entries=(this._clientLogsCache[c.shareToken]||[]).slice();
      entries.sort(function(a,b){return a.date<b.date?1:-1;});
      return entries.slice(0,15);
    },

    // ── ⭐ ΕΒΔΟΜΑΔΙΑΙΟ FEEDBACK ΠΛΑΝΟΥ (plan_feedback — γράφει το plan.html χωρίς login) ──
    _planFeedbackCache:{},
    fetchAllPlanFeedback:function(tokens){
      var self=this;
      if(!this.enabled || !this.user || !tokens || !tokens.length) return Promise.resolve({});
      return this._fetchAllByToken('plan_feedback','token,week_start,breakfast,snacks,lunch,dinner,recipes_ease,ingredients_ease,training_energy,continue_likelihood,low_rating_reasons',tokens,'week_start','fetchAllPlanFeedback');
    },
    refreshPlanFeedbackCache:function(){
      var self=this;
      var tokens=(window.clients||[]).filter(function(c){return c.shareToken && !c.deleted;}).map(function(c){return c.shareToken;});
      if(!tokens.length){ self._planFeedbackLoaded=true; self._srcDone('planFeedback',[]); return Promise.resolve(); }
      return this.fetchAllPlanFeedback(tokens).then(function(byToken){
        if(!byToken) return;   // αποτυχία — κράτα το προηγούμενο cache αντί για μισά/κενά δεδομένα
        self._planFeedbackCache=byToken;
        self._srcDone('planFeedback',tokens);
        self._planFeedbackLoaded=true;   // βλ. refreshCheckinsCache (lifecycle.js)
        if(typeof lcAfterPortalRefresh==='function') lcAfterPortalRefresh();
        // ✅ 2026-08-01: πριν έλειπε από εδώ (μόνο το refreshCheckinsCache το έκανε) — το 😕 badge
        // στη λίστα πελατών/Αρχική εξαρτάται ΑΚΡΙΒΩΣ από αυτό το cache (clientHasLowPlanFeedback).
        if(typeof renderSB==='function') renderSB();
        if(curId===null && curTab===0 && typeof renderHome==='function') renderHome();
        // ✅ 2026-08-01: το feedback πελάτη (progress/notes/plan-feedback) μετακόμισε στο "📝 Ραντεβού"
        // (#s3b) — πρέπει να ξανασχεδιάζεται εκείνο, όχι πια το #s3 (Ανθρωπομετρία) που δεν το περιέχει πια.
        var s3b=document.getElementById('s3b');
        if(s3b && typeof getC==='function' && typeof buildAppointmentsHtml==='function'){
          var cur=getC(); if(cur) s3b.innerHTML=buildAppointmentsHtml(cur);if(typeof ovRefresh==='function')ovRefresh();
        }
      });
    },
    // Ιστορικό εβδομάδων feedback ενός πελάτη, πιο πρόσφατο πρώτα.
    planFeedbackFor:function(c){
      if(!c || !c.shareToken) return [];
      var entries=(this._planFeedbackCache[c.shareToken]||[]).slice();
      entries.sort(function(a,b){return a.week_start<b.week_start?1:-1;});
      return entries;
    },

    // ── 🔄 ΠΟΙΑ ΓΕΥΜΑΤΑ ΕΦΑΓΕ (client_meal_log — γράφει το plan.html, 2026-10-12) ──
    // Μέχρι τώρα ο διαιτολόγος διάβαζε μόνο τα ημερήσια σύνολα (checkins: «4/5»). Ο πίνακας αυτός
    // έχει το ανά-γεύμα map {"0":true,"3":{a,n,o,s,f}} — true = όπως στο πλάνο, αντικείμενο = έφαγε
    // εναλλακτική. Τροφοδοτεί την ενότητα «🔄 Αντικαταστάσεις» της Προόδου (tabs/progress.js).
    _mealLogCache:{},
    refreshMealLogCache:function(){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve();
      var tokens=[];
      (window.clients||[]).forEach(function(c){ if(!c.deleted) tokens=tokens.concat(self.checkinTokensFor(c)); });
      if(!tokens.length) { self._srcDone('mealLog',[]); return Promise.resolve(); }
      return this._fetchAllByToken('client_meal_log','token,date,meals_map',tokens,'date','fetchAllMealLogs').then(function(byToken){
        if(byToken){ self._mealLogCache=byToken; self._srcDone('mealLog',tokens); }   // null = σφάλμα — κράτα το προηγούμενο cache
      });
    },
    // Μόνο τα λινκ ΕΝΟΣ πελάτη (πριν από τη δημοσίευση) — συγχωνεύεται στο cache χωρίς να σβήνει τους
    // υπόλοιπους. Δεν απορρίπτει ποτέ: σε σφάλμα/χωρίς σύνδεση απλώς μένει το υπάρχον cache.
    refreshMealLogFor:function(c){
      var self=this, tokens=this.checkinTokensFor(c);
      if(!this.enabled || !this.user || !tokens.length) return Promise.resolve();
      return this._fetchAllByToken('client_meal_log','token,date,meals_map',tokens,'date','fetchMealLogFor').then(function(byToken){
        if(!byToken) return;
        tokens.forEach(function(t){ self._mealLogCache[t]=byToken[t]||[]; });
      },function(){});
    },
    // {date: meals_map} από ΟΛΑ τα λινκ του πελάτη (νεότερο λινκ κερδίζει την ίδια μέρα, όπως checkinsFor).
    mealLogFor:function(c){
      var self=this, byDate={};
      this.checkinTokensFor(c).forEach(function(t){ (self._mealLogCache[t]||[]).forEach(function(r){ byDate[r.date]=r.meals_map||{}; }); });
      return byDate;
    },

    // ── 🏃 ΓΥΜΝΑΣΤΙΚΗ (client_workout_log — γράφει το plan.html, 2026-11-12) ──
    // {date: {d:true} | {e:{t,m}}} — d = έκανε την προγραμματισμένη, e = εξτρά. Θέλει το
    // sql/2026-11-12_workout_log.sql — χωρίς αυτό η βάση γυρνά σφάλμα/0 γραμμές και η στήλη μένει κενή.
    _workoutLogCache:{},
    refreshWorkoutLogCache:function(){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve();
      var tokens=[];
      (window.clients||[]).forEach(function(c){ if(!c.deleted) tokens=tokens.concat(self.checkinTokensFor(c)); });
      if(!tokens.length) { self._srcDone('workoutLog',[]); return Promise.resolve(); }
      return this._fetchAllByToken('client_workout_log','token,date,data',tokens,'date','fetchAllWorkoutLogs').then(function(byToken){
        if(byToken){ self._workoutLogCache=byToken; self._srcDone('workoutLog',tokens); }
        // 🏋️ πίνακας ομάδας στους συνδέσμους γυμναστών (js/tabs/trainers.js) — το πολύ κάθε 12 ώρες
        if(typeof trainerHubsPeriodicRefresh==='function'){ try{ trainerHubsPeriodicRefresh(); }catch(e){} }
      },function(){});
    },
    // ── ⚠️ ΤΕΧΝΙΚΑ ΣΦΑΛΜΑΤΑ (client_errors — γράφει το js/error-reporter.js σε κάθε σελίδα, 2026-12-04) ──
    // Τελευταίες 14 μέρες, νεότερα πρώτα. Θέλει το sql/2026-12-04_client_errors.sql — χωρίς αυτό η βάση
    // γυρνά σφάλμα → το cache μένει κενό και το 🔔 απλά δεν δείχνει τίποτα.
    _clientErrorsCache:[],
    refreshClientErrors:function(){
      var self=this;
      if(!this.enabled || !this.user || !this.sb) return Promise.resolve();
      var since=new Date(Date.now()-14*86400000).toISOString();
      return this.sb.from('client_errors').select('id,created_at,token,page,kind,message,source,stack,url,ua,build,extra')
        .gte('created_at',since).order('created_at',{ascending:false}).limit(300)
        .then(function(res){
          if(res && !res.error && Array.isArray(res.data)){
            self._clientErrorsCache=res.data;
            if(typeof updateNotifBell==='function'){ try{ updateNotifBell(); }catch(e){} }
          }
        },function(){});
    },
    clientErrors:function(){ return this._clientErrorsCache||[]; },
    deleteClientErrors:function(ids){
      var self=this;
      ids=(ids||[]).filter(function(x){return x!=null;});
      if(!ids.length) return Promise.resolve();
      self._clientErrorsCache=(self._clientErrorsCache||[]).filter(function(r){ return ids.indexOf(r.id)<0; });
      if(!this.enabled || !this.user || !this.sb) return Promise.resolve();
      return this.sb.from('client_errors').delete().in('id',ids).then(function(){},function(){});
    },
    // ── 👎 «ΟΧΙ ΓΙΑ ΜΕΝΑ» (client_alt_reject — γράφει το plan.html, 2026-11-17) ──
    // ΜΙΑ γραμμή ανά link: data = {sig: {el,s,f,r,t,x?}} (βλ. sql/2026-11-17_alt_reject.sql). Χωρίς το SQL
    // η βάση γυρνά σφάλμα → το cache μένει κενό και όλα δουλεύουν όπως πριν.
    _altRejCache:{},
    refreshAltRejectCache:function(){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve();
      var tokens=[];
      (window.clients||[]).forEach(function(c){ if(!c.deleted) tokens=tokens.concat(self.checkinTokensFor(c)); });
      if(!tokens.length) { self._srcDone('altRejects',[]); return Promise.resolve(); }
      return this._fetchAllByToken('client_alt_reject','token,data,updated_at',tokens,'updated_at','fetchAllAltRejects').then(function(byToken){
        if(byToken){ self._altRejCache=byToken; self._srcDone('altRejects',tokens); }
      },function(){});
    },
    refreshAltRejectFor:function(c){
      var self=this, tokens=this.checkinTokensFor(c);
      if(!this.enabled || !this.user || !tokens.length) return Promise.resolve();
      return this._fetchAllByToken('client_alt_reject','token,data,updated_at',tokens,'updated_at','fetchAltRejectFor').then(function(byToken){
        if(!byToken) return;
        tokens.forEach(function(t){ self._altRejCache[t]=byToken[t]||[]; });
      },function(){});
    },
    // {sig: {sig,el,s,f,r,t,x?}} από ΟΛΑ τα links του πελάτη — ανά sig κερδίζει η νεότερη εγγραφή.
    altRejectsFor:function(c){
      var self=this, out={};
      this.checkinTokensFor(c).forEach(function(t){
        (self._altRejCache[t]||[]).forEach(function(r){
          var d=r.data||{};
          Object.keys(d).forEach(function(sig){
            var e=d[sig]; if(!e||typeof e!=='object') return;
            var cur=out[sig];
            if(!cur || String(e.t||'')>String(cur.t||'')) out[sig]=Object.assign({sig:sig},e);
          });
        });
      });
      return out;
    },
    workoutLogFor:function(c){
      var self=this, byDate={};
      this.checkinTokensFor(c).forEach(function(t){ (self._workoutLogCache[t]||[]).forEach(function(r){ byDate[r.date]=r.data||{}; }); });
      return byDate;
    },

    // ── 💊 ΠΟΙΑ ΣΥΜΠΛΗΡΩΜΑΤΑ ΠΗΡΕ + 🛒 ΛΙΣΤΑ ΑΓΟΡΩΝ (2026-10-22) ──
    // client_supp_log: {date: {"<όνομα συμπληρώματος όπως στο snapshot>": true}} — ίδιο μοτίβο με το
    // client_meal_log. client_shop_log: ΜΙΑ γραμμή ανά λινκ, μόνο η τρέχουσα κατάσταση {"<είδος>": true}
    // (ο πελάτης την καθαρίζει με «Καθάρισμα», άρα δεν υπάρχει ιστορικό). Θέλουν το
    // sql/2026-10-22_supp_shop_read_policy.sql — χωρίς αυτό η βάση γυρνά σιωπηλά 0 γραμμές.
    _suppLogCache:{}, _shopCache:{},
    refreshSuppLogCache:function(){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve();
      var tokens=[];
      (window.clients||[]).forEach(function(c){ if(!c.deleted) tokens=tokens.concat(self.checkinTokensFor(c)); });
      if(!tokens.length) { self._srcDone('suppLog',[]); return Promise.resolve(); }
      return this._fetchAllByToken('client_supp_log','token,date,supps_map',tokens,'date','fetchAllSuppLogs').then(function(byToken){
        if(byToken){ self._suppLogCache=byToken; self._srcDone('suppLog',tokens); }
      });
    },
    suppLogFor:function(c){
      var self=this, byDate={};
      this.checkinTokensFor(c).forEach(function(t){ (self._suppLogCache[t]||[]).forEach(function(r){ byDate[r.date]=r.supps_map||{}; }); });
      return byDate;
    },
    refreshShopCache:function(){
      var self=this;
      if(!this.enabled || !this.user) return Promise.resolve();
      var tokens=(window.clients||[]).filter(function(c){return c.shareToken && !c.deleted;}).map(function(c){return c.shareToken;});
      if(!tokens.length) return Promise.resolve();
      return this._fetchAllByToken('client_shop_log','token,checks,updated_at',tokens,'updated_at','fetchAllShopState').then(function(byToken){
        if(byToken) self._shopCache=byToken;
      });
    },
    // {checks, updated_at} του ΤΡΕΧΟΝΤΟΣ λινκ (η λίστα αγορών ανήκει στο snapshot εκείνου του λινκ), ή null.
    shopFor:function(c){
      var r=c && c.shareToken && (this._shopCache[c.shareToken]||[])[0];
      return r?{checks:r.checks||{}, updated_at:r.updated_at}:null;
    },
    // Το snapshot που ΒΛΕΠΕΙ ο πελάτης (λίστα αγορών, συμπληρώματα με τα ονόματα-κλειδιά του
    // client_supp_log). Ένας πελάτης τη φορά — τα snapshots είναι μεγάλα για να φέρνουμε όλα μαζί.
    // Cache ανά token: undefined = δεν ζητήθηκε, null = δεν βρέθηκε/σφάλμα (δεν ξαναζητιέται).
    _pubSnapCache:{},
    publishedSnapshotFor:function(c){ return (c && c.shareToken)?this._pubSnapCache[c.shareToken]:null; },
    fetchPublishedSnapshot:function(c){
      var self=this, tok=c && c.shareToken;
      if(!tok || !this.enabled || !this.user || this._pubSnapCache[tok]!==undefined) return Promise.resolve(false);
      this._pubSnapCache[tok]=null;
      return this.sb.from('shared_plans').select('snapshot').eq('token',tok).then(function(res){
        if(res.error){ console.error('[CLOUD] fetchPublishedSnapshot', res.error.message||res.error); return false; }
        var row=(res.data||[])[0];
        self._pubSnapCache[tok]=(row && row.snapshot)||null;
        return !!self._pubSnapCache[tok];
      });
    },

    // ── 🔗 ΥΓΕΙΑ ΣΥΝΔΕΣΜΟΥ PORTAL (2026-08-14) ──────────────────────────────
    // Το isStale() πιο πάνω ελέγχει ΜΟΝΟ αν άλλαξε το πλάνο ΤΟΠΙΚΑ μετά τη δημοσίευση — δεν βλέπει αν
    // η ίδια η γραμμή shared_plans χάθηκε από τη βάση (διαγραφή, χειροκίνητο cleanup, ό,τι άλλο) ΜΕΤΑ
    // από μια επιτυχημένη δημοσίευση. Αυτό βρέθηκε live σε πραγματικό test client — το τοπικό
    // _publishedPlanHash έλεγε "όλα καλά" ενώ ο πελάτης έβλεπε "Το πλάνο δεν βρέθηκε". Εδώ κάνουμε μια
    // ελαφριά ερώτηση ύπαρξης (token+expires_at, όχι ολόκληρο το snapshot) για όλους τους δημοσιευμένους
    // πελάτες μαζί, ίδιο μοτίβο με τα άλλα 3 caches παραπάνω.
    _linkHealthCache:{}, _linkHealthChecked:false,
    fetchLinkHealth:function(tokens){
      var self=this;
      if(!this.enabled || !this.user || !tokens || !tokens.length) return Promise.resolve(null);
      return this.sb.from('shared_plans').select('token,expires_at').in('token',tokens).then(function(res){
        if(res.error){ console.error('[CLOUD] fetchLinkHealth', res.error); return null; }
        var byToken={};
        (res.data||[]).forEach(function(r){ byToken[r.token]=r.expires_at||null; });
        return byToken;
      }).catch(function(e){ console.error('[CLOUD] fetchLinkHealth network error', e && e.message); return null; });
    },
    refreshLinkHealthCache:function(){
      var self=this;
      var tokens=(window.clients||[]).filter(function(c){return c.shareToken && !c.deleted;}).map(function(c){return c.shareToken;});
      if(!tokens.length) return Promise.resolve();
      return this.fetchLinkHealth(tokens).then(function(byToken){
        // null = σφάλμα δικτύου/άδειας — κράτα το προηγούμενο (γνωστό) αποτέλεσμα αντί να το σβήσεις
        // με "άγνωστο", αλλιώς μια στιγμιαία αποτυχία δικτύου θα έκρυβε σιωπηλά ένα ήδη-γνωστό σπασμένο link.
        if(byToken===null) return;
        self._linkHealthCache=byToken;
        self._linkHealthChecked=true;
        var s3b=document.getElementById('s3b');
        if(s3b && typeof getC==='function' && typeof buildAppointmentsHtml==='function'){
          var cur=getC(); if(cur) s3b.innerHTML=buildAppointmentsHtml(cur);if(typeof ovRefresh==='function')ovRefresh();
        }
      });
    },
    // {checked:false} αν δεν έχει τρέξει ποτέ ο έλεγχος αυτή τη συνεδρία — το digest ΔΕΝ πρέπει να
    // υποθέσει σπασμένο link σε αυτή την περίπτωση, μόνο όταν πραγματικά το επιβεβαίωσε.
    linkHealthFor:function(c){
      if(!c || !c.shareToken) return {checked:true, exists:null};
      if(!this._linkHealthChecked) return {checked:false};
      var has=this._linkHealthCache.hasOwnProperty(c.shareToken);
      var expiresAt=has?this._linkHealthCache[c.shareToken]:null;
      var expired=has && expiresAt && new Date(expiresAt)<new Date();
      return {checked:true, exists:has, expired:!!expired, expiresAt:expiresAt};
    }
  };
  // 💾 _srcBusy[πηγή] = το φόρτωμα που τρέχει τώρα, ώστε το backup δίσκου να το περιμένει αντί να ξαναρωτά τη βάση.
  [['clients','load'],['customRecipes','_loadCustomRecipes'],['checkins','refreshCheckinsCache'],['clientLogs','refreshClientLogsCache'],
   ['planFeedback','refreshPlanFeedbackCache'],['mealLog','refreshMealLogCache'],['workoutLog','refreshWorkoutLogCache'],
   ['altRejects','refreshAltRejectCache'],['suppLog','refreshSuppLogCache']].forEach(function(x){
    var key=x[0], orig=Cloud[x[1]];
    Cloud[x[1]]=function(){
      var p=orig.apply(this,arguments);
      Cloud._srcBusy[key]=p;
      var end=function(){
        if(Cloud._srcBusy[key]===p) delete Cloud._srcBusy[key];
        if(typeof _backupSourceSettled==='function') _backupSourceSettled();
      };
      p.then(end,end);
      return p;
    };
  });
  window.Cloud = Cloud;

  // 🛡️ Αν ο χρήστης κλείσει/αλλάξει καρτέλα ενώ εκκρεμεί debounced save (1.5s),
  // στείλε το push αμέσως αντί να το χάσουμε σιωπηλά (βλ. code review: race condition).
  // ⚠️ 2026-09-11: καλούσε _pushNow() απευθείας, παρακάμπτοντας το _pushChain — αν ένα
  // προηγούμενο push ήταν ήδη "στον αέρα" (π.χ. από το προηγούμενο save() που μόλις πυροδότησε),
  // αυτό διάβαζε self._version πριν ενημερωθεί και ξανάβγαζε το ίδιο ψευδές conflict που
  // διόρθωσε το _queuePush — μόνο που εδώ, μια αλλαγή καρτέλας/παραθύρου ενώ δουλεύεις είναι
  // πολύ πιο συχνή από τη σπάνια σύμπτωση χρόνου του αρχικού bug. _queuePush() στέλνει το ίδιο
  // άμεσα (καμία επιπλέον καθυστέρηση 1.5s) αλλά περνάει από την ίδια ουρά σειριοποίησης.
  document.addEventListener('visibilitychange', function(){
    if(document.visibilityState==='hidden' && Cloud._t){
      clearTimeout(Cloud._t);
      Cloud._t=null;
      Cloud._queuePush();
    }
  });
})();

// ── Βοηθητικές συναρτήσεις για το σκορ/σερί προόδου πελάτη από τα checkins ──
function ckDayKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
// «Σημαντική» μεταβολή σκορ τήρησης εβδομάδα-με-εβδομάδα (μονάδες %) — κοινό κατώφλι για όλα τα ▲/▼.
var CK_TREND_MIN_PP=5;
// Τα 7 κλειδιά ημερών (Δευ→Κυρ) της εβδομάδας που περιέχει το `ref` (Date ή 'YYYY-MM-DD'· default: σήμερα).
function ckWeekKeysFor(ref){
  var base=ref==null?new Date():(typeof ref==='string'?new Date(ref+'T00:00:00'):new Date(ref));
  var js=base.getDay(), toMon=(js===0?-6:1-js);
  var mon=new Date(base); mon.setDate(base.getDate()+toMon); mon.setHours(0,0,0,0);
  var arr=[]; for(var i=0;i<7;i++){var d=new Date(mon);d.setDate(mon.getDate()+i);arr.push(ckDayKey(d));}
  return arr;
}
function ckWeekDates(offset){
  var d=new Date(); d.setDate(d.getDate()+(offset||0)*7);
  return ckWeekKeysFor(d);
}
function ckRowsByDate(rows){
  var m={}; (rows||[]).forEach(function(r){m[r.date]=r;}); return m;
}
// 2026-12-22: το νερό μετράει ΑΝΑΛΟΓΙΚΑ στο ποσοστό/σκορ (11/12 ποτήρια = 92%, όχι 0) μέσω watSum.
// watDone = μέρες με ολόκληρο τον στόχο. Το σερί (ckIsGoodDay) θέλει πάντα ολόκληρο. Ίδιος κανόνας σε
// plan.html (pillarStats) και syntonismos.html.
function ckPillarStats(rows){
  var dietDone=0,dietTot=0,supDone=0,supTot=0,watDone=0,watSum=0,watTot=0,any=false;
  (rows||[]).forEach(function(r){
    if(r.meals_total){dietTot++; if(r.meals_done>=r.meals_total)dietDone++;}
    if(r.supps_total){supTot++; if(r.supps_done>=r.supps_total)supDone++;}
    if(r.water_goal){watTot++; watSum+=Math.min(1,(r.water_glasses||0)/r.water_goal); if(r.water_glasses>=r.water_goal)watDone++;}
    if(r.meals_done>0||r.supps_done>0||r.water_glasses>0)any=true;
  });
  return {dietDone:dietDone,dietTot:dietTot,supDone:supDone,supTot:supTot,watDone:watDone,watSum:watSum,watTot:watTot,anyData:any};
}
function ckOverallScore(st){
  var ps=[]; if(st.dietTot)ps.push(st.dietDone/st.dietTot); if(st.supTot)ps.push(st.supDone/st.supTot); if(st.watTot)ps.push(st.watSum/st.watTot);
  if(!ps.length)return null; return Math.round(ps.reduce(function(a,b){return a+b;},0)/ps.length*100);
}
function ckWeekScore(byDate,offset){
  var rows=ckWeekDates(offset).map(function(k){return byDate[k];}).filter(Boolean);
  var st=ckPillarStats(rows);
  return st.anyData?ckOverallScore(st):null;
}
// «Καλή» ημέρα check-in = τηρήθηκαν ΟΛΟΙ οι στόχοι που ορίστηκαν (γεύματα/συμπληρώματα/νερό).
function ckIsGoodDay(r){
  if(!r) return false;
  if(r.meals_total && r.meals_done<r.meals_total) return false;
  if(r.supps_total && r.supps_done<r.supps_total) return false;
  if(r.water_goal && r.water_glasses<r.water_goal) return false;
  return true;
}
function ckStreak(byDate){
  var n=0, d=new Date(); d.setHours(0,0,0,0);
  if(!ckIsGoodDay(byDate[ckDayKey(d)])) d.setDate(d.getDate()-1);
  var guard=0;
  while(ckIsGoodDay(byDate[ckDayKey(d)])){ n++; d.setDate(d.getDate()-1); guard++; if(guard>365)break; }
  return n;
}
// Μέρες από το τελευταίο check-in (Infinity αν δεν υπάρχει κανένα).
function ckDaysSinceLast(rows){
  if(!rows || !rows.length) return Infinity;
  var last=rows[rows.length-1].date;
  var d0=new Date(last+'T00:00:00'), d1=new Date(); d1.setHours(0,0,0,0);
  return Math.round((d1-d0)/86400000);
}
