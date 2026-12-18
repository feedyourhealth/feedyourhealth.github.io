// js/calc/plan-energy.js
// Pure energy & plan-scaling calculations, extracted from js/app-part1.js (module split wave 3).
// calcMETkcal, calcTDEE  — take a client object, return numbers; no DOM, no shared state.
// minScaleG, scaledG, SCALE_RATIO_LO/HI, clampRatio, scalePlan, reconcileMealCaloriesAfterRemoval.
// Depends on js/data/* and js/lib/helpers.js (getPregTrimester, snapWholeG) — both load earlier.
// calcTDEE calls calcMETkcal; scalePlan calls minScaleG/scaledG/clampRatio — all in this file, defined first.

// H1 (protocol review 2026-12-18) — καθαρές θερμίδες άσκησης.
// Ainsworth 2011 / Herrmann 2024 (Compendium): μικτές kcal = MET × 3.5 × kg / 200 × λεπτά.
// Byrne 2005 (J Appl Physiol 99:1112): οι μικτές περιλαμβάνουν την κατανάλωση ηρεμίας της διάρκειας,
// που μετριέται ήδη στο BMR×1.2 → αφαιρούμε το ΠΡΑΓΜΑΤΙΚΟ BMR του πελάτη (bmr/1440 ανά λεπτό), όχι
// το «1 MET» (3.5 ml/kg/min υπερεκτιμά την ηρεμία στην παχυσαρκία). Χωρίς BMR → fallback 1 MET.
function metSessionKcal(ma,kg,bmr){
  var gross=(+ma.met||0)*3.5*kg/200*(+ma.mins||0);
  var restPerMin=bmr>0?bmr/1440:kg*3.5/200;
  return {gross:gross, net:Math.max(0,gross-restPerMin*(+ma.mins||0))};
}
function calcMETkcal(c,bmr){
  // Returns weekly, daily avg, perTrainDay, byDay[0..6] — ΚΑΘΑΡΕΣ kcal (για ενέργεια/TDEE/EA) —
  // και byDayGross[0..6] — μικτές kcal (για το φορτίο υδατανθράκων, LOAD_BANDS σε MET-ώρες).
  if(!c.metActivities||!c.metActivities.length)return{weekly:0,daily:0,perTrainDay:0,byDay:[0,0,0,0,0,0,0],byDayGross:[0,0,0,0,0,0,0]};
  var weekly=0;
  var byDay=[0,0,0,0,0,0,0];
  var byDayGross=[0,0,0,0,0,0,0];
  c.metActivities.forEach(function(ma){
    var k=metSessionKcal(ma,c.weight||80,bmr);
    // New format: ma.days = [0,2,4] specific day indices
    // Old format: ma.daysPerWeek = number (backward compat)
    var dList=ma.days;
    if(!dList){
      // Backward compat: spread over first N train days, or just first N days
      var n=ma.daysPerWeek||3;
      dList=[];
      var td=c.trainDays||[];
      for(var i=0;i<7&&dList.length<n;i++){if(td[i])dList.push(i);}
      if(!dList.length){for(var i=0;i<n&&i<7;i++)dList.push(i);}
    }
    dList.forEach(function(d){byDay[d]+=k.net;byDayGross[d]+=k.gross;weekly+=k.net;});
  });
  var numTrainDays=(c.trainDays||[]).filter(function(x){return x;}).length;
  var perTrainDay=numTrainDays>0?Math.round(weekly/numTrainDays):Math.round(weekly/7);
  return{weekly:Math.round(weekly),daily:Math.round(weekly/7),perTrainDay:perTrainDay,
    byDay:byDay.map(function(k){return Math.round(k);}),
    byDayGross:byDayGross.map(function(k){return Math.round(k);})};
}
// Κατώτατος ημερήσιος θερμιδικός στόχος σε εγκυμοσύνη/θηλασμό (2026-10-14) — ποτέ κάτω από αυτό,
// ακόμα κι αν ο διαιτολόγος κρατήσει στόχο απώλειας.
var REPRO_KCAL_FLOOR=1800;
// Ο στόχος (kcal/ημ. πάνω/κάτω από το TDEE) όπως τον διαβάζει το calcTDEE — αριθμός (-500..+500) ή
// παλιές τιμές loss/maintain/gain/mild. Ξεχωριστή συνάρτηση ώστε να τη χρησιμοποιούν και οι έλεγχοι
// ασφαλείας εγκυμοσύνης/θηλασμού (getPregnancySafetyFlags) χωρίς να ξαναγράφουν τη λογική.
function clientGoalDelta(c){
  if(!c) return 0;
  // ✅ NEW: Check if goal is numeric (new format: -500 to +500) — accept both string and number
  if((typeof c.goal === 'string' || typeof c.goal === 'number') && !isNaN(parseInt(c.goal))) return parseInt(c.goal);
  // Support for custom clientgoalDelta override (set in client object if needed)
  if(c.customGoalDelta!=null) return c.customGoalDelta;
  // Fallback to old format (loss/maintain/gain strings)
  var def={mild:-250,loss:-500,maintain:0,gain:300};
  return def[c.goal]||0;
}
// ── H3 (protocol review 2026-12-18): πρωτεΐνη σε g/kg βάρους αναφοράς ─────────────────────────────
// Jäger 2017 (ISSN position stand: protein and exercise, JISSN 14:20)· Thomas 2016 (ACSM/AND/DC,
// MSSE 48:543): οι ανάγκες σε πρωτεΐνη εκφράζονται σε g/kg, όχι σε % θερμίδων — με % ένας
// μεγαλόσωμος πελάτης παίρνει υπερβολική και ένας μικρόσωμος σε έλλειμμα ανεπαρκή.
// Βάρος αναφοράς: πραγματικό (εγκυμοσύνη: προ εγκυμοσύνης). Το H4 θα προσθέσει το προσαρμοσμένο για BMI≥30.
// H4 (2026-12-18): ενήλικες με ΔΜΣ ≥30 → βάρος αναφοράς πρωτεΐνης ΟΧΙ το πραγματικό:
//   'adjusted' (προεπιλογή): Devine IBW + 0.4 × (βάρος − IBW)  (Krenitsky 2005· ASPEN/ADA πρακτική)
//   'bmi30':                 βάρος που αντιστοιχεί σε ΔΜΣ 30 = 30 × ύψος²
// Ανήλικοι (<18) και ΔΜΣ <30 → πραγματικό (ή προ εγκυμοσύνης). Αφορά ΜΟΝΟ την πρωτεΐνη
// (BMR/ενέργεια, λίπος 0.5 g/kg, ενυδάτωση μένουν στο πραγματικό βάρος).
function devineIBW(sex, heightCm){
  var inch=heightCm/2.54;
  return (sex==='F'?45.5:50)+2.3*(inch-60);
}
// ΔΜΣ ≥30 αλλά %λίπους ΚΑΤΩ από το όριο παχυσαρκίας Gallagher 2000 για ηλικία/φύλο (bf-norms.js obeseLo:
// Α 25/28/30, Γ 39/40/42) → μυώδης, όχι παχύσαρκος· ο ΔΜΣ τον ταξινομεί λάθος. Όχι σε εγκυμοσύνη
// (το %λίπους δεν ερμηνεύεται). ΜΟΝΟ με άθλημα: στην παχυσαρκία οι δερματοπτυχές υποεκτιμούν το %λίπους,
// οπότε χωρίς άθλημα ΔΜΣ ≥30 → προσαρμοσμένο + Mifflin ό,τι κι αν δείχνει το %λίπους. Επιστρέφει {lean, obeseLo, bf} ή null όταν δεν υπάρχει %λίπους/ηλικία.
function bfBelowObeseLo(c){
  if(!c || c.pregnant || !c.sport || !(c.bf>0) || typeof bfHealthByAge!=='function') return null;
  var g=bfHealthByAge(+c.bf, c.sex, +c.age);
  if(!g) return null;
  return {lean:(+c.bf)<g.obeseLo, obeseLo:g.obeseLo, bf:+c.bf};
}
function proteinRefWeight(c){
  var preg=!!(c && c.pregnant && c.prePregnancyWeight>0);
  var kg=preg?+c.prePregnancyWeight:((c&&c.weight>0)?+c.weight:0);
  var out={kg:kg, basis:preg?'προ εγκυμοσύνης':'πραγματικό', mode:'actual', actualKg:kg, bmi:null, ibw:null, obese:false, auto:true, note:''};
  var h=+(c&&c.height)||0, age=+(c&&c.age)||0;
  if(!(kg>0) || !(h>0)) return out;
  var m=h/100; out.bmi=+(kg/(m*m)).toFixed(1);
  // Review M-2: ηλικία που λείπει (0/null) = ΕΝΗΛΙΚΑΣ, ίδιο με το isMinor του calcTDEE (προειδοποίηση εκεί)
  if((age>0 && age<18) || kg/(m*m)<30) return out;
  out.obese=true;                                   // ενήλικας με ΔΜΣ ≥30 → εμφανίζεται ο επιλογέας
  var pp=preg?' προ εγκυμοσύνης':'';
  var mode=c.protRefMode;
  if(mode==='adjusted'||mode==='bmi30'||mode==='actual') out.auto=false;   // ρητή επιλογή — πάντα κερδίζει
  else {
    var lb=bfBelowObeseLo(c);
    if(lb && lb.lean){ mode='actual'; out.note='ΔΜΣ ≥30 αλλά %λίπους εκτός παχυσαρκίας — πραγματικό βάρος'; }
    else mode='adjusted';
  }
  if(mode==='actual'){ out.mode='actual'; return out; }
  if(mode==='bmi30'){
    out.kg=Math.round(30*m*m*10)/10; out.mode='bmi30'; out.basis='ΔΜΣ 30'+pp;
  } else {
    var ibw=devineIBW(c.sex,h);
    out.ibw=Math.round(ibw*10)/10;
    out.kg=Math.round((ibw+0.4*(kg-ibw))*10)/10; out.mode='adjusted'; out.basis='προσαρμοσμένο'+pp;
  }
  return out;
}
// Re-review #8 (L12): ΕΤΙΚΕΤΑ εξίσωσης για οθόνη/PDF — <18 = «FAO/WHO/UNU 1985» (οι συντελεστές είναι αυτοί).
// Το αποθηκευμένο t.bmrMethod ΔΕΝ αλλάζει (το διαβάζει το «Οι στόχοι άλλαξαν» — _poBmrMethod).
function bmrMethodLabel(t){
  if(!t) return 'Mifflin-St Jeor';
  if(t.isMinor && !t.usedRMR && t.bmrMethod==='Schofield (παιδιά/έφηβοι)') return 'FAO/WHO/UNU 1985';
  return t.bmrMethod||'Mifflin-St Jeor';
}
// Re-review #4: ελλιπή στοιχεία (ηλικία/ύψος) — μη-μπλοκαριστικές ενδείξεις. Ύψος μόνο όταν υπάρχει βάρος
// (ο νέος, άδειος πελάτης δεν «φωνάζει»). [{type, key, short, msg}]
function missingDataWarnings(c){
  var out=[];
  if(!c) return out;
  if(!(c.age>0)) out.push({type:'warn',key:'age',short:'Λείπει ημ. γέννησης',msg:'⚠️ Λείπει ημερομηνία γέννησης — ο υπολογισμός γίνεται ως ενήλικας.'});
  if(c.weight>0 && !(c.height>0)) out.push({type:'warn',key:'height',short:'Λείπει ύψος',msg:'⚠️ Λείπει ύψος — πρωτεΐνη σε πραγματικό βάρος (δεν υπολογίζεται ΔΜΣ / βάρος αναφοράς).'});
  return out;
}
// Εύρος g/kg του preset (ή του αθλήματος) — null για «Προσαρμοσμένο». Ένα ρητό preset ≠ balanced
// κερδίζει· αλλιώς μετρά το άθλημα· αλλιώς balanced.
function proteinRangeFor(c){
  if(!c) return null;
  var MP=(typeof MACRO_PRESETS!=='undefined')?MACRO_PRESETS:{}, SP=(typeof SPORT_PROFILES!=='undefined')?SPORT_PROFILES:{};
  var pr=c.macroPreset||'balanced';
  if(pr==='custom') return null;
  function mk(g,label){ return g?{lo:g.lo,hi:g.hi,def:g.def,label:label}:null; }
  if(MP[pr] && pr!=='balanced' && MP[pr].pGkg) return mk(MP[pr].pGkg, MP[pr].label);
  if(c.sport && SP[c.sport] && SP[c.sport].pGkg) return mk(SP[c.sport].pGkg, SP[c.sport].name);
  if(SP[pr] && SP[pr].pGkg) return mk(SP[pr].pGkg, SP[pr].name);
  if(MP.balanced && MP.balanced.pGkg) return mk(MP.balanced.pGkg, MP.balanced.label);
  return {lo:0.8,hi:1.2,def:1.0,label:'Ισορροπημένο'};
}
// Πηγή του g/kg: 'renal' (νεφρικό — υπερισχύει του preset), 'manual' (πληκτρολογημένο), 'reviewed'
// (ο διαιτολόγος κράτησε την τιμή μετά τον έλεγχο), 'migrated' (μετατροπή από το παλιό %),
// 'preset' (προεπιλογή preset/αθλήματος), 'legacy' (παλιός πελάτης, όχι ακόμα μετατροπή → ίδια γραμμάρια με πριν).
function clientProteinInfo(c){
  var range=proteinRangeFor(c);
  var renal=!!(c && c.medConditions && c.medConditions.renal);
  var repro=!!(c && (c.pregnant || c.lactating));
  // Review M-1: <18 με νεφρικό → καμία αυτόματη αλλαγή (παιδιατρική ΧΝΝ: η πρωτεΐνη δεν περιορίζεται — ανάπτυξη)
  var minor=!!(c && c.age>0 && c.age<18);
  // Review M-3: εγκυμοσύνη/θηλασμός → το εύρος δεν πέφτει κάτω από το ελάχιστο 1.1 / 1.3 g/kg (IOM DRI)·
  // έτσι η προεπιλογή (που ανεβαίνει στο ελάχιστο) δεν σημαίνεται «εκτός εύρους».
  // Re-review #2: το πάνω όριο ≥ ελάχιστο + 0.4 (όχι εύρος μιας τιμής 1,3–1,3) → εγκυμοσύνη 1.1–1.5,
  // θηλασμός 1.3–1.7 στα presets 0.8–1.2· η ετικέτα δείχνει γιατί μετακινήθηκε το εύρος.
  var reproFloor=(c && c.pregnant)?1.1:((c && c.lactating)?1.3:0);
  if(range && reproFloor){
    range={lo:Math.max(range.lo,reproFloor), hi:Math.max(range.hi,Math.round((reproFloor+0.4)*10)/10), def:Math.max(range.def,reproFloor),
      label:range.label+(c.pregnant?' (εγκυμοσύνη)':' (θηλασμός)'), reproFloor:reproFloor};
  }
  // KDIGO 2024: 0.8 g/kg — εκτός αν ο διαιτολόγος έγραψε δική του τιμή· σε εγκυμοσύνη/θηλασμό καμία
  // αυτόματη αλλαγή (απαιτείται νεφρολόγος/μαιευτήρας — βλ. H5).
  // H5: το 0.8 είναι ΠΡΟΕΠΙΛΟΓΗ — τιμή που γράφτηκε ενώ ήταν ενεργό το νεφρικό (c.protGkgRenal) = οδηγία
  // νεφρολόγου ('renal-manual')· παλιότερη χειροκίνητη τιμή (πριν το νεφρικό) ΔΕΝ υπερισχύει του 0.8.
  if(renal && !repro && !minor){
    if(c.protGkgSrc==='manual' && c.protGkgRenal && c.protGkg>0) return {gkg:+c.protGkg, src:'renal-manual', range:range};
    return {gkg:0.8, src:'renal', range:range};
  }
  if(c && c.protGkg>0) return {gkg:+c.protGkg, src:c.protGkgSrc||'migrated', range:range};
  // Προεπιλογή preset — ποτέ κάτω από το ελάχιστο εγκυμοσύνης 1.1 / θηλασμού 1.3 g/kg (IOM DRI)
  if(c && c.protGkgSrc==='preset'){
    var def=Math.max(range?range.def:1.0, reproFloor);
    return {gkg:def, src:'preset', range:range};
  }
  return {gkg:null, src:'legacy', range:range};
}
// H5 (2026-12-18): στόχος ενυδάτωσης — ΜΟΝΗ πηγή για οθόνη, PDF, Word και link πελάτη.
// {ml, trainMl, auto, note, renal}. Βάρος×35 ml (+700 θηλασμός)· προπόνηση +500 ml/ώρα (μέγιστη ώρα
// προπονητικής μέρας). Νεφρικό: ΚΑΝΕΝΑΣ αυτόματος στόχος (KDIGO 2024) — μόνο ό,τι όρισε ο νεφρολόγος
// (c.hydNephroMl), αλλιώς ml=null με σημείωση «σύμφωνα με τον νεφρολόγο».
function getHydrationTarget(c){
  if(c && c.medConditions && c.medConditions.renal){
    var nm=(+c.hydNephroMl>0)?Math.round(+c.hydNephroMl):null;
    return {ml:nm, trainMl:nm, auto:false, renal:true, note:'σύμφωνα με τον νεφρολόγο'};
  }
  var w=(c && c.weight>0)?+c.weight:70;
  var base=Math.round(w*35);
  var maxTrainHrs=0;
  if(c && c.trainHoursByDay){
    for(var i=0;i<7;i++){ if(c.trainDays&&c.trainDays[i]&&(c.trainHoursByDay[i]||0)>maxTrainHrs) maxTrainHrs=c.trainHoursByDay[i]; }
  }
  if(maxTrainHrs===0) maxTrainHrs=(c&&c.trainHoursPerDay)||1;
  // 🤱 Θηλασμός: +700 ml/ημ. (περίπου όσο το γάλα που παράγεται — IOM AI νερού 3.8 vs 2.7 L)
  if(c && !c.pregnant && c.lactating) base+=700;
  return {ml:base, trainMl:Math.round(base+maxTrainHrs*500), auto:true, note:''};
}
function calcTDEE(c){
  var bmr;
  var t={}; // Initialize tracking object for BMR method and FFM
  var bmrWarnings=[]; // H2: προειδοποιήσεις επιλογής εξίσωσης — μπαίνουν στο warnings[] παρακάτω
  var isMinor=(c.age!=null && c.age>0 && c.age<18); // don't coerce a not-yet-entered age to 0 and misclassify as a minor
  var growthAdd=0;

  // ✅ NEW: PRIORITY 0 - Use measured RMR from indirect calorimetry if available
  if(c.rmr && c.rmr > 0){
    bmr = Math.round(c.rmr);
    t.bmrMethod = 'RMR (Εργαστηριακή Μέτρηση)';
    t.ffmUsed = null;
    t.usedRMR = true;
  } else {
  t.usedRMR = false;
  if(isMinor){
    // Schofield (1985) equations — validated for children/adolescents; Mifflin is NOT valid under 18
    var w=c.weight||60;
    if(c.sex==='M'){
      if(c.age<3)bmr=60.9*w-54;
      else if(c.age<10)bmr=22.7*w+495;
      else bmr=17.5*w+651;
    } else {
      if(c.age<3)bmr=61.0*w-51;
      else if(c.age<10)bmr=22.5*w+499;
      else bmr=12.2*w+746;
    }
    bmr=Math.round(bmr);
    t.bmrMethod='Schofield (παιδιά/έφηβοι)';
    t.ffmUsed=null;
    // DRI growth allowance on top of activity needs (not BMR)
    growthAdd=c.age<11?100:(c.age<15?150:200);
  } else {
    // H2 (protocol review 2026-12-18) — επιλογή εξίσωσης BMR για ενήλικες. Σειρά προτεραιότητας:
    //   μετρημένο RMR > <18 ετών FAO/WHO/UNU (πιο πάνω) > ρητή επιλογή διαιτολόγου >
    //   Cunningham αν άθλημα ΚΑΙ BMI<30 ΚΑΙ υπάρχει %λίπους/άλιπη μάζα > Mifflin-St Jeor.
    // Πριν: κάθε %λίπους άλλαζε ΣΙΩΠΗΛΑ σε Katch-McArdle — ακόμα και σε παχυσαρκία, όπου το %λίπους
    // από πτυχόμετρο είναι εκτός εύρους εγκυρότητας.
    // Mifflin-St Jeor: Mifflin 1990· η πιο αξιόπιστη σε άτομα με/χωρίς παχυσαρκία, με ΠΡΑΓΜΑΤΙΚΟ βάρος
    //   (Frankenfield 2005, JADA 105:775· AND 2023).
    // Cunningham: Cunningham 1980· η πιο ακριβής σε προπονημένους αθλητές (Thompson & Manore 1996,
    //   JADA 96:30· Jagim 2018, JSCR 32:1875).
    // Katch-McArdle: McArdle, Katch & Katch 1996 — μόνο αν επιλεγεί ρητά.
    // Σε εγκυμοσύνη: βάρος προ εγκυμοσύνης (η εξίσωση δεν είναι επικυρωμένη στο τρέχον βάρος· η
    // επιπλέον ανάγκη μπαίνει ξεχωριστά ως pregAdd).
    var bmrW=(c.pregnant&&c.prePregnancyWeight>0)?c.prePregnancyWeight:c.weight;
    // Άλιπη μάζα: μετρημένη (c.leanmass) > από %λίπους (clamp 3–60 όπως το #inp-bf) > c.lbm (tracker/χειροκίνητη)
    var lbmKg=0, lbmSrc='';
    if(c.leanmass>0){ lbmKg=+c.leanmass; lbmSrc='μετρημένη'; }
    else if((c.bf||0)>0 && bmrW>0){ lbmKg=bmrW*(1-Math.max(3,Math.min(60,c.bf))/100); lbmSrc='%λίπους'; }
    else if(c.lbm>0){ lbmKg=+c.lbm; lbmSrc='άλιπη μάζα'; }
    var hM=(c.height>0)?c.height/100:0;
    var bmiNow=(hM>0&&bmrW>0)?bmrW/(hM*hM):0;
    // Ρητή επιλογή: c.formulaManual (από τον επιλογέα), ή μια μη-προεπιλεγμένη τιμή (katch/cunningham)
    // που μπορεί να προέρχεται μόνο από επιλογή — το 'mifflin' είναι η προεπιλογή κάθε νέου πελάτη.
    var bfLean=bfBelowObeseLo(c);
    var explicit=null;
    if(c.formulaManual && ['mifflin','katch','cunningham'].indexOf(c.formula)!==-1) explicit=c.formula;
    else if(c.formula==='katch'||c.formula==='cunningham') explicit=c.formula;
    var eq;
    if(explicit){
      eq=explicit;
      t.bmrReason='επιλογή διαιτολόγου';
      if(eq!=='mifflin' && !(lbmKg>0)){
        bmrWarnings.push({type:'warn',msg:'⚠️ Επιλέχθηκε '+(eq==='katch'?'Katch-McArdle':'Cunningham')+' χωρίς %λίπους/άλιπη μάζα — υπολογίστηκε με Mifflin-St Jeor.'});
        eq='mifflin'; t.bmrReason='προεπιλογή (λείπει άλιπη μάζα)';
      }
    } else if(c.sport && bmiNow>0 && lbmKg>0 && (bmiNow<30 || (bfLean && bfLean.lean))){
      // ΔΜΣ ≥30 με %λίπους κάτω από το όριο παχυσαρκίας Gallagher = μυώδης αθλητής → και πάλι Cunningham
      eq='cunningham'; t.bmrReason=bmiNow<30?'αθλητής, BMI<30, υπάρχει %λίπους':'αθλητής, BMI '+bmiNow.toFixed(1)+' αλλά %λίπους '+bfLean.bf+' < '+bfLean.obeseLo+' (Gallagher)';
    } else {
      eq='mifflin'; t.bmrReason='προεπιλογή';
    }
    if(eq!=='mifflin' && bmiNow>30 && !(bfLean && bfLean.lean)){
      bmrWarnings.push({type:'warn',msg:'⚠️ '+(eq==='katch'?'Katch-McArdle':'Cunningham')+' με BMI '+bmiNow.toFixed(1)+': βασίζεται σε %λίπους από πτυχόμετρο, εκτός εύρους εγκυρότητας σε παχυσαρκία — προτιμήστε Mifflin-St Jeor (Frankenfield 2005).'});
    }
    t.bmrEq=eq;
    if(eq==='cunningham'){
      bmr=500+22*lbmKg;
      t.bmrMethod='Cunningham';
      t.ffmUsed=+lbmKg.toFixed(1); t.ffmSrc=lbmSrc;
    } else if(eq==='katch'){
      bmr=370+21.6*lbmKg;
      t.bmrMethod='Katch-McArdle';
      t.ffmUsed=+lbmKg.toFixed(1); t.ffmSrc=lbmSrc;
    }
    // Mifflin-St Jeor
    else {
      // Mifflin-St Jeor (default) — σε εγκυμοσύνη χρησιμοποιούμε το βάρος προ εγκυμοσύνης όταν υπάρχει
      // (το BMR εξίσωσης δεν είναι επικυρωμένο πάνω σε εγκυμονούσα φυσιολογία με το τρέχον βάρος·
      // η επιπλέον ενεργειακή ανάγκη προστίθεται ξεχωριστά παρακάτω μέσω pregAdd, βάσει IOM/DRI ανά τρίμηνο)
      // Guard: while the dietitian is still typing, weight/height/age can be undefined/null.
      // Raw Mifflin then yields NaN (missing field) or a silent over-estimate (null age → 0).
      // Flag the result as incomplete so the live editor preview can show "—", and compute
      // with neutral placeholders so nothing downstream sees NaN.
      if(!(bmrW>0)||!(c.height>0)||!(c.age>0)) t.incomplete=true;
      var _mw=bmrW>0?bmrW:70, _mh=c.height>0?c.height:170, _ma=c.age>0?c.age:30;
      bmr=c.sex==='M'?10*_mw+6.25*_mh-5*_ma+5:10*_mw+6.25*_mh-5*_ma-161;
      t.bmrMethod='Mifflin-St Jeor';
      t.ffmUsed=null;
    }
  }
  }  // Close else block for RMR check

  // ✅ Εγκυμοσύνη: επιπλέον θερμίδες ανά τρίμηνο πάνω από το TDEE (IOM/National Academies DRI for Energy)
  // Α' τρίμηνο +0, Β' +340, Γ' +452 kcal/ημέρα — εφαρμόζεται ΚΑΘΕ ημέρα (όχι μόνο ημέρες ξεκούρασης, σε αντίθεση με το growthAdd)
  var pregTri=c.pregnant?getPregTrimester(c.gestationalWeek):null;
  var pregAdd=pregTri===3?452:(pregTri===2?340:0);
  // 🤱 Θηλασμός (2026-10-14): +330 kcal (0–6 μήνες) / +400 kcal (7+ μήνες), IOM/DRI — βλ. getLactationInfo.
  // Δεν συνδυάζεται με την εγκυμοσύνη (αν είναι τσεκαρισμένα και τα δύο, μετρά η εγκυμοσύνη).
  var lactInfo=(!c.pregnant && c.lactating && typeof getLactationInfo==='function')?getLactationInfo(c):null;
  var lactAdd=lactInfo?lactInfo.add:0;
  var reproAdd=pregAdd+lactAdd;

  var tdee;
  var metKcal=calcMETkcal(c,bmr); // H1: καθαρές kcal με το BMR του πλάνου (RMR / Schofield / εξίσωση)
  var usedMET=c.metActivities&&c.metActivities.length>0;
  var neat=Math.round(bmr*1.2);// NEAT = BMR × 1.2 (basic daily movement)
  var exerciseKcal=metKcal.daily;// Exercise from MET or estimated
  // CRITICAL: Check for double counting between Activity Factor and MET
  var hasDoubleCountingRisk=false;
  // Standard PAL presets (FAO/WHO/UNU-style bands) — quick-fill values shown as buttons in the UI.
  // c.activityFactor (typed by the dietitian, e.g. to match a specific job) always wins when set.
  var act={sed:1.2,light:1.375,mod:1.55,active:1.725};
  var totalMultiplier=(c.activityFactor>0)?c.activityFactor:(act[c.activity]||1.2);
  if(usedMET){
    // MET-based: TDEE = NEAT + daily average exercise kcal
    tdee=neat+metKcal.daily;
    // WARNING: If Activity Factor > 1.2 (sedentary/NEAT baseline), there's risk of double counting
    // Activity Factor already includes exercise estimate
    if(totalMultiplier>1.2){
      hasDoubleCountingRisk=true;
    }
  } else {
    // Activity factor method: factor includes both NEAT and exercise estimates
    tdee=Math.round(bmr*totalMultiplier);
    // Estimate exercise kcal above the sedentary/NEAT baseline (1.2)
    exerciseKcal=Math.round(Math.max(0,(totalMultiplier-1.2)*bmr));
  }
  tdee=Math.round(tdee);
  var goalDelta=clientGoalDelta(c);
  // Per-day MET targets: each day gets its own exercise kcal based on assigned activities
  // Growth allowance (DRI requirement for minors) applies every day, training or rest —
  // matches trainTargetByDay/target below, which already include it every day.
  // reproAdd = εγκυμοσύνη (ανά τρίμηνο) ή θηλασμός — κι αυτά κάθε μέρα.
  var baseTDEE=neat;
  var restTarget=usedMET?baseTDEE+goalDelta+growthAdd+reproAdd:tdee+goalDelta+growthAdd+reproAdd;
  var trainTarget=usedMET?baseTDEE+metKcal.perTrainDay+goalDelta+growthAdd+reproAdd:tdee+goalDelta+growthAdd+reproAdd;
  var trainTargetByDay=[];
  for(var tdi=0;tdi<7;tdi++){
    if(usedMET){
      // MET-based: NEAT + per-day exercise + goal + growth (every day)
      trainTargetByDay.push(Math.round(baseTDEE+metKcal.byDay[tdi]+goalDelta+growthAdd+reproAdd));
    } else {
      // Activity factor-based: same for all days (TDEE already has avg activity)
      trainTargetByDay.push(Math.round(tdee+goalDelta+growthAdd+reproAdd));
    }
  }
  // 🛡️ SAFETY FLOOR: mirror the per-day floor in makeDayTgtDefaults (js/app-part2.js) HERE too.
  // Without this, an aggressive flat deficit on a low-BMR client (elderly/small/sedentary) could
  // make this function's own target/restTarget/trainTarget/macros drop below BMR, while the actual
  // generated meal plan (c.dayTargets) is already floored — a dietitian-facing summary that
  // contradicts the plan actually being served. Use the same rounded BMR exposed as t.bmr below.
  // 🤰🤱 Σε εγκυμοσύνη/θηλασμό το κατώτατο όριο είναι τουλάχιστον REPRO_KCAL_FLOOR (2026-10-14).
  var reproFloor=(c.pregnant||lactInfo)?REPRO_KCAL_FLOOR:0;
  var bmrFloor=Math.max(Math.round(bmr), reproFloor);
  var reproFloorApplied=false;
  if(bmrFloor){
    if(reproFloor && Math.min(restTarget,trainTarget,Math.min.apply(null,trainTargetByDay))<reproFloor && Math.round(bmr)<reproFloor) reproFloorApplied=true;
    restTarget=Math.max(restTarget,bmrFloor);
    trainTarget=Math.max(trainTarget,bmrFloor);
    trainTargetByDay=trainTargetByDay.map(function(v){return Math.max(v,bmrFloor);});
  }
  // ✅ CORRECTED: Single target = average of daily targets
  // This is scientifically correct because:
  // - Growth allowance is applied every day (DRI requirement)
  // - Exercise varies per day (MET or constant activity)
  // - Average gives the weekly balance
  var totalKcal=0;
  for(var tti=0;tti<7;tti++){totalKcal+=trainTargetByDay[tti];}
  var target=Math.round(totalKcal/7);
  // H5: ενυδάτωση από ΕΝΑ σημείο (getHydrationTarget) — νεφρικό → χωρίς αυτόματο στόχο
  var hyd=getHydrationTarget(c);
  var baseHydration=hyd.ml, trainHydration=hyd.trainMl;
  // H3 (2026-12-18) — protein-first: 1) πρωτεΐνη = g/kg × βάρος αναφοράς (Jäger 2017· Thomas 2016)
  // 2) λίπος = % θερμίδων, με κατώφλι max(20% kcal, 0.5 g/kg πραγματικού βάρους) 3) υδατάνθρακες = υπόλοιπο.
  // Παλιός πελάτης χωρίς g/kg ('legacy'): ίδια γραμμάρια με πριν (target × macroP%), ώσπου η εφάπαξ
  // μετατροπή (runProteinGkgMigration) να αποθηκεύσει το αντίστοιχο g/kg.
  var pRef=proteinRefWeight(c);
  var pInfo=clientProteinInfo(c);
  var protG;
  if(pInfo.gkg!=null && pRef.kg>0) protG=Math.round(pInfo.gkg*pRef.kg);
  else protG=Math.round(target*((c.macroP!=null?c.macroP:25)/100)/4);
  var fPctIn=(c.macroF!=null?c.macroF:25)/100;
  var fatFloorG=Math.max(Math.round(target*0.20/9), Math.round(0.5*(c.weight||0)));
  var fatG, carbG;
  if(c.dietType==='keto'){
    // Κετογονική: οι υδατάνθρακες μένουν σταθερό χαμηλό % (macroC, προεπιλογή 15) και το λίπος παίρνει το υπόλοιπο.
    carbG=Math.round(target*((c.macroC!=null?c.macroC:15)/100)/4);
    fatG=Math.max(fatFloorG, Math.round((target-protG*4-carbG*4)/9));
  } else {
    fatG=Math.max(Math.round(target*fPctIn/9), fatFloorG);
    carbG=Math.max(0,Math.round((target-protG*4-fatG*9)/4)); // floor at 0 — βλ. προειδοποίηση «υδατάνθρακες = 0»
  }
  var pPct=target>0?protG*4/target:0, fPct=target>0?fatG*9/target:0, cPct=target>0?carbG*4/target:0;
  var protGperKg=pRef.kg>0?+(protG/pRef.kg).toFixed(2):0;   // g/kg ΒΑΡΟΥΣ ΑΝΑΦΟΡΑΣ
  var pGkgEff=pInfo.gkg!=null?pInfo.gkg:protGperKg;
  var pRange=pInfo.range;
  var pOutOfRange=!!(pRange && ['manual','reviewed','renal','renal-manual'].indexOf(pInfo.src)===-1
    && (pGkgEff<pRange.lo-0.005 || pGkgEff>pRange.hi+0.005));
  var renalOn=!!(c.medConditions && c.medConditions.renal);
  // Energy Availability = (target intake - exercise kcal) / LBM — RED-S screening
  var lbmForEA=c.lbm>0?c.lbm:0;
  if(!lbmForEA&&c.weightLog&&c.weightLog.length){
    var lastWL=c.weightLog.slice().sort(function(a,b){return b.date>a.date?1:-1;})[0];
    if(lastWL&&lastWL.bf>0)lbmForEA=+(lastWL.weight*(1-lastWL.bf/100)).toFixed(1);
  }
  // Fallback: use BF% from client profile if still no LBM
  if(!lbmForEA&&(c.bf||0)>0)lbmForEA=+((c.weight||80)*(1-(c.bf/100))).toFixed(1);
  var ea=null;
  // Calculate EA using actual exercise (now works with or without MET)
  if(lbmForEA>0)ea=+((target-exerciseKcal)/lbmForEA).toFixed(1);
  // VALIDATION WARNINGS
  var warnings=bmrWarnings.slice();
  if(hasDoubleCountingRisk){
    warnings.push({type:'alert',msg:'⚠️ Double Counting Risk: Χρησιμοποιείτε ΑΜΦΟΤΕΡΑ Activity Factor (×'+totalMultiplier+') ΚΑΙ MET activities. Αυτό μπορεί να υπερεκτιμήσει τον TDEE κατά 300-500 kcal. Πρόταση: Θέστε Activity="Sedentary" (1.2) όταν χρησιμοποιείτε MET.'});
  }
  // H6: διαβήτης → υδατάνθρακες 40–50% ως ήπια προειδοποίηση (ποτέ αυτόματη αλλαγή)
  var diabCarbW=(typeof getDiabetesCarbWarning==='function')?getDiabetesCarbWarning(c,carbG,target):null;
  if(diabCarbW) warnings.push({type:'warn',msg:diabCarbW.msg});
  // H3: η προειδοποίηση «χαμηλή για απώλεια» μόνο σε στόχο απώλειας και ποτέ με νεφρικό (KDIGO 2024: 0.8 g/kg).
  if(protGperKg<1.2 && goalDelta<0 && !renalOn){
    warnings.push({type:'warn',msg:'⚠️ Πρωτείνη χαμηλή: '+protGperKg+'g/kg (ελάχιστο 1.2 για απώλεια)'});
  }
  // Review M-2: λείπει ηλικία/ύψος → ορατή προειδοποίηση αντί για σιωπηλή προεπιλογή.
  // Re-review #4: ΧΩΡΙΣ μπλοκάρισμα — σε ξεχωριστό dataWarnings (badge στον πελάτη + λίστα ευρημάτων),
  // όχι στο warnings που γίνεται confirm στη δημιουργία πλάνου (calorieConsistencyCheck).
  var dataWarnings=missingDataWarnings(c);
  var renalMinor=renalOn && isMinor && !(c.pregnant || c.lactating);
  if(renalMinor){
    warnings.push({type:'alert',msg:'🫘 Ανήλικος με νεφρική επιβάρυνση — απαιτείται νεφρολόγος. Καμία αυτόματη αλλαγή πρωτεΐνης ή νατρίου (παιδική ΧΝΝ: η πρωτεΐνη δεν περιορίζεται λόγω ανάπτυξης· μπορεί να υπάρχει απώλεια αλατιού).'});
  }
  if(renalOn && (c.pregnant || c.lactating)){
    warnings.push({type:'alert',msg:'🫘 Νεφρική επιβάρυνση + '+(c.pregnant?'εγκυμοσύνη':'θηλασμός')+': καμία αυτόματη αλλαγή πρωτεΐνης/νατρίου — απαιτείται νεφρολόγος/μαιευτήρας.'});
  }
  if(renalOn && !renalMinor && protGperKg>1.3){
    warnings.push({type:'alert',msg:'🫘 Νεφρική επιβάρυνση: πρωτεΐνη '+protGperKg+' g/kg — πάνω από το όριο 1.3 g/kg (KDIGO 2024).'});
  }
  // H3: πρωτεΐνη + λίπος ξεπερνούν τις θερμίδες → οι υδατάνθρακες κόβονται στο 0 και το πλάνο δεν «κλείνει».
  // Κετογονική: οι υδατάνθρακες είναι σταθεροί, οπότε μετρά το σύνολο (ανοχή 9 kcal για στρογγυλοποίηση).
  if(c.dietType==='keto' ? (protG*4+fatG*9+carbG*4>target+9) : (protG*4+fatG*9>target)){
    warnings.push({type:'alert',msg:(c.dietType==='keto'
      // κετογονική: οι υδατάνθρακες είναι σταθερό % — αυτό που ξεπερνιέται είναι το σύνολο θερμίδων
      ?'🔴 Κετογονική: πρωτεΐνη ('+protG+'g) + λίπος ('+fatG+'g) + υδατάνθρακες ('+carbG+'g) = '+(protG*4+fatG*9+carbG*4)+' kcal, πάνω από τον στόχο '+target+' kcal. Μείωσε το g/kg πρωτεΐνης.'
      :'🔴 Πρωτεΐνη ('+protG+'g) + λίπος ('+fatG+'g) = '+(protG*4+fatG*9)+' kcal, πάνω από τον στόχο '+target+' kcal — οι υδατάνθρακες βγαίνουν 0. Μείωσε το g/kg πρωτεΐνης ή το % λίπους.')});
  }
  if(protGperKg>3.0){
    warnings.push({type:'warn',msg:'⚠️ Πρωτείνη υψηλή: '+protGperKg+'g/kg (μέγιστο 3.0)'});
  }
  // ✅ 2026-08-01: RED-S / Energy Availability was already fully computed (`ea` above) and shown
  // as a badge (app-part2.js ~3774) + cited protocol (IOC Consensus Statement, app-part4.js) + a
  // dedicated validator entry (app-part1.js ~495-502) — but never pushed into THIS warnings[]
  // array, which is what calorieConsistencyCheck() actually reads to block/confirm BEFORE
  // "Δημιουργία πλάνου" proceeds. So a client at critical EA (e.g. a cutting combat-sports
  // athlete, or amenorrhea+underweight — confirmed live on two such test profiles) generated a
  // plan with zero interactive warning, while a merely-borderline protein% did interrupt the flow.
  // Only gate on the CRITICAL <30 tier (same threshold/copy as the existing 🔴 badge) — the 🟡
  // 30-45 "monitor" tier stays badge-only as before: live-tested, it fires for most trained
  // clients even at plain maintenance (e.g. a maintenance-goal BJJ athlete came out at EA=32),
  // so gating the confirm-dialog on it too would interrupt routine plan generation constantly
  // and risk the dietitian reflexively clicking through every warning, critical ones included.
  if(ea!=null&&ea<30){
    // Plain '<' not '&lt;' — unlike the badge (set via innerHTML), this message is read by
    // calorieConsistencyCheck() into a confirm dialog / error toast that render it as plain text
    // (textContent), which doesn't decode HTML entities — '&lt;' would show up literally.
    // ✅ 2026-08-01: "RED-S" (Relative Energy Deficiency in SPORT) is athlete-specific IOC
    // terminology — misleading on a non-athlete (no c.sport, e.g. a sedentary diabetic on an
    // aggressive deficit). The underlying signal (too little intake vs. lean mass) still applies
    // to everyone, so it stays gated on the same EA<30 threshold — only the label changes.
    if(c.sport){
      warnings.push({type:'alert',msg:'🔴 Κίνδυνος RED-S: EA='+ea+' kcal/kgLBM (κατώφλι <30, IOC Consensus Statement RED-S) — ρίσκος απώλειας οστικής πυκνότητας, εμμηνορροϊκής δυσλειτουργίας, τραυματισμού.'});
    } else {
      // Χωρίς άθλημα: γενική διατύπωση χωρίς "RED-S"/"τραυματισμός" (αθλητικοί όροι) — και χωρίς
      // την αναφορά σε εμμηνορροϊκή δυσλειτουργία όταν ο πελάτης δεν είναι γυναίκα (π.χ. C1, M, 55y
      // βρέθηκε live σε αυτόν ακριβώς τον έλεγχο).
      var femaleConsequence=c.sex==='F'?' και εμμηνορροϊκής δυσλειτουργίας':'';
      warnings.push({type:'alert',msg:'🔴 Χαμηλή ενεργειακή διαθεσιμότητα: EA='+ea+' kcal/kgLBM (κατώφλι <30) — ρίσκος απώλειας οστικής πυκνότητας'+femaleConsequence+' σε παρατεταμένο πολύ χαμηλό θερμιδικό ισοζύγιο.'});
    }
  }
  if(carbG<20&&target>1200){
    warnings.push({type:'warn',msg:'⚠️ Πολύ λίγοι υδατάνθρακες: '+carbG+'g (ίσως συντακτικό λάθος;)'});
  }
  // ✅ %-of-TDEE sanity check για το goal deficit/surplus (ίδιο μοτίβο με τα προηγούμενα g/kg
  // πρωτεΐνης warnings). Το goal είναι clamped απόλυτα σε -500..+500 kcal (βλ. setGoalCalories),
  // αλλά το ΙΔΙΟ απόλυτο kcal ποσό αντιστοιχεί σε πολύ διαφορετικό % ανάλογα με το TDEE του πελάτη
  // (π.χ. -500 σε TDEE 1150 = ~44% έλλειμμα, ενώ σε TDEE 2800 = ~18%). Υπολογίζεται από το
  // ΕΝΕΡΓΟ target vs tdee (μετά το BMR safety floor), ώστε να αντανακλά αυτό που θα πάρει
  // πραγματικά ο πελάτης, όχι το ανεπεξέργαστο goalDelta.
  if(tdee>0){
    var deltaPct=Math.round((target-tdee)/tdee*100);
    if(deltaPct<0&&Math.abs(deltaPct)>25){
      warnings.push({type:'warn',msg:'⚠️ Πολύ μεγάλο έλλειμμα: '+Math.abs(deltaPct)+'% κάτω από το TDEE (συνιστάται ~15-25%, ρίσκο απώλειας μυϊκής μάζας/μεταβολικής προσαρμογής)'});
    } else if(deltaPct>20){
      warnings.push({type:'warn',msg:'⚠️ Πολύ μεγάλο πλεόνασμα: +'+deltaPct+'% πάνω από το TDEE (συνιστάται ~10-20%, ρίσκο υπερβολικής αύξησης λίπους)'});
    }
  }
  // ✅ Εγκυμοσύνη: πρωτεΐνη-στόχος 1.1 g/kg (βάρος προ εγκυμοσύνης) — ACOG/IOM DRI. Δεν επιβάλλεται
  // αυτόματα (το macro% preset μένει στη διακριτική ευχέρεια της διαιτολόγου) — μόνο προειδοποίηση, ίδιο σχέδιο με τα προηγούμενα warnings.
  if(c.pregnant){
    // H4: ίδιο βάρος αναφοράς με τον στόχο πρωτεΐνης (προ εγκυμοσύνης· προσαρμοσμένο αν ΔΜΣ ≥30)
    var pregWforProt=pRef.kg>0?pRef.kg:((c.prePregnancyWeight>0)?c.prePregnancyWeight:c.weight);
    var pregProtGperKg=pregWforProt>0?+(protG/pregWforProt).toFixed(2):0;
    if(protG<Math.round(1.1*pregWforProt)){   // σε γραμμάρια — αποφεύγει το 70 g / 64 kg = 1.09 από στρογγυλοποίηση
      warnings.push({type:'warn',msg:'🤰 Πρωτεΐνη κάτω από τον στόχο εγκυμοσύνης: '+pregProtGperKg+'g/kg (ελάχιστο 1.1 g/kg βάρους προ εγκυμοσύνης, ACOG/IOM)'});
    }
    if(!pregTri){
      warnings.push({type:'warn',msg:'🤰 Συμπλήρωσε εβδομάδα κύησης για ακριβή θερμιδικό στόχο τριμήνου'});
    }
    // GDM carb floor (IOM/ADA): ποτέ κάτω από 175g/ημ. υδατάνθρακες σε εγκυμοσύνη, ακόμα κι αν το
    // πρωτόκολλο διαβήτη ζητά χαμηλότερο ποσοστό — βλ. verification pass, PMC12620731.
    if(c.medConditions && c.medConditions.diabetes && carbG<175){
      warnings.push({type:'alert',msg:'🚫 GDM: υδατάνθρακες '+carbG+'g κάτω από το ελάχιστο ασφαλείας 175g/ημ. (IOM/ADA) — ανέβασε το ποσοστό υδατανθράκων στην Κατανομή Μακροθρεπτικών.'});
    }
  }
  // 🤱 Θηλασμός: πρωτεΐνη ≥1.3 g/kg (IOM RDA θηλασμού ≈ +25 g/ημ. πάνω από τη βάση)
  if(lactInfo){
    if(pRef.kg>0 && protG<Math.round(1.3*pRef.kg)){
      warnings.push({type:'warn',msg:'🤱 Πρωτεΐνη κάτω από τον στόχο θηλασμού: '+protGperKg+'g/kg (ελάχιστο 1.3 g/kg, IOM — περίπου +25 g/ημ.)'});
    }
    if(!lactInfo.dateKnown){
      warnings.push({type:'warn',msg:'🤱 Συμπλήρωσε την ημερομηνία τοκετού — υπολογίζω +330 kcal (0–6 μήνες) μέχρι τότε.'});
    }
  }
  if(reproFloorApplied){
    warnings.push({type:'warn',msg:(c.pregnant?'🤰':'🤱')+' Ο θερμιδικός στόχος ανέβηκε στο κατώτατο όριο των '+REPRO_KCAL_FLOOR+' kcal για '+(c.pregnant?'εγκυμοσύνη':'θηλασμό')+'.'});
  }
  return{bmr:Math.round(bmr),tdee:tdee,target:target,
    restTarget:restTarget,trainTarget:trainTarget,trainTargetByDay:trainTargetByDay,
    p:protG,f:fatG,carb:carbG,
    pPct:Math.round(pPct*100),fPct:Math.round(fPct*100),cPct:Math.round(cPct*100),fPctExact:fPct,
    hydBase:baseHydration,hydTrain:trainHydration,hydAuto:hyd.auto,hydNote:hyd.note,hydRenal:!!hyd.renal,
    exerciseDaily:exerciseKcal,exerciseWeekly:metKcal.weekly,
    perTrainDay:metKcal.perTrainDay,byDay:metKcal.byDay,byDayGross:metKcal.byDayGross,usedMET:usedMET,
    isMinor:isMinor,growthAdd:growthAdd,neat:neat,
    pregTrimester:pregTri,pregAdd:pregAdd,lactAdd:lactAdd,lactInfo:lactInfo,
    goalDelta:goalDelta,kcalFloor:bmrFloor,
    protGperKg:protGperKg,ea:ea,lbmForEA:lbmForEA,warnings:warnings,dataWarnings:dataWarnings,
    pGkg:pGkgEff,pSrc:pInfo.src,pRefKg:pRef.kg,pRefBasis:pRef.basis,pRefMode:pRef.mode,pRefObese:pRef.obese,pRefAuto:pRef.auto,pRefNote:pRef.note,pRefActualKg:pRef.actualKg,pRefBmi:pRef.bmi,pRefIbw:pRef.ibw,pRange:pRange,pOutOfRange:pOutOfRange,pRenalMinor:renalMinor,
    pNephroInactive:!!(!renalOn && c.protGkgSrc==='manual' && c.protGkgRenal && c.protGkg>0),fatFloorG:fatFloorG,
    bmrMethod:t.bmrMethod||'Mifflin-St Jeor',ffmUsed:t.ffmUsed||null,usedRMR:t.usedRMR||false,
    bmrEq:t.bmrEq||null,bmrReason:t.bmrReason||'',ffmSrc:t.ffmSrc||'',bmrWarnings:bmrWarnings,
    incomplete:!!t.incomplete};
}
// Minimum grams a food may be scaled down to.
// Foods shown in pieces (FOOD_UNITS) get a floor of half a piece, so the
// generator can't shrink a banana to ~5g while the chip still reads "1 τεμ.".
// MIN_SCALE_G_OVERRIDE: τρόφιμα όπου το «μισό τεμάχιο» είναι πολύ μεγαλύτερο από τη συνηθισμένη
// μερίδα στο πλάνο. Αβοκάντο: μονάδα 200g → floor 100g, ενώ τα templates βάζουν 30–50g, οπότε σε
// scale-down (scaledG → min(floor, origG)) η μερίδα δεν μίκραινε ΠΟΤΕ. 15g = 1 κ.σ. (PORTIONS).
// Όχι γενικός κανόνας: για γιαούρτια/γάλα το μισό κύπελλο/ποτήρι είναι σωστό κατώτατο όριο.
var MIN_SCALE_G_OVERRIDE={'Αβοκάντο':15};
function minScaleG(n){
  if(MIN_SCALE_G_OVERRIDE[n])return MIN_SCALE_G_OVERRIDE[n];
  var u=FOOD_UNITS[n];return (u&&u.g)?Math.max(5,Math.round(u.g*0.5)):5;
}

// Σκαλάρει τα γραμμάρια ενός τροφίμου κατά r, χωρίς να αφήνει το minScaleG floor να ΑΥΞΗΣΕΙ ένα υλικό
// σε scale-down (πραγματικό bug, βρέθηκε σε QA: 555→300kcal σε μια συνταγή σολομού/ρυζιού/μπρόκολου
// αύξανε το ρύζι 80g→88g ενώ όλα τα άλλα μίκραιναν — το minScaleG(n) είναι σταθερό, δεν ήξερε τι
// ποσότητα είχε το υλικό ΠΡΙΝ, οπότε ένα υλικό ήδη κάτω από το κατώφλι του σπρωχνόταν ΠΑΝΩ σε αυτό).
// Όταν r<1, το κατώφλι δεν μπορεί να ξεπεράσει το ΑΡΧΙΚΟ ποσό — εξακολουθεί να εμποδίζει εξωφρενικά
// μικρές ποσότητες, αλλά ποτέ δεν αντιστρέφει την κατεύθυνση του σκαλίσματος.
function scaledG(n,origG,r){
  var floor=r<1?Math.min(minScaleG(n),origG):minScaleG(n);
  return Math.max(floor,Math.round(origG*r));
}

// Βήμα 2b: guard-rail για τους ανεξάρτητους macro λόγους. Ένα γεύμα του template με ελάχιστη
// πρωτεΐνη/υδατάνθρακες (π.χ. ενδιάμεσο με φυτικό γάλα ~2g πρωτ.) έβγαζε ratioP = targetP/~2 ≈ ×8
// και φούσκωνε ένα τρόφιμο σε εξωφρενική μερίδα (μετρήθηκε: 958g «Γάλα καρύδας» / 1755 kcal σε ένα
// snack). Το reconcile pass παρακάτω (clamp 0.7–1.4) δεν μπορεί να αναιρέσει τέτοιο σφάλμα σε ένα
// βήμα. Το clamp εδώ + τα SCALE_CATS caps για 'Όσπρια'/'Αυγά/Γαλακτ.' κρατούν τις μερίδες ρεαλιστικές.
var SCALE_RATIO_LO=0.3, SCALE_RATIO_HI=3.0;
function clampRatio(r){ return Math.max(SCALE_RATIO_LO, Math.min(SCALE_RATIO_HI, r)); }

function scalePlan(tmpl,tgt,mealTargets){
  var p=deepClone(tmpl);

  // ✅ NEW: If per-meal targets provided, scale each meal individually
  if(mealTargets && Array.isArray(mealTargets) && mealTargets.length===tmpl.length){
    console.log('scalePlan: Using per-meal targets for precise scaling');
    p.forEach(function(m,mealIdx){
      var mealTarget=mealTargets[mealIdx];
      var mealTot={k:0,pt:0,f:0,c:0};

      // Calculate current totals for this meal
      m.foods.forEach(function(f){var v=cm(f.n,f.g);mealTot.k+=v.k;mealTot.pt+=v.p;mealTot.f+=v.f;mealTot.c+=v.c;});
      if(mealTot.k===0)return; // Skip empty meals

      // Scale this meal to hit its specific target
      var targetK=mealTarget.k||mealTot.k;
      var targetP=mealTarget.p||0;
      var targetF=mealTarget.f||0;
      var targetC=mealTarget.c||0;

      var ratioK=targetK/mealTot.k;
      var ratioP=clampRatio((targetP>0&&mealTot.pt>0)?targetP/mealTot.pt:ratioK);
      var ratioC=(targetC>0&&mealTot.c>0)?targetC/mealTot.c:ratioK;

      // ✅ FAT-DRIFT FIX: ratioF used to be targetF/mealTot.f — i.e. computed as if 'Λάδια'/'Ξηροί
      // καρποί' foods were the ONLY source of fat in the meal. In real meals most fat actually comes
      // from protein-category foods (meat/fish/eggs/dairy — MACRO_TYPE 'p'), which get scaled by
      // ratioP (driven by the protein target, not the fat target) a few lines below. So the old ratioF
      // was sized to close a fat gap that protein foods were already going to close (or blow past) on
      // their own — confirmed live: generated plans delivered +14% to +56% more fat than the target
      // across every tested client profile, worst in calorie-deficit scenarios. Fix: project how much
      // fat the OTHER categories will contribute once scaled by their own ratios first, then size
      // ratioF so the fat-category foods fill only the REMAINING gap to targetF (same "remainder"
      // principle calcTDEE() already uses for carbG — see its comment on exact calorie matching).
      var fatFromFatCat=0,projectedFatFromOthers=0;
      m.foods.forEach(function(f){
        var cat=FOODS[f.n]?FOODS[f.n].cat:'';
        var mt=MACRO_TYPE[cat]||'k';
        var v=cm(f.n,f.g);
        if(mt==='f'){fatFromFatCat+=v.f;}
        else{projectedFatFromOthers+=v.f*(mt==='p'?ratioP:mt==='c'?ratioC:ratioK);}
      });
      var ratioF;
      if(targetF>0&&fatFromFatCat>0){
        ratioF=(targetF-projectedFatFromOthers)/fatFromFatCat; // may go negative — the SCALE_CATS cap below floors it sanely
      } else if(targetF>0&&mealTot.f>0){
        ratioF=targetF/mealTot.f; // no fat-category food in this meal — value is moot, nothing will use it
      } else {
        ratioF=ratioK;
      }

      // Scale foods in this meal
      m.foods.forEach(function(f){
        var cat=FOODS[f.n]?FOODS[f.n].cat:'';
        var mt=MACRO_TYPE[cat]||'k';
        var r=mt==='p'?ratioP:mt==='c'?ratioC:mt==='f'?ratioF:ratioK;
        var cap=SCALE_CATS[cat];
        if(cap)r=Math.min(cap.hi,Math.max(cap.lo,r));
        f.g=snapWholeG(f.n,scaledG(f.n,f.g,r));
      });

      // ✅ ΤΕΛΙΚΟΣ ΕΛΕΓΧΟΣ ΘΕΡΜΙΔΩΝ: κάθε τρόφιμο μόλις σκαλώθηκε από τον ΔΙΚΟ ΤΟΥ macro-type λόγο
      // (πρωτεΐνη→ratioP, υδατ.→ratioC, λίπος→ratioF) — ανεξάρτητα το ένα από το άλλο. Επειδή τα
      // περισσότερα πραγματικά τρόφιμα έχουν μεικτά μακροθρεπτικά (π.χ. αυγά = πρωτεΐνη + λίπος), το
      // άθροισμα θερμίδων μετά από αυτούς τους ανεξάρτητους λόγους συχνά αποκλίνει από το targetK, ακόμα
      // κι όταν κάθε μακροθρεπτικό «πέτυχε» το δικό του γραμμαριαίο στόχο (επιβεβαιωμένο: αποκλίσεις
      // -30% έως +17% στο ημερήσιο σύνολο σε πραγματικά πλάνα). Μία επιπλέον, ενιαία διόρθωση εδώ κλείνει
      // το χάσμα θερμίδων χωρίς να πειράξει σημαντικά τις αναλογίες μακροθρεπτικών που μόλις πετύχαμε.
      // Βήμα 2c: bounded LOOP αντί για ένα μόνο pass. Ένα clamped pass (0.7–1.4) δεν κλείνει
      // αποκλίσεις >40% — μέρες που έβγαιναν −20%…−28% kcal έμεναν εκεί. 3 ήπια passes επιτρέπουν
      // σωρευτική διόρθωση (έως ~×2.7 / ÷0.34) χωρίς βίαια άλματα σε ένα βήμα, και σταματούν μόλις
      // το γεύμα μπει εντός ±3% του στόχου.
      for(var rp=0;rp<3;rp++){
        var afterTot=0;
        m.foods.forEach(function(f){ afterTot+=cm(f.n,f.g).k; });
        if(afterTot<=0)break;
        var reconcile=targetK/afterTot;
        if(Math.abs(reconcile-1)<=0.03)break;
        reconcile=Math.max(0.7,Math.min(1.4,reconcile));
        m.foods.forEach(function(f){
          var cat=FOODS[f.n]?FOODS[f.n].cat:'';
          var cap=SCALE_CATS[cat];
          var r=reconcile;
          if(cap)r=Math.min(cap.hi,Math.max(cap.lo,r));
          f.g=snapWholeG(f.n,scaledG(f.n,f.g,r));
        });
      }
    });
    return p;
  }

  // FALLBACK: Original behavior for backward compatibility
  var tot={k:0,pt:0,f:0,c:0};
  p.forEach(function(m){m.foods.forEach(function(f){var v=cm(f.n,f.g);tot.k+=v.k;tot.pt+=v.p;tot.f+=v.f;tot.c+=v.c;});});
  if(!tot.k)return p;

  var targetK=(typeof tgt==='object'&&tgt)?(tgt.k||tot.k):(tgt||tot.k);
  var targetP=(typeof tgt==='object'&&tgt&&tgt.p)?tgt.p:0;
  var targetF=(typeof tgt==='object'&&tgt&&tgt.f)?tgt.f:0;
  var targetC=(typeof tgt==='object'&&tgt&&tgt.c)?tgt.c:0;

  var ratioK=targetK/tot.k;
  var ratioP=clampRatio((targetP>0&&tot.pt>0)?targetP/tot.pt:ratioK);
  var ratioC=(targetC>0&&tot.c>0)?targetC/tot.c:ratioK;

  // ✅ FAT-DRIFT FIX — same reasoning as the per-meal branch above: size ratioF off the fat
  // REMAINING after protein/carb/fallback foods are scaled by their own ratios, not off tot.f
  // (which double-counts fat that protein-category foods already carry).
  var fatFromFatCat=0,projectedFatFromOthers=0;
  p.forEach(function(m){m.foods.forEach(function(f){
    var cat=FOODS[f.n]?FOODS[f.n].cat:'';
    var mt=MACRO_TYPE[cat]||'k';
    var v=cm(f.n,f.g);
    if(mt==='f'){fatFromFatCat+=v.f;}
    else{projectedFatFromOthers+=v.f*(mt==='p'?ratioP:mt==='c'?ratioC:ratioK);}
  });});
  var ratioF;
  if(targetF>0&&fatFromFatCat>0){
    ratioF=(targetF-projectedFatFromOthers)/fatFromFatCat;
  } else if(targetF>0&&tot.f>0){
    ratioF=targetF/tot.f;
  } else {
    ratioF=ratioK;
  }

  p.forEach(function(m){
    m.foods.forEach(function(f){
      var cat=FOODS[f.n]?FOODS[f.n].cat:'';
      var mt=MACRO_TYPE[cat]||'k';
      var r=mt==='p'?ratioP:mt==='c'?ratioC:mt==='f'?ratioF:ratioK;
      var cap=SCALE_CATS[cat];
      if(cap)r=Math.min(cap.hi,Math.max(cap.lo,r));
      f.g=snapWholeG(f.n,scaledG(f.n,f.g,r));
    });
  });
  return p;
}

// ✅ Μετά την αφαίρεση τροφίμων ΜΕΤΑ το scalePlan (π.χ. καθαρισμός βρώμης/αποκλεισμών), τα υπόλοιπα
// τρόφιμα του γεύματος μένουν στα ίδια γραμμάρια αλλά το γεύμα πλέον έχει λιγότερες θερμίδες από τον
// στόχο του — καμία διόρθωση δεν γινόταν. Κλιμακώνει αναλογικά τα εναπομείναντα τρόφιμα ώστε το γεύμα
// να ξαναφτάσει τον στόχο θερμίδων που είχε ΠΡΙΝ την αφαίρεση (ίδια λογική caps/ελάχιστα με scalePlan).
function reconcileMealCaloriesAfterRemoval(meal,targetK){
  if(!meal||!meal.foods||!meal.foods.length||!targetK)return;
  var curK=0;
  meal.foods.forEach(function(f){curK+=cm(f.n,f.g).k;});
  if(curK<=0)return;
  var ratio=targetK/curK;
  if(Math.abs(ratio-1)<0.03)return; // ήδη αρκετά κοντά
  ratio=Math.max(0.5,Math.min(2.5,ratio));
  meal.foods.forEach(function(f){
    var cat=FOODS[f.n]?FOODS[f.n].cat:'';
    var cap=SCALE_CATS[cat];
    var r=ratio;
    if(cap)r=Math.min(cap.hi,Math.max(cap.lo,r));
    f.g=snapWholeG(f.n,scaledG(f.n,f.g,r));
  });
}

