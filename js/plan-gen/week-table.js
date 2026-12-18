// js/plan-gen/week-table.js
// The weekly-plan table renderer, extracted verbatim from js/app-part3.js
// (module split wave 19): mealSourceBadge, regenerateDay, renderWeekTable.
// Pure fn declarations, no load-time code. renderWeekTable is the app's main
// plan view; it calls getMicronutrientHtml / renderMedScore / validateFoodDistribution
// / getSupplementRecommendations / enableMealDragDrop / initializeMealTiming etc.
// — some in sibling plan-gen/* modules, some still further down app-part3.js — all
// at call time (runtime). External callers (11-undo-redo, app-part2/4, gen-plan.js,
// tracking.js) are runtime too. Loads right before app-part3.js.

/* ======== WEEKLY TABLE ======== */
// Ποιο "tier" παρήγαγε το γεύμα (πρόγραμμα Priority 0-3 στο genPlan) — μικρό badge ενημέρωσης, όχι λειτουργικό
function mealSourceBadge(meal){
  if(!meal) return '';
  var src = meal.source || (meal.fromLibrary ? 'library' : (meal.recipeId ? 'recipe' : null));
  if(!src) return '';
  var MAP = {
    'own-history': {icon:'🕓', label:'Δικό του ιστορικό', bg:'#e0f2f1', color:'#00695c'},
    library:   {icon:'⭐', label:'Πρότυπο γεύσης', bg:'#fff8e1', color:'#f9a825'},
    recipe:    {icon:'👨‍🍳', label:'Συνταγή', bg:'#e3f2fd', color:'#1565C0'},
    saved:     {icon:'💾', label:'Αποθηκευμένο', bg:'#e8f5e9', color:'var(--good)'},
    generated: {icon:'✨', label:'Δημιουργήθηκε', bg:'#f3e5f5', color:'#8e24aa'},
    template:  {icon:'📋', label:'Πρότυπο', bg:'#f5f5f5', color:'#757575'}
  };
  var m = MAP[src];
  if(!m) return '';
  return '<span class="meal-source-badge" style="display:block;font-size:12px;font-weight:600;padding:1px 5px;border-radius:6px;margin-bottom:3px;background:'+m.bg+';color:'+m.color+';width:fit-content" title="Πηγή γεύματος: '+m.label+'">'+m.icon+' '+m.label+'</span>';
}

// Ξαναδημιουργεί ΜΟΝΟ μία ημέρα (όχι όλη την εβδομάδα) — τρέχει το κανονικό genPlan εσωτερικά
// και κρατάει μόνο το αποτέλεσμα της ζητούμενης ημέρας, επαναφέροντας τις υπόλοιπες όπως ήταν.
function regenerateDay(dayIndex){
  var c=getC();
  if(!c || !c.weekPlan || !Object.keys(c.weekPlan).length) return;
  var errors=validateClientData(c);
  if(errors.length>0){ showValidationErrors(errors); return; }
  pregnancyBlockCheck(c, function(){
    showConfirmDialog('Αναδημιουργία μόνο της ημέρας «'+DAYS[dayIndex]+'»;', function(){
      var oldPlan = deepClone(c.weekPlan);
      // Το genPlan «αναγνωρίζει» τους στόχους όλων των ημερών· εδώ αλλάζει μόνο μία → κρατάμε τις άλλες.
      var tgtBase=(typeof _poSnap==='function'&&_poSnap(c))?_poSnap(c).keys.slice():null;
      genPlan();
      var newDay = deepClone(c.weekPlan[dayIndex]);
      c.weekPlan = deepClone(oldPlan);
      c.weekPlan[dayIndex] = newDay;
      if(tgtBase&&_poSnap(c)){ _poSnap(c).keys=tgtBase; poTargetsReset(c,[dayIndex]); }
      save();
      renderWeekTable();
      showSuccessToast('🔄 Η ημέρα «'+DAYS[dayIndex]+'» αναδημιουργήθηκε!');
    }, {icon:'🔄', confirmLabel:'Αναδημιουργία'});
  });
}

function renderWeekTable(){
  var c=getC();var con=document.getElementById('week-con');if(!con)return;
  if(!c||!Object.keys(c.weekPlan).length){con.innerHTML='<div style="padding:20px;color:var(--text-muted);font-size:12px">Δεν υπάρχει πλάνο — πάτα «Δημιουργία πλάνου»</div>';return;}
  // Mediterranean compliance score badge
  var scoreHtml=renderMedScore(c.weekPlan);
  var _alChk=(typeof clientAllergenChecker==='function')?clientAllergenChecker(c):function(){return null;};
  var mealNames=(c.weekPlan[0]||[]).map(function(m){return m.name;});
  var _hhOn=hhOthers(c).length>0;   // 🏠 νοικοκυριό με άλλο (μη διαγραμμένο) μέλος
  var numMeals=mealNames.length;

  var trainD=c.trainDays||[false,false,false,false,false,false,false];
  var trainTimes=c.trainTimesByDay||['','','','','','',''];

  // Supplement recommendations now shown in modal only (not inline)

  // ✅ IMPROVEMENT 1: Build summary card with client info
  var tdeeInfo = calcTDEE(c);

  // Define activity & goal labels locally for this function
  var actL = {sed:'Καθιστικός',light:'Ελαφρά ενεργός',mod:'Μέτρια ενεργός',active:'Έντονα ενεργός'};
  var goalL = {mild:'Ήπια απώλεια',loss:'Απώλεια βάρους',maintain:'Διατήρηση',gain:'Αύξηση μάζας',running:'Δρομείς'};

  // ✅ Fallback '—' αντί για το ίδιο το JS "undefined" όταν λείπει εντελώς το πεδίο (π.χ. ελλιπώς
  // συμπληρωμένος πελάτης) — πριν εμφανιζόταν κυριολεκτικά η λέξη "undefined" στο summary card.
  var activityLabel = actL[c.activity] || c.activity || '—';
  var goalLabel = goalL[c.goalMain] || c.goalMain || '—';
  var bmiVal = (c.weight && c.height) ? (c.weight / ((c.height/100) * (c.height/100))).toFixed(1) : '—';

  // ✅ Ring "θερμίδες εβδομάδας" — μ.ο. πραγματικού αθροίσματος γευμάτων (calculateDailyTotals,
  // Dietologist.html, ΙΔΙΑ συνάρτηση με το report modal του app-part3.js) έναντι του ημερήσιου
  // στόχου (per-day c.dayTargets[d].k αν υπάρχει, αλλιώς το γενικό tdeeInfo.target). Ζωντανή ένδειξη
  // "πόσο κοντά είναι το πλάνο στον στόχο" — ξαναϋπολογίζεται σε κάθε renderWeekTable(), δηλ. σε κάθε
  // προσθήκη/αφαίρεση τροφίμου. Μετράει μόνο μέρες που έχουν έστω 1 γεύμα — μια εντελώς άδεια μέρα δεν
  // πρέπει να τραβάει το ποσοστό προς τα κάτω σαν "αποτυχία".
  var weekActualK=0, weekTargetK=0, weekDaysCounted=0;
  for(var _wdi=0;_wdi<7;_wdi++){
    var _wdTotals=calculateDailyTotals(c.weekPlan[_wdi]||[]);
    if(_wdTotals.k>0){
      weekActualK+=_wdTotals.k;
      weekTargetK+=(c.dayTargets&&c.dayTargets[_wdi]&&c.dayTargets[_wdi].k)?c.dayTargets[_wdi].k:tdeeInfo.target;
      weekDaysCounted++;
    }
  }
  var weekKcalPct=weekTargetK>0?Math.max(0,Math.min(150,Math.round(weekActualK/weekTargetK*100))):null;
  var weekKcalRingHtml=weekKcalPct==null?'':(
    pctRing(Math.min(100,weekKcalPct),{size:40,thickness:5,color:weekKcalPct>=100?'var(--good)':'var(--teal)',track:'var(--teal-tint)',label:false})
    +'<span style="font-size:12px;color:var(--text-sub)">'+weekKcalPct+'% μ.ο. στόχου θερμίδων <span style="color:var(--text-muted)">('+weekDaysCounted+' μέρες με γεύματα)</span></span>'
  );

  var divider='<span style="width:1px;height:16px;background:var(--border-light)"></span>';
  var summaryCard = '<div style="background:var(--card-bg);border:1px solid var(--border-light);border-radius:10px;padding:8px 14px;margin-bottom:12px;display:flex;align-items:center;gap:14px;flex-wrap:wrap">'
    +'<span style="font-size:13px;font-weight:700;color:var(--wk-accent-fg)">👤 ' + esc(c.name) + '</span>'
    +divider
    +'<span style="font-size:12px;color:var(--text-sub)">📊 ' + (c.weight||'—') + 'kg / ' + (c.height||'—') + 'cm · BMI ' + bmiVal + '</span>'
    +divider
    +'<span style="font-size:12px;color:var(--text-sub)">🎯 ' + goalLabel + '</span>'
    +divider
    +'<span style="font-size:12px;font-weight:700;color:#e65100">🔥 ' + Math.round(tdeeInfo.target) + ' kcal</span>'
    +divider
    +'<span style="font-size:12px;color:var(--text-sub)">Π:' + Math.round(tdeeInfo.p) + 'g · Λ:' + Math.round(tdeeInfo.f) + 'g · Υ:' + Math.round(tdeeInfo.carb) + 'g</span>'
    +(weekKcalRingHtml?(divider+'<span style="display:flex;align-items:center;gap:8px">'+weekKcalRingHtml+'</span>'):'')
    +'</div>';

  // ✅ Legend για τις χρωματιστές κουκκίδες τροφίμων — ίδια hex codes με getFoodColorHex()
  var foodDotLegend='<div style="background:var(--panel-bg);border:1px solid var(--border-light);border-radius:6px;padding:6px 10px;margin-bottom:10px;font-size:12px;color:var(--text-muted);display:flex;flex-wrap:wrap;gap:10px;align-items:center">'
    +'<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#5DADE2;margin-right:4px;vertical-align:middle"></span>Πρωτεΐνη</span>'
    +'<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#F8B739;margin-right:4px;vertical-align:middle"></span>Δημητριακά/Άλλα</span>'
    +'<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#52B788;margin-right:4px;vertical-align:middle"></span>Λαχανικά</span>'
    +'<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#E8A0BF;margin-right:4px;vertical-align:middle"></span>Αυγά/Γαλακτ.</span>'
    +'<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#C77DFF;margin-right:4px;vertical-align:middle"></span>Φρούτα</span>'
    +'<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#FFB703;margin-right:4px;vertical-align:middle"></span>Ξηροί καρποί</span>'
    +'<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#FB8500;margin-right:4px;vertical-align:middle"></span>Λάδια</span>'
    +'<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#B5651D;margin-right:4px;vertical-align:middle"></span>Μπαχαρικά</span>'
    +'</div>';

  // Build table HTML — show T/R badge in header + training time
  // Το κουμπί «Προσθήκη γεύματος» εμφανίζεται σε ΟΛΑ τα πλάνα (π.χ. ένα έξτρα σνακ). Όταν υπάρχει
  // ημέρα με 2+ προπονήσεις (2 MET δραστηριότητες στην ίδια ημέρα) προστίθεται και η υπόδειξη.
  var dblDays=getDoubleTrainingDays(c);
  var dblHint='';
  if(dblDays.length){
    var dblNames=dblDays.map(function(i){return DAYS[i];}).join(', ');
    dblHint='<span style="font-size:12px;color:var(--wk-accent-fg);background:var(--teal-tint);border:1px solid #b5dcd6;border-radius:8px;padding:4px 10px">🏋️ Διπλή προπόνηση: <b>'+dblNames+'</b> — πρόσθεσε γεύμα πριν/ανάμεσα στις προπονήσεις</span>';
  }
  // 🎨 Υπόμνημα χρωμάτων: ανοίγει με κλικ (ήταν μόνιμη γραμμή πάνω από τον πίνακα)
  var legendToggle='<details class="plan-legend"><summary>🎨 Χρώματα</summary>'+foodDotLegend+'</details>';
  var addMealBar='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:10px;flex-wrap:wrap">'
    +'<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">'+legendToggle+dblHint+'</div>'
    +'<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">'+((typeof frBtnHtml==='function')?frBtnHtml(c):'')+((typeof piToggleBtnHtml==='function')?piToggleBtnHtml(c):'')
    +'<button onclick="openAddMealSlotModal()" title="Πρόσθεσε ένα έξτρα γεύμα (π.χ. ένα ακόμα ενδιάμεσο/σνακ) σε όλες τις ημέρες" style="background:#025857;color:#fff;border:none;padding:7px 14px;border-radius:6px;cursor:pointer;font-size:12px;font-weight:600">➕ Προσθήκη γεύματος</button>'
    +'</div></div>';
  // ⚠️ «Οι στόχοι άλλαξαν» — πάνω από «Προσθήκη γεύματος» (calc/portion-optimizer.js)
  var tgtBanner=(typeof poTargetsBannerHtml==='function')?poTargetsBannerHtml(c):'';
  var html=summaryCard+buildHouseholdPlanBar(c)+tgtBanner+addMealBar+'<table class="week-table"><thead><tr><th>Γεύμα</th>';
  DAYS.forEach(function(d,di){
    // ✅ Native title tooltip explains T/R on hover instead of a permanent banner repeating
    // the same explanation once above a table where the badge already appears 7 times.
    var badge=trainD[di]?'<span title="Ημέρα με άσκηση: περισσότερες θερμίδες για ενέργεια + ανάκαμψη" style="background:#025857;color:#fff;border-radius:8px;font-size:10px;padding:1px 5px;margin-left:3px;cursor:help">T</span>':'<span title="Ημέρα ανάπαυσης: λιγότερες θερμίδες λόγω μειωμένης δαπάνης ενέργειας" style="background:var(--wk-rest-bg);color:var(--wk-rest-fg);border-radius:8px;font-size:12px;padding:1px 5px;margin-left:3px;cursor:help">R</span>';
    var timeStr='';
    if(trainD[di]&&trainTimes[di]&&trainTimes[di].length>0){
      timeStr='<div style="font-size:12px;color:var(--wk-th-sub);margin-top:2px;font-weight:400">🕐 '+trainTimes[di]+'</div>';
    }
    // ✅ Phase 1: Add sport display for training days
    var sportStr='';
    if(trainD[di]&&c.sport){
      sportStr='<div class="sport-header-dietitian" style="font-size:12px;color:var(--wk-th-sub);margin-top:2px;font-weight:500">'+c.sport+'</div>';
    }
    // 🥤 CHO Training Protocol (Phase 3) — compact pre·during·post strip on training-day headers,
    // mirrors what the client sees. No-op unless the dietitian opted the client in.
    var choStr='';
    if(c.choProtocol&&c.choProtocol.enabled&&typeof computeCHOTargets==='function'){
      var _ccr=null; try{_ccr=computeCHOTargets(c,tdeeInfo,di);}catch(_e){_ccr=null;}
      if(_ccr&&(_ccr.isTrainingDay||_ccr.isMatchDay)){
        var _dur=_ccr.during.applicable?(_ccr.during.gramsPerHour+'/h'):'—';
        choStr='<div title="Υδατάνθρακες πριν · κατά · μετά (g) — ίδιο με το πλάνο του πελάτη" '
          +'style="font-size:12px;font-weight:700;color:var(--wk-accent-fg);background:var(--teal-tint);border:1px dashed #7fcbbf;'
          +'border-radius:6px;padding:1px 4px;margin-top:3px;cursor:help">🥤 '
          +_ccr.pre.grams+'·'+_dur+'·'+_ccr.post.grams+' g</div>';
      }
    }
    // ✅ Ένα κουμπί "⋮" αντί για 2 γυμνά εικονίδια — το μενού που ανοίγει έχει ορατό κείμενο
    // ("Αντιγραφή σε άλλες ημέρες" κ.λπ.) αντί να βασίζεται μόνο σε tooltip πάνω σε 2 μικρά
    // εικονίδια δίπλα-δίπλα, δύσκολα να τα ανακαλύψει κανείς την πρώτη φορά.
    var dayMenuId='day-menu-'+di;
    var dayMenuBtn='<button class="day-menu-btn" onclick="event.stopPropagation();toggleDayMenu(\''+dayMenuId+'\')" title="Ενέργειες ημέρας" aria-label="Ενέργειες ημέρας">⋮</button>';
    var dayMenuDropdown='<div id="'+dayMenuId+'" class="day-menu-dropdown">'
      +'<button onclick="copyDayPrompt(this,'+di+');closeDayMenu(\''+dayMenuId+'\')">📋 Αντιγραφή σε άλλες ημέρες</button>'
      +'<button onclick="regenerateDay('+di+');closeDayMenu(\''+dayMenuId+'\')">🔄 Αναδημιουργία μόνο αυτής</button>'
      +'<button onclick="adjustPlanPortions('+di+');closeDayMenu(\''+dayMenuId+'\')">⚖️ Προσαρμογή ποσοτήτων ημέρας</button>'
      +'<button onclick="swapDayPrompt(this,'+di+');closeDayMenu(\''+dayMenuId+'\')">🔁 Ανταλλαγή με άλλη ημέρα</button>'
      +(_hhOn?'<button onclick="openHouseholdApply(\'day\','+di+');closeDayMenu(\''+dayMenuId+'\')">↔️ Εφαρμογή ημέρας σε…</button>':'')
      +'</div>';
    var tgtChip=(typeof poTargetsDayChip==='function')?poTargetsDayChip(c,di):'';
    html+='<th style="position:relative">'+d+badge+timeStr+sportStr+choStr+tgtChip+dayMenuBtn+dayMenuDropdown+'</th>';
  });
  html+='</tr></thead><tbody>';

  for(var mi=0;mi<numMeals;mi++){
    // ✅ Phase 2: Add meal timing icons with profiles
    var mealTiming='regular';
    if(c.weekPlan[0]&&c.weekPlan[0][mi]&&c.weekPlan[0][mi].mealTiming){
      mealTiming=c.weekPlan[0][mi].mealTiming;
    }
    var timingProf=MEAL_TIMING_PROFILES[mealTiming]||MEAL_TIMING_PROFILES.regular;
    var timingInfo='Π:'+timingProf.p+'% Λ:'+timingProf.f+'% Υ:'+timingProf.c+'% — '+timingProf.desc;

    // ✅ HORIZONTAL LAYOUT: Meal name as section header
    var timingBadge=(mealTiming&&mealTiming!=='regular')
      ?'<span style="background:#025857;color:#fff;border-radius:8px;font-size:10px;padding:1px 7px;margin-left:8px;font-weight:600" title="'+timingProf.desc+'">'+timingProf.label+'</span>'
      :'';
    html+='<tr style="background:linear-gradient(90deg, #f8f8f8 0%, #f0f0f0 100%);box-shadow:0 2px 4px rgba(0,0,0,0.05)"><td colspan="8" class="meal-section-header" data-timing-info="'+timingInfo+'">'
      +'<span style="font-weight:700;color:var(--wk-accent-fg);font-size:12px">'+timingProf.icon+' '+esc(mealNames[mi])+'</span>'
      +timingBadge
      +'<button onclick="renameMealSlot('+mi+')" title="Μετονομασία γεύματος" aria-label="Μετονομασία γεύματος" style="background:none;border:none;cursor:pointer;font-size:12px;opacity:0.55;margin-left:6px" class="meal-slot-ctl">✏️</button>'
      +'<button onclick="deleteMealSlot('+mi+')" title="Διαγραφή γεύματος (όλες τις ημέρες)" aria-label="Διαγραφή γεύματος (όλες τις ημέρες)" style="background:none;border:none;cursor:pointer;font-size:12px;opacity:0.55" class="meal-slot-ctl">🗑️</button>'
      // 📲 τήρηση ανά γεύμα + «αλλάζει συχνά» από το link (plan-gen/plan-insights.js)
      +((typeof piSlotHeaderHtml==='function')?piSlotHeaderHtml(c,mi):'')
      +'</td></tr>';
    var rowBg=(mi%2===0)?'background:var(--panel-bg)':'background:var(--card-bg)';
    html+='<tr style="'+rowBg+'"><td class="meal-label" style="visibility:hidden"></td>';
    for(var d=0;d<7;d++){
      var foods=(c.weekPlan[d]&&c.weekPlan[d][mi])?c.weekPlan[d][mi].foods:[];
      // ✅ Phase 4: Add meal timing data attribute
      var dayMealTiming='regular';
      if(c.weekPlan[d]&&c.weekPlan[d][mi]&&c.weekPlan[d][mi].mealTiming){
        dayMealTiming=c.weekPlan[d][mi].mealTiming;
      }
      html+='<td class="day-cell" data-d="'+d+'" data-mi="'+mi+'" data-meal-timing="'+dayMealTiming+'" style="'+rowBg+'">';
      if(foods.length){
        html+='<span class="meal-drag-handle" title="Σύρε ΟΛΟΚΛΗΡΟ το γεύμα σε άλλη ημέρα/γεύμα (αντιγραφή)" aria-label="Σύρε ολόκληρο το γεύμα (αντιγραφή)">&#10303;</span>';
      }
      html+=mealSourceBadge(c.weekPlan[d]&&c.weekPlan[d][mi]);
      if(typeof piCellBadgesHtml==='function') html+=piCellBadgesHtml(c,d,mi);
      var _hhDr=_hhOn?hhSharedDrift(c,c.weekPlan[d]&&c.weekPlan[d][mi],d):null;
      if(_hhDr&&_hhDr.length) html+='<span class="meal-source-badge hh-drift-badge" style="display:block;font-size:12px;font-weight:600;padding:1px 5px;border-radius:6px;margin-bottom:3px;background:#fff4e5;color:#6b3f00;border:1px solid #f0b862;width:fit-content;cursor:help" title="'+esc(hhDriftTitle(_hhDr))+' — από το ⋮: «🔄 Κάνε τους άλλους ίδιους» ή «✂️ Όχι πια κοινό»">⚠️ Κοινό — διαφέρει</span>';
      else if(_hhDr) html+='<span class="meal-source-badge" style="display:block;font-size:12px;font-weight:600;padding:1px 5px;border-radius:6px;margin-bottom:3px;background:#E2EEE5;color:#014545;width:fit-content" title="Κοινό γεύμα νοικοκυριού — εμφανίζεται στο link κουζίνας">🏠 Κοινό</span>';
      // Γραμμή-τίτλος έτοιμου/branded γεύματος — ό,τι βλέπει κι ο πελάτης στο link/PDF, με κουμπί × για αφαίρεση.
      var _mObj=c.weekPlan[d]&&c.weekPlan[d][mi];
      if(_mObj&&_mObj.dishLabels&&_mObj.dishLabels.length){
        _mObj.dishLabels.forEach(function(_lbl,_li){
          html+='<div style="display:flex;align-items:center;gap:4px;font-size:12px;font-weight:700;color:var(--wk-accent-fg);background:var(--teal-tint);border:1px solid #b5dcd6;border-radius:6px;padding:2px 5px;margin-bottom:3px" title="Έτοιμο γεύμα — ο πελάτης το παραγγέλνει με αυτό το όνομα">'
            +'<span style="flex:1;min-width:0">🍽️ '+esc(_lbl)+'</span>'
            +'<button onclick="removeDishLabel('+d+','+mi+','+_li+')" title="Αφαίρεση τίτλου" aria-label="Αφαίρεση τίτλου" style="background:none;border:none;cursor:pointer;font-size:12px;line-height:1;color:var(--wk-accent-fg);opacity:.6;flex-shrink:0">&times;</button>'
            +'</div>';
        });
      }
      foods.forEach(function(food,fi){
        // Free meal special display
        if(food.n===FREE_MEAL_MARKER){
          html+='<div style="text-align:center;padding:6px 4px;background:#fff8e1;border:1px dashed #f9a825;border-radius:7px;margin-bottom:2px">'
            +'<span style="font-size:12px;font-weight:700;color:#f57f17">🎉 Ελεύθερο γεύμα</span>'
            +'<button class="chip-del" onclick="delF('+d+','+mi+','+fi+')" aria-label="Διαγραφή τροφίμου" style="margin-left:4px;color:#f9a825">&#10005;</button>'
            +'</div>';
          return;
        }
        var hasSrv=PORTIONS[food.n]&&PORTIONS[food.n].length>0;
        var fu=FOOD_UNITS[food.n];
        // Use stored unit (food.u) if available, otherwise use default from FOOD_UNITS
        var displayUnit = food.u !== undefined ? food.u : (fu ? fu.u : 'g');
        var chipVal, chipMax, chipChg;
        // Ακέραιο τρόφιμο (ψωμί/αυγό/φρούτο) με αποθηκευμένα γραμμάρια < μισή μερίδα:
        // δείξε τα ΠΡΑΓΜΑΤΙΚΑ γραμμάρια, όχι ψεύτικο «1 φέτα» που κρύβει τη διαφορά από
        // tooltip/σύνολα/PDF (self-heal στο selectClient/pickChip το διορθώνει κανονικά).
        var subUnitWhole = fu && displayUnit !== 'g' && WHOLE_UNIT_FOODS[food.n] && Math.round(food.g / fu.g) < 1;
        if (displayUnit === 'g' || !fu || subUnitWhole) {
          chipVal = food.g;
          chipMax = 999;
          chipChg = 'updG('+d+','+mi+','+fi+',this.value)';
        } else {
          chipVal = WHOLE_UNIT_FOODS[food.n]
            ? Math.max(1, Math.round(food.g / fu.g))
            : Math.max(0.1, Math.round(food.g / fu.g * 10) / 10);
          chipMax = 10;
          chipChg = 'updG('+d+','+mi+','+fi+',this.value*'+fu.g+')';
        }
        var chipUnit = pluralUnit(subUnitWhole ? 'g' : displayUnit, chipVal);
        var hasIng=((FOODS[food.n]&&FOODS[food.n].ingredients)||(typeof FYH_RECIPE_EXPAND!=='undefined'&&FYH_RECIPE_EXPAND[food.n]))?'<button class="chip-srv" onclick="showRecipeModal(\''+food.n.replace(/'/g,"\\'")+'\')" title="Δείτε τα συστατικά" aria-label="Δείτε τα συστατικά">📖</button>':'';
        var hasExpand=FYH_RECIPE_EXPAND[food.n]?'<button class="chip-srv" onclick="expandRecipeInPlan('+d+','+mi+','+fi+')" title="Άνοιγμα υλικών — επεξεργασία ποσοτήτων" aria-label="Άνοιγμα υλικών — επεξεργασία ποσοτήτων">🔽</button>':'';
        var borderColor=getFoodColorHex(food.n);
        var rvTip=cm(food.n,food.g);
        var macroTip='<div class="chip-macro-tip">'
          +'<span style="color:var(--mac-p)">Π '+Math.round(rvTip.p)+'</span> '
          +'<span style="color:var(--mac-f)">Λ '+Math.round(rvTip.f)+'</span> '
          +'<span style="color:var(--mac-c)">Υ '+Math.round(rvTip.c)+'</span> '
          +'<span style="color:var(--mac-k);font-weight:700">&middot; '+Math.round(rvTip.k)+' kcal</span>'
          +'</div>';
        var _al=_alChk(food.n);
        html+='<div class="food-chip" data-d="'+d+'" data-mi="'+mi+'" data-fi="'+fi+'"'
          +(_al?(' style="outline:2px solid #c62828;background:#fdecea" title="⛔ ΑΛΛΕΡΓΙΑ πελάτη: '+esc(_al.label)+'"'):' title="Σύρε αυτό το υλικό σε άλλο γεύμα (αντιγραφή)"')+'>'
          +(_al?('<div style="font-size:12px;font-weight:700;color:#c62828;margin-bottom:1px">⛔ Αλλεργία: '+esc(_al.label)+'</div>'):'')
          +macroTip
          +'<div class="chip-r1">'
          +'<span class="food-dot" style="background:'+borderColor+'" title="Ομάδα τροφίμου"></span>'
          +'<div class="chip-name-wrap">'
          +'<input class="chip-inp" type="text" value="'+food.n+'" autocomplete="off" spellcheck="false" title="'+food.n+'"'
          +' data-d="'+d+'" data-mi="'+mi+'" data-fi="'+fi+'"'
          +' oninput="showChipSug(this)" onfocus="showChipSug(this)" onblur="closeDD()">'
          +'</div>'
          +'</div>'
          // 2026-11-22: ποσότητα + μονάδα μόνες τους στη 2η γραμμή, στοιχισμένες αριστερά. Τα κουμπιά που
          // φαίνονται μόνο στο hover (📖 🔽 ≡ 🔄 ✕) πήγαν σε .chip-tools (absolute, πάνω δεξιά) — πριν έπιαναν
          // χώρο ακόμα και αόρατα, και σε οθόνη ≤1440px η γραμμή ξεχείλιζε αριστερά: η ποσότητα έβγαινε
          // έξω από την κάρτα και φαινόταν σαν να ανήκει στη διπλανή μέρα.
          +'<div class="chip-r2">'
          +'<input class="chip-g" type="number" min="0" step="'+(displayUnit==='g'||!fu||subUnitWhole?'1':'0.1')+'" max="'+chipMax+'" value="'+chipVal+'" onchange="'+chipChg+'">'
          +'<button class="chip-unit-btn" onclick="cycleUnit('+d+','+mi+','+fi+')" title="Αλλαγή μονάδας" aria-label="Αλλαγή μονάδας">'+chipUnit+'</button>'
          +(fu&&fu.u==='μερίδ.'?'<span class="chip-ghint">('+food.g+'g)</span>':'')
          +'</div>'
          +'<span class="chip-tools">'
          +hasIng
          +hasExpand
          +(hasSrv?'<button class="chip-srv" onmousedown="event.preventDefault();showPortions(this,'+d+','+mi+','+fi+')" aria-label="Μερίδες">&#8801;</button>':'')
          +'<button class="chip-swap-btn" onclick="showMealAlternatives('+d+','+mi+')" title="Εναλλακτικό γεύμα" aria-label="Εναλλακτικό γεύμα">🔄</button>'
          +'<button class="chip-del" onclick="delF('+d+','+mi+','+fi+')" aria-label="Διαγραφή τροφίμου">&#10005;</button>'
          +'</span>'
          +'</div>';
        // Recipe ingredients — visible only in print/PDF
        if(FOODS[food.n]&&FOODS[food.n].ingredients){
          html+='<div class="chip-ingredients-print">';
          FOODS[food.n].ingredients.forEach(function(ing){
            var prep=ing.prep?' ('+ing.prep+')':'';
            var unit=ing.unit?' '+ing.unit:'';
            var size=ing.size?' '+ing.size:'';
            html+='<div style="font-size:12px;color:#666;padding:1px 0;margin-left:18px">• '+ing.item+': '+ing.qty+unit+size+prep+'</div>';
          });
          if(FOODS[food.n].time){html+='<div style="font-size:12px;color:var(--text-muted);padding:2px 0;margin-left:18px">⏱️ '+FOODS[food.n].time+'</div>';}
          html+='</div>';
        } else if(typeof FYH_RECIPE_EXPAND!=='undefined'&&FYH_RECIPE_EXPAND[food.n]){
          // FYH/expandable recipe → show its ingredients (scaled to portion) in print/PDF
          var rxPrint=FYH_RECIPE_EXPAND[food.n];
          var scPrint=(food.g||rxPrint.base)/rxPrint.base;
          html+='<div class="chip-ingredients-print">';
          rxPrint.ing.forEach(function(ing){
            var gPrint=Math.max(1,Math.round(ing.g*scPrint));
            html+='<div style="font-size:12px;color:#666;padding:1px 0;margin-left:18px">• '+ing.n+': '+gPrint+'g</div>';
          });
          html+='</div>';
        }
      });
      var mK2=0,mP2=0,mF2=0,mC2=0,mFi2=0;
      foods.forEach(function(f2){var rv=cm(f2.n,f2.g);mK2+=rv.k;mP2+=rv.p;mF2+=rv.f;mC2+=rv.c;mFi2+=rv.fi;});
      if(foods.length){
        var hasFree=foods.some(function(f){return f.n===FREE_MEAL_MARKER;});
        var lowProt=!hasFree&&mP2<15&&mP2>0;
        html+='<div class="meal-mac-bar">'
          +(lowProt?'<span class="prot-warn" title="Χαμηλή πρωτεΐνη — στόχος ≥15g/γεύμα για βέλτιστη MPS">⚠️</span>':'')
          +'<span style="color:var(--mac-p)">Π:'+Math.round(mP2)+'</span> '
          +'<span style="color:var(--mac-f)">Λ:'+Math.round(mF2)+'</span> '
          +'<span style="color:var(--mac-c)">Υ:'+Math.round(mC2)+'</span>'
          +(mFi2>=0.5?' <span style="color:var(--mac-fi)" title="Φυτικές ίνες">· 🌾'+mFi2.toFixed(1)+'g</span>':'')
          +' <span style="color:var(--mac-k);font-weight:700">&middot; '+Math.round(mK2)+' kcal</span></div>';
      }
      html+='<button class="chip-add" onclick="addF('+d+','+mi+')">+</button>';
      if(foods.length){
        var menuId='meal-menu-'+d+'-'+mi;
        html+='<div style="display:inline-block;position:relative;margin-left:8px;">'
          +'<button class="chip-add" onclick="toggleMealMenu(\''+menuId+'\')" style="background:#025857;color:#fff;border:none;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:12px;font-weight:bold;" title="Περισσότερες επιλογές">⋮</button>'
          +'<div id="'+menuId+'" class="meal-menu-dropdown" style="display:none;position:absolute;right:0;top:100%;background:var(--card-bg);border:1px solid var(--border-light);border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,0.15);z-index:100;min-width:200px;margin-top:4px;">'
          +'<button onclick="toggleFavoriteMeal('+d+','+mi+',this);closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:var(--text-strong);font-size:12px;white-space:nowrap;transition:background 0.2s;opacity:'+(isFavoriteMeal(d,mi)?'1':'0.5')+'" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">'+(isFavoriteMeal(d,mi)?'⭐ Αφαίρεση από Αγαπημένα':'⭐ Προσθήκη στα Αγαπημένα')+'</button>'
          +'<button onclick="saveCombo('+d+','+mi+');closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:var(--text-strong);font-size:12px;white-space:nowrap;transition:background 0.2s;" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">💾 Αποθήκευση</button>'
          +'<button onclick="balanceMacros('+d+','+mi+');closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:var(--text-strong);font-size:12px;white-space:nowrap;transition:background 0.2s;" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">⚖️ Ισορροπία</button>'
          +'<button onclick="copyMealToClipboard('+d+','+mi+');closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:var(--text-strong);font-size:12px;white-space:nowrap;transition:background 0.2s;" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">❐ Αντιγραφή</button>'
          +(_hhOn?'<button onclick="openHouseholdApply(\'meal\','+d+','+mi+');closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:var(--text-strong);font-size:12px;white-space:nowrap;transition:background 0.2s;" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">↔️ Εφαρμογή σε…</button>'
            +((function(){ var _dr=hhSharedDrift(c,c.weekPlan[d][mi],d); return _dr&&_dr.length; })()?'<button onclick="hhRealignMeal('+d+','+mi+');closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:#b36b00;font-size:12px;white-space:nowrap;transition:background 0.2s;" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">🔄 Κάνε τους άλλους ίδιους</button>':'')
            +(hhIsShared(c,c.weekPlan[d][mi],d)?'<button onclick="hhUnshareMeal('+d+','+mi+');closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:var(--text-strong);font-size:12px;white-space:nowrap;transition:background 0.2s;" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">✂️ Όχι πια κοινό</button>':''):'')
          +'<hr style="margin:4px 0;border:none;border-top:1px solid #eee;">'
          +'<button onclick="rateMeal('+d+','+mi+',1);closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:var(--text-strong);font-size:12px;white-space:nowrap;transition:background 0.2s;" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">👍 Μου άρεσε</button>'
          +'<button onclick="rateMeal('+d+','+mi+',-1);showMealAlternatives('+d+','+mi+');closeMealMenu(\''+menuId+'\')" style="display:block;width:100%;text-align:left;padding:10px 12px;background:none;border:none;cursor:pointer;color:#ff6b35;font-size:12px;white-space:nowrap;transition:background 0.2s;" onmouseover="this.style.background=\'var(--panel-bg)\'" onmouseout="this.style.background=\'none\'">👎 Δεν μου άρεσε</button>'
          +'</div>'
          +'</div>';
      }
      html+='</td>';
    }
    html+='</tr>';
  }

  // Totals row
  var tdeeR=calcTDEE(c);
  var effTgtArr=getDayTgtEff(c,tdeeR);
  var fiberDayTgt=getFiberTarget(c.age,c.sex);
  var lowFiDays=(typeof getLowFiberDayIndexes==='function')?getLowFiberDayIndexes(c):[];
  html+='<tr class="totals-row"><td class="meal-label">Σύνολο</td>';
  for(var d=0;d<7;d++){
    var tK=0,tP=0,tF=0,tC=0,tFi=0;
    (c.weekPlan[d]||[]).forEach(function(m){(m.foods||[]).forEach(function(f){var r=cm(f.n,f.g);tK+=r.k;tP+=r.p;tF+=r.f;tC+=r.c;tFi+=r.fi;});});
    var eff=effTgtArr[d]||{k:tdeeR.target,p:tdeeR.p,f:tdeeR.f,c:tdeeR.carb};
    var kPct=eff.k?Math.round(tK/eff.k*100):100;
    var kCls=kPct<88?'low':kPct>112?'over':'ok';
    var trainBadge=trainD[d]?'<span style="font-size:12px;font-weight:700;color:var(--wk-accent-fg)"> T</span>':'';
    // Macro bar helper
    function mBar(actual,target,color){
      var pctW=target?Math.min(100,Math.round(actual/target*100)):100;
      var barColor=pctW<80?'#e67e22':pctW>115?'#c0392b':color;
      return '<div style="width:'+pctW+'%;background:'+barColor+'" class="macro-bar-fill"></div>';
    }
    function mVal(actual,target){return actual&&target?(actual/target<0.8?'#e67e22':actual/target>1.15?'#c0392b':'var(--text-sub)'):'var(--text-sub)';}
    var fiPct=fiberDayTgt?tFi/fiberDayTgt:1;
    var fiValColor=fiPct<0.65?'#B71C1C':fiPct<0.85?'#e67e22':'var(--mac-fi)';
    // 🌾 Καρβοφόρτωση/αγώνας: ο στόχος είναι ΑΝΩΤΑΤΟ όριο (≤LOW_FIBER_MAX_G), όχι ελάχιστο
    var lowFi=lowFiDays.indexOf(d)!==-1;
    if(lowFi)fiValColor=tFi<=LOW_FIBER_MAX_G?'var(--mac-fi)':tFi<=LOW_FIBER_MAX_G+10?'#e67e22':'#B71C1C';
    var fiBarHtml=lowFi
      ?'<div style="width:'+Math.min(100,Math.round(tFi/LOW_FIBER_MAX_G*100))+'%;background:'+(tFi<=LOW_FIBER_MAX_G?'#795548':fiValColor)+'" class="macro-bar-fill"></div>'
      :mBar(tFi,fiberDayTgt,'#795548');
    html+='<td>'
      +'<div class="tot-kcal '+kCls+'">'+Math.round(tK)+' / '+eff.k+' kcal '+kPct+'%'+trainBadge+'</div>'
      +'<div class="macro-bar-row">'
        +'<span class="mbr-label" style="color:var(--mac-p)">Π</span>'
        +'<div class="macro-bar">'+mBar(tP,eff.p,'#1565C0')+'</div>'
        +'<span class="mbr-val" style="color:'+mVal(tP,eff.p)+'">'+Math.round(tP)+'/'+Math.round(eff.p)+'g</span>'
      +'</div>'
      +'<div class="macro-bar-row">'
        +'<span class="mbr-label" style="color:var(--mac-f)">Λ</span>'
        +'<div class="macro-bar">'+mBar(tF,eff.f,'#e65100')+'</div>'
        +'<span class="mbr-val" style="color:'+mVal(tF,eff.f)+'">'+Math.round(tF)+'/'+Math.round(eff.f)+'g</span>'
      +'</div>'
      +'<div class="macro-bar-row">'
        +'<span class="mbr-label" style="color:var(--mac-c)">Υ</span>'
        +'<div class="macro-bar">'+mBar(tC,eff.c,'#2e7d32')+'</div>'
        +'<span class="mbr-val" style="color:'+mVal(tC,eff.c)+'">'+Math.round(tC)+'/'+Math.round(eff.c)+'g</span>'
      +'</div>'
      +'<div class="macro-bar-row" title="'+(lowFi?'Φυτικές Ίνες — καρβοφόρτωση/αγώνας: χαμηλές, έως '+LOW_FIBER_MAX_G+'g (λευκό ρύζι/ζυμαρικά/ψωμί, πατάτα χωρίς φλούδα, μέλι, χυμοί)':'Φυτικές Ίνες — στόχος '+fiberDayTgt+'g/ημ. (DRI)')+'">'
        +'<span class="mbr-label" style="color:var(--mac-fi)">Ί</span>'
        +'<div class="macro-bar">'+fiBarHtml+'</div>'
        +'<span class="mbr-val" style="color:'+fiValColor+'">'+tFi.toFixed(1)+'/'+(lowFi?'≤'+LOW_FIBER_MAX_G:fiberDayTgt)+'g</span>'
      +'</div>'
      +'</td>';
  }
  html+='</tr></tbody></table>';

  // ── Tuna frequency check (mercury risk) ─────────────────────────────────────
  var tunaCount=0;
  for(var tdi2=0;tdi2<7;tdi2++){
    (c.weekPlan[tdi2]||[]).forEach(function(m){
      m.foods.forEach(function(f){if(/τόνο/i.test(f.n))tunaCount++;});
    });
  }
  var tunaWarnHtml='';
  if(tunaCount>=3){
    var isMinorTW=(c.age||0)<18;
    tunaWarnHtml='<div style="background:#fff3e0;border:1px solid #ffb74d;border-radius:8px;padding:7px 12px;font-size:12px;color:#bf360c;margin-bottom:8px">'
      +'🐟 <b>Προσοχή — Τόνος:</b> εμφανίζεται <b>'+tunaCount+'x</b> αυτή την εβδομάδα.'
      +(isMinorTW?' Για ανηλίκους το ανώτατο όριο EFSA (2015) είναι <b>≤2 μερίδες/εβδ.</b> λόγω μεθυλυδραργύρου.'
               :' Συνίσταται <b>max 3-4 μερίδες/εβδ.</b> (EFSA 2015 — μεθυλυδράργυρος).')
      +'</div>';
  }

  // ── Weekly fiber summary banner ────────────────────────────────────────────
  // Με Διαβήτη/Χοληστερόλη ο στόχος γίνεται max(DRI, στόχος πρωτοκόλλου 30g) — 2026-10-15.
  var protoFi=(typeof getProtocolFiberTarget==='function')?getProtocolFiberTarget(c):null;
  var fiDayTgt=Math.max(getFiberTarget(c.age,c.sex), protoFi?protoFi.g:0);
  var fiByProto=!!(protoFi && protoFi.g>=getFiberTarget(c.age,c.sex));
  // 🌾 Ημέρες καρβοφόρτωσης/αγώνα: εκτός εβδομαδιαίου στόχου (εκεί θέλουμε ΧΑΜΗΛΕΣ ίνες, ≤LOW_FIBER_MAX_G)
  var wkLowFi=(typeof getLowFiberDayIndexes==='function')?getLowFiberDayIndexes(c):[];
  var wkFiTot=0,wkFiTgt=fiDayTgt*(7-wkLowFi.length);
  var wkFiByDay=[];
  for(var wfd=0;wfd<7;wfd++){
    var dFi=0;
    (c.weekPlan[wfd]||[]).forEach(function(m){(m.foods||[]).forEach(function(ff){dFi+=cm(ff.n,ff.g).fi;});});
    wkFiByDay.push(dFi);if(wkLowFi.indexOf(wfd)===-1)wkFiTot+=dFi;
  }
  var wkFiPct=wkFiTgt?Math.round(wkFiTot/wkFiTgt*100):100;
  var wkFiColor=wkFiPct>=90?'#4CAF50':wkFiPct>=65?'#FF9800':'#F44336';
  var wkFiTxtColor=wkFiPct>=90?'var(--good)':wkFiPct>=65?'var(--mac-k)':'var(--bad-fg)';
  var dotHtml='';
  DAYS.forEach(function(dn,di){
    var dp=wkFiByDay[di],dPct=fiDayTgt?Math.round(dp/fiDayTgt*100):100;
    var dc=dPct>=90?'#4CAF50':dPct>=65?'#FF9800':'#F44336';
    var dLow=wkLowFi.indexOf(di)!==-1;
    if(dLow)dc=dp<=LOW_FIBER_MAX_G?'#4CAF50':dp<=LOW_FIBER_MAX_G+10?'#FF9800':'#F44336';
    dotHtml+='<span title="'+dn+': '+dp.toFixed(1)+'g '+(dLow?'(καρβοφόρτωση/αγώνας: στόχος ≤'+LOW_FIBER_MAX_G+'g)':'('+dPct+'%)')+'" style="display:inline-flex;flex-direction:column;align-items:center;gap:2px;cursor:default">'
      +'<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:'+dc+'"></span>'
      +'<span style="font-size:12px;color:var(--text-muted)">'+dn.charAt(0)+'</span>'
    +'</span>';
  });
  var fiberBannerHtml='<div style="background:var(--card-bg);border:1px solid var(--border-light);border-radius:10px;padding:8px 14px;margin-bottom:8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">'
    +'<span style="font-size:15px" title="Φυτικές Ίνες (Dietary Fiber)">🌾</span>'
    +'<span style="font-size:12px;font-weight:700;color:var(--text-sub)">Φυτικές Ίνες Εβδομάδας</span>'
    +'<span style="font-size:17px;font-weight:800;color:'+wkFiTxtColor+'">'+Math.round(wkFiTot)+'g</span>'
    +'<span style="font-size:12px;color:var(--text-muted)">/ '+wkFiTgt+'g στόχος'+(fiByProto?' ('+fiDayTgt+'g/ημ. · '+esc(protoFi.names.join(', '))+')':'')+' &nbsp;·&nbsp; <b style="color:'+wkFiTxtColor+'">'+wkFiPct+'%</b></span>'
    +'<div style="flex:1;min-width:80px;height:6px;background:var(--track-bg);border-radius:3px;overflow:hidden">'
      +'<div style="width:'+Math.min(100,wkFiPct)+'%;height:100%;background:'+wkFiColor+';border-radius:3px;transition:width .3s"></div>'
    +'</div>'
    +'<div style="display:flex;gap:5px;align-items:center">'+dotHtml+'</div>'
    +(fiByProto&&wkFiPct<90
      ?'<span style="font-size:12px;color:var(--bad-fg);font-weight:600;flex-basis:100%">⚠ Κάτω από τον στόχο πρωτοκόλλου ('+fiDayTgt+'g/ημ., μ.ό. τώρα '+Math.round(wkFiTot/7)+'g) — πρόσθεσε βρώμη, όσπρια, λαχανικά, φρούτα με φλούδα ή ψωμί/ζυμαρικά ολικής.</span>'
      :(wkFiPct<65?'<span style="font-size:12px;color:var(--bad-fg);font-weight:600">⚠ Χαμηλή πρόσληψη ινών — στόχος '+fiDayTgt+'g/ημ. (DRI AI)</span>':''))
    +(wkLowFi.length?'<span style="font-size:12px;color:var(--text-sub);flex-basis:100%">🏁 '+wkLowFi.slice().sort().map(function(i){return DAYS[i];}).join(', ')
      +': καρβοφόρτωση/αγώνας → <b>χαμηλές ίνες, έως '+LOW_FIBER_MAX_G+'g/ημ.</b> (λευκό ρύζι/ζυμαρικά/ψωμί, πατάτα χωρίς φλούδα, μέλι, χυμοί) — δεν μετράνε στον εβδομαδιαίο στόχο.</span>':'')
  +'</div>';
  // 🔄 Αντικαταστάσεις πρωτοκόλλου (Διαβήτης/Χοληστερόλη) που υπάρχουν τώρα στο πλάνο — 2026-10-15.
  var protoSwaps=(typeof findProtocolSwapsInPlan==='function')?findProtocolSwapsInPlan(c):[];
  var swapBannerHtml='';
  if(protoSwaps.length){
    var swN=protoSwaps.reduce(function(a,s){return a+s.count;},0);
    swapBannerHtml='<div style="background:#e3f2fd;border:1px solid #90caf9;border-radius:8px;padding:7px 12px;font-size:12px;color:#0d47a1;margin-bottom:8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">'
      +'<span>🔄 <b>Αντικαταστάσεις πρωτοκόλλου:</b> '+swN+(swN===1?' τρόφιμο':' τρόφιμα')+' — '
      +protoSwaps.map(function(s){return esc(s.from)+' → '+esc(s.to);}).join(' · ')+'</span>'
      +'<button type="button" onclick="applyProtocolSwaps()" style="margin-left:auto;width:auto;background:#1976d2;color:#fff;border:none;border-radius:6px;padding:4px 12px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap">Εφάρμοσε αντικαταστάσεις</button>'
      +'</div>';
  }
  // ✅ VALIDATE FOOD DISTRIBUTION — μαζί με τα άλλα validation widgets (Μεσογειακή βαθμολογία,
  // ίνες) πριν το εβδομαδιαίο grid, όχι μετά από αυτό — οι παραβιάσεις (π.χ. «πρέπει ακριβώς 2
  // ημέρες κόκκινο κρέας») είναι ακριβώς αυτό που χρειάζεται να δει η δ/γείος ΕΝΩ χτίζει το πλάνο,
  // όχι αφού περάσει scroll από ολόκληρο το πλέγμα.
  var foodValidation = validateFoodDistribution(c.weekPlan);
  var validationHtml = displayFoodDistributionResults(foodValidation);

  // Instead of displaying micronutrients inline, add a button to open the modal
  // 🧂 Νάτριο (Υπέρταση) / 🩸 κορεσμένα (Χοληστερόλη) ανά ημέρα — μόνο όταν ενεργό πρωτόκολλο ορίζει
  // όριο. Τιμές από NA_SF μέσω cm(); το αλάτι μαγειρικής δεν μετριέται. 2026-10-15.
  var nutLim=(typeof getProtocolNutrientLimits==='function')?getProtocolNutrientLimits(c):null;
  var nutBannerHtml='';
  if(nutLim){
    var nDay=[],sDay=[],kDay=[];
    for(var nd=0;nd<7;nd++){
      var na=0,sf=0,kk=0;
      (c.weekPlan[nd]||[]).forEach(function(m){(m.foods||[]).forEach(function(ff){var v=cm(ff.n,ff.g);na+=v.na||0;sf+=v.sf||0;kk+=v.k||0;});});
      nDay.push(na);sDay.push(sf);kDay.push(kk);
    }
    var nutDots=function(vals,bad,warn,fmt){
      return '<div style="display:flex;gap:5px;align-items:center">'+DAYS.map(function(dn,di){
        var v=vals[di], col=v>bad?'#F44336':(v>warn?'#FF9800':'#4CAF50');
        return '<span title="'+dn+': '+fmt(v)+'" style="display:inline-flex;flex-direction:column;align-items:center;gap:2px;cursor:default">'
          +'<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:'+col+'"></span>'
          +'<span style="font-size:12px;color:var(--text-muted)">'+dn.charAt(0)+'</span></span>';
      }).join('')+'</div>';
    };
    var nutRow=function(icon,title,val,unit,sub,col,dots,msg){
      return '<div style="background:var(--card-bg);border:1px solid var(--border-light);border-radius:10px;padding:8px 14px;margin-bottom:8px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">'
        +'<span style="font-size:15px">'+icon+'</span>'
        +'<span style="font-size:12px;font-weight:700;color:var(--text-sub)">'+title+'</span>'
        +'<span style="font-size:17px;font-weight:800;color:'+col+'">'+val+unit+'</span>'
        +'<span style="font-size:12px;color:var(--text-muted)">'+sub+'</span>'
        +'<span style="flex:1"></span>'+dots
        +(msg?'<span style="font-size:12px;color:'+col+';font-weight:600;flex-basis:100%">'+msg+'</span>':'')
        +'</div>';
    };
    var daysWithFood=kDay.filter(function(k){return k>0;}).length||1;
    if(nutLim.na!=null){
      var naAvg=Math.round(nDay.reduce(function(a,b){return a+b;},0)/daysWithFood), naOver=nDay.filter(function(v){return v>nutLim.na;}).length;
      var naWarnAt=Math.round(nutLim.na*0.65); // ~1500 mg: χώρος για το αλάτι μαγειρικής πριν το όριο
      var naCol=(naAvg>nutLim.na||naOver)?'var(--bad-fg)':(naAvg>naWarnAt?'var(--mac-k)':'var(--good)');
      var naMsg=naOver?('⚠ '+naOver+(naOver===1?' ημέρα':' ημέρες')+' πάνω από '+nutLim.na+' mg — λιγότερα τυριά/ελιές/αλλαντικά/ψωμί, ή αντικατάσταση με φρέσκα τρόφιμα.')
        :(naAvg>naWarnAt?'Κοντά στο όριο — μαζί με το αλάτι μαγειρικής μπορεί να το ξεπεράσει.':'');
      nutBannerHtml+=nutRow('🧂','Νάτριο ('+esc(nutLim.naNames.join(', '))+')',naAvg.toLocaleString('el-GR'),' mg/ημ.',
        '/ όριο '+nutLim.na+' mg · χωρίς αλάτι μαγειρικής',naCol,nutDots(nDay,nutLim.na,naWarnAt,function(v){return Math.round(v)+' mg';}),naMsg);
    }
    if(nutLim.naDoctor){
      // Re-review #3: χωρίς αυτόματο όριο — μόνο ενημέρωση (το νάτριο το ορίζει ο γιατρός)
      nutBannerHtml+='<div class="na-doctor-info" style="background:#e3f2fd;border:1px solid #90caf9;border-radius:10px;padding:8px 14px;margin-bottom:8px;font-size:12px;color:#0d47a1">'
        +'🧂 <b>Νάτριο ('+esc(nutLim.naDoctor.names.join(', '))+'):</b> χωρίς αυτόματο όριο — σύμφωνα με τον γιατρό ('+esc(nutLim.naDoctor.reason)+')</div>';
    }
    if(nutLim.sfPct!=null){
      var sfTot=sDay.reduce(function(a,b){return a+b;},0), kTot=kDay.reduce(function(a,b){return a+b;},0);
      var sfPct=kTot?+(sfTot*9/kTot*100).toFixed(1):0;
      var sfPctDay=sDay.map(function(s,i){return kDay[i]?s*9/kDay[i]*100:0;});
      var sfCol=sfPct>nutLim.sfPct?'var(--bad-fg)':(sfPct>nutLim.sfPct-1?'var(--mac-k)':'var(--good)');
      var sfMsg=sfPct>nutLim.sfPct?('⚠ Πάνω από '+nutLim.sfPct+'% των θερμίδων — λιγότερα κίτρινα τυριά/βούτυρο/λιπαρό κρέας, περισσότερο ελαιόλαδο/ψάρι/όσπρια.'):'';
      nutBannerHtml+=nutRow('🩸','Κορεσμένα ('+esc(nutLim.sfNames.join(', '))+')',sfPct.toLocaleString('el-GR'),'%',
        '/ όριο '+nutLim.sfPct+'% θερμίδων · μ.ό. '+Math.round(sfTot/daysWithFood)+' g/ημ.',sfCol,
        nutDots(sfPctDay,nutLim.sfPct,nutLim.sfPct-1,function(v){return v.toFixed(1)+'%';}),sfMsg);
    }
  }
  // ⚠️ «Με μέτρο» τρόφιμα πρωτοκόλλου (Υπέρταση: νάτριο, Χοληστερόλη: κορεσμένα) — επιτρέπονται,
  // απλώς φαίνεται πόσες φορές μπαίνουν αυτή την εβδομάδα. 2026-10-15.
  var protoWarn=(typeof getProtocolWarnHits==='function')?getProtocolWarnHits(c):[];
  var protoWarnHtml=protoWarn.map(function(pw){
    return '<div style="background:#fff8e1;border:1px solid #ffd54f;border-radius:8px;padding:7px 12px;font-size:12px;color:#8a6100;margin-bottom:8px">'
      +pw.icon+' <b>'+esc(pw.name)+' — '+esc(pw.label)+':</b> '
      +pw.hits.map(function(h){return esc(h.term)+' <b>×'+h.count+'</b>';}).join(' · ')
      +' <span style="opacity:.8">αυτή την εβδομάδα</span></div>';
  }).join('');
  // 🌿 Μερίδες πάνω από το όριο πρωτοκόλλου (Low-FODMAP) — 2026-10-15.
  var protoPortion=(typeof getProtocolPortionHits==='function')?getProtocolPortionHits(c):[];
  var protoPortionHtml=protoPortion.map(function(pp){
    return '<div style="background:#fff8e1;border:1px solid #ffd54f;border-radius:8px;padding:7px 12px;font-size:12px;color:#8a6100;margin-bottom:8px">'
      +pp.icon+' <b>'+esc(pp.name)+' — μερίδες πάνω από το όριο:</b> '
      +pp.hits.map(function(h){return esc(h.food)+' έως '+h.maxG+'g (όριο '+h.max+'g'+(h.note?', '+esc(h.note):'')+') <b>×'+h.count+'</b>';}).join(' · ')
      +'</div>';
  }).join('');
  // 📊 Ποιότητα πλάνου: Μεσογειακή βαθμολογία + ίνες + κατανομή γευμάτων σε ΜΙΑ γραμμή που ανοίγει με
  // κλικ (ήταν 3 κάρτες ~300px πάνω από τον πίνακα — 2026-11-06, μελέτη ροής). Οι κλινικές
  // προειδοποιήσεις (πρωτόκολλα, νάτριο/κορεσμένα, αντικαταστάσεις, τόνος) μένουν ορατές όπως πριν.
  var qms=calcMedScore(c.weekPlan),qmsPct=Math.round(qms.score/qms.total*100);
  var qCol=function(p){return p>=85?'var(--wk-accent-fg)':p>=57?'var(--mac-k)':'var(--bad-fg)';};
  var nViol=(foodValidation&&foodValidation.violations)?foodValidation.violations.length:0;
  var fiAlert=(fiByProto&&wkFiPct<90)||wkFiPct<65;
  var qOpen=false;try{qOpen=localStorage.getItem('fyh_plan_quality_open')==='1';}catch(e){}
  var qualityHtml='<details class="plan-quality" id="plan-quality"'+(qOpen?' open':'')+' ontoggle="try{localStorage.setItem(\'fyh_plan_quality_open\',this.open?\'1\':\'0\')}catch(e){}">'
    +'<summary><span class="pq-t">📊 Ποιότητα πλάνου</span>'
    +'<span class="pq-i">🫒 Μεσογειακή <b style="color:'+qCol(qmsPct)+'">'+qms.score+'/'+qms.total+'</b></span>'
    +'<span class="pq-i">🌾 Ίνες <b style="color:'+wkFiTxtColor+'">'+wkFiPct+'%</b>'+(fiAlert?' <span style="color:var(--bad-fg)">⚠</span>':'')+'</span>'
    +'<span class="pq-i">🍽 Κατανομή '+(nViol?'<b style="color:var(--bad-fg)">'+nViol+' '+(nViol===1?'παρατήρηση':'παρατηρήσεις')+'</b>':'<b style="color:var(--good)">✓</b>')+'</span>'
    +'<span class="pq-more">λεπτομέρειες</span></summary>'
    +'<div class="pq-body">'+scoreHtml+fiberBannerHtml+validationHtml+'</div></details>';
  con.innerHTML=qualityHtml+swapBannerHtml+nutBannerHtml+protoWarnHtml+protoPortionHtml+tunaWarnHtml+html;
  if(typeof piRenderPanel==='function') piRenderPanel(c);
  // «💾 Αποθήκευση & → Πλάνο» (tracker.js qmSave): μόλις εμφανιστεί το «⚠️ Οι στόχοι άλλαξαν», κύλισε εκεί.
  if(window._poScrollToBanner){
    var _tb=document.getElementById('po-tgt-banner');
    if(_tb){ window._poScrollToBanner=0; _tb.scrollIntoView({block:'center'}); }
    else if(Date.now()-window._poScrollToBanner>5000) window._poScrollToBanner=0;
  }

  // Enable drag & drop for meals
  enableMealDragDrop();

  // Small neutral icon row for the analysis tools (previously 4 equally-loud colored
  // buttons competing with the primary save/send actions above the plan)
  var btnContainer=document.createElement('div');
  btnContainer.className='plan-tools-row';
  con.appendChild(btnContainer);

  // Add micronutrients button
  var microBtn=document.createElement('button');
  microBtn.className='plan-tool-btn';
  microBtn.innerHTML='📊';
  microBtn.title='Μικροθρεπτικά & Κρίσιμοι Στόχοι ('+Object.keys(c.weekPlan||{}).length+')';
  microBtn.onclick=openMicroModal;
  btnContainer.appendChild(microBtn);

  // Add supplement suggestions button
  var suppBtn=document.createElement('button');
  suppBtn.className='plan-tool-btn';
  suppBtn.innerHTML='💊';
  suppBtn.title='Προτάσεις Συμπληρωμάτων';
  suppBtn.onclick=openSupplementModal;
  btnContainer.appendChild(suppBtn);

  // Add gap analysis button
  var gapBtn=document.createElement('button');
  gapBtn.className='plan-tool-btn';
  gapBtn.innerHTML='🔬';
  gapBtn.title='Ανάλυση Κενών';
  gapBtn.onclick=openGapAnalysisModal;
  btnContainer.appendChild(gapBtn);

  // Add validation audit button
  var valBtn=document.createElement('button');
  valBtn.className='plan-tool-btn';
  valBtn.innerHTML='🔍';
  valBtn.title='Validate Plan';
  valBtn.onclick=openValidationModal;
  btnContainer.appendChild(valBtn);

  // ⚖️ Προσαρμογή ποσοτήτων όλης της εβδομάδας (calc/portion-optimizer.js) — μόνο γραμμάρια
  var adjBtn=document.createElement('button');
  adjBtn.className='plan-tool-btn';
  adjBtn.innerHTML='⚖️';
  adjBtn.title='Προσαρμογή ποσοτήτων — φέρνει κάθε ημέρα όσο πιο κοντά γίνεται στους στόχους μακροθρεπτικών, χωρίς αλλαγή τροφίμων';
  adjBtn.onclick=function(){adjustPlanPortions();};
  btnContainer.appendChild(adjBtn);

  // Attach drag-and-drop + click-to-select to each day-cell
  con.querySelectorAll('.day-cell').forEach(function(cell){
    cell.addEventListener('dragover',function(e){e.preventDefault();cell.classList.add('drag-over');});
    cell.addEventListener('dragleave',function(e){if(!cell.contains(e.relatedTarget))cell.classList.remove('drag-over');});
    cell.addEventListener('drop',function(e){
      e.preventDefault();cell.classList.remove('drag-over');
      var data=e.dataTransfer.getData('text/plain');
      if(insertPlanItemIntoCell(parseInt(cell.dataset.d),parseInt(cell.dataset.mi),data))renderWeekTable();
    });
    // ✅ Click-to-add target: πάτημα σε κελί το κάνει "ενεργό" ώστε το επόμενο κλικ σε
    // τρόφιμο/συνδυασμό απ' τη βιβλιοθήκη να μπαίνει κατευθείαν εκεί, χωρίς drag.
    cell.addEventListener('click',function(){
      setActiveMealTarget(parseInt(cell.dataset.d),parseInt(cell.dataset.mi));
    });
  });
  refreshActiveMealIndicator();
  // 🏠 άλλαξαν τρόφιμα σε κοινό γεύμα; → ερώτηση «και στους άλλους;» (plan-gen/household.js)
  if(typeof hhAfterWeekRender==='function') hhAfterWeekRender(c);
}

