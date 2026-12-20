// js/client-editor/render-main.js
// renderMain() — the client editor's main-panel renderer (tab s1) — plus the
// blood-test tri-state indicator (BLOOD_TEST_STATUS_DEFS, cycleBloodTestStatus) and
// the quick-preset picker (QUICK_PRESETS, applyClientPreset) it draws. Extracted
// verbatim from js/app-part2.js (module split wave 31). renderMain stitches together
// buildDayTgtHtml / buildMetHtml / buildMacroDistributionHtml / buildInsightsPanelHtml /
// buildExcludeHtml / buildAppointmentsHtml / buildTrackerHtml / setupFormEventListeners
// — all now in sibling client-editor/*, plan-gen/*, appointments/* modules, resolved
// at call time. It is itself called from ~everywhere (11-undo-redo, app-part1,
// core/persistence, client-editor/*) at runtime. Loads last in the client-editor/
// group, after form-controls.js.

// ✅ Χειροκίνητο tri-state indicator: έχει στείλει ο πελάτης αιματολογικές εξετάσεις; Η δ/γείος το
// ορίζει η ίδια (πάτημα στο κουμπί κάνει κύκλο στις 3 καταστάσεις) — δεν υπάρχει αυτόματο upload/λήψη
// από τον πελάτη, είναι απλή υπενθύμιση/ένδειξη στην κάρτα του.
var BLOOD_TEST_STATUS_DEFS={
  // 2026-11-22: 'none' = η συνηθισμένη κατάσταση (δεν ζητήθηκαν) → ουδέτερο γκρι, όχι κόκκινο ❌ που
  // διαβαζόταν σαν σφάλμα. ⏳ = ζητήθηκαν και τα περιμένεις, ✅ = ήρθαν.
  none:{icon:'—',label:'Δεν ζητήθηκαν',bg:'rgba(255,255,255,0.6)',color:'#6b6b6b'},
  pending:{icon:'⏳',label:'Σε αναμονή',bg:'#fff8e1',color:'#8a6100'},
  sent:{icon:'✅',label:'Εστάλησαν',bg:'#e8f5e9',color:'var(--good)'}
};
// 🚫 Αποφυγές στη λωρίδα σύνοψης: ομαδοποίηση ανά κατηγορία τροφίμου όταν είναι 3+ από την ίδια
// («Όσπρια (13)» αντί για 13 ονόματα το ένα κάτω από το άλλο, που ψήλωνε όλη τη λωρίδα στα ~240px).
// Το πλήρες κείμενο μένει στο title (hover). Επιστρέφει {text, title}.
function headerExcludeSummary(list){
  list=(list||[]).filter(Boolean);
  if(!list.length) return {text:'—',title:''};
  var byCat={}, order=[];
  list.forEach(function(n){
    var cat=(typeof FOODS!=='undefined'&&FOODS[n]&&FOODS[n].cat)||'';
    var k=cat||('__'+n);
    if(!byCat[k]){ byCat[k]={cat:cat,items:[]}; order.push(k); }
    byCat[k].items.push(n);
  });
  var parts=[];
  order.forEach(function(k){
    var g=byCat[k];
    if(g.cat && g.items.length>=3) parts.push(g.cat+' ('+g.items.length+')');
    else g.items.forEach(function(n){ parts.push(n); });
  });
  var MAX=4, text=parts.slice(0,MAX).join(', ')+(parts.length>MAX?' +'+(parts.length-MAX)+' ακόμα':'');
  return {text:text, title:list.join(', ')};
}
function cycleBloodTestStatus(){
  var c=getC();if(!c)return;
  var order=['none','pending','sent'];
  var cur=order.indexOf(c.bloodTestStatus)>=0?c.bloodTestStatus:'none';
  c.bloodTestStatus=order[(order.indexOf(cur)+1)%order.length];
  save();
  renderMain();
}

// Συνδυασμοί activity/dietType/macro-split που επαναλαμβάνονται συχνά ανά τύπο πελάτη —
// βλ. applyClientPreset(). Οι τιμές macro% ταιριάζουν με τα όρια των πεδίων στο tab «Στοιχεία».
var QUICK_PRESETS=[
  {key:'martial',icon:'🥋',label:'Πολεμικές τέχνες',activity:'active',dietType:'bodybuilding_clean',macroP:30,macroF:25,macroC:45},
  {key:'runner',icon:'🏃',label:'Δρομέας αντοχής',activity:'mod',dietType:'normal',macroP:20,macroF:20,macroC:60},
  {key:'loss',icon:'📉',label:'Απώλεια βάρους',activity:'light',dietType:'normal',macroP:35,macroF:30,macroC:35,goal:'loss'},
  {key:'preg',icon:'🤰',label:'Εγκυμοσύνη',activity:'sed',dietType:'normal',macroP:25,macroF:30,macroC:45,pregnant:true},
  {key:'custom',icon:'✏️',label:'Χωρίς preset',activity:null}
];
// Προσυμπληρώνει PAL/τύπο διατροφής/macro split από ένα QUICK_PRESETS — όλα τα πεδία μένουν
// επεξεργάσιμα μετά, η δ/γείος απλά δεν ξεκινάει από κενή φόρμα για τους συνηθισμένους τύπους.
function applyClientPreset(key){
  var c=getC();if(!c)return;
  var p=QUICK_PRESETS.filter(function(x){return x.key===key;})[0];
  if(!p)return;
  c.quickPreset=key;
  if(p.activity){
    c.activity=p.activity;
    c.activityFactor=0;
    c.dietType=p.dietType;
    c.macroP=p.macroP;
    c.macroF=p.macroF;
    c.macroC=p.macroC;
    // H3: πρωτεΐνη από το εύρος g/kg του αντίστοιχου preset
    c.macroPreset={martial:'martial',runner:'endurance',loss:'loss',preg:'balanced'}[key]||c.macroPreset||'balanced';
    c.protGkg=null; c.protGkgSrc='preset';
    if(p.pregnant)c.pregnant=true;
    // ✅ "Απώλεια βάρους" is literally named after its goal, but until now the preset only set
    // activity/dietType/macros — c.goalMain/c.goal (what the ΚΥΡΙΟΣ ΣΤΟΧΟΣ radio + validateClientData
    // actually check) stayed empty, so clicking it and hitting "Δημιουργία πλάνου" right away always
    // failed with "Παρακαλώ επιλέξτε στόχο". Only 'loss' gets this (the only preset whose own label
    // states an unambiguous calorie direction — martial/runner/preg are genuinely ambiguous either
    // way, so left for the dietitian to pick manually as before). Sets goal/goalMain directly instead
    // of calling applyGoalMacros(), which would also overwrite the macroP/F/C just set above via its
    // own smart-macro-default logic.
    if(p.goal){
      var goalDeltas={loss:-500,maintain:0,gain:300};
      c.goal=String(goalDeltas[p.goal]!==undefined?goalDeltas[p.goal]:0);
      c.goalMain=p.goal;
    }
  }
  save();
  renderMain();
}

// 📋 Ζωντανό «τι λείπει για δημιουργία πλάνου» — καθρέφτης του validateClientData(): κάθε
// υποχρεωτικό πεδίο γίνεται ✓ (πράσινο) ή ! (κόκκινο). Δείχνεται πάνω από το κουμπί «Δημιουργία
// πλάνου» στην s1. Δεν μπλοκάρει τίποτα — το κουμπί μένει πατήσιμο και το genPlanWithUndo()
// κρατά το ίδιο μήνυμα+scroll-σε-πεδίο αν όντως λείπει κάτι.
var GEN_CHK_ITEMS=[['name','Όνομα'],['sex','Φύλο'],['age','Ημ. γέννησης'],['weight','Βάρος'],['height','Ύψος'],['goal','Στόχος'],['activity','Δραστηριότητα'],['formula','Τύπος υπολογισμού']];
function buildGenChecklistHtml(c){
  if(!c || typeof validateClientData!=='function') return '';
  var errs=validateClientData(c);
  var miss=0;
  function chip(label,bad){
    if(bad) miss++;
    var col=bad?'#b3403f':'#2e7d32';
    return '<span style="font-size:12px;display:inline-flex;align-items:center;gap:5px;color:'+col+(bad?';font-weight:700':'')+'">'
      +'<span style="width:15px;height:15px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;color:#fff;background:'+col+'">'+(bad?'!':'✓')+'</span>'+esc(label)+'</span>';
  }
  var chips=GEN_CHK_ITEMS.map(function(it){ return chip(it[1], errs.some(function(e){return e.indexOf(it[0]+'_')===0;})); });
  if(errs.indexOf('bf_invalid')>-1)     chips.push(chip('% Λίπος',true));
  if(errs.indexOf('macros_invalid')>-1) chips.push(chip('Μακροθρεπτικά',true));
  // Όλα συμπληρωμένα → κρυφό (κρατά το id για το refreshGenChecklist): το «✓ Έτοιμο…» έπιανε μια γραμμή
  // και πάνω από το πλάνο, χωρίς να λέει κάτι χρήσιμο (2026-11-06, μελέτη ροής).
  if(!miss) return '<div id="gen-checklist" style="display:none"></div>';
  var head='<span style="font-size:12px;font-weight:800;color:#b3403f;margin-right:4px">Λείπουν '+miss+' για δημιουργία πλάνου:</span>';
  return '<div id="gen-checklist" style="display:flex;flex-wrap:wrap;gap:7px 14px;align-items:center;background:var(--panel-bg);border:1px solid var(--border-light);border-radius:8px;padding:9px 12px;margin-bottom:8px">'
    +head+chips.join('')+'</div>';
}
// Μερικό re-render μόνο του checklist (το πλήρες renderMain θα έκλεβε το cursor του πεδίου ονόματος).
function refreshGenChecklist(){
  var box=document.getElementById('gen-checklist');
  var c=(typeof getC==='function')?getC():null;
  if(!box||!c) return;
  var tmp=document.createElement('div');
  tmp.innerHTML=buildGenChecklistHtml(c);
  var fresh=tmp.firstChild;
  if(fresh) box.replaceWith(fresh);
}

// 🏷 Κεφαλίδα πελάτη σε μία γραμμή chips (2026-11-22) — αντικαθιστά τη λωρίδα των 7 καρτών των Στοιχείων.
// Κρατάει τα ίδια ids (header-measures/-goal/-sport/-diet/-exclude/-bloodtest/-allergy-wrap) ώστε
// οι ζωντανές ενημερώσεις (form-controls.js, exclusions.js refreshAllergyUI) να δουλεύουν όπως πριν.
function missingDataChipsHtml(c){
  var w=(typeof missingDataWarnings==='function')?missingDataWarnings(c):[];
  return w.map(function(x){ return '<span class="cchip warn cchip-missing" data-missing="'+x.key+'" title="'+esc(x.msg)+'">⚠️ '+esc(x.short)+'</span>'; }).join('');
}
function clientChipsHtml(c){
  function chip(inner,cls,attrs){ return '<span class="cchip'+(cls?' '+cls:'')+'"'+(attrs||'')+'>'+inner+'</span>'; }
  var out=[];
  var bmi=(c.weight&&c.height)?Math.round(c.weight/((c.height/100)*(c.height/100))*10)/10:null;
  // Re-review #4: ελλιπή στοιχεία (ηλικία/ύψος) — badge, όχι popup στη δημιουργία πλάνου
  out.push('<span id="header-missing" style="display:contents">'+missingDataChipsHtml(c)+'</span>');
  out.push(chip('⚖️ <span id="header-measures">'+(c.weight||'—')+'kg / '+(c.height||'—')+'cm'+(bmi?' (BMI: '+bmi+')':'')+'</span>'+((c.bf>0)?' · '+String(c.bf).replace('.',',')+'% λίπος':'')));
  var wl=(c.weightLog||[]).filter(function(e){ return e&&e.weight; });
  if(wl.length>=2){
    var d=Math.round((wl[wl.length-1].weight-wl[0].weight)*10)/10;
    if(d) out.push(chip((d<0?'▼ ':'▲ ')+String(Math.abs(d)).replace('.',',')+' kg από την αρχή', (d<0)===(c.goalMain!=='gain')?'good':'warn'));
  }
  var goalTxt=c.goalMain?({loss:'Απώλεια βάρους',maintain:'Διατήρηση',gain:'Αύξηση μάζας',running:'Δρομείς'}[c.goalMain]||c.goalMain):'χωρίς στόχο';
  var kcal=null; try{ if(typeof calcTDEE==='function'){ var t=calcTDEE(c); kcal=t&&!t.incomplete&&t.target?Math.round(t.target):null; } }catch(e){}
  out.push(chip('🎯 <span id="header-goal">'+esc(goalTxt)+(c.goal&&parseInt(c.goal)?' ('+(parseInt(c.goal)>=0?'+':'')+parseInt(c.goal)+')':'')+'</span>'+(kcal?' · '+kcal+' kcal':''), c.goalMain?'':'warn'));
  if(c.sport && SPORT_PROFILES[c.sport]) out.push(chip('🏅 <span id="header-sport">'+esc(SPORT_PROFILES[c.sport].name)+'</span>'));
  var dietLbl=({vegetarian:'Χορτοφαγική',vegan:'Vegan',keto:'Κετογονική',orthodox_fasting:'Ορθόδοξη Νηστεία',intermittent_fasting:'Διαλείπουσα Νηστεία',bodybuilding_clean:'Bodybuilding Clean',kids_10_14:'Παιδιά 10-14',mediterranean:'🫒 Μεσογειακή'})[c.dietType];
  if(dietLbl) out.push(chip('🥗 <span id="header-diet">'+esc(dietLbl)+'</span>'));
  var hx=headerExcludeSummary(c.foodExclude);
  if(hx.title) out.push(chip('🚫 <span id="header-exclude">'+esc(hx.text)+'</span>','',' title="'+esc(hx.title)+'"'));
  out.push('<span id="header-allergy-wrap" class="cchip-allergy">'+((typeof allergyHeaderBoxHtml==='function')?allergyHeaderBoxHtml(c):'')+'</span>');
  var bt=BLOOD_TEST_STATUS_DEFS[c.bloodTestStatus]||BLOOD_TEST_STATUS_DEFS.none;
  out.push('<button type="button" class="cchip cchip-btn'+(c.bloodTestStatus==='pending'?' warn':(c.bloodTestStatus==='sent'?' good':''))+'" onclick="cycleBloodTestStatus()" title="Αιματολογικές εξετάσεις — πάτα για αλλαγή κατάστασης">🩸 Αιματολογικές: <span id="header-bloodtest">'+bt.icon+' '+bt.label+'</span></button>');
  if(c.shareToken && window.Cloud && typeof window.Cloud.checkinsFor==='function' && typeof ckRowsByDate==='function'){
    var rows=window.Cloud.checkinsFor(c);
    if(rows.length){
      var by=ckRowsByDate(rows), sc=ckWeekScore(by,0), st=ckStreak(by);
      if(sc!=null) out.push(chip('📶 Τήρηση '+sc+'%'+(st?' · σερί '+st:''), sc<45?'warn':''));
    }
  }
  // 📵/⏸ Χρήση του link (linkUsage, js/client-list/lifecycle.js) — για συζήτηση στο ραντεβού.
  var lu=(typeof linkUsage==='function')?linkUsage(c):null;
  if(lu && lu.state==='never') out.push(chip('📵 Δεν ξεκίνησε το link','warn',' title="Κανένα ✅ από την αποστολή του πρώτου πλάνου, πριν '+lu.days+' ημέρες"'));
  else if(lu && lu.state==='stopped') out.push(chip('⏸ Link: σταμάτησε πριν '+lu.days+' ημ.','warn',' title="Τελευταίο ✅ πριν '+lu.days+' ημέρες"'));
  if(window.Cloud && window.Cloud.isStale && window.Cloud.isStale(c)) out.push('<button type="button" class="cchip cchip-btn warn" onclick="swTab(2);openPublishModal()" title="Το πλάνο άλλαξε μετά την αποστολή — ξαναστείλε για να ενημερωθεί ο σύνδεσμος">🔗 Σύνδεσμος: παλιό πλάνο</button>');
  return '<div id="client-chips" class="client-chips">'+out.join('')+'</div>';
}

// 📈 Παρακολούθηση κάτω από την Επισκόπηση — ανοιχτή/κλειστή, θυμάται ανά browser (προεπιλογή ανοιχτή).
// 2026-11-24: προεπιλογή ΚΛΕΙΣΤΗ — η Επισκόπηση έχει πλέον δική της γρήγορη καταχώρηση· swTab(TAB_APPOINTMENTS) την ανοίγει.
function ovApptOpen(){ try{ return localStorage.getItem('fyh_ov_appt_open')==='1'; }catch(e){ return false; } }
function ovApptRemember(open){ try{ localStorage.setItem('fyh_ov_appt_open',open?'1':'0'); }catch(e){} }
function renderMain(){
  var c=getC();if(!c)return;
  // ⚠️ Έλεγχος αν άλλαξαν οι στόχοι ημέρας → κίτρινο πλαίσιο στο πλάνο (calc/portion-optimizer.js)
  if(typeof poAutoSyncSchedule==='function')poAutoSyncSchedule();

  // DEFENSIVE: Ensure all required fields exist (migration safety)
  if(!c.metActivities) c.metActivities = [];
  if(!c.weekPlan) c.weekPlan = {};
  if(!c.dayTargets) c.dayTargets = [];
  if(!c.supps) c.supps = [];
  if(!c.suppExclude) c.suppExclude = [];
  if(!c.foodExclude) c.foodExclude = [];
  if(!c.trainDays) c.trainDays = [false, false, false, false, false, false, false];
  if(!c.trainHoursByDay) c.trainHoursByDay = [1, 1, 1, 1, 1, 1, 1];
  if(!c.savedPlans) c.savedPlans = [];  // Initialize saved plans for plan history
  if(c.pregnant===undefined) c.pregnant = false; // ✅ Εγκυμοσύνη: trimester υπολογίζεται από gestationalWeek, βλ. getPregTrimester()
  if(!c.bloodTestStatus) c.bloodTestStatus = 'none'; // ✅ Αιματολογικές εξετάσεις: 'none'|'pending'|'sent', βλ. cycleBloodTestStatus()

  var t=calcTDEE(c);
  // Calculate weekly average target from daily targets (for MET-based accuracy)
  var avgTarget=t.target;
  if(c.dayTargets&&c.dayTargets.length===7){
    var totalKcal=0;
    for(var di=0;di<7;di++){
      totalKcal+=(c.dayTargets[di].k||0);
    }
    avgTarget=Math.round(totalKcal/7);
  }
  var sOpts='<option value=""'+(c.sex?'':' selected')+' disabled>-- Επιλέξτε --</option><option value="M"'+(c.sex==='M'?' selected':'')+'>Άνδρας</option><option value="F"'+(c.sex==='F'?' selected':'')+'>Γυναίκα</option>';
  var aOpts='<option value="sed"'+(c.activity==='sed'?' selected':'')+'>Καθιστικός</option><option value="light"'+(c.activity==='light'?' selected':'')+'>Ελαφρά ενεργός (1-3x)</option><option value="mod"'+(c.activity==='mod'?' selected':'')+'>Μέτρια ενεργός (3-5x)</option><option value="active"'+(c.activity==='active'?' selected':'')+'>Έντονα ενεργός (6-7x)</option>';
  // ✅ NEW: Goal stored as numeric calorie adjustment (-500 to +500)
  var goalCalAdj = (typeof c.goal === 'string' && !isNaN(parseInt(c.goal))) ? parseInt(c.goal) : (c.goal==='loss'?-500:c.goal==='gain'?300:0);
  var gOpts='<option value="maintain"'+(c.goal==='maintain'?' selected':'')+'>➡️ Διατήρηση (TDEE ×1)</option>';

  // Initialize medical conditions if not exist
  if(!c.medConditions) c.medConditions = {};
  if(!c.shareToken) c.shareToken = genSecureToken();
  var dOpts='<option value="normal"'+(c.dietType==='normal'?' selected':'')+'>🍗 Κανονική διατροφή</option><option value="vegetarian"'+(c.dietType==='vegetarian'?' selected':'')+'>🥬 Χορτοφαγική</option><option value="vegan"'+(c.dietType==='vegan'?' selected':'')+'>🌱 Веганι</option><option value="keto"'+(c.dietType==='keto'?' selected':'')+'>⚡ Κετογονική</option><option value="orthodox_fasting"'+(c.dietType==='orthodox_fasting'?' selected':'')+'>✝️ Ορθόδοξη Νηστεία</option><option value="intermittent_fasting"'+(c.dietType==='intermittent_fasting'?' selected':'')+'>⏰ Διαλείπουσα Νηστεία</option><option value="bodybuilding_clean"'+(c.dietType==='bodybuilding_clean'?' selected':'')+'>🏋️ Bodybuilding Clean</option><option value="kids_10_14"'+(c.dietType==='kids_10_14'?' selected':'')+'>👧 Παιδιά 10-14 ετών</option>';
  var fOpts='<option value="mifflin"'+(c.formula==='mifflin'||!c.formula?' selected':'')+'>Mifflin-St Jeor</option><option value="cunningham"'+(c.formula==='cunningham'?' selected':'')+'>Cunningham (αθλητές)</option>';
  var isCunn=c.formula==='cunningham';
  var numTrainDays=(c.trainDays||[]).filter(function(x){return x;}).length;
  // ✅ Activity factor: 4 preset buttons (standard PAL bands) + free numeric override, so the
  // dietitian can type an exact value for the client's actual job when the presets don't fit.
  var PAL_PRESETS=[{k:'sed',v:1.2,lbl:'Καθιστικός'},{k:'light',v:1.375,lbl:'Ελαφρύ'},{k:'mod',v:1.55,lbl:'Μέτριο'},{k:'active',v:1.725,lbl:'Έντονο'}];
  var PAL_BY_KEY={sed:1.2,light:1.375,mod:1.55,active:1.725};
  var effAF=(c.activityFactor>0)?c.activityFactor:(PAL_BY_KEY[c.activity]||'');
  var _hy=getHydrationTarget(c);   // H5: ΕΝΑ σημείο για τον στόχο ενυδάτωσης
  var hydBase=_hy.ml, hydTrain=_hy.trainMl;
  // ✅ Collapsible section state (Βασικά Στοιχεία / Άθλημα) — see getSecState()
  var secState=getSecState(c);
  var ageForPreview=c.birthDate?ageAtDate(c.birthDate):c.age;
  var basicPreview=[c.name||'—', c.sex==='M'?'Άνδρας':(c.sex==='F'?'Γυναίκα':''), (ageForPreview!=null&&!isNaN(ageForPreview))?(ageForPreview+' ετών'):''].filter(function(x){return x;}).join(' · ');
  var sportPreview=[c.sport&&SPORT_PROFILES[c.sport]?SPORT_PROFILES[c.sport].name:'',{sed:'Καθιστικός',light:'Ελαφρά ενεργός',mod:'Μέτρια ενεργός',active:'Έντονα ενεργός'}[c.activity]||''].filter(function(x){return x;}).join(' · ')||'Χωρίς στοιχεία';
  var anthroPreview=[c.weight?c.weight+'kg':'', c.height?c.height+'cm':'', (c.weight&&c.height)?('BMI '+(Math.round(c.weight/((c.height/100)*(c.height/100))*10)/10)):''].filter(function(x){return x;}).join(' · ')||'Χωρίς στοιχεία';
  var goalPreview=(c.goalMain?({loss:'Απώλεια βάρους',maintain:'Διατήρηση',gain:'Αύξηση μάζας',running:'Δρομείς'}[c.goalMain]||c.goalMain):'Χωρίς στόχο')+' · '+(goalCalAdj>=0?'+':'')+goalCalAdj+' kcal';
  // ✅ 2026-08-22: class="client-header-row"/"client-header-actions" — audit finding: σε κινητό,
  // χωρίς flex-wrap, ένα μεγαλύτερο ελληνικό όνομα (π.χ. διπλό επώνυμο) + τα 3 κουμπιά δεν χωράνε
  // σε μία σειρά· ζωντανά μετρήθηκε 399px περιεχόμενο σε 355px χώρο, το όνομα συμπιεζόταν στα
  // 144px. Τα classes δίνουν hook στο css/styles.css (@media(max-width:767px)) να σπάει σε 2 σειρές
  // αντί να τα στριμώχνει· χωρίς αλλαγή στο desktop layout (τα inline styles μένουν ίδια).
  var html='<div class="client-header-row" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:12px;border-bottom:1px solid #e0e0e0;"><div style="flex:1"><h2 id="client-header-name" style="margin:0;color:#025857;font-size:18px;">👤 '+esc(c.name)+'</h2></div><div class="client-header-actions" style="display:flex;gap:8px;align-items:center;">'+(typeof lcHeaderBtnHtml==='function'?lcHeaderBtnHtml(c):'')+(typeof waitHeaderBtnHtml==='function'?waitHeaderBtnHtml(c):'')+(typeof annHeaderBtnHtml==='function'?annHeaderBtnHtml(c):'')+'<button class="btn client-hdr-ic" id="undoBtn" onclick="undo()" title="Αναίρεση (Ctrl+Z)" aria-label="Αναίρεση">↶</button><button class="btn client-hdr-ic" id="redoBtn" onclick="redo()" title="Επανάληψη (Ctrl+Y)" aria-label="Επανάληψη">↷</button><button class="btn" style="background:#eee;color:#555;border:none;cursor:pointer;padding:8px 12px;border-radius:4px;" onclick="logout()">← Έξοδος</button></div></div>'
    // ✅ 2026-08-22: .stabs-wrap + .stabs-fade — σε κινητό (≤767px) η μπάρα γίνεται οριζόντιο scroll strip
    // αντί να τυλίγεται σε 2-3 σειρές (βλ. css/styles.css, .stabs στο @media(max-width:767px)). Στο desktop
    // ο wrapper δεν αλλάζει τίποτα οπτικά — το ::after fade είναι κρυφό εκεί.
    // ⏳ Λωρίδα «Περιμένεις: …» (js/client-list/waiting.js) — πάνω από τα tabs ώστε να φαίνεται σε όποιο κι αν ανοίξεις.
    // ⏸/📦 Λωρίδα «Σε παύση» / «Πρώην πελάτης» (js/client-list/lifecycle.js)
    // 🏷 Γραμμή chips (βάρος, στόχος, αποφυγές, αλλεργίες, αιματολογικές, τήρηση, σύνδεσμος) — σε
    // Στοιχεία / Πλάνο / Μετρήσεις· κρύβεται στην Επισκόπηση, που έχει δική της σύνοψη (swTab).
    +clientChipsHtml(c)
    +'<div id="lc-banner-slot">'+(typeof lcBannerHtml==='function'?lcBannerHtml(c):'')+'</div>'
    +'<div id="wait-banner-slot">'+(typeof waitBannerHtml==='function'?waitBannerHtml(c):'')+'</div>'
    +'<div class="stabs-wrap"><div class="stabs"><button class="stab" id="t0ov" onclick="swTab('+TAB_OVERVIEW+')">📇 Επισκόπηση</button><button class="stab active" id="t1" onclick="swTab(1)">Στοιχεία</button><button class="stab" id="t2" onclick="swTab(2)">Πλάνο</button><button class="stab" id="t3" onclick="swTab(3)">📐 Μετρήσεις</button></div></div>'
    +'<div id="s0ov" style="display:none"></div>'
    +'<div id="s1">'

    // ✅ QUICK-START PRESETS — προσυμπληρώνουν PAL/τύπο διατροφής/macro split για συνηθισμένους
    // τύπους πελατών, ώστε η δ/γείος να μην ξαναδακτυλογραφεί τον ίδιο συνδυασμό κάθε φορά.
    // Όλα τα πεδία παραμένουν επεξεργάσιμα μετά — το preset είναι σημείο εκκίνησης, όχι κλείδωμα.
    +'<div style="margin-bottom:14px">'
    +'<div onclick="toggleSec(\'quickstart\')" style="display:flex;justify-content:space-between;align-items:center;background:#f0f7f7;border:1px solid #b2d8d8;border-radius:10px;padding:8px 12px;cursor:pointer;font-size:12px;font-weight:700;color:#025857">'
    +'<span>🚀 Γρήγορη έναρξη'+(secState.quickstart&&c.quickPreset?(' <span style="font-weight:400;color:#6b6b6b">— '+esc((QUICK_PRESETS.filter(function(p){return p.key===c.quickPreset;})[0]||{}).label||'')+'</span>'):'')+'</span>'
    +'<span style="transition:transform .15s;'+(secState.quickstart?'':'transform:rotate(90deg)')+'">›</span>'
    +'</div>'
    +'<div style="display:'+(secState.quickstart?'none':'block')+';margin-top:8px">'
    +'<div style="display:flex;gap:6px;flex-wrap:wrap">'
    +QUICK_PRESETS.map(function(p){
        return '<button type="button" onclick="applyClientPreset(\''+p.key+'\')" style="background:'+(c.quickPreset===p.key?'#025857':'#fff')+';color:'+(c.quickPreset===p.key?'#fff':'#333')+';border:1px solid '+(c.quickPreset===p.key?'#025857':'#ddd')+';border-radius:20px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer">'+p.icon+' '+p.label+'</button>';
      }).join('')
    +'</div></div></div>'

    // ✅ GOAL SELECTION REMINDER (Only show if goal not set)
    +((!c.goal)?'<div style="background:linear-gradient(135deg, #fff9e6 0%, #fffbf0 100%);border:1.5px solid #ffd54f;border-radius:10px;padding:12px 16px;margin-bottom:16px;display:flex;align-items:center;gap:12px;box-shadow:0 2px 6px rgba(255,193,7,0.15)">'
    +'<span style="font-size:20px;flex-shrink:0;">💡</span>'
    +'<div style="flex:1">'
    +'<div style="font-size:12px;font-weight:700;color:#f57f17;">🎯 Ορίστε το Σκοπό</div>'
    +'<div style="font-size:12px;color:#ff8f00;margin-top:2px;">Απαραίτητο για σωστές θερμίδες & μακροθρεπτικά</div>'
    +'</div>'
    +'</div>':'')

    // ✅ SUMMARY CARD → μετακόμισε στη γραμμή chips κάτω από το όνομα (clientChipsHtml, 2026-11-22).

    // ✅ SECTION 1: ΒΑΣΙΚΑ ΣΤΟΙΧΕΙΑ (Όνομα, Φύλο, Ηλικία) — collapsible, collapsed by default once filled in
    +'<div class="section-card basic">'
    +'<div class="section-header basic sec-collapse-hd" onclick="toggleSec(\'basic\')"><div><span class="section-icon">👤</span>Βασικά Στοιχεία'+(secState.basic?'<div class="sec-collapse-preview">'+esc(basicPreview)+'</div>':'')+'</div><span class="sec-chevron'+(secState.basic?'':' open')+'">▸</span></div>'
    +'<div id="sec-basic-body" style="display:'+(secState.basic?'none':'block')+'">'
    +'<div class="fg"><div class="fgrp"><label>Ονοματεπώνυμο</label><input type="text" id="inp-name" placeholder="π.χ. Γιώργος Παπαδόπουλος" value="'+esc(c.name||'')+'"></div>'
    +'<div class="fgrp"><label>Φύλο</label><select id="inp-sex">'+sOpts+'</select></div>'
    +'<div class="fgrp"><label>Ημερομηνία Γέννησης <span id="age-display" style="color:#025857;font-weight:600;font-size:12px"></span></label><input type="date" id="inp-birthdate" min="1915-01-01" max="'+new Date().toISOString().slice(0,10)+'"></div></div>'
    // ✅ Εγκυμοσύνη: ορατό μόνο όταν Φύλο=Γυναίκα, ίδιο conditional-reveal pattern με formula==='cunningham'
    +'<div class="fg" id="preg-toggle-wrap" style="display:'+(c.sex==='F'?'flex':'none')+'">'
    +'<div class="fgrp" style="flex:1"><label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600">'
    +'<input type="checkbox" id="inp-pregnant" style="width:16px;height:16px;cursor:pointer"'+(c.pregnant?' checked':'')+'>🤰 Η πελάτισσα είναι έγκυος</label></div>'
    +'<div class="fgrp" style="flex:1"><label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:600">'
    +'<input type="checkbox" id="inp-lactating" style="width:16px;height:16px;cursor:pointer"'+(c.lactating&&!c.pregnant?' checked':'')+'>🤱 Θηλάζει</label></div></div>'
    // 🤱 Θηλασμός (2026-10-14): ημερομηνία τοκετού → στάδιο (0–6 / 7+ μήνες) → +330/+400 kcal, βλ. getLactationInfo
    +'<div class="fg" id="lact-fields-wrap" style="display:'+(c.lactating&&!c.pregnant?'flex':'none')+'">'
    +'<div class="fgrp"><label>Ημερομηνία τοκετού <span id="lact-stage-badge" style="color:#025857;font-weight:600;font-size:12px">'+esc(lactStageBadgeText(c))+'</span></label>'
    +'<input type="date" id="inp-deliverydate" value="'+esc(c.deliveryDate||'')+'" max="'+new Date().toISOString().slice(0,10)+'"></div>'
    +'<div class="fgrp" style="justify-content:flex-end"><button type="button" class="btn" onclick="showMedicalProtocol(\'lactation\')" style="background:#025857;color:#fff;border:none;border-radius:6px;padding:9px 12px;font-size:12px;font-weight:600;cursor:pointer;">🤱 Πρωτόκολλο Θηλασμού</button></div></div>'
    +'<div class="fg" id="preg-fields-wrap" style="display:'+(c.pregnant?'flex':'none')+'">'
    +'<div class="fgrp"><label>Εβδομάδα κύησης <span id="preg-tri-badge" style="color:#025857;font-weight:600;font-size:12px">'+esc(getPregTrimesterLabel(c.gestationalWeek))+'</span></label><input type="number" id="inp-gestweek" value="'+(c.gestationalWeek||'')+'" min="1" max="42" placeholder="π.χ. 20"></div>'
    +'<div class="fgrp"><label>Βάρος προ εγκυμοσύνης (kg)</label><input type="number" id="inp-prepregweight" value="'+(c.prePregnancyWeight||'')+'" min="30" max="200" step="0.1" placeholder="π.χ. 63"></div>'
    +'<div class="fgrp" style="justify-content:flex-end"><button type="button" class="btn" onclick="showMedicalProtocol(\'pregnancy\')" style="background:#025857;color:#fff;border:none;border-radius:6px;padding:9px 12px;font-size:12px;font-weight:600;cursor:pointer;">🤰 Πρωτόκολλο Εγκυμοσύνης</button></div></div>'
    +'<div class="fg"><div class="fgrp"><label>📧 Email <span style="color:#9fb5b0;font-weight:400;font-size:12px">(για αποστολή πλάνου)</span></label><input type="email" id="inp-email" placeholder="π.χ. pelatis@gmail.com" value="'+esc(c.email||'')+'"></div>'
    +'<div class="fgrp"><label>📱 Τηλέφωνο <span style="color:#9fb5b0;font-weight:400;font-size:12px">(για WhatsApp)</span></label><input type="tel" id="inp-phone" placeholder="π.χ. 6971234567" value="'+esc(c.phone||'')+'"></div></div>'
    +'<div class="fg"><div class="fgrp"><label>🌐 Γλώσσα πλάνου <span style="color:#9fb5b0;font-weight:400;font-size:12px">(για το link του πελάτη)</span></label><select id="inp-lang"><option value="el">Ελληνικά</option><option value="en">English</option><option value="ru">Русский</option><option value="tr">Türkçe</option></select></div></div>'
    +'<div class="fg"><div class="fgrp"><label>🏷️ Ομάδα <span style="color:#9fb5b0;font-weight:400;font-size:12px">(π.χ. ομάδα/σύλλογος)</span></label>'
    +'<select id="inp-group"></select>'
    +'<div id="inp-group-new-row" style="display:none;gap:8px;margin-top:8px">'
    +'<input type="text" id="inp-group-new" placeholder="Όνομα νέας ομάδας" style="flex:1">'
    +'<button type="button" class="btn" id="inp-group-new-confirm" style="padding:9px 12px;font-size:12px;background:#025857;color:#fff;border:none;border-radius:8px;cursor:pointer;">✓ Προσθήκη</button>'
    +'<button type="button" class="btn" id="inp-group-new-cancel" style="padding:9px 12px;font-size:12px;background:#eee;color:#555;border:none;border-radius:8px;cursor:pointer;">Άκυρο</button>'
    +'</div></div></div>'
    +buildHouseholdSectionHtml(c)
    +'</div>'
    +'</div>'

    // ✅ SECTION 2: ΑΝΘΡΩΠΟΜΕΤΡΙΑ (Ενοποιημένη - Βάρος, Ύψος, BMI, Λίπος, Lean Mass)
    +'<div class="section-card anthropometry" id="sec-anthropometry">'
    +'<div class="section-header anthropometry sec-collapse-hd" onclick="toggleSec(\'anthro\')"><div><span class="section-icon">📏</span>Ανθρωπομετρία'+(secState.anthro?'<div class="sec-collapse-preview">'+esc(anthroPreview)+'</div>':'')+'</div><span class="sec-chevron'+(secState.anthro?'':' open')+'">▸</span></div>'
    +'<div id="sec-anthro-body" style="display:'+(secState.anthro?'none':'block')+'">'
    +'<div class="fg fg3"><div class="fgrp"><label>Βάρος (kg)</label><input type="number" id="inp-weight" value="'+(c.weight||'')+'" min="25" max="300" step="0.1"></div>'
    +'<div class="fgrp"><label>Ύψος (cm)</label><input type="number" id="inp-height" value="'+(c.height||'')+'" min="100" max="250"></div>'
    +'<div class="fgrp"><label>% Σώμ. Λίπος</label><input type="number" id="inp-bf" value="'+(c.bf||'')+'" min="3" max="60" step="0.1" placeholder="π.χ. 18.5"></div></div>'
    // ✅ Lean Mass + RMR now inside Anthropometry section
    // Lean Mass (kg): κρυφό όταν είναι κενό — μετράς με δερματοπτυχόμετρο, η άλιπη μάζα βγαίνει από τη μέτρηση.
    // Αν έχει τιμή, υπερισχύει ως άλιπη μάζα για Cunningham/Katch-McArdle (H2: η Mifflin δεν τη χρησιμοποιεί) → προειδοποίηση + καθαρισμός.
    +'<div class="fg">'+((c.leanmass>0)?'<div class="fgrp"><label>Lean Mass (kg) <span style="font-weight:400;color:#b45309">⚠️ υπερισχύει των μετρήσεων (Cunningham / Katch-McArdle)</span></label><input type="number" id="inp-leanmass" value="'+(c.leanmass||'')+'" min="20" max="150" step="0.5" placeholder="π.χ. 63">'
      +'<div style="font-size:12px;color:#8a5a00;margin-top:3px;line-height:1.4">Χειροκίνητη τιμή: ο μεταβολισμός υπολογίζεται από αυτήν και όχι από το δερματοπτυχόμετρο'+(c.lbm>0?' (τελευταία μέτρηση: '+c.lbm+' kg)':'')+'. '
      +'<a href="javascript:void(0)" onclick="upd(\'leanmass\',0);renderMain();" style="color:#025857;font-weight:600">✕ Καθαρισμός</a></div></div>':'')
    +'<div class="fgrp"><label>🧪 RMR (kcal)</label><input type="number" id="inp-rmr" value="'+(c.rmr||'')+'" min="500" max="5000" step="1" placeholder="π.χ. 1650 (εργαστηριακή)"></div></div>'
    // ✅ BMI as badge (not input field)
    +(c.weight&&c.height?'<div id="bmi-badge" style="background:#E2EEE5;padding:8px 12px;border-radius:6px;margin-top:8px;font-size:12px;font-weight:600;color:#025857;border-left:3px solid #025857;">📊 BMI: '+Math.round(c.weight/((c.height/100)*(c.height/100))*10)/10+' <span style="font-size:12px;color:#666;font-weight:normal;">('+
    (function(){
      var bmi=Math.round(c.weight/((c.height/100)*(c.height/100))*10)/10;
      if(bmi<18.5)return'Χαμηλό';if(bmi<25)return'Φυσιολογικό';if(bmi<30)return'Υπέρβαρο';return'Παχυσαρκία';
    })()+
    ')</span></div>':'')
    +'</div>'
    +'</div>'
    +'</div>'
    // ✅ SECTION 3: ΑΘΛΗΜΑ (Sport Auto-Sets Activity Level) — collapsible, collapsed by default once filled in
    +'<div class="section-card activity" id="sec-activity">'
    +'<div class="section-header activity sec-collapse-hd" onclick="toggleSec(\'sport\')"><div><span class="section-icon">🏅</span>Άθλημα'+(secState.sport?'<div class="sec-collapse-preview">'+esc(sportPreview)+'</div>':'')+'</div><span class="sec-chevron'+(secState.sport?'':' open')+'">▸</span></div>'
    +'<div id="sec-sport-body" style="display:'+(secState.sport?'none':'block')+'">'
    +'<div class="fg"><div class="fgrp"><label>Επιλογή Αθλήματος</label><select id="inp-sport" onchange="updateActivityFromSport(this.value)">'
    +'<option value="">-- Επιλέξτε άθλημα --</option>'
    +Object.keys(SPORT_PROFILES).map(function(k){var sp=SPORT_PROFILES[k];return'<option value="'+k+'"'+(c.sport===k?' selected':'')+'> '+sp.icon+' '+sp.name+'</option>';}).join('')
    +'</select><div style="font-size:12px;color:#666;margin-top:4px;font-style:italic" id="sport-note"></div></div></div>'
    // ✅ Activity Level — manually selected by dietitian (reflects job + daily life, not just sport)
    // 4 preset buttons (standard PAL bands) as quick-fill shortcuts + a free numeric field so an
    // exact value can be typed in when a client's actual job doesn't match a preset band.
    +'<div class="fg" id="activity-factor-wrap"><div class="fgrp"><label>⚡ Επίπεδο Δραστηριότητας Ημέρας (PAL)'+(t.usedMET?' (NEAT baseline)':'')+'</label>'
    +'<div class="pal-btn-row" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">'
    +PAL_PRESETS.map(function(p){
      var isActive=(+effAF===p.v);
      return '<button type="button" class="pal-preset-btn" onclick="setActivityFactor('+p.v+',\''+p.k+'\')" style="padding:6px 10px;border-radius:5px;border:1px solid '+(isActive?'#025857':'#ddd')+';background:'+(isActive?'#025857':'#fff')+';color:'+(isActive?'#fff':'#333')+';font-size:12px;cursor:pointer;">'+p.lbl+' <b>'+p.v+'</b></button>';
    }).join('')
    +'</div>'
    +'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><input type="number" id="inp-activity-factor" min="1.0" max="3.0" step="0.01" value="'+effAF+'" placeholder="π.χ. 1.45" style="width:90px;padding:6px;border:1px solid var(--border-light);border-radius:4px"><span style="font-size:12px;color:#666">× BMR — πληκτρολόγησε ακριβή τιμή αν οι παραπάνω κατηγορίες δεν ταιριάζουν</span></div>'
    +'<div style="font-size:12px;color:#666;margin-top:6px;font-style:italic">Ενδεικτικός οδηγός βάσει δουλειάς (όχι απόλυτος κανόνας): Γραφείο/καθιστική 1.2-1.3 · Όρθια εργασία με κίνηση (πωλητής, σερβιτόρος, νοσηλευτής) 1.4-1.6 · Δουλειά με σωματική προσπάθεια (διανομέας, τεχνίτης) 1.6-1.8 · Βαριά χειρωνακτική εργασία 1.8-2.2</div>'
    +'</div></div>'
    // ✅ Sport-Specific Supplement Recommendations (PHASE 4)
    +(c.sport && SPORT_PROTOCOLS[c.sport] ?
      '<div style="background:#E8F5E9;padding:12px;border-radius:5px;margin:10px 0;border-left:4px solid #025857;">'
      +'<label><b style="color:#025857;">🔬 Συνιστώμενα Συμπληρώματα για '+SPORT_PROTOCOLS[c.sport].name+':</b></label>'
      +'<div id="sportSuppsContainer" style="margin-top:8px;display:flex;flex-wrap:wrap;gap:10px;">'
      +SPORT_PROTOCOLS[c.sport].recommendedSupplements.map(function(supp){
        var suppsObj=SUPPS.find(function(s){return s.id===supp.id;});
        var suppName=suppsObj?suppsObj.name:supp.id;
        var isSelected=(c.supps||[]).includes(supp.id);
        return'<label style="display:flex;align-items:center;gap:6px;padding:6px 10px;background:var(--card-bg);border:1px solid var(--border-light);border-radius:4px;cursor:pointer;"><input type="checkbox" value="'+supp.id+'" '+(isSelected?'checked':'')
          +' onchange="toggleSportSupplement(\''+supp.id+'\',this.checked);" style="cursor:pointer;"/><span style="font-size:12px;">'+suppName
          +((typeof isRenalClient==='function'&&isRenalClient(c)&&isRenalSuppId(supp.id))?' <span style="color:#c62828" title="Νεφρική επιβάρυνση">⚠️ μόνο με έγκριση νεφρολόγου</span>'
            :(typeof caffeineHiddenFor==='function'&&caffeineHiddenFor(c,supp.id))?' <span style="color:#c62828">⚠️ ανήλικος χωρίς βάρος — καφεΐνη κρυμμένη</span>'
            :(typeof minorErgoFor==='function'&&minorErgoFor(c,supp.id))?' <span style="color:#c62828">⚠️ ανήλικος — μόνο με ενημέρωση γονέα</span>'
            :(typeof isHormoneSupp==='function'&&isHormoneSupp(supp.id))?' <span style="color:#c62828">⚠️ χωρίς τεκμηρίωση · κίνδυνος doping</span>'
            :(supp.required?' ⭐':''))+'</span></label>';
      }).join('')
      +'</div>'
      +'<div style="font-size:12px;color:#666;margin-top:8px;font-style:italic;">⭐ = Strongly recommended for this sport</div>'
      +'</div>'
    : '')
    // ✅ MET ACTIVITIES - NOW IN MODAL (moved to buttons section)
    +'</div>'
    +'</div>'

    // ✅ SECTION 4: ΣΤΟΧΟΣ & ΠΡΟΣΑΡΜΟΓΗ (Goal Selection + Adjustment + Formula)
    +'<div class="section-card goal" id="sec-goal">'
    +'<div class="section-header goal sec-collapse-hd" onclick="toggleSec(\'goal\')"><div><span class="section-icon">⚡</span>Στόχος &amp; Προσαρμογή'+(secState.goal?'<div class="sec-collapse-preview">'+esc(goalPreview)+'</div>':'')+'</div><span class="sec-chevron'+(secState.goal?'':' open')+'">▸</span></div>'
    +'<div id="sec-goal-body" style="display:'+(secState.goal?'none':'block')+'">'
    // ✅ GOAL SELECTION (NEW) - COMPACT VERSION
    +'<div class="fg"><div class="fgrp"><label style="font-weight:700;color:#025857;font-size:12px;">🎯 Κύριος Στόχος:</label>'
    // ✅ All 3 goal cards share one neutral/teal selection language (selected=teal, unselected=grey)
    // instead of red/teal/green per goal — losing weight isn't "bad" (red) and gaining isn't
    // inherently "good" (green); which goal is right depends entirely on the client.
    +'<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-top:6px;">'
    +'<label style="display:flex;align-items:center;gap:5px;padding:5px 8px;background:'+(c.goalMain==='loss'?'#E2EEE5':'#fff')+';border:1px solid '+(c.goalMain==='loss'?'#025857':'#ddd')+';border-radius:4px;cursor:pointer;font-size:12px;">'
    +'<input type="radio" name="goal-main" value="loss" '+(c.goalMain==='loss'?'checked':'')+' onchange="upd(\'goalMain\', this.value); applyGoalMacros(this.value);" style="cursor:pointer;width:14px;height:14px;">'
    +'<div><div style="font-weight:600;color:var(--text-strong);font-size:12px;">📉 Απώλεια</div><div style="font-size:12px;color:var(--text-muted);">-500 kcal</div></div>'
    +'</label>'
    +'<label style="display:flex;align-items:center;gap:5px;padding:5px 8px;background:'+(c.goalMain==='maintain'?'#E2EEE5':'#fff')+';border:1px solid '+(c.goalMain==='maintain'?'#025857':'#ddd')+';border-radius:4px;cursor:pointer;font-size:12px;">'
    +'<input type="radio" name="goal-main" value="maintain" '+(c.goalMain==='maintain'?'checked':'')+' onchange="upd(\'goalMain\', this.value); applyGoalMacros(this.value);" style="cursor:pointer;width:14px;height:14px;">'
    +'<div><div style="font-weight:600;color:var(--text-strong);font-size:12px;">➡️ Διατήρηση</div><div style="font-size:12px;color:var(--text-muted);">0 kcal</div></div>'
    +'</label>'
    +'<label style="display:flex;align-items:center;gap:5px;padding:5px 8px;background:'+(c.goalMain==='gain'?'#E2EEE5':'#fff')+';border:1px solid '+(c.goalMain==='gain'?'#025857':'#ddd')+';border-radius:4px;cursor:pointer;font-size:12px;">'
    +'<input type="radio" name="goal-main" value="gain" '+(c.goalMain==='gain'?'checked':'')+' onchange="upd(\'goalMain\', this.value); applyGoalMacros(this.value);" style="cursor:pointer;width:14px;height:14px;">'
    +'<div><div style="font-weight:600;color:var(--text-strong);font-size:12px;">📈 Αύξηση</div><div style="font-size:12px;color:var(--text-muted);">+300 kcal</div></div>'
    +'</label>'
    +'<label style="display:flex;align-items:center;gap:5px;padding:5px 8px;background:'+(c.goalMain==='running'?'#E2EEE5':'#fff')+';border:1px solid '+(c.goalMain==='running'?'#025857':'#ddd')+';border-radius:4px;cursor:pointer;font-size:12px;">'
    +'<input type="radio" name="goal-main" value="running" '+(c.goalMain==='running'?'checked':'')+' onchange="upd(\'goalMain\', this.value); applyGoalMacros(this.value);" style="cursor:pointer;width:14px;height:14px;">'
    +'<div><div style="font-weight:600;color:var(--text-strong);font-size:12px;">🏃 Δρομείς</div><div style="font-size:12px;color:var(--text-muted);">0 kcal · υδατ.</div></div>'
    +'</label>'
    +'</div></div></div>'
    +'<div class="fg"><div class="fgrp"><label style="font-weight:700;color:#025857;font-size:13px;">🎯 ΠΡΟΣΑΡΜΟΓΗ ΘΕΡΜΙΔΩΝ (-500 έως +500)</label>'
    +'<div style="text-align:center;background:#E2EEE5;border:2px solid #025857;padding:6px 8px;border-radius:6px;margin:8px 0 6px;">'
    +'<div style="font-size:12px;color:#666;">Προσαρμογή Θερμίδων</div>'
    +'<div style="font-size:18px;font-weight:bold;color:#025857;margin:2px 0;line-height:1.2;" id="goal-display">'+(goalCalAdj>=0?'+':'')+(goalCalAdj)+'</div>'
    +'<div style="font-size:12px;color:var(--text-muted);">kcal/ημέρα</div>'
    +'</div>'
    +'<input type="range" id="goal-slider" min="-500" max="500" step="10" value="'+goalCalAdj+'" style="width:100%;accent-color:#025857;cursor:pointer;display:block;" oninput="document.getElementById(\'goal-display\').textContent=(this.value>=0?\'+\':\'\')+this.value" onchange="setGoalCalories(this.value)">'
    +'<div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-muted);padding:2px 2px 8px;"><span>-500</span><span>0</span><span>+500</span></div>'
    +'<div style="display:flex;gap:6px;">'
    +'<button type="button" onclick="setGoalCalories(-500)" style="flex:1;background:var(--card-bg);color:#025857;border:1px solid #cfe0dc;padding:7px 4px;border-radius:5px;cursor:pointer;font-weight:600;font-size:12px;">📉 Απώλεια −500</button>'
    +'<button type="button" onclick="setGoalCalories(0)" style="flex:1;background:var(--card-bg);color:#025857;border:1px solid #cfe0dc;padding:7px 4px;border-radius:5px;cursor:pointer;font-weight:600;font-size:12px;">➡️ Διατήρηση 0</button>'
    +'<button type="button" onclick="setGoalCalories(300)" style="flex:1;background:var(--card-bg);color:#025857;border:1px solid #cfe0dc;padding:7px 4px;border-radius:5px;cursor:pointer;font-weight:600;font-size:12px;">📈 Αύξηση +300</button>'
    +'</div>'
    +'<input type="hidden" id="inp-goal" value="'+(goalCalAdj)+'"/>'
    +'<div style="font-size:12px;color:#025857;margin-top:8px;font-style:italic;">⚠️ Αρνητικό = Μείωση | 0 = Διατήρηση | Θετικό = Αύξηση</div>'
    +'</div></div>'
    // H2 (2026-12-18): επιλογέας εξίσωσης BMR — η επιλογή του διαιτολόγου υπερισχύει πάντα (εκτός από
    // μετρημένο RMR και <18 ετών). «Αυτόματη» = Cunningham για αθλητή με BMI<30 και %λίπους, αλλιώς Mifflin.
    // Δείχνει ΠΑΝΤΑ την εξίσωση που πραγματικά χρησιμοποιήθηκε (t.bmrMethod) — πριν, η αλλαγή σε
    // Katch-McArdle γινόταν σιωπηλά μόλις υπήρχε %λίπους.
    +(function(){
      var locked=!!(c.rmr>0)||!!t.isMinor;
      var cur=(c.formulaManual||c.formula==='katch'||c.formula==='cunningham')?(c.formula||'mifflin'):'auto';
      function o(v,l){return '<option value="'+v+'"'+(cur===v?' selected':'')+'>'+l+'</option>';}
      var why=t.usedRMR?'μετρημένο RMR — υπερισχύει'
        :(t.isMinor?'κάτω των 18 — εξισώσεις FAO/WHO/UNU'
        :(t.bmrReason||''));
      var ffm=t.ffmUsed?' · άλιπη μάζα '+t.ffmUsed+' kg'+(t.ffmSrc?' ('+esc(t.ffmSrc)+')':''):'';
      return '<div style="background:#E2EEE5;padding:10px 12px;border-radius:6px;font-size:12px;color:#025857;font-weight:600;margin-top:12px;">'
        +'<label style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">🧮 Εξίσωση BMR: '
        +'<select id="inp-bmr-eq" onchange="setBmrEquation(this.value)"'+(locked?' disabled title="Δεν εφαρμόζεται: '+esc(why)+'"':'')+' style="font-size:12px;padding:3px 6px;border-radius:4px;border:1px solid #cfe0dc">'
        +o('auto','Αυτόματη')+o('mifflin','Mifflin-St Jeor')+o('katch','Katch-McArdle')+o('cunningham','Cunningham')
        +'</select></label>'
        +'<div style="font-weight:400;margin-top:6px">Υπολογίζεται με: <b>'+esc(bmrMethodLabel(t))+'</b> = '+(t.incomplete?'—':t.bmr+' kcal')
        +(why?' <span style="color:#5b6b67">('+esc(why)+ffm+')</span>':'')+'</div>'
        +(t.bmrWarnings||[]).map(function(w){return '<div style="font-weight:600;margin-top:6px;color:#b45309">'+esc(w.msg)+'</div>';}).join('')
        +'</div>';
    })()
    +'</div>'
    +'</div>'

    // ✅ SECTION 4b: ΚΑΤΑΝΟΜΗ ΜΑΚΡΟΘΡΕΠΤΙΚΩΝ (macro presets)
    +buildMacroDistributionHtml(c,t)

    // ✅ SECTION 5-7: τα 5 πρώην modal (Χρόνοι Γευμάτων / MET / Διατροφή / Ιατρικές /
    // Συμπληρώματα) ξεδιπλωμένα ως inline collapsible sections — βλ. buildInlineModalSectionsHtml
    // (js/client-editor/inline-sections.js). Ο wrapper #modal-btns-grid μένει ίδιος ώστε το
    // swTab() να συνεχίζει να τον κρύβει εκτός tab 1.
    +'<div id="modal-btns-grid" style="display:flex;flex-direction:column;gap:8px;margin-bottom:15px;">'
    +(typeof buildInlineModalSectionsHtml==='function'?buildInlineModalSectionsHtml(c,t):'')
    +'</div>'
    // ✅ 2x/day training: now handled by adding 2 MET activities on the same day (different times)
    +'<div id="hint-2x-training" style="background:#E8F5E9;padding:8px 12px;border-radius:6px;font-size:12px;color:#2E7D32;margin-bottom:15px;border-left:3px solid #025857;">💡 Για 2 προπονήσεις την ίδια ημέρα, πρόσθεσε 2 δραστηριότητες στις «🏃 Προπονήσεις (MET)» με διαφορετική ώρα.</div>'

    // ✅ MET Activities table moved inside SECTION 3
    // ✅ Day targets table with macros per day (with T/R badges) — S1 ONLY, collapsible (derived from TDEE, rarely hand-edited)
    +'<div class="section-card" id="sec-daytgt" style="margin-top:12px;">'
    +'<div class="section-header sec-collapse-hd" onclick="toggleSec(\'daytgt\')"><div><span class="section-icon">📊</span>Ημερήσιοι Στόχοι ανά Ημέρα'+(secState.daytgt?'<div class="sec-collapse-preview">'+(t.incomplete?'— συμπλήρωσε βάρος/ύψος/ηλικία':'~'+avgTarget+' kcal/ημέρα (μέσος όρος)')+'</div>':'')+'</div><span class="sec-chevron'+(secState.daytgt?'':' open')+'">▸</span></div>'
    +'<div id="sec-daytgt-body" style="display:'+(secState.daytgt?'none':'block')+'">'
    +buildDayTgtHtml(c,t)
    +'</div>'
    +'</div>'
    // 📋 Ερωτηματολόγιο εισαγωγής (Upgrades Phase 2) — κάρτα κατάστασης + κουμπί αποστολής
    // 📒 Ημερολόγιο φαγητού (food-diary.js) — δίπλα στο ερωτηματολόγιο, στενεύουν σε 1 στήλη σε μικρή οθόνη
    +'<div class="intake-diary-row" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:0 12px;align-items:start">'
    +(typeof buildIntakeCardHtml==='function'?buildIntakeCardHtml(c):'')
    +(typeof buildFoodDiaryCardHtml==='function'?buildFoodDiaryCardHtml(c):'')
    // 🏋️ Γυμναστής / Προπονητής + συναίνεση (js/tabs/trainers.js)
    +(typeof buildTrainerCardHtml==='function'?buildTrainerCardHtml(c):'')
    +'</div>'
    // +buildExcludeHtml(c)
    // ✅ TEMPLATE SELECTOR - Show available nutrition plan templates
    +buildTmplSelectorHtml(c)
    // ✅ PLAN GENERATION BUTTON ONLY IN S1
    // 📋 Ζωντανό checklist «τι λείπει» ακριβώς πάνω από το κουμπί — δείχνει από πριν ποια πεδία
    // εμποδίζουν τη δημιουργία πλάνου, αντί να το μαθαίνει η δ/γείος μόνο πατώντας το κουμπί.
    // Το κουμπί μένει πατήσιμο: αν λείπει κάτι, το genPlanWithUndo() κάνει ό,τι κι έκανε πριν
    // (μήνυμα + scroll στο πρώτο προβληματικό πεδίο). Ξαναχτίζεται σε κάθε renderMain (δηλ. σε
    // κάθε αλλαγή onchange-πεδίου) + χειροκίνητα στο πληκτρολόγιο του ονόματος (refreshGenChecklist).
    +buildGenChecklistHtml(c)
    // ✅ Quick-actions button lives in this same bar (not a separate floating "+") so there's one
    // bottom action bar instead of two overlapping fixed elements — see swTab() for the paired
    // hide/show of the circular .fab, which only reappears on tabs that don't have this bar.
    // 🧩 «Μενού επιλογών →» (js/plan-gen/mix-editor.js): για πελάτες που δεν θέλουν σταθερό ημερήσιο πλάνο
    +'<div id="genplan-row" class="brow"><button class="btn primary" style="flex:1" onclick="genPlanWithUndo()">Δημιουργία πλάνου →</button>'
    +(function(){ var mc=(typeof mixCanUse==='function')?mixCanUse(c):{ok:false,why:''};
      return '<button id="mix-start-btn" class="btn secondary" style="flex:none"'+(mc.ok?'':' disabled title="'+esc(mc.why)+'"')+' onclick="mixStart()">🧩 Μενού επιλογών →</button>'; })()
    +'<button id="fab-btn-alt" class="btn secondary" style="flex:none;padding:10px 14px" onclick="fabMenu()" title="Γρήγορες ενέργειες" aria-label="Γρήγορες ενέργειες">⋯</button></div>'
    +'</div>'
    // ✅ S2: MEAL PLAN VIEW ONLY
    +'<div id="s2" style="display:none">'
    // Βήμα 6 (2026-11-22): μία γραμμή ενεργειών αντί για τρεις. Κύριο = «Στείλε» (αποθηκεύει ήδη
    // στο Ιστορικό), δευτερεύον = «Αποθήκευση», «📊 Ιστορικό» + «Εξαγωγή ▾», και τα σπάνια σε «⋯»
    // (εκεί και το «Νέο πλάνο από την αρχή», που αντικαθιστά όλη την εβδομάδα — να μην πατιέται κατά λάθος).
    // 🧩 διακόπτης «Ημερήσιο πλάνο / Μενού επιλογών» — τον γεμίζει το mixApplyMode() (swTab(2))
    +'<div id="mix-mode-switch" class="mix-mode-row"></div>'
    +'<div class="plan-toolbar plan-links-row">'
      +'<button class="btn primary" onclick="openPublishModal()" title="Δημιούργησε σύνδεσμο για να δει ο πελάτης το πλάνο στο κινητό του — αποθηκεύεται και στο Ιστορικό πλάνων">&#128241; Στείλε στον πελάτη</button>'
      +'<button class="btn secondary pt-save-btn" onclick="showSavePlanPanel()" title="Αποθήκευση στο Ιστορικό πλάνων χωρίς αποστολή">&#128190; Αποθήκευση</button>'
      // «🔗 παλιό πλάνο»: φαίνεται ήδη στη γραμμή chips πάνω (clientChipsHtml) — όχι δεύτερη φορά εδώ.
      +'<span class="pt-sp"></span>'
      // 📊 Ιστορικό πλάνων: πριν δική του υπο-καρτέλα — τώρα από εδώ (2026-11-22, 6 → 4 υπο-καρτέλες)
      +'<button class="btn tertiary" onclick="swTab(4)" title="Όλα τα αποθηκευμένα / σταλμένα πλάνα, σύγκριση, φόρτωση">&#128202; Ιστορικό πλάνων'+((c.savedPlans&&c.savedPlans.length)?' ('+c.savedPlans.length+')':'')+'</button>'
      +'<div class="plan-export-dropdown">'
        +'<button class="btn secondary plan-export-btn" onclick="togglePlanExportMenu(this)">Εξαγωγή &#9662;</button>'
        +'<div class="plan-export-menu" id="plan-export-menu">'
          +'<button class="pe-daily" onclick="closePlanExportMenu();exportPDF()">PDF</button>'
          +'<button class="pe-daily" onclick="closePlanExportMenu();exportPDF(\'en\')">PDF (English)</button>'
          +'<button class="pe-daily" onclick="closePlanExportMenu();exportWord()">Word (.rtf)</button>'
          +'<button class="pe-daily" onclick="closePlanExportMenu();exportGoogleDocs()">Google Docs (.docx)</button>'
          // 🧩 μόνο σε Μενού επιλογών (css: #s2.mix-mode)
          +'<button class="pe-mix" onclick="closePlanExportMenu();exportMixPDF()">PDF Μενού επιλογών</button>'
          +'<button class="pe-mix" onclick="closePlanExportMenu();exportMixPDF(\'en\')">PDF Μενού επιλογών (English)</button>'
        +'</div>'
      +'</div>'
      +'<div class="pt-more">'
        +'<button class="btn secondary" onclick="togglePlanMoreMenu(event)" aria-haspopup="true" aria-label="Περισσότερες ενέργειες" title="Περισσότερες ενέργειες">&#8943;</button>'
        +'<div class="pt-more-menu" id="pt-more-menu" role="menu">'
          +'<button class="regen-plan-btn" onclick="closePlanMoreMenu();regeneratePlan()" title="Αντικαθιστά ΟΛΗ την εβδομάδα με νέο πλάνο (το τρέχον μένει στο Ιστορικό)">&#8635; Νέο πλάνο από την αρχή</button>'
          +'<button id="star-tmpl-btn" onclick="closePlanMoreMenu();toggleMealTemplate()" title="Χρήση των γευμάτων αυτού του πελάτη ως έμπνευση σε νέα πλάνα">'+(c.isMealTemplate?'⭐ Πρότυπο γεύσης':'☆ Όρισε ως πρότυπο γεύσης')+'</button>'
          +'<button class="save-tmpl-btn" onclick="closePlanMoreMenu();showSaveTmplPanel()">&#128190; Αποθήκευση ως πρότυπο</button>'
          +'<hr>'
          +'<button class="pt-muted" onclick="closePlanMoreMenu();swTab(1)">&#8592; Πίσω στα Στοιχεία</button>'
        +'</div>'
      +'</div>'
    +'</div>'   // .plan-toolbar
    +'<div id="save-tmpl-panel" class="save-tmpl-panel" style="display:none">'
    +'<span class="save-tmpl-lbl">Όνομα:</span>'
    +'<input type="text" id="save-tmpl-name" class="save-tmpl-inp" placeholder="π.χ. Πλάνο Muay Thai 1800kcal...">'
    +'<span class="save-tmpl-lbl">Κατηγορία:</span>'
    +'<select id="save-tmpl-goal" class="save-tmpl-sel">'
    +'<option value="loss"'+(c.goalMain==='loss'?' selected':'')+'>Απώλεια βάρους</option>'
    +'<option value="mild"'+(c.goalMain==='mild'?' selected':'')+'>Ήπια απώλεια</option>'
    +'<option value="maintain"'+(c.goalMain==='maintain'?' selected':'')+'>Διατήρηση</option>'
    +'<option value="gain"'+(c.goalMain==='gain'?' selected':'')+'>Αύξηση μάζας</option>'
    +'<option value="running"'+(c.goalMain==='running'?' selected':'')+'>🏃 Δρομείς</option>'
    +'</select>'
    +'<button class="btn" style="padding:5px 12px;font-size:12px;background:#025857;color:#fff;border:none" onclick="doSaveAsTmpl()">&#10003; Αποθήκευση</button>'
    +'<button class="btn" style="padding:5px 10px;font-size:12px;background:#eee;color:#555;border:none" onclick="closeSaveTmplPanel()">&#10005;</button>'
    +'</div>'
    +'<div id="mix-editor" class="mix-editor" style="display:none"></div>'
    +'<div class="plan-wrap"><div class="week-main"><div id="week-con"></div></div>'
    +'<div class="food-lib'+(isFoodLibCollapsed()?' collapsed':'')+'" id="food-lib">'
    +'<button class="food-lib-toggle" onclick="toggleFoodLib()" title="Απόκρυψη/εμφάνιση τροφίμων" aria-label="Απόκρυψη/εμφάνιση τροφίμων">'+(isFoodLibCollapsed()?'‹':'›')+'</button>'
    +'<div class="food-lib-body"><div class="food-lib-title">Τρόφιμα</div>'
    +'<div id="active-meal-indicator" class="active-meal-indicator"></div>'
    +'<input class="food-lib-search" type="text" placeholder="Αναζήτηση..." oninput="filterLib(this)">'
    +'<div id="lib-list"></div></div></div></div>'
    +'<div id="supp-notes"></div></div>'
    +'<div id="s3" style="display:none">'+buildTrackerHtml(c)+'</div>'
    // 📈 Παρακολούθηση (2026-11-24: «📝 Ραντεβού: πλήρης φόρμα & παλιά ραντεβού»): πριν δική της υπο-καρτέλα — τώρα ενότητα κάτω από την Επισκόπηση (swTab δείχνει
    // και τα δύο). Το #s3b μένει ίδιο ώστε τα refresh*Cache (app-part7.js) να συνεχίζουν να το ξαναγράφουν.
    +'<details id="ov-appt-wrap" class="ov-appt-wrap" style="display:none"'+(ovApptOpen()?' open':'')+' ontoggle="ovApptRemember(this.open)">'
    +'<summary class="ov-appt-sum">📝 Ραντεβού: πλήρης φόρμα &amp; παλιά ραντεβού <span>κλίμακες, chips, 🚩, προτιμήσεις τροφίμων, πρόοδος link, απαντήσεις</span></summary>'
    +'<div id="s3b" style="display:none">'+buildAppointmentsHtml(c)+'</div>'
    +'</details>'
    +'<div id="s4" style="display:none">'+buildPlanHistoryHtml(c)+'</div>';
  document.getElementById('main').innerHTML=html;

  // ✅ UPDATE ALL INPUT FIELDS WITH CURRENT CLIENT DATA
  document.getElementById('inp-name').value=c.name||'';
  var _inpEmail=document.getElementById('inp-email');if(_inpEmail)_inpEmail.value=c.email||'';
  var _inpPhone=document.getElementById('inp-phone');if(_inpPhone)_inpPhone.value=c.phone||'';
  var _inpLang=document.getElementById('inp-lang');if(_inpLang)_inpLang.value=c.lang||'el';
  var _inpGroup=document.getElementById('inp-group');
  if(_inpGroup){
    var _groupNames=getAllGroupNames();
    if(c.group && _groupNames.indexOf(c.group)===-1) _groupNames.push(c.group); // παλιά/αρχειοθετημένη τιμή — μη χαθεί σιωπηλά
    var _groupOptsHtml='<option value=""'+(!c.group?' selected':'')+'>— Χωρίς ομάδα —</option>';
    _groupNames.forEach(function(g){_groupOptsHtml+='<option value="'+esc(g)+'"'+(c.group===g?' selected':'')+'>'+esc(g)+'</option>';});
    _groupOptsHtml+='<option value="__new__">+ Νέα ομάδα…</option>';
    _inpGroup.innerHTML=_groupOptsHtml;
  }
  document.getElementById('inp-sex').value=c.sex||'';
  var _inpBirthdate=document.getElementById('inp-birthdate');if(_inpBirthdate)_inpBirthdate.value=(c.birthDate&&/^\d{4}-\d{2}-\d{2}$/.test(c.birthDate))?c.birthDate:'';
  updateAgeDisplay();
  document.getElementById('inp-weight').value=c.weight||'';
  document.getElementById('inp-height').value=c.height||'';
  var afInp0=document.getElementById('inp-activity-factor');
  if(afInp0){var _palByKey={sed:1.2,light:1.375,mod:1.55,active:1.725};afInp0.value=(c.activityFactor>0)?c.activityFactor:(_palByKey[c.activity]||'');}
  // ✅ Update goal display (numeric adjuster)
  var goalVal = (typeof c.goal === 'string' && !isNaN(parseInt(c.goal))) ? parseInt(c.goal) : 0;
  document.getElementById('inp-goal').value=goalVal;
  var goalDisplay=document.getElementById('goal-display');
  if(goalDisplay) goalDisplay.textContent = (goalVal >= 0 ? '+' : '') + goalVal;
  var inpDietType=document.getElementById('inp-dietType');if(inpDietType)inpDietType.value=c.dietType||'normal';
  var inpFormula=document.getElementById('inp-formula');if(inpFormula)inpFormula.value=c.formula||'mifflin';
  var inpBf=document.getElementById('inp-bf');if(inpBf)inpBf.value=c.bf||'';
  var inpLm=document.getElementById('inp-leanmass');if(inpLm)inpLm.value=c.leanmass||'';
  var inpSport=document.getElementById('inp-sport');if(inpSport)inpSport.value=c.sport||'';
  var inpPref=document.getElementById('inp-preferences');if(inpPref)inpPref.value=c.preferences||'';

  // ✅ ADD EVENT LISTENERS
  document.getElementById('inp-name').oninput=function(){upd('name',this.value);refreshGenChecklist();};
  if(_inpEmail)_inpEmail.oninput=function(){upd('email',this.value.trim());};
  if(_inpPhone)_inpPhone.oninput=function(){upd('phone',this.value.trim());};
  if(_inpLang)_inpLang.onchange=function(){upd('lang',this.value);};
  if(_inpGroup){
    var _groupNewRow=document.getElementById('inp-group-new-row');
    var _groupNewInput=document.getElementById('inp-group-new');
    _inpGroup.onchange=function(){
      if(this.value==='__new__'){
        _groupNewRow.style.display='flex';
        _groupNewInput.value='';
        _groupNewInput.focus();
      } else {
        _groupNewRow.style.display='none';
        upd('group',this.value);
      }
    };
    var _confirmNewGroup=document.getElementById('inp-group-new-confirm');
    if(_confirmNewGroup)_confirmNewGroup.onclick=function(){
      var name=_groupNewInput.value.trim();
      if(!name) return;
      // αν υπάρχει ήδη ίδια ομάδα (διαφορετικά κεφαλαία/κενά), χρησιμοποίησε την υπάρχουσα ακριβή τιμή
      // αντί να δημιουργήσεις σχεδόν-διπλότυπο κατά λάθος
      var existing=getAllGroupNames().find(function(g){return normalizeGroupName(g)===normalizeGroupName(name);});
      upd('group',existing||name);
      renderMain();
    };
    var _cancelNewGroup=document.getElementById('inp-group-new-cancel');
    if(_cancelNewGroup)_cancelNewGroup.onclick=function(){
      _inpGroup.value=c.group||'';
      _groupNewRow.style.display='none';
    };
  }
  // ⚠️ inp-sex.onchange is (re)assigned by setupFormEventListeners() below, which always runs LAST
  // in this function and would silently clobber a handler set here (same pattern as the historical
  // duplicate rateMeal/validateClientData bugs) — the pregnancy-toggle-visibility logic for sex lives
  // there instead, see the 'inp-sex' special-case in setupFormEventListeners().
  var _bdEl=document.getElementById('inp-birthdate');
  if(_bdEl)_bdEl.onchange=function(){commitBirthdate(c);};
  var _pregCb=document.getElementById('inp-pregnant');
  if(_pregCb)_pregCb.onchange=function(){
    var on=this.checked;
    // εγκυμοσύνη και θηλασμός δεν ισχύουν μαζί — το ένα ξετσεκάρει το άλλο
    if(on && c.lactating){
      c.lactating=false;
      var lcb=document.getElementById('inp-lactating'); if(lcb) lcb.checked=false;
      var lw=document.getElementById('lact-fields-wrap'); if(lw) lw.style.display='none';
    }
    upd('pregnant',on);
    var pf=document.getElementById('preg-fields-wrap');if(pf)pf.style.display=on?'flex':'none';
    if(on) reproOfferMaintenance(c,'την εγκυμοσύνη');
  };
  var _lactCb=document.getElementById('inp-lactating');
  if(_lactCb)_lactCb.onchange=function(){
    var on=this.checked;
    if(on && c.pregnant){
      c.pregnant=false;
      var pcb=document.getElementById('inp-pregnant'); if(pcb) pcb.checked=false;
      var pfw=document.getElementById('preg-fields-wrap'); if(pfw) pfw.style.display='none';
    }
    var lw=document.getElementById('lact-fields-wrap'); if(lw) lw.style.display=on?'flex':'none';
    upd('lactating',on);
    var b=document.getElementById('lact-stage-badge'); if(b) b.textContent=lactStageBadgeText(c);
    if(on) reproOfferMaintenance(c,'τον θηλασμό');
  };
  var _delivInp=document.getElementById('inp-deliverydate');
  if(_delivInp)_delivInp.onchange=function(){
    upd('deliveryDate',this.value||'');
    var b=document.getElementById('lact-stage-badge'); if(b) b.textContent=lactStageBadgeText(c);
  };
  var _gestWeekInp=document.getElementById('inp-gestweek');
  if(_gestWeekInp)_gestWeekInp.oninput=function(){
    upd('gestationalWeek',+this.value);
    var badge=document.getElementById('preg-tri-badge');if(badge)badge.textContent=getPregTrimesterLabel(+this.value);
  };
  var _prePregWInp=document.getElementById('inp-prepregweight');
  if(_prePregWInp)_prePregWInp.oninput=function(){upd('prePregnancyWeight',+this.value);};
  document.getElementById('inp-weight').onblur=function(){upd('weight',+this.value);};
  document.getElementById('inp-height').onblur=function(){upd('height',+this.value);};
  var rmrInp=document.getElementById('inp-rmr');
  if(rmrInp){
    // ✅ Save live on every keystroke so the value is never lost if the panel
    //    re-renders (goal/activity/age change → renderMain) while RMR has focus.
    rmrInp.oninput=function(){upd('rmr',+this.value||0);};
    rmrInp.onblur=function(){upd('rmr',+this.value||0);};
  }
  var bfProfInp=document.getElementById('inp-bf');
  if(bfProfInp)bfProfInp.onblur=function(){upd('bf',+this.value||0);};
  var lmInp=document.getElementById('inp-leanmass');
  if(lmInp)lmInp.onblur=function(){upd('leanmass',+this.value||0);};
  var afInp=document.getElementById('inp-activity-factor');
  if(afInp)afInp.onchange=function(){
    var v=parseFloat(this.value);
    if(!v||v<1||v>3){showErrorToast('Η τιμή πρέπει να είναι μεταξύ 1.0 και 3.0');this.value=(getC().activityFactor||'');return;}
    setActivityFactor(v,null);
  };
  document.getElementById('inp-goal').onchange=function(){upd('goal',this.value);};
  // Sport selector — auto-update macros & show sport-specific notes & toggle conditional visibility
  var sportSel=document.getElementById('inp-sport');
  if(sportSel){
    sportSel.onchange=function(){
      upd('sport',this.value);
      updateConditionalVisibility(this.value);
      var noteDiv=document.getElementById('sport-note');
      if(this.value && SPORT_PROFILES[this.value]){
        var prof=SPORT_PROFILES[this.value];
        if(noteDiv)noteDiv.textContent=prof.notes;
        // Auto-update macro preset to match sport
        var macroPresetSel=document.querySelector('[data-preset-sel]');
        if(macroPresetSel){
          macroPresetSel.value=this.value;
          upd('macroPreset',this.value);
        }
      } else {
        if(noteDiv)noteDiv.textContent='';
      }
    };
    // Show initial sport note and set initial visibility
    updateConditionalVisibility(c.sport);
    if(c.sport && SPORT_PROFILES[c.sport]){
      var noteDiv=document.getElementById('sport-note');
      if(noteDiv)noteDiv.textContent=SPORT_PROFILES[c.sport].notes;
    }
  }
  var fSel=document.getElementById('inp-formula');
  if(fSel)fSel.onchange=function(){
    upd('formula',this.value);
    var w=document.getElementById('lbm-wrap');if(w)w.style.display=this.value==='cunningham'?'block':'none';
  };
  var lbmInp=document.getElementById('inp-lbm');
  if(lbmInp)lbmInp.oninput=function(){upd('lbm',+this.value);};
  // ✅ Allergies handler
  var allerInp=document.getElementById('inp-allergies');
  if(allerInp)allerInp.oninput=function(){upd('allergies',this.value);};
  // ✅ Preferences handler
  var prefInp=document.getElementById('inp-preferences');
  if(prefInp)prefInp.oninput=function(){upd('preferences',this.value);};
  // Week table is only rendered in tab 2 (via swTab), not here in s1.

  // ← Setup event listeners for all form inputs (CRITICAL for auto-recalculation)
  setupFormEventListeners();
}

