// js/plan-gen/mix-editor.js
// 🧩 Μενού επιλογών — η οθόνη στην καρτέλα «Πλάνο».
// 2026-12-16 αναδιοργάνωση: μία γραμμή κατάστασης, «Χρειάζεται προσοχή», ομάδες ημερών, ΕΝΑΣ πίνακας
// για μεσημεριανό+βραδινό (μία γραμμή ανά τρόφιμο), πρωινό/ενδιάμεσα + κανόνες σε στήλη δεξιά.
// + ⑭ κλικ στο όνομα → ποσότητες όλης της εβδομάδας · ⑮ «💤 Αφαίρεση όλων» · ⑯ ένα πεδίο αναζήτησης
// + ⑩ 📌 Πιάτα του πελάτη (c.mixMenu.plates, λογική στο mix-engine.js → mixCustomPlate).
//
// c.planMode: 'daily' (προεπιλογή, όλοι οι σημερινοί πελάτες) | 'mix'
// c.mixMenu : ΤΙ διάλεξε ο διαιτολόγος (λίστες ονομάτων) — τα γραμμάρια βγαίνουν πάντα από το
//             mix-engine.js με τους τρέχοντες στόχους. Το c.weekPlan ΔΕΝ αγγίζεται: κρύβεται όσο ο
//             πελάτης είναι σε Μενού επιλογών και ξαναφαίνεται αν γυρίσεις σε «Ημερήσιο πλάνο».
//
// Όλα τα κουμπιά περνούν από ΕΝΑΝ delegated click handler (data-mx="…"), ώστε τα ονόματα τροφίμων
// (με παρενθέσεις, «&», εισαγωγικά) να μη μπαίνουν ποτέ μέσα σε onclick="…".

var _mixDay=null;           // επιλεγμένη μέρα στον editor (0=Δευ)
var _mixPicker=null;        // {role} όταν είναι ανοιχτό το «＋ τρόφιμο»
var _mixPickQ='';
var _mixUndo=null;          // {label, menu, cid} — η τελευταία αλλαγή, για «↩ Αναίρεση»
var _mixWeekOpen={};        // ⑭ {'role|όνομα':true} — ανοιχτή «όλη η εβδομάδα» κάτω από ένα τρόφιμο
var _mixAllQ='';            // ⑯ κείμενο του κοινού πεδίου αναζήτησης
var _mixPlateEd=null;       // ⑩ {draft, isNew} όσο είναι ανοιχτό το παράθυρο «📌 Πιάτο του πελάτη»
var _mixW=null;             // η εβδομάδα που ζωγραφίστηκε τελευταία (για ⑭)
var _mixCnt=null;           // 📲 τι διαλέγει ο πελάτης στο link (js/tabs/progress-mix.js, 4 εβδ.) — null αν τίποτα

function mixTodayIdx(){ return (new Date().getDay()+6)%7; }
function mixClone(o){ return JSON.parse(JSON.stringify(o)); }

// ── Είσοδος / αλλαγή τύπου ─────────────────────────────────────────────────
// «🧩 Μενού επιλογών →» στα Στοιχεία: όπως το «Δημιουργία πλάνου →», αλλά φτιάχνει μενού.
function mixStart(){
  var c=getC(); var ok=mixCanUse(c);
  if(!ok.ok){ showErrorToast(ok.why); return; }
  if(!c.mixMenu) c.mixMenu=mixDefaultMenu(c);
  c.planMode='mix';
  saveNow();
  swTab(2);
  showSuccessToast('🧩 Μενού επιλογών: οι λίστες φτιάχτηκαν από τους στόχους και τους αποκλεισμούς του πελάτη.');
}
function mixSetMode(mode){
  var c=getC(); if(!c) return;
  if(mode==='mix'){
    var ok=mixCanUse(c); if(!ok.ok){ showErrorToast(ok.why); return; }
    if(!c.mixMenu) c.mixMenu=mixDefaultMenu(c);
    c.planMode='mix';
  } else {
    c.planMode='daily';
  }
  save();
  mixApplyMode();
  if(mode!=='mix'&&typeof renderWeekTable==='function') renderWeekTable();
}
// Καλείται από το swTab(2): κρύβει/δείχνει τα κομμάτια του ημερήσιου πλάνου και ζωγραφίζει τον editor.
function mixApplyMode(){
  var c=getC(), s2=document.getElementById('s2'); if(!c||!s2) return;
  // Ανήλικος που μπήκε σε Mix πριν αλλάξει η ηλικία του → πίσω σε ημερήσιο (απόφαση 23/11)
  if(c.planMode==='mix'&&mixIsMinor(c)){ c.planMode='daily'; save(); }
  var on=mixIsActive(c);
  s2.classList.toggle('mix-mode',on);
  var sw=document.getElementById('mix-mode-switch');
  if(sw) sw.innerHTML=mixSwitchHtml(c);
  var box=document.getElementById('mix-editor');
  if(!box) return;
  if(!on){ box.innerHTML=''; box.style.display='none'; return; }
  box.style.display='block';
  if(!box._mixBound){ box.addEventListener('click',mixOnClick); box.addEventListener('input',mixOnInput); box.addEventListener('change',mixOnChange); box._mixBound=true; }
  mixRenderEditor();
}
function mixSwitchHtml(c){
  var on=mixIsActive(c), can=mixCanUse(c);
  var plan=c.weekPlan&&Object.keys(c.weekPlan).length;
  var h='<span class="mix-sw-lbl">Τύπος:</span>'
    +'<div class="mix-sw" role="tablist">'
    +'<button type="button" role="tab" aria-selected="'+(!on)+'" class="'+(!on?'on':'')+'" onclick="mixSetMode(\'daily\')">📅 Ημερήσιο πλάνο</button>'
    +'<button type="button" role="tab" aria-selected="'+on+'" class="'+(on?'on':'')+'"'+(can.ok?'':' disabled title="'+esc(can.why)+'"')+' onclick="mixSetMode(\'mix\')">🧩 Μενού επιλογών</button>'
    +'</div>';
  if(on&&plan) h+='<span class="mix-sw-note">Το ημερήσιο πλάνο δεν σβήνεται — κρύβεται όσο είσαι εδώ.</span>';
  if(!can.ok&&mixIsMinor(c)) h+='<span class="mix-sw-note">🔒 Όχι για ανήλικους</span>';
  return h;
}

// ── Αλλαγές στο μενού ──────────────────────────────────────────────────────
function mixChange(label,fn){
  var c=getC(); if(!c||!c.mixMenu) return;
  _mixUndo={label:label,menu:mixClone(c.mixMenu),cid:c.id};
  fn(c.mixMenu);
  c.mixMenu.updatedAt=new Date().toISOString();
  save();
  mixRenderEditor();
}
function mixUndoLast(){
  var c=getC(); if(!c||!_mixUndo||_mixUndo.cid!==c.id) return;
  c.mixMenu=_mixUndo.menu; _mixUndo=null; save(); mixRenderEditor();
}
function mixRoleLabel(role){ return {protein:'πρωτεΐνη',carb:'υδατάνθρακα',legume:'όσπριο'}[role]||''; }

function mixOnClick(e){
  var b=e.target.closest('[data-mx]'); if(!b) return;
  var act=b.getAttribute('data-mx'), n=b.getAttribute('data-n'), role=b.getAttribute('data-role');
  if(act==='day'){ _mixDay=+b.getAttribute('data-d'); mixRenderEditor(); return; }
  if(act==='undo'){ mixUndoLast(); return; }
  if(act==='attn-act'){ mixAttnAct(+b.getAttribute('data-i'),+b.getAttribute('data-j')); return; }
  if(act==='attn-off'||act==='flag-off'){ mixAttnOff(+b.getAttribute('data-i'),act); return; }
  if(act==='wk'){ var wk=role+'|'+n; _mixWeekOpen[wk]=!_mixWeekOpen[wk]; mixRenderEditor(); return; }
  if(act==='zz-all'){
    var zl=JSON.parse(b.getAttribute('data-list')||'[]'); if(!zl.length) return;
    mixChange('Αφαιρέθηκαν '+zl.length+' που δεν διαλέγει ποτέ',function(m){ m[role]=(m[role]||[]).filter(function(x){ return zl.indexOf(x)===-1; }); });
    return;
  }
  if(act==='addq'){ _mixAllQ=''; mixChange('Προστέθηκε: '+mixFoodName(n,'el'),function(m){ (m[role]=m[role]||[]); if(m[role].indexOf(n)===-1) m[role].push(n); }); return; }
  if(act&&act.indexOf('pe-')===0){ mixPlateEdClick(act,b); return; }
  if(act==='plate-new'){ mixPlateOpen(null); return; }
  if(act==='plate-edit'){ mixPlateOpen(b.getAttribute('data-id')); return; }
  if(act==='plate-rm'){
    var pid=b.getAttribute('data-id'); _mixPlateEd=null;
    mixChange('Διαγράφηκε το πιάτο',function(m){ m.plates=(m.plates||[]).filter(function(x){ return x.id!==pid; }); });
    return;
  }
  if(act==='rm'){ mixChange('Αφαιρέθηκε: '+mixFoodName(n,'el'),function(m){ m[role]=(m[role]||[]).filter(function(x){return x!==n;}); }); return; }
  if(act==='pick'){
    _mixPicker=(_mixPicker&&_mixPicker.role===role)?null:{role:role}; _mixPickQ='';
    mixRenderEditor(); var q=document.getElementById('mix-pick-q'); if(q) q.focus(); return;
  }
  if(act==='add'){ _mixPicker=null; mixChange('Προστέθηκε: '+mixFoodName(n,'el'),function(m){ (m[role]=m[role]||[]); if(m[role].indexOf(n)===-1) m[role].push(n); }); return; }
  if(act==='idea-off'){ mixChange('Κρύφτηκε μια ιδέα',function(m){ (m.ideasOff=m.ideasOff||[]).push(n); }); return; }
  if(act==='ideas-reset'){ mixChange('Επανήλθαν οι ιδέες',function(m){ m.ideasOff=[]; }); return; }
  if(act==='hide-combo'){ mixChange('Κρύφτηκε ο συνδυασμός',function(m){ (m.hiddenCombos=m.hiddenCombos||[]).push(n); }); return; }
  if(act==='combos-reset'){ mixChange('Επανήλθαν οι συνδυασμοί',function(m){ m.hiddenCombos=[]; }); return; }
  if(act==='reset-menu'){
    showConfirmDialog('Να ξαναφτιαχτεί το μενού από την αρχή (προτεινόμενα + αποκλεισμοί του πελάτη); Οι αλλαγές σου στις λίστες χάνονται (υπάρχει Αναίρεση).',function(){
      mixChange('Το μενού ξαναφτιάχτηκε',function(m){ var d=mixDefaultMenu(getC()); Object.keys(d).forEach(function(k){ if(k!=='createdAt') m[k]=d[k]; }); });
    },{title:'Νέο μενού',icon:'🧩'});
    return;
  }
}
function mixOnInput(e){
  if(e.target.id==='mix-q-all'){
    _mixAllQ=e.target.value;
    var ql=document.getElementById('mix-q-all-list'); if(ql){ ql.innerHTML=mixAllSearchListHtml(getC()); ql.style.display=_mixAllQ.trim()?'':'none'; }
    return;
  }
  if(_mixPlateEd&&e.target.getAttribute('data-pe')){ mixPlateEdInput(e.target); return; }
  if(e.target.id==='mix-pick-q'){
    _mixPickQ=e.target.value;
    var l=document.getElementById('mix-pick-list'); if(l&&_mixPicker) l.innerHTML=mixPickerListHtml(getC(),_mixPicker.role);
  }
}
function mixOnChange(e){
  if(_mixPlateEd&&e.target.getAttribute('data-pe')){ mixPlateEdChange(e.target); return; }
  var r=e.target.getAttribute('data-rule'); if(!r) return;
  var v=Math.max(0,Math.min(7,parseInt(e.target.value,10)||0));
  mixChange('Κανόνας εβδομάδας',function(m){ (m.rules=m.rules||{})[r]=v; });
}

// ── Ζωγραφική ──────────────────────────────────────────────────────────────
function mixMacHtml(p,c,f){
  return '<span class="mx-p">Π '+Math.round(p)+'</span> · <span class="mx-c">Υ '+Math.round(c)+'</span> · <span class="mx-f">Λ '+Math.round(f)+'</span>';
}
function mixFoodEmoji(n){
  if(n===MIX_OMELETTE.key) return '🍳';
  var fd=FOODS[n]||{}, s=normalizeGreekText(n);
  if(fd.cat==='Ψάρια') return /γαριδ|καλαμαρ|χταποδ|σουπι/.test(s)?'🦐':(/τονος|σαρδελ/.test(s)?'🥫':'🐟');
  if(fd.cat==='Κρέας') return /κοτοπουλ|γαλοπουλ|κουνελ|grillman/.test(s)?'🐔':'🥩';
  if(fd.cat==='Όσπρια') return /tofu|edamame|beyond|λουπιν/.test(s)?'🌱':'🫘';
  if(/ρυζ/.test(s)) return '🍚';
  if(/πατατ/.test(s)) return '🥔';
  if(/ψωμ|πιτα|τορτιλ/.test(s)) return '🍞';
  if(/μακαρον|σπαγγετ|κριθαρ|noodles|κους/.test(s)) return '🍝';
  if(/καλαμποκ/.test(s)) return '🌽';
  return '🌾';
}
// ×N = πόσες φορές το διάλεξε σε αυτό το γεύμα (4 εβδ.)· 💤 = στο μενού αλλά ποτέ (μόνο με αρκετά δεδομένα)
function mixCntHtml(slot,key,isFood){
  if(!_mixCnt||!slot) return '';
  var n=((_mixCnt.bySlot[slot]||{})[key])||0;
  if(n) return '<span class="mx-cnt" title="Το διάλεξε '+n+(n===1?' φορά':' φορές')+' στο '+esc(slot)+' τις τελευταίες 4 εβδομάδες">×'+n+'</span>';
  if((isFood?_mixCnt.plates:((_mixCnt.bySlot[slot]||{}).__n||0))<PMX_NEVER_MIN) return '';   // λίγα δεδομένα: όχι 💤
  return '<span class="mx-cnt zz" title="Δεν το έχει διαλέξει ποτέ στο '+esc(slot)+' (4 εβδομάδες)">💤</span>';
}
function mixPickerHtml(c,role){
  return '<div class="mx-picker"><input id="mix-pick-q" class="mx-pick-q" type="search" placeholder="Αναζήτηση '+mixRoleLabel(role)+'…" value="'+esc(_mixPickQ)+'">'
    +'<div id="mix-pick-list" class="mx-pick-list">'+mixPickerListHtml(c,role)+'</div></div>';
}
var MIX_TIER_LBL={star:'⭐ προτεινόμενο',plant:'🌱 φυτικό',more:'🔍',warn:'⚠️ οριακό'};
var MIX_DAY_LETTERS=['Δ','Τ','Τ','Π','Π','Σ','Κ'];
function mixPickerListHtml(c,role){
  var q=normalizeGreekText(_mixPickQ||'');
  var list=mixCandidates(c,role).filter(function(x){
    if(!q) return true; var fd=FOODS[x.n]||{};
    return normalizeGreekText(mixFoodName(x.n,'el')).indexOf(q)!==-1||normalizeGreekText(fd.en||'').indexOf(q)!==-1;
  });
  if(!list.length) return '<div class="mx-empty">Τίποτα άλλο διαθέσιμο.</div>';
  return list.map(function(x){
    var days=x.locked?'':(x.days.length<7?' <span class="mx-pick-days">μόνο '+x.days.map(function(d){return MIX_DAY_LETTERS[d];}).join('·')+'</span>':'');
    return '<button type="button" class="mx-pick-row'+(x.locked?' locked':'')+'"'
      +(x.locked?' disabled title="Αποκλείεται για αυτόν τον πελάτη (αλλεργία / αποκλεισμός / τύπος διατροφής)"':' data-mx="add" data-role="'+role+'" data-n="'+esc(x.n)+'"')+'>'
      +(x.locked?'🔒 ':mixFoodEmoji(x.n)+' ')+esc(mixFoodName(x.n,'el'))
      +' <span class="mx-tier mx-tier-'+x.tier+'">'+(MIX_TIER_LBL[x.tier]||'')+'</span>'+days+'</button>';
  }).join('');
}
function mixAddBtn(role){
  return '<button type="button" class="mx-chip mx-chip-add'+(_mixPicker&&_mixPicker.role===role?' on':'')+'" data-mx="pick" data-role="'+role+'">＋ '+mixRoleLabel(role)+'</button>';
}
function mixNotTodayHtml(c,ctx,role,d){
  var off=((c.mixMenu&&c.mixMenu[role])||[]).filter(function(n){ return !mixAllowed(ctx,n,d); });
  if(!off.length) return '';
  return '<div class="mx-nottoday">🔒 Όχι αυτή τη μέρα: '+off.map(function(n){return esc(mixFoodName(n,'el'));}).join(', ')+'</div>';
}
function mixSlotEl(m){ return (typeof MIX_SLOT_LBL!=='undefined'&&MIX_SLOT_LBL[m.slot])?MIX_SLOT_LBL[m.slot].el:m.name; }
// «τσεκαρίστηκε 9/12» (+ «κάτι παρόμοιο» στα γεύματα με ιδέες) — όλα τα ίδια γεύματα της εβδομάδας μαζί
function mixAdhHtml(m){
  if(!_mixCnt) return '';
  var x=_mixCnt.slot[mixSlotEl(m)+(m.tag?'|'+m.tag:'')]; if(!x||!x.total) return '';
  var p=Math.round(x.done/x.total*100);
  var h=' <span class="mx-adh'+(p<60?' lo':'')+'" title="Από το link, τελευταίες 4 εβδομάδες (όλα τα «'+esc(mixSlotEl(m))+'» της εβδομάδας μαζί)">τσεκαρίστηκε '+x.done+'/'+x.total+'</span>';
  if(!m.main&&x.similar) h+=' <span class="mx-adh sim" title="Πάτησε «Κάτι παρόμοιο» αντί για μια από τις ιδέες">≈ κάτι παρόμοιο '+x.similar+'</span>';
  return h;
}
function mixMacHtmlK(m){ return mixMacHtml(m.p,m.c,m.f)+' · '+m.k+' kcal'; }
function mixMealTagHtml(m){ return m.tag?' <span class="mx-tag mx-tag-'+m.tag+'">'+esc(m.tagLabel)+'</span>':''; }
function mixCap(s){ s=String(s||''); return s.charAt(0).toUpperCase()+s.slice(1); }

// ── ⑫ Ομάδες ημερών: μέρες με ίδιους στόχους ΚΑΙ ίδια τρόφιμα/ιδέες = μία ομάδα ─────
function mixDayGroupKey(day){
  var sig=(typeof mixDaySig==='function')?mixDaySig(day):'';
  return sig+'#'+day.meals.map(function(m){
    if(m.main) return (m.plates||[]).map(function(x){ return x.pl.id+mixCustomPlateTxt(x.cp,'el'); }).join(',')+'/'+(m.prot||[]).map(function(q){return q.n+q.main;}).join(',')+'/'+(m.carb||[]).map(function(q){return q.n+q.main;}).join(',')+'/'+(m.legumes||[]).map(function(l){return l.leg.n+l.leg.main;}).join(',');
    return (m.ideas||[]).map(function(i){return i.key;}).join(',');
  }).join(';');
}
function mixDayGroups(w){
  var out=[], idx={};
  w.days.forEach(function(day){
    var k=mixDayGroupKey(day);
    if(idx[k]==null){ idx[k]=out.length; out.push({key:k,days:[]}); }
    out[idx[k]].days.push(day);
  });
  // ίδια ετικέτα σε 2 ομάδες (π.χ. προπόνηση πρωί / απόγευμα) → βάζουμε και την ώρα
  out.forEach(function(g){
    var d=g.days[0];
    g.title=mixCap(d.kindLabel||'');
    g.clash=out.filter(function(x){ return x!==g&&x.days[0].kindLabel===d.kindLabel; }).length>0;
    if(g.clash&&d.trains.length) g.title+=' '+d.trains.map(function(t){ return t.time; }).join(' + ');
  });
  return out;
}

// ── ×N / 💤 ανά τρόφιμο (όλα τα κύρια γεύματα μαζί) ────────────────────────────
function mixUseOf(mains,n){
  if(!_mixCnt) return null;
  var t=0; mains.forEach(function(m){ t+=(((_mixCnt.bySlot[mixSlotEl(m)]||{})[n])||0); });
  return t;
}
function mixUseHtml(t,max,canZz){
  if(t==null) return '';
  if(!t) return canZz?'<span class="mx-cnt zz" title="Δεν το έχει διαλέξει ποτέ (4 εβδομάδες)">💤</span>':'';
  var w=max?Math.round(t/max*100):0;
  return '<span class="mx-use-bar"><span style="width:'+w+'%"></span></span><span class="mx-cnt" title="Το διάλεξε '+t+(t===1?' φορά':' φορές')+' τις τελευταίες 4 εβδομάδες">×'+t+'</span>';
}

// ── ③ Κύρια γεύματα: ΕΝΑΣ πίνακας, μία γραμμή ανά τρόφιμο, μία στήλη ανά γεύμα ──
function mixGridCols(nMeals,withUse){ return 'grid-template-columns:minmax(170px,1.3fr) repeat('+nMeals+',minmax(0,1.5fr))'+(withUse?' 110px':''); }
function mixMainTableHtml(c,ctx,day,w){
  var mains=day.meals.filter(function(m){ return m.main; }); if(!mains.length) return '';
  var menu=c.mixMenu, withUse=!!_mixCnt, cols=mixGridCols(mains.length,withUse);
  var canZz=!!(_mixCnt&&_mixCnt.plates>=PMX_NEVER_MIN);
  var h='<div class="mx-tbl-card"><div class="mx-tbl-title"><b>🍽️ Κύρια γεύματα</b> <span class="mx-sub">— ίδιες λίστες· κάθε στήλη με τις δικές της ποσότητες · κλικ στο όνομα = όλη η εβδομάδα</span>'
    +'<span class="mx-status-sp"></span>'+mixAllSearchHtml(c)+'</div>'
    +'<div class="mx-tbl-scroll"><div class="mx-tbl" style="min-width:'+(260+mains.length*230+(withUse?110:0))+'px">';
  h+='<div class="mx-tr mx-th" style="'+cols+'"><div>Τρόφιμο</div>'+mains.map(function(m){
    return '<div><span class="mx-time">'+esc(m.time)+'</span> <b>'+esc(m.name)+'</b>'+mixMealTagHtml(m)+mixAdhHtml(m)
      +'<div class="mx-th-mac">'+mixMacHtmlK(m)+'</div></div>';
  }).join('')+(withUse?'<div title="Πόσες φορές το διάλεξε στα κύρια γεύματα (4 εβδ.)">Διαλέγει</div>':'')+'</div>';

  function group(role,label,cls,note,cellFn,listKey){
    var names=(menu[role]||[]).slice();
    var rows=names.map(function(n,i){
      var cells=mains.map(function(m){ return cellFn(m,n); });
      return {n:n,i:i,cells:cells,shown:cells.some(Boolean),use:mixUseOf(mains,n)};
    }).filter(function(r){ return r.shown; });
    if(withUse) rows.sort(function(a,b){ return (b.use-a.use)||(a.i-b.i); });
    var max=rows.reduce(function(s,r){ return Math.max(s,r.use||0); },0);
    var g='<div class="mx-tr mx-tg mx-tg-'+cls+'"><b>'+label+'</b>'+(note?' <span class="mx-sub">— '+note+'</span>':'')+'</div>';
    rows.forEach(function(r){
      var zz=canZz&&r.use===0;
      var wk=!!_mixWeekOpen[role+'|'+r.n];
      g+='<div class="mx-tr'+(zz?' mx-zz':'')+'" style="'+cols+'"><div class="mx-tn"><button type="button" class="mx-tn-btn" data-mx="wk" data-role="'+role+'" data-n="'+esc(r.n)+'" title="Ποσότητες όλης της εβδομάδας" aria-expanded="'+wk+'"><span class="mx-chip-e">'+mixFoodEmoji(r.n)+'</span> '+esc(mixFoodName(r.n,'el'))+' <span class="mx-tn-arr">'+(wk?'▴':'▾')+'</span></button>'
        +' <button type="button" class="mx-chip-rm" data-mx="rm" data-role="'+role+'" data-n="'+esc(r.n)+'" title="Αφαίρεση από το μενού (όλες οι μέρες)" aria-label="Αφαίρεση">×</button></div>'
        +r.cells.map(function(x){ return '<div class="mx-td">'+(x||'<span class="mx-sub">—</span>')+'</div>'; }).join('')
        +(withUse?'<div class="mx-use">'+mixUseHtml(r.use,max,canZz)+'</div>':'')+'</div>';
      if(wk&&w) g+=mixWeekRowHtml(w,role,r.n);
    });
    // ⑮ όσα δεν διαλέγει ποτέ → μία κίνηση (με Αναίρεση)
    var zzl=canZz?rows.filter(function(r){ return r.use===0; }).map(function(r){ return r.n; }):[];
    if(zzl.length) g+='<div class="mx-tr mx-zzbar">💤 '+zzl.length+' δεν '+(zzl.length===1?'το διαλέγει':'τα διαλέγει')+' ποτέ: '+zzl.map(function(n){ return esc(mixFoodName(n,'el')); }).join(', ')
      +' <button type="button" class="mx-zz-btn" data-mx="zz-all" data-role="'+role+'" data-list="'+esc(JSON.stringify(zzl))+'">Αφαίρεση όλων</button></div>';
    g+='<div class="mx-tr mx-tadd">'+mixAddBtn(role)+(_mixPicker&&_mixPicker.role===role?mixPickerHtml(c,role):'')+mixNotTodayHtml(c,ctx,role,day.d)+'</div>';
    return g;
  }
  // το «ελαιόλαδο» γράφεται στην κεφαλίδα της ομάδας → στο κελί μόνο «1 κ.σ.» / «χωρίς λάδι»
  var mixOilShort=function(t){ return String(t||'').replace(/ ελαιόλαδο$/,''); };
  var oilTxt=function(q,m){ return day.oilOk?mixOilShort(mixOilTxt(q.oil,'el')):m.fat.txt; };
  h+=group('protein','① Πρωτεΐνη','p','μαγειρεμένο βάρος · ελαιόλαδο όπως γράφει',function(m,n){
    var q=(m.prot||[]).find(function(x){ return x.n===n; }); if(!q) return '';
    return '<b>'+esc(q.main)+'</b> <span class="mx-sub">'+(q.alt?esc(q.alt)+' · ':'')+esc(oilTxt(q,m))+'</span>';
  });
  h+=group('carb','② Υδατάνθρακας','c','',function(m,n){
    var q=(m.carb||[]).find(function(x){ return x.n===n; }); if(!q) return '';
    return '<b>'+esc(q.main)+'</b>'+(q.alt?' <span class="mx-sub">'+esc(q.alt)+'</span>':'');
  });
  // ⑥ όσπρια: σύντομα· το λάδι μία φορά στην κεφαλίδα όταν είναι ίδιο παντού
  var fats={}; mains.forEach(function(m){ (m.legumes||[]).forEach(function(lp){ fats[lp.fat.txt]=1; }); });
  var oneFat=Object.keys(fats).length===1?Object.keys(fats)[0]:'';
  h+=group('legume','🫘 Ή όσπρια (αντί για ①+②)','l',oneFat?'ξερό βάρος · όλα με '+esc(oneFat):'ξερό βάρος · ελαιόλαδο όπως γράφει',function(m,n){
    var lp=(m.legumes||[]).find(function(x){ return x.leg.n===n; }); if(!lp) return '';
    var main=esc(lp.leg.main)+(lp.add?' + '+esc(mixFoodName(lp.add.n,'el').replace(/\s*\(.*?\)/g,'').toLowerCase())+' '+esc(lp.add.main):'');
    var sub=[]; if(lp.leg.alt) sub.push(esc(lp.leg.alt));
    if(lp.bread) sub.push('+ '+esc(lp.bread.main)+' '+esc(mixFoodName(lp.bread.n,'el').toLowerCase()));
    if(!oneFat) sub.push(esc(mixOilShort(lp.fat.txt)));
    if(!lp.ok.ok) sub.push('<span class="mx-warn">⚠️ kcal '+(lp.ok.kPct>0?'+':'')+lp.ok.kPct+'%</span>');
    return '<b>'+main+'</b>'+(sub.length?' <span class="mx-sub">'+sub.join(' · ')+'</span>':'');
  });
  h+='<div class="mx-tr mx-tfoot">🥗 Λαχανικά / σαλάτα ≥ 200 g σε κάθε κύριο γεύμα · 🫒 '+(day.oilOk?'ελαιόλαδο όσο γράφει δίπλα στην πρωτεΐνη':esc(mains[0].fat.txt))+'</div>';
  return h+'</div></div></div>';
}

// ── ⑦ Πρωινό / ενδιάμεσα: ίδια γεύματα (π.χ. 11:00 και 17:00) σε μία κάρτα ──────
var MIX_IDEA_WARN=0.25;     // ⑧ ιδέα πάνω/κάτω από τον στόχο του γεύματος κατά >25% → ⚠️
function mixIdeaPct(i,m){ return m.k?Math.round((i.tot.k-m.k)/m.k*100):0; }
function mixIdeaCards(day){
  var out=[], idx={};
  day.meals.forEach(function(m){
    if(m.main) return;
    var k=m.slot+'|'+(m.tag||'')+'|'+m.k+'|'+(m.ideas||[]).map(function(i){return i.key;}).join(',');
    if(idx[k]==null){ idx[k]=out.length; out.push({m:m,times:[]}); }
    out[idx[k]].times.push(m.time);
  });
  return out;
}
function mixIdeasCardHtml(card){
  var m=card.m, B=m.slot==='breakfast';
  var h='<div class="mx-meal mx-meal-ideas"><div class="mx-meal-hd"><span class="mx-time">'+card.times.map(esc).join(' · ')+'</span> <b>'+esc(m.name)+'</b>'
    +(card.times.length>1?' <span class="mx-same">ίδιο και στα '+card.times.length+'</span>':'')+mixMealTagHtml(m)+mixAdhHtml(m)
    +'<span class="mx-meal-mac">'+mixMacHtmlK(m)+'</span></div>';
  if(!m.ideas.length){
    h+='<div class="mx-empty">Δεν βρέθηκαν ιδέες που να ταιριάζουν στους αποκλεισμούς αυτής της μέρας. Πρόσθεσε ⭐ Αγαπημένα γεύματα «'+(B?'Πρωινό':'Ενδιάμεσο')+'».</div>';
  } else {
    h+='<div class="mx-ideas">'+m.ideas.slice(0,MIX_IDEAS_MAX).map(function(i){
      var pct=mixIdeaPct(i,m), off=Math.abs(pct)>MIX_IDEA_WARN*100;
      return '<div class="mx-idea'+(off?' mx-idea-off':'')+'"><span class="mx-idea-t">'+(i.src==='fav'?'<span title="Από τα Αγαπημένα γεύματα">⭐</span> ':'')
        +i.foods.map(function(f){ return esc(f.n)+' <b>'+esc(mixIdeaQty(f,'el'))+'</b>'; }).join(' + ')+'</span>'
        +' <span class="mx-idea-k'+(off?' mx-warn':'')+'"'+(off?' title="Ο στόχος του γεύματος είναι '+m.k+' kcal"':'')+'>'+(off?'⚠️ ':'')+Math.round(i.tot.k)+' kcal'+(off?' ('+(pct>0?'+':'')+pct+'%)':'')+'</span>'
        +mixCntHtml(mixSlotEl(m),'idea:'+mixIdeaKey(i.foods),false)
        +'<button type="button" class="mx-chip-rm" data-mx="idea-off" data-n="'+esc(i.key)+'" title="Να μη φαίνεται αυτή η ιδέα" aria-label="Απόκρυψη">×</button></div>';
    }).join('')+'</div>';
  }
  return h+'</div>';
}

// ── ⑨+⑬ Κανόνες εβδομάδας + τι διάλεξε (από το link) ──────────────────────────
function mixRulesHtml(rules){
  var W=(_mixCnt&&_mixCnt.S&&_mixCnt.S.weeks)?_mixCnt.S.weeks.filter(function(w){ return w.tracked; }):[];
  var cur=W.filter(function(w){ return w.cur; })[0], prev=W.filter(function(w){ return !w.cur; }).slice(-3);
  function rule(key,field,emo,lbl,op,def){
    var v=rules[key]!=null?rules[key]:def;
    var h='<div class="mx-rule"><label>'+emo+' '+lbl+' '+op+' <input type="number" min="0" max="7" data-rule="'+key+'" value="'+v+'"></label>';
    if(W.length){
      var bad=function(x){ return op==='≥'?x<v:x>v; };
      h+='<div class="mx-rule-cnt">'+(cur?'αυτή την εβδ. <b class="'+(op==='≤'&&bad(cur[field])?'mx-warn':'')+'">'+cur[field]+'</b>':'')
        +(prev.length?' <span class="mx-sub">· πριν: '+prev.map(function(w){ return '<span class="'+(w.full&&bad(w[field])?'mx-warn':'')+'">'+w[field]+'</span>'; }).join(' · ')+'</span>':'')+'</div>';
    }
    return h+'</div>';
  }
  return '<div class="mx-rules"><div class="mx-rules-hd"><b>📆 Κανόνες εβδομάδας</b>'+(W.length?' <span class="mx-sub">· τι διάλεξε από το link</span>':'')+'</div>'
    +'<div class="mx-rules-row">'+rule('fish','fi','🐟','Ψάρι','≥',2)+rule('legumes','le','🫘','Όσπρια','≥',2)+rule('redMeatMax','rm','🥩','Κόκκινο κρέας','≤',2)+'</div>'
    +'<div class="mx-sub">Μέρες προπόνησης: από τις Προπονήσεις (MET) — δεν τις ξαναγράφεις.</div></div>';
}

// ── ① Συνδυασμοί: μικρό «pill» που ανοίγει τη λίστα ──────────────────────────
function mixCheckHtml(w){
  var ck=w.check, hidden=(w.menu.hiddenCombos||[]).length;
  if(!ck.total) return '';
  var pct=Math.round(ck.ok/ck.total*100), nb=ck.badList.length;
  var h='<details class="mx-check'+(nb?' warn':'')+'"'+(_mixCheckOpen?' open':'')+' ontoggle="_mixCheckOpen=this.open">'
    +'<summary title="Όλες οι μέρες, μεσημεριανό και βραδινό: εντός ±10% θερμίδων με λίπος έως +20%">🔎 Συνδυασμοί: '+pct+'% εντός'+(nb?' · '+nb+' εκτός':'')
    +(hidden?' · '+hidden+' κρυμμέν'+(hidden===1?'ος':'οι'):'')+'</summary><div class="mx-check-body">'
    +'<div>✓ '+ck.ok+' / '+ck.total+' συνδυασμοί εντός ±10% θερμίδων με λίπος έως +20% — όλες οι μέρες, μεσημεριανό και βραδινό.</div>';
  if(ck.fishOk) h+='<div class="mx-sub">🐟 Στα λιπαρά ψάρια (σολομός, σκουμπρί, σαρδέλες) το λίπος του ψαριού (ωμέγα-3) δεν μετράει ως υπέρβαση — '+ck.fishOk+' συνδυασμοί είναι εντός χάρη σε αυτό.</div>';
  if(nb){
    h+='<div class="mx-check-list">'+ck.badList.map(function(b){
      var parts=[]; if(b.fPct>20) parts.push('λίπος +'+b.fPct+'%'); if(Math.abs(b.kPct)>10) parts.push('kcal '+(b.kPct>0?'+':'')+b.kPct+'%');
      return '<span class="mx-bad">'+esc(mixFoodName(b.prot,'el'))+' + '+esc(mixFoodName(b.carb,'el'))+' <small>('+parts.join(', ')+' · '+b.n+' γεύμ.)</small>'
        +'<button type="button" data-mx="hide-combo" data-n="'+esc(b.prot+'|'+b.carb)+'" title="Να μην προτείνεται αυτός ο συνδυασμός">κρύψε</button></span>';
    }).join('')+'</div>';
  }
  if(hidden) h+='<div class="mx-check-hidden">'+hidden+' συνδυασμ'+(hidden===1?'ός κρυμμένος':'οί κρυμμένοι')+' · <button type="button" data-mx="combos-reset">επαναφορά</button></div>';
  return h+'</div></details>';
}

// ── ⑪ «Χρειάζεται προσοχή»: ό,τι θέλει απόφαση, σε μία λίστα ────────────────────
var MIX_ATTN_SNOOZE_DAYS=14;
var _mixAttn=[];
function mixAttnSnoozed(c,key){
  var d=(c.mixAttnOff||{})[key]; if(!d) return false;
  return (Date.now()-new Date(d).getTime())<MIX_ATTN_SNOOZE_DAYS*864e5;
}
function mixAttnItems(c,w){
  var items=[];
  // 1. ειδοποιήσεις από τις επιλογές του πελάτη (ίδιες με Πρόοδο / 📲)
  var S=_mixCnt&&_mixCnt.S;
  if(S) S.flags.forEach(function(fl){
    var acts=[];
    if(fl.kind==='under'&&fl.add&&fl.add.length) acts.push({l:'⭐ Πρόσθεσε '+fl.add.map(function(n){ return mixFoodName(n,'el'); }).join(' & '),a:'flag-star'});
    if(fl.note) acts.push({l:'📝 Για το ραντεβού',a:'flag-note'});
    items.push({t:fl.t,s:fl.s||'',acts:acts,flag:fl,off:'flag-off'});
  });
  // 2. γεύμα που το τσεκάρει σπάνια (<60%, με αρκετά δεδομένα)
  if(_mixCnt) Object.keys(_mixCnt.slot).forEach(function(k){
    var x=_mixCnt.slot[k]; if(x.total<8||x.done/x.total>=0.6) return;
    var key='adh|'+k; if(mixAttnSnoozed(c,key)) return;
    items.push({t:'📉 '+k.split('|')[0]+': τσεκαρίστηκε μόνο '+x.done+' / '+x.total,s:'Τελευταίες 4 εβδομάδες.',
      acts:[{l:'📝 Για το ραντεβού',a:'attn-note',note:'🧩 '+k.split('|')[0]+': το τσεκάρει σπάνια στο link ('+x.done+'/'+x.total+' σε 4 εβδ.) — να δούμε γιατί στο ραντεβού.'}],key:key,off:'attn-off'});
  });
  // 3. ιδέες πολύ μακριά από τον στόχο του γεύματος (μία φορά η καθεμία)
  var seen={};
  w.days.forEach(function(day){ day.meals.forEach(function(m){
    if(m.main) return;
    (m.ideas||[]).slice(0,MIX_IDEAS_MAX).forEach(function(i){
      var pct=mixIdeaPct(i,m); if(Math.abs(pct)<=MIX_IDEA_WARN*100) return;
      var key='idea|'+i.key; if(seen[key]||mixAttnSnoozed(c,key)) return; seen[key]=1;
      items.push({t:'🍽️ Ιδέα «'+mixSlotEl(m)+'»: '+Math.round(i.tot.k)+' kcal αντί για '+m.k+' ('+(pct>0?'+':'')+pct+'%)',
        s:i.foods.map(function(f){ return f.n; }).join(' + '),acts:[{l:'Κρύψε την ιδέα',a:'idea-off',n:i.key}],key:key,off:'attn-off'});
    });
  }); });
  // 4. συνδυασμοί πολύ εκτός (λίπος > +40% ή kcal > ±20%)
  var big=w.check.badList.filter(function(b){ return b.fPct>40||Math.abs(b.kPct)>20; });
  if(big.length&&!mixAttnSnoozed(c,'combos|'+big.length)){
    items.push({t:'🔎 '+big.length+' συνδυασμ'+(big.length===1?'ός':'οί')+' πολύ εκτός στόχου',
      s:big.slice(0,3).map(function(b){ return mixFoodName(b.prot,'el')+' + '+mixFoodName(b.carb,'el'); }).join(' · '),
      acts:[{l:'Δες τους',a:'combos-open'}],key:'combos|'+big.length,off:'attn-off'});
  }
  return items;
}
function mixAttnHtml(c,w){
  _mixAttn=mixAttnItems(c,w);
  if(!_mixAttn.length) return '';
  return '<div class="mx-attn"><div class="mx-attn-hd">⚠️ Χρειάζεται προσοχή ('+_mixAttn.length+')</div>'+_mixAttn.map(function(it,i){
    return '<div class="mx-attn-row"><span class="mx-attn-t"><b>'+esc(it.t)+'</b>'+(it.s?' <span class="mx-sub">'+esc(it.s)+'</span>':'')+'</span>'
      +it.acts.map(function(a,j){ return '<button type="button" class="mx-attn-btn" data-mx="attn-act" data-i="'+i+'" data-j="'+j+'">'+esc(a.l)+'</button>'; }).join('')
      +'<button type="button" class="mx-attn-off" data-mx="'+it.off+'" data-i="'+i+'" title="Να μην εμφανίζεται'+(it.off==='attn-off'?' για '+MIX_ATTN_SNOOZE_DAYS+' μέρες':'')+'">Αγνόησε</button></div>';
  }).join('')+'</div>';
}
function mixAttnAct(i,j){
  var it=_mixAttn[i]; if(!it) return; var a=it.acts[j]; if(!a) return; var c=getC(); if(!c) return;
  if(a.a==='flag-star'){
    var fl=it.flag;
    mixChange('Προστέθηκαν ⭐: '+fl.add.map(function(n){ return mixFoodName(n,'el'); }).join(', '),function(m){
      var l=m[fl.role]=(m[fl.role]||[]); fl.add.forEach(function(n){ if(l.indexOf(n)===-1) l.push(n); });
    });
    return;
  }
  if(a.a==='flag-note'||a.a==='attn-note'){
    if(!c.dietologistNotes) c.dietologistNotes=[];
    c.dietologistNotes.push({date:new Date().toISOString().slice(0,10),note:a.a==='flag-note'?it.flag.note:a.note});
    if(a.a==='flag-note'){ (c.mixFlagDismissed=c.mixFlagDismissed||{})[it.flag.key]=it.flag.sig; }
    else (c.mixAttnOff=c.mixAttnOff||{})[it.key]=new Date().toISOString();
    save(); mixRenderEditor();
    if(typeof showSuccessToast==='function') showSuccessToast('📝 Προστέθηκε στο ιστορικό του πελάτη, για το ραντεβού.');
    return;
  }
  if(a.a==='idea-off'){ mixChange('Κρύφτηκε μια ιδέα',function(m){ (m.ideasOff=m.ideasOff||[]).push(a.n); }); return; }
  if(a.a==='combos-open'){ _mixCheckOpen=true; mixRenderEditor(); var d=document.querySelector('#mix-editor .mx-check'); if(d&&d.scrollIntoView) d.scrollIntoView({block:'nearest'}); }
}
function mixAttnOff(i,kind){
  var it=_mixAttn[i], c=getC(); if(!it||!c) return;
  if(kind==='flag-off'){ (c.mixFlagDismissed=c.mixFlagDismissed||{})[it.flag.key]=it.flag.sig; }
  else (c.mixAttnOff=c.mixAttnOff||{})[it.key]=new Date().toISOString();
  save(); mixRenderEditor();
}

var MIX_IDEAS_MAX=6;
var _mixCheckOpen=false;
function mixRenderEditor(){
  var c=getC(), box=document.getElementById('mix-editor'); if(!c||!box||!mixIsActive(c)) return;
  var w=mixBuildWeek(c,'el'); _mixW=w;
  if(!w){ box.innerHTML='<div class="mx-empty">Συμπλήρωσε βάρος, ύψος και ηλικία για να υπολογιστούν οι στόχοι.</div>'; return; }
  if(_mixDay==null) _mixDay=mixTodayIdx();
  if(_mixUndo&&_mixUndo.cid!==c.id) _mixUndo=null;
  _mixCnt=(typeof pmxEditorCounts==='function')?pmxEditorCounts(c):null;
  var groups=mixDayGroups(w), grp=groups.filter(function(g){ return g.days.some(function(x){ return x.d===_mixDay; }); })[0]||groups[0];
  var day=grp.days[0], ctx=mixCtx(c), menu=c.mixMenu, rules=menu.rules||{};
  var h='';
  if(_mixUndo) h+='<div class="mx-undo">'+esc(_mixUndo.label)+' · <button type="button" data-mx="undo">↩ Αναίρεση</button></div>';
  // ① μία γραμμή κατάστασης: link · συνδυασμοί · υπόμνημα · 📲
  var stale=!!(window.Cloud&&Cloud.isStale&&Cloud.isStale(c));
  h+='<div class="mx-status">'
    +'<span class="mx-pill '+(!c.shareToken?'info':(stale?'warn':'good'))+'"'+(stale?' title="Άλλαξες το μενού (ή τους στόχους) μετά την αποστολή — πάτα «Στείλε στον πελάτη» για να ενημερωθεί το link του."':'')+'>'
    +(!c.shareToken?'📱 Δεν έχει σταλεί ακόμα — «Στείλε στον πελάτη» ή PDF (Εξαγωγή ▾)':(stale?'⚠️ Το link θέλει ενημέρωση — «Στείλε στον πελάτη»':'📱 Ο πελάτης βλέπει αυτό το μενού στο link του'))+'</span>'
    +mixCheckHtml(w)
    +'<span class="mx-status-sp"></span>'
    +(_mixCnt?'<span class="mx-sub">×N = πόσες φορές το διάλεξε · 💤 = ποτέ (4 εβδ.)</span>':'')
    +((typeof piToggleBtnHtml==='function')?' '+piToggleBtnHtml(c):'')+'</div>';
  // ⑪
  h+=mixAttnHtml(c,w);
  // ⑫ ομάδες ημερών
  var today=mixTodayIdx();
  h+='<div class="mx-groups" role="tablist">'+groups.map(function(g){
    var on=g===grp, d0=g.days[0], hasToday=g.days.some(function(x){ return x.d===today; });
    return '<button type="button" role="tab" aria-selected="'+on+'" class="mx-grp'+(on?' on':'')+(d0.kind!=='R'?' tr':'')+'" data-mx="day" data-d="'+d0.d+'">'
      +'<b>'+esc(g.title)+'</b><small>'+g.days.map(function(x){ return esc(x.short); }).join(' · ')+' · '+d0.k+' kcal'+(hasToday?' · σήμερα':'')+'</small></button>';
  }).join('')+(groups.length<7?'<span class="mx-sub mx-groups-note">Οι μέρες με ίδιες ποσότητες είναι μαζί.</span>':'')+'</div>';
  h+='<div class="mx-day-sub"><b>'+esc(mixCap(day.kindLabel))+' — '+grp.days.map(function(x){ return esc(x.label); }).join(' · ')+'</b>'+(day.kind!=='R'?' · '+esc(day.sub):'')+' · '+day.k+' kcal · '+mixMacHtml(day.p,day.c,day.f)
    +(day.trains.length?' · 🏃 '+day.trains.map(function(t){ return esc(t.time)+' '+esc(t.name); }).join(' · '):'')
    +(day.oilOk?'':' · <span class="mx-warn">χωρίς λάδι (νηστεία)</span>')+'</div>';
  // ③ + δεξιά στήλη
  h+='<div class="mx-body"><div class="mx-body-main">'+mixMainTableHtml(c,ctx,day,w)+'</div>'
    +'<div class="mx-body-side">'+mixPlatesCardHtml(c,w,day)+mixRulesHtml(rules)+mixIdeaCards(day).map(mixIdeasCardHtml).join('')+'</div></div>';
  h+='<div class="mx-foot">'+((menu.ideasOff||[]).length?'<button type="button" class="btn tertiary" data-mx="ideas-reset">Επαναφορά κρυμμένων ιδεών ('+menu.ideasOff.length+')</button>':'')
    +'<button type="button" class="btn tertiary" data-mx="reset-menu">↻ Νέο μενού από τα προτεινόμενα</button></div>';
  if(_mixPlateEd) h+=mixPlateEdHtml(c,w);
  box.innerHTML=h;
  if(typeof piRenderPanel==='function') piRenderPanel(c);
}

// ── ⑭ Όλη η εβδομάδα ενός τροφίμου: μία γραμμή ανά κύριο γεύμα × 7 μέρες ────────
function mixQtyFor(m,role,n){
  if(role==='protein'){ var q=(m.prot||[]).find(function(x){ return x.n===n; }); return q?q.main:''; }
  if(role==='carb'){ var q2=(m.carb||[]).find(function(x){ return x.n===n; }); return q2?q2.main:''; }
  var lp=(m.legumes||[]).find(function(x){ return x.leg.n===n; }); return lp?lp.leg.main:'';
}
function mixWeekRowHtml(w,role,n){
  var rows=[];   // ανά θέση κύριου γεύματος (1ο, 2ο…), με την ώρα/όνομα της πρώτης μέρας που το έχει
  w.days.forEach(function(day){
    day.meals.filter(function(m){ return m.main; }).forEach(function(m,i){
      if(!rows[i]) rows[i]={lbl:m.time+' '+m.name,cells:[]};
      rows[i].cells[day.d]=mixQtyFor(m,role,n);
    });
  });
  var today=mixTodayIdx();
  var h='<div class="mx-wk"><span class="mx-wk-h">όλη η εβδ.</span>'+w.days.map(function(d){
    return '<b class="mx-wk-d'+(d.kind!=='R'?' tr':'')+(d.d===today?' td':'')+'">'+esc(d.short)+'</b>'; }).join('');
  rows.forEach(function(r){
    h+='<span class="mx-wk-h">'+esc(r.lbl)+'</span>'+w.days.map(function(d){ var x=r.cells[d.d]; return '<span class="mx-wk-c">'+(x?esc(x):'<span class="mx-sub">—</span>')+'</span>'; }).join('');
  });
  return h+'</div>';
}

// ── ⑯ Ένα πεδίο αναζήτησης: το τρόφιμο πάει μόνο του στη σωστή ομάδα ──────────
var MIX_ROLE_GRP={protein:'① Πρωτεΐνη',carb:'② Υδατάνθρακας',legume:'🫘 Όσπρια'};
function mixAllSearchHtml(c){
  return '<div class="mx-qall"><input id="mix-q-all" type="search" placeholder="🔍 Πρόσθεσε τρόφιμο…" aria-label="Πρόσθεσε τρόφιμο στο μενού" value="'+esc(_mixAllQ)+'">'
    +'<div id="mix-q-all-list" class="mx-qall-list"'+(_mixAllQ.trim()?'':' style="display:none"')+'>'+(_mixAllQ.trim()?mixAllSearchListHtml(c):'')+'</div></div>';
}
function mixAllSearchListHtml(c){
  var q=normalizeGreekText((_mixAllQ||'').trim()); if(!q) return '';
  var out=[];
  ['protein','carb','legume'].forEach(function(role){
    mixCandidates(c,role).forEach(function(x){
      var fd=FOODS[x.n]||{};
      if(normalizeGreekText(mixFoodName(x.n,'el')).indexOf(q)===-1&&normalizeGreekText(fd.en||'').indexOf(q)===-1) return;
      out.push({x:x,role:role});
    });
  });
  if(!out.length) return '<div class="mx-empty">Τίποτα — δοκίμασε άλλο όνομα.</div>';
  return out.slice(0,12).map(function(o){
    var x=o.x;
    return '<button type="button" class="mx-pick-row'+(x.locked?' locked':'')+'"'
      +(x.locked?' disabled title="Αποκλείεται για αυτόν τον πελάτη"':' data-mx="addq" data-role="'+o.role+'" data-n="'+esc(x.n)+'"')+'>'
      +(x.locked?'🔒 ':mixFoodEmoji(x.n)+' ')+esc(mixFoodName(x.n,'el'))+' <span class="mx-sub">→ '+MIX_ROLE_GRP[o.role]+'</span></button>';
  }).join('');
}

// ── ⑩ 📌 Πιάτα του πελάτη ──────────────────────────────────────────────────
var MIX_PLATE_SLOT={lunch:'Μεσημεριανό',dinner:'Βραδινό',both:'Μεσημεριανό & βραδινό'};
var MIX_DAY_SHORT=['Δευ','Τρι','Τετ','Πεμ','Παρ','Σαβ','Κυρ'];
function mixPlateDaysTxt(pl){ return (pl.days&&pl.days.length&&pl.days.length<7)?'μόνο '+pl.days.slice().sort().map(function(d){ return MIX_DAY_SHORT[d]; }).join(' · '):'όλες οι μέρες'; }
// Όλα τα γεύματα της εβδομάδας όπου μπαίνει το πιάτο, με τον έλεγχο του καθενός
function mixPlateUses(w,id){
  var out=[];
  w.days.forEach(function(day){ day.meals.forEach(function(m){
    if(!m.main) return;
    (m.plates||[]).forEach(function(x){ if(x.pl.id===id) out.push({day:day,m:m,cp:x.cp}); });
  }); });
  return out;
}
function mixOkTxt(ok){
  var p=[]; if(ok.fPct>20) p.push('λίπος +'+ok.fPct+'%'); if(Math.abs(ok.kPct)>10) p.push('kcal '+(ok.kPct>0?'+':'')+ok.kPct+'%');
  return p.join(', ')||'εκτός';
}
function mixPlateUseCnt(id){
  if(!_mixCnt) return null; var t=0;
  Object.keys(_mixCnt.bySlot).forEach(function(s){ t+=(_mixCnt.bySlot[s]['plate:'+id]||0); });
  return t;
}
function mixPlatesCardHtml(c,w,day){
  var pls=(c.mixMenu.plates||[]);
  var h='<div class="mx-plates"><div class="mx-rules-hd"><b>📌 Πιάτα του πελάτη</b> <span class="mx-sub">— συγκεκριμένος συνδυασμός που ζήτησε· μπαίνει πρώτος στο link</span></div>';
  pls.forEach(function(pl){
    var uses=mixPlateUses(w,pl.id), here=uses.filter(function(u){ return u.day.d===day.d; })[0]||uses[0];
    var bad=uses.filter(function(u){ return !u.cp.ok.ok; });
    var meta=MIX_PLATE_SLOT[pl.slot]+' · '+mixPlateDaysTxt(pl);
    var cnt=mixPlateUseCnt(pl.id);
    h+='<div class="mx-plate-row'+(bad.length?' bad':'')+(uses.length?'':' off')+'"><span class="mx-plate-t"><b>'+esc(pl.name||mixFoodName(pl.prot,'el'))+'</b><br><span class="mx-sub">'+esc(meta)
      +(here?' · '+esc(mixCustomPlateTxt(here.cp,'el')):'')+'</span>'
      +(uses.length?'':'<br><span class="mx-warn">🔒 Δεν μπαίνει πουθενά (αποκλεισμός / μέρες / γεύμα)</span>')+'</span>'
      +(uses.length?(bad.length?'<span class="mx-warn" title="'+bad.length+' από '+uses.length+' γεύματα εκτός στόχου">⚠️ '+esc(mixOkTxt(bad[0].cp.ok))+'</span>':'<span class="mx-ok" title="Εντός στόχου σε όλα τα γεύματα">✓</span>'):'')
      +(cnt==null?'':(cnt?'<span class="mx-cnt">×'+cnt+'</span>':((_mixCnt.plates>=PMX_NEVER_MIN)?'<span class="mx-cnt zz" title="Δεν το έχει διαλέξει ποτέ (4 εβδ.)">💤</span>':'')))
      +'<button type="button" class="mx-chip-rm" data-mx="plate-edit" data-id="'+esc(pl.id)+'" title="Επεξεργασία" aria-label="Επεξεργασία">✏️</button>'
      +'<button type="button" class="mx-chip-rm" data-mx="plate-rm" data-id="'+esc(pl.id)+'" title="Διαγραφή πιάτου" aria-label="Διαγραφή">×</button></div>';
  });
  return h+'<button type="button" class="mx-chip mx-chip-add" data-mx="plate-new">＋ Νέο πιάτο</button></div>';
}

// Το παράθυρο: όνομα · γεύμα · μέρες · πρωτεΐνη · υδατάνθρακας · «extra» με σταθερά g · ± στις ποσότητες
function mixPlateOpen(id){
  var c=getC(); if(!c||!c.mixMenu) return;
  var pl=id?(c.mixMenu.plates||[]).filter(function(x){ return x.id===id; })[0]:null;
  var draft=pl?mixClone(pl):{id:'p'+Date.now().toString(36),name:'',slot:'lunch',days:null,
    prot:(c.mixMenu.protein||[])[0]||'',carb:(c.mixMenu.carb||[])[0]||null,fp:1,fc:1,x:[]};
  _mixPlateEd={draft:draft,isNew:!pl,xq:''};
  mixRenderEditor();
  var inp=document.querySelector('#mix-editor [data-pe="name"]'); if(inp&&!pl) inp.focus();
}
function mixPlateOpts(c,role,sel,allowNone){
  var ctx=mixCtx(c), have=(c.mixMenu[role]||[]).slice(), seen={};
  var list=have.map(function(n){ return {n:n,s:1}; }).concat(mixCandidates(c,role).filter(function(x){ return !x.locked; }).map(function(x){ return {n:x.n}; }));
  var h=allowNone?'<option value=""'+(sel?'':' selected')+'>— χωρίς —</option>':'';
  list.forEach(function(x){
    if(seen[x.n]||mixLockedEverywhere(ctx,x.n)) return; seen[x.n]=1;
    h+='<option value="'+esc(x.n)+'"'+(x.n===sel?' selected':'')+'>'+(x.s?'⭐ ':'')+esc(mixFoodName(x.n,'el'))+'</option>';
  });
  return h;
}
function mixPlateXStep(n){ var fu=FOOD_UNITS[n]; return (fu&&fu.g>=5&&fu.g<=60)?fu.g:10; }
// Αρχική ποσότητα ενός «➕»: η πρώτη μερίδα σπιτιού ≥ 25 g (φέτα → «1 κύβος» 30 g, όχι «1 Κ.» 10 g)
function mixPlateXDefault(n){
  var po=(PORTIONS[n]||[]).filter(function(x){ return x.g>=25&&x.g<=150; })[0]; if(po) return po.g;
  var fu=FOOD_UNITS[n]; if(fu&&fu.g>=20&&fu.g<=150) return fu.g;
  return 30;
}
// Πρώτο γεύμα της εβδομάδας όπου μπαίνει το πρόχειρο (για προεπισκόπηση ποσοτήτων / ελέγχου)
function mixPlatePreview(c,w,d){
  var ctx=mixCtx(c), pref=[_mixDay].concat([0,1,2,3,4,5,6]), out=null, all=[];
  pref.forEach(function(di){
    var day=w.days[di]; if(!day) return;
    day.meals.forEach(function(m){
      if(!mixPlateApplies(ctx,d,m,day.d)) return;
      var cp=mixCustomPlate(ctx,day.d,m,d,'el'); if(!cp) return;
      if(di!==_mixDay||all.length===0) all.push({day:day,m:m,cp:cp});
      if(!out) out={day:day,m:m,cp:cp};
    });
  });
  var seen={}, uniq=all.filter(function(u){ var k=u.day.d+'|'+u.m.time; if(seen[k]) return false; seen[k]=1; return true; });
  return {first:out,all:uniq};
}
function mixPlateEdHtml(c,w){
  var E=_mixPlateEd, d=E.draft, pv=mixPlatePreview(c,w,d), f=pv.first;
  var h='<div class="mx-modal" role="dialog" aria-modal="true" aria-label="Πιάτο του πελάτη"><div class="mx-modal-box">'
    +'<div class="mx-modal-hd"><b>📌 Πιάτο του πελάτη</b> <span class="mx-sub">— ένας συγκεκριμένος συνδυασμός που ζήτησε</span><span class="mx-status-sp"></span>'
    +'<button type="button" class="mx-chip-rm" data-mx="pe-cancel" aria-label="Κλείσιμο">×</button></div>'
    +'<label class="mx-pe-lbl">Όνομα (το βλέπει ο πελάτης)<input type="text" data-pe="name" maxlength="80" placeholder="π.χ. Κοτόπουλο μπούτι με πατάτες φούρνου" value="'+esc(d.name||'')+'"></label>'
    +'<div class="mx-pe-row"><span class="mx-pe-k">Γεύμα</span>'+['lunch','dinner','both'].map(function(s){
      return '<button type="button" class="mx-pe-pill'+(d.slot===s?' on':'')+'" data-mx="pe-slot" data-v="'+s+'">'+MIX_PLATE_SLOT[s]+'</button>'; }).join('')+'</div>'
    +'<div class="mx-pe-row"><span class="mx-pe-k">Μέρες</span><button type="button" class="mx-pe-pill'+(!d.days||!d.days.length?' on':'')+'" data-mx="pe-days-all">Όλες</button>'
    +MIX_DAY_SHORT.map(function(x,i){ var on=d.days&&d.days.indexOf(i)!==-1; return '<button type="button" class="mx-pe-pill sm'+(on?' on':'')+'" data-mx="pe-day" data-v="'+i+'">'+x+'</button>'; }).join('')+'</div>';
  // τρόφιμα
  var pct=function(x){ x=Math.round((x-1)*100); return x?' <span class="mx-pe-tag">'+(x>0?'+':'')+x+'%</span>':''; };
  h+='<div class="mx-pe-tbl">'
    +'<div class="mx-pe-tr mx-pe-th"><span>Τρόφιμο</span><span>Ποσότητα'+(f?' <span class="mx-sub">('+esc(f.day.short)+' '+esc(f.m.time)+')</span>':'')+'</span><span>Π · Υ · Λ</span></div>'
    +'<div class="mx-pe-tr"><span><select data-pe="prot" aria-label="Πρωτεΐνη">'+mixPlateOpts(c,'protein',d.prot,false)+'</select></span>'
    +'<span class="mx-pe-q"><button type="button" class="mx-pe-st" data-mx="pe-fp" data-v="-1" aria-label="Λιγότερη πρωτεΐνη">−</button><b>'+(f?esc(f.cp.prot.main):'—')+'</b>'
    +'<button type="button" class="mx-pe-st" data-mx="pe-fp" data-v="1" aria-label="Περισσότερη πρωτεΐνη">+</button>'+pct(d.fp||1)+'</span>'
    +'<span class="mx-sub">'+(f?mixMacHtml(f.cp.prot.mac.p,f.cp.prot.mac.c,f.cp.prot.mac.f):'')+'</span></div>'
    +'<div class="mx-pe-tr"><span><select data-pe="carb" aria-label="Υδατάνθρακας">'+mixPlateOpts(c,'carb',d.carb,true)+'</select></span>'
    +(d.carb?'<span class="mx-pe-q"><button type="button" class="mx-pe-st" data-mx="pe-fc" data-v="-1" aria-label="Λιγότερος υδατάνθρακας">−</button><b>'+(f&&f.cp.carb?esc(f.cp.carb.main)+(f.cp.carb.fruit?' '+esc(mixT('el').plusFruit):''):'—')+'</b>'
      +'<button type="button" class="mx-pe-st" data-mx="pe-fc" data-v="1" aria-label="Περισσότερος υδατάνθρακας">+</button>'+pct(d.fc||1)+'</span>'
      +'<span class="mx-sub">'+(f&&f.cp.carb?mixMacHtml(f.cp.carb.mac.p,f.cp.carb.mac.c,f.cp.carb.mac.f):'')+'</span>'
      :'<span class="mx-sub">—</span><span></span>')+'</div>';
  (d.x||[]).forEach(function(x,i){
    var m=mixMac(x.n,x.g);
    h+='<div class="mx-pe-tr"><span>➕ '+esc(mixFoodName(x.n,'el'))+' <button type="button" class="mx-chip-rm" data-mx="pe-xrm" data-v="'+i+'" aria-label="Αφαίρεση">×</button></span>'
      +'<span class="mx-pe-q"><button type="button" class="mx-pe-st" data-mx="pe-xg" data-v="'+i+'" data-s="-1" aria-label="Λιγότερο">−</button><b>'+esc(mixIdeaQty({n:x.n,g:x.g},'el'))+'</b>'
      +'<button type="button" class="mx-pe-st" data-mx="pe-xg" data-v="'+i+'" data-s="1" aria-label="Περισσότερο">+</button> <span class="mx-sub">σταθερό</span></span>'
      +'<span class="mx-sub">'+mixMacHtml(m.p,m.c,m.f)+'</span></div>';
  });
  if(f) h+='<div class="mx-pe-tr"><span>🥗 Λαχανικά / σαλάτα</span><span>≥ 200 g</span><span></span></div>'
    +'<div class="mx-pe-tr"><span>🫒 Λάδι</span><span><b>'+esc(f.cp.fat.txt)+'</b> <span class="mx-sub">ό,τι λίπος λείπει</span></span><span class="mx-sub">'+mixMacHtml(f.cp.fat.mac.p,f.cp.fat.mac.c,f.cp.fat.mac.f)+'</span></div>';
  h+='<div class="mx-pe-add"><div class="mx-qall"><input type="search" data-pe="xq" placeholder="＋ οτιδήποτε άλλο (π.χ. φέτα, τζατζίκι)…" value="'+esc(E.xq||'')+'">'
    +'<div class="mx-qall-list" id="mix-pe-xlist"'+((E.xq||'').trim()?'':' style="display:none"')+'>'+mixPlateXListHtml(c)+'</div></div>'
    +'<span class="mx-status-sp"></span><button type="button" class="btn tertiary" data-mx="pe-auto">↺ Αυτόματες ποσότητες</button></div></div>';
  // σύνολο vs στόχος
  if(f){
    var T=f.m, t=f.cp.tot, ok=f.cp.ok;
    var cell=function(l,v,tg,u){ var dd=tg?Math.round((v-tg)/tg*100):0; return '<div class="mx-pe-tot"><span>'+l+'</span><b>'+Math.round(v)+(u||'')+'</b><span class="mx-sub">στόχος '+Math.round(tg)+' · '+(dd>0?'+':'')+dd+'%</span></div>'; };
    h+='<div class="mx-pe-tots">'+cell('kcal',t.k,T.k)+cell('Πρωτεΐνη',t.p,T.p,' g')+cell('Υδατάνθρ.',t.c,T.c,' g')+cell('Λίπος',t.f,T.f,' g')+'</div>';
    var badAll=pv.all.filter(function(u){ return !u.cp.ok.ok; });
    h+='<div class="mx-pe-verdict '+(ok.ok&&!badAll.length?'good':'warn')+'">'+(ok.ok?'✓ Εντός στόχου':'⚠️ Εκτός στόχου ('+esc(mixOkTxt(ok))+')')
      +(pv.all.length>1?' · '+(pv.all.length-badAll.length)+' / '+pv.all.length+' γεύματα της εβδομάδας εντός':'')
      +'<div class="mx-sub">Οι ποσότητες πρωτεΐνης, υδατάνθρακα και λαδιού προσαρμόζονται μόνες τους στους στόχους κάθε μέρας'+((d.fp||1)!==1||(d.fc||1)!==1?' (με τις αλλαγές σου σε %)':'')+'. Τα «➕» μένουν σταθερά.</div></div>';
  } else {
    h+='<div class="mx-pe-verdict warn">🔒 Αυτό το πιάτο δεν μπαίνει σε κανένα γεύμα: δες γεύμα / μέρες ή αν κάποιο τρόφιμο αποκλείεται.</div>';
  }
  h+='<div class="mx-modal-ft">'+(E.isNew?'':'<button type="button" class="btn tertiary" data-mx="plate-rm" data-id="'+esc(d.id)+'">🗑 Διαγραφή</button>')
    +'<span class="mx-status-sp"></span><button type="button" class="btn tertiary" data-mx="pe-cancel">Ακύρωση</button>'
    +'<button type="button" class="btn" data-mx="pe-save"'+(d.prot?'':' disabled')+'>📌 Αποθήκευση πιάτου</button></div>';
  return h+'</div></div>';
}
function mixPlateXListHtml(c){
  var E=_mixPlateEd, q=normalizeGreekText((E&&E.xq||'').trim()); if(!q) return '';
  var ctx=mixCtx(c), out=[];
  Object.keys(FOODS).forEach(function(n){
    if(out.length>=12) return;
    var fd=FOODS[n]; if(!fd||fd.isRecipe) return;
    if(normalizeGreekText(n).indexOf(q)===-1&&normalizeGreekText(fd.en||'').indexOf(q)===-1) return;
    if(mixLockedEverywhere(ctx,n)) return;
    out.push(n);
  });
  if(!out.length) return '<div class="mx-empty">Τίποτα — δοκίμασε άλλο όνομα.</div>';
  return out.map(function(n){ return '<button type="button" class="mx-pick-row" data-mx="pe-xadd" data-n="'+esc(n)+'">'+esc(n)+' <span class="mx-sub">'+mixPlateXDefault(n)+' g</span></button>'; }).join('');
}
function mixPlateEdInput(t){
  var E=_mixPlateEd, k=t.getAttribute('data-pe');
  if(k==='name'){ E.draft.name=t.value; return; }
  if(k==='xq'){ E.xq=t.value; var l=document.getElementById('mix-pe-xlist'); if(l){ l.innerHTML=mixPlateXListHtml(getC()); l.style.display=E.xq.trim()?'':'none'; } }
}
function mixPlateEdChange(t){
  var E=_mixPlateEd, k=t.getAttribute('data-pe');
  if(k==='prot'){ E.draft.prot=t.value; E.draft.fp=1; mixRenderEditor(); }
  if(k==='carb'){ E.draft.carb=t.value||null; E.draft.fc=1; mixRenderEditor(); }
}
function mixPlateEdClick(act,b){
  var E=_mixPlateEd; if(!E) return; var d=E.draft, v=b.getAttribute('data-v');
  var clamp=function(x){ return Math.max(MIX_PLATE_F_MIN,Math.min(MIX_PLATE_F_MAX,Math.round(x*10)/10)); };
  if(act==='pe-cancel'){ _mixPlateEd=null; mixRenderEditor(); return; }
  if(act==='pe-slot') d.slot=v;
  else if(act==='pe-days-all') d.days=null;
  else if(act==='pe-day'){
    var i=+v, ds=(d.days||[]).slice(), at=ds.indexOf(i);
    if(at===-1) ds.push(i); else ds.splice(at,1);
    d.days=(ds.length&&ds.length<7)?ds.sort():null;
  }
  else if(act==='pe-fp') d.fp=clamp((d.fp||1)+0.1*(+v));
  else if(act==='pe-fc') d.fc=clamp((d.fc||1)+0.1*(+v));
  else if(act==='pe-auto'){ d.fp=1; d.fc=1; }
  else if(act==='pe-xadd'){ var n=b.getAttribute('data-n'); d.x=(d.x||[]).filter(function(x){ return x.n!==n; }); d.x.push({n:n,g:mixPlateXDefault(n)}); E.xq=''; }
  else if(act==='pe-xrm') d.x.splice(+v,1);
  else if(act==='pe-xg'){ var x=d.x[+v]; if(x){ var st=mixPlateXStep(x.n); x.g=Math.max(st,x.g+st*(+b.getAttribute('data-s'))); } }
  else if(act==='pe-save'){
    if(!d.prot){ showErrorToast('Διάλεξε πρωτεΐνη.'); return; }
    var nameInp=document.querySelector('#mix-editor [data-pe="name"]'); if(nameInp) d.name=nameInp.value;
    d.name=String(d.name||'').trim()||(mixFoodName(d.prot,'el')+(d.carb?' με '+mixFoodName(d.carb,'el').toLowerCase():''));
    var saved=mixClone(d), isNew=E.isNew; _mixPlateEd=null;
    mixChange((isNew?'Προστέθηκε':'Άλλαξε')+' το πιάτο «'+saved.name+'»',function(m){
      var l=m.plates=(m.plates||[]), at=-1;
      l.forEach(function(x,i){ if(x.id===saved.id) at=i; });
      if(at===-1) l.push(saved); else l[at]=saved;
    });
    return;
  }
  mixRenderEditor();
}
