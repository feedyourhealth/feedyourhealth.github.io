// js/error-reporter.js
// ⚠️ Καταγραφή σφαλμάτων (2026-12-04). Φορτώνεται ΠΡΩΤΟ σε κάθε σελίδα πελάτη (plan, stoxoi, imerologio,
// kouzina, gymnastis, metriseis, intake, syntonismos) και στο Dietologist.html.
// Ό,τι «σκάσει» στο κινητό του πελάτη (JS σφάλμα, promise που απέτυχε) στέλνεται ως ΜΙΑ γραμμή στον
// πίνακα client_errors (sql/2026-12-04_client_errors.sql) → ο διαιτολόγος το βλέπει στο 🔔 «⚠️ Τεχνικά».
//
// Κανόνες ώστε να μην ενοχλεί ποτέ τον πελάτη:
//   • δεν δείχνει τίποτα στην οθόνη, δεν πετάει ποτέ δικό του σφάλμα (όλα μέσα σε try/catch)
//   • το πολύ 6 αναφορές ανά φόρτωση σελίδας, και το ίδιο σφάλμα μόνο μία φορά
//   • αγνοεί θόρυβο: «Script error.» (άλλο domain), extensions του browser, ResizeObserver, εκτός σύνδεσης
//   • το token στέλνεται χωριστά (για να ξέρουμε ποιος πελάτης)· το url αποθηκεύεται ΧΩΡΙΣ το ?t=…
// Χειροκίνητη αναφορά από τον κώδικα: window.fyhReportError('μήνυμα' | Error, {extra}).
(function(){
  if(window.fyhReportError) return;
  var MAX_PER_LOAD=6, sent=0, seen={}, t0=Date.now(), client=null;

  function pageName(){
    var p=(location.pathname.split('/').pop()||'index.html').replace(/\.html?$/i,'')||'index';
    return p==='Dietologist'?'app':p;
  }
  function token(){
    try{ var q=new URLSearchParams(location.search); return q.get('t')||q.get('token')||q.get('h')||''; }catch(e){ return ''; }
  }
  // Οι σελίδες πελατών ορίζουν `const SUPABASE_URL` (κοινό lexical scope, όχι window.*), η εφαρμογή window.*.
  function cfg(){
    var u=window.SUPABASE_URL, k=window.SUPABASE_KEY;
    try{ if(!u && typeof SUPABASE_URL!=='undefined') u=SUPABASE_URL; }catch(e){}
    try{ if(!k && typeof SUPABASE_KEY!=='undefined') k=SUPABASE_KEY; }catch(e){}
    return (u && k)?{u:u,k:k}:null;
  }
  function build(){
    try{ var m=document.querySelector('meta[name="fyh-build"]'); return m?m.getAttribute('content'):''; }catch(e){ return ''; }
  }
  function isNoise(msg,src){
    msg=String(msg||'');
    if(!msg || /^Script error\.?$/i.test(msg)) return true;
    if(/ResizeObserver loop/i.test(msg)) return true;
    if(/(chrome|moz|safari(-web)?)-extension:\/\//i.test(String(src||''))) return true;
    if(/(chrome|moz|safari(-web)?)-extension:\/\//i.test(msg)) return true;
    try{ if(navigator.onLine===false) return true; }catch(e){}
    return false;
  }
  function rpc(cli,payload){
    return cli.rpc('log_client_error',payload).then(function(){},function(){});
  }
  function send(payload){
    try{
      // Εφαρμογή: με τον συνδεδεμένο χρήστη (το RPC τότε ξέρει σε ποιον ανήκει χωρίς token)
      var C=window.Cloud;
      if(C && C.sb && C.user && typeof C.sb.rpc==='function') return rpc(C.sb,payload);
      if(!client){
        var c=cfg();
        if(!c || !window.supabase || typeof window.supabase.createClient!=='function') return false;
        client=window.supabase.createClient(c.u,c.k,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'fyh-err-reporter'}});
      }
      return rpc(client,payload);
    }catch(e){ return false; }
  }
  // Σφάλματα πριν φορτώσει το supabase-js / οριστεί το SUPABASE_URL → περιμένουν το load.
  var queue=[];
  function flush(){ var q=queue; queue=[]; q.forEach(function(p){ if(send(p)===false) queue.push(p); }); }
  window.addEventListener('load',function(){ setTimeout(flush,1500); });

  function report(kind,msg,src,stack,extra){
    try{
      msg=String(msg||'').slice(0,500);
      if(isNoise(msg,src)) return;
      var key=kind+'|'+msg+'|'+(src||'');
      if(seen[key] || sent>=MAX_PER_LOAD) return;
      seen[key]=1; sent++;
      var info={
        kind:kind, message:msg, source:src?String(src).slice(0,300):null,
        stack:stack?String(stack).slice(0,2000):null,
        url:location.origin+location.pathname, ua:(navigator.userAgent||'').slice(0,300), build:build(),
        extra:Object.assign({w:window.innerWidth,h:window.innerHeight,lang:(document.documentElement.lang||''),secs:Math.round((Date.now()-t0)/1000)},extra||{})
      };
      var payload={p_token:token()||null,p_page:pageName(),p_info:info};
      if(send(payload)===false) queue.push(payload);
    }catch(e){}
  }
  function shortSrc(file,line,col){
    if(!file) return null;
    var f=String(file).replace(location.origin+'/','').replace(/\?v=[^:]*/,'');
    return f+(line?(':'+line+(col?(':'+col):'')):'');
  }

  window.addEventListener('error',function(ev){
    try{
      if(ev && ev.target && ev.target!==window && (ev.target.src||ev.target.href)){
        // Αρχείο που δεν φόρτωσε (<script>/<link>) — μόνο τα δικά μας
        var u=String(ev.target.src||ev.target.href);
        if(u.indexOf(location.origin)===0) report('load','Δεν φόρτωσε: '+u.replace(location.origin+'/','').replace(/\?.*$/,''),null,null);
        return;
      }
      var e=ev.error;
      report('error',(e&&e.message)||ev.message,shortSrc(ev.filename,ev.lineno,ev.colno),e&&e.stack);
    }catch(x){}
  },true);
  window.addEventListener('unhandledrejection',function(ev){
    try{
      var r=ev.reason, msg=(r&&(r.message||r.error_description||r.msg))||(typeof r==='string'?r:'');
      if(!msg){ try{ msg=JSON.stringify(r).slice(0,300); }catch(x){ msg=String(r); } }
      report('promise',msg,null,r&&r.stack);
    }catch(x){}
  });

  window.fyhReportError=function(err,extra){
    try{
      var msg=(err&&err.message)||(typeof err==='string'?err:'');
      if(!msg){ try{ msg=JSON.stringify(err); }catch(x){ msg=String(err); } }
      report('manual',msg,null,err&&err.stack,extra);
    }catch(x){}
  };
})();
