// js/client-editor/day-targets.js
// The client editor's per-day energy/macro targets + activity (MET) + macro-split
// UI, extracted verbatim from js/app-part2.js (module split wave 29): daysUntilEvent,
// getCarbLoadDayIndexes, makeDayTgtDefaults, getDayTgtEff, allocateMealTargets,
// getMealTimingGuide, buildDayTgtHtml; the MET activities UI (buildMetHtml,
// metCatChange, toggleMetDay, addMetActivity, updateConditionalVisibility,
// updateActivityFromSport, toggleSportSupplement, removeMetActivity); the macro
// distribution UI (buildMacroDistributionHtml) + CREATINE_SUGGESTED_SPORTS. Pure fn
// declarations + one literal table. Callers: recalculateMacros (app-part1.js),
// genPlan/renderWeekTable (plan-gen/*), appointments/* — all runtime. Loads in the
// client-editor/ group right after tracker.js.

// Whole days between today and a client's event date (c.eventDate, 'YYYY-MM-DD'). null if unset/invalid.
function daysUntilEvent(dateStr){
  if(!dateStr) return null;
  var target=new Date(dateStr+'T00:00:00');
  if(isNaN(target.getTime())) return null;
  var today=new Date(); today.setHours(0,0,0,0);
  return Math.round((target-today)/86400000);
}

// Carbohydrate loading (ISSN Position Stand: Nutrient Timing — ~8-12g carbs/kg/day, 1-3 days pre-event).
// Only returns day-of-week indexes (0=Mon..6=Sun, matching trainDays/weekPlan) when c.eventDate is set
// AND the event is actually imminent (1-10 days out) for THIS plan generation — inert otherwise, so a
// client with no event date, or one far from any event, behaves exactly as before.
// Οι ημέρες φόρτωσης είναι οι ημέρες ΠΡΙΝ τον αγώνα (αγώνας Κυρ → Πεμ/Παρ/Σαβ). Η ίδια η ημέρα αγώνα
// ΔΕΝ είναι ημέρα φόρτωσης (2026-10-29): έχει τον κανονικό της στόχο (MET αγώνα) + pre-race 1-4 g/kg
// και 60-90 g/h κατά τη διάρκεια από το CHO protocol (Burke 2011, Thomas 2016).
function getCarbLoadDayIndexes(c){
  var daysLeft=daysUntilEvent(c.eventDate);
  if(daysLeft==null||daysLeft<1||daysLeft>10) return [];
  var loadDays=c.carbLoadDays!=null?c.carbLoadDays:3;
  var eventIdx=getEventDayIndex(c);
  var idxs=[];
  for(var k=1;k<=loadDays;k++) idxs.push(((eventIdx-k)%7+7)%7);
  return idxs;
}
// Ημέρα εβδομάδας του αγώνα (0=Δευ..6=Κυρ), ή null αν δεν έχει οριστεί ημερομηνία.
function getEventDayIndex(c){
  if(!c||!c.eventDate) return null;
  var dow=new Date(c.eventDate+'T00:00:00').getDay(); // 0=Sun..6=Sat
  return isNaN(dow)?null:(dow+6)%7;
}
// 🌾 Ημέρες χαμηλών ινών = ημέρες καρβοφόρτωσης + ημέρα αγώνα (2026-10-29). Για να χωρέσουν ~10 g/kg
// υδατάνθρακες και να μειωθεί το ρίσκο γαστρεντερικών στον αγώνα, προτιμώνται «λευκές» πηγές
// (Burke 2011, Thomas/ACSM 2016, de Oliveira 2014, Jeukendrup 2017). Δεν υπάρχει επίσημος αριθμός·
// τα ≤15 g/ημ. είναι η συνήθης πρακτική τιμή. Η μπάρα ινών και οι προτάσεις υδατανθράκων το ακολουθούν.
var LOW_FIBER_MAX_G=15;
function getLowFiberDayIndexes(c){
  var idxs=getCarbLoadDayIndexes(c);
  if(!idxs.length) return [];
  var ev=getEventDayIndex(c);
  if(ev!=null&&idxs.indexOf(ev)<0) idxs.push(ev);
  return idxs;
}

function makeDayTgtDefaults(c,t){
  var boost=(c.carbBoost!=null?c.carbBoost:20)/100;
  var baseHrs=c.trainHoursPerDay||1;
  var carbLoadIdxs=(typeof getCarbLoadDayIndexes==='function')?getCarbLoadDayIndexes(c):[];
  var r=[];
  for(var i=0;i<7;i++){
    var isT=c.trainDays&&c.trainDays[i];
    // Per-day hours: use trainHoursByDay if set, otherwise fallback to global trainHoursPerDay
    var dayHrs=(c.trainHoursByDay&&c.trainHoursByDay[i]!=null)?c.trainHoursByDay[i]:(isT?baseHrs:0);
    var hScale=(isT&&baseHrs>0)?(dayHrs/baseHrs):0;
    // Carb boost: REDISTRIBUTE (don't add calories)
    // On training days: add extra carbs, subtract from fat to keep total kcal same
    var extraC=isT?Math.round(t.carb*boost*(t.usedMET?1:hScale)):0;
    // MET active: use precise per-day kcal from assigned activities
    // With carb boost=0%, all days should have same kcal (no redistribution across days)
    var dayKcal;
    if(t.usedMET){
      dayKcal=t.trainTargetByDay?t.trainTargetByDay[i]:t.restTarget;
    } else if(boost===0){
      // Zero carb boost: all days identical target
      dayKcal=t.target;
    } else {
      // Carb boost > 0: adjust daily targets based on training days
      dayKcal=isT?Math.round(t.target+(t.trainTarget-t.restTarget)):t.target;
    }

    // 🛡️ SAFETY FLOOR: a daily target must never fall below BMR/RMR.
    // Aggressive deficits on low-RMR clients (esp. on rest days with no exercise)
    // can push the day's target below basal metabolism — clinically unsafe and it
    // also makes an otherwise-balanced plan read as 150-170% on those days.
    // t.bmr = measured RMR when available, otherwise the formula BMR.
    // t.kcalFloor = max(BMR, 1800 σε εγκυμοσύνη/θηλασμό) — ίδιο όριο με το calcTDEE.
    var _floor=Math.max(t.bmr||0, t.kcalFloor||0);
    if(_floor && dayKcal < _floor) dayKcal = _floor;

    // CRITICAL FIX v2: Recalculate macros based on ACTUAL daily kcal, not average
    // When using MET activities, each day has different kcal so macros must be recalculated
    var pPct=t.pPct/100;
    var fPct=(t.fPctExact!=null)?t.fPctExact:t.fPct/100;   // H3: ακριβές κλάσμα λίπους (μετά το κατώφλι 20% / 0.5 g/kg)
    var cPct=t.cPct/100;

    // Πρωτεΐνη ΣΤΑΘΕΡΗ κάθε μέρα (2026-10-29): % του preset πάνω στον ΕΒΔΟΜΑΔΙΑΙΟ μέσο όρο (= t.p),
    // όχι στις θερμίδες της ημέρας. Με MET ο δρομέας έπαιρνε 79 g (0.98 g/kg) σε ημέρα ξεκούρασης και
    // 250 g (3.1 g/kg) την ημέρα μαραθωνίου. Thomas 2016 / ISSN: πρωτεΐνη 1.2-2.0 g/kg κάθε μέρα·
    // αυτό που ακολουθεί το φορτίο είναι οι υδατάνθρακες (υπόλοιπο θερμίδων παρακάτω).
    var dayP=t.p>0?t.p:Math.round(dayKcal*pPct/4);
    var dayF=Math.round(dayKcal*fPct/9);
    var dayC=Math.max(0,Math.round((dayKcal-dayP*4-dayF*9)/4)); // floor at 0 — defense-in-depth against p%+f% together exceeding 100

    // Βήμα D0: πρακτικό κατώφλι λίπους ~0.5 g/kg. Το carbBoost/carbload ρίχνει λίπος kcal-for-kcal
    // για να χωρέσουν υδατάνθρακες· χωρίς κατώφλι, σε αθλητή με sport-preset χαμηλού λίπους ο ημερήσιος
    // στόχος λίπους έπεφτε στα ~17g (μετρήθηκε) και το πλάνο έβγαινε +200%…+500% λίπος εκείνες τις
    // μέρες, ενώ τα ~17g/ημέρα είναι κάτω από το φυσιολογικό όριο (ορμονική λειτουργία, λιποδιαλυτές
    // βιταμίνες). Το «κομμένο» λίπος που ΔΕΝ επιτρέπεται να αφαιρεθεί δεν προστίθεται ως υδατάνθρακες —
    // μένει ως λίπος (kcal-neutral, το dayC παίρνει μόνο ό,τι πραγματικά ελευθερώθηκε).
    var fatFloorG=Math.round(0.5*(c.weight||70));

    // Apply carb boost redistribution on top of daily macro targets
    if(extraC>0){
      // Reduce fat by the carb increase amount (carbs are 4kcal/g, fat is 9kcal/g) — but not below fatFloorG
      var wantCutG=extraC*4/9;
      var cutG=Math.min(wantCutG, Math.max(0, dayF-fatFloorG));
      dayF=Math.round(dayF-cutG);
      dayC=dayC+Math.round(cutG*9/4);
    }

    // 🏁 Carb-loading override (only on the specific pre-event days computed above; no-op for everyone else).
    // Υδατάνθρακες = 10 g/kg, πρωτεΐνη ίδια, λίπος χαμηλό (≤ fatFloorG) και οι θερμίδες ΑΝΕΒΑΙΝΟΥΝ όσο
    // χρειάζεται (2026-10-29). Παλιά ήταν kcal-neutral (μόνο από λίπος) → σε ημέρα 1580 kcal ο
    // «στόχος 10 g/kg» έβγαινε ~230 g, ενώ το banner έλεγε ~800 g.
    if(carbLoadIdxs.indexOf(i)!==-1){
      var loadCarbG=Math.round((c.weight||70)*10); // ISSN: ~10g/kg/day carb-loading target
      // ⚕️ Cap at any active protocol's carb% ceiling (e.g. Διαβήτης) — the protocol always wins over
      // the event-prep target, so carb-loading never silently exceeds a clinical limit on those days.
      // Με πρωτόκολλο μένει η παλιά, θερμιδικά ουδέτερη λογική (το όριο % δεν έχει νόημα αν ανεβαίνουν οι kcal).
      var protocolCarbCapPct=(typeof getProtocolCarbCapPct==='function')?getProtocolCarbCapPct(c):null;
      if(protocolCarbCapPct==null){
        if(loadCarbG>dayC){
          dayF=Math.min(dayF,fatFloorG);
          dayC=loadCarbG;
          dayKcal=dayP*4+dayC*4+dayF*9;
        }
      } else {
        var capGrams=Math.round(dayKcal*protocolCarbCapPct/100/4);
        if(capGrams<loadCarbG) loadCarbG=capGrams;
        if(loadCarbG>dayC){
          var extraLoadC=loadCarbG-dayC;
          // Βήμα D0: μη ρίχνεις το λίπος κάτω από fatFloorG ούτε για carb-loading· ο στόχος υδατανθράκων
          // παίρνει μόνο ό,τι επιτρέπει ο θερμιδικός προϋπολογισμός αφού κρατηθεί το κατώφλι λίπους.
          var wantLoadCutG=extraLoadC*4/9;
          var loadCutG=Math.min(wantLoadCutG, Math.max(0, dayF-fatFloorG));
          dayF=Math.round(dayF-loadCutG);
          dayC=dayC+Math.round(loadCutG*9/4);
        }
      }
    }

    r.push({k:dayKcal,p:dayP,f:dayF,c:dayC});
  }
  return r;
}
function getDayTgtEff(c,t){
  // DEFENSIVE: Check for null client object
  if(!c){
    console.warn('⚠️ getDayTgtEff called with null client');
    return {};
  }
  // CRITICAL FIX: Always recalculate daily targets to ensure growthAdd is included
  // Don't rely on cached c.dayTargets as it may be stale
  var eff=makeDayTgtDefaults(c,t);
  // Store freshly calculated values for persistence — ΕΚΤΟΣ από πελάτη που δεν έχει ακόμα μετατραπεί σε g/kg πριν
  // τρέξει η μετατροπή αυτής της συνεδρίας (review M-3a, 2026-12-18): η μετατροπή διαβάζει τα ΑΠΟΘΗΚΕΥΜΕΝΑ
  // c.dayTargets. Με cache, η εφαρμογή ζωγραφίζει πριν τελειώσει η φόρτωση από το cloud· χωρίς αυτόν τον έλεγχο
  // η πρώτη ζωγραφιά έγραφε εδώ γραμμάρια του ΝΕΟΥ υπολογισμού και η μετατροπή τα έπαιρνε για «αποθηκευμένα».
  if(c && !proteinMigrationPending(c)) c.dayTargets=eff;
  return eff;

}

// ✅ PHASE 3: ALLOCATE PER-MEAL CALORIE TARGETS
// Splits the daily target across the day's meals, weighted BY MEAL SLOT.
//
// Βήμα 2b-bis: παλιά η κατανομή [0.22,0.28,0.25,0.12,0.13] εφαρμοζόταν ΚΑΤΑ ΘΕΣΗ index,
// υποθέτοντας σειρά [πρωινό, μεσημεριανό, βραδινό, snack, snack]. Όμως ο caller περνά τα γεύματα
// ΜΕΤΑ το reorderMealsToStandardSequence, που δίνει σειρά [πρωινό, snack, μεσημεριανό, snack,
// βραδινό]. Αποτέλεσμα: το πρωινό ενδιάμεσο έπαιρνε το 28% (μερίδιο μεσημεριανού) + ~47g στόχο
// πρωτεΐνης από γιαούρτι/φρούτο, ενώ το βραδινό (το πιο πρωτεϊνικό γεύμα των templates) έπαιρνε
// μερίδιο snack (13% / ~22g) και σκαλωνόταν δραστικά κάτω. Τώρα το βάρος κάθε γεύματος ορίζεται
// από το slot του (classifyMealSlot), όχι από τη θέση του, και κανονικοποιείται σε άθροισμα 1
// ώστε όλος ο ημερήσιος στόχος να κατανέμεται για οποιονδήποτε αριθμό γευμάτων (3-meal IF,
// 5-meal, 6-meal double-training templates).
//
// `meals` δέχεται είτε πίνακα γευμάτων (objects με .name, ή ονόματα) είτε — για backward
// compatibility με παλιούς callers — καθαρό αριθμό γευμάτων (τότε υποτίθεται η τυπική σειρά).
function allocateMealTargets(dailyTarget, meals, mealTiming) {
  if(!dailyTarget || !dailyTarget.k) {
    console.warn('⚠️ allocateMealTargets: Invalid daily target');
    return [];
  }

  var SLOT_W = { breakfast: 0.22, lunch: 0.28, dinner: 0.25 };
  var SNACK_BASE = 0.125; // per-snack (και per-"other") βάρος — 2 snacks => 0.25, όπως το legacy

  var names;
  if (typeof meals === 'number') {
    // legacy: μόνο πλήθος — υπόθεσε τυπική σειρά [πρωινό, snack, μεσημεριανό, snack, βραδινό, ...]
    names = ['Πρωινό','Ενδιάμεσο','Μεσημεριανό','Ενδιάμεσο','Βραδινό','Ενδιάμεσο','Ενδιάμεσο'].slice(0, meals);
  } else {
    names = (meals || []).map(function(m){ return (typeof m === 'string') ? m : (m && m.name); });
  }
  var nMeals = names.length;
  if (nMeals === 0) return [];

  var weights = names.map(function(nm){
    var slot = (typeof classifyMealSlot === 'function') ? classifyMealSlot(nm) : 'snack';
    return (SLOT_W[slot] != null) ? SLOT_W[slot] : SNACK_BASE;
  });
  var wSum = weights.reduce(function(a,b){ return a + b; }, 0) || 1;

  var targets = [];
  for (var i = 0; i < nMeals; i++) {
    var pct = weights[i] / wSum;
    targets.push({
      k: Math.round(dailyTarget.k * pct),
      p: Math.round(dailyTarget.p * pct),
      f: Math.round(dailyTarget.f * pct),
      c: Math.round(dailyTarget.c * pct)
    });
  }

  // 🥤 CHO Training Protocol: the pre/during/post CHO targets are surfaced as a READ-ONLY
  // recommendation in buildDayTgtHtml (the "CHO πριν/κατά/μετά" rows) — the module deliberately
  // does NOT rewrite the generated plan's per-meal split. (An earlier "Phase 2" bounded carb
  // shuffle toward the pre/post meals lived here; removed 2026-09-01 — the visible effect was
  // ~+12 g to one snack while adding non-determinism + calorie-consistency-guard exposure. A
  // real pre-workout meal slot in the athlete templates is the right home for it, if built.)
  // The 3rd arg is accepted and ignored, so every caller stays backward compatible.
  return targets;
}

function getMealTimingGuide(c){
  var abbr=['Δευ','Τρι','Τετ','Πεμ','Παρ','Σαβ','Κυρ'];
  var td=c.trainDays||[false,false,false,false,false,false,false];
  var times=c.trainTimesByDay||['','','','','','',''];
  var hasAnyTime=times.some(function(t,i){return t&&td[i];});
  if(!hasAnyTime)return'';

  function timingFor(trainTime){
    var parts=trainTime.split(':');
    var h=parseInt(parts[0],10);
    var m=parseInt(parts[1],10)||0;
    if(isNaN(h)||h<0||h>23)return null;

    // Pre-workout: 2 hours before
    var preH=(h-2)<0?(h-2+24):(h-2);
    var preTime=String(preH).padStart(2,'0')+':'+'00';

    // Post-workout: 30 min after
    var postMin=m+30;
    var postH=h;
    if(postMin>=60){postH=(h+1)%24;postMin=postMin-60;}
    var postTime=String(postH).padStart(2,'0')+':'+String(postMin).padStart(2,'0');

    return {trainTime:trainTime,preTime:preTime,postTime:postTime};
  }

  var rows=[];
  for(var i=0;i<7;i++){
    if(!td[i]||!times[i])continue;
    var tm=timingFor(times[i]);
    if(!tm)continue;
    rows.push({day:abbr[i],trainTime:tm.trainTime,preTime:tm.preTime,postTime:tm.postTime});
  }
  if(!rows.length)return'';

  var guide='<div style="background:#e8f5e9;border:1px solid #c8e6c9;border-radius:8px;padding:10px 12px;margin-bottom:10px">'
    +'<div style="font-size:12px;font-weight:700;color:#2e7d32;margin-bottom:6px">⏰ Προτεινόμενα γεύματα ανά ημέρα</div>';

  // ✅ When every training day shares the exact same schedule, show one summary
  // row instead of repeating identical text once per day.
  var allSame=rows.every(function(r){return r.trainTime===rows[0].trainTime&&r.preTime===rows[0].preTime&&r.postTime===rows[0].postTime;});

  if(allSame){
    var dayList=rows.map(function(r){return r.day;}).join(', ');
    guide+='<div style="font-size:12px;color:var(--text-strong);padding:4px 6px;background:#f1f8f6;border-radius:4px">'
      +'<b>'+dayList+'</b> <span style="color:#2e7d32;font-weight:600">(ίδιο κάθε μέρα)</span> — προπόνηση στις '+rows[0].trainTime
      +' | <span style="color:#1565C0">⚡Pre (2h πριν): '+rows[0].preTime+'</span>'
      +' | <span style="color:#e65100">💪Post (30min μετά): '+rows[0].postTime+'</span>'
      +'</div>';
  } else {
    rows.forEach(function(r){
      guide+='<div style="font-size:12px;color:var(--text-strong);margin-bottom:5px;padding:4px 6px;background:#f1f8f6;border-radius:4px">'
        +'<b>'+r.day+'</b> — προπόνηση στις '+r.trainTime
        +' | <span style="color:#1565C0">⚡Pre (2h πριν): '+r.preTime+'</span>'
        +' | <span style="color:#e65100">💪Post (30min μετά): '+r.postTime+'</span>'
        +'</div>';
    });
  }

  guide+='</div>';
  return guide;
}

// 🥤 CHO Training Protocol — pill style for the per-day intensity toggle (Phase 1, display-only).
// v: null (=auto) | 'low' | 'mod' | 'high' | 'race'. Mirrors the .int-tog states in
// design/cho-protocol/mockup-dietitian-panel-in-grid.html.
function choIntPillStyle(v){
  var base='padding:2px 6px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:700;min-width:38px;font-family:inherit;';
  if(v==='race') return base+'background:#e65100;color:#fff;border:1px solid #e65100';
  if(v==='high') return base+'background:#00897b;color:#fff;border:1px solid #00897b';
  if(v==='mod')  return base+'background:#e0f2ee;color:#00786f;border:1px solid #cfe6e1';
  if(v==='low')  return base+'background:#fff;color:#00786f;border:1px solid #cfe6e1';
  return base+'background:#fff;color:#8aa;border:1px dashed #cfe6e1'; // auto (null)
}

function buildDayTgtHtml(c,t){
  // Not enough entered yet for a real BMR (see calcTDEE's incomplete flag) — show a prompt
  // instead of a grid full of placeholder-based numbers.
  if(t&&t.incomplete){
    return '<div class="section-card" style="margin-top:12px;padding:14px;color:#8a6d1f;background:#fff8e1;'
      +'border:1px solid #ffe08a;border-radius:8px;font-size:13px">Συμπλήρωσε <b>βάρος, ύψος και ηλικία</b> '
      +'για να υπολογιστούν οι ημερήσιοι στόχοι.</div>';
  }
  var abbr=['Δευ','Τρι','Τετ','Πεμ','Παρ','Σαβ','Κυρ'];
  var eff=getDayTgtEff(c,t);
  var td=c.trainDays||[false,false,false,false,false,false,false];

  // ── 🥤 CHO Training Protocol (Phase 1: display-only inside this grid) ──────────
  // Renders ONLY when a real sport is selected. computeCHOTargets / normalizeIntensityByDay
  // live in js/plan-gen/cho-protocol.js — guarded so load order here is not load-bearing.
  var choSportOn=!!(c.sport&&c.sport!=='custom');
  var cp=c.choProtocol||null;
  var choEnabled=choSportOn&&!!(cp&&cp.enabled);
  var choManual=choEnabled&&cp.mode==='manual';
  var intByDay=(typeof normalizeIntensityByDay==='function')
    ?normalizeIntensityByDay(c.trainIntensityByDay)
    :[null,null,null,null,null,null,null];
  var choResults=[];
  if(choEnabled&&typeof computeCHOTargets==='function'){
    for(var _cdi=0;_cdi<7;_cdi++){
      try{choResults[_cdi]=computeCHOTargets(c,t,_cdi);}catch(_e){choResults[_cdi]=null;}
    }
  }
  // improvement #1 — weekly periodisation readout (key session + phase)
  var choKeyIdx=(choEnabled&&typeof choKeySessionIndex==='function')
    ?(function(){try{return choKeySessionIndex(c,t);}catch(_e){return -1;}})():-1;
  var choPhase=(cp&&['base','build','peak','taper','race'].indexOf(cp.weekPhase)!==-1)?cp.weekPhase:'build';
  var CHO_PHASE_LBL={base:'Βάση',build:'Χτίσιμο',peak:'Αιχμή',taper:'Αποφόρτιση',race:'Εβδ. αγώνα'};
  var macros=[
    {key:'k',label:'Kcal',cls:'mrow-k',icls:'dt-inp-k',mn:500,mx:6000},
    {key:'p',label:'Πρωτεΐνη g',cls:'mrow-p',icls:'dt-inp-p',mn:0,mx:500},
    {key:'f',label:'Λιπαρά g',cls:'mrow-f',icls:'dt-inp-f',mn:0,mx:300},
    {key:'c',label:'Υδατάνθρακες g',cls:'mrow-c',icls:'dt-inp-c',mn:0,mx:800}
  ];
  var thead='<tr><th></th>';
  abbr.forEach(function(a){thead+='<th>'+a+'</th>';});
  thead+='</tr>';
  // Training day toggle row
  var trainRow='<tr class="train-row"><td>Τύπος</td>';
  for(var ti=0;ti<7;ti++){
    var isT=td[ti];
    trainRow+='<td><button class="train-tog '+(isT?'train-t':'train-r')+'" onclick="setTrainDay('+ti+','+(isT?'false':'true')+')">'+(isT?'T':'R')+'</button></td>';
  }
  trainRow+='</tr>';
  // Ημέρα αγώνα — ανεξάρτητο μόνιμο σημαδάκι ανά ημέρα εβδομάδας, χωρίς καμία επίδραση στους
  // θερμιδικούς/macro στόχους (αυτοί καθορίζονται ήδη από το T/R παραπάνω). Χρησιμοποιείται μόνο
  // από το plan.html για το badge/ετικέτες πριν-μετά/αυξημένο νερό — βλ. SNAP.days[i].isMatch.
  var matchDaysArr=c.matchDays||[false,false,false,false,false,false,false];
  var matchRow='<tr class="train-row"><td>⚽ Αγώνας</td>';
  for(var mdi=0;mdi<7;mdi++){
    var isM=matchDaysArr[mdi];
    matchRow+='<td><button class="match-tog '+(isM?'match-on':'match-off')+'" onclick="setMatchDay('+mdi+','+(isM?'false':'true')+')" title="Ημέρα αγώνα">'+(isM?'Μ':'—')+'</button></td>';
  }
  matchRow+='</tr>';
  // Per-day row: activity names (MET mode) or manual hours (non-MET)
  var dayRowHtml='';
  var useMET=c.metActivities&&c.metActivities.length>0;
  if(useMET){
    // Activity row: show which activities happen each day
    var actRow='<tr class="act-row"><td>🏃 Άσκηση</td>';
    var dAbbrA=['Δευ','Τρι','Τετ','Πεμ','Παρ','Σαβ','Κυρ'];
    for(var ai=0;ai<7;ai++){
      var dayActs=[];
      c.metActivities.forEach(function(ma){
        var dList=ma.days;
        if(!dList){var n=ma.daysPerWeek||3;dList=[];for(var x=0;x<7&&dList.length<n;x++){if(td[x])dList.push(x);}if(!dList.length){for(var x=0;x<n&&x<7;x++)dList.push(x);}}
        if(dList.indexOf(ai)>-1)dayActs.push(ma.name+' <b>'+ma.mins+'λ.</b>');
      });
      actRow+='<td class="act-cell">'+(dayActs.length?dayActs.join('<br>'):'—')+'</td>';
    }
    actRow+='</tr>';
    // Time of training row (for MET mode too)
    var timeRow='<tr class="time-row"><td>🕐 Ώρα</td>';
    if(!c.trainTimesByDay)c.trainTimesByDay=['','','','','','',''];
    for(var ti=0;ti<7;ti++){
      var tiT=td[ti];
      var tVal=(c.trainTimesByDay&&c.trainTimesByDay[ti])?c.trainTimesByDay[ti]:'';
      timeRow+='<td><input class="dt-inp time-inp '+(tiT?'time-t':'time-r')+'" type="time"'
        +' value="'+tVal+'" id="time-'+ti+'" '+(tiT?'':'disabled')+' onchange="setTrainTime('+ti+',this.value)"></td>';
    }
    timeRow+='</tr>';
    dayRowHtml=actRow+timeRow;
  } else {
    // Manual hours row
    var hrsRow='<tr class="hrs-row"><td>⏱ ώρες</td>';
    for(var hi=0;hi<7;hi++){
      var hiT=td[hi];
      var hVal=(c.trainHoursByDay&&c.trainHoursByDay[hi]!=null)?c.trainHoursByDay[hi]:(hiT?(c.trainHoursPerDay||1):0);
      hrsRow+='<td><input class="dt-inp hrs-inp '+(hiT?'hrs-t':'hrs-r')+'" type="number" min="0" max="8" step="0.5"'
        +' value="'+hVal+'" id="hrs-'+hi+'" onchange="setTrainHours('+hi+',this.value)"></td>';
    }
    hrsRow+='</tr>';
    // Time of training row (when during the day)
    var timeRow='<tr class="time-row"><td>🕐 Ώρα</td>';
    if(!c.trainTimesByDay)c.trainTimesByDay=['','','','','','',''];
    for(var ti=0;ti<7;ti++){
      var tiT=td[ti];
      var tVal=(c.trainTimesByDay&&c.trainTimesByDay[ti])?c.trainTimesByDay[ti]:'';
      timeRow+='<td><input class="dt-inp time-inp '+(tiT?'time-t':'time-r')+'" type="time"'
        +' value="'+tVal+'" id="time-'+ti+'" '+(tiT?'':'disabled')+' onchange="setTrainTime('+ti+',this.value)"></td>';
    }
    timeRow+='</tr>';
    dayRowHtml=hrsRow+timeRow;
  }
  // 🥤 Session-intensity row — writes c.trainIntensityByDay[d] (null=auto from MET load).
  // Independent of whether the CHO module is enabled; shown whenever a sport is set.
  var choIntRow='';
  if(choSportOn){
    choIntRow='<tr class="train-row" style="background:#f2fbf8"><td style="color:#00786f">&#129346; Ένταση</td>';
    for(var _xi=0;_xi<7;_xi++){
      if(!td[_xi]){
        choIntRow+='<td><button type="button" disabled style="padding:2px 6px;border-radius:999px;border:1px solid #eee;background:#f0f0f0;color:#bbb;font-size:12px;font-weight:700;min-width:38px;cursor:not-allowed;font-family:inherit">—</button></td>';
      }else{
        var _iv=intByDay[_xi];
        // auto (null) → show what computeCHOTargets actually resolved it to, so the dietitian
        // isn't guessing what "auto" landed on. Only when the CHO module is on (else no result).
        var _ivHint='';
        if(!_iv&&choEnabled){
          var _ivR=choResults[_xi];
          if(_ivR&&_ivR.intensity&&(_ivR.isTrainingDay||_ivR.isMatchDay)){
            var _IVLBL={low:'χαμηλή',mod:'μέτρια',high:'υψηλή',race:'αγώνας'};
            _ivHint='<small style="display:block;font-weight:600;color:#8aa;font-size:12px">&rarr; '+(_IVLBL[_ivR.intensity]||_ivR.intensity)+'</small>';
          }
        }
        choIntRow+='<td style="text-align:center"><button type="button" onclick="cycleTrainIntensity('+_xi+')" title="Ένταση συνεδρίας — κύκλος auto&rarr;low&rarr;mod&rarr;high&rarr;race. Στο «auto» φαίνεται από κάτω τι υπολόγισε το MET φορτίο." style="'+choIntPillStyle(_iv)+'">'+(_iv||'auto')+'</button>'+_ivHint+'</td>';
      }
    }
    choIntRow+='</tr>';
  }
  // 🏃 Τύπος συνεδρίας (improvement #3) — auto/steady/intervals per training day; «intervals»
  // + σύντομη + υψηλού φορτίου μειώνει ΜΟΝΟ το ημερήσιο CHO. Only when the CHO module is on.
  var choKindRow='';
  if(choEnabled){
    var choKindManual=(cp&&Array.isArray(cp.sessionKindByDay))?cp.sessionKindByDay:[null,null,null,null,null,null,null];
    choKindRow='<tr class="train-row" style="background:#f2fbf8"><td style="color:#00786f">&#127939; Τύπος</td>';
    for(var _si=0;_si<7;_si++){
      var _sr=choResults[_si];
      if(!_sr||(!_sr.isTrainingDay&&!_sr.isMatchDay)){
        choKindRow+='<td style="text-align:center;color:#c8c8c8;font-size:12px;font-weight:700">&mdash;</td>';continue;
      }
      var _seff=_sr.sessionKind||'steady';
      var _sman=choKindManual[_si]==='steady'||choKindManual[_si]==='intervals';
      var _sdamp=_sr.dailyCHO&&_sr.dailyCHO.intervalDampen<1;
      var _slbl=(_seff==='intervals'?'Διαλ.':'Συνεχής');
      choKindRow+='<td style="text-align:center"><button type="button" onclick="cycleSessionKind('+_si+')"'
        +' title="Τύπος συνεδρίας — auto (από τη δραστηριότητα MET) → Συνεχής → Διαλειμματική. Η διαλειμματική μειώνει μόνο το ημερήσιο CHO."'
        +' style="padding:2px 7px;border-radius:999px;font-size:12px;font-weight:700;cursor:pointer;font-family:inherit;min-width:52px;'
        +'border:1px solid '+(_seff==='intervals'?'#e0836f':'#bcd')+';'
        +'background:'+(_sdamp?'#fdecea':'#fff')+';color:'+(_seff==='intervals'?'#9a3b22':'#478')+';'
        +(_sman?'':'font-style:italic;opacity:.7')+'">'+(_sdamp?'⚡':'')+_slbl+'</button></td>';
    }
    choKindRow+='</tr>';
  }
  var tbody=trainRow+matchRow+dayRowHtml+choIntRow+choKindRow;
  macros.forEach(function(m){
    tbody+='<tr class="'+m.cls+'"><td>'+m.label+'</td>';
    for(var i=0;i<7;i++){
      var val=eff[i][m.key]||'';
      tbody+='<td><input class="dt-inp '+m.icls+'" type="number" min="'+m.mn+'" max="'+m.mx+'" value="'+val+'"'
        +' id="dt-'+m.key+'-'+i+'" onchange="setDayMacro(\''+m.key+'\','+i+',this.value)"></td>';
    }
    tbody+='</tr>';
  });
  // 🥤 Read-only CHO πριν/κατά/μετά + ημέρας rows — output of computeCHOTargets(c,t,d). These are
  // a RECOMMENDATION the dietitian hand-places; the generated plan keeps its normal per-meal
  // split (the module writes nothing back to eff[d] or the plan). Only when enabled.
  if(choEnabled){
    var choRowDefs=[
      {ic:'⚡',lb:'CHO πριν',pick:function(r){return r&&r.pre?{main:r.pre.grams+' g',sub:r.pre.timeLabel||''}:null;}},
      {ic:'🔥',lb:'CHO κατά',pick:function(r){
        if(!r||!r.during)return null;
        if(!r.during.applicable)return{main:'—',sub:'<'+r.during.minDurationMin+'′'};
        return{main:r.during.gramsPerHour+' g/h',sub:'~'+r.during.totalGrams+' g'};
      }},
      {ic:'💪',lb:'CHO μετά',pick:function(r){return r&&r.post?{main:r.post.grams+' g',sub:r.post.timeLabel||''}:null;}},
      {ic:'🍚',lb:'CHO ημέρας',pick:function(r){
        if(!r||!r.dailyCHO)return null;
        return{main:r.dailyCHO.gramsTarget+' g',sub:(r.dailyCHO.isKeySession?'🔑 ':'')+r.dailyCHO.gPerKg+' g/kg'};
      }}
    ];
    choRowDefs.forEach(function(rd){
      tbody+='<tr class="train-row" style="background:#f2fbf8"><td style="color:#00786f">'+rd.ic+' '+rd.lb+'</td>';
      for(var _ci=0;_ci<7;_ci++){
        var _r=choResults[_ci];
        var _cell=_r?rd.pick(_r):null;
        if(!_cell||!_r||(!_r.isTrainingDay&&!_r.isMatchDay)){
          tbody+='<td style="text-align:center;color:#c8c8c8;font-size:12px;font-weight:700">—</td>';
        }else{
          tbody+='<td style="text-align:center"><span style="font-size:12px;font-weight:700;color:#00786f;display:block">'+_cell.main
            +(_cell.sub?'<small style="display:block;font-weight:600;color:#8aa;font-size:12px">'+_cell.sub+'</small>':'')+'</span></td>';
        }
      }
      tbody+='</tr>';
    });
  }
  var carbBoostVal=c.carbBoost!=null?c.carbBoost:20;
  var timingGuide=getMealTimingGuide(c);
  // 🏁 Carb-loading status (ISSN Position Stand: Nutrient Timing) — only shows when an event date is set
  // AND imminent (see getCarbLoadDayIndexes); silent otherwise.
  var carbLoadIdxs=(typeof getCarbLoadDayIndexes==='function')?getCarbLoadDayIndexes(c):[];
  var carbLoadNote='';
  if(carbLoadIdxs.length){
    var dAbbrCL=['Δευ','Τρι','Τετ','Πεμ','Παρ','Σαβ','Κυρ'];
    var namesCL=carbLoadIdxs.slice().sort(function(a,b){return a-b;}).map(function(ix){return dAbbrCL[ix];});
    var loadCarbGPreview=Math.round((c.weight||70)*10);
    var evIdxCL=getEventDayIndex(c);
    carbLoadNote='<div style="background:#fff3e0;border:1px solid #ffb74d;border-radius:6px;padding:8px 12px;margin-top:8px;font-size:12px;color:#e65100"><b>🏁 Ενεργή καρβοφόρτωση:</b> '+namesCL.join(', ')+(evIdxCL!=null?' (αγώνας: '+dAbbrCL[evIdxCL]+')':'')+' — στόχος ~'+loadCarbGPreview+'g υδατάνθρακες/ημέρα (ISSN: 8-12g/kg), οι θερμίδες αυτών των ημερών ανεβαίνουν ανάλογα</div>';
  }
  // 🥤 CHO Training Protocol — control strip (same look as .carb-boost-row, dashed green tint).
  var choCtrlHtml='';
  if(choSportOn){
    var choOv=(cp&&cp.overrides)||{};
    choCtrlHtml='<div class="carb-boost-row" style="border:1px dashed #7fcbbf;background:#f2fbf8;border-radius:6px;padding:6px 10px;margin-top:6px">'
      +'<label style="font-weight:600"><input type="checkbox" '+(choEnabled?'checked':'')+' onchange="setChoEnabled(this.checked)" style="vertical-align:-2px"> &#129346; Πρωτόκολλο CHO προπόνησης</label>'
      +(choEnabled?(
        '&nbsp;·&nbsp;'
        +'<label><input type="radio" name="choMode" '+(!choManual?'checked':'')+' onchange="setChoMode(\'auto\')"> auto</label> '
        +'<label><input type="radio" name="choMode" '+(choManual?'checked':'')+' onchange="setChoMode(\'manual\')"> χειροκίνητο</label>'
        +'&nbsp;·&nbsp;'
        +'<label>pre <input class="carb-boost-inp" type="number" step="0.1" min="0" max="6" value="'+(choOv.gPerKgPre!=null?choOv.gPerKgPre:'')+'" '+(choManual?'':'disabled')+' onchange="setChoOverride(\'gPerKgPre\',this.value)"> g/kg</label> '
        +'<label>κατά <input class="carb-boost-inp" type="number" min="0" max="120" value="'+(choOv.gPerHrDuring!=null?choOv.gPerHrDuring:'')+'" '+(choManual?'':'disabled')+' onchange="setChoOverride(\'gPerHrDuring\',this.value)"> g/h</label> '
        +'<label>μετά <input class="carb-boost-inp" type="number" step="0.1" min="0" max="3" value="'+(choOv.gPerKgPost!=null?choOv.gPerKgPost:'')+'" '+(choManual?'':'disabled')+' onchange="setChoOverride(\'gPerKgPost\',this.value)"> g/kg</label>'
        +'<div style="margin-top:6px;font-size:12px;color:#00786f">'
        +'<span style="font-weight:700">🗓️ Φάση εβδομάδας:</span> '
        +['base','build','peak','taper','race'].map(function(pk){
          var on=choPhase===pk;
          return '<button type="button" onclick="setChoWeekPhase(\''+pk+'\')" style="padding:3px 9px;border-radius:12px;border:1px solid '+(on?'#00786f':'#bcd')+';background:'+(on?'#00786f':'#fff')+';color:'+(on?'#fff':'#478')+';font-size:12px;font-weight:600;cursor:pointer;margin:2px 3px 0 0;font-family:inherit">'+CHO_PHASE_LBL[pk]+'</button>';
        }).join('')
        +(choKeyIdx>=0?'<span style="margin-left:6px;color:#8a5200">🔑 Κύρια: <b>'+abbr[choKeyIdx]+'</b></span>':'')
        +'<div style="color:#8aa;font-size:12px;margin-top:3px">Μόνο η κύρια συνεδρία φτάνει στην οροφή g/kg· οι υπόλοιπες μέρες πλησιάζουν το κατώφλι.</div>'
        +'<div style="color:#8aa;font-size:12px;margin-top:2px">Όλες οι τιμές CHO (πριν/κατά/μετά/ημέρας) είναι <b>συστάσεις προς χειροκίνητη τοποθέτηση</b> — το παραγόμενο πλάνο κρατά την κανονική κατανομή ανά γεύμα, δεν αλλάζει θερμίδες/macros.</div>'
        +'</div>'
      ):'<span style="color:#8aa">— ενεργοποίησέ το για CHO πριν/κατά/μετά ανά ημέρα προπόνησης (Thomas 2016 · Ricci 2025)</span>')
      +'</div>';
  }
  // 🥤 Flag strip — dedup by code, block/alert/warn only (info flags stay quiet here).
  var choFlagHtml='';
  if(choEnabled){
    var _seenF={},_flatF=[];
    choResults.forEach(function(r){if(r&&r.flags)r.flags.forEach(function(fl){if(!_seenF[fl.code]){_seenF[fl.code]=1;_flatF.push(fl);}});});
    var _showF=_flatF.filter(function(fl){return fl.severity!=='info';});
    if(_showF.length){
      choFlagHtml=_showF.map(function(fl){
        var col=fl.severity==='block'?{bg:'#fdecea',bd:'#f0a048',fg:'#8a1c1c',ic:'⛔'}
              :fl.severity==='alert'?{bg:'#fdecea',bd:'#e57373',fg:'#c62828',ic:'🔴'}
              :{bg:'#fff4e5',bd:'#f0a048',fg:'#8a5200',ic:'⚠️'};
        return '<div style="display:flex;gap:8px;align-items:flex-start;background:'+col.bg+';border:1px solid '+col.bd+';border-radius:6px;padding:7px 10px;margin-top:8px;font-size:12px;color:'+col.fg+';line-height:1.4">'
          +'<span>'+col.ic+'</span><span><b>'+esc(fl.title)+'</b> — '+esc(fl.detail)+'</span></div>';
      }).join('');
    }
    var _infoF=_flatF.filter(function(fl){return fl.severity==='info';});
    if(_infoF.length){
      choFlagHtml+='<div style="font-size:12px;color:#6b6b6b;margin-top:6px;line-height:1.5">'
        +_infoF.map(function(fl){return 'ℹ️ <b>'+esc(fl.title)+'</b> — '+esc(fl.detail);}).join('<br>')+'</div>';
    }
  }
  return '<div class="day-tgt-wrap">'
    +'<div class="day-tgt-head"><span class="day-tgt-title">Θερμίδες &amp; μακροθρεπτικά ανά ημέρα</span>'
    +'<button class="day-tgt-reset" onclick="resetDayTargets()">&#8635; Επαναφορά TDEE</button></div>'
    +timingGuide
    +'<div class="carb-boost-row">'
    +'<label>&#127947; Carb boost ημέρας προπόνησης:</label>'
    +'<input class="carb-boost-inp" type="number" min="0" max="60" value="'+carbBoostVal+'" onchange="setCarbBoost(this.value)">%'
    +'</div>'
    +'<div class="carb-boost-row">'
    +'<label>&#127937; Ημερομηνία αγώνα (καρβοφόρτωση):</label>'
    +'<input class="carb-boost-inp" type="date" value="'+(c.eventDate||'')+'" onchange="setEventDate(this.value)" style="width:auto">'
    +'</div>'
    +choCtrlHtml
    +carbLoadNote
    +'<div style="font-size:12px;color:var(--text-muted);margin:4px 0 6px;font-style:italic">T=προπόνηση &nbsp;·&nbsp; R=ανάπαυση &nbsp;·&nbsp; Μ=ημέρα αγώνα (δεν αλλάζει θερμίδες/macros, μόνο το πλάνο του πελάτη) &nbsp;·&nbsp; ⏱ ώρες: οι θερμίδες κλιμακώνονται ανάλογα με τη διάρκεια &nbsp;·&nbsp; 🕐 Ώρα: ώρα έναρξης προπόνησης (pre: -2h, post: +30min) &nbsp;·&nbsp; Carb boost: +'+carbBoostVal+'%</div>'
    +(matchDaysArr.some(function(x){return x;})?(
      '<div class="carb-boost-row">'
      +'<label>&#9917; Ώρα αγώνα (χοντρικά, ίδια για κάθε εβδομάδα):</label>'
      +'<div style="display:flex;gap:6px">'
      +['πρωί','μεσημέρι','απόγευμα','βράδυ'].map(function(bk){
        var on=(c.matchTimeBucket||'απόγευμα')===bk;
        return '<button type="button" onclick="setMatchTimeBucket(\''+bk+'\')" style="padding:5px 10px;border-radius:14px;border:1px solid '+(on?'#025857':'#ccc')+';background:'+(on?'#025857':'#fff')+';color:'+(on?'#fff':'#333')+';font-size:12px;cursor:pointer">'+bk+'</button>';
      }).join('')
      +'</div></div>'
    ):'')
    +'<div style="background:#f0f7ff;border:1px solid #80d4ff;border-radius:6px;padding:8px 12px;margin-top:8px;font-size:12px;color:#0056b3">'
    +'<div style="font-weight:700;margin-bottom:4px">⚡ Προσαρμογή Macros ανάλογα Προπόνησης</div>'
    +'<div style="line-height:1.5">'
    +'<div>📈 <b>Ημέρες Προπόνησης (T):</b> +10% Πρωτεΐνη, +20% Υδατάνθρακες, -15% Λιπαρά (ανάρρωση μυών + γλυκογόνο)</div>'
    +'<div>😴 <b>Ημέρες Ανάπαυσης (R):</b> Σταθερή Πρωτεΐνη, -15% Υδατάνθρακες, +15% Λιπαρά (ορμονική ισορροπία)</div>'
    +'</div>'
    +'</div>'
    +choFlagHtml
    +'<table class="day-tgt-table"><thead>'+thead+'</thead><tbody>'+tbody+'</tbody></table>'
    // 📊 Στόχοι χωρίς πλάνο — στέλνει αυτόν ακριβώς τον πίνακα (+ ώρες/μοιρασιά ανά γεύμα) σε
    // PDF ή σύνδεσμο, για πελάτες που δεν θέλουν διατροφή. Βλ. js/reports/targets-sheet.js.
    +'<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px">'
    +'<button type="button" class="btn secondary" onclick="openTargetsModal()">&#128202; Αποστολή στόχων (χωρίς πλάνο)</button>'
    +'<span style="font-size:12px;color:var(--text-muted)">PDF ή σύνδεσμος με τα μακροθρεπτικά και τις ώρες κάθε ημέρας — δεν χρειάζεται διατροφικό πλάνο.</span>'
    +'</div></div>';
}

/* ── MET Activities UI ───────────────────────────────────────────────────── */
// ✏️ Επεξεργασία: ποια δραστηριότητα (πελάτης + θέση) είναι φορτωμένη στη φόρμα. Όσο ισχύει, το
// buildMetHtml ζωγραφίζει τη φόρμα προ-συμπληρωμένη (επιβιώνει renderMain) και το κουμπί
// «Προσθήκη» γίνεται «Αποθήκευση αλλαγών» που αντικαθιστά την ίδια εγγραφή.
// Όταν ξεκινά από κουτί του εβδομαδιαίου πλέγματος, το _metEdit κρατά και day (η μέρα του κουτιού)
// + scope: 'day' = οι αλλαγές ξεχωρίζουν μόνο αυτή τη μέρα σε δική της εγγραφή, 'all' = όλες οι μέρες.
var _metEdit=null;
var MET_DAY_ABBR=['Δευ','Τρι','Τετ','Πεμ','Παρ','Σαβ','Κυρ'];
function _metEditIdx(c){
  if(!_metEdit||!c||_metEdit.cid!==c.id)return -1;
  return (c.metActivities&&c.metActivities[_metEdit.idx])?_metEdit.idx:-1;
}
// Μέρες μιας δραστηριότητας — παλιές εγγραφές χωρίς days: ίδιο fallback με το calcMETkcal
function _metDaysOf(c,ma){
  if(ma.days)return ma.days;
  var n=ma.daysPerWeek||3,dList=[],td=c.trainDays||[];
  for(var x=0;x<7&&dList.length<n;x++){if(td[x])dList.push(x);}
  if(!dList.length){for(var y=0;y<n&&y<7;y++)dList.push(y);}
  return dList;
}
function _metBoxEditing(i,d,editIdx){
  if(i!==editIdx)return false;
  return _metEdit.scope!=='day'||_metEdit.day===d;
}
function _metFormTitle(c,ma){
  if(!ma)return 'Προσθήκη νέας δραστηριότητας:';
  return '✏️ Επεξεργασία: '+ma.name+(_metEdit&&_metEdit.scope==='day'?' — μόνο '+MET_DAY_ABBR[_metEdit.day]:'');
}
function _metScopeHtml(c,ma){
  if(!_metEdit||_metEdit.day==null)return '';
  var all=_metDaysOf(c,ma).map(function(d){return MET_DAY_ABBR[d];}).join(', ');
  return '<span class="met-scope-lbl">Οι αλλαγές ισχύουν για:</span>'
    +'<label><input type="radio" name="met-scope" value="day"'+(_metEdit.scope==='day'?' checked':'')+' onchange="metScopeChange(\'day\')"> μόνο '+MET_DAY_ABBR[_metEdit.day]+' <span class="met-note">(ξεχωρίζει)</span></label>'
    +'<label><input type="radio" name="met-scope" value="all"'+(_metEdit.scope!=='day'?' checked':'')+' onchange="metScopeChange(\'all\')"> όλες τις μέρες ('+all+')</label>';
}
function _metCatIdxFor(actId){
  for(var i=0;i<MET_ACTIVITIES.length;i++){
    for(var j=0;j<MET_ACTIVITIES[i].items.length;j++){if(MET_ACTIVITIES[i].items[j].id===actId)return i;}
  }
  return -1;
}

function buildMetHtml(c,t){
  if(!c.metActivities)c.metActivities=[];
  var acts=c.metActivities;
  var editIdx=_metEditIdx(c);
  var editMa=editIdx>=0?acts[editIdx]:null;
  var editCat=editMa?_metCatIdxFor(editMa.id):-1;

  // Category select (no default - user must choose)
  var catSel='<select class="met-cat-sel" id="met-cat" onchange="metCatChange()">';
  catSel+='<option value="">Επίλεξε κατηγορία</option>';
  MET_ACTIVITIES.forEach(function(g,i){
    catSel+='<option value="'+i+'"'+(i===editCat?' selected':'')+'>'+g.cat+'</option>';
  });
  catSel+='</select>';

  // Activity select (no default selection - user must choose)
  var actSel='<select class="met-act-sel" id="met-act">';
  actSel+='<option value="">Επίλεξε αθλήματα</option>';
  MET_ACTIVITIES[editCat>=0?editCat:0].items.forEach(function(a){
    actSel+='<option value="'+a.id+'"'+(editMa&&a.id===editMa.id?' selected':'')+'>'+a.name+' — '+a.met+' METs</option>';
  });
  actSel+='</select>';

  // Εβδομαδιαίο πλέγμα: μία στήλη ανά ημέρα, ένα κουτί ανά (δραστηριότητα × ημέρα), κατά ώρα.
  // Κάθε κουτί έχει δικό του ✏️ (επεξεργασία μόνο αυτής της μέρας ή όλων) και ✕ (μόνο αυτή η μέρα).
  var dAbbrM=MET_DAY_ABBR;
  var byDay=[[],[],[],[],[],[],[]];
  acts.forEach(function(ma,i){
    _metDaysOf(c,ma).forEach(function(d){if(d>=0&&d<7)byDay[d].push(i);});
  });
  var listHtml='<div class="met-week">';
  byDay.forEach(function(idxs,d){
    idxs.sort(function(a,b){
      var ta=acts[a].time||'99:99',tb=acts[b].time||'99:99';
      return ta<tb?-1:ta>tb?1:a-b;
    });
    var dayKcal=0;
    var boxes=idxs.map(function(i){
      var ma=acts[i];
      // H1: καθαρές kcal (μείον ηρεμία, Byrne 2005) — ίδια τιμή με αυτή που μπαίνει στο TDEE
      var kcalSess=Math.round(metSessionKcal(ma,c.weight||80,t&&t.bmr).net);
      dayKcal+=kcalSess;
      return '<div class="met-sess'+(_metBoxEditing(i,d,editIdx)?' met-item-editing':'')+'" data-i="'+i+'" data-d="'+d+'" onclick="editMetActivity('+i+','+d+')" onpointerdown="metSessPointerDown(event,'+i+','+d+')" title="Κλικ για επεξεργασία · σύρε σε άλλη μέρα για αντιγραφή (Shift = μετακίνηση)">'
        +'<div class="met-sess-acts">'
        +'<button type="button" class="met-edit" onclick="event.stopPropagation();editMetActivity('+i+','+d+')" title="Επεξεργασία">✏️</button>'
        +'<button type="button" class="met-del" onclick="event.stopPropagation();removeMetActivityDay('+i+','+d+')" title="Αφαίρεση μόνο από '+dAbbrM[d]+'">&#10005;</button>'
        +'</div>'
        +(ma.time?'<div class="met-sess-time">🕐 '+ma.time+'</div>':'')
        +'<div class="met-sess-name">'+ma.name+'</div>'
        +'<div class="met-sess-detail">'+ma.mins+'′ · '+ma.met+' MET</div>'
        +'<div class="met-sess-kcal">'+kcalSess+' kcal</div>'
        +'</div>';
    }).join('');
    listHtml+='<div class="met-day-col'+(idxs.length?'':' met-day-rest')+'" data-d="'+d+'">'
      +'<div class="met-day-head"><span>'+dAbbrM[d]+'</span>'+(idxs.length>1?'<span class="met-day-multi">'+idxs.length+'×</span>':'')+'</div>'
      +'<div class="met-day-boxes">'+(boxes||'<div class="met-day-rest-lbl">Ξεκούραση</div>')+'</div>'
      +'<button type="button" class="met-day-add" onclick="metAddForDay('+d+')">+ Προσθήκη</button>'
      +(dayKcal?'<div class="met-day-total">'+dayKcal+' kcal</div>':'')
      +'</div>';
  });
  listHtml+='</div>';

  var useMET=acts.length>0;
  var totalStr='';
  if(useMET){
    totalStr='<div class="met-total">'
      +'<span>📊 Σύνολο άσκησης (καθαρές, μείον ηρεμία): <b>'+t.exerciseWeekly+' kcal/εβδ.</b> · <b>~'+t.exerciseDaily+' kcal/ημέρα</b></span>'
      +'<span class="met-note">TDEE = BMR×1.2 (NEAT) + άσκηση MET</span>'
      +'</div>';
  }

  // Day toggle buttons for the add row
  var dAbbrAdd=MET_DAY_ABBR;
  var editDays=editMa?(_metEdit.scope==='day'?[_metEdit.day]:_metDaysOf(c,editMa)):[];
  var dayToggles='<div class="met-day-row">';
  dAbbrAdd.forEach(function(a,i){
    dayToggles+='<button type="button" class="met-day-btn'+(editDays.indexOf(i)>=0?' met-day-on':'')+'" id="met-day-'+i+'" onclick="toggleMetDay('+i+')">'+a+'</button>';
  });
  dayToggles+='</div>';

  return '<div class="met-wrap" id="met-section-wrap">'
    +'<div class="met-head">'
    +'<span class="met-title">⚡ Αθλητική δραστηριότητα (MET-based)</span>'
    +(useMET?'<span class="met-badge">MET ✓ ενεργό</span>':'')
    +'</div>'

    // ✅ IMPROVED LAYOUT: Organized sections
    +(useMET?'<div class="met-added-section"><div class="met-added-title">✓ Εβδομαδιαίο πρόγραμμα προπονήσεων</div>'+listHtml+totalStr+'</div>':'')

    +'<div class="met-input-section">'
    +'<div class="met-input-title" id="met-form-title">'+_metFormTitle(c,editMa)+'</div>'
    +'<div class="met-scope" id="met-scope-row"'+(editMa&&_metEdit.day!=null?'':' style="display:none"')+'>'+(editMa?_metScopeHtml(c,editMa):'')+'</div>'
    +'<div class="met-form-group">'
    +'<label>Κατηγορία αθλήματος:</label>'
    +catSel
    +'<label>Επιλέξτε δραστηριότητα:</label>'
    +actSel
    +'<label>Διάρκεια:</label>'
    +'<div style="display:flex;gap:6px;align-items:center">'
    +'<input class="met-mins-inp" type="number" id="met-mins" min="10" max="300" step="5" value="'+(editMa?editMa.mins:60)+'">'
    +'<span style="font-size:12px;color:#666">λεπτά</span>'
    +'</div>'
    +'</div>'

    +'<div class="met-form-group">'
    +'<label>⏰ Ώρα Προπόνησης:</label>'
    +'<input type="time" id="met-time" value="'+(editMa&&editMa.time?editMa.time:'17:00')+'" style="padding:10px 12px;border:1.5px solid #e0e0e0;border-radius:7px;background:var(--card-bg);font-size:14px;font-weight:600;color:#ff6b35;">'
    +'</div>'

    +'<div class="met-form-group">'
    +'<label>Ημέρες εκτέλεσης:</label>'
    +dayToggles
    +'</div>'

    +'<div style="padding-top:8px;border-top:1px solid #e0e0e0;margin-top:8px">'
    +'<button class="btn primary" id="met-submit-btn" style="padding:8px 16px;font-size:12px" onclick="addMetActivity()">'+(editMa?'💾 Αποθήκευση αλλαγών':'+ Προσθήκη δραστηριότητας')+'</button>'
    +'<button class="btn" id="met-cancel-btn" style="padding:8px 16px;font-size:12px;margin-left:6px;'+(editMa?'':'display:none')+'" onclick="cancelMetEdit()">Ακύρωση</button>'
    +'</div>'
    +'</div>'

    +(useMET?'':'<div class="met-note" style="margin-top:8px;padding:8px 12px;background:var(--panel-bg);border-left:3px solid #ff9800">💡 Χωρίς επιλογή δραστηριότητας χρησιμοποιείται ο παραδοσιακός πολλαπλασιαστής δραστηριότητας.</div>')

    +'</div>';
}

function metCatChange(){
  var catIdx=parseInt(document.getElementById('met-cat').value)||0;
  var sel=document.getElementById('met-act');
  if(!sel)return;
  sel.innerHTML='';
  (MET_ACTIVITIES[catIdx]||MET_ACTIVITIES[0]).items.forEach(function(a){
    var opt=document.createElement('option');
    opt.value=a.id;
    opt.textContent=a.name+' — '+a.met+' METs';
    sel.appendChild(opt);
  });
}

function toggleMetDay(d){
  var btn=document.getElementById('met-day-'+d);
  if(!btn)return;
  btn.classList.toggle('met-day-on');
}

function addMetActivity(){
  var c=getC();if(!c)return;
  if(!c.metActivities)c.metActivities=[];
  var catIdx=parseInt(document.getElementById('met-cat').value)||0;
  var actId=document.getElementById('met-act').value;
  var mins=parseInt(document.getElementById('met-mins').value)||60;
  var trainingTime=document.getElementById('met-time').value||'17:00';  // ← NEW: Get training time (format: HH:MM)
  // Collect selected days
  var days=[];
  for(var d=0;d<7;d++){
    var btn=document.getElementById('met-day-'+d);
    if(btn&&btn.classList.contains('met-day-on'))days.push(d);
  }
  if(!days.length){showErrorToast('Επίλεξε τουλάχιστον μία ημέρα!');return;}
  var found=null;
  (MET_ACTIVITIES[catIdx]||MET_ACTIVITIES[0]).items.forEach(function(a){if(a.id===actId)found=a;});
  if(!found)return;
  // ✅ NEW: Store training time with the activity
  var entry={id:found.id,name:found.name,met:found.met,mins:mins,time:trainingTime,days:days};
  var editIdx=_metEditIdx(c);
  if(editIdx>=0){
    // ✏️ Αποθήκευση αλλαγών: αντικατάσταση στην ίδια θέση + ξαναχτίσιμο ημερών/ωρών από όλες τις
    // δραστηριότητες (οι μέρες που βγήκαν πρέπει να καθαρίσουν, όπως στο removeMetActivity).
    // scope 'day': οι επιλεγμένες μέρες φεύγουν από την αρχική εγγραφή και γίνονται νέα εγγραφή
    // ακριβώς από κάτω· η αρχική κρατά τις υπόλοιπες (αν δεν μείνει καμία, απλή αντικατάσταση).
    var orig=c.metActivities[editIdx];
    var rest=_metEdit.scope==='day'?_metDaysOf(c,orig).filter(function(d){return days.indexOf(d)<0;}):[];
    var split=rest.length>0;
    if(split){orig.days=rest;c.metActivities.splice(editIdx+1,0,entry);}
    else c.metActivities[editIdx]=entry;
    _metEdit=null;
    _rebuildTrainDaysFromMet(c);
    c.dayTargets=null;
    save();
    onClientChange();
    if(typeof showSuccessToast==='function')showSuccessToast(split?'✓ Η προπόνηση '+days.map(function(d){return MET_DAY_ABBR[d];}).join(', ')+' ξεχώρισε':'✓ Η προπόνηση ενημερώθηκε');
    return;
  }
  c.metActivities.push(entry);
  // Auto-mark days as training days and sync hours
  if(!c.trainDays)c.trainDays=[false,false,false,false,false,false,false];
  if(!c.trainHoursByDay)c.trainHoursByDay=[0,0,0,0,0,0,0];
  if(!c.trainTimes)c.trainTimes=[null,null,null,null,null,null,null];  // ← NEW: Store training times per day
  if(!c.trainTimesByDay)c.trainTimesByDay=['','','','','','',''];  // ← Keep in sync for exports (PDF/Word)
  days.forEach(function(d){
    c.trainDays[d]=true;
    c.trainHoursByDay[d]=Math.max(c.trainHoursByDay[d],+(mins/60).toFixed(1));
    c.trainTimes[d]=trainingTime;  // ← NEW: Store the training time for this day
    c.trainTimesByDay[d]=trainingTime;  // ← Sync so exports show the training time too
  });
  c.dayTargets=null; // recalculate
  save();
  onClientChange();  // ← TRIGGER CASCADE RECALCULATION
}

/* ── Conditional Visibility System ──────────────────────────────────────────*/
// Show/hide Activity Factor or MET section based on sport selection
// IMPORTANT: Activity Factor (Δραστηριότητα & Στόχος) MUST ALWAYS be visible for user selection
function updateConditionalVisibility(sportId){
  var metWrap=document.getElementById('met-section-wrap');
  var afWrap=document.getElementById('activity-factor-wrap');

  if(!metWrap||!afWrap)return;

  // Το buildMetHtml() ζωγραφίζεται πλέον μέσα στην inline ξεδιπλωμένη ενότητα «Προπονήσεις (MET)»
  // (#sec-mettrain-body, inline-sections.js). Εκεί η ορατότητα την ελέγχει το toggleSec('mettrain')
  // μέσω του collapsible header — ΟΧΙ αυτό το παλιό «δείξε μόνο για MET-based sport» gating, που
  // αλλιώς έκρυβε τον picker (display:none) όποτε ο πελάτης δεν είχε επιλεγμένο MET άθλημα.
  if(metWrap.closest && metWrap.closest('#sec-mettrain-body')){
    afWrap.style.display='block';
    metWrap.style.display='block';
    return;
  }

  // ✅ ALWAYS SHOW Activity Factor/Goal section (user must be able to select these)
  afWrap.style.display='block';

  // If no sport selected, only show Activity Factor
  if(!sportId){
    metWrap.style.display='none';
    return;
  }

  // If sport selected, check isMET flag
  var sport=SPORT_PROFILES[sportId];
  if(!sport){
    metWrap.style.display='none';
    return;
  }

  // Show/hide MET section based on sport type (but Activity Factor is ALWAYS shown)
  if(sport.isMET){
    // MET-based sport: show BOTH MET section AND Activity Factor for flexibility
    metWrap.style.display='block';
    afWrap.style.display='block';
  } else {
    // Non-MET sport: show Activity Factor, hide MET section
    metWrap.style.display='none';
    afWrap.style.display='block';
  }
}

/* ── UX OPTIMIZATION: Auto-update Activity from Sport Selection ──────────── */
function updateActivityFromSport(sportId){
  var c=getC();if(!c)return;
  upd('sport', sportId);

  if(sportId){
    var sport=SPORT_PROFILES[sportId];
    if(!sport)return;

    // Suggest "Έντονα ενεργός" PAL for any real sport (SPORT_PROFILES has no category field to
    // derive a finer band from, and a client with a sport profile is training regularly by
    // definition). Only fills in when the dietitian hasn't already picked a PAL — never
    // overrides a manual choice — and re-renders once so the PAL buttons reflect it.
    var wasEmpty=(sportId!=='custom' && !c.activity && !(c.activityFactor>0));
    if(wasEmpty) c.activity='active';

    updateConditionalVisibility(sportId);
    var noteDiv=document.getElementById('sport-note');
    if(noteDiv)noteDiv.textContent=sport.notes||'';
    if(wasEmpty) renderMain();
  } else {
    // ✅ Cleared sport selection: activity isn't auto-set above, so nothing else
    // triggers a re-render — force one so the header "Άθλημα" tile reflects "—".
    renderMain();
  }

  onClientChange();
}

// ── Sport Protocol Supplement Management (PHASE 4) ──────────────────────────
function toggleSportSupplement(suppId, isChecked){
  var c=getC();if(!c)return;
  if(!c.supps)c.supps=[];

  if(isChecked){
    if(!c.supps.includes(suppId)){
      c.supps.push(suppId);
    }
  } else {
    var idx=c.supps.indexOf(suppId);
    if(idx!==-1)c.supps.splice(idx,1);
  }

  save();
  onClientChange(); // Recalculate supplement suggestions
}

// day (προαιρετικό) = η μέρα του κουτιού που πατήθηκε· αν η δραστηριότητα έχει >1 μέρες,
// προεπιλογή «μόνο αυτή τη μέρα» (ξεχωρίζει), με επιλογή «όλες τις μέρες» στη φόρμα.
function editMetActivity(idx,day){
  var c=getC();if(!c||!c.metActivities||!c.metActivities[idx])return;
  var ma=c.metActivities[idx];
  var multi=day!=null&&_metDaysOf(c,ma).length>1;
  _metEdit={cid:c.id,idx:idx,day:multi?day:null,scope:multi?'day':'all'};
  // Γέμισμα της φόρμας επί τόπου (χωρίς renderMain)
  var catIdx=_metCatIdxFor(ma.id);
  var cat=document.getElementById('met-cat');
  if(cat){cat.value=catIdx>=0?String(catIdx):'';metCatChange();}
  var act=document.getElementById('met-act');if(act)act.value=ma.id;
  var mins=document.getElementById('met-mins');if(mins)mins.value=ma.mins||60;
  var tm=document.getElementById('met-time');if(tm)tm.value=ma.time||'17:00';
  _metSetFormDays(_metEdit.scope==='day'?[day]:_metDaysOf(c,ma));
  _metSetFormMode(ma);
  var title=document.getElementById('met-form-title');
  if(title&&title.scrollIntoView)title.scrollIntoView({behavior:'smooth',block:'center'});
}

function _metSetFormDays(days){
  for(var d=0;d<7;d++){var b=document.getElementById('met-day-'+d);if(b)b.classList.toggle('met-day-on',days.indexOf(d)>=0);}
}

function metScopeChange(scope){
  var c=getC();var idx=_metEditIdx(c);if(idx<0)return;
  var ma=c.metActivities[idx];
  _metEdit.scope=scope;
  _metSetFormDays(scope==='day'?[_metEdit.day]:_metDaysOf(c,ma));
  _metSetFormMode(ma);
}

// «+ Προσθήκη» κάτω από μια μέρα: καθαρή φόρμα με προεπιλεγμένη αυτή τη μέρα
function metAddForDay(d){
  cancelMetEdit();
  _metSetFormDays([d]);
  var cat=document.getElementById('met-cat');
  var title=document.getElementById('met-form-title');
  if(title&&title.scrollIntoView)title.scrollIntoView({behavior:'smooth',block:'center'});
  if(cat)try{cat.focus({preventScroll:true});}catch(e){}
}

function cancelMetEdit(){
  _metEdit=null;
  var cat=document.getElementById('met-cat');if(cat){cat.value='';metCatChange();}
  var act=document.getElementById('met-act');if(act)act.value='';
  var mins=document.getElementById('met-mins');if(mins)mins.value=60;
  var tm=document.getElementById('met-time');if(tm)tm.value='17:00';
  for(var d=0;d<7;d++){var b=document.getElementById('met-day-'+d);if(b)b.classList.remove('met-day-on');}
  _metSetFormMode(null);
}

// Τίτλος / κουμπιά / highlight γραμμής ανάλογα με το αν είμαστε σε επεξεργασία
function _metSetFormMode(ma){
  var c=getC();
  var title=document.getElementById('met-form-title');
  if(title)title.textContent=_metFormTitle(c,ma);
  var scope=document.getElementById('met-scope-row');
  if(scope){
    var on=!!(ma&&_metEdit&&_metEdit.day!=null);
    scope.innerHTML=on?_metScopeHtml(c,ma):'';
    scope.style.display=on?'':'none';
  }
  var sub=document.getElementById('met-submit-btn');
  if(sub)sub.textContent=ma?'💾 Αποθήκευση αλλαγών':'+ Προσθήκη δραστηριότητας';
  var can=document.getElementById('met-cancel-btn');
  if(can)can.style.display=ma?'':'none';
  var boxes=document.querySelectorAll('.met-sess');
  for(var i=0;i<boxes.length;i++){
    var on2=!!(ma&&_metEdit)&&_metBoxEditing(+boxes[i].getAttribute('data-i'),+boxes[i].getAttribute('data-d'),_metEdit.idx);
    boxes[i].classList.toggle('met-item-editing',on2);
  }
}

// ✅ Rebuild training-day arrays from the activities (MET = single source of truth)
function _rebuildTrainDaysFromMet(c){
  c.trainDays=[false,false,false,false,false,false,false];
  c.trainHoursByDay=[0,0,0,0,0,0,0];
  c.trainTimes=[null,null,null,null,null,null,null];
  c.trainTimesByDay=['','','','','','',''];
  c.metActivities.forEach(function(ma){
    (ma.days||[]).forEach(function(d){
      c.trainDays[d]=true;
      c.trainHoursByDay[d]=Math.max(c.trainHoursByDay[d],+((ma.mins||60)/60).toFixed(1));
      if(ma.time){c.trainTimes[d]=ma.time;c.trainTimesByDay[d]=ma.time;}
    });
  });
}

function removeMetActivity(idx){
  var c=getC();if(!c||!c.metActivities)return;
  c.metActivities.splice(idx,1);
  // Διαγραφή ενώ κάτι είναι σε επεξεργασία: η θέση του μετακινείται ή χάνεται
  if(_metEdit&&_metEdit.cid===c.id){
    if(_metEdit.idx===idx)_metEdit=null;
    else if(_metEdit.idx>idx)_metEdit.idx--;
  }
  _rebuildTrainDaysFromMet(c);
  c.dayTargets=null; // recalculate
  save();
  onClientChange();  // ← TRIGGER CASCADE RECALCULATION
}

// ✕ σε κουτί του πλέγματος: βγάζει μόνο αυτή τη μέρα από τη δραστηριότητα· αν ήταν η
// τελευταία της μέρα, η δραστηριότητα διαγράφεται ολόκληρη.
function removeMetActivityDay(idx,day){
  var c=getC();if(!c||!c.metActivities||!c.metActivities[idx])return;
  var ma=c.metActivities[idx];
  var rest=_metDaysOf(c,ma).filter(function(d){return d!==day;});
  if(!rest.length){removeMetActivity(idx);return;}
  ma.days=rest;
  if(_metEdit&&_metEdit.cid===c.id&&_metEdit.idx===idx)_metEdit=null;
  _rebuildTrainDaysFromMet(c);
  c.dayTargets=null;
  save();
  onClientChange();
}

/* ── Σύρσιμο κουτιού προπόνησης σε άλλη μέρα ──
   Custom pointer-drag όπως στο πλέγμα πλάνου (meal-slots.js), όχι HTML5 draggable.
   Απόθεση = ΑΝΤΙΓΡΑΦΗ (η πηγή μένει — αφαιρείς με ✕ αν θέλεις)· με Shift πατημένο
   τη στιγμή της απόθεσης = ΜΕΤΑΚΙΝΗΣΗ (η πηγή βγαίνει από τα days). Μόνο ποντίκι/γραφίδα —
   στο κινητό οι μέρες είναι η μία κάτω από την άλλη και η αλλαγή μέρας γίνεται από το ✏️.
   Κατώφλι 6px ώστε το απλό κλικ να ανοίγει επεξεργασία. Esc ακυρώνει. */
var _metDrag=null; // {i, srcD, startX, startY, started, ghost, el}

function metSessPointerDown(e,i,d){
  if(e.pointerType==='touch')return;
  if(e.pointerType==='mouse'&&e.button!==0)return;
  if(e.target.closest&&e.target.closest('button'))return;
  e.preventDefault();
  _metDrag={i:i,srcD:d,startX:e.clientX,startY:e.clientY,started:false,ghost:null,el:e.currentTarget};
  document.addEventListener('pointermove',_onMetDragMove,{capture:true,passive:false});
  document.addEventListener('pointerup',_onMetDragUp,true);
  document.addEventListener('pointercancel',_cleanupMetDrag,true);
  document.addEventListener('keydown',_onMetDragKey,true);
}
function _onMetDragKey(e){if(e.key==='Escape')_cleanupMetDrag();}
function _metDragColAt(x,y){
  var el=document.elementFromPoint(x,y);
  var col=el&&el.closest?el.closest('.met-week .met-day-col'):null;
  return col?{col:col,d:parseInt(col.getAttribute('data-d'))}:null;
}
function _onMetDragMove(e){
  var md=_metDrag;if(!md)return;
  if(!md.started){
    if(Math.abs(e.clientX-md.startX)+Math.abs(e.clientY-md.startY)<6)return;
    var c=getC();var ma=c&&c.metActivities&&c.metActivities[md.i];
    if(!ma){_cleanupMetDrag();return;}
    md.started=true;
    md.name=ma.name;
    document.body.style.userSelect='none';
    document.body.style.cursor='grabbing';
    if(md.el)md.el.classList.add('met-sess-dragging');
    md.ghost=document.createElement('div');
    md.ghost.className='meal-drag-ghost';
    document.body.appendChild(md.ghost);
  }
  e.preventDefault();
  var copy=!e.shiftKey;
  md.ghost.textContent=(copy?'⧉ Αντιγραφή: ':'↪ Μετακίνηση: ')+(md.name||'');
  md.ghost.style.left=(e.clientX+14)+'px';md.ghost.style.top=(e.clientY+14)+'px';
  var prev=document.querySelector('.met-day-col.met-drop-over');
  if(prev)prev.classList.remove('met-drop-over');
  var t=_metDragColAt(e.clientX,e.clientY);
  if(t&&t.d!==md.srcD)t.col.classList.add('met-drop-over');
}
function _onMetDragUp(e){
  var md=_metDrag;
  var drop=null;
  if(md&&md.started){
    var t=_metDragColAt(e.clientX,e.clientY);
    if(t&&t.d!==md.srcD)drop={i:md.i,src:md.srcD,dst:t.d,copy:!e.shiftKey};
    // κατάπιε το click που ακολουθεί (να μην ανοίξει επεξεργασία το κουτί)
    var swallow=function(ev){ev.stopPropagation();ev.preventDefault();};
    document.addEventListener('click',swallow,true);
    setTimeout(function(){document.removeEventListener('click',swallow,true);},0);
  }
  _cleanupMetDrag();
  if(drop)moveMetActivityDay(drop.i,drop.src,drop.dst,drop.copy);
}
function _cleanupMetDrag(){
  document.removeEventListener('pointermove',_onMetDragMove,{capture:true,passive:false});
  document.removeEventListener('pointerup',_onMetDragUp,true);
  document.removeEventListener('pointercancel',_cleanupMetDrag,true);
  document.removeEventListener('keydown',_onMetDragKey,true);
  var prev=document.querySelector('.met-day-col.met-drop-over');
  if(prev)prev.classList.remove('met-drop-over');
  if(_metDrag){
    if(_metDrag.ghost)_metDrag.ghost.remove();
    if(_metDrag.el)_metDrag.el.classList.remove('met-sess-dragging');
  }
  document.body.style.userSelect='';
  document.body.style.cursor='';
  _metDrag=null;
}

// Μετακίνηση (ή αντιγραφή) της μέρας src μιας δραστηριότητας στη dst
function moveMetActivityDay(idx,src,dst,copy){
  var c=getC();if(!c||!c.metActivities||!c.metActivities[idx]||src===dst)return;
  var ma=c.metActivities[idx];
  var days=_metDaysOf(c,ma).slice();
  if(days.indexOf(dst)>=0){
    showErrorToast('Η «'+ma.name+'» υπάρχει ήδη την '+MET_DAY_ABBR[dst]);
    return;
  }
  if(!copy)days=days.filter(function(d){return d!==src;});
  days.push(dst);
  days.sort(function(a,b){return a-b;});
  ma.days=days;
  if(_metEdit&&_metEdit.cid===c.id&&_metEdit.idx===idx)_metEdit=null;
  _rebuildTrainDaysFromMet(c);
  c.dayTargets=null;
  save();
  onClientChange();
  if(typeof showSuccessToast==='function')showSuccessToast(copy?'✓ Αντιγράφηκε σε '+MET_DAY_ABBR[dst]:'✓ Μετακινήθηκε '+MET_DAY_ABBR[src]+' → '+MET_DAY_ABBR[dst]);
}

/* ── Macro Preset UI ─────────────────────────────────────────────────────── */
// ✅ Focused macro-distribution block for Page 1 (presets + split bar only — diet type lives in its own modal)
// H3 (2026-12-18): protein-first — πρωτεΐνη σε g/kg βάρους αναφοράς (Jäger 2017· Thomas 2016), λίπος %
// θερμίδων (≥20% και ≥0.5 g/kg), υδατάνθρακες = υπόλοιπο. Δείχνει g/kg ΚΑΙ %.
function _gkgStr(v){ return (Math.round(v*100)/100).toFixed(2).replace(/0$/,'').replace('.',','); }
function _rangeStr(r){ return r?(String(r.lo).replace('.',',')+'–'+String(r.hi).replace('.',',')+' g/kg'):''; }
function buildMacroDistributionHtml(c,t){
  var preset=c.macroPreset||'balanced';
  var secState=getSecState(c);
  var presetLbl=MACRO_PRESETS[preset]?MACRO_PRESETS[preset].label:((typeof SPORT_PROFILES!=='undefined'&&SPORT_PROFILES[preset])?SPORT_PROFILES[preset].name:preset);
  var macroPreview=presetLbl+' · Π '+_gkgStr(t.pGkg||t.protGperKg)+' g/kg ('+t.pPct+'%) Λ'+t.fPct+'% Υ'+t.cPct+'%';
  // g per kg of body weight next to fat/carbs (skipped when the client has no weight yet)
  var wKg=parseFloat(c.weight)||0;
  function perKg(g){return wKg>0?'&nbsp;&nbsp;·&nbsp;&nbsp;'+(g/wKg).toFixed(1)+' γρ./κιλό':'';}
  var html='<div class="section-card" id="sec-macros" style="margin-top:12px;">'
    +'<div class="section-header sec-collapse-hd" onclick="toggleSec(\'macros\')"><div><span class="section-icon">🎯</span>Κατανομή Μακροθρεπτικών'+(secState.macros?'<div class="sec-collapse-preview">'+esc(macroPreview)+'</div>':'')+'</div><span class="sec-chevron'+(secState.macros?'':' open')+'">▸</span></div>'
    +'<div id="sec-macros-body" style="display:'+(secState.macros?'none':'block')+'">'
    +'<div class="macro-preset-btns">';
  Object.keys(MACRO_PRESETS).forEach(function(k){
    var pr=MACRO_PRESETS[k];
    var tip=pr.pGkg?('Πρωτεΐνη '+_rangeStr(pr.pGkg)+' (προεπιλογή '+String(pr.pGkg.def).replace('.',',')+') · Λίπος '+pr.f+'%'):'Πρωτεΐνη g/kg και λίπος % χειροκίνητα';
    html+='<button class="macro-preset-btn'+(preset===k?' active':'')+'" onclick="setMacroPreset(\''+k+'\')" title="'+esc(tip)+'">'+pr.icon+' '+pr.label+'</button>';
  });
  html+='</div>';
  // Πρωτεΐνη g/kg: πάντα επεξεργάσιμη (η τιμή γίνεται «χειροκίνητη»)· λίπος % μόνο στο «Προσαρμοσμένο»
  var _ms=c.protMigration&&c.protMigration.source;
  var migSrc=_ms==='calc-unpublished'?'από υπολογισμό — χωρίς δημοσιευμένο πλάνο':(_ms==='calc'?'μετατροπή από υπολογισμό':'από τους αποθηκευμένους στόχους');
  var srcLbl={preset:'προεπιλογή',migrated:migSrc,legacy:'από το παλιό %',manual:'χειροκίνητη',reviewed:'ελέγχθηκε',renal:'🫘 KDIGO 2024 προεπιλογή',
    'renal-manual':'🫘 σύμφωνα με νεφρολόγο'}[t.pSrc]||'';
  html+='<div class="macro-custom-row">'
    +'<label>Πρωτεΐνη g/kg</label><input id="inp-prot-gkg" class="macro-custom-inp" type="number" min="0.5" max="3.5" step="0.1" value="'+(t.pGkg?(Math.round(t.pGkg*100)/100):'')+'" onchange="setProteinGkg(this.value)"'+(t.pSrc==='renal'?' title="Νεφρικό: 0,8 g/kg (KDIGO 2024) — πληκτρολόγησε την τιμή του νεφρολόγου για να το αλλάξεις"':'')+'>'
    +(preset==='custom'
      ?'<label>Λιπαρά %</label><input class="macro-custom-inp" type="number" min="20" max="70" value="'+(c.macroF||25)+'" onchange="setFatPct(this.value)">'
      :'')
    +'<span style="font-size:12px;color:#5b6b67">× '+String(t.pRefKg||0).replace('.',',')+' kg ('+esc(t.pRefBasis||'')+')'
    +(t.pRange?' · εύρος '+esc(t.pRange.label)+': '+_rangeStr(t.pRange):'')
    +(srcLbl?' · '+esc(srcLbl):'')+'</span>'
    // Review (Low): τιμή που έγραψε ο νεφρολόγος, ενώ το νεφρικό είναι πλέον ανενεργό → ενημέρωση, όχι αλλαγή
    +(t.pNephroInactive?'<span class="prot-nephro-inactive" style="font-size:11px;background:#e3f2fd;color:#0d47a1;border-radius:10px;padding:1px 8px" title="Η τιμή γράφτηκε όσο ήταν ενεργό το «Νεφρική επιβάρυνση»">ℹ️ τιμή νεφρολόγου — νεφρικό ανενεργό</span>'
      +'<button class="btn tertiary" style="padding:2px 8px;font-size:11px" onclick="proteinUsePresetDefault()">↺ προεπιλογή preset</button>':'')
    +(t.pSrc==='renal-manual'?'<button class="btn tertiary" style="padding:2px 8px;font-size:11px" onclick="proteinUsePresetDefault()" title="Επιστροφή στην προεπιλογή KDIGO 2024">↺ 0,8 KDIGO</button>':'')
    +'</div>';
  // H5: νεφρικό — νάτριο, ενυδάτωση (μόνο του νεφρολόγου), κάλιο/φώσφορος, συμπληρώματα
  if(t.hydRenal){
    var _renRepro=!!(c.pregnant||c.lactating);
    var _rsw=(typeof getRenalSuppWarning==='function')?getRenalSuppWarning(c):null;
    html+='<div class="renal-box" style="background:#FFF8E1;border-left:4px solid #F9A825;border-radius:6px;padding:8px 10px;margin:4px 0 8px;font-size:12px;color:#5d4037;line-height:1.6">'
      +'<b>🫘 Νεφρική επιβάρυνση</b>'+(t.pRenalMinor?' — <b style="color:#c62828">ανήλικος: καμία αυτόματη αλλαγή πρωτεΐνης ή νατρίου, απαιτείται νεφρολόγος</b>':'')+(_renRepro?' — <b style="color:#c62828">'+(c.pregnant?'εγκυμοσύνη':'θηλασμός')+': καμία αυτόματη αλλαγή πρωτεΐνης/νατρίου, απαιτείται νεφρολόγος/μαιευτήρας</b>':'')
      +'<br>🧂 Νάτριο: '+((_renRepro||t.pRenalMinor)?'χωρίς αυτόματο όριο — σύμφωνα με τον νεφρολόγο':'<b>&lt;2.000 mg/ημέρα</b> (KDIGO 2024)')
      +'<br>💧 Ενυδάτωση: <input id="inp-hyd-nephro" type="number" min="500" max="5000" step="50" placeholder="ml" value="'+(c.hydNephroMl>0?c.hydNephroMl:'')+'" onchange="setHydNephroMl(this.value)" style="width:72px;padding:2px 4px;font-size:12px"> ml/ημέρα — '+esc(t.hydNote||'σύμφωνα με τον νεφρολόγο')+(c.hydNephroMl>0?'':' · χωρίς αυτόματο στόχο')
      +'<br>🍌 Κάλιο / φώσφορος: περιορισμός μόνο αν το ζητήσει ο νεφρολόγος (eGFR &lt;45 ή υψηλά επίπεδα)'
      +(_rsw?'<br><b style="color:#c62828">'+esc(_rsw.msg)+'</b>':'<br>💊 Κρεατίνη / πρωτεΐνη σε σκόνη: μόνο με έγκριση νεφρολόγου')
      +'</div>';
  }
  // H4: ΔΜΣ ≥30 (ενήλικες) → η πρωτεΐνη υπολογίζεται σε προσαρμοσμένο βάρος ή βάρος ΔΜΣ 30, όχι στο πραγματικό
  if(t.pRefObese){
    html+='<div class="macro-custom-row" style="font-size:12px;color:#5b6b67">'
      +'<label>Βάρος αναφοράς πρωτεΐνης</label>'
      +'<select id="inp-prot-ref" class="macro-custom-inp" style="width:auto" onchange="setProtRefMode(this.value)">'
      +'<option value="adjusted"'+(t.pRefMode==='adjusted'?' selected':'')+'>Προσαρμοσμένο (Devine IBW + 0,4 × περίσσεια)</option>'
      +'<option value="bmi30"'+(t.pRefMode==='bmi30'?' selected':'')+'>Βάρος σε ΔΜΣ 30</option>'
      +'<option value="actual"'+(t.pRefMode==='actual'?' selected':'')+'>Πραγματικό βάρος</option>'
      +'</select>'
      +'<span>ΔΜΣ '+String(t.pRefBmi).replace('.',',')+' · πραγματικό '+String(t.pRefActualKg).replace('.',',')+' kg'
      +(t.pRefIbw?' · IBW '+String(t.pRefIbw).replace('.',',')+' kg':'')+' → '+String(t.pRefKg).replace('.',',')+' kg'
      +(t.pRefAuto?' · αυτόματα':' · δική σου επιλογή')+'</span>'
      +'</div>'
      +'<div style="font-size:11px;color:#8a6d00;margin:-2px 0 4px">κλινική επιλογή — χωρίς ομοφωνία στη βιβλιογραφία · μόνο για την πρωτεΐνη, ποτέ για τις θερμίδες</div>'
      +(t.pRefNote?'<div style="font-size:12px;color:#2e7d32;margin:-2px 0 6px">✓ '+esc(t.pRefNote)+'</div>':'');
  }
  if(t.pOutOfRange){
    var nOut=(typeof proteinReviewList==='function')?proteinReviewList().length:0;
    html+='<div class="macro-prot-flag" style="margin-top:8px;padding:8px 10px;border-radius:6px;background:#fff4e5;color:#8a4b00;font-size:12px;font-weight:600">'
      +'⚠️ εκτός εύρους preset — έλεγξε: '+_gkgStr(t.pGkg)+' g/kg (εύρος '+esc(t.pRange.label)+' '+_rangeStr(t.pRange)+')'
      +'<div style="font-weight:400;margin-top:4px">Η τιμή κράτησε τα γραμμάρια πρωτεΐνης που είχε ο πελάτης (μετατροπή σε g/kg).</div>'
      +'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">'
      +'<button type="button" class="btn secondary" onclick="proteinUsePresetDefault()">→ '+String(t.pRange.def).replace('.',',')+' g/kg (προεπιλογή)</button>'
      +'<button type="button" class="btn secondary" onclick="proteinKeepReviewed()">Κράτα '+_gkgStr(t.pGkg)+' g/kg</button>'
      +(nOut?'<button type="button" class="btn tertiary" onclick="openProteinReviewList()">Όλοι οι πελάτες εκτός εύρους ('+nOut+')</button>':'')
      +'</div></div>';
  }
  html+='<div class="macro-split-bar">'
    +'<span class="macro-split-p" style="width:'+t.pPct+'%">Π '+t.pPct+'%</span>'
    +'<span class="macro-split-f" style="width:'+t.fPct+'%">Λ '+t.fPct+'%</span>'
    +'<span class="macro-split-c" style="width:'+t.cPct+'%">Υ '+t.cPct+'%</span>'
    +'</div>'
    +'<div class="macro-split-vals">'
    +'<span class="macro-p-val">Πρωτεΐνη: '+t.p+'g&nbsp;&nbsp;('+t.pPct+'%)&nbsp;&nbsp;·&nbsp;&nbsp;'+_gkgStr(t.protGperKg)+' g/kg</span>'
    +'<span class="macro-f-val">Λιπαρά: '+t.f+'g&nbsp;&nbsp;('+t.fPct+'%)'+perKg(t.f)+'</span>'
    +'<span class="macro-c-val">Υδατ/κες: '+t.carb+'g&nbsp;&nbsp;('+t.cPct+'%)'+perKg(t.carb)+'</span>'
    +'</div>'
    +'<div style="font-size:12px;color:#666;margin-top:6px;font-style:italic">Πρωτεΐνη σε g/kg (Jäger 2017· Thomas 2016) · λίπος % θερμίδων (ελάχιστο 20% και 0,5 g/kg) · υδατάνθρακες = ό,τι μένει.</div>'
    +buildInsightsPanelHtml(c,t)
    +'</div>'
    +'</div>';
  return html;
}

// ── H3: εφάπαξ μετατροπή παλιού % πρωτεΐνης → g/kg (ίδια γραμμάρια) + λίστα πελατών εκτός εύρους ──
// Τρέχει μετά τη φόρτωση από το cloud (Cloud._afterLoadMigrations). Πελάτες χωρίς βάρος/ηλικία/ύψος
// μένουν στο παλιό % (ίδια γραμμάρια) και μετατρέπονται σε επόμενη φόρτωση, όταν συμπληρωθούν.
function migrateClientProteinGkg(c){
  if(!c || c.deleted || c.protGkg>0 || c.protGkgSrc) return false;
  if(!(c.weight>0)) return false;
  var t; try{ t=calcTDEE(c); }catch(e){ return false; }
  if(!t || t.incomplete || !(t.pRefKg>0) || !(t.p>0)) return false;
  // Απόφαση 12-18 (α): γραμμάρια από τους ΑΠΟΘΗΚΕΥΜΕΝΟΥΣ ημερήσιους στόχους (ό,τι ίσχυε την τελευταία
  // φορά που ανοίχτηκε ο πελάτης)· διαφορετικά ανά ημέρα → μέσος όρος εβδομάδας. Χωρίς αποθηκευμένους
  // στόχους, ή χωρίς ΚΑΝΕΝΑ δημοσιευμένο πλάνο (οι στόχοι δεν έφτασαν ποτέ σε κανέναν και μπορεί να είναι από
  // μισοσυμπληρωμένο προφίλ) → ο νέος (H1+H2) υπολογισμός. g/kg = γραμμάρια ÷ τρέχον βάρος αναφοράς
  // (4 δεκαδικά → ίδια γραμμάρια).
  var published=clientHasPublishedPlan(c);
  var sv=published?savedDayProtein(c):null;
  var grams=sv?sv.g:t.p;
  c.protGkg=+(grams/t.pRefKg).toFixed(4);
  c.protGkgSrc='migrated';
  c.protMigration={fromPct:(c.macroP!=null?c.macroP:25), grams:grams, refKg:t.pRefKg,
    source:sv?'dayTargets':(published?'calc':'calc-unpublished'), published:published, dayMin:sv?sv.min:null, dayMax:sv?sv.max:null, calcGrams:t.p,
    date:new Date().toISOString().slice(0,10)};
  return true;
}
// Έχει φτάσει ποτέ πλάνο στον πελάτη μέσω συνδέσμου; (δημοσίευση τώρα, «σταλμένο» στο Ιστορικό πλάνων,
// παλιός σύνδεσμος που έληξε, ή Μενού επιλογών). Το c.shareToken ΔΕΝ μετρά — φτιάχνεται απλώς με το άνοιγμα.
function clientHasPublishedPlan(c){
  if(!c) return false;
  if(c._publishedPlanHash!=null && c._publishedPlanHash!=='') return true;
  if(Array.isArray(c.prevShareTokens) && c.prevShareTokens.length) return true;
  if(Array.isArray(c.mixSent) ? c.mixSent.length : !!c.mixSent) return true;
  return (c.savedPlans||[]).some(function(p){ return p && (p.kind==='sent' || (p.sentDates && p.sentDates.length)); });
}
// Πρωτεΐνη από τα αποθηκευμένα c.dayTargets (7 ημέρες, όλες με p>0) → {g: μέσος όρος, min, max, varied} ή null.
function savedDayProtein(c){
  var dt=c && c.dayTargets;
  if(!Array.isArray(dt) || dt.length!==7) return null;
  var ps=[];
  for(var i=0;i<7;i++){ var d=dt[i]; if(!d || typeof d!=='object' || !(+d.p>0)) return null; ps.push(+d.p); }
  var sum=ps.reduce(function(a,b){return a+b;},0), mn=Math.min.apply(null,ps), mx=Math.max.apply(null,ps);
  return {g:Math.round(sum/7), min:mn, max:mx, varied:mn!==mx};
}
// Έχει τρέξει η μετατροπή σε αυτή τη συνεδρία; Μέχρι τότε η ζωγραφιά δεν ξαναγράφει τα c.dayTargets ενός παλιού
// (χωρίς protGkg/protGkgSrc) πελάτη — βλ. getDayTgtEff. Ξεκινά false σε κάθε φόρτωση σελίδας.
var _protMigrationRan=false;
function proteinMigrationPending(c){
  return !_protMigrationRan && !!c && !(c.protGkg>0) && !c.protGkgSrc;
}
function runProteinGkgMigration(){
  _protMigrationRan=true;
  if(typeof clients==='undefined' || !clients || !clients.length) return 0;
  var n=0;
  clients.forEach(function(c){ if(migrateClientProteinGkg(c)) n++; });
  // Ένα upload μία φορά (όπως runAllergenListMigration)· μετά, όλοι έχουν protGkgSrc και δεν ξανατρέχει.
  if(n && typeof save==='function') save();
  return n;
}
// Πελάτες (όχι διαγραμμένοι) με πρωτεΐνη εκτός του εύρους του preset τους που δεν έχουν ελεγχθεί.
function proteinReviewList(){
  if(typeof clients==='undefined' || !clients) return [];
  var out=[];
  clients.forEach(function(c){
    if(!c || c.deleted || !(c.weight>0)) return;
    var t; try{ t=calcTDEE(c); }catch(e){ return; }
    if(t && t.pOutOfRange) out.push({id:c.id, name:c.name||'—', former:(typeof lcIsFormer==='function')&&lcIsFormer(c),
      gkg:t.pGkg, g:t.p, range:t.pRange});
  });
  out.sort(function(a,b){ return (a.former-b.former) || (Math.abs(b.gkg-(b.range.lo+b.range.hi)/2)-Math.abs(a.gkg-(a.range.lo+a.range.hi)/2)); });
  return out;
}
function openProteinReviewList(){
  var list=proteinReviewList();
  var old=document.getElementById('prot-review-modal'); if(old) old.remove();
  var rows=list.length?list.map(function(r){
    return '<tr><td style="padding:6px 8px">'+esc(r.name)+(r.former?' <span style="color:#888">(πρώην)</span>':'')+'</td>'
      +'<td style="padding:6px 8px;text-align:right"><b>'+_gkgStr(r.gkg)+'</b> g/kg · '+r.g+' g</td>'
      +'<td style="padding:6px 8px">'+esc(r.range.label)+' '+_rangeStr(r.range)+'</td>'
      +'<td style="padding:6px 8px"><button type="button" class="btn secondary" onclick="document.getElementById(\'prot-review-modal\').remove();selectClient(\''+esc(r.id)+'\');renderMain();swTab(1);">Άνοιγμα</button></td></tr>';
  }).join(''):'<tr><td style="padding:10px">Κανένας πελάτης εκτός εύρους 🎉</td></tr>';
  var m=document.createElement('div');
  m.id='prot-review-modal'; m.className='modal-overlay';
  m.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;z-index:10000';
  m.onclick=function(e){ if(e.target===m) m.remove(); };
  m.innerHTML='<div style="background:var(--card-bg,#fff);color:var(--text,#222);border-radius:10px;max-width:720px;width:94%;max-height:80vh;overflow:auto;padding:16px">'
    +'<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b>🥩 Πρωτεΐνη εκτός εύρους preset ('+list.length+')</b>'
    +'<button type="button" class="btn tertiary" onclick="document.getElementById(\'prot-review-modal\').remove()">✕</button></div>'
    +'<div style="font-size:12px;color:#5b6b67;margin-bottom:8px">Η μετατροπή σε g/kg κράτησε τα γραμμάρια πρωτεΐνης που είχε κάθε πελάτης. Σε κάθε πελάτη: «→ προεπιλογή» ή «Κράτα».</div>'
    +'<table style="width:100%;border-collapse:collapse;font-size:13px">'+rows+'</table></div>';
  document.body.appendChild(m);
}

// 💊 Creatine monohydrate suggestion for strength/power sports (ISSN Position Stand, Kreider et al. 2017).
// Purely informational — no food exclusion or macro change. Empty for any other sport/diet type.
var CREATINE_SUGGESTED_SPORTS={weightlifting:1,crossfit:1,mma:1,bjj:1,boxing:1};

