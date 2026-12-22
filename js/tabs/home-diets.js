// js/tabs/home-diets.js
// Two cross-client overview tabs, extracted verbatim from js/app-part5-home.js
// (module split wave 40):
//   ΑΡΧΙΚΗ (home): renderHome + all home* helpers (attention buckets, weight-trend /
//     pregnancy / stale-link / portal-activity alerts, groups card, taste-library
//     status, approaching-renewal, birthdays via c.birthDate, name-days via the
//     curated NAME_DAYS dict + normalizeGreekName, updateHomeNavBadge), plus the
//     portal outreach helpers (isFeedbackReminderWindow, sendFeedbackReminder,
//     weeklyWeightDeltaText, buildWeeklyRecapText, sendWeeklyRecap, sendActivityNudge)
//   ΔΙΑΤΡΟΦΕΣ (diets): renderDiets + diets* helpers + PLAN_RENEWAL_DAYS
// Pure fn declarations + literal tables, zero load-time code. renderHome/renderDiets
// are called (typeof-guarded) from swTab, core/state, 11-undo-redo, app-part2 — all
// runtime. Loads in the tabs/ group.

// ═══════════════════════════════════════════════════════════════
// ΑΡΧΙΚΗ — control-tower dashboard (Phase 2)
// ═══════════════════════════════════════════════════════════════

// Πελάτες (ενεργοί, μη-αρχειοθετημένοι) που χρειάζονται προσοχή για οποιονδήποτε από τους λόγους
// που ήδη χρησιμοποιεί το clientNeedsAttention() (app-part1.js) για την ταξινόμηση στο Πελάτες —
// έτσι τα δύο ταμπ δεν διαφωνούν πια για το ποιος "χρειάζεται προσοχή". Ένας πελάτης χωρίς πλάνο
// ή με πλάνο 30+ ημερών δεν εμφανιζόταν πουθενά στην Αρχική πριν αν είχε πρόσφατη μέτρηση βάρους.
// Ο ξεπερασμένος σύνδεσμος portal εξαιρείται σκόπιμα εδώ (έχει ήδη δική του κάρτα με δικό της κουμπί).
function homeClientsNeedingAttention(){
  var WEIGHT_GAP_DAYS=30, INTAKE_PENDING_DAYS=3;   // σιωπή check-in: ATTN_NUDGE_MIN_GAP (κοινό με Πρόοδο)
  var now=Date.now();
  var out=[];
  // ⏸/💤 (js/client-list/lifecycle.js): σε παύση ή προτεινόμενοι για Πρώην — κρατάνε μόνο τα σήματα
  // που έρχονται από τον ίδιο τον πελάτη (🚩/😕/💬), όχι τα διαχειριστικά (πλάνο, μέτρηση, check-in).
  var _lcQuiet=(typeof lcQuietMap==='function')?lcQuietMap():{};
  clients.filter(function(c){return !c.deleted && !c.archived;}).forEach(function(c){
    if(c.attentionSnoozeUntil && now<c.attentionSnoozeUntil) return;
    var flaggedAppt=(c.appointments||[]).slice().reverse().find(function(a){return a.flagged;});
    if(flaggedAppt){
      var flaggedIdx=c.appointments.indexOf(flaggedAppt);
      out.push({c:c,tier:-1,gap:0,reason:'flag',label:'🚩 σημειωμένο για παρακολούθηση (ραντεβού '+flaggedAppt.date+')',
        action:'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();selectClient(\''+c.id+'\');swTab(TAB_APPOINTMENTS);">Δες ραντεβού</button>'
          +'<button type="button" class="hm-action-btn" style="background:#eaf3de;color:#27500a" onclick="event.stopPropagation();homeResolveAppointmentFlag(\''+c.id+'\','+flaggedIdx+')" title="Σήμανση ως διευθετημένο">✅</button>'});
      return;
    }
    if(typeof clientHasLowPlanFeedback==='function' && clientHasLowPlanFeedback(c)){
      var latestPf=window.Cloud.planFeedbackFor(c)[0];
      var npsTxt=latestPf.continue_likelihood!=null?(latestPf.continue_likelihood+'/10 πιθανότητα συνέχισης'):'χαμηλή βαθμολογία σε γεύμα';
      // ✅ 2026-08-01: swTab(3) ήταν η Ανθρωπομετρία, όπου παλιά ζούσε το plan-feedback panel — μετά
      // τη μεταφορά του στο Ραντεβού tab, το κουμπί έδειχνε σε άδεια σελίδα. Διορθώθηκε σε TAB_APPOINTMENTS.
      out.push({c:c,tier:-1,gap:0,reason:'lowfeedback',label:'😕 χαμηλή ικανοποίηση πλάνου ('+npsTxt+', εβδ. '+latestPf.week_start+')',
        action:'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();replyToPlanFeedback(\''+c.id+'\',\''+latestPf.week_start+'\',null)">↩️ Απάντησε</button>'});
      return;
    }
    // ✅ 2026-08-01: νέα γραπτή σημείωση πελάτη (client_logs, portal, χωρίς login) — πριν δεν
    // εμφανιζόταν πουθενά στην Αρχική, μόνο ως 💬 badge στη λίστα Πελάτες, οπότε ο διαιτολόγος έπρεπε
    // να ανοίξει κάθε πελάτη για να το δει. Ίδιο tier -1 με 🚩/😕, ίδιο μοτίβο.
    if(typeof clientHasNewClientNote==='function' && clientHasNewClientNote(c)){
      var latestLog=window.Cloud.allClientLogsFor(c)[0];
      out.push({c:c,tier:-1,gap:0,reason:'note',label:'💬 νέα σημείωση πελάτη ('+esc(latestLog.date)+')',
        action:'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();selectClient(\''+c.id+'\');swTab(TAB_APPOINTMENTS);">Δες σημείωση</button>'});
      return;
    }
    if(_lcQuiet[c.id]) return;
    // 🔇 σίγαση από την Πρόοδο = ίδιο νόημα εδώ: μόνο τα σήματα του πελάτη (πάνω) μένουν
    if(typeof progressIsMuted==='function' && progressIsMuted(c)) return;
    // 📋 Ερωτηματολόγιο εισαγωγής στάλθηκε αλλά δεν συμπληρώθηκε ακόμα (Upgrades Phase 2d).
    // Έρχεται ΠΡΙΝ το "χωρίς πλάνο": δεν μπορείς να ετοιμάσεις πλάνο όσο εκκρεμεί το ερωτηματολόγιο.
    // c.intakeSentAt / c.intakeStatus συντηρούνται από Cloud.sendIntake + fetchIntakeStatus +
    // (μαζικά, στην Αρχική) refreshIntakeStatuses.
    if(c.intakeToken && c.intakeStatus==='sent' && c.intakeSentAt){
      var intakeGap=Math.floor((now-new Date(c.intakeSentAt))/86400000);
      if(intakeGap>=INTAKE_PENDING_DAYS){
        out.push({c:c,tier:0,gap:intakeGap,reason:'intake',label:'📋 ερωτηματολόγιο εισαγωγής εκκρεμεί '+intakeGap+' ημέρες',
          action:'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();homeResendIntake(\''+c.id+'\')">Ξαναστείλε</button>'});
        return;
      }
    }
    var hasPlan=clientHasPlan(c);
    if(!hasPlan){
      out.push({c:c,tier:0,gap:0,reason:'noplan',label:'χωρίς πλάνο ακόμα',
        action:'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();dietsQuickCreatePlan(\''+c.id+'\')">Δημιούργησε πλάνο</button>'});
      return;
    }
    if(typeof dietsNeedsRenewal==='function' && dietsNeedsRenewal(c)){
      var daysOld=planDaysSinceRenewal(c);
      out.push({c:c,tier:1,gap:daysOld,reason:'renewal',label:'τελευταίο πλάνο πριν '+daysOld+' ημέρες',
        // Βήμα 6: η συνηθισμένη ανανέωση = μέτρηση → «⚖️ Προσαρμογή & αποστολή». Το «Νέο πλάνο από την
        // αρχή» (αντικαθιστά όλη την εβδομάδα) μένει στο «⋯» της γραμμής.
        action:'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();homeOpenMeasure(\''+c.id+'\')" title="Ανοίγει τις Μετρήσεις: νέα μέτρηση → «Αποθήκευση & → Πλάνο» → «⚖️ Προσαρμογή & αποστολή»">📐 Μέτρηση &amp; πλάνο</button>'});
      return;
    }
    var wl=c.weightLog||[];
    var last=wl.length?wl[wl.length-1].date:null;
    var gapDays=last?Math.round((now-new Date(last+'T00:00:00'))/86400000):Infinity;
    if(gapDays>=WEIGHT_GAP_DAYS){
      out.push({c:c,tier:2,gap:gapDays,reason:'weightgap',label:isFinite(gapDays)?(gapDays+' ημ. χωρίς μέτρηση'):'καμία μέτρηση ακόμα'});
      return;
    }
    // Κοινός κανόνας με την Πρόοδο («🔔 Χρειάζονται υπενθύμιση»): attnNudge (πιο κάτω).
    var _nudge=attnNudge(c);
    if(_nudge){
      var ckGap=_nudge.gap;
      {
        out.push({c:c,tier:3,gap:ckGap,reason:'checkingap',label:'χωρίς check-in στο portal '+ckGap+' ημέρες',
          action:'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();sendActivityNudge(\''+c.id+'\')">🔔 Υπενθύμιση</button>'});
      }
    }
  });
  // [6] Per-reason snooze: κρύψε τις γραμμές που ο διαιτολόγος «σίγασε» μόνο για το συγκεκριμένο σήμα.
  out=out.filter(function(x){ return !_homeReasonSnoozed(x.c, x.reason); });
  // Βήμα 6 (2026-11-22): τα «🔕 αυτό» / «🔕 όλα» (10px, χωρίς εξήγηση) → ένα «⋯» με μενού που λέει
  // τι κάνει κάθε επιλογή (homeRowMenu): μόνο αυτό το σήμα 7 μέρες · κανένα σήμα 7 μέρες · παύση…
  out.forEach(function(x){
    x.action=(x.action||'')
      +'<button type="button" class="hm-more-btn" aria-haspopup="true" aria-label="Αργότερα / παύση" title="Αργότερα / παύση" onclick="event.stopPropagation();homeRowMenu(event,\''+x.c.id+'\',\''+(x.reason||'')+'\')">&#8943;</button>';
  });
  out.sort(function(a,b){ return a.tier!==b.tier ? a.tier-b.tier : b.gap-a.gap; });
  return out;
}
// ── 📋 Σήμερα: ομάδες ανά ενέργεια ─────────────────────────────────────────────────────────
// Κάθε ομάδα = homeCard (κενή ⇒ δεν εμφανίζεται, >5 γραμμές ⇒ κύλιση με πλήθος στον τίτλο).
// Οι γραμμές κρατάνε τα ίδια κουμπιά ενέργειας + 🔕 αυτό/όλα που είχαν και πριν (homeBucketRow).
var HOME_TODAY_GROUPS={
  reply:{reasons:['flag','lowfeedback','note'], title:'💬 Απάντησε', variant:'danger', accent:'red'},
  plan:{reasons:['noplan','intake','renewal'], title:'📄 Πλάνο & ανανεώσεις', variant:'warning', accent:'red'},
  remind:{reasons:['checkingap'], title:'🔔 Υπενθύμισε', variant:'info', accent:'amber'},
  measure:{reasons:['weightgap'], title:'📐 Χωρίς πρόσφατη μέτρηση', variant:'info', accent:'amber'}
};
function homeTodayHtml(attn, staleRows, staleClients, pendingPlanRows, approachingRenewalRows, wait){
  var byGroup={};
  Object.keys(HOME_TODAY_GROUPS).forEach(function(g){ byGroup[g]=[]; });
  attn.forEach(function(x){
    Object.keys(HOME_TODAY_GROUPS).forEach(function(g){
      if(HOME_TODAY_GROUPS[g].reasons.indexOf(x.reason)>-1) byGroup[g].push(homeBucketRow(x,HOME_TODAY_GROUPS[g].accent));
    });
  });
  // Πλάνο: πρώτα ό,τι χρωστάς (χωρίς πλάνο / ερωτηματολόγιο / ανανέωση), μετά αποφάσεις ραντεβού, μετά «λήγει σε Ν»
  var planRows=byGroup.plan.concat(pendingPlanRows||[]).concat(approachingRenewalRows||[]);
  var G=HOME_TODAY_GROUPS;
  var trRows=(typeof trainerHomeRows==='function')?trainerHomeRows():[];
  var staleTitle='🔗 Ξαναδημοσίευσε'+((staleClients||[]).length>1
    ?(' <button type="button" class="hm-action-btn" onclick="event.stopPropagation();homeBulkRepublish(this)">Όλους ('+staleClients.length+')</button>')
    :'');
  var cards=[
    homeCard(G.reply.title+homeTodayCount(byGroup.reply.length), byGroup.reply, '', G.reply.variant, 5),
    homeCard(G.plan.title+homeTodayCount(planRows.length), planRows, '', G.plan.variant, 5),
    homeCard(staleTitle, staleRows||[], '', 'warning', 5),
    homeCard(G.remind.title+homeTodayCount(byGroup.remind.length), byGroup.remind, '', G.remind.variant, 5),
    homeCard(G.measure.title+homeTodayCount(byGroup.measure.length), byGroup.measure, '', G.measure.variant, 5),
    // 📤 Αναφορές σε γυμναστές που δεν στάλθηκαν (js/tabs/trainers.js)
    homeCard('📤 Αναφορές σε γυμναστές'+homeTodayCount(trRows.length)+(trRows.length>1?' <button type="button" class="hm-action-btn" onclick="event.stopPropagation();trainerBatchSendAll()">Όλες ('+trRows.length+')</button>':''), trRows, '', 'warning', 5),
    homeCard('⏳ Σε αναμονή'+(wait.late?' <span class="wait-chip wait-chip-late">'+wait.late+' καθυστερ'+(wait.late===1?'εί':'ούν')+'</span>':''),
      wait.rows||[], '', wait.late?'danger':'warning', 5)
  ].filter(Boolean);
  var total=byGroup.reply.length+planRows.length+(staleRows||[]).length+byGroup.remind.length+byGroup.measure.length+(wait.rows||[]).length+trRows.length;
  var head='<div class="hm-today-head">'
    +(typeof lcHomeCardHtml==='function'?lcHomeCardHtml():'')
    +'</div>';
  var body=cards.length
    ? '<div class="hm-signals hm-today-grid" id="hm-bucket-list">'+cards.join('')+'</div>'
    : '<div class="hm-card" id="hm-bucket-list"><div class="hm-empty" style="text-align:center;padding:10px 0;font-size:13px">✅ Τίποτα για σήμερα — όλοι οι ενεργοί πελάτες είναι εντάξει</div></div>';
  return head+body
    +'<div class="hm-today-foot"><span>'+total+' εκκρεμότητ'+(total===1?'α':'ες')+'</span>'
    +'<span class="lc-summary-link" role="button" tabindex="0" onclick="swTab(10)" onkeydown="if(event.key===\'Enter\')swTab(10)">📈 Σκορ τήρησης &amp; τάσεις ανά πελάτη → Πρόοδος</span></div>';
}
function homeTodayCount(n){ return n>5?'':(n?' <span class="hm-card-count">'+n+'</span>':''); }

// Μία λογική «χρειάζεται προσοχή» για Αρχική ΚΑΙ Πελάτες (clientNeedsAttention, roster-ui.js):
// {id:true} για όποιον εμφανίζεται στο «📋 Σήμερα». Κρατιέται 1,5 s — το roster τη ρωτάει ανά κάρτα.
var _homeAttnCache={t:0,m:null};
function homeAttentionMap(){
  if(_homeAttnCache.m && Date.now()-_homeAttnCache.t<1500) return _homeAttnCache.m;
  var m={};
  try{
    homeClientsNeedingAttention().forEach(function(x){ m[x.c.id]=true; });
    homeStaleLinks().forEach(function(c){ m[c.id]=true; });
  }catch(e){}
  _homeAttnCache={t:Date.now(),m:m};
  return m;
}
function homeAttentionInvalidate(){ _homeAttnCache={t:0,m:null}; }

// Κρύβει έναν πελάτη από τις λίστες "χρειάζονται προσοχή" (Αρχική + Διατροφές) για 7 ημέρες —
// η υποκείμενη κατάσταση (χωρίς πλάνο, μπαγιατεμένο κ.λπ.) δεν αλλάζει, απλά δεν ξαναφαίνεται
// μέχρι να περάσει το διάστημα, ώστε "το είδα, θα το ξανακοιτάξω αργότερα" να μην απαιτεί να λυθεί
// οριστικά για να φύγει από τη λίστα.
function homeSnoozeClient(clientId){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c) return;
  c.attentionSnoozeUntil=Date.now()+7*86400000;
  save();
  // #hm-bucket-list only exists on the Αρχική markup — a cheap way to tell which of the two
  // screens that can show this button is currently on-page, without a separate nav-state variable.
  if(document.getElementById('hm-bucket-list')) renderHome(); else renderDiets();
}

// "Ξαναστείλε" στη γραμμή "ερωτηματολόγιο εισαγωγής εκκρεμεί" (Upgrades Phase 2d) — ανοίγει τον
// πελάτη + το modal αποστολής (link view με WhatsApp/Gmail/copy + «🔄 Νέος σύνδεσμος»).
function homeResendIntake(clientId){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c) return;
  selectClient(clientId);
  if(typeof openIntakeModal==='function') openIntakeModal();
}

// Πελάτες με στόχο απώλειας/αύξησης (goalMain) που η τάση βάρους τους (τελευταίες έως 5 μετρήσεις,
// γραμμή πρώτη→τελευταία) κινείται ΑΝΤΙΘΕΤΑ από τον στόχο τους — π.χ. στόχος απώλειας αλλά ανεβαίνει.
// Στόχος "διατήρησης" (maintain) εξαιρείται σκόπιμα: δεν υπάρχει "λάθος" κατεύθυνση για να τη σημάνουμε.
// Απαιτεί τουλάχιστον 10 ημέρες span (μειώνει θόρυβο από μία μεμονωμένη διακύμανση) και ρυθμό
// ≥0.15 κ/εβδ αντίθετο στον στόχο (αγνοεί φυσιολογικές ημερήσιες διακυμάνσεις).
function homeWeightTrendAlerts(){
  var MIN_SPAN_DAYS=10, MIN_RATE=0.15;
  var out=[];
  clients.filter(function(c){return !c.deleted && !c.archived && (c.goalMain==='loss'||c.goalMain==='gain');}).forEach(function(c){
    var wl=(c.weightLog||[]).slice(-5);
    if(wl.length<2) return;
    var first=wl[0], last=wl[wl.length-1];
    var days=(new Date(last.date+'T00:00:00')-new Date(first.date+'T00:00:00'))/86400000;
    if(days<MIN_SPAN_DAYS) return;
    var rate=(last.weight-first.weight)/(days/7);
    var wrong=c.goalMain==='loss'?(rate>MIN_RATE):(rate<-MIN_RATE);
    if(!wrong) return;
    out.push({c:c,rate:rate});
  });
  out.sort(function(a,b){ return Math.abs(b.rate)-Math.abs(a.rate); });
  return out;
}

function homeTrendRow(c,rate){
  var arrow=rate>0?'↑':(rate<0?'↓':'→');
  var txt=arrow+' '+(rate>0?'+':'')+rate.toFixed(1)+' κ/εβδ';
  return '<div class="hm-row" onclick="selectClient(\''+c.id+'\')">'
    +'<div class="hm-avatar hm-avatar-red">'+initials(c.name)+'</div>'
    +'<span class="hm-row-name">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +'<span class="hm-trend-badge hm-trend-bad">'+txt+'</span>'
    +'</div>';
}

// Έγκυες πελάτισσες με αύξηση βάρους εκτός του εύρους IOM (βλ. checkGestationalWeightGain, js/app-part1.js) —
// ξεχωριστό από homeWeightTrendAlerts γιατί ο "στόχος" εδώ είναι εύρος, όχι κατεύθυνση loss/gain.
function homePregnancyWeightAlerts(){
  var out=[];
  clients.filter(function(c){return !c.deleted && !c.archived && c.pregnant;}).forEach(function(c){
    var wg=(typeof checkGestationalWeightGain==='function')?checkGestationalWeightGain(c):null;
    if(wg && wg.status!=='ontrack') out.push({c:c,wg:wg});
  });
  return out;
}
function homePregWeightRow(c,wg){
  var txt=wg.status==='above'?('+'+wg.gained+'kg · πάνω από '+wg.range.max+'kg'):('+'+wg.gained+'kg · κάτω από αναμενόμενο');
  return '<div class="hm-row" onclick="selectClient(\''+c.id+'\')">'
    +'<div class="hm-avatar hm-avatar-red">'+initials(c.name)+'</div>'
    +'<span class="hm-row-name">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +'<span class="hm-trend-badge hm-trend-bad">'+txt+'</span>'
    +'</div>';
}

// 🔴 Πελάτισσες με σημάδι RED-S από τον κύκλο (getRedsFlags, js/app-part5.js): «Απών» πάντα,
// «Ακανόνιστος» μόνο μαζί με στόχο απώλειας — 2026-10-15.
function homeRedsAlerts(){
  if(typeof getRedsFlags!=='function') return [];
  return clients.filter(function(c){return !c.deleted && !c.archived && getRedsFlags(c).length;});
}
function homeRedsRow(c){
  var gd=(typeof clientGoalDelta==='function')?clientGoalDelta(c):0;
  var txt=(c.menstrualCycle==='absent'?'Απών κύκλος':'Ακανόνιστος κύκλος')+(gd<0?' · έλλειμμα '+gd+' kcal':'');
  return '<div class="hm-row" onclick="selectClient(\''+c.id+'\')">'
    +'<div class="hm-avatar hm-avatar-red">'+initials(c.name)+'</div>'
    +'<span class="hm-row-name">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +'<span class="hm-trend-badge hm-trend-bad">'+txt+'</span>'
    +'</div>';
}

// Πελάτες με δημοσιευμένο σύνδεσμο portal που δείχνει πλέον ξεπερασμένο πλάνο.
function homeStaleLinks(){
  var _lcQuiet=(typeof lcQuietMap==='function')?lcQuietMap():{};
  return clients.filter(function(c){return !c.deleted && !c.archived && !_lcQuiet[c.id] && !attnQuiet(c) && window.Cloud && window.Cloud.isStale && window.Cloud.isStale(c);});   // ίδια «ησυχία» με Διατροφές (attnQuiet)
}

function fmtDateLocal(d){
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
}
// Πελάτες που καταχώρησαν μέτρηση σήμερα (τοπική ημερομηνία).
function homeMeasuredToday(){
  var today=fmtDateLocal(new Date());
  return clients.filter(function(c){return !c.deleted && !c.archived;})
    .filter(function(c){
      var wl=c.weightLog||[];
      return wl.length && wl[wl.length-1].date===today;
    });
}

// Πελάτες με πρόσφατο check-in στο portal, ταξινομημένοι με το πιο πρόσφατο πρώτα.
// Κάθε εγγραφή κουβαλάει και το σκορ εβδομάδας (ίδιος υπολογισμός με το πάνελ "📲 Πρόοδος
// πελάτη" στο Ραντεβού) + σημαίες hasNote/hasFeedback, ώστε η κάρτα της Αρχικής να δείχνει
// με μια ματιά αν υπάρχει κάτι να διαβάσεις, χωρίς να ανοίξεις τον πελάτη.
function homePortalActivity(){
  if(!window.Cloud || !window.Cloud.checkinsFor) return [];
  var wkStart=ckWeekDates(0)[0];
  return clients.filter(function(c){return !c.deleted && !c.archived && c.shareToken;})
    .map(function(c){
      var rows=window.Cloud.checkinsFor(c);
      var byDate=rows.length?ckRowsByDate(rows):{};
      var score=rows.length?ckWeekScore(byDate,0):null;
      var prevScore=rows.length?ckWeekScore(byDate,-1):null;
      var pillars=rows.length?ckPillarStats(ckWeekDates(0).map(function(k){return byDate[k];}).filter(Boolean)):null;
      var hasNote=(typeof clientHasNewClientNote==='function') && clientHasNewClientNote(c);
      var pfLatest=(window.Cloud.planFeedbackFor?window.Cloud.planFeedbackFor(c)[0]:null);
      var hasFeedback=!!(pfLatest && pfLatest.week_start===wkStart);
      return {c:c, rows:rows, gap:ckDaysSinceLast(rows), score:score, prevScore:prevScore, pillars:pillars, hasNote:hasNote, hasFeedback:hasFeedback};
    })
    .filter(function(x){return x.rows.length && isFinite(x.gap);})
    .sort(function(a,b){return a.gap-b.gap;});
}
// Χρωματιστό chip σκορ εβδομάδας (ίδιες ζώνες με pctStatusColor: ≥66 καλό, 33-65 μέτριο, <33 κακό).
// Στο hover ανοίγει tooltip με ανάλυση ανά πυλώνα (ckPillarStats: γεύματα/νερό/συμπληρώματα).
function homeActivityScoreChipHtml(score,pillars){
  if(score==null) return '';
  var band=score>=66?'good':(score>=33?'warn':'bad');
  return '<span class="hm-act-score hm-act-score-'+band+'" title="Σκορ τήρησης αυτής της εβδομάδας — hover για ανάλυση">'
    +score+'%'+homeActivityPillarsHtml(pillars)+'</span>';
}
// Tooltip περιεχόμενο: μία στήλη ανά πυλώνα με δεδομένα (ημέρες που τηρήθηκε πλήρως / ημέρες με
// καταγραφή). Ο πιο αδύναμος πυλώνας (<60%) βάφεται κόκκινος ώστε να ξεχωρίζει με μια ματιά ΤΙ χάνει.
function homeActivityPillarsHtml(ps){
  if(!ps || !ps.anyData) return '';
  var parts=[];
  function seg(icon,done,tot,sum){
    if(!tot) return;
    var fr=(sum==null?done:sum)/tot;   // sum = αναλογικό (νερό) → δείχνει % αντί για μέρες
    var cls=fr<0.6?' class="hm-pill-lo"':'';
    parts.push('<span'+cls+'>'+icon+' '+(sum==null?done+'/'+tot:Math.round(fr*100)+'%')+'</span>');
  }
  seg('🍽',ps.dietDone,ps.dietTot);
  seg('💧',ps.watDone,ps.watTot,ps.watSum);
  seg('💊',ps.supDone,ps.supTot);
  return parts.length?'<span class="hm-pillars">'+parts.join(' · ')+'</span>':'';
}
// Βέλος τάσης vs προηγούμενη εβδομάδα — μόνο όταν η μεταβολή είναι ουσιαστική (CK_TREND_MIN_PP),
// αλλιώς η γραμμή γεμίζει θόρυβο από φυσιολογικές μικροδιακυμάνσεις.
function homeActivityTrendHtml(score,prev){
  if(score==null || prev==null) return '';
  var d=score-prev;
  if(d>=CK_TREND_MIN_PP) return '<span class="hm-act-trend hm-act-trend-up" title="από '+prev+'% την περασμένη εβδομάδα">▲</span>';
  if(d<=-CK_TREND_MIN_PP) return '<span class="hm-act-trend hm-act-trend-down" title="από '+prev+'% την περασμένη εβδομάδα">▼</span>';
  return '';
}
// Γραμμή της κάρτας "📱 Πρόσφατη δραστηριότητα": ίδιο look με homeRow (avatar/όνομα/sub) +
// σκορ % + 💬/⭐ σήματα, και κλικ που πάει ΚΑΤΕΥΘΕΙΑΝ στο tab "📝 Ραντεβού" (εκεί ζει το
// πλήρες πάνελ προόδου/σημειώσεων/feedback), όχι στη γενική καρτέλα του πελάτη.
function homeActivityRow(x,sub){
  var c=x.c;
  var sig='';
  if(x.hasNote) sig+='<span class="hm-act-sig" title="Νέα γραπτή σημείωση πελάτη">💬</span>';
  if(x.hasFeedback) sig+='<span class="hm-act-sig" title="Νέο εβδομαδιαίο feedback πλάνου">⭐</span>';
  return '<div class="hm-row" onclick="selectClient(\''+c.id+'\');swTab(TAB_APPOINTMENTS)">'
    +'<div class="hm-avatar hm-avatar-teal">'+initials(c.name)+'</div>'
    +'<span class="hm-row-name">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +sig
    +homeActivityScoreChipHtml(x.score,x.pillars)
    +homeActivityTrendHtml(x.score,x.prevScore)
    +'<span class="hm-act-goto">→ Παρακολούθηση</span>'
    +'<span class="hm-row-sub">'+sub+'</span>'
    +'</div>';
}

// Πελάτες που ΗΤΑΝ σταθερά ενεργοί στο portal (σκορ σε προηγούμενη εβδομάδα ή/και μεγάλο σερί) και
// έχουν σιωπήσει ≥ CHURN_SILENCE_DAYS ημέρες — early warning για πελάτη που "χάνεται" χωρίς να το πει.
// Ξεχωριστό, πιο αυστηρό σήμα από το tier-3 του homeClientsNeedingAttention (κατώφλι 2 ημ., χωρίς
// απαίτηση προηγούμενης συνέπειας): εδώ μπαίνει ΜΟΝΟ όποιος πραγματικά κατέγραφε τακτικά. skipIds =
// πελάτες που ήδη φαίνονται στη λίστα προσοχής (🚩/😕/💬) ώστε να μη διπλοεμφανίζονται.
function homeStoppedLogging(skipIds){
  if(!window.Cloud || typeof window.Cloud.checkinsFor!=='function') return [];
  var CHURN_SILENCE_DAYS=6;
  return clients.filter(function(c){return !c.deleted && !c.archived && c.shareToken;})
    .filter(function(c){return !(skipIds && skipIds[c.id]);})
    .map(function(c){
      var rows=window.Cloud.checkinsFor(c);
      if(!rows.length) return null;
      var byDate=ckRowsByDate(rows);
      var gap=ckDaysSinceLast(rows);
      if(!isFinite(gap) || gap<CHURN_SILENCE_DAYS) return null;
      var prev1=ckWeekScore(byDate,-1), prev2=ckWeekScore(byDate,-2);
      var wasConsistent=(rows.length>=6) && (prev1!=null || prev2!=null);
      if(!wasConsistent) return null;
      return {c:c, gap:gap, hadScore:(prev1!=null?prev1:prev2),
        run:homeRunEndingAt(byDate, rows[rows.length-1].date)};
    })
    .filter(Boolean)
    .sort(function(a,b){return b.gap-a.gap;});
}
// Μήκος σερί "καλών" ημερών (ckIsGoodDay, Dietologist.html) που ΤΕΛΕΙΩΝΕΙ στο endKey — όπως το
// ckStreak, απλώς αγκυρωμένο σε συγκεκριμένη ημερομηνία αντί για το σήμερα.
function homeRunEndingAt(byDate,endKey){
  var n=0, d=new Date(endKey+'T00:00:00'), guard=0;
  while(ckIsGoodDay(byDate[ckDayKey(d)])){ n++; d.setDate(d.getDate()-1); if(++guard>400) break; }
  return n;
}
function homeStoppedLoggingRow(x){
  var c=x.c;
  var had=x.hadScore!=null
    ? '<span class="hm-churn-had" title="Σκορ εβδομάδας πριν σταματήσει">ήταν '+x.hadScore+'%</span>' : '';
  var runTxt=x.run>=3?' · έχασε 🔥 '+x.run:'';
  return '<div class="hm-row" onclick="selectClient(\''+c.id+'\');swTab(TAB_APPOINTMENTS)">'
    +'<div class="hm-avatar hm-avatar-teal">'+initials(c.name)+'</div>'
    +'<span class="hm-row-name">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +had
    +'<span class="hm-row-sub"><span class="hm-churn-sub">σιωπή '+x.gap+' ημέρες</span>'+runTxt+'</span>'
    +'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();sendActivityNudge(\''+c.id+'\')">🔔 Υπενθύμιση</button>'
    +'</div>';
}

// Bottom-3: ενεργοί πελάτες με πλάνο ΚΑΙ πρόσφατο check-in (<=FRESH_DAYS) που έχουν το χαμηλότερο
// σκορ εβδομάδας (<LOW_MAX). Διαφορετικό από το homeStoppedLogging: αυτοί ΚΑΤΑΓΡΑΦΟΥΝ, απλά δεν
// τηρούν το πλάνο -> nudge ή απλούστερο πλάνο. Το «χαμηλό σκορ» δεν είναι σήμα στο
// homeClientsNeedingAttention, οπότε χωρίς αυτή την κάρτα περνάει απαρατήρητο. skipIds ίδια λογική.
function homeLowAdherence(skipIds){
  if(!window.Cloud || typeof window.Cloud.checkinsFor!=='function') return [];
  var LOW_MAX=45, FRESH_DAYS=3;
  return clients.filter(function(c){return !c.deleted && !c.archived && c.shareToken;})
    .filter(function(c){return !(skipIds && skipIds[c.id]);})
    .filter(function(c){return clientHasPlan(c);})
    .map(function(c){
      var rows=window.Cloud.checkinsFor(c);
      if(!rows.length) return null;
      var byDate=ckRowsByDate(rows);
      var gap=ckDaysSinceLast(rows), score=ckWeekScore(byDate,0);
      if(score==null || !isFinite(gap) || gap>FRESH_DAYS || score>=LOW_MAX) return null;
      return {c:c, score:score, gap:gap};
    })
    .filter(Boolean)
    .sort(function(a,b){return a.score-b.score;})
    .slice(0,3);
}
function homeLowAdherenceRow(x){
  var c=x.c;
  var band=x.score>=33?'warn':'bad';
  var sub=x.gap===0?'check-in σήμερα':(x.gap===1?'check-in χθες':'check-in πριν '+x.gap+' μέρες');
  return '<div class="hm-row" onclick="selectClient(\''+c.id+'\');swTab(TAB_APPOINTMENTS)">'
    +'<div class="hm-avatar hm-avatar-teal">'+initials(c.name)+'</div>'
    +'<span class="hm-row-name">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +'<span class="hm-act-score hm-act-score-'+band+'" title="Σκορ τήρησης αυτής της εβδομάδας">'+x.score+'%</span>'
    +'<span class="hm-row-sub">'+sub+'</span>'
    +'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();sendActivityNudge(\''+c.id+'\')">🔔 Υπενθύμιση</button>'
    +'</div>';
}

// «🌱 Πρώτη εβδομάδα» — πελάτες με πλάνο < FIRSTWEEK_DAYS ημερών που ΕΧΟΥΝ αρχίσει check-in (soft-touch,
// ίδιο ύφος με 🎂/🥳: χωρίς κουμπί ενέργειας). Μηδέν check-in -> πάει ήδη στο «χρειάζονται προσοχή»,
// δεν το διπλώνουμε εδώ. Μετράμε μόνο check-in ΑΠΟ τη δημοσίευση του πλάνου (c.planGeneratedAt).
function homeFirstWeek(){
  if(!window.Cloud || typeof window.Cloud.checkinsFor!=='function') return [];
  var FIRSTWEEK_DAYS=10, now=Date.now();
  return clients.filter(function(c){return !c.deleted && !c.archived && c.shareToken && c.planGeneratedAt;})
    .map(function(c){
      var ageD=Math.floor((now-c.planGeneratedAt)/86400000);
      if(ageD<0 || ageD>=FIRSTWEEK_DAYS) return null;
      var rows=window.Cloud.checkinsFor(c);
      if(!rows.length) return null;
      var since=ckDayKey(new Date(c.planGeneratedAt));
      var n=rows.filter(function(r){return r.date>=since;}).length;
      return n?{c:c, ageD:ageD, n:n}:null;
    })
    .filter(Boolean)
    .sort(function(a,b){return a.ageD-b.ageD;});
}
function homeFirstWeekRow(x){
  var ageTxt=x.ageD===0?'σήμερα':(x.ageD===1?'χθες':'πριν '+x.ageD+' μέρες');
  return homeRow(x.c, 'πλάνο '+ageTxt+' · '+x.n+' check-in ✓', 'teal');
}

// Τήρηση ανά ημέρα εβδομάδας (Δε–Κυ), όλοι οι πελάτες με σύνδεσμο, τις 4 τελευταίες εβδομάδες
// (χωρίς σήμερα — η μέρα δεν έχει κλείσει). Ανά weekday δύο ΞΕΧΩΡΙΣΤΑ νούμερα, γιατί είναι
// διαφορετικά προβλήματα με διαφορετική λύση:
//   log = % πελατών που έκαναν check-in εκείνη τη μέρα (χαμηλό -> υπενθύμιση)
//   adh = μέσο ckOverallScore ΑΠΟ ΟΣΟΥΣ κατέγραψαν (χαμηλό -> αλλαγή πλάνου)
// Ένας πελάτης «μετράει» για μια μέρα από την αρχή του (νωρίτερο από planGeneratedAt / 1ο check-in)
// και μετά — αλλιώς ένας νέος πελάτης θα έριχνε το «κατέγραψαν» για μέρες που δεν είχε καν πλάνο.
// trend = τήρηση των 2 τελευταίων εβδ. vs των 2 προηγούμενων (μόνο αν ≥ CK_TREND_MIN_PP μονάδες).
function homeWeekdayHeatmap(){
  if(!window.Cloud || typeof window.Cloud.checkinsFor!=='function') return null;
  var DAY=86400000;
  var wk0=new Date(ckWeekDates(0)[0]+'T00:00:00');
  var start=new Date(wk0.getTime()-21*DAY);
  var today=new Date(); today.setHours(0,0,0,0);
  var days=[];   // όλες οι μέρες του παραθύρου ως χθες
  for(var d=new Date(start); d<today; d=new Date(d.getTime()+DAY)) days.push(ckDayKey(d));
  if(!days.length) return null;
  var midKey=ckDayKey(new Date(wk0.getTime()-7*DAY)); // αρχή των «2 τελευταίων εβδομάδων»
  var mk=function(){return [0,0,0,0,0,0,0];};
  var elig=mk(), logged=mk(), sum=mk(), occ=mk(), sumA=mk(), cntA=mk(), sumB=mk(), cntB=mk();
  var wdOf=function(k){var js=new Date(k+'T00:00:00').getDay(); return js===0?6:js-1;};
  days.forEach(function(k){ occ[wdOf(k)]++; });
  clients.filter(function(c){return !c.deleted && !c.archived && c.shareToken;}).forEach(function(c){
    var rows=window.Cloud.checkinsFor(c);
    var firstKey=null;
    if(c.planGeneratedAt) firstKey=ckDayKey(new Date(c.planGeneratedAt));
    if(rows.length && rows[0].date && (!firstKey || rows[0].date<firstKey)) firstKey=rows[0].date;
    if(!firstKey) return;
    var byDate=ckRowsByDate(rows);
    days.forEach(function(k){
      if(k<firstKey) return;
      var wd=wdOf(k); elig[wd]++;
      var r=byDate[k]; if(!r) return;
      var st=ckPillarStats([r]); if(!st.anyData) return;
      var sc=ckOverallScore(st); if(sc==null) return;
      logged[wd]++; sum[wd]+=sc;
      if(k>=midKey){sumB[wd]+=sc;cntB[wd]++;} else {sumA[wd]+=sc;cntA[wd]++;}
    });
  });
  if(!logged.some(function(n){return n>0;})) return null;
  return [0,1,2,3,4,5,6].map(function(i){
    var trend=null;
    if(cntA[i]>=3 && cntB[i]>=3){
      var dlt=Math.round(sumB[i]/cntB[i]-sumA[i]/cntA[i]);
      if(Math.abs(dlt)>=CK_TREND_MIN_PP) trend=dlt;
    }
    return {
      log: elig[i]?Math.round(logged[i]/elig[i]*100):null,
      adh: logged[i]?Math.round(sum[i]/logged[i]):null,
      avgLogged: occ[i]?Math.round(logged[i]/occ[i]):0,
      avgElig: occ[i]?Math.round(elig[i]/occ[i]):0,
      trend: trend
    };
  });
}
// Χρώμα ΣΧΕΤΙΚΟ μέσα στη γραμμή: η χειρότερη μέρα πιο έντονη, η καλύτερη πιο ανοιχτή — αλλιώς όταν
// όλες οι μέρες είναι στη «χαμηλή» ζώνη βγαίνουν ίδιο χρώμα και δεν ξεχωρίζει τίποτα.
function homeWeekdayRelShade(v,arr,ramp){
  if(v==null) return 'background:var(--panel-bg);color:#888';
  var vs=arr.filter(function(x){return x!=null;});
  var mn=Math.min.apply(null,vs), mx=Math.max.apply(null,vs);
  var t=mx===mn?0:(mx-v)/(mx-mn);
  return 'background:'+(t>0.66?ramp[2]:t>0.33?ramp[1]:ramp[0])+';color:'+ramp[3];
}
function homeWeekdayHeatmapHtml(vals){
  if(!vals) return '';
  var names=['Δε','Τρ','Τε','Πε','Πα','Σα','Κυ'];
  var BLUE=['#E6F1FB','#B5D4F4','#85B7EB','#0C447C'], TEAL=['#E1F5EE','#9FE1CB','#5DCAA5','#085041'];
  var logs=vals.map(function(v){return v.log;}), adhs=vals.map(function(v){return v.adh;});
  var cell=function(v,arr,ramp,tip){
    return '<div title="'+tip+'" style="flex:1;text-align:center;font-size:12px;font-weight:700;padding:5px 0;border-radius:6px;'
      +homeWeekdayRelShade(v,arr,ramp)+'">'+(v==null?'—':v+'%')+'</div>';
  };
  var lbl=function(t){return '<div style="width:74px;flex:none;font-size:12px;color:#888;align-self:center">'+t+'</div>';};
  var row=function(inner){return '<div style="display:flex;gap:5px;margin-top:4px">'+inner+'</div>';};
  var head=lbl('')+names.map(function(n){return '<div style="flex:1;text-align:center;font-size:12px;color:#888">'+n+'</div>';}).join('');
  var logRow=lbl('Κατέγραψαν')+vals.map(function(v,i){
    return cell(v.log,logs,BLUE,names[i]+': έκαναν check-in κατά μ.ό. '+v.avgLogged+' από '+v.avgElig+' πελάτες');
  }).join('');
  var adhRow=lbl('Τήρησαν')+vals.map(function(v,i){
    return cell(v.adh,adhs,TEAL,names[i]+': μέση τήρηση στόχων από όσους κατέγραψαν');
  }).join('');
  var nRow=lbl('Πλήθος · τάση')+vals.map(function(v){
    var t='';
    if(v.trend!=null) t=' <span style="color:'+(v.trend>0?'#3B6D11':'#A32D2D')+'">'+(v.trend>0?'▲':'▼')+Math.abs(v.trend)+'</span>';
    return '<div style="flex:1;text-align:center;font-size:12px;color:#888;white-space:nowrap">'+v.avgLogged+'/'+v.avgElig+t+'</div>';
  }).join('');
  return '<div class="hm-card hm-card-info"><div class="hm-card-title">🗓 Τήρηση ανά ημέρα (4 εβδ.)</div>'
    +row(head)+row(logRow)+row(adhRow)+row(nRow)
    +'<div style="font-size:12px;color:#888;margin-top:6px;line-height:1.4">'
    +'<b>Κατέγραψαν</b> = % πελατών με check-in εκείνη τη μέρα · <b>Τήρησαν</b> = μέση τήρηση από όσους κατέγραψαν · '
    +'πλήθος = μ.ό. ανά εβδομάδα · ▲▼ = τελευταίες 2 εβδ. vs προηγούμενες 2 · πιο έντονο χρώμα = χειρότερη μέρα</div></div>';
}

// Ίδιο day-of-week gate με την ⭐ κάρτα feedback στο plan.html (Παρ/Σαβ/Κυρ) — δεν έχει νόημα να
// ζητάμε υπενθύμιση feedback τις μέρες που ο πελάτης δεν βλέπει καν τη φόρμα.
function isFeedbackReminderWindow(){
  var weekDates=ckWeekDates(0);
  return weekDates.indexOf(ckDayKey(new Date()))>=4;
}
// Πελάτες με δημοσιευμένο portal που δεν έχουν στείλει feedback για την ΤΡΕΧΟΥΣΑ εβδομάδα ακόμα.
// Πηγή αλήθειας: τα πραγματικά plan_feedback rows από το cloud (window.Cloud.planFeedbackFor),
// όχι κάποιο τοπικό sync-state του πελάτη — αν η γραμμή υπάρχει εκεί, μετράει ως σταλμένη.
function homeClientsNeedingFeedbackReminder(){
  if(!isFeedbackReminderWindow()) return [];
  var weekStart=ckWeekDates(0)[0];
  if(!window.Cloud || typeof window.Cloud.planFeedbackFor!=='function') return [];
  var _lcQuiet=(typeof lcQuietMap==='function')?lcQuietMap():{};
  return clients.filter(function(c){return !c.deleted && !c.archived && c.shareToken && !_lcQuiet[c.id];})
    .filter(function(c){
      var latest=window.Cloud.planFeedbackFor(c)[0];
      return !(latest && latest.week_start===weekStart);
    });
}
// Ανοίγει WhatsApp (ή email αν δεν υπάρχει τηλέφωνο) με έτοιμο μήνυμα προς τον ΗΔΗ υπάρχοντα
// σύνδεσμο portal — δεν ξαναδημοσιεύει το πλάνο (ο πελάτης έχει ήδη ενεργό link), απλά ζητάει feedback.
function sendFeedbackReminder(clientId){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c || !c.shareToken) return;
  var base=(window.Cloud&&window.Cloud.PORTAL_BASE)||'https://feedyourhealth.github.io/plan.html';
  var url=base+'?t='+c.shareToken;
  var fname=(c.name||'').split(' ')[0];
  var d=clientMsgDict(c);
  var msg=d.fbReminder(fname,url);
  var phone=normalizePhoneIntl(c.phone);
  var sent=false;
  if(phone){
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank','noopener');
    sent=true;
  } else if(c.email){
    location.href='mailto:'+encodeURIComponent(c.email).replace(/%40/g,'@')+'?subject='+encodeURIComponent(d.fbReminderSubj)+'&body='+encodeURIComponent(msg);
    sent=true;
  } else {
    showErrorToast('Δεν υπάρχει τηλέφωνο ή email για τον/την '+(c.name||'πελάτη')+'.');
  }
  // 2026-08-14: καταγράφουμε ΠΟΤΕ στάλθηκε η τελευταία υπενθύμιση (c.lastReminderSent, cloud-synced
  // σαν κάθε άλλο πεδίο πελάτη) ώστε το digest να δείχνει "υπενθ. πριν Χ" αντί να ξαναφωνάζει το
  // ίδιο μήνυμα σε κάθε άνοιγμα της καρτέλας, ό,τι κι αν έχει ήδη γίνει.
  if(sent){
    c.lastReminderSent=new Date().toISOString();
    save();
    var s3b=document.getElementById('s3b');
    if(s3b && typeof getC==='function' && typeof buildAppointmentsHtml==='function'){
      var cur=getC(); if(cur && cur.id===c.id) s3b.innerHTML=buildAppointmentsHtml(cur);if(typeof ovRefresh==='function')ovRefresh();
    }
  }
}

// Μεταβολή βάρους αυτής της εβδομάδας για το ανακεφαλαιωτικό μήνυμα: τελευταία μέτρηση έναντι
// της πιο πρόσφατης μέτρησης πριν από 7+ ημέρες (όχι απλά "πρώτη vs τελευταία αυτής της εβδομάδας"
// — έτσι ο πελάτης βλέπει πραγματική εβδομαδιαία τάση ακόμα κι αν μετριέται σπάνια).
function weeklyWeightDeltaText(c){
  var wl=(c.weightLog||[]).slice().sort(function(a,b){return a.date<b.date?-1:(a.date>b.date?1:0);});
  if(wl.length<2) return null;
  var last=wl[wl.length-1];
  var cutoff=new Date(last.date+'T00:00:00'); cutoff.setDate(cutoff.getDate()-7);
  var cutoffKey=fmtDateLocal(cutoff);
  var base=null;
  for(var i=wl.length-2;i>=0;i--){ if(wl[i].date<=cutoffKey){ base=wl[i]; break; } }
  if(!base) base=wl[0];
  if(base===last) return null;
  var d=Math.round((last.weight-base.weight)*10)/10;
  if(d===0) return null;
  return (d<0?'−':'+')+Math.abs(d).toString().replace('.',',')+'kg';
}
// Πραγματικό ανακεφαλαιωτικό κείμενο εβδομάδας — σκορ/σερί από τα ίδια ckWeekScore/ckStreak που
// υπολογίζουν το πλακίδιο "Χρειάζονται παρακολούθηση" (ίδια πηγή αλήθειας, τα cloud checkins),
// όχι νέα λογική. null αν δεν υπάρχει ΤΙΠΟΤΑ ακόμα να πούμε (νέος πελάτης, καμία δραστηριότητα).
function buildWeeklyRecapText(c){
  if(!window.Cloud || !window.Cloud.checkinsFor) return null;
  var rows=window.Cloud.checkinsFor(c);
  var byDate=ckRowsByDate(rows);
  var score=ckWeekScore(byDate,0);
  var streak=ckStreak(byDate);
  var wDelta=weeklyWeightDeltaText(c);
  var fname=(c.name||'').split(' ')[0];
  var d=clientMsgDict(c);
  var parts=[];
  if(score!=null) parts.push(d.recapAdherence(score));
  if(wDelta) parts.push(d.recapWeight(wDelta));
  if(streak>0) parts.push(d.recapStreak(streak));
  if(!parts.length) return null;
  return d.recap(fname,parts.join(', '));
}
// Στέλνει το πραγματικό ανακεφαλαιωτικό (σκορ/βάρος/σερί) ΣΤΟΝ πελάτη — το αντίστροφο του κουμπιού
// «Κοινοποίησε την πρόοδό σου» στο plan.html, που ο πελάτης πρέπει ο ίδιος να το πατήσει και να
// το μοιραστεί. Εδώ το κείμενο είναι ήδη έτοιμο με πραγματικούς αριθμούς — ένα κλικ του διαιτολόγου.
function sendWeeklyRecap(clientId){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c || !c.shareToken) return;
  var msg=buildWeeklyRecapText(c);
  if(!msg){ showErrorToast('Δεν υπάρχουν ακόμα δεδομένα προόδου για '+(c.name||'τον/την πελάτη')+'.'); return; }
  var phone=normalizePhoneIntl(c.phone);
  if(phone){
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank','noopener');
  } else if(c.email){
    location.href='mailto:'+encodeURIComponent(c.email).replace(/%40/g,'@')+'?subject='+encodeURIComponent(clientMsgDict(c).recapSubj)+'&body='+encodeURIComponent(msg);
  } else {
    showErrorToast('Δεν υπάρχει τηλέφωνο ή email για τον/την '+(c.name||'πελάτη')+'.');
    return;
  }
  markDietologistContacted(c);
  save();
}
// Ίδιο μοτίβο με sendFeedbackReminder, αλλά για πελάτες που δεν έχουν κάνει ΚΑΝΕΝΑ check-in στο
// portal εδώ και μέρες (tier 3 στο homeClientsNeedingAttention) — διαφορετικό μήνυμα, ρωτάει αν
// όλα καλά αντί να ζητάει feedback για πλάνο που ίσως δεν έχει καν ανοίξει.
function sendActivityNudge(clientId){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c || !c.shareToken) return;
  var base=(window.Cloud&&window.Cloud.PORTAL_BASE)||'https://feedyourhealth.github.io/plan.html';
  // &go=today: το plan.html κάνει scroll κατευθείαν στα «Σημερινά γεύματα» (βλ. applyDeepLink εκεί).
  var url=base+'?t='+c.shareToken+'&go=today';
  var fname=(c.name||'').split(' ')[0];
  var d=clientMsgDict(c);
  // Ημέρες σιωπής → «εδώ και N μέρες» στο μήνυμα· χωρίς check-in ακόμα (ή αν αποτύχει) η γενική διατύπωση.
  var gap=null;
  try{
    var rows=(window.Cloud && typeof window.Cloud.checkinsFor==='function')?window.Cloud.checkinsFor(c):[];
    if(rows.length) gap=ckDaysSinceLast(rows);
  }catch(e){}
  var msg=d.nudge(fname,url,gap);
  var phone=normalizePhoneIntl(c.phone);
  if(phone){
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank','noopener');
  } else if(c.email){
    location.href='mailto:'+encodeURIComponent(c.email).replace(/%40/g,'@')+'?subject='+encodeURIComponent(d.nudgeSubj)+'&body='+encodeURIComponent(msg);
  } else {
    showErrorToast('Δεν υπάρχει τηλέφωνο ή email για τον/την '+(c.name||'πελάτη')+'.');
    return;
  }
  markDietologistContacted(c);
  save();
}

// initials() moved to js/app-part1.js — it's called from renderSB() there, which can run
// (via an early auth-callback in app-part4.js) before this later-loading file exists yet.

// Ενοποιεί τα σήματα του homeClientsNeedingAttention() (tier -1/0/1 = χρειάζονται ενέργεια τώρα)
// και του homeStaleLinks() σε ένα "🔴 Χρειάζονται προσοχή", τα πιο ήπια σήματα (tier 2/3 = μέτρηση/
// check-in gap) σε "🟡 Μπαγιατεμένα", και όλους τους υπόλοιπους ενεργούς πελάτες σε "🟢 Εντάξει".
// Αυτή η λίστα (πλακίδια + γραμμές από κάτω) είναι ΤΟ σημείο για "χρειάζονται προσοχή" στην Αρχική —
// η παλιά ξεχωριστή ⚠️ κάρτα στο grid έδειχνε ακριβώς τους ίδιους πελάτες (union red+amber) και
// αφαιρέθηκε: επανέλαβε το ίδιο σήμα και ανακάτευε επείγον (tier ≤1) με μπαγιάτικο (tier 2/3) χωρίς
// διαχωρισμό, ενώ εδώ κόκκινο/κίτρινο είναι ήδη χωριστά πλακίδια με δικό τους μέτρημα.
function homeAttentionBuckets(attn, stale){
  attn=attn||homeClientsNeedingAttention();
  var red=[],amber=[],redIds={};
  // Ξεχωριστός φακός πάνω στα ίδια tier -1 στοιχεία (🚩/😕/💬) — επίτηδες μετράει ΚΑΙ εδώ ΚΑΙ στο
  // red bucket παρακάτω, ώστε το πλακίδιο "Νέα από πελάτες" να δείχνει μόνο ό,τι ήρθε από τον ίδιο
  // τον πελάτη, χωρίς να ανακατεύεται με "χωρίς πλάνο"/"μπαγιατεμένο" που είναι διαχειριστικά, όχι δραστηριότητα.
  var activity=attn.filter(function(x){return x.tier===-1;}).map(function(x){return {c:x.c,label:x.label,action:x.action};});
  // Κρατάμε το x.action (Δημιούργησε πλάνο / 🔔 Υπενθύμιση / ↩️ Απάντησε / 🔕 κ.λπ.) πάνω στη γραμμή —
  // η λίστα κάτω από τα πλακίδια είναι πλέον το μοναδικό σημείο για "χρειάζονται προσοχή", οπότε πρέπει
  // να μπορείς να ενεργήσεις από εκεί χωρίς να ανοίξεις τον πελάτη (πριν, μόνο η καταργημένη ⚠️ κάρτα τα είχε).
  attn.forEach(function(x){
    if(x.tier<=1){ if(!redIds[x.c.id]){redIds[x.c.id]=true;red.push({c:x.c,label:x.label,action:x.action});} }
    else { amber.push({c:x.c,label:x.label,action:x.action}); }
  });
  (stale||homeStaleLinks()).forEach(function(c){
    if(!redIds[c.id]){redIds[c.id]=true;red.push({c:c,label:'ο σύνδεσμος δείχνει παλιό πλάνο',
      action:'<button type="button" class="hm-action-btn" onclick="event.stopPropagation();homeQuickRepublish(\''+c.id+'\',this)">Ξαναδημοσίευσε</button>'});}
  });
  var amberIds={}; amber.forEach(function(x){amberIds[x.c.id]=true;});
  var _lcQuietG=(typeof lcQuietMap==='function')?lcQuietMap():{};   // σε παύση / προτεινόμενοι Πρώην δεν είναι «εντάξει»
  var green=clients.filter(function(c){return !c.deleted&&!c.archived&&!redIds[c.id]&&!amberIds[c.id]&&!_lcQuietG[c.id];})
    .map(function(c){return {c:c,label:'ενεργό πλάνο, όλα εντάξει'};});
  return {red:red,amber:amber,green:green,activity:activity};
}
var _homeBucketSel='red';
// Βήμα 6: όνομα + αιτία σε δύο γραμμές (hm-row-main) — διαβάζονται μαζί, χωρίς να κοιτάς δεξιά.
function homeBucketRow(x,accent){
  return '<div class="hm-row hm-row2" onclick="selectClient(\''+x.c.id+'\')">'
    +'<div class="hm-avatar hm-avatar-'+accent+'">'+initials(x.c.name)+'</div>'
    +'<div class="hm-row-main"><span class="hm-row-name">'+esc(x.c.name||'Νέος πελάτης')+'</span>'
    +'<span class="hm-row-sub">'+x.label+'</span></div>'
    +(x.action||'')
    +'</div>';
}
// Τίτλος + γραμμές του επιλεγμένου bucket. Ένας helper, δύο κλήσεις (αρχικό render + κάθε αλλαγή
// πλακιδίου) ώστε ο τίτλος να μη χάνεται στο re-render και να μη διπλογράφεται σε δύο σημεία.
var HM_BUCKET_TITLES={
  red:'🔴 Χρειάζονται προσοχή τώρα',
  amber:'🟡 Μπαγιάτικα / χωρίς πρόσφατη μέτρηση',
  green:'🟢 Ενεργοί πελάτες — όλα εντάξει',
  activity:'💬 Νέα από πελάτες'
};
function homeBucketListInnerHtml(buckets){
  buckets=buckets||homeAttentionBuckets();
  var accent=_homeBucketSel==='red'?'red':(_homeBucketSel==='amber'?'amber':'teal');
  var items=buckets[_homeBucketSel]||[];
  var head='<div class="hm-card-title">'+(HM_BUCKET_TITLES[_homeBucketSel]||'')
    +' <span style="font-weight:400;font-size:12px;color:var(--text-muted)">('+items.length+')</span></div>';
  return head+(items.length
    ? items.map(function(x){return homeBucketRow(x,accent);}).join('')
    : '<div class="hm-empty">Κανένας πελάτης σε αυτή την κατηγορία 👍</div>');
}
function homeRenderBucketList(){
  var el=document.getElementById('hm-bucket-list');
  if(!el) return;
  el.innerHTML=homeBucketListInnerHtml();
}
function homeSelectBucket(color){
  _homeBucketSel=color;
  document.querySelectorAll('.hm-tile').forEach(function(t){t.classList.remove('sel');});
  var el=document.getElementById('hm-tile-'+color);
  if(el) el.classList.add('sel');
  homeRenderBucketList();
}

// Ραντεβού με "Ενέργεια για το πλάνο" (νέο/προσαρμογή/μόνο μέτρηση, βλ. APPT_PLAN_ACTIONS στο app-part2.js)
// που δεν έχουν σημανθεί ακόμα ως έγιναν — δίνει στην Αρχική ένα σαφές to-do "τι πλάνο έχω να ετοιμάσω, για ποιον".
// "Ίδιο πλάνο" εξαιρείται σκόπιμα, δεν χρειάζεται καμία ενέργεια.
// excludeIds: πελάτες που ήδη εμφανίζονται στο "⚠️ Χρειάζονται προσοχή" (π.χ. χωρίς πλάνο, σημειωμένοι,
// χαμηλή ικανοποίηση) — δεν έχει νόημα να τους ξαναδείξουμε εδώ, η ενέργεια είναι ήδη σαφής από εκείνο το card.
function homePendingPlanActions(excludeIds){
  var out=[];
  clients.filter(function(c){return !c.deleted && !c.archived && !(excludeIds&&excludeIds[c.id]);}).forEach(function(c){
    (c.appointments||[]).forEach(function(a,idx){
      if(a.planAction && a.planAction!=='same' && !a.planActionDone) out.push({c:c,idx:idx,appt:a});
    });
  });
  out.sort(function(a,b){ return new Date(b.appt.date)-new Date(a.appt.date); });
  return out;
}
function homePendingPlanActionRow(x){
  var m=(typeof apptPlanActionMeta==='function')?apptPlanActionMeta(x.appt.planAction):null;
  var badge=m?'<span class="hm-plan-action-badge" style="--pa-color:'+m.color+'">'+m.icon+' '+esc(m.label)+'</span>':'';
  var days=Math.floor((Date.now()-new Date(x.appt.date))/86400000);
  var sub=days<=0?'ραντεβού σήμερα':(days===1?'ραντεβού χθες':'ραντεβού πριν '+days+' ημέρες');
  return '<div class="hm-row" onclick="selectClient(\''+x.c.id+'\')">'
    +'<div class="hm-avatar hm-avatar-teal">'+initials(x.c.name)+'</div>'
    +'<span class="hm-row-name">'+esc(x.c.name||'Νέος πελάτης')+'</span>'
    +'<span class="hm-row-sub">'+sub+'</span>'
    +badge
    +'<button type="button" class="hm-action-btn" style="background:#F1EFE8;color:#5F5E5A" onclick="event.stopPropagation();homeResolvePlanAction(\''+x.c.id+'\','+x.idx+')" title="Έγινε — αφαίρεση από τη λίστα">✓</button>'
    +'</div>';
}
// Σημαίνει μια εκκρεμότητα πλάνου ως ολοκληρωμένη· δεν αλλάζει το ίδιο το ραντεβού/ιστορικό, μόνο κρύβεται από τη λίστα.
function homeResolvePlanAction(clientId,apptIdx){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c || !c.appointments || !c.appointments[apptIdx]) return;
  c.appointments[apptIdx].planActionDone=true;
  save();
  renderHome();
}
// Ίδιο μοτίβο με homeResolvePlanAction — resolveAppointmentFlag (app-part2.js) υποθέτει επιλεγμένο
// πελάτη (getC()) και ανανεώνει το #s3b, που δεν υπάρχουν στην Αρχική· εδώ ψάχνουμε τον πελάτη με id
// και ανανεώνουμε ολόκληρη την Αρχική.
function homeResolveAppointmentFlag(clientId,apptIdx){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c || !c.appointments || !c.appointments[apptIdx]) return;
  c.appointments[apptIdx].flagged=false;
  save();
  renderHome();
}

// Ομαδοποίηση πελατών ανά c.group (βλ. getAllGroupNames, app-part1.js), με το ίδιο κόκκινο/κίτρινο/
// πράσινο σήμα του homeAttentionBuckets() ώστε να φαίνεται με μια ματιά ποια ομάδα χρειάζεται προσοχή —
// χρήσιμο όταν πολλαπλοί προπονητές/ομάδες μοιράζονται τον ίδιο λογαριασμό.
function homeGroupBreakdown(buckets){
  var groupNames=(typeof getAllGroupNames==='function')?getAllGroupNames():[];
  if(!groupNames.length) return [];
  var statusOf={};
  buckets.red.forEach(function(x){statusOf[x.c.id]='red';});
  buckets.amber.forEach(function(x){if(!statusOf[x.c.id])statusOf[x.c.id]='amber';});
  var out=groupNames.map(function(g){
    var members=clients.filter(function(c){return !c.deleted && !c.archived && c.group===g;});
    var red=0,amber=0;
    members.forEach(function(c){ if(statusOf[c.id]==='red')red++; else if(statusOf[c.id]==='amber')amber++; });
    return {name:g,total:members.length,red:red,amber:amber};
  });
  out.sort(function(a,b){ return b.red!==a.red?b.red-a.red:b.amber-a.amber; });
  return out;
}
function homeGroupChip(g){
  var accent=g.red>0?'red':(g.amber>0?'amber':'green');
  // Ίδιο μοτίβο διαφυγής μονού εισαγωγικού με app-part2.js (π.χ. :2818) — το group name είναι
  // ελεύθερο κείμενο από τον χρήστη, όχι id, άρα δεν είναι ασφαλές να μπει ωμό μέσα σε onclick="...".
  var gJs=g.name.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
  var sub=g.red>0?(g.red+' 🔴'):(g.amber>0?(g.amber+' 🟡'):'✓ όλα εντάξει');
  return '<span class="hm-group-chip hm-group-chip-'+accent+'" onclick="setClientFilter(\'group\',\''+gJs+'\');swTab(7)" title="Δες τους πελάτες της ομάδας '+esc(g.name)+'">🏷️ '+esc(g.name)+' · '+g.total+' · '+sub+'</span>';
}
function homeGroupsCardHtml(groups){
  if(!groups.length) return '';
  return '<div class="hm-card hm-card-info"><div class="hm-card-title">🏷️ Ανά ομάδα</div>'
    +'<div class="hm-group-chips">'+groups.map(homeGroupChip).join('')+'</div></div>';
}

// Μόνο οι πελάτες που ο διαιτολόγος έχει σημειώσει ⭐ (c.isMealTemplate, βλ. toggleMealTemplate
// στο app-part3.js) τροφοδοτούν την κοινή "βιβλιοθήκη γεύσης" — genPlan τη χρησιμοποιεί ως
// Priority 0, πριν τις έτοιμες συνταγές (βλ. [[dietologist-taste-library]]). Αν πολύ λίγοι είναι
// σημειωμένοι, όλοι οι υπόλοιποι παίρνουν πιο μηχανικά πλάνα χωρίς αυτό να φαίνεται πουθενά αλλού —
// αυτή η κάρτα το κάνει ορατό. Επιστρέφει null όταν η κάλυψη είναι ήδη αρκετή (δεν χρειάζεται νόημα).
var TASTE_LIBRARY_LOW_THRESHOLD=3;
function homeTasteLibraryStatus(){
  var active=clients.filter(function(c){return !c.deleted && !c.archived;});
  if(!active.length) return null;
  var starred=active.filter(function(c){return c.isMealTemplate;});
  if(starred.length>=TASTE_LIBRARY_LOW_THRESHOLD) return null;
  return {starred:starred.length, total:active.length};
}
function homeTasteLibraryCardHtml(status){
  if(!status) return '';
  return '<div class="hm-card hm-card-info"><div class="hm-card-title">🌟 Βιβλιοθήκη γεύσης</div>'
    +'<div class="hm-empty" style="font-style:normal">Μόνο '+status.starred+' από '+status.total+' πελάτες συνεισφέρουν ακόμα (⭐ στο πλάνο τους) — τα υπόλοιπα πλάνα βασίζονται περισσότερο σε έτοιμες συνταγές. Σημείωσε μερικά ακόμα καλά πλάνα με ⭐ για πιο ποικίλα αποτελέσματα σε όλους.</div></div>';
}

// Πελάτες που πλησιάζουν το όριο ανανέωσης πλάνου (βλ. dietsNeedsRenewal/PLAN_RENEWAL_DAYS πιο κάτω
// σε αυτό το αρχείο) αλλά δεν το έχουν περάσει ακόμα — ώστε ο διαιτολόγος να προλάβει να ετοιμάσει το
// επόμενο πλάνο πριν γίνει "μπαγιατεμένο" (tier 1 στο homeClientsNeedingAttention), όχι μόνο αφού συμβεί.
// Πελάτες ήδη σε tier 1 (πέρασαν το όριο) εξαιρούνται σκόπιμα — αυτοί εμφανίζονται ήδη στο κόκκινο.
var RENEWAL_WARNING_DAYS=5;
function homeApproachingRenewal(){
  var out=[];
  var _lcQuiet=(typeof lcQuietMap==='function')?lcQuietMap():{};
  clients.filter(function(c){return !c.deleted && !c.archived && !_lcQuiet[c.id];}).forEach(function(c){
    if(c.attentionSnoozeUntil && Date.now()<c.attentionSnoozeUntil) return;
    if(!planRenewalBaseMs(c) || !dietsHasPlan(c) || dietsNeedsRenewal(c)) return;
    var threshold=c.renewalDays>0?c.renewalDays:PLAN_RENEWAL_DAYS;
    var daysOld=planDaysSinceRenewal(c);
    var daysLeft=threshold-daysOld;
    if(daysLeft>0 && daysLeft<=RENEWAL_WARNING_DAYS) out.push({c:c,daysLeft:daysLeft});
  });
  out.sort(function(a,b){ return a.daysLeft-b.daysLeft; });
  return out;
}
function homeApproachingRenewalRow(x){
  var sub=x.daysLeft===1?'ανανέωση αύριο':'ανανέωση σε '+x.daysLeft+' ημέρες';
  return homeRow(x.c, sub, 'amber',
    '<button type="button" class="hm-action-btn" onclick="event.stopPropagation();homeOpenMeasure(\''+x.c.id+'\')" title="Ανοίγει τις Μετρήσεις: νέα μέτρηση → «Αποθήκευση & → Πλάνο» → «⚖️ Προσαρμογή & αποστολή»">📐 Μέτρηση &amp; πλάνο</button>'
    +'<button type="button" class="hm-more-btn" aria-haspopup="true" aria-label="Αργότερα / παύση" title="Αργότερα / παύση" onclick="event.stopPropagation();homeRowMenu(event,\''+x.c.id+'\',\'renewal\')">&#8943;</button>');
}

// Πάει στη σελίδα Πελάτες με καθαρά φίλτρα + μόνο το ζητούμενο status, ώστε ο αριθμός που έδειξε το
// στατιστικό στην Αρχική να ταιριάζει ακριβώς με ό,τι θα δει ο χρήστης μετά το κλικ — αντί να
// κληρονομήσει ένα τυχόν παλιό φίλτρο goal/sport/group/αναζήτησης που έχει μείνει ενεργό από πριν.
function homeGoToClients(status){
  _clientSearchTerm='';
  _clientFilterGoal='';
  _clientFilterSport='';
  _clientFilterGroup='';
  setClientFilter('status',status);
  swTab(7);
}

// Ενημερώνει το κόκκινο badge πάνω στο κουμπί "Αρχική" (sidebar + mobile bottom-nav) με το ίδιο
// νούμερο του κόκκινου tile της Αρχικής, ώστε η εκκρεμότητα να φαίνεται ακόμα κι όταν βρίσκεσαι
// σε άλλο tab. Καλείται από renderSB() (app-part1.js), που τρέχει μετά από σχεδόν κάθε ενέργεια.
function updateHomeNavBadge(){
  var n=0;
  try{ n=homeAttentionBuckets().red.length; }catch(e){ n=0; }
  ['home-nav-badge','home-nav-badge-mobile'].forEach(function(id){
    var el=document.getElementById(id);
    if(!el) return;
    el.textContent=n>99?'99+':String(n);
    el.style.display=n>0?'inline-block':'none';
  });
}

// Γενέθλια πελατών μέσα στις επόμενες BIRTHDAY_WINDOW_DAYS μέρες — καθαρά ενημερωτικό
// (όχι tier προσοχής/εκκρεμότητας σαν τα υπόλοιπα cards), γι' αυτό ζει στο κάτω μέρος του grid.
// Χρησιμοποιεί το ήδη υπάρχον c.birthDate (ISO "YYYY-MM-DD", ίδιο πεδίο με τη φόρμα πελάτη/ageAtDate).
var BIRTHDAY_WINDOW_DAYS=7;
function homeUpcomingBirthdays(){
  var out=[];
  var today=new Date(); today.setHours(0,0,0,0);
  clients.filter(function(c){return !c.deleted && !c.archived && c.birthDate;}).forEach(function(c){
    var b=new Date(c.birthDate);
    if(isNaN(b.getTime())) return;
    // Τα γενέθλια φέτος, ή του επόμενου χρόνου αν έχουν ήδη περάσει — ώστε το μέτρημα ημερών να
    // δουλεύει σωστά και όταν το παράθυρο τυλίγει γύρω από αλλαγή έτους (π.χ. σήμερα 28 Δεκ, γενέθλια 2 Ιαν).
    var next=new Date(today.getFullYear(), b.getMonth(), b.getDate());
    if(next<today) next=new Date(today.getFullYear()+1, b.getMonth(), b.getDate());
    var daysLeft=Math.round((next-today)/86400000);
    if(daysLeft<=BIRTHDAY_WINDOW_DAYS) out.push({c:c,daysLeft:daysLeft});
  });
  out.sort(function(a,b){ return a.daysLeft-b.daysLeft; });
  return out;
}
function homeBirthdayRow(x){ return homeGreetRow(x,'birthday'); }

// Ονομαστικές εορτές — δουλεύει αυτόματα, χωρίς καμία νέα καταχώρηση: βγάζει το μικρό όνομα από το
// ήδη υπάρχον c.name (πρώτη λέξη, ίδια σύμβαση "Όνομα Επώνυμο" με τη φόρμα πελάτη/initials()) και το
// κοιτάζει στο NAME_DAYS. Curated λίστα με τα πιο συνηθισμένα ελληνικά ονόματα — σκόπιμα ΔΕΝ είναι
// εξαντλητική· περιλαμβάνει μόνο ονόματα με σταθερή (όχι κινητή/πασχαλινή) γιορτή που ξέρουμε με
// σιγουριά, ώστε να μη δείξουμε ποτέ λάθος ημερομηνία. Εύκολα επεκτάσιμη με περισσότερα ονόματα.
// Τιμές: [μήνας 1-12, μέρα]. Κλειδιά: πεζά, χωρίς τόνους (βλ. normalizeGreekName).
var NAME_DAYS={
  // — Άνδρες —
  'γιωργος':[4,23],'γεωργιος':[4,23],
  'γιαννης':[1,7],'ιωαννης':[1,7],
  'κωνσταντινος':[5,21],'κωστας':[5,21],'ντινος':[5,21],
  'δημητρης':[10,26],'δημητριος':[10,26],'μητσος':[10,26],
  'νικος':[12,6],'νικολαος':[12,6],
  'χαραλαμπος':[2,10],'μπαμπης':[2,10],
  'παναγιωτης':[8,15],'τακης':[8,15],'πανος':[8,15],
  'αθανασιος':[1,18],'θανασης':[1,18],'νασος':[1,18],
  'ευαγγελος':[3,25],'βαγγελης':[3,25],
  'σπυριδων':[12,12],'σπυρος':[12,12],
  'στυλιανος':[11,26],'στελιος':[11,26],
  'στεφανος':[12,27],
  'βασιλειος':[1,1],'βασιλης':[1,1],'βασος':[1,1],
  'ανδρεας':[11,30],
  'θεοδωρος':[2,17],'θοδωρης':[2,17],
  'παυλος':[6,29],
  'πετρος':[6,29],
  'μιχαηλ':[11,8],'μιχαλης':[11,8],
  'εμμανουηλ':[12,25],'μανωλης':[12,25],
  'αλεξανδρος':[8,30],'αλεκος':[8,30],
  'αντωνιος':[1,17],'αντωνης':[1,17],
  'φωτιος':[2,6],'φωτης':[2,6],
  'γρηγοριος':[1,25],'γρηγορης':[1,25],
  'ηλιας':[7,20],
  'κυριακος':[7,7],
  'σαββας':[12,5],
  'φιλιππος':[11,14],
  'τιμοθεος':[1,22],
  'νεκταριος':[11,9],
  'παντελης':[7,27],'παντελεημων':[7,27],
  // — Γυναίκες —
  'μαρια':[8,15],'μαριαννα':[8,15],'μαρω':[8,15],
  'ελενη':[5,21],'λενα':[5,21],
  'αικατερινη':[11,25],'κατερινα':[11,25],'καιτη':[11,25],
  'ευαγγελια':[3,25],'βαγγελιω':[3,25],
  'δημητρα':[10,26],'μιμη':[10,26],
  'αννα':[12,9],
  'σοφια':[9,17],
  'ειρηνη':[5,5],
  'παρασκευη':[7,26],'βουλα':[7,26],
  'χριστινα':[7,24],
  'βασιλικη':[1,1],'βασω':[1,1],
  'γεωργια':[4,23],
  'κωνσταντινα':[5,21],'ντινα':[5,21],
  'αναστασια':[12,22],'τασια':[12,22],
  'ευφροσυνη':[9,25],'εφη':[9,25],
  'θεοδωρα':[9,11],
  'στυλιανη':[11,26],
  'δεσποινα':[11,21],
  'παναγιωτα':[8,15],'γιωτα':[8,15],
  'αγγελικη':[11,8],
  'θεοφανια':[1,6],'φανη':[1,6],
  'μαρινα':[7,17],
  'νεκταρια':[11,9],
  'ραφαελα':[6,9],
  'σταυρουλα':[9,14],
  'φωτεινη':[2,26],
  'ιωαννα':[1,7],'γιαννα':[1,7]
};
var NAMEDAY_WINDOW_DAYS=7;
function normalizeGreekName(s){
  if(!s) return '';
  var accentMap={'ά':'α','έ':'ε','ή':'η','ί':'ι','ό':'ο','ύ':'υ','ώ':'ω','ϊ':'ι','ΐ':'ι','ϋ':'υ','ΰ':'υ'};
  return s.toLowerCase().trim().split('').map(function(ch){ return accentMap[ch]||ch; }).join('');
}
function homeUpcomingNameDays(){
  var out=[];
  var today=new Date(); today.setHours(0,0,0,0);
  clients.filter(function(c){return !c.deleted && !c.archived && c.name;}).forEach(function(c){
    var firstName=normalizeGreekName(c.name.trim().split(/\s+/)[0]);
    var nd=NAME_DAYS[firstName];
    if(!nd) return;
    var next=new Date(today.getFullYear(), nd[0]-1, nd[1]);
    if(next<today) next=new Date(today.getFullYear()+1, nd[0]-1, nd[1]);
    var daysLeft=Math.round((next-today)/86400000);
    if(daysLeft<=NAMEDAY_WINDOW_DAYS) out.push({c:c,daysLeft:daysLeft});
  });
  out.sort(function(a,b){ return a.daysLeft-b.daysLeft; });
  return out;
}
function homeNameDayRow(x){ return homeGreetRow(x,'nameday'); }

// ── Ευχές γενεθλίων / ονομαστικής εορτής με ένα κλικ (2026-10-16) ──────────────────────────────
// Τη μέρα της γιορτής η γραμμή παίρνει 🟢 WhatsApp + 🟣 Viber με έτοιμη ευχή στη γλώσσα του πελάτη
// (CLIENT_MSG_DICTS.birthday/nameday, js/lib/helpers.js). Μετά την αποστολή καταγράφεται στο
// c.greetSent[kind] η ημερομηνία της γιορτής (cloud-synced σαν κάθε πεδίο πελάτη) → η γραμμή δείχνει
// «✅ στάλθηκε» και δεν ξαναζητάει ευχή μέχρι την επόμενη χρονιά. Οι μελλοντικές γραμμές (αύριο, σε N
// ημέρες) μένουν απλά ενημερωτικές — ευχή πριν τη μέρα θα ήταν παράξενη.
function homeGreetRow(x,kind){
  var c=x.c;
  if(x.daysLeft!==0) return homeRow(c, x.daysLeft===1?'αύριο':'σε '+x.daysLeft+' ημέρες', 'teal');
  var today=fmtDateLocal(new Date());
  if(c.greetSent && c.greetSent[kind]===today){
    return homeRow(c, '✅ στάλθηκε ευχή', 'teal',
      '<button type="button" class="hm-action-btn" style="background:transparent;color:var(--text-muted,#888)" title="Στείλε ξανά" onclick="'+greetOnclick(c,kind,'wa')+'">↻</button>');
  }
  var hasPhone=!!normalizePhoneIntl(c.phone);
  var dis=hasPhone?'':' disabled title="Δεν υπάρχει τηλέφωνο στην καρτέλα πελάτη" style="opacity:.45;cursor:not-allowed"';
  return homeRow(c, '🎉 σήμερα!', 'teal',
    '<button type="button" class="hm-action-btn" style="background:#e3f7ea;color:#128C4B"'+(hasPhone?' title="Ευχή μέσω WhatsApp"':'')+dis+' onclick="'+greetOnclick(c,kind,'wa')+'">🟢 WhatsApp</button>'
    +'<button type="button" class="hm-action-btn" style="background:#efe9fb;color:#5b3fb5"'+(hasPhone?' title="Αντιγράφει την ευχή και ανοίγει το Viber — κάνε επικόλληση (Ctrl+V)"':'')+dis+' onclick="'+greetOnclick(c,kind,'viber')+'">🟣 Viber</button>');
}
function greetOnclick(c,kind,channel){
  return 'event.stopPropagation();sendClientGreeting(&quot;'+c.id+'&quot;,&quot;'+kind+'&quot;,&quot;'+channel+'&quot;)';
}
// Κλητική μικρού ονόματος για τα ελληνικά μηνύματα (Σάββας→Σάββα, Γιάννης→Γιάννη, Νίκος→Νίκο,
// Στέφανος→Στέφανε). -ος: προπαροξύτονα → -ε, τα υπόλοιπα → -ο (καλύπτει τα συνηθισμένα ονόματα·
// ό,τι δεν τελειώνει σε -ας/-ης/-ος, π.χ. γυναικεία ονόματα, μένει ως έχει).
function greekVocative(name){
  if(!name) return name;
  if(/[αη]ς$/.test(name) || /[άή]ς$/.test(name)) return name.slice(0,-1);
  if(/ος$/.test(name)){
    // φωνηεντικές ομάδες από τον τόνο ως το τέλος (δίψηφα ως μία): 3+ = προπαροξύτονο
    var m=name.match(/[άέήίόύώΐΰ][^άέήίόύώΐΰ]*$/);
    if(!m) return name.slice(0,-2)+'ο';
    var groups=(m[0].match(/(ου|αι|ει|οι|αυ|ευ|[αεηιουωάέήίόύώΐΰϊϋ])/g)||[]).length;
    return name.slice(0,-2)+(groups>=3?'ε':'ο');
  }
  return name;
}
function sendClientGreeting(clientId,kind,channel){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c) return;
  var phone=normalizePhoneIntl(c.phone);
  if(!phone){ showErrorToast('Δεν υπάρχει τηλέφωνο για τον/την '+(c.name||'πελάτη')+'.'); return; }
  var fname=(c.name||'').trim().split(/\s+/)[0]||'';
  var lang=c.lang||'el';
  if(lang==='el') fname=greekVocative(fname);
  var d=clientMsgDict(c);
  var msg=d[kind](fname, c.sex==='F');
  if(channel==='viber'){
    var done=function(){ showSuccessToast('📋 Η ευχή αντιγράφηκε — κάνε επικόλληση (Ctrl+V) στο Viber'); };
    try{
      if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(msg).then(done,function(){});
      else { var ta=document.createElement('textarea'); ta.value=msg; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); done(); }
    }catch(e){}
    location.href='viber://chat?number='+encodeURIComponent('+'+phone);
  } else {
    window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(msg),'_blank','noopener');
  }
  c.greetSent=c.greetSent||{};
  c.greetSent[kind]=fmtDateLocal(new Date());
  save();
  if(typeof renderHome==='function' && document.querySelector('.hm-wrap')) renderHome();
}

function homeRow(c,sub,accent,actionHtml){
  return '<div class="hm-row hm-row2" onclick="selectClient(\''+c.id+'\')">'
    +'<div class="hm-avatar hm-avatar-'+accent+'">'+initials(c.name)+'</div>'
    +'<div class="hm-row-main"><span class="hm-row-name">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +'<span class="hm-row-sub">'+sub+'</span></div>'
    +(actionHtml||'')
    +'</div>';
}

// «📐 Μέτρηση & πλάνο» στις γραμμές ανανέωσης: ανοίγει τις Μετρήσεις με τον κέρσορα στο βάρος.
function homeOpenMeasure(id){
  selectClient(id);
  swTab(3);
  setTimeout(function(){ var w=document.getElementById('qm-weight'); if(w) try{ w.focus(); }catch(e){} },150);
}
// Μενού «⋯» μιας γραμμής της Αρχικής (βήμα 6) — αντί για «🔕 αυτό» / «🔕 όλα».
function homeRowMenuClose(){ var m=document.getElementById('hm-row-menu'); if(m) m.remove(); }
// Γενικό μενού «⋯» για γραμμές λιστών (Αρχική, Διατροφές, Πρόοδος). items: [label, fn, muted] ή 'hr'.
function rowMenuOpen(e,items){
  if(e) e.stopPropagation();
  homeRowMenuClose();
  var btn=e&&e.currentTarget?e.currentTarget:(e&&e.target);
  var m=document.createElement('div');
  m.id='hm-row-menu'; m.className='pt-more-menu open hm-row-menu'; m.setAttribute('role','menu');
  items.forEach(function(it){
    if(it==='hr'){ m.appendChild(document.createElement('hr')); return; }
    var b=document.createElement('button'); b.type='button'; b.textContent=it[0]; if(it[2]) b.className='pt-muted';
    b.addEventListener('click',function(ev){ ev.stopPropagation(); homeRowMenuClose(); it[1](); });
    m.appendChild(b);
  });
  document.body.appendChild(m);
  var r=btn&&btn.getBoundingClientRect?btn.getBoundingClientRect():{right:window.innerWidth-20,bottom:100,top:80};
  var top=r.bottom+4; if(top+m.offsetHeight>window.innerHeight-10) top=Math.max(10,r.top-m.offsetHeight-4);
  m.style.position='fixed'; m.style.top=top+'px'; m.style.left=Math.max(10,r.right-m.offsetWidth)+'px';
}
function homeRowMenu(e,id,reason){
  var items=[];
  if(reason) items.push(['Κρύψε αυτό το σήμα για 7 μέρες',function(){ homeSnoozeReason(id,reason); }]);
  items.push(['Κρύψε τον πελάτη από όλα για 7 μέρες',function(){ homeSnoozeClient(id); }]);
  if(typeof lcOpenClientModal==='function') items.push(['⏸ Βάλε σε παύση…',function(){ lcOpenClientModal(id); }]);
  if(reason==='renewal'){
    items.push('hr');
    items.push(['↻ Νέο πλάνο από την αρχή (αντικαθιστά την εβδομάδα)',function(){ dietsQuickCreatePlan(id); },true]);
  }
  rowMenuOpen(e,items);
}
function homeMoreBtnHtml(id,reason){
  return '<button type="button" class="hm-more-btn" aria-haspopup="true" title="Αργότερα / παύση" aria-label="Αργότερα / παύση" onclick="homeRowMenu(event,\''+id+'\''+(reason?',\''+reason+'\'':'')+')">⋯</button>';
}
document.addEventListener('click',function(e){ var m=document.getElementById('hm-row-menu'); if(m && !m.contains(e.target)) homeRowMenuClose(); });
document.addEventListener('keydown',function(e){ if(e.key==='Escape') homeRowMenuClose(); });
window.addEventListener('scroll',homeRowMenuClose,true);

// Επιστρέφει '' όταν δεν υπάρχει τίποτα να δείξει — οι κάρτες της Αρχικής εμφανίζονται μόνο όταν έχουν
// πραγματική εκκρεμότητα, αντί να γεμίζουν τη σελίδα με μόνιμα "όλα εντάξει 👍" καρτέλες.
// Όταν οι εγγραφές ξεπερνούν το maxRows, δεν κόβονται με "+N ακόμα" (που δεν πατιόταν) — μπαίνουν
// όλες μέσα σε scrollable σώμα, με το συνολικό πλήθος ως badge στον τίτλο. moreLabel: αχρησιμοποίητο πλέον.
function homeCard(title,items,moreLabel,variant,maxRows){
  if(!items.length) return '';
  var lim=maxRows||8;
  var scroll=items.length>lim;
  var html='<div class="hm-card hm-card-'+variant+'"><div class="hm-card-title">'+title
    +(scroll?' <span class="hm-card-count">'+items.length+'</span>':'')+'</div>';
  if(scroll) html+='<div class="hm-card-scroll">';
  items.forEach(function(row){ html+=row; });
  if(scroll) html+='</div>';
  html+='</div>';
  return html;
}

// Μικρό, πάντα-ορατό pointer προς το "📈 Πρόοδος" tab (js/tabs/progress.js) — αντικαθιστά τις
// παλιές κάρτες σκορ/τήρησης της Αρχικής (πρώην "💬 Νέο feedback ή μήνυμα" [ουσιαστικά σκορ/τάση
// ανά πελάτη], "📉 Σταμάτησαν να καταγράφουν", "📊 Χαμηλή τήρηση", "🌱 Πρώτη εβδομάδα") και τα 3
// στατιστικά τήρησης/check-in/λήξης πλάνου στα clusters — όλα ζουν τώρα πλήρη εκεί, σε μεγαλύτερο
// βάθος (10 εβδομάδες, φίλτρα, ιστορικό). Δεν δείχνει αριθμό: αν δείχναμε π.χ. το Μ.Ο. τήρησης εδώ
// θα ήταν ξανά το ίδιο δεδομένο σε 2 σημεία — ο σκοπός αυτής της κάρτας είναι απλά η πόρτα, όχι η
// προεπισκόπηση.
function homeProgressPointerCard(){
  return '<div class="hm-card" style="background:linear-gradient(135deg,var(--teal-tint),var(--card-bg));cursor:pointer" onclick="swTab(10)" onkeydown="if(event.key===\'Enter\')swTab(10)" role="button" tabindex="0">'
    +'<div class="hm-card-title" style="margin-bottom:4px">📈 Σκορ τήρησης, τάσεις &amp; ιστορικό ανά πελάτη</div>'
    +'<div style="font-size:12px;color:var(--text-muted)">Λίστα όλων, φίλτρα ανά σήμα, γράφημα 10 εβδομάδων — στο tab «Πρόοδος» →</div>'
    +'</div>';
}

// Μια συμπτυσσόμενη ενότητα της Αρχικής (collapsibleSectionHtml, js/lib/helpers.js) — ίδια
// επικεφαλίδα-με-γραμμή για όλες. Η επιλογή ανοιχτό/κλειστό θυμάται ανά browser (key 'hmSec_'+id)·
// defaultCollapsed ισχύει μόνο μέχρι την πρώτη φορά που θα την αλλάξει ο χρήστης.
function homeSectionHtml(id, label, bodyHtml, count, defaultCollapsed){
  return collapsibleSectionHtml({key:'hmSec_'+id, wrapClass:'hm-zone', btnClass:'hm-zone-h',
    label:label, count:count, body:bodyHtml, defaultCollapsed:defaultCollapsed});
}
// Μια ζώνη καρτών: επικεφαλίδα + πλήθος καρτών + το grid τους. collapsed=true -> κλειστή εξ ορισμού
// (Παρακολούθηση / Soft-touch, που δεν είναι εκκρεμότητες). Άδεια ζώνη -> ''.
function homeZoneHtml(id, label, cards, collapsed){
  if(!cards.length) return '';
  return homeSectionHtml(id, label, '<div class="hm-grid">'+cards.join('')+'</div>', cards.length, collapsed);
}

// Ξαναδημοσιεύει το πλάνο ενός πελάτη απευθείας από την Αρχική, χωρίς να φύγουμε από τη σελίδα.
function homeQuickRepublish(clientId,btn){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c) return;
  if(!window.Cloud || !window.Cloud.publishPlan){ showErrorToast('Το cloud δεν είναι διαθέσιμο αυτή τη στιγμή.'); return; }
  var orig=btn.textContent;
  btn.disabled=true; btn.textContent='Δημοσίευση...';
  window.Cloud.publishPlan(c).then(function(){
    renderHome();
  }).catch(function(e){
    btn.disabled=false; btn.textContent=orig;
    showErrorToast('Σφάλμα δημοσίευσης: '+(e.message||''));
  });
}

// Ξαναδημοσιεύει ΟΛΟΥΣ τους πελάτες με ξεπερασμένο σύνδεσμο σε ένα κλικ, αντί ένα-ένα με το
// υπάρχον κουμπί ανά πελάτη. Σειριακά (ένα-ένα προς το cloud, όχι ταυτόχρονα) — γλιτώνει τα
// επαναλαμβανόμενα κλικ, δεν είναι ακαριαίο. Συνεχίζει και μετά από τυχόν αποτυχία ενός πελάτη,
// ώστε ένα σφάλμα να μην μπλοκάρει την υπόλοιπη παρτίδα.
function homeBulkRepublish(btn){
  var staleClients=homeStaleLinks();
  if(!staleClients.length) return;
  if(!window.Cloud || !window.Cloud.publishPlan){ showErrorToast('Το cloud δεν είναι διαθέσιμο αυτή τη στιγμή.'); return; }
  btn.disabled=true;
  var idx=0, failed=[];
  function next(){
    if(idx>=staleClients.length){
      if(failed.length) showErrorToast('Απέτυχε η δημοσίευση για: '+failed.map(function(c){return c.name||'πελάτη';}).join(', '));
      renderHome();
      return;
    }
    var c=staleClients[idx];
    btn.textContent='Δημοσίευση... ('+(idx+1)+'/'+staleClients.length+')';
    window.Cloud.publishPlan(c).then(function(){ idx++; next(); }).catch(function(){ failed.push(c); idx++; next(); });
  }
  next();
}

// ═══════════════════════════════════════════════════════════════
// ΑΡΧΙΚΗ upgrades 2026-09 — «πλάνα λήγουν» KPI · per-reason snooze · quick-find
// ═══════════════════════════════════════════════════════════════

// [4] Πλάνα που λήγουν (ή έχουν ήδη λήξει) μέσα στις επόμενες `days` ημέρες — ίδιο κατώφλι
// ανανέωσης με το homeApproachingRenewal (c.renewalDays ή PLAN_RENEWAL_DAYS).
function homePlansExpiringSoon(days){
  var lim=days||7, now=Date.now(), n=0;
  clients.filter(function(c){return !c.deleted && !c.archived;}).forEach(function(c){
    if(!planRenewalBaseMs(c) || !dietsHasPlan(c)) return;
    var threshold=c.renewalDays>0?c.renewalDays:PLAN_RENEWAL_DAYS;
    if(threshold-planDaysSinceRenewal(c) <= lim) n++;
  });
  return n;
}

// [6] Snooze ανά λόγο — κρύβει ΜΟΝΟ το συγκεκριμένο σήμα (reason key) για 7 μέρες, σε αντίθεση με
// το homeSnoozeClient που κρύβει τον πελάτη από ΚΑΘΕ σήμα. Το reason το κουβαλάει κάθε γραμμή του
// homeClientsNeedingAttention ({reason:'...'}). Κενό reason -> fallback στο καθολικό snooze.
function homeSnoozeReason(clientId, reason){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c) return;
  if(!reason){ return homeSnoozeClient(clientId); }
  if(!c.attentionSnoozeReasons || typeof c.attentionSnoozeReasons!=='object') c.attentionSnoozeReasons={};
  c.attentionSnoozeReasons[reason]=Date.now()+7*86400000;
  save();
  if(document.getElementById('hm-bucket-list')) renderHome(); else renderDiets();
}
function _homeReasonSnoozed(c, reason){
  if(!reason || !c) return false;
  var m=c.attentionSnoozeReasons;
  return !!(m && m[reason] && Date.now()<m[reason]);
}

// [7] Γρήγορη αναζήτηση πελάτη από την Αρχική — άνοιγμα καρτέλας χωρίς να περάσεις από το tab
// Πελάτες. Ακριβές match στο όνομα πρώτα, αλλιώς το πρώτο υποσυμβολοσειρά-match.
function homeQuickFind(val){
  var q=(val||'').toLowerCase().trim();
  if(!q) return;
  // Πρώτα οι ενεργοί, μετά οι πρώην (2026-11-24: κάποιος μπορεί να επιστρέψει μετά από καιρό).
  var act=clients.filter(function(c){return !c.deleted && !c.archived;});
  var former=clients.filter(function(c){return !c.deleted && c.archived;});
  var exact=function(c){return (c.name||'').toLowerCase()===q;}, part=function(c){return (c.name||'').toLowerCase().indexOf(q)>=0;};
  var hit=act.find(exact)||former.find(exact)||act.find(part)||former.find(part);
  if(hit) selectClient(hit.id);
}

function renderHome(){
  curId=null;
  homeAttentionInvalidate();   // φρέσκια ουρά «Σήμερα» (μετά από 🔕, ξαναδημοσίευση κ.λπ.)
  var main=document.getElementById('main');
  if(!main) return;

  if(!clients || !clients.length){
    main.innerHTML='<div class="empty" id="empty-state">'
      +'<div style="font-size:64px;margin-bottom:12px">👥</div>'
      +'<div style="font-size:16px;font-weight:600;margin-bottom:8px;color:var(--teal)">Καλώς ήρθες στον Διαιτολόγο!</div>'
      +'<div style="font-size:13px;color:var(--text-muted);margin-bottom:24px;max-width:400px;margin-left:auto;margin-right:auto">Δημιουργήστε τον πρώτο σας πελάτη για να ξεκινήσετε τη διαχείριση διατροφικών σχεδίων</div>'
      +'<div style="display:flex;gap:12px;max-width:560px;margin:0 auto 24px;text-align:left">'
        +'<div style="flex:1;background:var(--teal-tint);border-radius:10px;padding:12px">'
          +'<div style="font-size:12px;font-weight:700;color:var(--teal)">① Πρόσθεσε πελάτη</div>'
          +'<div style="font-size:12px;color:var(--text-muted);margin-top:4px">όνομα, φύλο, στόχος</div>'
        +'</div>'
        +'<div style="flex:1;background:var(--panel-bg);border-radius:10px;padding:12px">'
          +'<div style="font-size:12px;font-weight:700;color:var(--text-muted)">② Δημιούργησε πλάνο</div>'
          +'<div style="font-size:12px;color:var(--text-muted);margin-top:4px">αυτόματα, 1 κλικ</div>'
        +'</div>'
        +'<div style="flex:1;background:var(--panel-bg);border-radius:10px;padding:12px">'
          +'<div style="font-size:12px;font-weight:700;color:var(--text-muted)">③ Στείλε link</div>'
          +'<div style="font-size:12px;color:var(--text-muted);margin-top:4px">WhatsApp / Email</div>'
        +'</div>'
      +'</div>'
      +'<button class="btn primary" onclick="addClient()" style="font-size:14px;padding:12px 24px;">+ Δημιουργήστε Πρώτο Πελάτη</button>'
      +'</div>';
    renderSB();
    return;
  }

  var _visibleClients=clients.filter(function(c){return !c.deleted&&!c.archived;});
  var metrics={
    total:_visibleClients.length,
    active:_visibleClients.filter(function(c){return clientHasPlan(c);}).length
  };
  // attentionIds τροφοδοτεί μόνο το homePendingPlanActions() πιο κάτω (εξαιρεί πελάτες που ήδη
  // φαίνονται στη λίστα προσοχής). Οι ίδιες οι γραμμές "χρειάζονται προσοχή" ζωγραφίζονται πλέον
  // αποκλειστικά από τη λίστα πλακιδίων (homeAttentionBuckets), όχι από ξεχωριστή ⚠️ κάρτα.
  // [8] Υπολόγισε μία φορά ό,τι πριν ξανατρέχαμε 2-3× μέσα σε ένα render (attention list, portal
  // activity, stale links) και πέρασέ το ως όρισμα — καμία αλλαγή αποτελέσματος, λιγότερη δουλειά.
  var _attn=homeClientsNeedingAttention();
  var staleClients=homeStaleLinks();
  var attentionIds={};
  _attn.forEach(function(x){attentionIds[x.c.id]=true;});
  var staleRows=staleClients.map(function(c){
    return homeRow(c,'ο σύνδεσμος δείχνει παλιό πλάνο','amber',
      '<button type="button" class="hm-action-btn" onclick="event.stopPropagation();homeQuickRepublish(\''+c.id+'\',this)">Ξαναδημοσίευσε</button>');
  });
  // Bulk κουμπί μόνο όταν αξίζει (2+ πελάτες) — για 1 το ήδη υπάρχον ανά-γραμμή κουμπί αρκεί.
  var staleCardTitle='🔗 Ξεπερασμένοι σύνδεσμοι'+(staleClients.length>1
    ?(' <button type="button" class="hm-action-btn" onclick="event.stopPropagation();homeBulkRepublish(this)">Ξαναδημοσίευσε όλους ('+staleClients.length+')</button>')
    :'');
  // 2026-09-16: homePortalActivity()/homeStoppedLogging()/homeLowAdherence()/homeFirstWeek() δεν
  // τροφοδοτούν πια κάρτες εδώ (βλ. homeProgressPointerCard πιο κάτω) — το σκορ/τάση/σερί/streak
  // ανά πελάτη ζει πλήρες, σε μεγαλύτερο βάθος (10 εβδ., φίλτρα), στο tab "📈 Πρόοδος"
  // (js/tabs/progress.js), που ήδη τις καλεί ο ίδιος για τις δικές του σημαίες — μία πηγή αλήθειας
  // αντί για δύο σημεία που θα μπορούσαν να δείχνουν διαφορετικό νούμερο. Οι ίδιες οι συναρτήσεις
  // ΔΕΝ αφαιρέθηκαν (progress.js εξαρτάται από αυτές).
  var weekdayHeat=homeWeekdayHeatmap();
  var trendRows=homeWeightTrendAlerts().map(function(x){ return homeTrendRow(x.c,x.rate); });
  var pregWeightRows=homePregnancyWeightAlerts().map(function(x){ return homePregWeightRow(x.c,x.wg); });
  var redsRows=homeRedsAlerts().map(homeRedsRow);
  var reminderRows=homeClientsNeedingFeedbackReminder().map(function(c){
    return homeRow(c,'δεν έχει στείλει feedback ακόμα','teal',
      '<button type="button" class="hm-action-btn" onclick="event.stopPropagation();sendFeedbackReminder(\''+c.id+'\')">🔔 Υπενθύμιση</button>'
      +'<button type="button" class="hm-action-btn" style="background:#e8f5e9;color:var(--good)" onclick="event.stopPropagation();sendWeeklyRecap(\''+c.id+'\')" title="Στείλε έτοιμη ανακεφαλαίωση με σκορ/βάρος/σερί">📊 Ανακεφαλαίωση</button>');
  });
  var pendingPlanRows=homePendingPlanActions(attentionIds).map(homePendingPlanActionRow);
  var approachingRenewalRows=homeApproachingRenewal().map(homeApproachingRenewalRow);
  var birthdayRows=homeUpcomingBirthdays().map(homeBirthdayRow);
  var nameDayRows=homeUpcomingNameDays().map(homeNameDayRow);

  var html='<div class="hm-wrap">';
  // [7] Γρήγορη αναζήτηση πελάτη μέσα στην κεφαλίδα — native datalist, κλικ/Enter ανοίγει την καρτέλα.
  html+='<div class="hm-title"><span>🏠 Αρχική</span>'
    +'<span class="hm-title-find"><input type="text" list="hm-find-list" placeholder="🔍 Βρες πελάτη…" aria-label="Γρήγορη αναζήτηση πελάτη" '
    +'onchange="homeQuickFind(this.value)" onkeydown="if(event.key===\'Enter\')homeQuickFind(this.value)">'
    +'<datalist id="hm-find-list">'+_visibleClients.map(function(c){return '<option value="'+esc(c.name||'')+'">';}).join('')
    +clients.filter(function(c){return !c.deleted && c.archived;}).map(function(c){return '<option value="'+esc(c.name||'')+'" label="📦 πρώην">';}).join('')
    +'</datalist></span></div>';

  // ── Κύριο σήμα + pointer προς το Πρόοδος (πάντα ορατά, πάνω απ' όλα) ──────────
  // 2026-09-16: εδώ ζούσαν 3 κάρτες («💬 Νέο feedback ή μήνυμα» = ουσιαστικά σκορ/τάση ανά πελάτη,
  // «📄 Χρειάζονται νέο πλάνο», «📉 Σταμάτησαν να καταγράφουν») — οι δύο πρώτη/τρίτη αφαιρέθηκαν
  // (βλ. σχόλιο πιο πάνω) γιατί είναι ήδη πλήρεις, σε μεγαλύτερο βάθος, στο tab "📈 Πρόοδος". Νέες
  // σημειώσεις/χαμηλό feedback πελάτη συνεχίζουν να φαίνονται εδώ μέσω του tile "🔴 Χρειάζονται
  // προσοχή" (homeClientsNeedingAttention ήδη τα περιλαμβάνει) — δεν χάθηκε το σήμα, μόνο η
  // διπλή προβολή του σκορ.
  // ── 📋 Σήμερα (2026-11-22) ─────────────────────────────────────────────────────────────
  // Μία ουρά ανά ΕΝΕΡΓΕΙΑ αντί για 2 ενότητες («📄 Πλάνα & πρόοδος» + πλακίδια «🎯 Πελάτες ανά
  // κατάσταση») που έδειχναν τους ίδιους πελάτες δύο φορές με διαφορετικούς αριθμούς. Πηγή: η ίδια
  // homeClientsNeedingAttention() + homeStaleLinks() (μία λογική «προσοχής» — την ίδια διαβάζει και
  // το clientNeedsAttention των Πελατών, βλ. homeAttentionMap). Ενεργοί/σε παύση/πρώην: lifecycle.js.
  var buckets=homeAttentionBuckets(_attn, staleClients);   // ακόμα για την κάρτα «Ομάδες» πιο κάτω
  var _wait=(typeof homeWaitingRows==='function')?homeWaitingRows():{rows:[],late:0};
  html+=homeSectionHtml('today','📋 Σήμερα',homeTodayHtml(_attn, staleRows, staleClients, pendingPlanRows, approachingRenewalRows, _wait), null, false);

  var measuredToday=homeMeasuredToday();
  // 2026-09-16: το ring "ενεργοί με πρόσφατο check-in" και το «Μ.Ο. τήρησης (εβδ.)» ζούσαν εδώ —
  // αφαιρέθηκαν μαζί με τους υπολογισμούς τους (ίδιοι με το KPI strip του tab "📈 Πρόοδος", βλ.
  // homeProgressPointerCard). Το "Πλάνα λήγουν (7 ημ.)" έφυγε για τον ίδιο λόγο (progress.js
  // υπολογίζει το ίδιο πράγμα ανά πελάτη μέσω progressDaysUntilExpiry).
  var clustersHtml='<div class="hm-clusters">';
  clustersHtml+='<div class="hm-cluster"><div class="hm-cluster-h">Πρακτική</div><div class="hm-stats">'
    +'<div class="hm-stat hm-stat-clickable" onclick="homeGoToClients(\'\')" onkeydown="if(event.key===\'Enter\')homeGoToClients(\'\')" role="button" tabindex="0" title="Δες όλους τους πελάτες"><div class="hm-stat-num">'+metrics.total+'</div><div class="hm-stat-lbl">Πελάτες</div></div>'
    +'<div class="hm-stat hm-stat-clickable" onclick="homeGoToClients(\'active\')" onkeydown="if(event.key===\'Enter\')homeGoToClients(\'active\')" role="button" tabindex="0" title="Δες πελάτες με ενεργό πλάνο"><div class="hm-stat-num">'+metrics.active+'</div><div class="hm-stat-lbl">Ενεργά πλάνα</div></div>'
    +'</div></div>';
  clustersHtml+='<div class="hm-cluster"><div class="hm-cluster-h">Αυτή την εβδομάδα</div><div class="hm-stats">'
    +'<div class="hm-stat hm-stat-clickable" onclick="toggleQA(\'qa-quickmeasure\')" onkeydown="if(event.key===\'Enter\')toggleQA(\'qa-quickmeasure\')" role="button" tabindex="0" title="Άνοιγμα γρήγορης μέτρησης"><div class="hm-stat-num">'+measuredToday.length+'</div><div class="hm-stat-lbl">Μετρήσεις σήμερα</div>'
    +(measuredToday.length?'<div class="hm-stat-names">'+measuredToday.map(function(c){return esc(c.name||'');}).join(', ')+'</div>':'')
    +'</div>'
    +'</div></div>';
  clustersHtml+='</div>';
  // 📣 «Σε N μέρες Χριστούγεννα — στείλε ευχή;» (js/tabs/announcements.js) — γεμίζει μόνο του όταν
  // φορτώσουν οι ανακοινώσεις· άδειο τον υπόλοιπο χρόνο.
  html+='<div id="ann-home-slot">'+(typeof annHomeCardHtml==='function'?annHomeCardHtml():'')+'</div>';
  html+=homeSectionHtml('stats','📊 Αριθμοί',clustersHtml,null,false);

  var groupBreakdown=homeGroupBreakdown(buckets);
  var tasteLibraryStatus=homeTasteLibraryStatus();
  // 3 ζώνες αντί για έναν επίπεδο τοίχο ~11 καρτών: «Δράση τώρα» (κόκκινες/warning που θέλουν
  // ενέργεια), «Παρακολούθηση» (portal σήματα + admin), «Soft-touch» (💛, collapsed — δεν είναι
  // εκκρεμότητες). Καμία κάρτα δεν αφαιρείται· η homeCard() επιστρέφει '' όταν είναι άδεια.
  // ⚠️ «Εκκρεμότητες πλάνου», «Ξεπερασμένοι σύνδεσμοι» και «Πλησιάζει ανανέωση» μετακόμισαν στο
  // κύριο σήμα πάνω-πάνω — δεν επαναλαμβάνονται εδώ. «Σταμάτησαν να καταγράφουν»/«Πρόσφατη
  // δραστηριότητα» δεν μετακόμισαν πουθενά σε αυτή τη σελίδα — αφαιρέθηκαν εντελώς (2026-09-16),
  // ζουν πλήρη στο tab "📈 Πρόοδος". Η ζώνη «Δράση τώρα» κρατά τα πιο σπάνια/κρίσιμα (τάση βάρους, κύηση).
  var zActNow=[
    homeCard('📈 Τάση βάρους', trendRows, 'ακόμα', 'danger'),
    homeCard('🤰 Αύξηση βάρους κύησης', pregWeightRows, 'ακόμα', 'danger'),
    homeCard('🔴 Κίνδυνος RED-S (κύκλος)', redsRows, 'ακόμα', 'danger')
  ].filter(Boolean);
  // [5] Οι κάρτες «Παρακολούθηση» δείχνουν 3 γραμμές + «+N ακόμα» (αντί 8) — η ζώνη έχει τα πιο ήπια
  // σήματα, δεν χρειάζεται να ανοίγει ολόκληρη κάθε Δευτέρα.
  // 2026-09-16: «📊 Χαμηλή τήρηση» έφυγε από εδώ — είναι το φίλτρο "⚠️ Χαμηλή τήρηση" στο "📈 Πρόοδος".
  var zWatch=[
    isFeedbackReminderWindow()?homeCard('🔔 Υπενθύμιση feedback', reminderRows, 'ακόμα', 'info', 3):'',
    weekdayHeat?homeWeekdayHeatmapHtml(weekdayHeat):'',
    groupBreakdown.length?homeGroupsCardHtml(groupBreakdown):'',
    tasteLibraryStatus?homeTasteLibraryCardHtml(tasteLibraryStatus):''
  ].filter(Boolean);
  // 2026-09-16: «🌱 Πρώτη εβδομάδα» έφυγε από εδώ — είναι το φίλτρο "🌱 Πρώτη εβδομάδα" στο "📈 Πρόοδος".
  var zSoft=[
    homeCard('🎂 Γενέθλια', birthdayRows, 'ακόμα', 'info'),
    homeCard('🥳 Ονομαστικές εορτές', nameDayRows, 'ακόμα', 'info')
  ].filter(Boolean);

  if(zActNow.length+zWatch.length+zSoft.length){
    html+=homeZoneHtml('act', '⚠️ Δράση τώρα', zActNow, false)
        +homeZoneHtml('watch', '👁 Παρακολούθηση', zWatch, true)
        +homeZoneHtml('soft', '💛 Soft-touch', zSoft, true);
  } else {
    html+='<div class="hm-empty" style="text-align:center;padding:20px 0">Καμία εκκρεμότητα αυτή τη στιγμή — όλοι οι πελάτες είναι εντάξει 👍</div>';
  }

  html+='</div>';

  main.innerHTML=html;
  renderSB();
}

// ═══════════════════════════════════════════════════════════════
// ΔΙΑΤΡΟΦΕΣ — cross-client plan overview (Phase 4)
// ═══════════════════════════════════════════════════════════════

function dietsHasPlan(c){ return clientHasPlan(c); }   // = clientHasPlan (js/lib/helpers.js), μετράει και το 🧩 Μενού επιλογών

// Οι πραγματικοί πελάτες ξαναέρχονται για νέο πλάνο κάθε ~30-40 μέρες — μετά τις 30 το πλάνο
// θεωρείται προς ανανέωση. Άγνωστη ημερομηνία δημιουργίας (πλάνα από πριν αυτό το feature) = δεν επισημαίνεται.
// c.renewalDays υπερισχύει όταν έχει οριστεί ρητά ανά πελάτη (π.χ. 14 ημέρες για αγωνιστή σε
// προετοιμασία, ή 45 για πελάτη διατήρησης) — βλ. setClientRenewalDays().
var PLAN_RENEWAL_DAYS=30;
// 2026-11-22: πότε πήρε ο πελάτης τελευταία φορά πλάνο — η πιο πρόσφατη από: πλήρης δημιουργία
// (planGeneratedAt), αποθήκευση στο Ιστορικό πλάνων (💾 ή αυτόματα στην αποστολή), κάθε αποστολή
// (sentDates). Πριν μετρούσε ΜΟΝΟ το planGeneratedAt, που αλλάζει μόνο με «Νέο πλάνο από την αρχή» —
// η συνηθισμένη ανανέωση (μέτρηση → «⚖️ Προσαρμογή & αποστολή») δεν το μηδένιζε, οπότε πελάτες που
// πήραν πλάνο πριν 3 μέρες έβγαιναν κόκκινοι «το πλάνο έγινε πριν 138 ημέρες».
function planRenewalBaseMs(c){
  if(!c) return 0;
  var best=+c.planGeneratedAt||0, now=Date.now();
  function d(s){ if(!s) return 0; var t=Date.parse(String(s).length===10?s+'T12:00:00':s); return (isNaN(t)||t>now+86400000)?0:t; }
  (c.savedPlans||[]).forEach(function(p){
    var t=d(p.date||p.createdAt); if(t>best) best=t;
    (p.sentDates||[]).forEach(function(sd){ var t2=d(sd); if(t2>best) best=t2; });
  });
  return best;
}
// Ημερολογιακές μέρες (μεσάνυχτα → μεσάνυχτα, τοπική ώρα): ένα πλάνο που στάλθηκε «πριν 40 μέρες» είναι
// 40 όλη τη μέρα. Πριν: floor((τώρα − μεσημέρι της ημέρας αποστολής)/24ω) ⇒ 39 πριν τις 12:00, 40 μετά —
// και το CI (τρέχει UTC πρωί) αποτύγχανε στο lifecycle_test. Math.round απορροφά τις αλλαγές θερινής ώρας.
function planDaysSinceRenewal(c){
  var b=planRenewalBaseMs(c); if(!b) return null;
  var d0=new Date(b); d0.setHours(0,0,0,0);
  var d1=new Date(); d1.setHours(0,0,0,0);
  return Math.round((d1-d0)/86400000);
}
// ── Κοινοί κανόνες «προσοχής» (2026-11-22) ─────────────────────────────────────────────────
// Μία πηγή για Αρχική «Σήμερα», Πελάτες, Διατροφές, Πρόοδο. Πριν κάθε οθόνη είχε δικό της
// αντίγραφο με λίγο διαφορετικούς κανόνες (2 vs 3 μέρες σιωπής, άλλη σίγαση), άρα άλλους αριθμούς.
var ATTN_NUDGE_MIN_GAP=3;          // μέρες χωρίς check-in για «🔔 Υπενθύμισε» (ήταν 2 στην Αρχική, 3 στην Πρόοδο)
var ATTN_NUDGE_RECONTACT_DAYS=7;   // αν του έστειλες ήδη μετά το τελευταίο check-in, όχι ξανά πριν περάσουν τόσες
// Ήσυχος = σε παύση / ανενεργός 60+ (lifecycle.js) ή «🔇 σίγαση» της Προόδου ή «🔕 όλα» της Αρχικής.
function attnQuiet(c){
  if(!c) return true;
  if(c.attentionSnoozeUntil && Date.now()<c.attentionSnoozeUntil) return true;
  if(typeof progressIsMuted==='function' && progressIsMuted(c)) return true;
  if(typeof lcIsQuiet==='function' && lcIsQuiet(c)) return true;
  return false;
}
// Τι θέλει το πλάνο του: 'noplan' | 'stale' (ο σύνδεσμος δείχνει παλιό πλάνο) | 'renewal' | null.
// Σέβεται και το «🔕 αυτό» ανά σήμα της Αρχικής.
function attnPlanReason(c){
  if(!c || c.deleted || c.archived || attnQuiet(c)) return null;
  if(!dietsHasPlan(c)) return _homeReasonSnoozed(c,'noplan')?null:'noplan';
  if(window.Cloud && window.Cloud.isStale && window.Cloud.isStale(c)) return 'stale';
  if(dietsNeedsRenewal(c)) return _homeReasonSnoozed(c,'renewal')?null:'renewal';
  return null;
}
// «🔔 Υπενθύμισε»: είχε ξεκινήσει check-ins, έχει πλάνο, ATTN_NUDGE_MIN_GAP+ μέρες σιωπή, και δεν
// του έστειλες ήδη μετά το τελευταίο check-in (c.lastDietologistContact). → {gap} ή null.
function attnNudge(c){
  if(!c || c.deleted || c.archived || !c.shareToken || attnQuiet(c) || !dietsHasPlan(c)) return null;
  if(!window.Cloud || typeof window.Cloud.checkinsFor!=='function') return null;
  var rows=window.Cloud.checkinsFor(c);
  if(!rows.length) return null;
  var gap=ckDaysSinceLast(rows);
  if(!isFinite(gap) || gap<ATTN_NUDGE_MIN_GAP) return null;
  var contactDays=c.lastDietologistContact?Math.floor((Date.now()-c.lastDietologistContact)/86400000):null;
  if(contactDays!=null && contactDays<gap && contactDays<ATTN_NUDGE_RECONTACT_DAYS) return null;
  return {gap:gap};
}
function dietsNeedsRenewal(c){
  var threshold=c.renewalDays>0?c.renewalDays:PLAN_RENEWAL_DAYS;
  var days=planDaysSinceRenewal(c);
  return days!=null && days>=threshold;
}
// Θέτει προσαρμοσμένο όριο ανανέωσης για έναν πελάτη (αντί του καθολικού PLAN_RENEWAL_DAYS).
function setClientRenewalDays(clientId,val){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c) return;
  var n=parseInt(val,10);
  if(!n||n<1) return;
  c.renewalDays=n;
  save();
  renderDiets();
}

// Χωρίς πλάνο ακόμα, ή με δημοσιευμένο σύνδεσμο που δείχνει ξεπερασμένο πλάνο, ή πλάνο που χρειάζεται ανανέωση.
// Πελάτες σε αναβολή (homeSnoozeClient) εξαιρούνται προσωρινά — η υποκείμενη κατάσταση δεν αλλάζει.
function dietsNeedsAction(){
  // Κοινός κανόνας με την Αρχική «📄 Πλάνο & ανανεώσεις» + «🔗 Ξαναδημοσίευσε» (attnPlanReason)
  return clients.filter(function(c){ return !!attnPlanReason(c); });
}
// Ενεργός πελάτης με τρέχον πλάνο που δεν χρειάζεται ενέργεια.
function dietsActive(){
  return clients.filter(function(c){return !c.deleted && !c.archived;})
    .filter(function(c){ return dietsHasPlan(c) && !(window.Cloud&&window.Cloud.isStale&&window.Cloud.isStale(c)) && !dietsNeedsRenewal(c); });
}
// Αρχειοθετημένοι πελάτες που έχουν πλάνο — κρατιέται ως ιστορικό αναφοράς.
function dietsHistory(){
  return clients.filter(function(c){return !c.deleted && c.archived && dietsHasPlan(c);});
}

function dietsRow(c,sub,actionHtml,accent){
  return '<div class="hm-row" onclick="selectClient(\''+c.id+'\');swTab(2)">'
    +'<div class="hm-avatar'+(accent?' hm-avatar-'+accent:'')+'">'+initials(c.name)+'</div>'
    +'<span class="hm-row-name">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +'<span class="hm-row-sub">'+sub+'</span>'
    +(actionHtml||'')
    +'</div>';
}

// Δημιουργεί πλάνο απευθείας από τη λίστα "Χρειάζονται ενέργεια" — ίδιο μονοπάτι με το "Ξεκίνα πλάνο τώρα" (Phase 1):
// πάει στον πελάτη και προσπαθεί να γεννήσει πλάνο, ώστε η υπάρχουσα επικύρωση/toast να συνεχίσει να ισχύει.
function dietsQuickCreatePlan(clientId){
  selectClient(clientId);
  genPlanWithUndo();
}

// Ξαναδημοσιεύει το πλάνο ενός πελάτη χωρίς να φύγουμε από τη λίστα Διατροφές.
function dietsQuickRepublish(clientId,btn){
  var c=clients.find(function(x){return x.id===clientId;});
  if(!c) return;
  if(!window.Cloud || !window.Cloud.publishPlan){ showErrorToast('Το cloud δεν είναι διαθέσιμο αυτή τη στιγμή.'); return; }
  var orig=btn.textContent;
  btn.disabled=true; btn.textContent='Δημοσίευση...';
  window.Cloud.publishPlan(c).then(function(){
    renderDiets();
  }).catch(function(e){
    btn.disabled=false; btn.textContent=orig;
    showErrorToast('Σφάλμα δημοσίευσης: '+(e.message||''));
  });
}

function dietsSection(title,items,rowFn,emptyText,variant){
  var html='<div class="hm-card'+(variant?' hm-card-'+variant:'')+'" style="margin-bottom:16px"><div class="hm-card-title">'+esc(title)+' ('+items.length+')</div>';
  if(!items.length){ html+='<div class="hm-empty">'+emptyText+'</div>'; }
  else { items.forEach(function(c){ html+=rowFn(c); }); }
  html+='</div>';
  return html;
}

function renderDiets(){
  curId=null;
  var main=document.getElementById('main');
  if(!main) return;

  var html='<div class="hm-wrap">';
  html+='<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:16px">'
    +'<div class="hm-title" style="margin-bottom:0">📊 Διατροφές</div>'
    +'<button type="button" class="hm-action-btn" style="padding:8px 14px;font-size:12px" onclick="showTrackingDashboard()">📈 Στατιστικά Γευμάτων</button>'
    +'</div>';

  html+=dietsSection('🔴 Χρειάζονται ενέργεια', dietsNeedsAction(), function(c){
    // Προτεραιότητα: "χωρίς πλάνο" > "ξεπερασμένος σύνδεσμος" > "χρειάζεται ανανέωση" — ένας πελάτης
    // με άδειο weekPlan αλλά παλιό δημοσιευμένο hash θα δείξει isStale()=true κι αυτός, αλλά χρειάζεται
    // νέο πλάνο πρώτα, όχι απλή επαναδημοσίευση του κενού.
    // «⋯» (2026-11-22) αντί για σκέτο 🔕: ίδιο μενού με την Αρχική, με κείμενο που λέει τι κάνει.
    var snoozeBtn=homeMoreBtnHtml(c.id,!dietsHasPlan(c)?'noplan':(window.Cloud&&window.Cloud.isStale&&window.Cloud.isStale(c)?'':'renewal'));
    if(!dietsHasPlan(c)){
      return dietsRow(c, 'χωρίς πλάνο ακόμα', '<button type="button" class="hm-action-btn" onclick="event.stopPropagation();dietsQuickCreatePlan(\''+c.id+'\')">Δημιούργησε πλάνο</button>'+snoozeBtn, 'red');
    }
    if(window.Cloud && window.Cloud.isStale && window.Cloud.isStale(c)){
      return dietsRow(c, 'ο σύνδεσμος δείχνει παλιό πλάνο', '<button type="button" class="hm-action-btn" onclick="event.stopPropagation();dietsQuickRepublish(\''+c.id+'\',this)">Ξαναδημοσίευσε</button>'+snoozeBtn, 'red');
    }
    var daysOld=planDaysSinceRenewal(c);
    // ✅ 2026-08-22: class="renewal-days-inp" — το inline style κάτω μένει ως desktop/mouse
    // baseline (compact 34px), το class δίνει ένα touch-only μεγέθυνσης hook (css/styles.css,
    // @media(hover:none)) χωρίς να πειράζει την πυκνή desktop εμφάνιση.
    var thresholdInp='<span style="font-size:12px;color:var(--text-muted);margin-left:6px;white-space:nowrap" title="Όριο ανανέωσης για αυτόν τον πελάτη" onclick="event.stopPropagation()">⚙ <input type="number" class="renewal-days-inp" value="'+(c.renewalDays||PLAN_RENEWAL_DAYS)+'" min="7" max="120" style="width:34px;font-size:12px;padding:1px 3px;border:1px solid var(--border-light);border-radius:4px" onchange="setClientRenewalDays(\''+c.id+'\',this.value)"> ημ.</span>';
    return dietsRow(c, 'τελευταίο πλάνο πριν '+daysOld+' ημέρες'+thresholdInp, '<button type="button" class="hm-action-btn" onclick="event.stopPropagation();dietsQuickCreatePlan(\''+c.id+'\')" title="Φτιάχνει νέο πλάνο από την αρχή και αντικαθιστά το τρέχον (το παλιό μένει στο Ιστορικό πλάνων). Για ίδια γεύματα με νέες ποσότητες: μέτρηση → «⚖️ Προσαρμογή & αποστολή».">Νέο πλάνο από την αρχή</button>'+snoozeBtn, 'red');
  }, 'Όλοι είναι εντάξει 👍', 'danger');

  html+=dietsSection('🟢 Ενεργά', dietsActive(), function(c){
    return dietsRow(c, 'τελ. ενημέρωση '+fmtLastAccess(c.lastAccess), null, 'green');
  }, 'Κανένας πελάτης με ενεργό πλάνο ακόμα', 'success');

  html+=dietsSection('📁 Ιστορικό', dietsHistory(), function(c){
    return dietsRow(c, c.archivedAt?('αρχειοθετήθηκε '+fmtLastAccess(new Date(c.archivedAt).getTime())):'αρχειοθετημένος');
  }, 'Κανένας αρχειοθετημένος πελάτης με πλάνο');

  html+='</div>';

  main.innerHTML=html;
  renderSB();
}

