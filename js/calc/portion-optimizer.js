// js/calc/portion-optimizer.js
// «⚖️ Προσαρμογή ποσοτήτων»: φέρνει ένα ΗΔΗ έτοιμο πλάνο όσο πιο κοντά γίνεται στους στόχους
// kcal/Π/Λ/Υ κάθε ημέρας, αλλάζοντας ΜΟΝΟ γραμμάρια — κανένα τρόφιμο δεν προστίθεται/αφαιρείται.
// Διαφορά από τη scalePlan (plan-energy.js): εκείνη τρέχει μόνο στη δημιουργία πλάνου και
// κλιμακώνει ανά κατηγορία με έναν λόγο (προσεγγιστικά). Εδώ λύνεται ένα μικρό πρόβλημα
// ελαχίστων τετραγώνων με όρια ανά τρόφιμο, οπότε πιάνει και πλάνα διορθωμένα με το χέρι.
// Σταθεροί κανόνες (χωρίς ρυθμίσεις στο UI — ρητή επιλογή της διαιτολόγου: «ένα κουμπί»):
//   • προτεραιότητα θερμίδες (βάρος 1000 ≈ υποχρεωτικό) > μακροθρεπτικά (10)
//   • κάθε τρόφιμο αλλάζει το πολύ ±PO_MAX_CHANGE
//   • κάθε γεύμα μένει κοντά στις θερμίδες που είχε (όχι «όλοι οι υδατάνθρακες στο βραδινό»)
//   • WHOLE_UNIT_FOODS + συσκευασμένα (μπάρα/κύπελλο/…) αλλάζουν μόνο κατά ολόκληρα τεμάχια
//   • αλλαγές < PO_MIN_CHANGE αγνοούνται (θόρυβος τύπου 180→175g)
//   • πρωτεΐνη ανά κύριο γεύμα: η κύρια πηγή δεν πέφτει κάτω από ~0.3 g/kg ανά γεύμα
//     (Schoenfeld & Aragon 2018: 0.4 g/kg × ≥4 γεύματα) ούτε κάτω από πραγματική μερίδα
//     κρέατος/ψαριού (PO_MEAT_MIN_G)
//   • ημέρες προπόνησης: οι υδατάνθρακες στα pre/post-workout γεύματα δεν μειώνονται
//     (Thomas et al. 2016 — ίδιο πλαίσιο με το cho-protocol.js)
//   • όλη η εβδομάδα: το ίδιο τρόφιμο με την ίδια αρχική μερίδα παίρνει την ίδια νέα μερίδα
//     σε όλες τις ημέρες (meal prep / λίστα αγορών) — λύνεται ως ΚΟΙΝΗ μεταβλητή
// Deps (runtime): cm, FOODS, resolveFood, FOOD_UNITS, WHOLE_UNIT_FOODS, classifyMealSlot, deepClone,
// getC, calcTDEE, getDayTgtEff, save, renderWeekTable, DAYS, esc, dietoToast, showErrorToast,
// buildEffectiveExclusionList, normalizeGreekText, foodIsExcludedByNameOrIngredient, DIET_TYPE_FORBIDDEN_CATS,
// foodBlockedByDietCats, FYH_RECIPE_EXPAND (προτάσεις αλλαγής τροφίμου — βλ. _poDiagnose).

var PO_MAX_CHANGE=0.5, PO_MIN_CHANGE=0.10, PO_OK_BAND=10; // PO_OK_BAND: ±% πέρα από το οποίο το toast προειδοποιεί (στενότερο = θόρυβος για 106%)
// PO_W_KCAL πολύ υψηλό = οι θερμίδες λειτουργούν πρακτικά ως υποχρεωτικός στόχος (επιλογή διαιτολόγου:
// «θερμίδες πρώτα»). Με 60 σε πλάνο με λίπος 192% οι θερμίδες έπεφταν 99%→92% για να κλείσει το λίπος.
var PO_W_KCAL=1000, PO_W_MACRO=10, PO_W_STAY=0.04, PO_W_MEAL=0.4;
var PO_PROT_PER_MEAL_GKG=0.3, PO_MEAT_MIN_G=80;
// Συσκευασμένα προϊόντα: η μονάδα τους είναι μια συσκευασία — «155g» από κύπελλο 150g δεν έχει νόημα.
var PO_PACK_UNITS={'μπάρα':1,'bar':1,'κύπελλο':1,'μπουκάλι':1,'συσκευασία':1,'scoop':1,'patty':1};
var PO_NO_TIE_CATS={'Λάδια':1,'Ξηροί καρποί':1};

// Πρακτικές ποσότητες (2026-11-06, επιλογή διαιτολόγου: «μου δίνει ½ muffin ή ¾ φλ. σαλάτα»):
// τρόφιμα σε τεμάχια/φέτες → πάντα ολόκληρα· σε κούπες/κουτάλια/μερίδες/χούφτες → βήματα του ½.
var PO_WHOLE_UNITS={'τεμ.':1,'φέτα':1,'ρόγα':1,'κομμάτι':1,'stick':1};
var PO_HALF_UNITS={'φλ.':1,'κ.σ.':1,'κ.γλ.':1,'κ.γ.':1,'μερίδ.':1,'χούφτα':1};
// Λαχανικά/σαλάτες κάτω από αυτές τις θερμίδες (ανά 100g) δεν αλλάζουν ποτέ (οι πατάτες, ~87, αλλάζουν).
var PO_VEG_LOCK_KCAL=40;
// Βήμα γραμμαρίων για ό,τι μετριέται σε g: 5g κάτω από 50g (μέλι, ξηροί καρποί), αλλιώς 10g.
function _poGramStep(g){return g<10?1:g<50?5:10;}
function _poWholeG(n){
  var fu=FOOD_UNITS[n];
  if(!fu||!fu.g)return 0;
  if(WHOLE_UNIT_FOODS[n]||PO_PACK_UNITS[fu.u]||PO_WHOLE_UNITS[fu.u])return fu.g;
  if(PO_HALF_UNITS[fu.u])return fu.g/2;
  return 0;
}

// Χτίζει τις μεταβλητές για τις ημέρες dayIdxs. Κάθε «ομάδα» = μία μεταβλητή γραμμαρίων· τρόφιμα με
// ίδιο όνομα + ίδια αρχική ποσότητα μοιράζονται ομάδα (ίδια νέα μερίδα παντού).
function _poBuild(c, dayIdxs, effByDay, extraLocks){
  var items=[],groups=[],byKey={},days=[];
  var trainDays=c.trainDays||[];
  var protFloorMeal=(c.weight>0?c.weight:0)*PO_PROT_PER_MEAL_GKG;
  dayIdxs.forEach(function(d){
    var meals=c.weekPlan[d],T=effByDay[d];
    // «Ίδια μερίδα όλη την εβδομάδα» ισχύει μόνο ανάμεσα σε ημέρες με ΙΔΙΟΥΣ στόχους: μέρες προπόνησης,
    // καρβοφόρτωσης ή αγώνα δεν δένονται με τις μέρες ξεκούρασης — αλλιώς έμεναν στο 63–85% των
    // θερμιδών τους (2026-11-06). Οι μέρες ξεκούρασης (ίδιοι στόχοι) κρατούν ίδιες μερίδες μεταξύ τους.
    var tKey=[T.k,T.p,T.f,T.c].map(function(v){return Math.round(v||0);}).join('/');
    var mealK0=meals.map(function(m){return (m.foods||[]).reduce(function(s,f){return s+cm(f.n,f.g).k;},0);});
    days.push({d:d,T:T,mealK0:mealK0});
    meals.forEach(function(m,mi){
      var slot=(typeof classifyMealSlot==='function')?classifyMealSlot(m.name):'other';
      var isMain=slot==='breakfast'||slot==='lunch'||slot==='dinner';
      var isTrainMeal=!!trainDays[d]&&(m.mealTiming==='pre-workout'||m.mealTiming==='post-workout');
      var mealItems=[];
      (m.foods||[]).forEach(function(f,fi){
        var v=cm(f.n,100),g0=+f.g||0,wholeG=_poWholeG(f.n);
        var cat=(FOODS[resolveFood(f.n)]||{}).cat||'';
        // Λάδια/ξηροί καρποί ΔΕΝ δένονται μεταξύ ημερών: είναι το «ρυθμιστικό» του λίπους κάθε ημέρας
        // και 5g vs 8g λάδι δεν αφορά το meal prep. Δεμένα, το λίπος ανέβαινε 104%→121% σε 3/7 ημέρες.
        // Το '#'+index είναι σταθερό ανάμεσα στα δύο builds (ίδια σειρά), οπότε δουλεύει και για extraLocks.
        var key=PO_NO_TIE_CATS[cat]?('#'+items.length):(f.n+'|'+g0+'|'+tKey);
        // Κλειδωμένα: μηδενικές θερμίδες (μπαχαρικά/άγνωστα), μηδενική ποσότητα, ή ακέραιο/συσκευασμένο
        // τρόφιμο που ΔΕΝ είναι ήδη σε ακέραια τεμάχια (π.χ. ½ πίτα) — αλλιώς θα «στρογγυλευόταν» σε ολόκληρο.
        // + σαλάτες/λαχανικά χαμηλών θερμίδων: δεν αλλάζουν ποτέ (μένει όση σαλάτα έβαλε η διαιτολόγος).
        var locked=v.k<=0||g0<=0||(extraLocks&&extraLocks[key])||(wholeG&&Math.abs(g0/wholeG-Math.round(g0/wholeG))>0.01)
          ||(cat==='Λαχανικά'&&v.k<PO_VEG_LOCK_KCAL);
        // Κάτω όριο: ±PO_MAX_CHANGE (+ ελάχιστο 5g). ΟΧΙ minScaleG — για τρόφιμα με μεγάλη μονάδα
        // «κλείδωνε» κάθε μερίδα κάτω από μισό τεμάχιο (βλ. MIN_SCALE_G_OVERRIDE στο plan-energy.js).
        var lo=Math.max(g0*(1-PO_MAX_CHANGE),Math.min(5,g0)),hi=g0*(1+PO_MAX_CHANGE);
        // Προπόνηση: τρόφιμα με ≥50% θερμίδων από υδατάνθρακες δεν μειώνονται στα pre/post-workout.
        if(isTrainMeal&&v.k>0&&v.c*4/v.k>=0.5)lo=g0;
        var tieKey=locked?('#'+items.length):key;
        var it={d:d,mi:mi,fi:fi,n:f.n,g0:g0,k:v.k/100,p:v.p/100,f:v.f/100,c:v.c/100,wholeG:wholeG,
          locked:!!locked,lo:lo,hi:hi,key:key,tieKey:tieKey,cat:cat};
        items.push(it);mealItems.push(it);
      });
      // Πρωτεΐνη κύριου γεύματος: η μεγαλύτερη πηγή κρατά το μερίδιό της στο ελάχιστο ανά γεύμα.
      if(isMain&&protFloorMeal>0){
        var mealP=mealItems.reduce(function(s,it){return s+it.p*it.g0;},0);
        var top=mealItems.filter(function(it){return !it.locked&&it.p>0;}).sort(function(a,b){return b.p*b.g0-a.p*a.g0;})[0];
        if(top&&mealP>0){
          var need=protFloorMeal*(top.p*top.g0/mealP)/top.p;
          if(top.cat==='Κρέας'||top.cat==='Ψάρια')need=Math.max(need,PO_MEAT_MIN_G);
          top.lo=Math.max(top.lo,Math.min(top.g0,need));
        }
      }
    });
  });
  items.forEach(function(it){
    var gi=byKey[it.tieKey];
    if(gi==null){gi=byKey[it.tieKey]=groups.length;groups.push({items:[],g0:it.g0,g:it.g0,lo:it.lo,hi:it.hi,wholeG:it.wholeG,locked:it.locked,key:it.key});}
    var gr=groups[gi];gr.items.push(it);it.gi=gi;
    gr.lo=Math.max(gr.lo,it.lo);gr.hi=Math.min(gr.hi,it.hi);
  });
  groups.forEach(function(gr){if(gr.locked){gr.lo=gr.hi=gr.g0;}});
  return {items:items,groups:groups,days:days};
}

function _poSolve(M){
  var items=M.items,groups=M.groups,R=[];
  function row(w,t,pick){ // pick(it) → συντελεστής του item στη γραμμή
    var a={};items.forEach(function(it){var v=pick(it);if(v)a[it.gi]=(a[it.gi]||0)+v;});
    R.push({w:w,t:t,a:a});
  }
  M.days.forEach(function(D){
    var T=D.T;
    row(PO_W_KCAL,1,function(it){return it.d===D.d?it.k/T.k:0;});
    ['p','f','c'].forEach(function(x){
      if(T[x]>0)row(PO_W_MACRO,1,function(it){return it.d===D.d?it[x]/T[x]:0;});
    });
    D.mealK0.forEach(function(k0,mi){
      if(k0>0)row(PO_W_MEAL,1,function(it){return it.d===D.d&&it.mi===mi?it.k/k0:0;});
    });
  });
  groups.forEach(function(gr,gi){
    var s=Math.max(gr.g0,20),a={};a[gi]=1/s;
    R.push({w:PO_W_STAY*gr.items.length,t:gr.g0/s,a:a});
  });
  var colRows=groups.map(function(){return [];});
  R.forEach(function(r,j){Object.keys(r.a).forEach(function(gi){colRows[gi].push(j);});});
  // Coordinate descent: κάθε μεταβλητή έχει κλειστή λύση (τετραγωνική), μετά clamp στα όρια.
  function pass(){
    var res=R.map(function(r){var s=-r.t;for(var gi in r.a)s+=r.a[gi]*groups[gi].g;return s;});
    for(var sw=0;sw<800;sw++){
      var moved=0;
      groups.forEach(function(gr,gi){
        if(gr.locked||gr.fixed)return;
        var num=0,den=0;
        colRows[gi].forEach(function(j){var r=R[j],a=r.a[gi];num+=r.w*a*res[j];den+=r.w*a*a;});
        if(!den)return;
        var ng=Math.min(gr.hi,Math.max(gr.lo,gr.g-num/den)),d=ng-gr.g;
        if(d){colRows[gi].forEach(function(j){res[j]+=R[j].a[gi]*d;});gr.g=ng;moved+=Math.abs(d);}
      });
      if(moved<0.01)break;
    }
  }
  pass();
  // Ακέραια/συσκευασμένα → πλησιέστερο ακέραιο τεμάχιο ΜΕΣΑ στα όρια, και ξανά λύση για τα υπόλοιπα.
  groups.forEach(function(gr){
    if(gr.locked||!gr.wholeG)return;
    var minU=Math.max(1,Math.ceil(gr.lo/gr.wholeG-1e-9)),maxU=Math.floor(gr.hi/gr.wholeG+1e-9);
    var u=Math.round(gr.g/gr.wholeG);
    gr.g=(minU<=maxU)?Math.min(maxU,Math.max(minU,u))*gr.wholeG:gr.g0;
    gr.fixed=true;
  });
  pass();
  groups.forEach(function(gr){
    if(gr.locked||gr.wholeG)return;
    var st=_poGramStep(gr.g),hi=Math.floor(gr.hi/st)*st,lo=Math.ceil(gr.lo/st)*st;
    if(lo>hi){lo=Math.round(gr.lo);hi=Math.round(gr.hi);}
    gr.g=Math.min(hi,Math.max(lo,Math.round(gr.g/st)*st));
  });
}

// Επιστρέφει {byDay:{d:meals}, changed, changedDays, touched} χωρίς να αγγίζει το c.weekPlan.
function optimizePlanPortions(c, dayIdxs, effByDay){
  var M=_poBuild(c,dayIdxs,effByDay);
  _poSolve(M);
  // Δεύτερο πέρασμα: ό,τι άλλαξε λιγότερο από PO_MIN_CHANGE μένει όπως ήταν, και ξαναλύνεται.
  var extra={},any=false;
  M.groups.forEach(function(gr){if(!gr.locked&&gr.g!==gr.g0&&Math.abs(gr.g/gr.g0-1)<PO_MIN_CHANGE){extra[gr.key]=1;any=true;}});
  if(any){M=_poBuild(c,dayIdxs,effByDay,extra);_poSolve(M);}
  var byDay={},changed=0,touched={};
  dayIdxs.forEach(function(d){byDay[d]=deepClone(c.weekPlan[d]);});
  M.items.forEach(function(it){
    var g=M.groups[it.gi].g;
    if(g!==it.g0){byDay[it.d][it.mi].foods[it.fi].g=g;changed++;touched[it.d]=1;}
  });
  return {byDay:byDay,changed:changed,changedDays:Object.keys(touched).length,touched:touched};
}

function _poTot(meals){
  var t={k:0,p:0,f:0,c:0};
  meals.forEach(function(m){(m.foods||[]).forEach(function(f){var v=cm(f.n,f.g);t.k+=v.k;t.p+=v.p;t.f+=v.f;t.c+=v.c;});});
  return t;
}

// ── Διάγνωση + προτάσεις ─────────────────────────────────────────────────────────────────────────
// Όταν μια ημέρα δεν φτάνει με ποσότητες, ο λόγος είναι σχεδόν πάντα ΔΟΜΙΚΟΣ: π.χ. λίπος 159% σε
// ημέρα όπου πρωινό/μεσημεριανό δεν έχουν καθόλου πηγή υδατανθράκων — οι θερμίδες (προτεραιότητα)
// καλύπτονται αναγκαστικά από λίπος. Στη δοκιμή, «+ ρύζι στο μεσημεριανό» + «μπιφτέκι → στήθος»
// έριξαν το λίπος 151%→123% και ανέβασαν τους υδατάνθρακες 77%→93%. Οι προτάσεις είναι κουμπιά:
// τίποτα δεν αλλάζει αν δεν τα πατήσει η διαιτολόγος.
var PO_STARCH_BY_SLOT={
  breakfast:[['Ψωμί ολικής άλεσης',35],['Βρώμη (ωμή)',40],['Ψωμί προζύμης',40]],
  lunch:[['Ρύζι καστανό (βρ.)',150],['Πατάτες (βρ.)',150],['Κινόα (βρ.)',150],['Κριθαράκι (βρ.)',120],['Γλυκοπατάτα (ψητή)',150]],
  dinner:[['Ρύζι καστανό (βρ.)',150],['Πατάτες (βρ.)',150],['Κινόα (βρ.)',150],['Κριθαράκι (βρ.)',120],['Γλυκοπατάτα (ψητή)',150]]
};
// 🌾 Ημέρες καρβοφόρτωσης/αγώνα (getLowFiberDayIndexes): «λευκές» πηγές χαμηλών ινών αντί για ολικής.
var PO_STARCH_LOW_FIBER={
  breakfast:[['Ψωμί λευκό',50],['Μέλι άβραστο',20],['Φρυγανιές',30]],
  lunch:[['Ρύζι άσπρο (βρ.)',200],['Μακαρόνια (βρ.)',200],['Κριθαράκι (βρ.)',150],['Πατάτες (βρ.)',200]],
  dinner:[['Ρύζι άσπρο (βρ.)',200],['Μακαρόνια (βρ.)',200],['Κριθαράκι (βρ.)',150],['Πατάτες (βρ.)',200]]
};
// Ολικής → «λευκό» ισοδύναμο (ίδιοι υδατάνθρακες) για τις ημέρες χαμηλών ινών.
var PO_LOW_FIBER_SWAP={'Ψωμί ολικής άλεσης':'Ψωμί λευκό','Ψωμί ολικής άλεσης (φρυγανισμένο)':'Φρυγανιές',
  'Ψωμί σίκαλης':'Ψωμί λευκό','Ψωμί προζύμης':'Ψωμί λευκό','Ρύζι καστανό (βρ.)':'Ρύζι άσπρο (βρ.)',
  'Ρύζι μαύρο (βρ.)':'Ρύζι άσπρο (βρ.)','Κινόα (βρ.)':'Ρύζι άσπρο (βρ.)','Βρώμη (ωμή)':'Φρυγανιές'};
// Άπαχες εναλλακτικές για κρέας όταν δεν βρεθεί ίδιο είδος (π.χ. «Κοτόπουλο …»). Ψάρια/λάδια/ξηροί
// καρποί ΔΕΝ προτείνονται ποτέ για αντικατάσταση — είναι «καλό» λίπος (ω-3, μεσογειακό πρότυπο).
var PO_LEAN_MEATS=['Κοτόπουλο στήθος (ψητό)','Γαλοπούλα στήθος (ψητό)','Μπριζόλα άπαχη','Βοδινό άπαχο (ψητό)'];
var PO_SWAP_CATS={'Κρέας':1,'Αυγά/Γαλακτ.':1};

function _poIsStarch(n){var v=cm(n,100);return v.k>0&&v.c>=15&&v.c*4/v.k>=0.5;}

// Επιτρέπεται το τρόφιμο για τον πελάτη; Ίδια λίστα με genPlan (αποκλεισμοί + πρωτόκολλα + αλλεργίες
// + preferences) + τύπος διατροφής (νηστεία/vegan κ.λπ.).
function _poAllowedFn(c){
  var excl=(typeof buildEffectiveExclusionList==='function')?buildEffectiveExclusionList(c):(c.foodExclude||[]);
  var norm=(typeof normalizeGreekText==='function')?excl.map(function(x){return normalizeGreekText(x);}):[];
  var cats=(typeof DIET_TYPE_FORBIDDEN_CATS!=='undefined'&&c.dietType)?DIET_TYPE_FORBIDDEN_CATS[c.dietType]:null;
  return function(n){
    if(!FOODS[n])return false;
    if(norm.length&&typeof foodIsExcludedByNameOrIngredient==='function'&&foodIsExcludedByNameOrIngredient(n,norm))return false;
    if(cats&&cats.length&&typeof foodBlockedByDietCats==='function'&&foodBlockedByDietCats(n,c.dietType,cats))return false;
    return true;
  };
}

function _poDiagnose(c, d, meals, T, allowed){
  var msgs=[],sugg=[];
  var lowFi=(typeof getLowFiberDayIndexes==='function')&&getLowFiberDayIndexes(c).indexOf(d)!==-1;
  var starchBySlot=lowFi?PO_STARCH_LOW_FIBER:PO_STARCH_BY_SLOT;
  var tot=_poTot(meals),pct={};
  ['p','f','c'].forEach(function(x){pct[x]=T[x]>0?Math.round(tot[x]/T[x]*100):100;});
  var off=function(x){return T[x]>0&&Math.abs(pct[x]-100)>PO_OK_BAND;};
  var fatKcal=tot.k>0?Math.round(tot.f*9/tot.k*100):0;
  var noStarch=[];
  meals.forEach(function(m,mi){
    var slot=(typeof classifyMealSlot==='function')?classifyMealSlot(m.name):'other';
    if(!PO_STARCH_BY_SLOT[slot])return;
    if(!(m.foods||[]).some(function(f){return _poIsStarch(f.n);}))noStarch.push({mi:mi,slot:slot,name:m.name});
  });
  var noStarchTxt=noStarch.map(function(x){return x.name;}).join(', ')+' χωρίς πηγή υδατανθράκων';
  var carbShort=off('c')&&pct.c<100,fatHigh=off('f')&&pct.f>100;
  if(off('f')){
    var msg='λίπος '+pct.f+'%';
    if(fatKcal>=20&&fatKcal<=35)msg+=' (= '+fatKcal+'% των θερμίδων, εντός 20–35%)';
    if(fatHigh&&carbShort){
      msg+=' γιατί λείπουν υδατάνθρακες ('+pct.c+'%)';
      if(noStarch.length)msg+=': '+noStarchTxt;
    } else if(fatHigh){
      var agg={};
      meals.forEach(function(m){(m.foods||[]).forEach(function(f){agg[f.n]=(agg[f.n]||0)+cm(f.n,f.g).f;});});
      var top=Object.keys(agg).sort(function(a,b){return agg[b]-agg[a];}).slice(0,2);
      if(top.length)msg+=' (κυρίως '+top.join(', ')+')';
    }
    msgs.push(msg);
  }
  if(off('c')&&!(fatHigh&&carbShort))msgs.push('υδατάνθρακες '+pct.c+'%'+(carbShort&&noStarch.length?(': '+noStarchTxt):''));
  if(off('p'))msgs.push('πρωτεΐνη '+pct.p+'%');

  // Πρόταση 1: πρόσθεσε υδατάνθρακα στο πρώτο κύριο γεύμα που δεν έχει (μεσημεριανό → βραδινό → πρωινό).
  // Καρβοφόρτωση/αγώνας: ακόμα κι αν όλα τα κύρια γεύματα έχουν ήδη άμυλο, πρόσθεσε δεύτερη «λευκή» πηγή
  // — το ±50% ανά τρόφιμο δεν φτάνει μόνο του για ~10 g/kg.
  var carbTargets=noStarch;
  if(carbShort&&!noStarch.length&&lowFi){
    carbTargets=[];
    meals.forEach(function(m,mi){
      var slot=(typeof classifyMealSlot==='function')?classifyMealSlot(m.name):'other';
      if(starchBySlot[slot])carbTargets.push({mi:mi,slot:slot,name:m.name});
    });
  }
  if(carbShort&&carbTargets.length){
    var order={lunch:0,dinner:1,breakfast:2},pick=null,target=null;
    carbTargets.slice().sort(function(a,b){return order[a.slot]-order[b.slot];}).some(function(tg){
      var inMeal={};(meals[tg.mi].foods||[]).forEach(function(f){inMeal[f.n]=1;});
      pick=starchBySlot[tg.slot].filter(function(x){return !inMeal[x[0]]&&allowed(x[0]);})[0];
      target=tg;return !!pick;
    });
    if(pick)sugg.push({d:d,type:'add',mi:target.mi,n:pick[0],g:pick[1],
      label:DAYS[d]+': + '+pick[0]+' '+pick[1]+'g στο '+target.name});
  }
  // Πρόταση 1β: ημέρα χαμηλών ινών με ίνες > LOW_FIBER_MAX_G → η πιο «ινώδης» πηγή ολικής γίνεται λευκή.
  if(lowFi&&typeof LOW_FIBER_MAX_G!=='undefined'){
    var dayFi=0,worst=null;
    meals.forEach(function(m,mi){(m.foods||[]).forEach(function(f,fi){
      var fiG=cm(f.n,f.g).fi||0;dayFi+=fiG;
      var to=PO_LOW_FIBER_SWAP[f.n];
      if(to&&FOODS[to]&&allowed(to)&&(!worst||fiG>worst.fiG))worst={mi:mi,fi:fi,n:f.n,g:f.g,to:to,fiG:fiG};
    });});
    if(dayFi>LOW_FIBER_MAX_G&&worst){
      var sg=Math.max(5,Math.round(FOODS[resolveFood(worst.n)].c*worst.g/FOODS[worst.to].c/5)*5);
      sugg.push({d:d,type:'swap',mi:worst.mi,fi:worst.fi,from:worst.n,to:worst.to,g:sg,
        label:DAYS[d]+': '+worst.n+' → '+worst.to+' '+sg+'g (λιγότερες ίνες)'});
    }
  }
  // Πρόταση 2: λιπαρή πρωτεΐνη (κρέας/γαλακτοκομικά, ΟΧΙ ψάρια) → πιο άπαχη, ίδια πρωτεΐνη.
  if(fatHigh){
    var best=null;
    meals.forEach(function(m,mi){(m.foods||[]).forEach(function(f,fi){
      var fd=FOODS[resolveFood(f.n)];
      if(!fd||!PO_SWAP_CATS[fd.cat]||fd.f<6||!(fd.p>0))return;
      if(typeof FYH_RECIPE_EXPAND!=='undefined'&&FYH_RECIPE_EXPAND[f.n])return;
      var fatG=fd.f*f.g/100;
      if(!best||fatG>best.fatG)best={mi:mi,fi:fi,n:f.n,g:f.g,fd:fd,fatG:fatG};
    });});
    if(best){
      var first=best.n.split(' ')[0];
      var ok=function(n){var x=FOODS[n];return n!==best.n&&x&&x.cat===best.fd.cat&&x.f<=best.fd.f*0.6&&x.p>=best.fd.p*0.8&&allowed(n)
        &&!(typeof FYH_RECIPE_EXPAND!=='undefined'&&FYH_RECIPE_EXPAND[n]);};
      var cands=Object.keys(FOODS).filter(function(n){return n.split(' ')[0]===first&&ok(n);});
      if(!cands.length&&best.fd.cat==='Κρέας')cands=PO_LEAN_MEATS.filter(ok);
      cands.sort(function(a,b){return FOODS[a].f-FOODS[b].f;});
      if(cands.length){
        var to=cands[0],g=Math.max(5,Math.round(best.fd.p*best.g/FOODS[to].p/5)*5);
        sugg.push({d:d,type:'swap',mi:best.mi,fi:best.fi,from:best.n,to:to,g:g,
          label:DAYS[d]+': '+best.n+' → '+to+' '+g+'g'});
      }
    }
  }
  return {msgs:msgs,sugg:sugg};
}

// dayIndex: αριθμός → μόνο αυτή η ημέρα· undefined → όλη η εβδομάδα.
// undoTo: (εσωτερικό) το πλάνο στο οποίο γυρίζει η Αναίρεση — όταν η προσαρμογή τρέχει μετά από
// πρόταση, η Αναίρεση επαναφέρει ΚΑΙ την πρόταση (την κατάσταση πριν το κλικ).
// dayIndex: αριθμός (μία ημέρα), πίνακας ημερών ή τίποτα (όλη η εβδομάδα).
// alsoAck: (από το κίτρινο πλαίσιο) ημέρες που «αναγνωρίζονται» χωρίς προσαρμογή (ίδιες θερμίδες).
function adjustPlanPortions(dayIndex, undoTo, alsoAck){
  var c=getC();
  if(!c||!c.weekPlan||!Object.keys(c.weekPlan).length){showErrorToast('Δεν υπάρχει πλάνο για προσαρμογή.');return;}
  var tdee=calcTDEE(c),eff=getDayTgtEff(c,tdee),effByDay={};
  var days=((typeof dayIndex==='number')?[dayIndex]:Array.isArray(dayIndex)?dayIndex:[0,1,2,3,4,5,6]).filter(function(d){
    var meals=c.weekPlan[d];
    if(!meals||!meals.length)return false;
    var e=eff[d]||{k:tdee.target,p:tdee.p,f:tdee.f,c:tdee.carb};
    if(!(e.k>0))return false;
    effByDay[d]=e;return true;
  });
  if(!days.length){showErrorToast('Δεν υπάρχει πλάνο για προσαρμογή.');return;}
  var oldPlan=undoTo||deepClone(c.weekPlan);
  // Οι ημέρες που προσαρμόστηκαν (και όσες «αναγνωρίστηκαν») παύουν να δείχνουν «νέοι στόχοι».
  var prevBase=poTargetsAck(c,days.concat(alsoAck||[]));
  var r=optimizePlanPortions(c,days,effByDay),misses=[],sugg=[];
  var allowed=_poAllowedFn(c);
  days.forEach(function(d){
    if(r.touched[d])c.weekPlan[d]=r.byDay[d];
    var dg=_poDiagnose(c,d,c.weekPlan[d],effByDay[d],allowed);
    if(dg.msgs.length)misses.push(DAYS[d]+': '+dg.msgs.join(' · '));
    sugg=sugg.concat(dg.sugg);
  });
  if(r.changed||undoTo)save();
  renderWeekTable();
  showPortionAdjustToast({optChanged:r.changed,touchedDays:r.changedDays,misses:misses,
    oldPlan:(r.changed||undoTo)?oldPlan:null,dayIndex:dayIndex,sugg:sugg.slice(0,3),afterSuggestion:!!undoTo,
    prevBase:prevBase});
}

// ── «Οι στόχοι άλλαξαν» (2026-11-06, αντικαθιστά την αυτόματη προσαρμογή της 2026-10-29).
// Επιλογή διαιτολόγου: όταν αλλάζει προπόνηση/αγώνας/φάση, το πλάνο ΔΕΝ αλλάζει μόνο του — εμφανίζεται
// κίτρινο πλαίσιο πάνω από τον πίνακα + ετικέτα «⚠ νέοι στόχοι» στις ημέρες, και αποφασίζει εκείνη.
// Baseline = οι στόχοι κάθε ημέρας τη στιγμή που το πλάνο θεωρείται «συγχρονισμένο» (άνοιγμα πελάτη,
// ⚖️ προσαρμογή, «Θα το κάνω μόνος μου», νέο πλάνο). Ημέρα με στόχους ≠ baseline = «νέοι στόχοι».
// Η renderMain καλεί το poAutoSyncSchedule· το πρώτο render ενός πελάτη (άνοιγμα, αλλαγή πελάτη, νέο
// αντικείμενο από Cloud.load) ορίζει μόνο baseline, ~1s αργότερα (μετά τις κανονικοποιήσεις).
// Μόνο στη μνήμη: μετά από ανανέωση σελίδας το πλαίσιο δεν ξαναεμφανίζεται (η γραμμή «Σύνολο» μένει).
var PO_AUTO_DELAY_MS=1000, PO_MAIN_KCAL=15, _poAutoTimer=null;
// Ένα baseline ανά πελάτη (id → {c, keys:[7], shown}), ώστε το πλαίσιο να μένει όταν πας σε άλλον
// πελάτη και γυρίσεις. Ισχύει μόνο για το ίδιο αντικείμενο πελάτη (νέο από Cloud.load = νέο baseline).
var _poSnaps={};
function _poSnap(c){var s=c&&_poSnaps[c.id];return (s&&s.c===c)?s:null;}
var PO_DAYS_GEN=['Δευτέρας','Τρίτης','Τετάρτης','Πέμπτης','Παρασκευής','Σαββάτου','Κυριακής'];
function _poTargetKeys(c){
  var eff=getDayTgtEff(c,calcTDEE(c)),keys=[];
  for(var d=0;d<7;d++){var e=eff[d]||{};keys.push([e.k,e.p,e.f,e.c].map(function(v){return Math.round(v||0);}).join('|'));}
  return keys;
}
function poAutoSyncSchedule(){
  clearTimeout(_poAutoTimer);
  _poAutoTimer=setTimeout(poAutoSyncCheck,PO_AUTO_DELAY_MS);
}
function poAutoSyncCheck(){
  var c=getC();if(!c)return;
  var keys;try{keys=_poTargetKeys(c);}catch(e){return;}
  if(!_poSnap(c)){_poSnaps[c.id]={c:c,keys:keys,shown:'',wl:(c.weightLog||[]).length,bmr:_poBmrMethod(c)};return;}
  var info=poTargetsChanged(c,keys);
  if((info?info.sig:'')!==_poSnap(c).shown&&typeof renderWeekTable==='function')renderWeekTable();
}
function _poBmrMethod(c){try{return calcTDEE(c).bmrMethod||'';}catch(e){return '';}}
// Νέο πλάνο (Δημιουργία/Αναδημιουργία): φτιάχτηκε για τους τρέχοντες στόχους → baseline.
function poTargetsReset(c,days){ if(c)poTargetsAck(c,days); }
// {main:[ημέρες με αλλαγή θερμίδων], minor:[μόνο μακροθρεπτικά], rows:[{d,from,to}], sig} ή null
function poTargetsChanged(c,keys){
  if(!_poSnap(c)||!c.weekPlan)return null;
  try{keys=keys||_poTargetKeys(c);}catch(e){return null;}
  var main=[],minor=[],rows=[];
  for(var d=0;d<7;d++){
    if(keys[d]===_poSnap(c).keys[d]||!c.weekPlan[d]||!c.weekPlan[d].length)continue;
    var a=_poSnap(c).keys[d].split('|').map(Number),b=keys[d].split('|').map(Number);
    var from={k:a[0],p:a[1],f:a[2],c:a[3]},to={k:b[0],p:b[1],f:b[2],c:b[3]};
    (Math.abs(to.k-from.k)>=PO_MAIN_KCAL?main:minor).push(d);
    rows.push({d:d,from:from,to:to});
  }
  if(!rows.length)return null;
  return {main:main,minor:minor,rows:rows,sig:keys.join(';')+'#'+_poSnap(c).keys.join(';')};
}
// Οι ημέρες days (τίποτα = όλες) γίνονται baseline. Επιστρέφει το προηγούμενο baseline (για Αναίρεση).
// Όταν δεν μένει καμία ημέρα με «νέους στόχους», η μέτρηση/ο τύπος υπολογισμού θεωρούνται κι αυτά «γνωστά».
function poTargetsAck(c,days){
  var sn=_poSnap(c);if(!sn)return null;
  var prev={keys:sn.keys.slice(),wl:sn.wl,bmr:sn.bmr},keys;
  try{keys=_poTargetKeys(c);}catch(e){return prev;}
  (days||[0,1,2,3,4,5,6]).forEach(function(d){sn.keys[d]=keys[d];});
  if(keys.every(function(k,d){return k===sn.keys[d];})){sn.wl=(c.weightLog||[]).length;sn.bmr=_poBmrMethod(c);}
  return prev;
}
function _poRestoreBase(c,prev){
  var sn=_poSnap(c);if(!sn||!prev)return;
  if(Array.isArray(prev)){sn.keys=prev;return;}
  sn.keys=prev.keys;sn.wl=prev.wl;sn.bmr=prev.bmr;
}
function poTargetsDismiss(){
  var c=getC();if(!c)return;
  poTargetsAck(c);
  renderWeekTable();
}
// Κουμπί του πλαισίου: προσαρμόζει τις ημέρες με αλλαγή θερμίδων (ή, αν δεν υπάρχουν, όσες άλλαξαν
// μόνο σε μακροθρεπτικά)· οι ημέρες με «ίδιες θερμίδες» απλώς αναγνωρίζονται.
// send=true («Προσαρμογή & αποστολή»): μετά ανοίγει το παράθυρο αποστολής (ίδιο με «Στείλε στον πελάτη»).
function poTargetsAdjust(send){
  var c=getC(),info=c&&poTargetsChanged(c);if(!info)return;
  if(info.main.length)adjustPlanPortions(info.main,null,info.minor);
  else adjustPlanPortions(info.minor);
  if(send&&typeof openPublishModal==='function')setTimeout(openPublishModal,250);
}
function _poJoinDays(ds,gen){
  if(!gen)return ds.map(function(d){return DAYS[d];}).join(', ');
  if(ds.length===7)return 'όλης της εβδομάδας';
  if(ds.length<=2)return ds.map(function(d){return PO_DAYS_GEN[d];}).join(' & ');
  return ds.length+' ημερών';
}
// Ετικέτα στην κεφαλίδα ημέρας του πίνακα (plan-gen/week-table.js).
function poTargetsDayChip(c,di){
  var info=poTargetsChanged(c);if(!info)return '';
  var ds=info.main.length?info.main:info.minor;
  if(ds.indexOf(di)===-1)return '';
  return '<span class="po-tgt-chip" title="Οι στόχοι αυτής της ημέρας άλλαξαν — οι ποσότητες του πλάνου όχι">⚠ νέοι στόχοι</span>';
}
// Το κίτρινο πλαίσιο πάνω από τον πίνακα (plan-gen/week-table.js, πάνω από «Προσθήκη γεύματος»).
function poTargetsBannerHtml(c){
  var info=poTargetsChanged(c);
  if(_poSnap(c))_poSnap(c).shown=info?info.sig:'';
  if(!info)return '';
  var mainSet={};info.main.forEach(function(d){mainSet[d]=1;});
  function macroTxt(r){
    var parts=[];
    [['p','πρωτεΐνη'],['f','λίπος'],['c','υδατάνθρακες']].forEach(function(x){
      if(r.from[x[0]]!==r.to[x[0]])parts.push(x[1]+' '+r.from[x[0]]+' → '+r.to[x[0]]+' g');
    });
    return parts.join(', ');
  }
  // Ημέρες με ίδια αλλαγή → μία γραμμή
  var groups=[],byKey={};
  info.rows.forEach(function(r){
    var isMain=!!mainSet[r.d],k=(isMain?'M':'m')+JSON.stringify([r.from,r.to]);
    if(!byKey[k]){byKey[k]={main:isMain,r:r,days:[]};groups.push(byKey[k]);}
    byKey[k].days.push(r.d);
  });
  // Πρώτα οι ημέρες με αλλαγή θερμίδων, μετά οι «ίδιες θερμίδες»
  groups=groups.filter(function(g){return g.main;}).concat(groups.filter(function(g){return !g.main;}));
  var minorGroups=groups.filter(function(g){return !g.main;}).length;
  var lines=groups.map(function(g){
    var r=g.r,mt=macroTxt(r);
    if(g.main){
      var dk=r.to.k-r.from.k;
      return '<div class="po-tgt-row">• <b>'+_poJoinDays(g.days)+'</b>: '+r.from.k+' → <b>'+r.to.k+' kcal</b> ('+(dk>0?'+':'')+dk+')'+(mt?' · '+mt:'')+'</div>';
    }
    var label=(info.main.length&&minorGroups===1)?'Υπόλοιπες ημέρες':_poJoinDays(g.days);
    return '<div class="po-tgt-row">• '+label+': ίδιες θερμίδες'+(mt?' ('+mt+')':'')+'</div>';
  }).join('');
  var btnDays=info.main.length?info.main:info.minor,sn=_poSnap(c);
  // Νέα μέτρηση από τότε που το πλάνο ήταν «συγχρονισμένο» → στον τίτλο (ημ/νία · kg · %λίπους)
  var why='';
  if(sn&&(c.weightLog||[]).length>sn.wl){
    var lm=(c.weightLog||[]).slice().sort(function(a,b){return a.date<b.date?-1:a.date>b.date?1:0;}).pop();
    if(lm)why=' μετά τη νέα μέτρηση ('+lm.date.slice(8,10)+'/'+lm.date.slice(5,7)+' · '+String(lm.weight).replace('.',',')+' kg'
      +(lm.bf>0?' · '+String(lm.bf).replace('.',',')+'% λίπος':'')+')';
  }
  // Άλλαξε ο τύπος του μεταβολισμού (π.χ. 1η μέτρηση με %λίπους: Mifflin → Katch-McArdle) → εξήγηση,
  // αλλιώς ένα «+260 kcal με λιγότερα κιλά» μοιάζει με λάθος.
  var curB=_poBmrMethod(c),info2='';
  if(sn&&sn.bmr&&curB&&curB!==sn.bmr){
    // Re-review #8: μόνο η ΕΤΙΚΕΤΑ — η σύγκριση μένει στο αποθηκευμένο t.bmrMethod
    var nm=function(s){return s==='Schofield (παιδιά/έφηβοι)'?'FAO/WHO/UNU 1985':s.replace(/\s*\(.*\)\s*$/,'');};
    info2='<div class="po-tgt-row po-tgt-info">ℹ️ <b>Ο μεταβολισμός υπολογίζεται πλέον με '+esc(nm(curB))+'</b> αντί για '+esc(nm(sn.bmr))
      +(/Katch|Cunningham/.test(curB)&&!/Katch|Cunningham/.test(sn.bmr)?' (από την άλιπη μάζα της μέτρησης με δερματοπτυχόμετρο). Γι\'αυτό οι θερμίδες μπορεί να ανέβουν ακόμα κι αν έπεσε το βάρος.':'.')+'</div>';
  }
  return '<div id="po-tgt-banner" class="po-tgt-banner">'
    +'<div class="po-tgt-txt"><div class="po-tgt-title">⚠️ Οι στόχοι άλλαξαν'+why+' · οι ποσότητες του πλάνου δεν άλλαξαν</div>'+lines+info2+'</div>'
    +'<div class="po-tgt-btns">'
    +'<button type="button" class="po-tgt-go" onclick="poTargetsAdjust(true)" title="Προσαρμογή ποσοτήτων ('+_poJoinDays(btnDays,true)+') και άνοιγμα της αποστολής στον πελάτη">⚖️ Προσαρμογή &amp; αποστολή</button>'
    +'<button type="button" class="po-tgt-no po-tgt-only" onclick="poTargetsAdjust()" title="Προσαρμογή ποσοτήτων μόνο σε αυτές τις ημέρες — δεν αλλάζουν τρόφιμα">⚖️ Μόνο προσαρμογή '+_poJoinDays(btnDays,true)+'</button>'
    +((typeof frOpen==='function')?'<button type="button" class="po-tgt-no" onclick="frOpen()" title="Προτάσεις για 2-3 αλλαγές γευμάτων για ποικιλία, με τις ίδιες θερμίδες">🌱 Φρεσκάρισμα…</button>':'')
    +'<button type="button" class="po-tgt-no po-tgt-dismiss" onclick="poTargetsDismiss()" title="Κλείνει το πλαίσιο χωρίς να αλλάξει τίποτα">Θα το κάνω μόνος μου ✕</button>'
    +'</div></div>';
}

// Εφαρμόζει μια πρόταση (πρόσθεση υδατάνθρακα / άπαχη αντικατάσταση) και ξανατρέχει την προσαρμογή
// ΜΟΝΟ για την ημέρα της πρότασης — ένα ξανατρέξιμο όλης της εβδομάδας μετακινούσε και τις ήδη
// προσαρμοσμένες ημέρες (το ±50% μετριέται από τις νέες ποσότητες). Η Αναίρεση γυρίζει πριν το κλικ.
function applyPortionSuggestion(s){
  var c=getC();
  if(!c||!c.weekPlan||!c.weekPlan[s.d])return;
  var before=deepClone(c.weekPlan),meal=c.weekPlan[s.d][s.mi];
  if(!meal)return;
  if(s.type==='add'){
    meal.foods=meal.foods||[];meal.foods.push({n:s.n,g:s.g});
  } else if(s.type==='swap'){
    var f=meal.foods&&meal.foods[s.fi];
    if(!f||f.n!==s.from)return;
    meal.foods[s.fi]={n:s.to,g:s.g};
  }
  adjustPlanPortions(s.d,before);
}

function showPortionAdjustToast(o){
  var existing=document.getElementById('portion-adjust-toast');if(existing)existing.remove();
  var sugg=o.sugg||[],misses=o.misses||[];
  var scope=(typeof o.dayIndex==='number')?('Προσαρμόστηκε η '+DAYS[o.dayIndex])
    :(o.touchedDays===1?'Προσαρμόστηκε 1 ημέρα':'Προσαρμόστηκαν '+o.touchedDays+' ημέρες');
  var head=o.afterSuggestion?('✓ Η πρόταση εφαρμόστηκε'+(o.optChanged?' και οι ποσότητες προσαρμόστηκαν ξανά':''))
          :o.optChanged?('✓ '+scope+' · '+o.optChanged+(o.optChanged===1?' τρόφιμο άλλαξε':' τρόφιμα άλλαξαν')+' ποσότητα')
          :'✓ Το πλάνο είναι ήδη όσο πιο κοντά γίνεται στους στόχους';
  var btnCss='display:block;width:100%;box-sizing:border-box;text-align:left;margin-top:4px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.35);color:#fff;border-radius:6px;padding:4px 8px;font-size:12px;cursor:pointer';
  var warn=misses.length?('<div style="margin-top:6px;opacity:.95">⚠️ Δεν φτάνουν μόνο με ποσότητες:<br>'
    +misses.map(esc).join('<br>')+'</div>'):'';
  var sug=sugg.length?('<div style="margin-top:6px">💡 Προτάσεις (πάτα για εφαρμογή):'
    +sugg.map(function(s,i){return '<button data-sug="'+i+'" style="'+btnCss+'">'+esc(s.label)+'</button>';}).join('')+'</div>'):'';
  var t=document.createElement('div');
  t.id='portion-adjust-toast';
  // Σε κινητό (<768px) το κάτω μενού πιάνει ~60px — το toast ανεβαίνει και απλώνεται σε όλο το πλάτος.
  var narrow=window.innerWidth<768;
  t.style.cssText='position:fixed;'+(narrow?'bottom:76px;left:12px;right:12px;':'bottom:20px;right:20px;max-width:440px;')
    +'background:#025857;color:#fff;padding:10px 10px 10px 16px;border-radius:8px;font-size:12px;z-index:10000;box-shadow:0 2px 8px rgba(0,0,0,.25);display:flex;align-items:flex-start;gap:12px;max-height:70vh;overflow:auto';
  // flex/width ρητά στα κουμπιά: γενικό στυλ button του app τα τέντωνε σε όλο το πλάτος.
  t.innerHTML='<div style="flex:1 1 auto;min-width:0">'+esc(head)+warn+sug+'</div>'
    +'<div style="flex:0 0 auto;display:flex;align-items:flex-start;gap:6px">'
    +(o.oldPlan?'<button data-undo="1" style="flex:0 0 auto;width:auto;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.4);color:#fff;border-radius:6px;padding:4px 10px;font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap">↩ Αναίρεση</button>':'')
    // «×» πάντα διαθέσιμο: κλείνει το μήνυμα ΧΩΡΙΣ να αναιρέσει τίποτα.
    +'<button data-close="1" aria-label="Κλείσιμο" title="Κλείσιμο" style="flex:0 0 auto;width:auto;background:none;border:0;color:#fff;font-size:18px;cursor:pointer;line-height:1;padding:2px 4px">×</button>'
    +'</div>';
  document.body.appendChild(t);
  var life=sugg.length?25000:misses.length?15000:7000,timer=setTimeout(function(){t.remove();},life);
  // Όσο ο κέρσορας είναι πάνω στο μήνυμα δεν κλείνει — χρόνος να διαβαστούν οι προτάσεις.
  t.onmouseenter=function(){clearTimeout(timer);};
  t.onmouseleave=function(){clearTimeout(timer);timer=setTimeout(function(){t.remove();},6000);};
  t.querySelectorAll('button[data-sug]').forEach(function(b){
    b.onclick=function(){clearTimeout(timer);t.remove();applyPortionSuggestion(sugg[+b.getAttribute('data-sug')]);};
  });
  t.querySelector('button[data-close]').onclick=function(){clearTimeout(timer);t.remove();};
  var undoBtn=t.querySelector('button[data-undo]');
  if(undoBtn)undoBtn.onclick=function(){
    clearTimeout(timer);t.remove();
    var cc=getC();
    if(cc){
      cc.weekPlan=o.oldPlan;
      // Το πλάνο γύρισε πίσω → οι ημέρες ξαναδείχνουν «νέοι στόχοι», όπως πριν την προσαρμογή.
      if(o.prevBase)_poRestoreBase(cc,o.prevBase);
      save();renderWeekTable();
    }
    dietoToast('↩ Η προσαρμογή ποσοτήτων αναιρέθηκε');
  };
}
