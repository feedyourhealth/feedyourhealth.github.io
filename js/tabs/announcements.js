// js/tabs/announcements.js
// 📣 Ανακοινώσεις / ευχές στο link του πελάτη (2026-12-10).
//
// Ζει μέσα στο 💬 Μηνύματα (κουμπί «📣 Ανακοινώσεις», βλ. renderMessages στο messages.js) + δύο
// συντομεύσεις: κάρτα στην Αρχική λίγες μέρες πριν από Χριστούγεννα / Πρωτοχρονιά / Πάσχα
// (annHomeCardHtml) και chip «📣 Μήνυμα στο link» στη σελίδα πελάτη (render-main.js).
//
// Πίνακες announcements + announcement_views (sql/2026-12-10_announcements.sql). Για κάθε παραλήπτη
// αποθηκεύεται από πριν όνομα σε κλητική, γλώσσα, από–έως και ώρα push — έτσι οι ρωσόφωνοι παίρνουν
// τη χριστουγεννιάτικη ευχή στις 7/1 και οι τουρκόφωνοι εξαιρούνται από Χριστούγεννα/Πάσχα, χωρίς
// ειδική λογική στο link ή στο scripts/push_notify.py. Τις μέρες που φεύγει push ευχής, οι
// υπενθυμίσεις push του link σταματούν (push_notify.py).

var ANN={list:[], views:{}, loaded:false, loading:null, error:null};
var ANN_LANGS=['el','en','ru','tr'];
var ANN_LANG_LBL={el:'Ελληνικά',en:'English',ru:'Русский',tr:'Türkçe'};
var ANN_SIG_DEFAULT={el:'Στέφανος Πίσινος',en:'Stephanos Pissinos',ru:'Stephanos Pissinos',tr:'Stephanos Pissinos'};

// Πρότυπα. exclude: γλώσσες που δεν το παίρνουν. icon: Tabler icon στο link.
var ANN_TPL={
  xmas:{label:'🎄 Χριστούγεννα', icon:'christmas-tree', exclude:['tr'], texts:{
    el:{t:'Καλά Χριστούγεννα, {name}!', b:'Χρόνια πολλά σε σένα και στους δικούς σου. Απόλαυσε το γιορτινό τραπέζι χωρίς τύψεις — τα λέμε μετά τις γιορτές!'},
    en:{t:'Merry Christmas, {name}!', b:'Wishing you and your loved ones a wonderful Christmas. Enjoy the festive table without guilt — see you after the holidays!'},
    ru:{t:'С Рождеством, {name}!', b:'Желаю вам и вашим близким светлого Рождества. Наслаждайтесь праздничным столом без чувства вины — увидимся после праздников!'},
    tr:{t:'Mutlu Noeller, {name}!', b:'Sana ve sevdiklerine güzel bir Noel dilerim. Bayram sofrasının tadını suçluluk duymadan çıkar — bayramdan sonra görüşürüz!'}}},
  newyear:{label:'🎉 Πρωτοχρονιά', icon:'confetti', exclude:[], texts:{
    el:{t:'Καλή χρονιά, {name}!', b:'Να έχεις μια υγιή, δυνατή και γεμάτη χαρά χρονιά. Σε ευχαριστώ για την εμπιστοσύνη σου!'},
    en:{t:'Happy New Year, {name}!', b:'Wishing you a healthy, strong and joyful year. Thank you for your trust!'},
    ru:{t:'С Новым годом, {name}!', b:'Желаю вам здорового, сильного и радостного года. Спасибо за доверие!'},
    tr:{t:'Mutlu yıllar, {name}!', b:'Sağlıklı, güçlü ve neşe dolu bir yıl dilerim. Güvenin için teşekkürler!'}}},
  easter:{label:'🥚 Πάσχα', icon:'egg', exclude:['tr'], texts:{
    el:{t:'Καλό Πάσχα, {name}!', b:'Χρόνια πολλά! Να περάσεις όμορφα με τους δικούς σου. Χαλαρά με τις ποσότητες στο τραπέζι — και την Τρίτη πάλι στο πρόγραμμα!'},
    en:{t:'Happy Easter, {name}!', b:'Enjoy the time with your loved ones. Go easy on the portions — and back to the plan on Tuesday!'},
    ru:{t:'Христос Воскресе, {name}!', b:'Хорошо проведите время с близкими. Не переусердствуйте за столом — и со вторника снова по плану!'},
    tr:{t:'İyi bayramlar, {name}!', b:'Sevdiklerinle güzel vakit geçir. Sofrada porsiyonlara dikkat — salıdan itibaren yine plana!'}}},
  custom:{label:'✏️ Δικό μου', icon:'speakerphone', exclude:[], texts:{el:{t:'',b:''},en:{t:'',b:''},ru:{t:'',b:''},tr:{t:'',b:''}}}
};
var ANN_ICON_EMOJI={'christmas-tree':'🎄','confetti':'🎉','egg':'🥚','speakerphone':'📣','trophy':'🏆'};

// ── Ημερομηνίες ──────────────────────────────────────────────────────────────────────────────
function annKey(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function annDate(k){ var p=String(k).slice(0,10).split('-'); return new Date(+p[0],+p[1]-1,+p[2],12); }
function annAdd(k,n){ var d=annDate(k); d.setDate(d.getDate()+n); return annKey(d); }
function annToday(){ return annKey(new Date()); }
function annDM(k){ if(!k) return ''; var p=String(k).slice(0,10).split('-'); return (+p[2])+'/'+(+p[1]); }
function annDaysBetween(a,b){ return Math.round((annDate(b)-annDate(a))/86400000); }
// Ορθόδοξο Πάσχα (Meeus, ιουλιανό + 13 μέρες — ισχύει 1900–2099).
function annOrthodoxEaster(y){
  var a=y%4, b=y%7, c=y%19, d=(19*c+15)%30, e=(2*a+4*b-d+34)%7;
  var m=Math.floor((d+e+114)/31), day=((d+e+114)%31)+1;
  var dt=new Date(y,m-1,day,12); dt.setDate(dt.getDate()+13);
  return annKey(dt);
}
// Οι ημερομηνίες μιας γιορτής για τη χρονιά y: {from,to,push,time, ru:{…} για τα Χριστούγεννα}.
function annHolidayDates(kind,y){
  if(kind==='xmas') return {from:y+'-12-24', to:y+'-12-27', push:y+'-12-25', time:'10:00',
                            ru:{from:(y+1)+'-01-06', to:(y+1)+'-01-08', push:(y+1)+'-01-07', time:'10:00'}};
  if(kind==='newyear') return {from:y+'-12-31', to:(y+1)+'-01-03', push:(y+1)+'-01-01', time:'11:00'};
  if(kind==='easter'){ var e=annOrthodoxEaster(y); return {from:annAdd(e,-1), to:annAdd(e,1), push:e, time:'10:00'}; }
  return null;
}
// Η επόμενη (ή τρέχουσα) εμφάνιση μιας γιορτής από σήμερα.
function annNextHoliday(kind){
  var t=annToday(), y=new Date().getFullYear();
  for(var yy=y-1; yy<=y+1; yy++){ var d=annHolidayDates(kind,yy); if(d && d.to>=t) return Object.assign({year:yy},d); }
  return null;
}

// ── Cloud ────────────────────────────────────────────────────────────────────────────────────
function annSb(){ return (window.Cloud && window.Cloud.enabled && window.Cloud.sb && window.Cloud.user)?window.Cloud.sb:null; }
function annLoad(force){
  var sb=annSb();
  if(!sb) return Promise.resolve(false);
  if(ANN.loading && !force) return ANN.loading;
  ANN.loading=Promise.all([
    sb.from('announcements').select('*').order('created_at',{ascending:false}).limit(300),
    sb.from('announcement_views').select('ann_id,token,seen_at,pushed_at').limit(20000)
  ]).then(function(r){
    if(r[0].error) throw r[0].error;
    ANN.list=r[0].data||[];
    var v={};
    (r[1].data||[]).forEach(function(x){
      var o=v[x.ann_id]||(v[x.ann_id]={seen:{},pushed:{}});
      if(x.seen_at) o.seen[x.token]=1;
      if(x.pushed_at) o.pushed[x.token]=1;
    });
    ANN.views=v; ANN.loaded=true; ANN.error=null;
    return true;
  }).catch(function(e){
    console.warn('[announcements] load failed',e);
    ANN.error=/announcements/i.test((e&&e.message)||'')?'Δεν βρέθηκε ο πίνακας ανακοινώσεων — τρέξε το sql/2026-12-10_announcements.sql στο Supabase.':'Δεν φόρτωσαν οι ανακοινώσεις. Δοκίμασε ξανά.';
    ANN.loaded=true;
    return false;
  }).then(function(x){ ANN.loading=null; return x; });
  return ANN.loading;
}

// ── Παραλήπτες ───────────────────────────────────────────────────────────────────────────────
function annLinkOk(c){
  if(!c || c.deleted || !c.shareToken) return false;
  if(window.Cloud && typeof window.Cloud.linkHealthFor==='function'){
    var h=window.Cloud.linkHealthFor(c);
    if(h.checked && (h.exists===false || h.expired)) return false;
  }
  return true;
}
function annIsCurrentClient(c){
  if(!c || c.deleted) return false;
  if(typeof lcIsFormer==='function') return !lcIsFormer(c);
  return !c.archived;
}
function annFirstName(c){
  var f=String(c.name||'').trim().split(/\s+/)[0]||'';
  if((c.lang||'el')==='el' && typeof greekVocative==='function') f=greekVocative(f);
  return f;
}
function annGroups(){
  var g={};
  (window.clients||[]).forEach(function(c){ if(annIsCurrentClient(c) && c.group) g[c.group]=(g[c.group]||0)+1; });
  return Object.keys(g).sort();
}
function annByToken(){
  var m={};
  (window.clients||[]).forEach(function(c){ if(c && !c.deleted){ if(c.shareToken) m[c.shareToken]=c; (c.prevShareTokens||[]).forEach(function(t){ if(!m[t]) m[t]=c; }); } });
  return m;
}

// ── Κείμενο όπως θα το δει ο πελάτης (ίδια λογική με το plan.html) ──────────────────────────────
function annFill(s,name){
  s=String(s||'');
  if(!name) return s.replace(/,\s*\{name\}/g,'').replace(/\s*\{name\}/g,'');
  return s.replace(/\{name\}/g,name);
}
function annTextFor(texts,lang){
  var t=texts||{};
  var pick=function(l){ var x=t[l]; return (x && (x.t||x.b))?x:null; };
  return pick(lang)||pick('en')||pick('el')||{t:'',b:''};
}

// ── Λίστα στο 💬 Μηνύματα ────────────────────────────────────────────────────────────────────
function annSpan(a){
  var from=null,to=null,push=null;
  Object.keys(a.targets||{}).forEach(function(k){
    var x=a.targets[k];
    if(x.from && (!from || x.from<from)) from=x.from;
    if(x.to && (!to || x.to>to)) to=x.to;
    if(x.push && (!push || x.push<push)) push=x.push;
  });
  return {from:from,to:to,push:push};
}
function annStatus(a){
  var s=annSpan(a), t=annToday();
  if(s.from && s.from>t) return 'scheduled';
  if(s.to && s.to<t) return 'past';
  return 'active';
}
function annAudienceText(a){
  var toks=Object.keys(a.targets||{}), n=toks.length;
  if(n===1){ var c=annByToken()[toks[0]]; return 'Μόνο: '+esc(c?c.name:(a.targets[toks[0]].n||'1 πελάτης')); }
  return n+' πελάτες';
}
function annRowHtml(a){
  var st=annStatus(a), s=annSpan(a), n=Object.keys(a.targets||{}).length;
  var v=ANN.views[a.id]||{seen:{},pushed:{}};
  var seen=Object.keys(v.seen).length, pushed=Object.keys(v.pushed).length;
  var el=annTextFor(a.texts,'el');
  var title=annFill(el.t,'').replace(/[,!]\s*$/,'')||'(χωρίς τίτλο)';
  var dates='κάρτα '+annDM(s.from)+(s.to&&s.to!==s.from?'–'+annDM(s.to):'');
  var ru=Object.keys(a.targets||{}).some(function(k){ return a.targets[k].l==='ru'; }) && a.kind==='xmas';
  if(s.push) dates+=' · push '+annDM(s.push)+' '+String(s.push).slice(11,16);
  var badge='';
  if(st==='scheduled'){ var dd=annDaysBetween(annToday(),s.from); badge='<span class="ann-pill ann-pill-sched">σε '+dd+(dd===1?' μέρα':' μέρες')+'</span>'; }
  var stats=(st==='scheduled')?'':'<div class="ann-stat">'+seen+' από '+n+' την είδαν'+(s.push?' · '+pushed+' push':'')+'</div>';
  var actions='';
  if(st!=='past') actions+='<button type="button" class="hm-action-btn" title="Αλλαγή" onclick="annOpenForm({id:\''+a.id+'\'})">✏️</button>'
    +'<button type="button" class="hm-action-btn ann-del" title="Διαγραφή" onclick="annDelete(\''+a.id+'\')">🗑️</button>';
  else actions+='<button type="button" class="hm-action-btn" title="Ίδιο κείμενο, ημερομηνίες της επόμενης φοράς, σε όλους" onclick="annOpenForm({again:\''+a.id+'\'})">📋 Ξανά</button>';
  return '<div class="ann-row'+(st==='past'?' ann-row-past':'')+'">'
    +'<div class="ann-ico">'+(ANN_ICON_EMOJI[a.icon]||'📣')+'</div>'
    +'<div class="ann-main"><div class="ann-title">'+esc(title)+'</div>'
    +'<div class="ann-sub">'+annAudienceText(a)+' · '+dates+(ru?' · ru στις 7/1':'')+'</div>'+stats+'</div>'
    +badge+actions+'</div>';
}
function annListHtml(){
  if(!annSb()) return '<div class="hm-card"><div class="hm-empty">Οι ανακοινώσεις χρειάζονται σύνδεση στο cloud.</div></div>';
  if(!ANN.loaded) return '<div class="hm-card"><div class="hm-empty">⏳ Φόρτωση…</div></div>';
  if(ANN.error) return '<div class="hm-card"><div class="hm-empty">'+esc(ANN.error)+'</div></div>';
  var g={scheduled:[],active:[],past:[]};
  ANN.list.forEach(function(a){ g[annStatus(a)].push(a); });
  g.scheduled.sort(function(a,b){ return (annSpan(a).from||'')<(annSpan(b).from||'')?-1:1; });
  var sec=function(lbl,arr){ return arr.length?'<div class="ann-sec">'+lbl+'</div>'+arr.map(annRowHtml).join(''):''; };
  var body=sec('Προγραμματισμένες',g.scheduled)+sec('Ενεργές τώρα',g.active)+sec('Ιστορικό',g.past);
  if(!body) body='<div class="hm-empty">Καμία ανακοίνωση ακόμα. Με το «📣 Νέα ανακοίνωση» στέλνεις ευχή ή μήνυμα σε όλους, σε μια ομάδα ή σε έναν πελάτη — φαίνεται ως κάρτα στην Αρχική του link και, αν θες, ως ειδοποίηση στο κινητό.</div>';
  return '<div class="hm-card ann-card">'+body+'</div>';
}
function annRenderInto(){
  var el=document.getElementById('ann-list');
  if(el) el.innerHTML=annListHtml();
}
function annSectionHtml(){
  if(!ANN.loaded && annSb()) annLoad().then(annRenderInto);
  return '<div style="display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;align-items:center">'
    +'<button type="button" class="hm-action-btn" onclick="annOpenForm({})">📣 Νέα ανακοίνωση</button>'
    +'<button type="button" class="hm-action-btn" style="background:#f0f7f7;color:var(--teal)" onclick="annLoad(true).then(annRenderInto)">🔄 Ανανέωση</button>'
    +'</div><div id="ann-list">'+annListHtml()+'</div>';
}
function annDelete(id){
  var a=ANN.list.find(function(x){ return x.id===id; }); if(!a) return;
  var el=annTextFor(a.texts,'el');
  if(!confirm('Διαγραφή της ανακοίνωσης «'+annFill(el.t,'')+'»;\nΔεν θα εμφανιστεί και δεν θα φύγει push σε κανέναν.')) return;
  var sb=annSb(); if(!sb) return;
  sb.from('announcements').delete().eq('id',id).then(function(r){
    if(r.error){ showErrorToast('Δεν διαγράφηκε: '+r.error.message); return; }
    ANN.list=ANN.list.filter(function(x){ return x.id!==id; });
    annRenderInto(); annRefreshHome();
    showSuccessToast('🗑️ Η ανακοίνωση διαγράφηκε.');
  });
}

// ── Φόρμα ────────────────────────────────────────────────────────────────────────────────────
var ANN_F=null;   // κατάσταση της ανοιχτής φόρμας
function annDefaultDates(kind){
  var h=(kind && kind!=='custom')?annNextHoliday(kind):null;
  if(h) return {from:h.from,to:h.to,pushOn:true,pushDate:h.push,pushTime:h.time};
  var t=annToday();
  return {from:t,to:annAdd(t,3),pushOn:true,pushDate:t,pushTime:'10:00'};
}
function annCloneTexts(src){
  var o={}; ANN_LANGS.forEach(function(l){ var x=(src||{})[l]||{}; o[l]={t:x.t||'',b:x.b||''}; }); return o;
}
// opts: {} νέα · {kind:'xmas'} από την Αρχική · {clientId} μήνυμα σε έναν · {id} αλλαγή · {again:id} ξανά
function annOpenForm(opts){
  opts=opts||{};
  if(!annSb()){ showErrorToast('Οι ανακοινώσεις χρειάζονται σύνδεση στο cloud.'); return; }
  var f={id:null, kind:'custom', icon:'speakerphone', texts:annCloneTexts(ANN_TPL.custom.texts), sig:Object.assign({},ANN_SIG_DEFAULT),
         aud:'all', group:'', picked:{}, ru7:true, showLangs:false, search:''};
  if(opts.id || opts.again){
    var a=ANN.list.find(function(x){ return x.id===(opts.id||opts.again); });
    if(!a){ showErrorToast('Η ανακοίνωση δεν βρέθηκε.'); return; }
    f.kind=a.kind||'custom'; f.icon=a.icon||'speakerphone'; f.texts=annCloneTexts(a.texts);
    f.sig=Object.assign({},ANN_SIG_DEFAULT,a.signature||{});
    if(opts.id){
      f.id=a.id;
      var bt=annByToken(), toks=Object.keys(a.targets||{});
      f.aud='pick';
      toks.forEach(function(t){ var c=bt[t]; if(c) f.picked[c.id]=1; });
      // ημερομηνίες από τον πρώτο μη-ρωσόφωνο παραλήπτη (οι ru μπορεί να είναι στις 7/1)
      var main=toks.map(function(t){ return a.targets[t]; }).filter(function(x){ return x.l!=='ru' || f.kind!=='xmas'; })[0]||a.targets[toks[0]]||{};
      f.from=main.from; f.to=main.to;
      f.pushOn=!!main.push; f.pushDate=main.push?main.push.slice(0,10):main.from; f.pushTime=main.push?main.push.slice(11,16):'10:00';
      f.ru7=f.kind==='xmas' && toks.some(function(t){ var x=a.targets[t]; return x.l==='ru' && x.from && x.from.slice(5)==='01-06'; });
    } else {
      if(f.kind==='personal') f.kind='custom';
      Object.assign(f,annDefaultDates(f.kind));
    }
  } else {
    if(opts.kind && ANN_TPL[opts.kind]){ f.kind=opts.kind; f.icon=ANN_TPL[opts.kind].icon; f.texts=annCloneTexts(ANN_TPL[opts.kind].texts); }
    Object.assign(f,annDefaultDates(f.kind));
    if(opts.clientId){ f.aud='pick'; f.picked[opts.clientId]=1; f.kind='personal'; f.icon='speakerphone'; }
  }
  ANN_F=f;
  annRenderForm();
}
function annSetKind(kind){
  var f=ANN_F; if(!f) return;
  annReadForm();
  var personal=f.kind==='personal';
  f.kind=(personal && kind==='custom')?'personal':kind;
  f.icon=ANN_TPL[kind].icon;
  f.texts=annCloneTexts(ANN_TPL[kind].texts);
  if(!f.id) Object.assign(f,annDefaultDates(kind));
  annRenderForm();
}
// Ποιοι το παίρνουν, με ποιες ημερομηνίες· + ποιοι εξαιρέθηκαν και γιατί.
function annComputeTargets(f){
  var tpl=ANN_TPL[f.kind]||ANN_TPL.custom, excl=tpl.exclude||[];
  var pool=(window.clients||[]).filter(annIsCurrentClient);
  var chosen;
  if(f.aud==='all') chosen=pool;
  else if(f.aud==='group') chosen=pool.filter(function(c){ return f.group && c.group===f.group; });
  else chosen=(window.clients||[]).filter(function(c){ return c && !c.deleted && f.picked[c.id]; });
  var out={targets:{}, n:0, noLink:[], excluded:[], ru7:0, langs:{}};
  var ruDates=(f.kind==='xmas' && f.ru7)?annHolidayDates('xmas',parseInt(String(f.from).slice(0,4),10)).ru:null;
  chosen.forEach(function(c){
    var lang=c.lang||'el';
    if(!annLinkOk(c)){ out.noLink.push(c); return; }
    if(excl.indexOf(lang)>=0 && f.aud!=='pick'){ out.excluded.push(c); return; }
    var x={n:annFirstName(c), l:lang, from:f.from, to:f.to};
    if(f.pushOn) x.push=f.pushDate+'T'+f.pushTime;
    if(ruDates && lang==='ru'){ x.from=ruDates.from; x.to=ruDates.to; if(f.pushOn) x.push=ruDates.push+'T'+ruDates.time; out.ru7++; }
    out.targets[c.shareToken]=x; out.n++;
    out.langs[lang]=(out.langs[lang]||0)+1;
  });
  return out;
}
function annReadForm(){
  var f=ANN_F; if(!f) return;
  var v=function(id){ var e=document.getElementById(id); return e?e.value:null; };
  ANN_LANGS.forEach(function(l){
    var t=v('ann-t-'+l), b=v('ann-b-'+l);
    if(t!==null) f.texts[l].t=t;
    if(b!==null) f.texts[l].b=b;
  });
  var s=v('ann-sig-el'); if(s!==null) f.sig.el=s;
  var sl=v('ann-sig-lat'); if(sl!==null){ f.sig.en=sl; f.sig.ru=sl; f.sig.tr=sl; }
  var aud=v('ann-aud');
  if(aud!==null){ if(aud.indexOf('group:')===0){ f.aud='group'; f.group=aud.slice(6); } else f.aud=aud; }
  var fr=v('ann-from'); if(fr) f.from=fr;
  var to=v('ann-to'); if(to) f.to=to;
  var pe=document.getElementById('ann-push-on'); if(pe) f.pushOn=pe.checked;
  var pd=v('ann-push-date'); if(pd) f.pushDate=pd;
  var pt=v('ann-push-time'); if(pt) f.pushTime=pt;
  var r7=document.getElementById('ann-ru7'); if(r7) f.ru7=r7.checked;
  var sr=v('ann-search'); if(sr!==null) f.search=sr;
  document.querySelectorAll('#ann-overlay .ann-pick-cb').forEach(function(cb){ if(cb.checked) f.picked[cb.dataset.id]=1; else delete f.picked[cb.dataset.id]; });
}
function annPreviewHtml(f,comp){
  var tok=Object.keys(comp.targets)[0];
  var x=tok?comp.targets[tok]:{n:'Μαρία',l:'el'};
  var tx=annTextFor(f.texts,x.l);
  return '<div class="ann-prev"><div class="ann-prev-ico">'+(ANN_ICON_EMOJI[f.icon]||'📣')+'</div><div style="min-width:0">'
    +'<div class="ann-prev-t">'+esc(annFill(tx.t,x.n))+'</div>'
    +'<div class="ann-prev-b">'+esc(annFill(tx.b,x.n))+'</div>'
    +'<div class="ann-prev-s">— '+esc(f.sig[x.l]||f.sig.el||'')+'</div></div></div>'
    +'<div class="ann-prev-cap">Έτσι θα το δει '+(tok?esc(x.n||'ο πελάτης'):'ο πελάτης')+(x.l!=='el'?' ('+x.l+')':'')+' στην Αρχική του link</div>';
}
function annSummaryHtml(f,comp){
  var parts=['<b>'+comp.n+'</b> θα το λάβουν'];
  var langs=Object.keys(comp.langs).filter(function(l){ return l!=='el'; });
  if(langs.length) parts.push(langs.map(function(l){ return comp.langs[l]+' '+l; }).join(', '));
  if(comp.ru7) parts.push(comp.ru7+' ru στις 7/1');
  if(comp.excluded.length) parts.push('<span title="'+esc(comp.excluded.map(function(c){return c.name;}).join(', '))+'">'+comp.excluded.length+' tr εξαιρέθηκαν</span>');
  if(comp.noLink.length) parts.push('<span title="'+esc(comp.noLink.map(function(c){return c.name;}).join(', '))+'">'+comp.noLink.length+' χωρίς ενεργό link</span>');
  // μεταφράσεις που λείπουν (σε δικό σου κείμενο) → θα δουν αγγλικά ή ελληνικά
  var miss=langs.filter(function(l){ return !(f.texts[l].t||f.texts[l].b); });
  var warn=miss.length?'<div class="ann-warn">⚠️ Δεν έγραψες κείμενο για '+miss.join(', ')+' — θα δουν '+((f.texts.en.t||f.texts.en.b)?'το αγγλικό':'το ελληνικό')+'. Άνοιξε «Άλλες γλώσσες».</div>':'';
  return parts.join(' · ')+warn;
}
function annRefreshLive(){
  annReadForm();
  var f=ANN_F; if(!f) return;
  var comp=annComputeTargets(f);
  var s=document.getElementById('ann-sum'); if(s) s.innerHTML=annSummaryHtml(f,comp);
  var p=document.getElementById('ann-prev'); if(p) p.innerHTML=annPreviewHtml(f,comp);
  var pr=document.getElementById('ann-push-row'); if(pr) pr.style.opacity=f.pushOn?'1':'.5';
}
function annPickListHtml(f){
  var term=(f.search||'').trim().toLowerCase();
  var list=(window.clients||[]).filter(function(c){ return annIsCurrentClient(c) || f.picked[c.id]; })
    .filter(function(c){ return !term || (c.name||'').toLowerCase().indexOf(term)>=0 || f.picked[c.id]; })
    .sort(function(a,b){ return (a.name||'').localeCompare(b.name||'','el'); });
  return list.map(function(c){
    var ok=annLinkOk(c);
    return '<label class="ann-pick'+(ok?'':' ann-pick-off')+'"><input type="checkbox" class="ann-pick-cb" data-id="'+esc(c.id)+'"'+(f.picked[c.id]?' checked':'')+(ok?'':' disabled')+' onchange="annRefreshLive()"> '
      +esc(c.name||'Νέος πελάτης')+((c.lang&&c.lang!=='el')?' <span class="ann-lang">'+c.lang+'</span>':'')+(ok?'':' <span class="ann-lang">χωρίς link</span>')+'</label>';
  }).join('')||'<div class="ann-sub">Κανένας πελάτης.</div>';
}
function annPickSearch(v){
  annReadForm(); ANN_F.search=v;
  var el=document.getElementById('ann-pick-list'); if(el) el.innerHTML=annPickListHtml(ANN_F);
}
function annRenderForm(){
  var f=ANN_F; if(!f) return;
  var personal=f.kind==='personal';
  var chips=['xmas','newyear','easter','custom'].map(function(k){
    var on=(f.kind===k)||(personal && k==='custom');
    return '<button type="button" class="wait-quick'+(on?' on':'')+'" onclick="annSetKind(\''+k+'\')">'+ANN_TPL[k].label+'</button>';
  }).join('');
  var groups=annGroups();
  var audOpts='<option value="all"'+(f.aud==='all'?' selected':'')+'>Όλοι οι πελάτες με link (όχι πρώην)</option>'
    +groups.map(function(g){ return '<option value="group:'+esc(g)+'"'+(f.aud==='group'&&f.group===g?' selected':'')+'>Ομάδα: '+esc(g)+'</option>'; }).join('')
    +'<option value="pick"'+(f.aud==='pick'?' selected':'')+'>Διαλέγω πελάτες…</option>';
  var langFields=['en','ru','tr'].map(function(l){
    return '<div class="ann-lang-blk"><div class="ann-lang-h">'+ANN_LANG_LBL[l]+'</div>'
      +'<input id="ann-t-'+l+'" class="wait-input" placeholder="Τίτλος ('+l+')" value="'+esc(f.texts[l].t)+'" oninput="annRefreshLive()">'
      +'<textarea id="ann-b-'+l+'" class="wait-input" rows="2" placeholder="Κείμενο ('+l+')" oninput="annRefreshLive()">'+esc(f.texts[l].b)+'</textarea></div>';
  }).join('');
  var xmas=f.kind==='xmas';
  var title=f.id?'✏️ Αλλαγή ανακοίνωσης':(personal?'📣 Μήνυμα στο link':'📣 Νέα ανακοίνωση');
  lcOverlay('ann-overlay','<div class="wait-modal ann-modal" role="dialog" aria-modal="true" aria-labelledby="ann-modal-title">'
    +'<div class="wait-modal-head"><div><div id="ann-modal-title" class="wait-modal-title">'+title+'</div>'
    +'<div class="wait-modal-sub">Κάρτα στην Αρχική του link · και ειδοποίηση στο κινητό σε όσους την έχουν ενεργή</div></div>'
    +'<button type="button" class="wait-x" aria-label="Κλείσιμο" onclick="annCloseForm()">✕</button></div>'
    +'<label class="wait-lbl">Πρότυπο</label><div class="wait-reasons">'+chips+'</div>'
    +'<label class="wait-lbl">Κείμενο <span>— το {name} γίνεται το μικρό όνομα του πελάτη (σε κλητική)</span></label>'
    +'<input id="ann-t-el" class="wait-input" placeholder="Τίτλος, π.χ. Καλά Χριστούγεννα, {name}!" value="'+esc(f.texts.el.t)+'" oninput="annRefreshLive()">'
    +'<textarea id="ann-b-el" class="wait-input" rows="3" style="margin-top:6px" placeholder="Το μήνυμά σου" oninput="annRefreshLive()">'+esc(f.texts.el.b)+'</textarea>'
    +'<details class="ann-details"'+(f.showLangs?' open':'')+' ontoggle="if(ANN_F)ANN_F.showLangs=this.open"><summary>Άλλες γλώσσες (en / ru / tr)'+(f.kind!=='custom'&&!personal?' — έτοιμες από το πρότυπο':'')+'</summary>'+langFields+'</details>'
    +'<div class="ann-grid2"><div><label class="wait-lbl">Υπογραφή</label><input id="ann-sig-el" class="wait-input" value="'+esc(f.sig.el)+'" oninput="annRefreshLive()"></div>'
    +'<div><label class="wait-lbl">Υπογραφή (λατινικά)</label><input id="ann-sig-lat" class="wait-input" value="'+esc(f.sig.en)+'" oninput="annRefreshLive()"></div></div>'
    +'<label class="wait-lbl">Σε ποιους</label><select id="ann-aud" class="wait-input" onchange="annReadForm();annRenderForm()">'+audOpts+'</select>'
    +(f.aud==='pick'?'<input id="ann-search" class="wait-input" style="margin-top:6px" placeholder="🔍 Αναζήτηση πελάτη…" value="'+esc(f.search||'')+'" oninput="annPickSearch(this.value)">'
      +'<div id="ann-pick-list" class="ann-pick-list">'+annPickListHtml(f)+'</div>':'')
    +'<div class="ann-grid2"><div><label class="wait-lbl">Φαίνεται από</label><input id="ann-from" type="date" class="wait-input" value="'+esc(f.from)+'" onchange="annRefreshLive()"></div>'
    +'<div><label class="wait-lbl">έως</label><input id="ann-to" type="date" class="wait-input" value="'+esc(f.to)+'" onchange="annRefreshLive()"></div></div>'
    +'<label class="wait-send"><input id="ann-push-on" type="checkbox"'+(f.pushOn?' checked':'')+' onchange="annRefreshLive()"> Και ειδοποίηση στο κινητό <span>(μόνο όσοι την έχουν ενεργή· εκείνη τη μέρα δεν φεύγουν υπενθυμίσεις)</span></label>'
    +'<div id="ann-push-row" class="ann-grid2" style="opacity:'+(f.pushOn?'1':'.5')+'"><div><input id="ann-push-date" type="date" class="wait-input" value="'+esc(f.pushDate)+'" onchange="annRefreshLive()"></div>'
    +'<div><input id="ann-push-time" type="time" class="wait-input" value="'+esc(f.pushTime)+'" onchange="annRefreshLive()"></div></div>'
    +(xmas?'<label class="wait-send"><input id="ann-ru7" type="checkbox"'+(f.ru7?' checked':'')+' onchange="annRefreshLive()"> Ρωσόφωνοι πελάτες στις 7/1 <span>(ορθόδοξα Χριστούγεννα με το παλιό ημερολόγιο)</span></label>':'')
    +((((ANN_TPL[f.kind]||{}).exclude||[]).length && f.aud!=='pick')?'<div class="ann-sub" style="margin-top:6px">Οι τουρκόφωνοι πελάτες εξαιρούνται αυτόματα από αυτή την ευχή (εκτός αν τους διαλέξεις ονομαστικά).</div>':'')
    +'<label class="wait-lbl">Προεπισκόπηση</label><div id="ann-prev"></div>'
    +'<div class="wait-actions" style="align-items:center"><span id="ann-sum" class="ann-sum"></span><span style="flex:1"></span>'
    +'<button type="button" class="wait-btn" onclick="annCloseForm()">Άκυρο</button>'
    +'<button type="button" id="ann-save" class="wait-btn wait-btn-primary" onclick="annSave()">'+(f.id?'Αποθήκευση':'Προγραμματισμός')+'</button></div>'
    +'</div>');
  annRefreshLive();
}
function annCloseForm(){ var o=document.getElementById('ann-overlay'); if(o) o.remove(); ANN_F=null; }
function annSave(){
  annReadForm();
  var f=ANN_F; if(!f) return;
  var el=f.texts.el;
  if(!(el.t||'').trim() && !(el.b||'').trim()){ showErrorToast('Γράψε τίτλο ή κείμενο.'); return; }
  if(!f.from || !f.to || f.to<f.from){ showErrorToast('Έλεγξε τις ημερομηνίες (το «έως» πριν από το «από»).'); return; }
  if(f.pushOn && (!f.pushDate || !f.pushTime)){ showErrorToast('Διάλεξε μέρα και ώρα για την ειδοποίηση.'); return; }
  if(f.pushOn && (f.pushDate<f.from || f.pushDate>f.to)){ showErrorToast('Η ειδοποίηση πρέπει να είναι μέσα στις μέρες που φαίνεται η κάρτα.'); return; }
  var comp=annComputeTargets(f);
  if(!comp.n){ showErrorToast('Κανένας παραλήπτης με ενεργό link.'); return; }
  var texts={}; ANN_LANGS.forEach(function(l){ var x=f.texts[l]; if((x.t||'').trim()||(x.b||'').trim()) texts[l]={t:(x.t||'').trim(), b:(x.b||'').trim()}; });
  var row={kind:f.kind, icon:f.icon, texts:texts, signature:f.sig, targets:comp.targets, updated_at:new Date().toISOString()};
  var sb=annSb(); if(!sb) return;
  var btn=document.getElementById('ann-save'); if(btn){ btn.disabled=true; btn.textContent='⏳…'; }
  var q=f.id?sb.from('announcements').update(row).eq('id',f.id).select():sb.from('announcements').insert(row).select();
  q.then(function(r){
    if(r.error){
      if(btn){ btn.disabled=false; btn.textContent=f.id?'Αποθήκευση':'Προγραμματισμός'; }
      showErrorToast(/announcements/i.test(r.error.message||'')?'Λείπει ο πίνακας — τρέξε το sql/2026-12-10_announcements.sql στο Supabase.':'Δεν αποθηκεύτηκε: '+r.error.message);
      return;
    }
    var saved=(r.data||[])[0];
    if(saved){ ANN.list=ANN.list.filter(function(x){ return x.id!==saved.id; }); ANN.list.unshift(saved); }
    var n=comp.n;
    annCloseForm();
    annRenderInto(); annRefreshHome();
    showSuccessToast('📣 '+(f.id?'Αποθηκεύτηκε':'Προγραμματίστηκε')+' για '+n+(n===1?' πελάτη':' πελάτες')+' · φαίνεται '+annDM(f.from)+(f.to!==f.from?'–'+annDM(f.to):'')+'.');
  });
}

// ── Αρχική: «Σε N μέρες Χριστούγεννα — στείλε ευχή;» ──────────────────────────────────────────
var ANN_HOME_DAYS=7;
function annSkipKey(kind,year){ return 'fyh_ann_skip_'+kind+'_'+year; }
function annHomeSkip(kind,year){ try{ localStorage.setItem(annSkipKey(kind,year),'1'); }catch(e){} annRefreshHome(); }
function annHasFor(kind,h){
  return ANN.list.some(function(a){
    if(a.kind!==kind) return false;
    var s=annSpan(a);
    return s.from && s.from>=annAdd(h.from,-40) && s.from<=h.to;
  });
}
function annHomeCardHtml(){
  if(!annSb()) return '';
  if(!ANN.loaded){ annLoad().then(function(ok){ if(ok) annRefreshHome(); }); return ''; }
  if(ANN.error) return '';
  var t=annToday(), rows=[];
  ['xmas','newyear','easter'].forEach(function(kind){
    var h=annNextHoliday(kind); if(!h) return;
    var dd=annDaysBetween(t,h.push);
    if(dd<0 || dd>ANN_HOME_DAYS) return;
    try{ if(localStorage.getItem(annSkipKey(kind,h.year))) return; }catch(e){}
    if(annHasFor(kind,h)) return;
    var name={xmas:'Χριστούγεννα',newyear:'Πρωτοχρονιά',easter:'Πάσχα'}[kind];
    rows.push('<div class="ann-home-row"><div class="ann-home-txt"><b>'+ANN_TPL[kind].label.split(' ')[0]+' '+(dd===0?'Σήμερα '+name:(dd===1?'Αύριο ':'Σε '+dd+' μέρες ')+name)+'</b>'
      +'<span>Δεν έχεις στείλει ευχή στα links ακόμα</span></div>'
      +'<button type="button" class="hm-action-btn" onclick="annOpenForm({kind:\''+kind+'\'})">📣 Στείλε ευχή</button>'
      +'<button type="button" class="hm-action-btn" style="background:transparent;color:var(--text-muted)" onclick="annHomeSkip(\''+kind+'\','+h.year+')">Όχι φέτος</button></div>');
  });
  if(!rows.length) return '';
  return '<div class="hm-card ann-home-card"><div class="hm-card-title">📣 Ευχές στα links</div>'+rows.join('')+'</div>';
}
function annRefreshHome(){
  var s=document.getElementById('ann-home-slot');
  if(s) s.innerHTML=annHomeCardHtml();
}

// ── Σελίδα πελάτη: κουμπί «📣» στην πάνω γραμμή (render-main.js) — μήνυμα μόνο σε αυτόν ─────────
function annHeaderBtnHtml(c){
  if(!annLinkOk(c)) return '';   // χωρίς δημοσιευμένο / με ληγμένο link → τίποτα να δει
  return '<button type="button" class="btn lc-head-btn" onclick="annOpenForm({clientId:\''+c.id+'\'})" title="Μήνυμα μόνο σε αυτόν τον πελάτη: κάρτα στην Αρχική του link του (και ειδοποίηση στο κινητό, αν την έχει ενεργή)">📣 Μήνυμα στο link</button>';
}
