// ── 🏠 Νοικοκυριό (ζευγάρια, αδέρφια, οικογένειες) ─────────────────────────────────────
// Χαλαρή σύνδεση 2–4 πελατών που τρώνε από την ίδια κουζίνα. Κάθε μέλος κρατά ΠΑΝΤΑ το δικό του,
// ανεξάρτητο c.weekPlan: η «↔️ Εφαρμογή σε…» αντιγράφει ένα γεύμα/μια ημέρα ΕΚΕΙΝΗ τη στιγμή
// (κλιμακωμένο στον καθένα) και μετά τα πλάνα δεν έχουν καμία σχέση μεταξύ τους. Έτσι η αποχώρηση
// ενός μέλους (χωρισμός, μετακόμιση) δεν «σπάει» τίποτα — απλώς φεύγει η ετικέτα.
//
// Πεδία πελάτη: c.householdId, c.householdName, c.kitchenToken (ίδιο σε όλα τα μέλη — link κουζίνας).
// Πεδίο γεύματος: meal.hhKey — ίδιο κλειδί στα αντίγραφα του ίδιου κοινού γεύματος· το link κουζίνας
// ομαδοποιεί με αυτό. Είναι μόνο σήμανση: δεν συγχρονίζει τίποτα.

var HH_MAX_MEMBERS=4;

function hhMembers(c){
  if(!c||!c.householdId) return [];
  return clients.filter(function(x){ return !x.deleted && x.householdId===c.householdId; })
    .sort(function(a,b){ return (a.id===c.id?-1:b.id===c.id?1:0) || String(a.name||'').localeCompare(String(b.name||''),'el'); });
}
function hhOthers(c){ return hhMembers(c).filter(function(x){ return x.id!==c.id; }); }
function hhFirstName(x){ return String((x&&x.name)||'—').trim().split(/\s+/)[0]; }
function hhSurname(x){ var p=String((x&&x.name)||'').trim().split(/\s+/); return p.length>1?p[p.length-1]:''; }

// Πελάτες που μπορούν να μπουν στο νοικοκυριό του c (όχι ήδη σε άλλο νοικοκυριό).
// Οι ⭐ πρότυπα γεύσης (c.isMealTemplate) είναι κανονικοί πελάτες → μπαίνουν κι αυτοί.
function hhCandidates(c){
  return clients.filter(function(x){
    return x.id!==c.id && !x.deleted && !x.archived && !x.householdId;
  }).sort(function(a,b){ return String(a.name||'').localeCompare(String(b.name||''),'el'); });
}

// Ετικέτες για το πεδίο αναζήτησης· συνονόματοι ξεχωρίζουν με τηλέφωνο/email (αλλιώς #2, #3).
function hhCandLabels(cands){
  var seen={};
  cands.forEach(function(x){ var n=x.name||'—'; seen[n]=(seen[n]||0)+1; });
  var idx={};
  return cands.map(function(x){
    var n=x.name||'—', label=n;
    if(seen[n]>1){ idx[n]=(idx[n]||0)+1; label=n+' · '+(x.phone||x.email||('#'+idx[n])); }
    return {id:x.id, label:label};
  });
}
// Από το κείμενο του πεδίου → πελάτης: ακριβής ετικέτα, αλλιώς ΜΟΝΑΔΙΚΟ μερικό ταίριασμα
// (χωρίς τόνους/πεζά-κεφαλαία). Αν ταιριάζουν πολλοί, δεν μαντεύουμε.
function hhPickCandidate(inp){
  var c=getC(); if(!c||!inp) return;
  var q=normalizeGreekText(String(inp.value||'').trim()); if(!q) return;
  var opts=hhCandLabels(hhCandidates(c));
  var hit=opts.filter(function(o){ return normalizeGreekText(o.label)===q; });
  if(!hit.length) hit=opts.filter(function(o){ return normalizeGreekText(o.label).indexOf(q)>=0; });
  if(hit.length===1){ inp.value=''; hhAddMember(hit[0].id); return; }
  showErrorToast(hit.length?'Ταιριάζουν '+hit.length+' πελάτες — γράψε περισσότερα ή διάλεξε από τη λίστα.':'Δεν βρέθηκε πελάτης «'+inp.value+'» (ή ανήκει ήδη σε νοικοκυριό / είναι αρχειοθετημένος).');
}

function hhAddMember(otherId){
  var c=getC(), o=clients.find(function(x){ return x.id===otherId; });
  if(!c||!o) return;
  if(o.householdId){ showErrorToast('Ο/Η '+(o.name||'πελάτης')+' ανήκει ήδη σε άλλο νοικοκυριό.'); return; }
  if(c.householdId && hhMembers(c).length>=HH_MAX_MEMBERS){ showErrorToast('Ένα νοικοκυριό έχει έως '+HH_MAX_MEMBERS+' μέλη.'); return; }
  if(c.householdId && !hhOthers(c).length){ delete c.householdName; }   // απομεινάρι (τα άλλα μέλη διαγράφηκαν)
  if(!c.householdId) c.householdId='h'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
  if(!c.householdName){
    var sn=hhSurname(c)||hhSurname(o);
    c.householdName=sn?('Οικογένεια '+sn):(hhFirstName(c)+' & '+hhFirstName(o));
  }
  o.householdId=c.householdId;
  o.householdName=c.householdName;
  if(c.kitchenToken) o.kitchenToken=c.kitchenToken;
  save();
  renderMain();
  dietoToast('🏠 '+hhFirstName(o)+' προστέθηκε στο νοικοκυριό', '#025857');
}

// Αποχώρηση: φεύγει μόνο η ετικέτα. Τα πλάνα μένουν όπως είναι· σβήνεται μόνο η σήμανση «κοινό»
// (hhKey) από τα γεύματα αυτού που φεύγει. Αν μείνει ένα μόνο μέλος, διαλύεται το νοικοκυριό.
function hhLeave(memberId){
  var m=clients.find(function(x){ return x.id===memberId; });
  if(!m||!m.householdId) return;
  var others=hhOthers(m);
  var msg='Αποχώρηση του/της '+(m.name||'πελάτη')+' από το νοικοκυριό;\n\nΤο πλάνο του/της ΔΕΝ αλλάζει. Απλώς δεν θα συνδέεται πια με '
    +(others.length?others.map(hhFirstName).join(', '):'τα υπόλοιπα μέλη')+' και δεν θα εμφανίζεται στο link κουζίνας.';
  var go=function(){
    var tok=m.kitchenToken||(others[0]&&others[0].kitchenToken);
    hhClear(m);
    if(others.length===1) hhClear(others[0]);
    // ο σύνδεσμος κουζίνας δεν πρέπει να δείχνει πια το μέλος που έφυγε
    if(tok && typeof kitchenLinkAfterLeave==='function') kitchenLinkAfterLeave(tok, others.length>=2?others:[]);
    save();
    renderMain();
    dietoToast('✂️ Η σύνδεση νοικοκυριού αφαιρέθηκε — τα πλάνα έμειναν ως είχαν', '#025857');
  };
  showConfirmDialog(msg, go, {title:'Αποχώρηση από νοικοκυριό', okLabel:'Αποχώρηση'});
}
function hhClear(x){
  delete x.householdId; delete x.householdName; delete x.kitchenToken;
  Object.keys(x.weekPlan||{}).forEach(function(d){ (x.weekPlan[d]||[]).forEach(function(meal){ if(meal) delete meal.hhKey; }); });
}

function hhRename(){
  var c=getC(); if(!c||!c.householdId) return;
  var apply=function(v){
    v=String(v||'').trim(); if(!v) return;
    hhMembers(c).forEach(function(x){ x.householdName=v; });
    save(); renderMain();
  };
  showPromptDialog('Όνομα νοικοκυριού (π.χ. Οικογένεια Παπαδοπούλου)', c.householdName||'', apply, {title:'🏠 Νοικοκυριό'});
}

// Ενότητα στα στοιχεία πελάτη (κάτω από «🏷️ Ομάδα»).
function buildHouseholdSectionHtml(c){
  var members=hhMembers(c);
  if(members.length<2) members=[];   // μόνος του (τα άλλα μέλη διαγράφηκαν) = χωρίς νοικοκυριό
  var chipCss='display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:999px;font-size:12px;border:1px solid var(--border-light,#c5ddd8);background:var(--card-bg,#fff);color:var(--text-strong,#014545)';
  var h='<div class="fg"><div class="fgrp"><label>🏠 Νοικοκυριό <span style="color:#9fb5b0;font-weight:400;font-size:12px">(τρώνε μαζί: ζευγάρι, αδέρφια, οικογένεια)</span></label>';
  if(members.length){
    h+='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">'
      +'<b style="font-size:13px;color:var(--text-strong,#014545)">'+esc(c.householdName||'Νοικοκυριό')+'</b>'
      +'<button type="button" class="btn" style="padding:3px 8px;font-size:12px" onclick="hhRename()" title="Μετονομασία">✏️</button></div>'
      +'<div style="display:flex;gap:6px;flex-wrap:wrap">';
    members.forEach(function(x){
      var me=x.id===c.id;
      h+='<span style="'+chipCss+(me?';background:var(--teal-tint,#E2EEE5);font-weight:700':'')+'">'
        +(me?esc(hhFirstName(x))+' (αυτός/ή)':'<a href="#" style="color:inherit" onclick="event.preventDefault();selectClient(\''+escJsAttr(x.id)+'\')" title="Άνοιγμα πελάτη">'+esc(x.name||'—')+'</a>')
        +'<button type="button" onclick="hhLeave(\''+escJsAttr(x.id)+'\')" title="Αποχώρηση από το νοικοκυριό (το πλάνο δεν αλλάζει)" aria-label="Αποχώρηση" style="border:none;background:none;cursor:pointer;color:#9fb5b0;font-size:12px;padding:0">✕</button></span>';
    });
    h+='</div>';
  }
  var cands=(members.length>=HH_MAX_MEMBERS)?[]:hhCandidates(c);
  if(cands.length){
    // Πεδίο αναζήτησης (native datalist): γράφεις όνομα ή επώνυμο, διαλέγεις, Enter/επιλογή = προσθήκη.
    h+='<input type="text" list="hh-cand-list" style="margin-top:8px" autocomplete="off" placeholder="🔍 '+(members.length?'Προσθήκη μέλους — γράψε όνομα ή επώνυμο…':'Σύνδεση με πελάτη — γράψε όνομα ή επώνυμο…')+'" aria-label="Αναζήτηση πελάτη για το νοικοκυριό" '
      +'onchange="hhPickCandidate(this)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();hhPickCandidate(this);}">'
      +'<datalist id="hh-cand-list">'+hhCandLabels(cands).map(function(o){ return '<option value="'+esc(o.label)+'">'; }).join('')+'</datalist>';
  } else if(!members.length){
    h+='<div style="font-size:12px;color:#9fb5b0">Δεν υπάρχουν άλλοι πελάτες για σύνδεση.</div>';
  }
  if(members.length){
    h+='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">'
      +'<button type="button" class="btn" style="padding:6px 10px;font-size:12px;background:#E2EEE5;color:#014545;border:1px solid #c5ddd8" onclick="openKitchenLinkModal()">🏠 Link κουζίνας'+((typeof kitchenStaleBadge==='function')?kitchenStaleBadge(c):'')+'</button>'
      +'<button type="button" class="btn" style="padding:6px 10px;font-size:12px;background:#E2EEE5;color:#014545;border:1px solid #c5ddd8" onclick="openHouseholdWeek()">📅 Εβδομάδα νοικοκυριού</button></div>'
      +'<div style="font-size:12px;color:#9fb5b0;margin-top:6px;line-height:1.4">Κάθε μέλος έχει το δικό του πλάνο. Στο πλάνο, από το ⋮ ενός γεύματος ή μιας ημέρας: «↔️ Εφαρμογή σε…».</div>';
  }
  return h+'</div></div>';
}

// Μικρή μπάρα πάνω από τον πίνακα εβδομάδας: ποιοι είναι στο σπίτι + γρήγορη μετάβαση.
function buildHouseholdPlanBar(c){
  var others=hhOthers(c);
  if(!others.length) return '';
  return '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;margin:0 0 8px;padding:6px 10px;border-radius:8px;background:var(--teal-tint,#E2EEE5);color:var(--text-strong,#014545)">'
    +'<span>🏠 <b>'+esc(c.householdName||'Νοικοκυριό')+'</b> · τρώει μαζί με:</span>'
    +others.map(function(x){ return '<a href="#" style="color:inherit;font-weight:600" onclick="event.preventDefault();selectClient(\''+escJsAttr(x.id)+'\')">'+esc(hhFirstName(x))+'</a>'; }).join(' · ')
    +'<button type="button" class="btn" style="padding:3px 9px;font-size:12px;background:var(--card-bg,#fff);color:#014545;border:1px solid #c5ddd8" onclick="openHouseholdWeek()">📅 Εβδομάδα νοικοκυριού</button>'
    +(c.kitchenToken?'<button type="button" class="btn hh-bar-kitchen" style="padding:3px 9px;font-size:12px;background:var(--card-bg,#fff);color:#014545;border:1px solid #c5ddd8;display:inline-flex;align-items:center;gap:6px" onclick="openKitchenLinkModal()">🏠 Link κουζίνας'+((typeof kitchenStaleBadge==='function')?kitchenStaleBadge(c):'')+'</button>':'')
    +(function(){ var n=hhDriftList(c).length; return n?'<span style="color:#b36b00;font-weight:600" title="Κοινά γεύματα που δεν έχουν πια τα ίδια τρόφιμα σε όλους">⚠️ '+n+(n===1?' κοινό διαφέρει':' κοινά διαφέρουν')+'</span>':''; })()
    +'<span style="opacity:.7">— «↔️ Εφαρμογή σε…» στο ⋮ γεύματος/ημέρας</span></div>';
}

// ── ↔️ Εφαρμογή σε άλλα μέλη ────────────────────────────────────────────────────────────

// Το αντίστοιχο γεύμα στον άλλο: ίδιο όνομα θέσης και ίδια «σειρά εμφάνισης» του ονόματος
// (2ο 'Ενδιάμεσο' → 2ο 'Ενδιάμεσο'). -1 αν δεν υπάρχει.
function hhMatchSlot(srcMeals, mi, dstMeals){
  var name=srcMeals[mi]&&srcMeals[mi].name, k=0;
  for(var i=0;i<mi;i++) if(srcMeals[i]&&srcMeals[i].name===name) k++;
  for(var j=0,seen=0;j<(dstMeals||[]).length;j++){
    if(dstMeals[j]&&dstMeals[j].name===name){ if(seen===k) return j; seen++; }
  }
  return -1;
}
function hhMealKcal(meal){
  var k=0; (meal&&meal.foods||[]).forEach(function(f){ k+=cm(f.n,f.g).k||0; }); return k;
}
function hhDayTarget(x,d){
  try{ var t=calcTDEE(x), eff=getDayTgtEff(x,t); return (eff&&eff[d]&&eff[d].k)||t.target||0; }catch(e){ return 0; }
}
// Λόγος κλίμακας: τόσο όσο ήταν το γεύμα που αντικαθίσταται στον άλλον (κρατά την κατανομή
// θερμίδων της ημέρας του)· αν η θέση ήταν άδεια, ο λόγος των ημερήσιων στόχων.
function hhRatio(src, srcMeal, dst, dstMeal, d){
  var sk=hhMealKcal(srcMeal), dk=hhMealKcal(dstMeal), r;
  if(sk>0 && dk>0) r=dk/sk;
  else { var st=hhDayTarget(src,d), dt=hhDayTarget(dst,d); r=(st>0&&dt>0)?dt/st:1; }
  return Math.max(0.4, Math.min(2.5, r));
}
function hhScaledMeal(srcMeal, dstMeal, r, key){
  var m=deepClone(srcMeal);
  m.name=dstMeal?dstMeal.name:srcMeal.name;
  if(dstMeal&&dstMeal.mealTiming) m.mealTiming=dstMeal.mealTiming;
  m.foods=(srcMeal.foods||[]).map(function(f){
    var o=deepClone(f);
    if(f.n!==FREE_MEAL_MARKER) o.g=scaledG(f.n,f.g,r);
    return o;
  });
  m.hhKey=key;
  return m;
}

// Τρόφιμα του γεύματος που ο άλλος δεν τρώει (αποκλεισμοί, αλλεργίες, χορτοφαγία/vegan).
function hhConflicts(x, foods){
  var exNorm=(typeof buildEffectiveExclusionList==='function'?buildEffectiveExclusionList(x):[]).map(function(s){ return normalizeGreekText(s); });
  var alg=(typeof clientAllergenChecker==='function')?clientAllergenChecker(x):function(){ return null; };
  var dietBan={};
  if(x.dietType && !/fast/.test(x.dietType) && typeof dietAutoExcludedFoods==='function') dietAutoExcludedFoods(x.dietType).forEach(function(n){ dietBan[n]=1; });
  var out=[];
  (foods||[]).forEach(function(f){
    if(!f||!f.n||out.indexOf(f.n)>-1) return;
    if(alg(f.n) || dietBan[f.n] || foodIsExcludedByNameOrIngredient(f.n, exNorm)) out.push(f.n);
  });
  return out;
}

// mode: 'meal' (d,mi) ή 'day' (d). Ανοίγει μικρό παράθυρο επιλογής μελών.
function openHouseholdApply(mode, d, mi){
  var c=getC(); if(!c) return;
  var others=hhOthers(c);
  if(!others.length){
    showErrorToast('Ο/Η '+(c.name||'πελάτης')+' δεν ανήκει σε νοικοκυριό. Σύνδεσέ τον/την με άλλο πελάτη από τα στοιχεία του (🏠 Νοικοκυριό).');
    return;
  }
  var srcMeals=c.weekPlan[d]||[];
  var meals=mode==='meal'?[srcMeals[mi]]:srcMeals;
  var foods=[]; meals.forEach(function(m){ (m&&m.foods||[]).forEach(function(f){ foods.push(f); }); });
  if(!foods.length){ showErrorToast('Το γεύμα είναι άδειο.'); return; }
  var what=mode==='meal'?('«'+srcMeals[mi].name+'» της '+DAYS[d]):('όλη την '+DAYS[d]);
  var rows=others.map(function(x){
    var conf=hhConflicts(x, foods), hasPlan=x.weekPlan&&x.weekPlan[d]&&x.weekPlan[d].length;
    var slotMissing=hasPlan&&mode==='meal'&&hhMatchSlot(srcMeals,mi,x.weekPlan[d])<0;
    var note=!hasPlan?'<div style="font-size:12px;color:#c0392b">Δεν έχει ακόμη πλάνο — φτιάξε πρώτα το δικό του.</div>'
      :slotMissing?'<div style="font-size:12px;color:#c0392b">Δεν έχει γεύμα «'+esc(srcMeals[mi].name)+'» εκείνη τη μέρα.</div>'
      :conf.length?'<div style="font-size:12px;color:#e08a00">⚠️ Δεν τρώει: '+esc(conf.join(', '))+'</div>':'';
    var ok=hasPlan&&!slotMissing;
    return '<label style="display:flex;gap:10px;align-items:flex-start;padding:8px 0;border-bottom:1px solid #eef4f2;cursor:'+(ok?'pointer':'default')+'">'
      +'<input type="checkbox" class="hh-apply-cb" value="'+esc(x.id)+'"'+(ok&&!conf.length?' checked':'')+(ok?'':' disabled')+' style="margin-top:3px">'
      +'<div><div style="font-weight:600">'+esc(x.name||'—')+'</div>'+note+'</div></label>';
  }).join('');
  var ov=document.getElementById('hh-apply-overlay'); if(ov) ov.remove();
  ov=document.createElement('div');
  ov.id='hh-apply-overlay';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:100000;display:flex;align-items:center;justify-content:center;padding:18px';
  ov.onclick=function(e){ if(e.target===ov) ov.remove(); };
  ov.innerHTML='<div style="background:var(--card-bg,#fff);border-radius:16px;max-width:440px;width:100%;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.25);max-height:90vh;overflow-y:auto">'
    +'<div style="font-size:17px;font-weight:700;color:#014545;margin-bottom:4px">↔️ Εφαρμογή σε μέλη νοικοκυριού</div>'
    +'<div style="font-size:13px;color:#5a8a82;margin-bottom:10px">Αντιγράφει '+esc(what)+' με <b>τα ίδια τρόφιμα</b> και ποσότητες προσαρμοσμένες στον καθένα. Μετά τα πλάνα μένουν ανεξάρτητα.</div>'
    +rows
    +(mode==='meal'?'<label style="display:flex;gap:8px;align-items:center;font-size:12px;margin-top:10px;cursor:pointer"><input type="checkbox" id="hh-apply-week"> Και στις άλλες ημέρες, όπου το «'+esc(srcMeals[mi].name)+'» είναι κοινό;</label>'
      +'<div style="font-size:12px;color:#9fb5b0;margin:2px 0 0 22px">Αντιγράφει το «'+esc(srcMeals[mi].name)+'» κάθε ημέρας του/της '+esc(hhFirstName(c))+' στην ίδια ημέρα των άλλων. Όπου υπάρχει τρόφιμο που κάποιος δεν τρώει, εκείνη η ημέρα παραλείπεται γι\' αυτόν.</div>':'')
    +'<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px">'
    +'<button class="btn" onclick="document.getElementById(\'hh-apply-overlay\').remove()">Άκυρο</button>'
    +'<button class="btn" style="background:#025857;color:#fff;border:1px solid #025857" onclick="confirmHouseholdApply(\''+mode+'\','+d+','+(mi==null?-1:mi)+')">Εφαρμογή</button></div></div>';
  document.body.appendChild(ov);
}

function confirmHouseholdApply(mode, d, mi){
  var c=getC(); if(!c) return;
  var ids=[].slice.call(document.querySelectorAll('.hh-apply-cb:checked')).map(function(cb){ return cb.value; });
  var weekEl=document.getElementById('hh-apply-week'), wholeWeek=!!(weekEl&&weekEl.checked);
  var ov=document.getElementById('hh-apply-overlay'); if(ov) ov.remove();
  if(!ids.length){ showErrorToast('Δεν επιλέχθηκε κανένα μέλος.'); return; }
  var targets=ids.map(function(id){ return clients.find(function(x){ return x.id===id; }); }).filter(Boolean);
  var before={}; targets.forEach(function(x){ before[x.id]=deepClone(x.weekPlan); });
  var srcBefore=deepClone(c.weekPlan);
  var days=(mode==='meal'&&wholeWeek)?[0,1,2,3,4,5,6]:[d];
  var done=0, skipped=[];
  days.forEach(function(dd){
    var src=c.weekPlan[dd]||[];
    var idxs=mode==='day'?src.map(function(_,i){ return i; }):(dd===d?[mi]:(function(){ var j=hhMatchSlot(c.weekPlan[d],mi,src); return j>=0?[j]:[]; })());
    idxs.forEach(function(si){
      var sm=src[si]; if(!sm||!sm.foods||!sm.foods.length) return;
      var key=sm.hhKey||('k'+Date.now().toString(36)+Math.random().toString(36).slice(2,7));
      var applied=false;
      targets.forEach(function(x){
        var dm=x.weekPlan&&x.weekPlan[dd]; if(!dm||!dm.length){ skipped.push(hhFirstName(x)+' ('+DAYS[dd]+')'); return; }
        var ti=hhMatchSlot(src,si,dm); if(ti<0){ skipped.push(hhFirstName(x)+' ('+DAYS[dd]+' '+sm.name+')'); return; }
        // Στις υπόλοιπες ημέρες (όχι αυτή που είδε στο παράθυρο) ποτέ σιωπηλή αντιγραφή τροφίμου που δεν τρώει.
        if(dd!==d){ var cf=hhConflicts(x, sm.foods); if(cf.length){ skipped.push(hhFirstName(x)+' ('+DAYS[dd]+': '+cf.join(', ')+')'); return; } }
        dm[ti]=hhScaledMeal(sm, dm[ti], hhRatio(c,sm,x,dm[ti],dd), key);
        applied=true; done++;
      });
      if(applied) sm.hhKey=key;
    });
  });
  if(!done){ showErrorToast('Δεν εφαρμόστηκε πουθενά.'+(skipped.length?'\nΧωρίς αντίστοιχο γεύμα: '+skipped.join(', '):'')); return; }
  save();
  renderWeekTable();
  hhShowUndoToast(c.id, srcBefore, before, done, targets, skipped);
}

function hhShowUndoToast(srcId, srcBefore, before, done, targets, skipped){
  var t=document.getElementById('hh-undo-toast'); if(t) t.remove();
  t=document.createElement('div');
  t.id='hh-undo-toast';
  t.style.cssText='position:fixed;bottom:20px;right:20px;background:#025857;color:#fff;padding:10px 10px 10px 16px;border-radius:8px;font-size:12px;z-index:10000;box-shadow:0 2px 8px rgba(0,0,0,.25);display:flex;align-items:center;gap:12px;max-width:380px';
  t.innerHTML='<span>✓ Εφαρμόστηκε σε '+esc(targets.map(hhFirstName).join(', '))+' ('+done+(done===1?' γεύμα':' γεύματα')+')'
    +(skipped.length?'<br><span style="opacity:.85">Παραλείφθηκαν: '+esc(skipped.join(', '))+'</span>':'')
    +'<br><span style="opacity:.85">Αν θες, πάτα ⚖️ στο πλάνο τους για ακριβή στόχους.</span></span>'
    +'<button style="background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:6px;padding:4px 10px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0">↩ Αναίρεση</button>';
  document.body.appendChild(t);
  var timer=setTimeout(function(){ t.remove(); },10000);
  t.querySelector('button').onclick=function(){
    clearTimeout(timer);
    Object.keys(before).forEach(function(id){ var x=clients.find(function(y){ return y.id===id; }); if(x) x.weekPlan=before[id]; });
    var s=clients.find(function(y){ return y.id===srcId; }); if(s) s.weekPlan=srcBefore;
    save(); renderWeekTable(); t.remove();
    dietoToast('↩ Η εφαρμογή αναιρέθηκε');
  };
}

// «Όχι πια κοινό»: σβήνει τη σήμανση από όλα τα αντίγραφα (τα τρόφιμα δεν αλλάζουν).
function hhUnshareMeal(d, mi){
  var c=getC(); var m=c&&c.weekPlan[d]&&c.weekPlan[d][mi]; if(!m||!m.hhKey) return;
  var key=m.hhKey;
  hhMembers(c).concat([c]).forEach(function(x){
    (x.weekPlan&&x.weekPlan[d]||[]).forEach(function(mm){ if(mm&&mm.hhKey===key) delete mm.hhKey; });
  });
  save(); renderWeekTable();
  dietoToast('Το γεύμα δεν είναι πια κοινό (τα τρόφιμα έμειναν ίδια)');
}
// Κοινό = το ίδιο κλειδί υπάρχει ΤΗΝ ΙΔΙΑ ΗΜΕΡΑ και σε άλλο μέλος. Η «Αντιγραφή σε άλλες ημέρες»,
// η «Ανταλλαγή ημέρας» και το σύρσιμο γεύματος αντιγράφουν/μετακινούν και το hhKey· χωρίς τον
// έλεγχο ημέρας, ένα γεύμα που οι άλλοι τρώνε Δευτέρα θα έδειχνε «Κοινό» και την Παρασκευή.
function hhIsShared(c, meal, d){
  if(!meal||!meal.hhKey||!c||!c.householdId) return false;
  return hhOthers(c).some(function(x){
    return (x.weekPlan&&x.weekPlan[d]||[]).some(function(mm){ return mm&&mm.hhKey===meal.hhKey; });
  });
}

// ── ⚠️ Απόκλιση κοινού γεύματος ─────────────────────────────────────────────────────────
// Ένα κοινό γεύμα (ίδιο hhKey, ίδια ημέρα) «αποκλίνει» όταν μετά την κοινή χρήση άλλαξαν τα
// ΤΡΟΦΙΜΑ σε κάποιο μέλος (π.χ. ρύζι → πατάτα). Τα γραμμάρια διαφέρουν εξ ορισμού (κλίμακα) — δεν
// μετράνε. Τότε το link κουζίνας θα έλεγε «μαγειρέψτε συνολικά» και τα δύο: θέλει απόφαση.

// Τα ίδια-κλειδιού γεύματα των ΑΛΛΩΝ μελών την ίδια ημέρα: [{x, mi, meal}].
function hhSharedPeers(c, meal, d){
  if(!meal||!meal.hhKey||!c||!c.householdId) return [];
  var out=[];
  hhOthers(c).forEach(function(x){
    var dm=x.weekPlan&&x.weekPlan[d]||[];
    for(var i=0;i<dm.length;i++){ if(dm[i]&&dm[i].hhKey===meal.hhKey){ out.push({x:x, mi:i, meal:dm[i]}); break; } }
  });
  return out;
}
// null = όχι κοινό· [] = κοινό και ίδιο· [{id,who,mi,only,miss}] = διαφέρει (only: μόνο εδώ, miss: μόνο στον άλλον).
function hhSharedDrift(c, meal, d){
  var peers=hhSharedPeers(c, meal, d);
  if(!peers.length) return null;
  var mine=_hhMealNames(meal), out=[];
  peers.forEach(function(p){
    var theirs=_hhMealNames(p.meal);
    var only=mine.filter(function(n){ return theirs.indexOf(n)<0; });
    var miss=theirs.filter(function(n){ return mine.indexOf(n)<0; });
    if(only.length||miss.length) out.push({id:p.x.id, who:hhFirstName(p.x), mi:p.mi, only:only, miss:miss});
  });
  return out;
}
function hhDriftTitle(drift){
  return 'Κοινό γεύμα που δεν έχει πια τα ίδια τρόφιμα — ' + drift.map(function(r){
    return r.who+': '+[r.only.length?('δεν έχει '+r.only.join(', ')):'', r.miss.length?('έχει '+r.miss.join(', ')):''].filter(Boolean).join(' · ');
  }).join(' | ');
}
// Όλα τα κοινά γεύματα του σπιτιού που αποκλίνουν, ένα ανά (ημέρα, κλειδί).
function hhDriftList(c){
  var out=[], seen={};
  hhMembers(c).forEach(function(x){
    for(var d=0; d<7; d++){
      (x.weekPlan&&x.weekPlan[d]||[]).forEach(function(meal){
        if(!meal||!meal.hhKey||seen[d+'|'+meal.hhKey]) return;
        var dr=hhSharedDrift(x, meal, d);
        if(dr&&dr.length){ seen[d+'|'+meal.hhKey]=1; out.push({d:d, slot:meal.name||'', who:hhFirstName(x)}); }
      });
    }
  });
  return out;
}

// «🔄 Κάνε τους άλλους ίδιους με αυτό»: τα κοινά-κλειδιού γεύματα των άλλων εκείνη την ημέρα παίρνουν
// τα τρόφιμα ΑΥΤΟΥ του γεύματος, κλιμακωμένα στον καθένα (όπως η «Εφαρμογή σε…»). Με αναίρεση.
function hhRealignMeal(d, mi){
  var c=getC(); var sm=c&&c.weekPlan&&c.weekPlan[d]&&c.weekPlan[d][mi];
  if(!sm||!sm.hhKey) return;
  var drift=hhSharedDrift(c, sm, d)||[];
  if(!drift.length){ dietoToast('Το γεύμα είναι ήδη ίδιο σε όλους'); return; }
  var ok=[], skipped=[];
  drift.forEach(function(r){
    var x=clients.find(function(y){ return y.id===r.id; }); if(!x) return;
    var cf=hhConflicts(x, sm.foods);
    if(cf.length) skipped.push(r.who+' (δεν τρώει: '+cf.join(', ')+')'); else ok.push({x:x, mi:r.mi});
  });
  if(!ok.length){ showErrorToast('Δεν γίνεται ευθυγράμμιση: '+skipped.join(', ')); return; }
  var msg='Το «'+(sm.name||'γεύμα')+'» της '+DAYS[d]+' του/της '+ok.map(function(o){ return hhFirstName(o.x); }).join(', ')
    +' θα πάρει τα τρόφιμα του/της '+hhFirstName(c)+' ('+_hhMealNames(sm).join(', ')+'), με ποσότητες προσαρμοσμένες στον καθένα.'
    +(skipped.length?'\n\nΠαραλείπεται: '+skipped.join(', '):'');
  showConfirmDialog(msg, function(){
    var before={}, targets=[];
    ok.forEach(function(o){ before[o.x.id]=deepClone(o.x.weekPlan); targets.push(o.x); });
    var srcBefore=deepClone(c.weekPlan);
    ok.forEach(function(o){
      var dm=o.x.weekPlan[d];
      dm[o.mi]=hhScaledMeal(sm, dm[o.mi], hhRatio(c,sm,o.x,dm[o.mi],d), sm.hhKey);
    });
    save();
    if(document.getElementById('week-con')&&typeof renderWeekTable==='function') renderWeekTable();
    hhShowUndoToast(c.id, srcBefore, before, ok.length, targets, skipped);
  }, {title:'🔄 Ευθυγράμμιση κοινού γεύματος', okLabel:'Ευθυγράμμιση'});
}

// ── ❓ Αλλαγή τροφίμου σε κοινό γεύμα → ερώτηση ────────────────────────────────────────
// Τα τρόφιμα αλλάζουν από πολλά σημεία (επιλογή, διαγραφή, σύρσιμο, εναλλακτικές, βιβλιοθήκη…),
// όλα όμως τελειώνουν σε renderWeekTable(). Εκεί κρατάμε την «υπογραφή» (σύνολο τροφίμων) κάθε
// κοινού γεύματος του ανοιχτού πελάτη· αν ΕΝΑ κοινό γεύμα άλλαξε τρόφιμα ενώ πριν ήταν ίδιο με των
// άλλων, ρωτάμε αν η αλλαγή πάει και σε αυτούς. Μόνο γραμμάρια = καμία ερώτηση (η μερίδα είναι ατομική).
// Μαζικές αλλαγές (αναδημιουργία, αποκλεισμοί, Μεσογειακή) αλλάζουν πολλά μαζί → καμία ερώτηση,
// απλώς γίνονται «⚠️ διαφέρει».
var _hhSigCache={};   // clientId → {'d|hhKey': {sig, kcal}}
function _hhSig(meal){ return _hhMealNames(meal).slice().sort().join('|'); }

function hhAfterWeekRender(c){
  if(!c||!c.householdId||!c.weekPlan) return;
  if(!hhOthers(c).length){ delete _hhSigCache[c.id]; return; }
  var prev=_hhSigCache[c.id], now={}, changed=[];
  for(var d=0; d<7; d++){
    (c.weekPlan[d]||[]).forEach(function(meal, mi){
      if(!meal||!meal.hhKey) return;
      var k=d+'|'+meal.hhKey; if(k in now) return;
      var peers=hhSharedPeers(c, meal, d); if(!peers.length) return;
      var e={sig:_hhSig(meal), kcal:hhMealKcal(meal)};
      now[k]=e;
      var p=prev&&prev[k];
      if(p && p.sig!==e.sig){
        var inSync=peers.filter(function(q){ return _hhSig(q.meal)===p.sig; });
        if(inSync.length) changed.push({d:d, mi:mi, key:meal.hhKey, old:p, peers:inSync});
      }
    });
  }
  _hhSigCache[c.id]=now;
  if(changed.length===1 && !document.getElementById('hh-edit-overlay')){
    var ch=changed[0], cid=c.id;
    setTimeout(function(){ openHouseholdEditPrompt(cid, ch); }, 0);
  }
}

// Τα τρόφιμα του γεύματος του άλλου μετά την αλλαγή: ίδια σειρά με το δικό μας γεύμα· όσα είχε ήδη
// κρατούν τα ΔΙΚΑ του γραμμάρια (π.χ. μετά από ⚖️), τα καινούρια μπαίνουν κλιμακωμένα με r.
function _hhEditedFoods(meal, peerMeal, r){
  var have={};
  (peerMeal.foods||[]).forEach(function(f){ if(f&&f.n&&!(f.n in have)) have[f.n]=f; });
  return (meal.foods||[]).map(function(f){
    if(f.n in have) return deepClone(have[f.n]);
    var o=deepClone(f); if(f.n!==FREE_MEAL_MARKER) o.g=scaledG(f.n,f.g,r); return o;
  });
}
var _hhEditCtx=null;
function openHouseholdEditPrompt(cid, ch){
  var c=getC(); if(!c||c.id!==cid) return;
  var meal=c.weekPlan[ch.d]&&c.weekPlan[ch.d][ch.mi];
  if(!meal||meal.hhKey!==ch.key) return;
  var nowNames=_hhMealNames(meal), oldNames=ch.old.sig?ch.old.sig.split('|'):[];
  var added=nowNames.filter(function(n){ return oldNames.indexOf(n)<0; });
  var removed=oldNames.filter(function(n){ return nowNames.indexOf(n)<0; });
  var chTxt=(added.length===1&&removed.length===1)
    ?(_hhShort(removed[0])+' → '+_hhShort(added[0]))
    :[added.length?('προστέθηκε '+added.map(_hhShort).join(', ')):'', removed.length?('αφαιρέθηκε '+removed.map(_hhShort).join(', ')):''].filter(Boolean).join(' · ');
  var addedFoods=(meal.foods||[]).filter(function(f){ return added.indexOf(f.n)>=0; });
  var rows=[];
  ch.peers.forEach(function(p){
    var x=clients.find(function(y){ return y.id===p.x.id; }); if(!x) return;
    var pm=x.weekPlan&&x.weekPlan[ch.d]&&x.weekPlan[ch.d][p.mi]; if(!pm||pm.hhKey!==ch.key) return;
    var pk=hhMealKcal(pm), r=(pk>0&&ch.old.kcal>0)?Math.max(0.4,Math.min(2.5,pk/ch.old.kcal)):1;
    rows.push({x:x, mi:p.mi, r:r, conf:hhConflicts(x, addedFoods),
      preview:addedFoods.map(function(f){ return _hhShort(f.n)+' '+Math.round(scaledG(f.n,f.g,r))+' γρ.'; }).join(', ')});
  });
  if(!rows.length) return;
  _hhEditCtx={cid:cid, d:ch.d, mi:ch.mi, key:ch.key, rows:rows};
  var who=[hhFirstName(c)].concat(rows.map(function(o){ return hhFirstName(o.x); })).join(', ');
  var list=rows.map(function(o,i){
    var note=o.conf.length?'<span style="display:block;font-size:12px;color:#b36b00">⚠️ Δεν τρώει: '+esc(o.conf.join(', '))+'</span>'
      :'<span style="display:block;font-size:12px;color:#5a8a82">'+(o.preview?esc(o.preview)+' (στη δική του/της μερίδα)':'Τα υπόλοιπα τρόφιμα μένουν με τις δικές του/της ποσότητες')+'</span>';
    return '<label style="display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-bottom:1px solid #eef4f2;cursor:pointer">'
      +'<input type="checkbox" class="hh-edit-cb" value="'+i+'"'+(o.conf.length?'':' checked')+' style="margin-top:3px">'
      +'<span><b>'+esc(o.x.name||'—')+'</b>'+note+'</span></label>';
  }).join('');
  var ov=document.createElement('div');
  ov.id='hh-edit-overlay';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:100000;display:flex;align-items:center;justify-content:center;padding:18px';
  ov.onclick=function(e){ if(e.target===ov) hhEditOnlyHere(); };
  ov.onkeydown=function(e){ if(e.key==='Escape') hhEditOnlyHere(); };
  ov.innerHTML='<div role="dialog" aria-modal="true" aria-label="Κοινό γεύμα" style="background:var(--card-bg,#fff);border-radius:16px;max-width:460px;width:100%;padding:22px;box-shadow:0 10px 40px rgba(0,0,0,.25);max-height:90vh;overflow-y:auto">'
    +'<div style="font-size:17px;font-weight:700;color:#014545;margin-bottom:6px">🏠 Αυτό το γεύμα είναι κοινό</div>'
    +'<div style="font-size:14px;color:#3d5c57;line-height:1.45;margin-bottom:8px">Το «'+esc(meal.name||'γεύμα')+'» της '+esc(DAYS[ch.d])+' το τρώνε μαζί <b>'+esc(who)+'</b>. Η αλλαγή <b>'+esc(chTxt)+'</b> να γίνει και στους άλλους;</div>'
    +'<div style="border-top:1px solid #eef4f2">'+list+'</div>'
    +'<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px">'
    +'<button type="button" class="btn" id="hh-edit-only" onclick="hhEditOnlyHere()">Μόνο '+(c.sex==='F'?'στην ':'στον ')+esc(hhFirstName(c))+'</button>'
    +'<button type="button" class="btn" id="hh-edit-apply" style="background:#025857;color:#fff;border:1px solid #025857" onclick="hhEditApply()">Και στους επιλεγμένους</button></div></div>';
  document.body.appendChild(ov);
  var b=document.getElementById('hh-edit-apply'); if(b) b.focus();
}
// «Μόνο εδώ» / ✕ / Esc: η αλλαγή μένει μόνο σε αυτόν → το γεύμα γίνεται «⚠️ διαφέρει».
function hhEditOnlyHere(){
  var ov=document.getElementById('hh-edit-overlay'); if(ov) ov.remove();
  _hhEditCtx=null;
  if(document.getElementById('week-con')&&typeof renderWeekTable==='function') renderWeekTable();
}
function hhEditApply(){
  var ctx=_hhEditCtx, ov=document.getElementById('hh-edit-overlay');
  var picked=[].slice.call(document.querySelectorAll('.hh-edit-cb:checked')).map(function(cb){ return ctx&&ctx.rows[+cb.value]; }).filter(Boolean);
  if(ov) ov.remove();
  _hhEditCtx=null;
  var c=getC();
  if(!ctx||!c||c.id!==ctx.cid) return;
  var meal=c.weekPlan[ctx.d]&&c.weekPlan[ctx.d][ctx.mi];
  if(!meal||!picked.length){ hhEditOnlyHere(); return; }
  var before={}, targets=[];
  picked.forEach(function(o){ before[o.x.id]=deepClone(o.x.weekPlan); targets.push(o.x); });
  picked.forEach(function(o){
    var dm=o.x.weekPlan[ctx.d], pm=dm&&dm[ctx.mi];
    if(!pm||pm.hhKey!==ctx.key) return;
    var m=deepClone(pm);
    m.foods=_hhEditedFoods(meal, pm, o.r);
    if(meal.dishLabels&&meal.dishLabels.length) m.dishLabels=deepClone(meal.dishLabels); else delete m.dishLabels;
    dm[ctx.mi]=m;
  });
  save();
  if(document.getElementById('week-con')&&typeof renderWeekTable==='function') renderWeekTable();
  hhShowUndoToast(c.id, deepClone(c.weekPlan), before, picked.length, targets, []);
}

// ── 📅 Εβδομάδα νοικοκυριού ─────────────────────────────────────────────────────────────
// Μία οθόνη: ημέρες × μέλη, κάθε γεύμα χρωματισμένο (κοινό / κοινό που διαφέρει / ατομικό).
// Μόνο προβολή — κλικ σε γεύμα ανοίγει το πλάνο εκείνου του μέλους.
function _hhShort(n){ return String(n||'').replace(/\s*\([^)]*\)\s*/g,' ').replace(/\s+/g,' ').trim(); }

function buildHouseholdWeekHtml(c){
  var members=hhMembers(c);
  var st={ok:'background:#E2EEE5;border-color:#9cc9bd;color:#014545', drift:'background:#fff4e5;border-color:#f0b862;color:#6b3f00', solo:'background:var(--panel-bg,#f6f8f7);border-color:var(--border-light,#dde7e4);color:var(--text-strong,#29403c)'};
  var counts={}; members.forEach(function(x){ counts[x.id]={sh:0, dr:0, solo:0}; });
  var nDriftTotal=hhDriftList(c).length;
  var body='';
  for(var d=0; d<7; d++){
    // αρίθμηση κοινών γευμάτων ανά ημέρα (Κ1, Κ2…) για να φαίνεται ποιο ταιριάζει με ποιο
    var keyNo={}, nk=0;
    members.forEach(function(x){
      (x.weekPlan&&x.weekPlan[d]||[]).forEach(function(meal){
        if(meal&&meal.hhKey&&!(meal.hhKey in keyNo)&&hhSharedPeers(x,meal,d).length) keyNo[meal.hhKey]=++nk;
      });
    });
    var cells=members.map(function(x){
      var h='';
      (x.weekPlan&&x.weekPlan[d]||[]).forEach(function(meal){
        if(!meal) return;
        var names=_hhMealNames(meal); if(!names.length) return;
        var drift=hhSharedDrift(x, meal, d), kind=drift===null?'solo':(drift.length?'drift':'ok');
        counts[x.id][kind==='ok'?'sh':kind==='drift'?'dr':'solo']++;
        var tag=kind==='solo'?'':'<span style="font-weight:700;font-size:11px;margin-left:4px">'+(kind==='drift'?'⚠️ ':'🏠 ')+'Κ'+keyNo[meal.hhKey]+'</span>';
        var title=kind==='drift'?hhDriftTitle(drift):kind==='ok'?'Κοινό γεύμα — ίδια τρόφιμα με '+hhSharedPeers(x,meal,d).map(function(p){ return hhFirstName(p.x); }).join(', '):'Ατομικό γεύμα';
        h+='<div class="hhw-meal" data-kind="'+kind+'" title="'+esc(title)+'" onclick="hhWeekOpen(\''+escJsAttr(x.id)+'\')" style="cursor:pointer;border:1px solid;border-radius:8px;padding:5px 7px;margin-bottom:4px;font-size:12px;line-height:1.35;'+st[kind]+'">'
          +'<div style="display:flex;justify-content:space-between;gap:6px"><b>'+esc(meal.name||'—')+tag+'</b><span style="opacity:.7;white-space:nowrap">'+Math.round(hhMealKcal(meal))+' kcal</span></div>'
          +'<div style="opacity:.85">'+esc(names.map(_hhShort).join(', '))+'</div></div>';
      });
      if(!h) h='<div style="font-size:12px;color:#9fb5b0">'+(x.weekPlan&&Object.keys(x.weekPlan).length?'—':'Χωρίς πλάνο')+'</div>';
      return '<td style="vertical-align:top;padding:6px;border-top:1px solid var(--border-light,#e3ece9)">'+h+'</td>';
    }).join('');
    body+='<tr><th style="vertical-align:top;text-align:left;padding:8px 6px;font-size:13px;color:var(--text-strong,#014545);border-top:1px solid var(--border-light,#e3ece9);white-space:nowrap">'+DAYS[d]+(nk?'<div style="font-size:11px;font-weight:400;color:#5a8a82">'+nk+' κοινά</div>':'')+'</th>'+cells+'</tr>';
  }
  var head='<tr><th></th>'+members.map(function(x){
    var k=counts[x.id];
    return '<th style="text-align:left;padding:6px;min-width:190px">'
      +'<a href="#" onclick="event.preventDefault();hhWeekOpen(\''+escJsAttr(x.id)+'\')" style="color:var(--text-strong,#014545);font-size:14px">'+esc(hhFirstName(x))+'</a>'
      +(x.id===c.id?' <span style="font-size:11px;color:#9fb5b0;font-weight:400">(ανοιχτός)</span>':'')
      +'<div style="font-size:11px;font-weight:400;color:#5a8a82">'+k.sh+' κοινά'+(k.dr?' · <span style="color:#b36b00">'+k.dr+' διαφέρουν</span>':'')+' · '+k.solo+' ατομικά</div></th>';
  }).join('')+'</tr>';
  var legend='<div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px;margin-bottom:10px;align-items:center">'
    +'<span style="padding:2px 8px;border-radius:6px;border:1px solid;'+st.ok+'">🏠 Κοινό</span>'
    +'<span style="padding:2px 8px;border-radius:6px;border:1px solid;'+st.drift+'">⚠️ Κοινό — διαφέρει</span>'
    +'<span style="padding:2px 8px;border-radius:6px;border:1px solid;'+st.solo+'">Ατομικό</span>'
    +'<span style="color:#5a8a82">Κ1, Κ2… = ποιο γεύμα ταιριάζει με ποιο την ίδια μέρα · κλικ = άνοιγμα πλάνου</span></div>';
  var warn=nDriftTotal?'<div style="font-size:13px;margin-bottom:10px;padding:8px 10px;border-radius:8px;background:#fff4e5;color:#6b3f00">⚠️ '+nDriftTotal+(nDriftTotal===1?' κοινό γεύμα δεν έχει':' κοινά γεύματα δεν έχουν')+' πια τα ίδια τρόφιμα σε όλους. Άνοιξε το πλάνο και από το ⋮ του γεύματος: «🔄 Κάνε τους άλλους ίδιους» ή «✂️ Όχι πια κοινό».</div>':'';
  return legend+warn+'<div style="overflow-x:auto"><table class="hhw-table" style="border-collapse:collapse;width:100%">'+head+body+'</table></div>';
}
function openHouseholdWeek(){
  var c=getC(); if(!c||!hhOthers(c).length) return;
  var ov=document.getElementById('hh-week-overlay'); if(ov) ov.remove();
  var ko=document.getElementById('kitchen-overlay'); if(ko) ko.remove();
  ov=document.createElement('div');
  ov.id='hh-week-overlay';
  ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:100000;display:flex;align-items:center;justify-content:center;padding:18px';
  ov.onclick=function(e){ if(e.target===ov) ov.remove(); };
  ov.innerHTML='<div role="dialog" aria-label="Εβδομάδα νοικοκυριού" style="background:var(--card-bg,#fff);border-radius:16px;max-width:1180px;width:100%;padding:20px;box-shadow:0 10px 40px rgba(0,0,0,.25);max-height:92vh;overflow-y:auto">'
    +'<div style="display:flex;align-items:center;gap:10px;margin-bottom:8px"><span style="font-size:22px">📅</span><div style="font-size:18px;font-weight:700;color:var(--text-strong,#014545);flex:1">Εβδομάδα νοικοκυριού · '+esc(c.householdName||'Νοικοκυριό')+'</div>'
    +'<button class="btn" onclick="document.getElementById(\'hh-week-overlay\').remove()">Κλείσιμο</button></div>'
    +buildHouseholdWeekHtml(c)+'</div>';
  document.body.appendChild(ov);
}
function hhWeekOpen(id){
  var ov=document.getElementById('hh-week-overlay'); if(ov) ov.remove();
  if(typeof selectClient==='function') selectClient(id);
  if(typeof swTab==='function') swTab(2);
}

// ── 🔍 Αυτόματη εύρεση ίδιων γευμάτων ───────────────────────────────────────────────────
// Όταν τα πλάνα φτιάχτηκαν χωριστά (όχι με «Εφαρμογή σε…»), τα ίδια γεύματα δεν έχουν hhKey.
// Ίδιο = ίδια ημέρα, ίδια θέση (όνομα + σειρά, όπως hhMatchSlot), ίδιο ΣΥΝΟΛΟ τροφίμων· τα γραμμάρια
// μπορεί να διαφέρουν. «Σχεδόν ίδιο» = διαφέρουν το πολύ κατά 1 τρόφιμο σε κάθε πλευρά, με τα μισά
// τουλάχιστον κοινά. Η σήμανση βάζει ΜΟΝΟ hhKey — δεν αλλάζει ποτέ τρόφιμα ή γραμμάρια.
function _hhMealNames(meal){
  var out=[];
  (meal&&meal.foods||[]).forEach(function(f){ if(f&&f.n&&f.n!==FREE_MEAL_MARKER&&f.g>0&&out.indexOf(f.n)<0) out.push(f.n); });
  return out;
}
function _hhGrams(meal, n){
  var s=0; (meal.foods||[]).forEach(function(f){ if(f&&f.n===n&&f.g>0) s+=f.g; }); return Math.round(s);
}
function _hhAllSameKey(list){
  var k=list[0].meal.hhKey;
  return !!k && list.every(function(e){ return e.meal.hhKey===k; });
}
function _hhNear(a, b){
  var common=a.filter(function(n){ return b.indexOf(n)>=0; }).length;
  var ea=a.length-common, eb=b.length-common;
  return common>=1 && ea<=1 && eb<=1 && (ea+eb)>=1 && common*2>=Math.max(a.length,b.length);
}
function hhFindSameMeals(c){
  var res={exact:[], near:[]};
  var members=hhMembers(c).filter(function(x){ return x.weekPlan&&Object.keys(x.weekPlan).length; });
  if(members.length<2) return res;
  var mkRow=function(d, list, exact){
    var anchor=list[0].names;
    var common=anchor.filter(function(n){ return list.every(function(e){ return e.names.indexOf(n)>=0; }); });
    return {
      d:d, slot:list[0].meal.name||'', exact:exact,
      names:common,
      refs:list.map(function(e){
        return {id:e.x.id, mi:e.mi, who:hhFirstName(e.x),
          grams:common.map(function(n){ return _hhGrams(e.meal,n); }),
          extra:e.names.filter(function(n){ return common.indexOf(n)<0; }).map(function(n){ return {n:n, g:_hhGrams(e.meal,n)}; })};
      })
    };
  };
  for(var d=0; d<7; d++){
    var slots={}, sOrder=[];
    members.forEach(function(x){
      var cnt={};
      (x.weekPlan[d]||[]).forEach(function(meal, mi){
        if(!meal) return;
        var nm=meal.name||'', occ=cnt[nm]||0; cnt[nm]=occ+1;
        var names=_hhMealNames(meal); if(!names.length) return;
        var k=nm+'#'+occ;
        if(!slots[k]){ slots[k]=[]; sOrder.push(k); }
        slots[k].push({x:x, mi:mi, meal:meal, names:names, sig:names.slice().sort().join('|')});
      });
    });
    sOrder.forEach(function(k){
      var groups=[], bySig={};
      slots[k].forEach(function(e){
        if(!(e.sig in bySig)){ bySig[e.sig]=groups.length; groups.push([]); }
        groups[bySig[e.sig]].push(e);
      });
      groups.forEach(function(g){ if(g.length>=2 && !_hhAllSameKey(g)) res.exact.push(mkRow(d,g,true)); });
      for(var i=0;i<groups.length;i++) for(var j=i+1;j<groups.length;j++){
        var all=groups[i].concat(groups[j]);
        if(_hhNear(groups[i][0].names, groups[j][0].names) && !_hhAllSameKey(all)) res.near.push(mkRow(d,all,false));
      }
    });
  }
  return res;
}
// Βάζει κοινό hhKey στα γεύματα κάθε σειράς. Επιστρέφει λίστα αναίρεσης [{id,d,mi,prev}].
// Αν δύο σειρές αγγίζουν το ίδιο γεύμα, ενώνονται σε ένα κλειδί (ποτέ μισό-κοινό πιάτο).
function hhMarkSameMeals(rows){
  var undo=[], touched={};   // "id|d|mi" → κλειδί που μπήκε σε αυτό το πέρασμα
  var mealOf=function(r){ var x=clients.find(function(y){ return y.id===r.id; }); return x&&x.weekPlan&&x.weekPlan[r.d]&&x.weekPlan[r.d][r.mi]; };
  rows.forEach(function(row){
    var refs=row.refs.map(function(r){ return {id:r.id, d:row.d, mi:r.mi}; }).filter(function(r){ return mealOf(r); });
    if(refs.length<2) return;
    var runKeys=[];
    refs.forEach(function(r){ var k=touched[r.id+'|'+r.d+'|'+r.mi]; if(k&&runKeys.indexOf(k)<0) runKeys.push(k); });
    var key=runKeys[0]||('k'+Date.now().toString(36)+Math.random().toString(36).slice(2,7));
    // ένωση: ό,τι πήρε άλλο κλειδί σε αυτό το πέρασμα και ανήκει σε αυτή τη σειρά → ίδιο κλειδί
    Object.keys(touched).forEach(function(t){
      if(runKeys.indexOf(touched[t])>0){ var p=t.split('|'), m=mealOf({id:p[0],d:+p[1],mi:+p[2]}); if(m){ m.hhKey=key; touched[t]=key; } }
    });
    refs.forEach(function(r){
      var t=r.id+'|'+r.d+'|'+r.mi, m=mealOf(r);
      if(!(t in touched)) undo.push({id:r.id, d:r.d, mi:r.mi, prev:m.hhKey});
      m.hhKey=key; touched[t]=key;
    });
  });
  return undo;
}
function hhUndoMarkSameMeals(undo){
  (undo||[]).forEach(function(u){
    var x=clients.find(function(y){ return y.id===u.id; }), m=x&&x.weekPlan&&x.weekPlan[u.d]&&x.weekPlan[u.d][u.mi];
    if(!m) return;
    if(u.prev) m.hhKey=u.prev; else delete m.hhKey;
  });
}

// Διαγραφή πελάτη (κάδος): κρατά το householdId του διαγραμμένου (αν γίνει ανάκτηση, ξαναμπαίνει),
// αλλά το link κουζίνας δεν πρέπει να τον δείχνει: ξαναδημοσιεύεται χωρίς αυτόν ή λήγει αν μένει
// ένα μόνο μέλος. Καλείται από deleteClient() και DeleteClientCommand.execute().
function hhAfterMemberRemoved(x){
  if(!x||!x.householdId) return;
  var rest=clients.filter(function(y){ return !y.deleted && y.householdId===x.householdId; });
  var tok=x.kitchenToken||(rest.filter(function(y){ return y.kitchenToken; })[0]||{}).kitchenToken;
  if(tok && typeof kitchenLinkAfterLeave==='function') kitchenLinkAfterLeave(tok, rest.length>=2?rest:[]);
}
