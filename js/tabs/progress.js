// js/tabs/progress.js
// The "📈 Πρόοδος" tab — cross-client roster + per-client history, δίπλα στο "💬 Μηνύματα" στο
// αριστερό μενού (swTab(10)). Ενοποιεί σήματα που ζούσαν σκόρπια σε Αρχική/Ραντεβού/Μηνύματα σε
// ΕΝΑ σημείο, χωρίς να τα ξαναϋπολογίζει: ck* helpers/clientWeightStripHtml/collectAllClientMessages
// καλούνται ΑΥΤΟΥΣΙΑ εδώ, ώστε ένα νούμερο να μην μπορεί ποτέ να αποκλίνει ανάμεσα σε δύο σημεία
// (βλ. "two-lists-diverge" gotcha).
// Phase 1 (2026-09-15, μετά από mockup στη συζήτηση): λίστα πελατών + βασικό ιστορικό ανά πελάτη.
// Phase 2 (2026-09-15): γράφημα τήρησης 10 εβδομάδων ανά πυλώνα, δείκτες ραντεβού πάνω στο γράφημα,
// weak-pillar callout, ✉️ shortcut στα Μηνύματα (roster row). Phase 3 (2026-09-15):
// c.lastDietologistContact + μίκρυνση του per-client panel στο "📝 Ραντεβού" (progressCompactSummaryHtml).
// Phase 4 (2026-09-15, μετά από 2ο mockup): αντικατάσταση του buildClientProgressHtml εδώ (διπλό
// score/streak/πυλώνες, ήδη καλυμμένα από το γράφημα 10 εβδ. λίγο πιο πάνω στην ίδια σελίδα) με
// progressWeightPanelHtml — βλ. σχόλιο εκεί. Phase 5 (2026-09-15, idea #1 του ίδιου mockup): η
// γραμμή λίστας (progressRowHtml) ξαναχτίστηκε σε 3 γραμμές αντί όλα σε μία — βλ. σχόλιο εκεί.
// Phase 6 (idea #5): το ιστορικό πελάτη πλέον scrollable (homeCard) αντί να κόβεται σιωπηλά στα 60.
// Phase 7 (ideas #2+#3): φίλτρο ομάδας + ταξινόμηση στη λίστα, + μαζική υπενθύμιση όταν είναι ενεργό
// φίλτρο σημαίας — βλ. σχόλια στο progressFilteredSorted/progressBulkNudge.
// Phase 8 (2026-09-15, μετά από 3ο mockup): "🔇 Σίγαση" πελάτη — για κάποιον που ο διαιτολόγος ξέρει
// ότι δεν θα συνεχίσει, 30 ημέρες ή μόνιμα, βλ. σχόλια γύρω από progressIsMuted/progressMuteClient.
// Loads στο group tabs/, ΜΕΤΑ το appointments/appointments.js (ck* helpers + apptSparkline ζουν εκεί,
// clientWeightStripHtml στο client-editor/form-controls.js) και το tabs/messages.js
// (collectAllClientMessages).

// Ίδια κατώφλια με το homeLowAdherence (tabs/home-diets.js) — ΔΕΝ ξαναχρησιμοποιούμε απευθείας
// εκείνη τη συνάρτηση εδώ γιατί κάνει slice(0,3) για την κάρτα της Αρχικής· η λίστα/badge εδώ
// χρειάζεται το πραγματικό σύνολο, όχι μόνο τους πρώτους 3.
var PROGRESS_LOW_MAX = 45;
var PROGRESS_LOW_FRESH_DAYS = 3;
var PROGRESS_EXPIRING_DAYS = 7; // ίδιο παράθυρο με το homePlansExpiringSoon()

// Σημαία 'nudge' «🔔 Χρειάζονται υπενθύμιση» (2026-09-21): πελάτης που ΕΧΕΙ ξεκινήσει να καταγράφει
// (≥1 check-in) και σιωπά ≥ PROGRESS_NUDGE_MIN_GAP ημέρες. Πιο νωρίς και πιο χαλαρά από το 'gone'
// («📉 Σταμάτησαν» = 6+ ημέρες ΚΑΙ προηγουμένως συνεπής, βλ. homeStoppedLogging) — σκοπός της είναι να
// πιάνει τον πελάτη πριν η συνήθεια χαθεί. Μόλις ο διαιτολόγος επικοινωνήσει (markDietologistContacted)
// βγαίνει από τη λίστα, και ξαναμπαίνει μόνο αν περάσουν PROGRESS_NUDGE_RECONTACT_DAYS χωρίς check-in.
// Έτσι η λίστα αδειάζει όσο στέλνεις υπενθυμίσεις, χωρίς ξεχωριστό μετρητή «στάλθηκαν».
var PROGRESS_NUDGE_MIN_GAP = 3;
var PROGRESS_NUDGE_RECONTACT_DAYS = 7;

// "🔇 Σίγαση" — για πελάτη που ο διαιτολόγος ΞΕΡΕΙ ότι δεν θα συνεχίσει, σε αντίθεση με το
// homeSnoozeClient/homeSnoozeReason (tabs/home-diets.js) που είναι ένα προσωρινό 7ήμερο "άσε με
// ήσυχο προς το παρόν" για ένα ΣΗΜΑ. Εδώ ο πελάτης ΔΕΝ κρύβεται από τη λίστα (μόνο απενεργοποιείται
// η σημαία/βάρος ταξινόμησης) — μένει ορατός, γκριζαρισμένος, με "↩️ Επαναφορά" ανά πάσα στιγμή.
// c.progressMutedUntil: null=όχι, PROGRESS_MUTE_FOREVER=μόνιμα, αλλιώς epoch ms λήξης.
var PROGRESS_MUTE_DAYS = 30;
var PROGRESS_MUTE_FOREVER = 9007199254740991; // Number.MAX_SAFE_INTEGER — JSON-ασφαλές "ποτέ"
function progressIsMuted(c){
  return !!(c && c.progressMutedUntil && Date.now() < c.progressMutedUntil);
}
function progressMuteLabel(c){
  if(!c || !c.progressMutedUntil) return '';
  if(c.progressMutedUntil>=PROGRESS_MUTE_FOREVER) return 'μόνιμα';
  var days=Math.ceil((c.progressMutedUntil-Date.now())/86400000);
  return days<=1?'λήγει σήμερα':('λήγει σε '+days+' ημέρες');
}

// Ημέρες μέχρι να χρειαστεί νέο πλάνο (null αν δεν υπάρχει ενεργό πλάνο) — ίδιος υπολογισμός με το
// homePlansExpiringSoon(), απλά ανά πελάτη αντί για μόνο το άθροισμα.
function progressDaysUntilExpiry(c){
  if(!planRenewalBaseMs(c) || !dietsHasPlan(c)) return null;   // ίδιο ρολόι ανανέωσης με την Αρχική (home-diets.js)
  var threshold=c.renewalDays>0?c.renewalDays:PLAN_RENEWAL_DAYS;
  return threshold-planDaysSinceRenewal(c);
}

// Μία εγγραφή ανά μη-διαγραμμένο/μη-αρχειοθετημένο πελάτη — ΧΩΡΙΣ το φίλτρο "μόνο όσοι έχουν ήδη
// καταγραφές" που έχει το homePortalActivity, γιατί εδώ θέλουμε να φαίνονται και όσοι δεν έχουν
// ξεκινήσει ακόμα (score:null, ώστε η λίστα να δείχνει ολόκληρη την πελατεία, όχι μόνο τους ενεργούς).
function progressRosterData(){
  var stoppedIds={}, firstWeekIds={};
  try{ (typeof homeStoppedLogging==='function'?homeStoppedLogging({}):[]).forEach(function(x){stoppedIds[x.c.id]=true;}); }catch(e){}
  try{ (typeof homeFirstWeek==='function'?homeFirstWeek():[]).forEach(function(x){firstWeekIds[x.c.id]=true;}); }catch(e){}
  var hasCloud=!!(window.Cloud && window.Cloud.checkinsFor);
  return clients.filter(function(c){return !c.deleted && !c.archived;}).map(function(c){
    var rows=(hasCloud && c.shareToken)?window.Cloud.checkinsFor(c):[];
    var byDate=rows.length?ckRowsByDate(rows):{};
    var score=rows.length?ckWeekScore(byDate,0):null;
    var prevScore=rows.length?ckWeekScore(byDate,-1):null;
    var pillars=rows.length?ckPillarStats(ckWeekDates(0).map(function(k){return byDate[k];}).filter(Boolean)):null;
    var streak=rows.length?ckStreak(byDate):0;
    var gap=rows.length?ckDaysSinceLast(rows):null;
    var wl=c.weightLog||[];
    var wDelta=(wl.length>=2)?Math.round((wl[wl.length-1].weight-wl[0].weight)*10)/10:null;
    var expDays=progressDaysUntilExpiry(c);
    // "Πότε επικοινώνησα ΕΓΩ τελευταία" (c.lastDietologistContact, markDietologistContacted στο
    // js/lib/helpers.js) — ξεχωριστό από το gap του check-in παραπάνω, που δείχνει πότε κατέγραψε Ο
    // ΠΕΛΑΤΗΣ. Σκοπός: να μη ξεχνιέται ένας καλός πελάτης που απλά δεν χρειάζεται nudge.
    var contactDays=c.lastDietologistContact?Math.floor((Date.now()-c.lastDietologistContact)/86400000):null;

    var isMuted=progressIsMuted(c);
    // ⏸ σε παύση / 💤 χωρίς δραστηριότητα 60+ μέρες (js/client-list/lifecycle.js): όπως η σίγαση, καμία
    // σημαία προσοχής — μόνο η δική τους, ώστε να φαίνονται στο chip αλλά να μη ζητάνε υπενθύμιση.
    var lcSt=(typeof lcIsPaused==='function'&&lcIsPaused(c))?'paused':((typeof lcIsQuiet==='function'&&lcIsQuiet(c))?'dormant':null);
    if(lcSt) isMuted=true;
    var flags=[], neverDays=null;
    var isLow=false, needsNudge=false;
    // Ενόσω σιγασμένος, ΚΑΜΙΑ από τις σημαίες προσοχής δεν υπολογίζεται πια — αυτό είναι το νόημα
    // της σίγασης (ο διαιτολόγος ήδη ξέρει, δεν χρειάζεται να ξαναειδοποιείται). Η μόνη σημαία που
    // μένει είναι το 'muted' — τροφοδοτεί ΔΩΡΕΑΝ το φίλτρο-chip "🔇 Σε σίγαση" μέσω του ήδη υπάρχοντος
    // μηχανισμού μέτρησης ανά flag στο renderProgress, χωρίς ξεχωριστό μετρητή.
    if(!isMuted){
      isLow = dietsHasPlan(c) && score!=null && isFinite(gap) && gap<=PROGRESS_LOW_FRESH_DAYS && score<PROGRESS_LOW_MAX;
      if(isLow) flags.push('low');
      if(stoppedIds[c.id]) flags.push('gone');
      // Ήδη «πέρασε» υπενθύμιση από τον διαιτολόγο μετά το τελευταίο check-in (contactDays<gap) και δεν
      // έχουν περάσει ακόμα PROGRESS_NUDGE_RECONTACT_DAYS ⇒ δεν ξαναμπαίνει στη λίστα.
      // Κοινός κανόνας με την Αρχική «🔔 Υπενθύμισε» (attnNudge, home-diets.js)
      needsNudge = (typeof attnNudge==='function') ? !!attnNudge(c) : false;
      if(needsNudge) flags.push('nudge');
      if(firstWeekIds[c.id]) flags.push('new');
      // 📵 Δεν ξεκίνησε ποτέ το link (linkUsage, js/client-list/lifecycle.js) — 2026-11-22.
      var lu=(typeof linkUsage==='function')?linkUsage(c):null;
      if(lu && lu.state==='never'){ flags.push('never'); neverDays=lu.days; }
      if(expDays!=null && expDays<=PROGRESS_EXPIRING_DAYS) flags.push('exp');
    } else {
      flags.push(lcSt||'muted');
    }
    // Βαρύτητα για την προεπιλεγμένη ταξινόμηση "χρειάζεται προσοχή πρώτα" — σιγασμένος πελάτης
    // βυθίζεται στο τέλος (κάτω κι από το ουδέτερο 0), δεν ανταγωνίζεται ποτέ πια για προσοχή.
    var weight=isMuted?-1:(stoppedIds[c.id]?3:((isLow||needsNudge||neverDays!=null)?2:((expDays!=null&&expDays<=PROGRESS_EXPIRING_DAYS)?1:0)));

    return {c:c, score:score, prevScore:prevScore, pillars:pillars, streak:streak, gap:gap,
      wDelta:wDelta, expDays:expDays, flags:flags, weight:weight, contactDays:contactDays, neverDays:neverDays};
  });
}

var PROGRESS_FLAG_LABELS={low:'⚠️ Χαμηλή τήρηση', gone:'📉 Σταμάτησαν', nudge:'🔔 Χρειάζονται υπενθύμιση', never:'📵 Δεν ξεκίνησαν το link', new:'🌱 Πρώτη εβδομάδα', exp:'⏳ Πλάνο λήγει', muted:'🔇 Σε σίγαση', paused:'⏸ Σε παύση', dormant:'💤 Ανενεργοί 60+ μέρες'};
// Σειρά προτεραιότητας όταν ένας πελάτης έχει πάνω από 1 σημαία — ποια εμφανίζεται πρώτη/τονισμένη
// στη γραμμή λίστας (idea #1, mockup συζήτησης 2026-09-15). Ίδια ιεράρχηση με το βάρος ταξινόμησης
// στο progressRosterData (gone > low > exp) + το 'new' στο τέλος (πληροφοριακό, όχι προειδοποίηση).
// 'muted' δεν συνυπάρχει ποτέ με τις άλλες (progressRosterData τις αποκλείει ενόσω σιγασμένος), αλλά
// πρέπει να βρίσκεται εδώ αλλιώς progressRowUrgentLineHtml θα έβρισκε 'ordered' άδειο.
var PROGRESS_FLAG_PRIORITY=['gone','low','nudge','never','exp','new','muted','paused','dormant'];
// Ίδιοι χρωματικοί τόνοι με τα ήδη υπάρχοντα hm-act-score-bad/-warn (css/styles.css) — 'new' παίρνει
// το ουδέτερο teal του app αντί για κόκκινο/πορτοκαλί, μια πρώτη εβδομάδα δεν είναι πρόβλημα.
var PROGRESS_FLAG_COLOR={gone:'#791F1F', low:'#791F1F', nudge:'#633806', never:'#633806', exp:'#633806', new:'var(--teal)'};
// Ο πιο αδύναμος πυλώνας ΑΥΤΗΣ της εβδομάδας για έναν πελάτη — ίδιο κατώφλι-ανεξάρτητη λογική με το
// progressWeakPillarCalloutHtml (client-detail chart panel), εδώ σε συμπτυγμένη μορφή μιας γραμμής
// για τη λίστα ρίζας, ώστε το "⚠️ Χαμηλή τήρηση" να μην είναι απλά μια ετικέτα αλλά να λέει ΤΙ.
function progressWeakestPillarTxt(pillars){
  if(!pillars) return '';
  var cands=[];
  if(pillars.dietTot) cands.push({icon:'🍽',done:pillars.dietDone,tot:pillars.dietTot});
  if(pillars.watTot) cands.push({icon:'💧',done:pillars.watSum,tot:pillars.watTot,pct:true});
  if(pillars.supTot) cands.push({icon:'💊',done:pillars.supDone,tot:pillars.supTot});
  if(!cands.length) return '';
  cands.sort(function(a,b){return (a.done/a.tot)-(b.done/b.tot);});
  var w=cands[0];
  return w.icon+' '+(w.pct?Math.round(w.done/w.tot*100)+'%':w.done+'/'+w.tot);
}
// 2η γραμμή της κάρτας πελάτη: ΤΟ πιο επείγον πράγμα, χρωματισμένο — οι υπόλοιπες σημαίες (αν
// υπάρχουν παραπάνω από 1) μένουν σε ουδέτερο γκρι δίπλα, ώστε να μη χαθεί πληροφορία αλλά να μην
// τραβάνε όλες το ίδιο βλέμμα. Καμία σημαία ⇒ καμία γραμμή (ένας πελάτης που πάει καλά δεν χρειάζεται
// να διαβεβαιωθεί ρητά ότι είναι εντάξει).
function progressRowUrgentLineHtml(x){
  // Ουδέτερη γραμμή (γκρι, όχι κόκκινο/πορτοκαλί) — η σίγαση δεν είναι προειδοποίηση, είναι μια
  // ενήμερη απόφαση του διαιτολόγου. var(--text-muted) αντί για hardcoded χρώμα ώστε να ακολουθεί
  // σωστά το dark mode, ίδιο με το .hm-row-sub/.hm-empty.
  if(x.flags.indexOf('muted')>-1){
    return '<div style="margin-top:3px;font-size:12px;font-weight:600;color:var(--text-muted)">🔇 Σε σίγαση · '+progressMuteLabel(x.c)+'</div>';
  }
  if(x.flags.indexOf('paused')>-1){
    return '<div style="margin-top:3px;font-size:12px;font-weight:600;color:var(--text-muted)">⏸ Σε παύση'+(x.c.pausedUntil&&typeof lcFmtDM==='function'?' έως '+lcFmtDM(x.c.pausedUntil):'')+'</div>';
  }
  if(x.flags.indexOf('dormant')>-1){
    return '<div style="margin-top:3px;font-size:12px;font-weight:600;color:var(--text-muted)">💤 Χωρίς δραστηριότητα 60+ μέρες · πρόταση για Πρώην στην Αρχική</div>';
  }
  if(!x.flags.length) return '';
  var ordered=PROGRESS_FLAG_PRIORITY.filter(function(f){return x.flags.indexOf(f)>-1;});
  var top=ordered[0];
  var extra='';
  if(top==='low'){
    var w=progressWeakestPillarTxt(x.pillars);
    if(w) extra=' <span style="color:#999;font-weight:400">· '+w+' πιο αδύναμος πυλώνας</span>';
  }
  if(top==='never' && x.neverDays!=null) extra=' <span style="color:#999;font-weight:400">· κανένα ✅ από την αποστολή, πριν '+x.neverDays+' ημέρες</span>';
  if(top==='nudge' && x.gap!=null) extra=' <span style="color:#999;font-weight:400">· σιωπή '+x.gap+' ημέρες</span>';
  // 'gone' είναι υποσύνολο του 'nudge' (ίδιος πελάτης, πιο αυστηρό κριτήριο) — δεν ξαναγράφεται ως «υπόλοιπη» σημαία.
  var rest=ordered.slice(1).filter(function(f){return !(top==='gone' && f==='nudge');});
  var restHtml=rest.length?(' <span style="color:#999;font-weight:400">· '+rest.map(function(f){return PROGRESS_FLAG_LABELS[f];}).join(' · ')+'</span>'):'';
  return '<div style="margin-top:3px;font-size:12px;font-weight:600;color:'+PROGRESS_FLAG_COLOR[top]+'">'+PROGRESS_FLAG_LABELS[top]+extra+restHtml+'</div>';
}
// 3η γραμμή: όλα τα υπόλοιπα (σερί/τελ. check-in/Δ βάρους/επικοινωνία) σε ουδέτερο γκρι — δεν
// ανταγωνίζονται πια με το σκορ/σημαία της 1ης-2ης γραμμής για προσοχή.
function progressRowMetaLineHtml(x){
  var parts=[];
  if(x.streak>0) parts.push('🔥 '+x.streak+' ημ. σερί');
  parts.push(x.gap==null?'χωρίς check-in':(x.gap===0?'check-in σήμερα':x.gap===1?'check-in χθες':'check-in πριν '+x.gap+' ημ.'));
  if(x.wDelta!=null) parts.push((x.wDelta>0?'+':'')+x.wDelta+' kg');
  parts.push(x.contactDays==null?'📞 καμία επικοινωνία ακόμα':('📞 '+(x.contactDays===0?'επικοινωνία σήμερα':'πριν '+x.contactDays+' ημ.')));
  return '<div class="hm-row-sub" style="white-space:normal;margin-top:2px">'+parts.join(' &nbsp;·&nbsp; ')+'</div>';
}

// Ποιου πελάτη το popover "🔇 Σίγαση για.../μόνιμα" είναι ανοιχτό αυτή τη στιγμή — ένα τη φορά,
// καθαρίζει σε κάθε mute/unmute. Το ίδιο state χρησιμοποιείται και στη λίστα (progressRowHtml) και
// στη λεπτομέρεια πελάτη (openProgressClient) — δουλεύουν πάνω στο ΙΔΙΟ σημείο αλήθειας.
var _progressMutePopoverId=null;
function progressToggleMutePopover(id){
  _progressMutePopoverId=(_progressMutePopoverId===id)?null:id;
  progressRerenderAfterMuteChange(id);
}
function progressMuteClient(id,forever){
  var c=clients.find(function(x){return x.id===id;});
  if(!c) return;
  c.progressMutedUntil=forever?PROGRESS_MUTE_FOREVER:(Date.now()+PROGRESS_MUTE_DAYS*86400000);
  _progressMutePopoverId=null;
  save();
  progressRerenderAfterMuteChange(id);
}
function progressUnmuteClient(id){
  var c=clients.find(function(x){return x.id===id;});
  if(!c) return;
  c.progressMutedUntil=null;
  save();
  progressRerenderAfterMuteChange(id);
}
// Δουλεύει είτε είμαστε στη λίστα (#progress-results υπάρχει) είτε στη λεπτομέρεια ενός πελάτη
// (openProgressClient) — ίδιο "ξαναζωγράφισε ό,τι είναι ορατό" σαν τα υπόλοιπα handlers του tab.
function progressRerenderAfterMuteChange(id){
  var results=document.getElementById('progress-results');
  if(results){ results.innerHTML=progressResultsHtml(progressRosterData()); return; }
  if(typeof openProgressClient==='function') openProgressClient(id);
}
// Το ίδιο κουμπί+popover ζωγραφίζεται και στη γραμμή λίστας (compact, μόνο εικονίδιο) και στη
// λεπτομέρεια πελάτη (με ετικέτα) — μία συνάρτηση, ώστε το mute/unmute/popover state να μη
// μπορεί ποτέ να αποκλίνει ανάμεσα στα δύο σημεία.
function progressMuteButtonHtml(c,compact){
  if(progressIsMuted(c)){
    return '<button type="button" class="hm-action-btn" style="background:#F1EFE8;color:#5F5E5A'+(compact?';margin-top:2px':'')+'" title="Επαναφορά στη λίστα Πρόοδος" onclick="event.stopPropagation();progressUnmuteClient(\''+c.id+'\')">'+(compact?'↩️':'↩️ Επαναφορά')+'</button>';
  }
  var open=_progressMutePopoverId===c.id;
  return '<span style="position:relative;display:inline-block'+(compact?';margin-top:2px':'')+'">'
    +'<button type="button" class="hm-action-btn" style="background:#F1EFE8;color:#5F5E5A" title="Σίγαση πελάτη από τη λίστα Πρόοδος" onclick="event.stopPropagation();progressToggleMutePopover(\''+c.id+'\')">'+(compact?'🔇':'🔇 Σίγαση')+'</button>'
    +(open?progressMutePopoverOptionsHtml(c.id):'')
    +'</span>';
}
function progressRowMenu(e,id){
  var c=clients.find(function(x){return x.id===id;}); if(!c) return;
  var items=[['✉️ Άνοιγμα στα Μηνύματα',function(){ progressOpenMessages(c.name); }]];
  if(progressIsMuted(c)) items.push(['↩️ Επαναφορά στη λίστα (σίγαση: '+progressMuteLabel(c)+')',function(){ progressUnmuteClient(id); }]);
  else { items.push(['🔇 Σίγαση στην Πρόοδο για 30 ημέρες',function(){ progressMuteClient(id,false); }]);
         items.push(['🔇 Σίγαση στην Πρόοδο μόνιμα',function(){ progressMuteClient(id,true); }]); }
  if(typeof lcOpenClientModal==='function') items.push(['⏸ Βάλε σε παύση…',function(){ lcOpenClientModal(id); }]);
  rowMenuOpen(e,items);
}
function progressMutePopoverOptionsHtml(id){
  return '<div class="progress-mute-pop" onclick="event.stopPropagation()">'
    +'<button type="button" class="progress-mute-opt" onclick="progressMuteClient(\''+id+'\',false)">Σίγαση για 30 ημέρες<small>Ξαναφαίνεται μόνη της μετά</small></button>'
    +'<button type="button" class="progress-mute-opt" onclick="progressMuteClient(\''+id+'\',true)">Σίγαση μόνιμα<small>Μέχρι να την αφαιρέσεις</small></button>'
    +'</div>';
}
var _progressFilter='all', _progressSearch='', _progressGroupFilter='all', _progressSort='attention';
// Idea #3 (mockup συζήτησης 2026-09-15): ποιοι πελάτες είναι τσεκαρισμένοι για μαζική ενέργεια —
// καθαρίζει σε κάθε αλλαγή φίλτρου/αναζήτησης/ταξινόμησης, ώστε να μη μείνει "επιλεγμένος" ένας
// πελάτης που πλέον δεν φαίνεται καν στη λίστα.
var _progressSelected={};
function progressSetSearch(val){
  _progressSearch=(val||'').toLowerCase();
  _progressSelected={};
  var el=document.getElementById('progress-results');
  if(el) el.innerHTML=progressResultsHtml(progressRosterData());
}
function progressSetFilter(key,btn){
  _progressFilter=key;
  _progressSelected={};
  Array.prototype.forEach.call(document.querySelectorAll('#progress-filters .appt-fchip'),function(ch){ch.classList.toggle('active',ch===btn);});
  var el=document.getElementById('progress-results');
  if(el) el.innerHTML=progressResultsHtml(progressRosterData());
}
// Idea #2 (mockup συζήτησης 2026-09-15): φίλτρο ομάδας + ταξινόμηση — μέχρι τώρα η λίστα ταξινομούνταν
// ΜΟΝΟ "προσοχή πρώτα" και δεν υπήρχε τρόπος να δεις μόνο μια ομάδα.
function progressSetGroupFilter(val){
  _progressGroupFilter=val;
  _progressSelected={};
  var el=document.getElementById('progress-results');
  if(el) el.innerHTML=progressResultsHtml(progressRosterData());
}
var PROGRESS_SORT_LABELS={attention:'Χρειάζονται προσοχή πρώτα', name:'Αλφαβητικά', score_asc:'Χειρότερο σκορ πρώτα', recent:'Πιο πρόσφατη δραστηριότητα'};
function progressSetSort(val){
  _progressSort=val;
  var el=document.getElementById('progress-results');
  if(el) el.innerHTML=progressResultsHtml(progressRosterData());
}
function progressSortComparator(sortKey){
  if(sortKey==='name') return function(a,b){ return (a.c.name||'').localeCompare(b.c.name||'','el'); };
  if(sortKey==='score_asc') return function(a,b){ var as=a.score==null?101:a.score, bs=b.score==null?101:b.score; return as-bs; };
  if(sortKey==='recent') return function(a,b){ var ag=a.gap==null?1e9:a.gap, bg=b.gap==null?1e9:b.gap; return ag-bg; };
  // 'attention' (προεπιλογή) — ίδια λογική με πριν το idea #2.
  return function(a,b){
    if(b.weight!==a.weight) return b.weight-a.weight;
    var as=a.score==null?-1:a.score, bs=b.score==null?-1:b.score;
    return as-bs;
  };
}
// Φιλτράρισμα+ταξινόμηση ΧΩΡΙΣ το rendering — ένα σημείο αλήθειας, ώστε το "Επέλεξε όλους" (idea #3)
// να ξέρει ΑΚΡΙΒΩΣ ποιοι πελάτες είναι ορατοί χωρίς να ξαναγράφει τη λογική του progressResultsHtml.
function progressFilteredSorted(all){
  var shown=all;
  if(_progressGroupFilter!=='all') shown=shown.filter(function(x){return (x.c.group||'')===_progressGroupFilter;});
  if(_progressFilter!=='all') shown=shown.filter(function(x){return x.flags.indexOf(_progressFilter)>-1;});
  var term=_progressSearch.trim();
  if(term) shown=shown.filter(function(x){return (x.c.name||'').toLowerCase().indexOf(term)>=0;});
  return shown.slice().sort(progressSortComparator(_progressSort));
}
// Idea #3: το bulk toolbar εμφανίζεται ΜΟΝΟ όταν είναι ενεργό συγκεκριμένο φίλτρο σημαίας (π.χ. μόνο
// "📉 Σταμάτησαν") — δεν βγάζει νόημα μαζική υπενθύμιση σε ΟΛΗ την πελατεία μαζί.
function progressToggleSelect(id,checked){
  if(checked) _progressSelected[id]=true; else delete _progressSelected[id];
  var el=document.getElementById('progress-results');
  if(el) el.innerHTML=progressResultsHtml(progressRosterData());
}
function progressSelectAllVisible(){
  var shown=progressFilteredSorted(progressRosterData());
  var allSel=shown.length>0 && shown.every(function(x){return _progressSelected[x.c.id];});
  shown.forEach(function(x){ if(allSel) delete _progressSelected[x.c.id]; else _progressSelected[x.c.id]=true; });
  var el=document.getElementById('progress-results');
  if(el) el.innerHTML=progressResultsHtml(progressRosterData());
}
// Καλεί το ΙΔΙΟ sendActivityNudge (tabs/home-diets.js) που ήδη χρησιμοποιεί το μεμονωμένο κουμπί
// υπενθύμισης αλλού στο app — απλά σε βρόχο, αντί να ξαναγράφεται η λογική WhatsApp/email εδώ.
// Κάθε κλήση ανοίγει δικό της παράθυρο/tab· αν ο browser μπλοκάρει pop-ups μετά το 1ο, ο διαιτολόγος
// θα το δει από το toast παρακάτω και μπορεί να τα επιτρέψει. Το "sent" μετράει μόνο πελάτες με
// πραγματικό τηλέφωνο/email — το sendActivityNudge δεν επιστρέφει τίποτα, οπότε ελέγχουμε ΠΡΙΝ την
// κλήση ό,τι κι αυτό θα ήλεγχε (ίδια συνθήκη), αλλιώς το toast θα έλεγε "άνοιξαν Ν" ενώ στην
// πραγματικότητα κάποιος πελάτης απλά δεν έχει στοιχεία επικοινωνίας (ήδη δικό του toast σφάλματος).
function progressBulkNudge(){
  var ids=Object.keys(_progressSelected);
  if(!ids.length) return;
  var sent=0, skipped=0;
  ids.forEach(function(id){
    var c=clients.find(function(x){return x.id===id;});
    var canSend=c && c.shareToken && typeof sendActivityNudge==='function' && (normalizePhoneIntl(c.phone)||c.email);
    if(!canSend){ skipped++; return; }
    sendActivityNudge(id);
    sent++;
  });
  // Πλήρες re-render (όχι μόνο η λίστα): οι πελάτες που μόλις ενημερώθηκαν βγαίνουν από το φίλτρο
  // 🔔 και πρέπει να ενημερωθούν και τα νούμερα στα chips.
  renderProgress();
  var msg='Άνοιξαν '+sent+' μηνύματα υπενθύμισης'+(skipped?(' ('+skipped+' παραλείφθηκαν, χωρίς portal link ή στοιχεία επικοινωνίας).'):'.')+(sent>1?' Αν κάποιο δεν άνοιξε, ο browser ίσως μπλόκαρε pop-ups.':'');
  if(typeof showSuccessToast==='function') showSuccessToast(msg); else console.log(msg);
}
// Υπενθύμιση με ένα κλικ από τη γραμμή πελάτη (σημαία 'nudge') — ίδιο sendActivityNudge, και μετά
// re-render ώστε ο πελάτης να βγει από το φίλτρο 🔔 (το markDietologistContacted μέσα του τον «ξεμπλοκάρει»).
function progressSendNudge(id){
  if(typeof sendActivityNudge!=='function') return;
  sendActivityNudge(id);
  renderProgress();
}
function progressResultsHtml(all){
  var shown=progressFilteredSorted(all);
  if(!shown.length) return '<div class="hm-card"><div class="hm-empty">Κανένας πελάτης'+(_progressSearch.trim()?' για "'+esc(_progressSearch.trim())+'"':'')+'.</div></div>';
  // "🔇 Σε σίγαση" εξαιρείται από το bulk-select/nudge — δεν βγάζει νόημα μαζική υπενθύμιση ΑΚΡΙΒΩΣ
  // στους πελάτες που ο διαιτολόγος μόλις σήμανε ότι δεν θα συνεχίσουν.
  var bulkMode=_progressFilter!=='all' && _progressFilter!=='muted' && _progressFilter!=='paused' && _progressFilter!=='dormant';
  var bulkBarHtml='';
  if(bulkMode){
    var selCount=shown.filter(function(x){return _progressSelected[x.c.id];}).length;
    var allSel=selCount>0 && selCount===shown.length;
    bulkBarHtml='<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:8px 12px;margin-bottom:8px;background:#fff8e6;border:1px solid #f0d998;border-radius:10px;font-size:12px">'
      +'<label style="display:flex;align-items:center;gap:6px;cursor:pointer;margin:0"><input type="checkbox"'+(allSel?' checked':'')+' onchange="progressSelectAllVisible()"> Επέλεξε όλους ('+shown.length+')</label>'
      +(selCount>0?('<b>'+selCount+' επιλεγμένοι</b><button type="button" class="hm-action-btn" style="background:#fff;color:#8a5b00;border:1px solid #f0d998" onclick="progressBulkNudge()">📨 Στείλε υπενθύμιση σε όλους</button>'):'')
      +'</div>';
  }
  return '<div class="hm-card">'+bulkBarHtml+shown.map(function(x){return progressRowHtml(x,bulkMode);}).join('')+'</div>';
}
// Πάει κατευθείαν στο "💬 Μηνύματα" ήδη φιλτραρισμένο σε αυτόν τον πελάτη — αντί να ξαναφτιάχνουμε
// reply/thread UI εδώ, γράφουμε στο ΙΔΙΟ module-level state (_msgSearch, tabs/messages.js) που ήδη
// διαβάζει το search-input value όταν ζωγραφίζει (renderMessages) — ίδιο αποτέλεσμα με το να το
// πληκτρολογούσε ο ίδιος ο διαιτολόγος εκεί.
function progressOpenMessages(name){
  if(typeof _msgSearch!=='undefined') _msgSearch=(name||'').toLowerCase();
  if(typeof swTab==='function') swTab(9);
}
// Idea #1 (mockup συζήτησης 2026-09-15): 3 γραμμές αντί για όλα στοιβαγμένα σε μία — 1η ταυτότητα+
// σκορ (πάντα ίδιο ύψος), 2η ΤΟ πιο επείγον πράγμα με χρώμα (ή τίποτα αν όλα καλά), 3η τα υπόλοιπα σε
// ουδέτερο γκρι. flex:0 1 auto στο hm-row-name παρακάμπτει το flex:1 της κλάσης (css/styles.css) —
// εδώ δεν χρειάζεται να «τραβήξει» όλο τον χώρο της σειράς, μοιράζεται τη σειρά με group tag/σκορ/τάση.
function progressRowHtml(x,bulkMode){
  var c=x.c;
  var isMuted=x.flags.indexOf('muted')>-1 || x.flags.indexOf('paused')>-1 || x.flags.indexOf('dormant')>-1;
  var checkboxHtml=bulkMode?('<input type="checkbox" style="margin-top:7px;flex-shrink:0" onclick="event.stopPropagation()" onchange="progressToggleSelect(\''+c.id+'\',this.checked)"'+(_progressSelected[c.id]?' checked':'')+'>'):'';
  // Σιγασμένος: ουδέτερο (μη-teal) avatar + γκριζαρισμένο block ταυτότητας/σκορ — τα κουμπιά ενεργειών
  // ΕΞΩ από αυτό το block, μένουν πάντα πλήρως ορατά/πατήσιμα.
  return '<div class="hm-row" style="align-items:flex-start;flex-wrap:wrap" onclick="openProgressClient(\''+c.id+'\')">'
    +checkboxHtml
    +'<div class="hm-avatar'+(isMuted?'':' hm-avatar-teal')+'" style="margin-top:1px">'+initials(c.name)+'</div>'
    +'<div style="flex:1;min-width:160px'+(isMuted?';opacity:.7':'')+'">'
    +'<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">'
    +'<span class="hm-row-name" style="flex:0 1 auto">'+esc(c.name||'Νέος πελάτης')+'</span>'
    +(c.group?'<span class="cc-group-tag">🏷️ '+esc(c.group)+'</span>':'')
    +homeActivityScoreChipHtml(x.score,x.pillars)
    +homeActivityTrendHtml(x.score,x.prevScore)
    +'</div>'
    +progressRowUrgentLineHtml(x)
    +progressRowMetaLineHtml(x)
    +'</div>'
    +(x.flags.indexOf('nudge')>-1?'<button type="button" class="hm-action-btn" style="margin-top:2px" title="Στείλε υπενθύμιση (WhatsApp/email)" onclick="event.stopPropagation();progressSendNudge(\''+c.id+'\')">🔔 Υπενθύμιση</button>':'')
    // «⋯» (2026-11-22) αντί για σκέτα εικονίδια ✉️ / 🔇: μενού με κείμενο (Μηνύματα, σίγαση, παύση).
    +'<button type="button" class="hm-more-btn" style="margin-top:2px" aria-haspopup="true" title="Μηνύματα / σίγαση / παύση" aria-label="Μηνύματα / σίγαση / παύση" onclick="progressRowMenu(event,\''+c.id+'\')">⋯</button>'
    +'</div>';
}
function progressSummaryHtml(all){
  var withScore=all.filter(function(x){return x.score!=null;});
  var avg=withScore.length?Math.round(withScore.reduce(function(s,x){return s+x.score;},0)/withScore.length):null;
  var expiring=all.filter(function(x){return x.expDays!=null && x.expDays<=PROGRESS_EXPIRING_DAYS;}).length;
  var attention=all.filter(function(x){return x.flags.indexOf('low')>-1 || x.flags.indexOf('gone')>-1;}).length;
  return '<div class="hm-clusters"><div class="hm-cluster"><div class="hm-stats">'
    +'<div class="hm-stat"><div class="hm-stat-num">'+(avg==null?'—':avg+'%')+'</div><div class="hm-stat-lbl">Μ.Ο. τήρησης (εβδ.)</div></div>'
    +'<div class="hm-stat"><div class="hm-stat-num">'+withScore.length+'</div><div class="hm-stat-lbl">Ενεργοί με check-in</div></div>'
    +'<div class="hm-stat hm-stat-clickable" onclick="swTab(5)" onkeydown="if(event.key===\'Enter\')swTab(5)" role="button" tabindex="0" title="Άνοιγμα Διατροφές"><div class="hm-stat-num">'+expiring+'</div><div class="hm-stat-lbl">Πλάνα λήγουν ('+PROGRESS_EXPIRING_DAYS+' ημ.)</div></div>'
    // 2026-11-22: ήταν «Χρειάζονται προσοχή» — αλλά μετρούσε μόνο χαμηλή τήρηση/σταμάτησαν, άλλο από
    // το «Χρειάζονται προσοχή» της Αρχικής/Πελατών. Νέο όνομα = αυτό που πραγματικά μετράει.
    +'<div class="hm-stat"><div class="hm-stat-num">'+attention+'</div><div class="hm-stat-lbl">Χαμηλή τήρηση ή σταμάτησαν</div></div>'
    +'</div></div></div>';
}

// Ποιος πελάτης είναι ανοιχτός στη λεπτομέρεια (openProgressClient) — null = λίστα όλων. Το
// progressRefresh το διαβάζει για να ξαναζωγραφίσει ΑΥΤΟ που βλέπεις, όχι πάντα τη λίστα.
var _progressOpenId=null;
function renderProgress(){
  curId=null;
  _progressOpenId=null;
  _progressSelected={};
  var main=document.getElementById('main');
  if(!main) return;
  var all=progressRosterData();
  var html='<div class="hm-wrap">';
  html+='<div class="hm-title">📈 Πρόοδος</div>';
  // Συμπτυσσόμενες ενότητες (collapsibleSectionHtml, js/lib/helpers.js) — ίδια εμφάνιση/μηχανική με
  // την Αρχική· η επιλογή ανοιχτό/κλειστό θυμάται ανά browser (key 'prSec_'+id).
  html+=collapsibleSectionHtml({key:'prSec_summary', wrapClass:'hm-zone', btnClass:'hm-zone-h', label:'📊 Σύνοψη', body:progressSummaryHtml(all)});
  var listHtml='';
  // Idea #2 (mockup συζήτησης 2026-09-15): φίλτρο ομάδας + ταξινόμηση, δίπλα στην αναζήτηση. Οι
  // ομάδες βγαίνουν από τα πραγματικά δεδομένα (c.group) — καμία σκληροκωδικοποιημένη λίστα.
  var groups=[];
  all.forEach(function(x){ if(x.c.group && groups.indexOf(x.c.group)<0) groups.push(x.c.group); });
  groups.sort(function(a,b){return a.localeCompare(b,'el');});
  listHtml+='<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">';
  listHtml+='<input type="text" id="progress-search" class="client-search-inp" style="max-width:260px;margin:0" placeholder="🔍 Αναζήτηση πελάτη..." value="'+esc(_progressSearch)+'" oninput="progressSetSearch(this.value)">';
  if(groups.length){
    listHtml+='<select class="clients-toolbar-select" style="max-width:180px;margin:0" onchange="progressSetGroupFilter(this.value)">'
      +'<option value="all">Όλες οι ομάδες</option>'
      +groups.map(function(g){return '<option value="'+esc(g)+'"'+(g===_progressGroupFilter?' selected':'')+'>'+esc(g)+'</option>';}).join('')
      +'</select>';
  }
  listHtml+='<select class="clients-toolbar-select" style="max-width:220px;margin:0" onchange="progressSetSort(this.value)">'
    +Object.keys(PROGRESS_SORT_LABELS).map(function(k){return '<option value="'+k+'"'+(k===_progressSort?' selected':'')+'>'+PROGRESS_SORT_LABELS[k]+'</option>';}).join('')
    +'</select>';
  listHtml+='</div>';
  listHtml+='<div id="progress-filters" style="display:flex;gap:8px;margin:10px 0 16px;flex-wrap:wrap">'
    +['all','nudge','never','low','gone','new','exp','muted','paused','dormant'].map(function(k){
      var label=k==='all'?'Όλοι':PROGRESS_FLAG_LABELS[k];
      var cnt=k==='all'?all.length:all.filter(function(x){return x.flags.indexOf(k)>-1;}).length;
      if((k==='paused'||k==='dormant') && !cnt && _progressFilter!==k) return '';   // μόνο όταν υπάρχουν
      return '<span class="appt-fchip'+(k===_progressFilter?' active':'')+'" onclick="progressSetFilter(\''+k+'\',this)">'+label+' ('+cnt+')</span>';
    }).join('')
    +'</div>';
  listHtml+='<div id="progress-results">'+progressResultsHtml(all)+'</div>';
  html+=collapsibleSectionHtml({key:'prSec_clients', wrapClass:'hm-zone', btnClass:'hm-zone-h', label:'👥 Πελάτες', count:all.length, body:listHtml});
  html+='</div>';
  main.innerHTML=html;
}
// Φέρνει φρέσκα check-ins/σημειώσεις/feedback στο παρασκήνιο — ΞΕΧΩΡΙΣΤΗ συνάρτηση από το
// renderProgress() (ίδιος διαχωρισμός με renderMessages()/msgRefresh(), tabs/messages.js), όχι
// ενσωματωμένη μέσα του: αν το renderProgress() έκανε ο ίδιος αυτό το refresh, κάθε ξαναζωγραφισμα
// θα ξανατριγύριζε ατέρμονα refresh→render→refresh→... Καλείται ΜΙΑ φορά όταν ανοίγει το tab
// (swTab, js/client-editor/form-controls.js), ίδιο μοτίβο με το άνοιγμα του "📝 Ραντεβού".
//
// ΓΙΑΤΙ ΔΕΝ γίνεται μέσω refreshClientPortalFeedback (όπως το Ραντεβού tab): κάθε Cloud.refresh*Cache()
// (app-part7.js) καταλήγει σε "if(curId===null) renderHome()" — φτιαγμένο για "δεν υπάρχει επιλεγμένος
// πελάτης ⇒ δείξε Αρχική", ΠΡΙΝ υπάρχει το Πρόοδος. Εδώ το curId ΕΙΝΑΙ επίτηδες null (cross-client
// προβολή, όπως τα Μηνύματα) — χωρίς αυτό το fix, το φρεσκάρισμα πετάει πίσω στην Αρχική μερικά
// δευτερόλεπτα μετά το άνοιγμα (βρέθηκε σε live sanity-check, 2026-09-16). Ίδιο αντίδοτο με το
// msgRefresh: ξαναζωγραφίζουμε ΕΜΕΙΣ μετά, ώστε να «νικήσει» το home fallback.
function progressRefresh(){
  if(!window.Cloud) return;
  Promise.all([
    typeof Cloud.refreshCheckinsCache==='function'?Cloud.refreshCheckinsCache():Promise.resolve(),
    typeof Cloud.refreshClientLogsCache==='function'?Cloud.refreshClientLogsCache():Promise.resolve(),
    typeof Cloud.refreshPlanFeedbackCache==='function'?Cloud.refreshPlanFeedbackCache():Promise.resolve(),
    typeof Cloud.refreshLinkHealthCache==='function'?Cloud.refreshLinkHealthCache():Promise.resolve(),
    typeof Cloud.refreshMealLogCache==='function'?Cloud.refreshMealLogCache():Promise.resolve(),
    typeof Cloud.refreshSuppLogCache==='function'?Cloud.refreshSuppLogCache():Promise.resolve(),
    typeof Cloud.refreshShopCache==='function'?Cloud.refreshShopCache():Promise.resolve(),
    typeof Cloud.refreshWorkoutLogCache==='function'?Cloud.refreshWorkoutLogCache():Promise.resolve(),
    typeof Cloud.refreshAltRejectCache==='function'?Cloud.refreshAltRejectCache():Promise.resolve()
  ]).then(function(){
    // Αν στο μεταξύ άλλαξες tab, μην το πατήσεις. Αν άνοιξες πελάτη (π.χ. «Πλήρες ιστορικό →» από το
    // Ραντεβού, που κάνει swTab(10) + openProgressClient αμέσως μετά), μείνε σε ΑΥΤΟΝ — πριν, το
    // renderProgress() εδώ πετούσε πίσω στη λίστα όλων 1-2 δευτερόλεπτα μετά το άνοιγμα.
    if(curTab!==10) return;
    if(_progressOpenId) openProgressClient(_progressOpenId);
    else renderProgress();
  }).catch(function(){});
}

// ── Γράφημα τήρησης 10 εβδομάδων (Phase 2) ──────────────────────────────────────────────────
// Ίδιο ύφος με τα υπάρχοντα γραφήματα του "📝 Ραντεβού" tab (apptSparkline/apptCorrelationChart,
// js/appointments/appointments.js) — αυτόσχεδιο inline SVG, χωρίς βιβλιοθήκη, ίδια λογική
// άξονα/gridlines/χρωμάτων· όχι νέο chart-εργαλείο, απλά η ίδια συνταγή σε μεγαλύτερο βάθος χρόνου
// (10 εβδομάδες αντί για 4 μπάρες) ΚΑΙ ανά πυλώνα αντί για ένα συνολικό σκορ.
var PROGRESS_CHART_WEEKS=10;

// % τήρησης ενός πυλώνα (key: 'diet'|'wat'|'sup', ταιριάζει με τα πεδία dietDone/dietTot κ.λπ. του
// ckPillarStats) για τη βδομάδα offset εβδομάδες πριν/μετά τη σημερινή. null αν δεν υπήρχε καθόλου
// στόχος αυτού του πυλώνα εκείνη την εβδομάδα (π.χ. πελάτης χωρίς στόχο νερού).
function progressWeeklyPillarPct(byDate,offset,key){
  var rows=ckWeekDates(offset).map(function(k){return byDate[k];}).filter(Boolean);
  var st=ckPillarStats(rows);
  var tot=st[key+'Tot'];
  return tot?Math.round((key==='wat'?st.watSum:st[key+'Done'])/tot*100):null;   // νερό = αναλογικά
}
// Σε ποιο week-offset (0=τρέχουσα εβδομάδα Δευτέρα-Κυριακή, αρνητικό=παλιότερη) πέφτει μια
// ημερομηνία — ίδιο όριο εβδομάδας (Δευτέρα) με το ckWeekKeysFor, ώστε ένα ραντεβού να ευθυγραμμίζεται
// με τη ΣΩΣΤΗ στήλη του γραφήματος (αυτή που περιέχει τα check-in της ίδιας εβδομάδας).
function progressWeekOffsetOf(dateStr){
  function mondayOf(dt){ var js=dt.getDay(), toMon=(js===0?-6:1-js); var m=new Date(dt); m.setDate(dt.getDate()+toMon); m.setHours(0,0,0,0); return m; }
  var d=new Date(dateStr+'T00:00:00');
  var today=new Date(); today.setHours(0,0,0,0);
  return Math.round((mondayOf(d)-mondayOf(today))/(7*86400000));
}
var PROGRESS_PILLAR_SERIES=[
  {key:'diet', label:'Διατροφή', color:'#025857'},
  {key:'wat', label:'Νερό', color:'#1565C0'},
  {key:'sup', label:'Συμπληρώματα', color:'#EF9F27'}
];
function progressAdherenceChartSvg(c,rows){
  if(!rows.length) return '<div class="hm-empty">Δεν υπάρχουν ακόμα καταγραφές από το portal.</div>';
  var byDate=ckRowsByDate(rows);
  var n=PROGRESS_CHART_WEEKS;
  var W=640,H=170,padL=28,padR=10,padT=10,padB=20;
  var sx=function(i){return padL+(i/(n-1))*(W-padL-padR);};
  var sy=function(v){return padT+(1-v/100)*(H-padT-padB);};
  var svg='<svg viewBox="0 0 '+W+' '+H+'" width="100%">';
  [0,50,100].forEach(function(v){
    svg+='<line x1="'+padL+'" y1="'+sy(v)+'" x2="'+(W-padR)+'" y2="'+sy(v)+'" stroke="#eee" stroke-width="1"/>'
      +'<text x="1" y="'+(sy(v)+3)+'" font-size="9" fill="#999">'+v+'%</text>';
  });
  // Δείκτες ραντεβού — κάθετη διακεκομμένη γραμμή στη στήλη της εβδομάδας που έγιναν.
  (c.appointments||[]).forEach(function(a){
    var off=progressWeekOffsetOf(a.date);
    if(off<-(n-1) || off>0) return;
    var xi=(n-1)+off;
    svg+='<line x1="'+sx(xi)+'" y1="'+padT+'" x2="'+sx(xi)+'" y2="'+(H-padB)+'" stroke="#c9c9c9" stroke-width="1" stroke-dasharray="3,3"><title>Ραντεβού '+esc(a.date)+'</title></line>';
  });
  PROGRESS_PILLAR_SERIES.forEach(function(s){
    var pts=[];
    for(var i=0;i<n;i++){
      var v=progressWeeklyPillarPct(byDate,i-(n-1),s.key);
      if(v!=null) pts.push({i:i,v:v});
    }
    if(pts.length>=2){
      svg+='<polyline points="'+pts.map(function(p){return sx(p.i)+','+sy(p.v);}).join(' ')+'" fill="none" stroke="'+s.color+'" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"/>';
    }
    pts.forEach(function(p,idx){
      svg+='<circle cx="'+sx(p.i)+'" cy="'+sy(p.v)+'" r="'+(idx===pts.length-1?3.5:2)+'" fill="'+s.color+'"><title>'+s.label+': '+p.v+'%</title></circle>';
    });
  });
  svg+='</svg>';
  return svg;
}
// Ένα callout με τον πιο αδύναμο πυλώνα ΑΥΤΗΣ της εβδομάδας — ίδιο κατώφλι (<60%) με το κόκκινο
// hm-pill-lo στο tooltip της Αρχικής (homeActivityPillarsHtml), ώστε να μη δείχνουν αντιφατικά.
function progressWeakPillarCalloutHtml(rows){
  if(!rows.length) return '';
  var byDate=ckRowsByDate(rows);
  var st=ckPillarStats(ckWeekDates(0).map(function(k){return byDate[k];}).filter(Boolean));
  var cands=[];
  if(st.dietTot) cands.push({label:'Διατροφή', pct:Math.round(st.dietDone/st.dietTot*100)});
  if(st.watTot) cands.push({label:'Νερό', pct:Math.round(st.watSum/st.watTot*100)});
  if(st.supTot) cands.push({label:'Συμπληρώματα', pct:Math.round(st.supDone/st.supTot*100)});
  if(!cands.length) return '';
  cands.sort(function(a,b){return a.pct-b.pct;});
  var weakest=cands[0];
  if(weakest.pct>=60) return '';
  return '<div class="hm-card hm-card-warning" style="padding:8px 12px;margin-bottom:10px;font-size:12px">⚠️ Πυλώνας που χρειάζεται προσοχή αυτή την εβδομάδα: <b>'+weakest.label+'</b> ('+weakest.pct+'%)</div>';
}
function progressAdherenceChartPanel(c,rows){
  return '<div class="hm-card" style="margin-bottom:14px">'
    +'<div class="hm-card-title">📈 Τήρηση — τελευταίες '+PROGRESS_CHART_WEEKS+' εβδομάδες'
    +'<span style="margin-left:auto;font-weight:400;font-size:12px;color:var(--text-muted)">'
    +'<span style="color:#025857">●</span> Διατροφή &nbsp; <span style="color:#1565C0">●</span> Νερό &nbsp; <span style="color:#EF9F27">●</span> Συμπληρώματα &nbsp; <span style="color:#999">┊</span> Ραντεβού'
    +'</span></div>'
    +progressWeakPillarCalloutHtml(rows)
    +progressAdherenceChartSvg(c,rows)
    +'</div>';
}

// ── Συνέπεια ανά εβδομάδα (2026-10-02, μετά από mockup) ─────────────────────────────────────
// Μία γραμμή για ΚΑΘΕ εβδομάδα από την πρώτη καταχώρηση μέχρι σήμερα (το γράφημα πάνω κόβει στις
// 10 και κρύβει τις άδειες εβδομάδες). Ίδια μαθηματικά με το γράφημα: % πυλώνα = μέρες που τηρήθηκε
// πλήρως / μέρες με στόχο (νερό: αναλογικά — progressWeeklyPillarPct), σκορ = ckOverallScore. Αρχή = εβδομάδα πρώτου
// check-in, γιατί το app δεν κρατά πότε δημιουργήθηκε το λινκ.
var PROGRESS_GOOD_MIN=70;      // ≥ αυτό = πράσινο· < PROGRESS_LOW_MAX (45) = κόκκινο· ενδιάμεσα πορτοκαλί
var PROGRESS_WEEKS_VISIBLE=5;  // οι υπόλοιπες πίσω από το «Δες και τις N παλιότερες»
function progressPctClass(v){
  return v==null?'n':(v>=PROGRESS_GOOD_MIN?'g':(v<PROGRESS_LOW_MAX?'r':'a'));
}
// Χρώμα μιας ΜΕΡΑΣ: πράσινο ΜΟΝΟ όταν τηρήθηκαν όλοι οι στόχοι (ckIsGoodDay — ίδιος ορισμός με το
// σερί και με το % των πυλώνων, ώστε μια πράσινη μέρα να μετράει πάντα στο ποσοστό). Αλλιώς ο μέσος
// όρος του πόσο κοντά έφτασε (3/4 γεύματα ≠ 0/4): πορτοκαλί ή κόκκινο. 'e' = καμία καταχώρηση.
function progressDayClass(r){
  if(!r || !(r.meals_done>0||r.supps_done>0||r.water_glasses>0)) return 'e';
  if(ckIsGoodDay(r)) return 'g';
  var fr=[];
  if(r.meals_total) fr.push(Math.min(1,r.meals_done/r.meals_total));
  if(r.supps_total) fr.push(Math.min(1,r.supps_done/r.supps_total));
  if(r.water_goal) fr.push(Math.min(1,r.water_glasses/r.water_goal));
  var pct=fr.length?Math.round(fr.reduce(function(a,b){return a+b;},0)/fr.length*100):0;
  return pct<PROGRESS_LOW_MAX?'r':'a';
}
function progressShortDate(key){ var p=key.split('-'); return (+p[2])+'/'+(+p[1]); }
function progressToggleOlderWeeks(btn){
  var tb=document.getElementById('pr-wk-older');
  if(!tb) return;
  var open=tb.style.display==='none';
  tb.style.display=open?'':'none';
  btn.innerHTML=open?'Απόκρυψη παλιότερων ▴':btn.getAttribute('data-label');
}
// ── 🏃 Γυμναστική ανά μέρα (2026-11-12) — από το client_workout_log (Cloud.workoutLogFor) + c.trainDays.
// Ένα λεπτό σημάδι κάτω από κάθε τετράγωνο ημέρας + στήλη «Γυμν.» (έγιναν/προγραμματισμένες +εξτρά).
// ΔΕΝ μπαίνει στο σκορ τήρησης. «Δεν σημειώθηκε» μόνο από PROGRESS_WK_START και μετά — πριν από
// αυτή την ημερομηνία το link δεν είχε καν τη γραμμή, οπότε δεν «καταδικάζουμε» παλιές εβδομάδες.
var PROGRESS_WK_START='2026-11-12';
var PROGRESS_WK_TYPES={weights:'Βάρη',run:'Τρέξιμο',walk:'Περπάτημα',bike:'Ποδήλατο',swim:'Κολύμπι',team:'Ομαδικό άθλημα',other:'Άλλο'};
var PROGRESS_WK_DAYNAMES=['Δευτέρα','Τρίτη','Τετάρτη','Πέμπτη','Παρασκευή','Σάββατο','Κυριακή'];
// 🧒 «Πώς ένιωσες στην προπόνηση;» (link εφήβου, 2026-12-10): f = 1 κουρασμένος · 2 κανονικά · 3 γεμάτος ενέργεια
var PROGRESS_WK_FEEL={1:'κουρασμένος/η 😮‍💨',2:'κανονικά 🙂',3:'γεμάτος/η ενέργεια 💪'};
function progressWorkoutCell(c,wlog,k,i,todayKey){
  var planned=!!(c.trainDays&&c.trainDays[i]);
  var e=wlog[k]||{};
  var lbl=PROGRESS_WK_DAYNAMES[i]+' '+progressShortDate(k);
  if(k>todayKey) return {cl:planned?'p':'n',t:planned?lbl+' · προγραμματισμένη':''};
  if(e.e){ var x=e.e; return {cl:'x',t:lbl+' · Εξτρά: '+(PROGRESS_WK_TYPES[x.t]||'Άλλο')+(x.m?', '+x.m+'′':'')}; }
  if(planned && e.d) return {cl:'d',t:lbl+' · προγραμματισμένη, έγινε'+(PROGRESS_WK_FEEL[e.f]?' · ένιωσε: '+PROGRESS_WK_FEEL[e.f]:''),f:e.f||0};
  if(!planned && e.d) return {cl:'x',t:lbl+' · προπόνηση (εκτός τρέχοντος προγράμματος)'};
  if(planned && k===todayKey) return {cl:'p',t:lbl+' · σήμερα, δεν σημειώθηκε ακόμα'};
  if(planned && k>=PROGRESS_WK_START) return {cl:'m',t:lbl+' · προγραμματισμένη, δεν σημειώθηκε'};
  return {cl:'n',t:''};
}
function progressWeeklyConsistencyHtml(c,rows){
  var head='<div class="hm-card pr-wk" style="margin-bottom:14px"><div class="hm-card-title">📅 Συνέπεια ανά εβδομάδα';
  if(!rows.length) return head+'</div><div class="hm-empty">Δεν υπάρχουν ακόμα καταγραφές από το portal.</div></div>';
  var byDate=ckRowsByDate(rows);
  var todayKey=ckDayKey(new Date());
  var firstOff=Math.min(0,progressWeekOffsetOf(rows[0].date));
  var weeks=[], daysWith=0, daysTotal=0, scoreSum=0, scoreN=0, goodWeeks=0, emptyWeeks=0;
  var wlog=(window.Cloud && Cloud.workoutLogFor)?Cloud.workoutLogFor(c):{};
  var showGym=(c.trainDays||[]).some(Boolean) || Object.keys(wlog).some(function(k){return Object.keys(wlog[k]||{}).length>0;});
  for(var off=0;off>=firstOff;off--){
    var keys=ckWeekDates(off);
    var wkRows=keys.map(function(k){return byDate[k];}).filter(Boolean);
    var st=ckPillarStats(wkRows);
    var score=st.anyData?ckOverallScore(st):null;
    var cells=keys.map(function(k){
      if(k>todayKey) return 'f';                    // μέρα που δεν ήρθε ακόμα
      if(k<rows[0].date) return 'x';                // πριν την πρώτη καταχώρηση — δεν μετράει
      daysTotal++;
      var cl=progressDayClass(byDate[k]);
      if(cl!=='e') daysWith++;
      return cl;
    });
    var appts=(c.appointments||[]).filter(function(a){return a.date>=keys[0] && a.date<=keys[6];});
    var isEmpty=!st.anyData && off<0;               // η τρέχουσα δεν «καταδικάζεται» πριν τελειώσει
    if(isEmpty) emptyWeeks++;
    if(score!=null){ scoreSum+=score; scoreN++; if(score>=PROGRESS_GOOD_MIN) goodWeeks++; }
    var gym=keys.map(function(k,i){return progressWorkoutCell(c,wlog,k,i,todayKey);});
    var gPlan=0,gDone=0,gExtra=0;
    var gTired=0;
    gym.forEach(function(g){ if(g.cl==='d'){gPlan++;gDone++;} else if(g.cl==='m') gPlan++; else if(g.cl==='x') gExtra++; if(g.f===1) gTired++; });
    weeks.push({off:off,keys:keys,cells:cells,score:score,isEmpty:isEmpty,appts:appts,gym:gym,gPlan:gPlan,gDone:gDone,gExtra:gExtra,gTired:gTired,
      diet:progressWeeklyPillarPct(byDate,off,'diet'),wat:progressWeeklyPillarPct(byDate,off,'wat'),sup:progressWeeklyPillarPct(byDate,off,'sup')});
  }
  function pill(v){ return '<span class="pr-wk-p pr-wk-p'+progressPctClass(v)+'">'+(v==null?'—':v+'%')+'</span>'; }
  function rowHtml(w){
    var label=progressShortDate(w.keys[0])+' – '+progressShortDate(w.keys[6])
      +(w.off===0?' <span class="pr-wk-cur">τρέχ.</span>':'')
      +w.appts.map(function(a){return ' <span title="Ραντεβού '+esc(a.date)+'">🗓</span>';}).join('');
    var dots=w.cells.map(function(cl){return '<span class="pr-wk-d pr-wk-d'+cl+'"></span>';}).join('');
    if(showGym) dots+='<div class="pr-wk-gs">'+w.gym.map(function(g){return '<span class="pr-wk-g pr-wk-g'+g.cl+'"'+(g.t?' title="'+esc(g.t)+'"':'')+'></span>';}).join('')+'</div>';
    var gymTd=showGym?'<td class="pr-wk-gym">'+((w.gPlan||w.gExtra)?(w.gPlan?w.gDone+'/'+w.gPlan:'')+(w.gExtra?'<small>+'+w.gExtra+'</small>':''):'<span style="color:var(--text-muted)">—</span>')+(w.gTired?' <span title="Ένιωσε κουρασμένος/η σε '+w.gTired+' προπόνηση(εις)">😮‍💨'+(w.gTired>1?w.gTired:'')+'</span>':'')+'</td>':'';
    if(w.isEmpty) return '<tr class="pr-wk-empty"><td>'+label+'</td><td>'+dots+'</td><td colspan="4">Καμία καταχώρηση όλη την εβδομάδα</td>'+gymTd+'</tr>';
    return '<tr><td>'+label+'</td><td>'+dots+'</td><td>'+pill(w.diet)+'</td><td>'+pill(w.wat)+'</td><td>'+pill(w.sup)+'</td><td>'+pill(w.score)+'</td>'+gymTd+'</tr>';
  }
  var visible=weeks.slice(0,PROGRESS_WEEKS_VISIBLE), older=weeks.slice(PROGRESS_WEEKS_VISIBLE);
  var avg=scoreN?Math.round(scoreSum/scoreN):null;
  function tile(lbl,val,danger){ return '<div class="pr-wk-tile"><div class="pr-wk-tl">'+lbl+'</div><div class="pr-wk-tv"'+(danger?' style="color:#c62828"':'')+'>'+val+'</div></div>'; }
  var html=head+'<span style="margin-left:auto;font-weight:400;font-size:12px;color:var(--text-muted)">από '+progressShortDate(rows[0].date)+'/'+rows[0].date.slice(0,4)+' · '+weeks.length+' εβδομάδες</span></div>';
  html+='<div class="pr-wk-tiles">'
    +tile('Μ.Ο. σκορ',avg==null?'—':avg+'%')
    +tile('Μέρες με καταχώρηση',daysWith+' / '+daysTotal)
    +tile('Εβδ. ≥ '+PROGRESS_GOOD_MIN+'%',goodWeeks+' / '+weeks.length)
    +tile('Εβδ. χωρίς τίποτα',emptyWeeks,emptyWeeks>0)
    +'</div>';
  html+='<div class="pr-wk-scroll"><table class="pr-wk-t"><thead><tr><th>Εβδομάδα</th><th>Δε Τρ Τε Πε Πα Σα Κυ</th><th>Διατροφή</th><th title="Μέσο ποσοστό του στόχου νερού (π.χ. 6 από 12 ποτήρια = 50%)">Νερό</th><th>Συμπλ.</th><th>Σκορ</th>'+(showGym?'<th title="Προπονήσεις: έγιναν / προγραμματισμένες (+ εξτρά). Δεν μετράει στο σκορ.">🏃 Γυμν.</th>':'')+'</tr></thead>'
    +'<tbody>'+visible.map(rowHtml).join('')+'</tbody>'
    +(older.length?'<tbody id="pr-wk-older" style="display:none">'+older.map(rowHtml).join('')+'</tbody>':'')
    +'</table></div>';
  if(older.length){
    var lbl='Δες και τις '+older.length+' παλιότερες εβδομάδες ▾';
    html+='<button type="button" class="pr-wk-more" data-label="'+esc(lbl)+'" onclick="progressToggleOlderWeeks(this)">'+lbl+'</button>';
  }
  html+='<div class="pr-wk-legend"><span><span class="pr-wk-d pr-wk-dg"></span>τήρησε όλους τους στόχους</span><span><span class="pr-wk-d pr-wk-da"></span>μερικώς</span><span><span class="pr-wk-d pr-wk-dr"></span>χαμηλή (&lt;'+PROGRESS_LOW_MAX+'%)</span><span><span class="pr-wk-d pr-wk-de"></span>χωρίς καταχώρηση</span><span>🗓 ραντεβού</span><span>— χωρίς στόχο</span></div>'
    +(showGym?'<div class="pr-wk-legend" style="margin-top:4px"><span>🏃 κάτω από κάθε μέρα:</span><span><span class="pr-wk-g pr-wk-gd"></span>προπόνηση έγινε</span><span><span class="pr-wk-g pr-wk-gm"></span>προγραμματισμένη, δεν σημειώθηκε</span><span><span class="pr-wk-g pr-wk-gx"></span>εξτρά (εκτός προγράμματος)</span><span>· δεν μετράει στο σκορ</span></div>':'');
  return html+'</div>';
}

// ── 🔄 Αντικαταστάσεις γευμάτων (2026-10-12, μετά από mockup) ────────────────────────────────
// Ο πελάτης πατά «Αυτό έφαγα» σε μια εναλλακτική στο link (plan.html) → το meals map της ημέρας
// (client_meal_log, Cloud.mealLogFor) κρατά {a,n,o,s,f} αντί για true. Εδώ: σύνολα, πίνακας
// ημέρα × γεύμα, ειδοποίηση για γεύμα που αλλάζει συνέχεια και λίστα «παλιό → νέο».
var PROGRESS_SWAP_FLAG_MIN=3;     // ίδιο γεύμα αντικατεστάθη ≥ τόσες φορές στις 4 εβδ. ⇒ ειδοποίηση
var PROGRESS_SWAP_DAYS=['Δε','Τρ','Τε','Πε','Πα','Σα','Κυ'];
var _progressSwapRange='week';    // 'week' | '4w'
var _progressSwapFlags={};        // clientId → [flag] της τελευταίας σχεδίασης (για τα κουμπιά)
function progressSwapSetRange(id,r){ _progressSwapRange=r; openProgressClient(id); }
function progressSwapKey(s,o){ return (s||'')+'|'+(o||''); }
// Μέρες με ημερομηνία ≤ σήμερα, από `weeks` εβδομάδες πίσω μέχρι την τρέχουσα (Δευ→Κυρ).
function progressSwapDates(weeks){
  var today=ckDayKey(new Date()), out=[];
  for(var off=-(weeks-1);off<=0;off++) ckWeekDates(off).forEach(function(k){ if(k<=today) out.push(k); });
  return out;
}
// Πόσα γεύματα είχε η μέρα: meals_total του check-in, αλλιώς το τρέχον πλάνο εκείνης της ημέρας.
function progressSwapMealsTotal(c,ck,key){
  if(ck && ck.meals_total) return ck.meals_total;
  var wd=(new Date(key+'T00:00:00').getDay()+6)%7;
  if(typeof pmxIsMix==='function' && pmxIsMix(c)) return pmxDayMeals(c,wd).length;   // 🧩 Μενού: θέσεις από τους στόχους, όχι το κρυμμένο weekPlan
  return ((c.weekPlan||{})[wd]||[]).length;
}
function progressSwapStats(c,dates,log,ckByDate,firstKey){
  var st={planned:0,alt:0,missed:0,total:0,swaps:[]};
  dates.forEach(function(k){
    if(!firstKey || k<firstKey) return;                 // πριν την πρώτη καταχώρηση — δεν μετράει
    var tot=progressSwapMealsTotal(c,ckByDate[k],k), m=log[k]||{};
    st.total+=tot;
    for(var j=0;j<tot;j++){
      var v=m[j];
      // 🧩 v.mx = πιάτο/ιδέα από το Μενού επιλογών: ακολούθησε το μενού, ΔΕΝ είναι αντικατάσταση
      if(v && typeof v==='object' && !v.mx){ st.alt++; st.swaps.push({date:k,idx:j,s:v.s||'',o:v.o||'',n:v.n||'',f:v.f||[]}); }
      else if(v) st.planned++;
      else st.missed++;
    }
  });
  st.swaps.sort(function(a,b){ return a.date<b.date?1:(a.date>b.date?-1:a.idx-b.idx); });
  return st;
}
// Γεύματα που αντικαθίστανται συχνά (4 εβδ.) — εκτός όσων ο διαιτολόγος «αγνόησε» στο ίδιο ή
// μικρότερο πλήθος (c.swapFlagDismissed[key]=πλήθος): ξαναεμφανίζονται μόνο αν συνεχίσει να αλλάζει.
function progressSwapFlags(c,swaps4w){
  var g={};
  swaps4w.forEach(function(x){
    var key=progressSwapKey(x.s,x.o);
    var e=g[key]||(g[key]={key:key,s:x.s,o:x.o,count:0,to:{}});
    e.count++;
    var t=e.to[x.n]||(e.to[x.n]={n:x.n,count:0,f:x.f});
    t.count++; if(x.f && x.f.length) t.f=x.f;
  });
  var dis=c.swapFlagDismissed||{};
  return Object.keys(g).map(function(k){ return g[k]; })
    .filter(function(e){ return e.count>=PROGRESS_SWAP_FLAG_MIN && !(dis[e.key]>=e.count); })
    .map(function(e){
      var tos=Object.keys(e.to).map(function(n){ return e.to[n]; }).sort(function(a,b){ return b.count-a.count; });
      e.top=tos[0]; e.others=tos.slice(1);
      return e;
    })
    .sort(function(a,b){ return b.count-a.count; });
}
// Γεύματα του τρέχοντος c.weekPlan που είναι ΑΚΡΙΒΩΣ αυτό που αντικαθίσταται (ίδιο slot + ίδιος τίτλος).
function progressSwapPlanMatches(c,s,o){
  var hits=[], wp=c.weekPlan||{};
  for(var d=0;d<7;d++) (wp[d]||[]).forEach(function(m,mi){
    if(m && (m.name||'')===s && mealShortTitle(m.foods)===o) hits.push({d:d,mi:mi});
  });
  return hits;
}
function progressSwapApply(id,fi){
  var c=clients.find(function(x){return x.id===id;});
  var fl=(_progressSwapFlags[id]||[])[fi];
  if(!c || !fl || !fl.top || !fl.top.f || !fl.top.f.length) return;
  var hits=progressSwapPlanMatches(c,fl.s,fl.o);
  if(!hits.length){ alert('Το γεύμα «'+fl.o+'» δεν υπάρχει πια στο τρέχον πλάνο — μάλλον το έχεις ήδη αλλάξει.'); return; }
  var dayNames=hits.map(function(h){return PROGRESS_SWAP_DAYS[h.d];}).join(', ');
  if(!confirm('Το '+fl.s+' «'+fl.o+'» θα γίνει «'+fl.top.n+'» σε '+hits.length+' ημέρα/ες ('+dayNames+'), με τις ίδιες θερμίδες.\n\nΣυνέχεια;')) return;
  hits.forEach(function(h){
    var meal=c.weekPlan[h.d][h.mi];
    var kcal=calculateMealKcal(meal.foods);
    var foods=fl.top.f.map(function(p){ return {n:p[0], g:p[1]}; });
    var scaled=scalePlan([{name:meal.name,foods:foods}],null,[{k:kcal}])[0];
    meal.foods=scaled.foods;
  });
  save();
  if(typeof showSuccessToast==='function') showSuccessToast('Άλλαξε σε '+hits.length+' ημέρα/ες. Ξαναδημοσίευσε το link για να το δει ο πελάτης.');
  openProgressClient(id);
}
function progressSwapNote(id,fi){
  var c=clients.find(function(x){return x.id===id;});
  var fl=(_progressSwapFlags[id]||[])[fi];
  if(!c || !fl) return;
  if(!c.dietologistNotes) c.dietologistNotes=[];
  c.dietologistNotes.push({date:new Date().toISOString().slice(0,10),
    note:'🔄 Αλλάζει συχνά το '+fl.s+' «'+fl.o+'» ('+fl.count+' φορές σε 4 εβδ.)'+(fl.top?', συνήθως με «'+fl.top.n+'»':'')+' — να το συζητήσουμε στο ραντεβού.'});
  save();
  if(typeof showSuccessToast==='function') showSuccessToast('Προστέθηκε στο ιστορικό του πελάτη.');
  openProgressClient(id);
}
function progressSwapDismiss(id,fi){
  var c=clients.find(function(x){return x.id===id;});
  var fl=(_progressSwapFlags[id]||[])[fi];
  if(!c || !fl) return;
  if(!c.swapFlagDismissed) c.swapFlagDismissed={};
  c.swapFlagDismissed[fl.key]=fl.count;
  save();
  openProgressClient(id);
}
function progressSwapsHtml(c,ckRows){
  var head='<div class="hm-card pr-sw" style="margin-bottom:14px"><div class="hm-card-title">🔄 Αντικαταστάσεις γευμάτων';
  var log=(window.Cloud && window.Cloud.mealLogFor)?window.Cloud.mealLogFor(c):{};
  var logKeys=Object.keys(log).sort();
  var firstKey=[ckRows.length?ckRows[0].date:null, logKeys[0]||null].filter(Boolean).sort()[0]||null;
  if(!firstKey) return head+'</div><div class="hm-empty">Δεν υπάρχουν ακόμα καταγραφές γευμάτων από το link.</div></div>';
  var ckByDate=ckRowsByDate(ckRows);
  var st=progressSwapStats(c,progressSwapDates(_progressSwapRange==='4w'?4:1),log,ckByDate,firstKey);
  var st4=_progressSwapRange==='4w'?st:progressSwapStats(c,progressSwapDates(4),log,ckByDate,firstKey);
  var flags=progressSwapFlags(c,st4.swaps);
  _progressSwapFlags[c.id]=flags;
  var cid=c.id;
  function rb(r,lbl){ return '<button type="button" class="pr-sw-rb'+(_progressSwapRange===r?' on':'')+'" onclick="progressSwapSetRange(\''+cid+'\',\''+r+'\')">'+lbl+'</button>'; }
  var html=head+'<span style="margin-left:auto;display:flex;gap:4px">'+rb('week','Αυτή η εβδομάδα')+rb('4w','4 εβδομάδες')+'</span></div>';
  function pct(n){ return st.total?' <small>· '+Math.round(n/st.total*100)+'%</small>':''; }
  html+='<div class="pr-wk-tiles">'
    +'<div class="pr-wk-tile"><div class="pr-wk-tl">Όπως στο πλάνο</div><div class="pr-wk-tv">'+st.planned+' <small>/ '+st.total+'</small></div></div>'
    +'<div class="pr-wk-tile"><div class="pr-wk-tl">Με εναλλακτική</div><div class="pr-wk-tv" style="color:var(--teal)">'+st.alt+pct(st.alt)+'</div></div>'
    +'<div class="pr-wk-tile"><div class="pr-wk-tl">Δεν τσεκαρίστηκαν</div><div class="pr-wk-tv"'+(st.missed?' style="color:#8a5b00"':'')+'>'+st.missed+'</div></div>'
    +'</div>';
  // Ειδοποιήσεις για γεύματα που αλλάζουν συνέχεια (πάντα με βάση τις 4 εβδ.)
  flags.slice(0,3).forEach(function(fl,fi){
    var canApply=fl.top && fl.top.f && fl.top.f.length && progressSwapPlanMatches(c,fl.s,fl.o).length;
    html+='<div class="pr-sw-flag">'
      +'<div class="pr-sw-flag-t">⚠️ Το '+esc(fl.s)+' «'+esc(fl.o)+'» αντικαταστάθηκε '+fl.count+' φορές τις τελευταίες 4 εβδομάδες</div>'
      +(fl.top?'<div class="pr-sw-flag-s">Συνήθως με <b>'+esc(fl.top.n)+'</b> ('+fl.top.count+(fl.top.count===1?' φορά':' φορές')+')'
        +(fl.others.length?' · '+fl.others.map(function(t){return esc(t.n)+' ('+t.count+')';}).join(', '):'')+'</div>':'')
      +'<div class="pr-sw-flag-a">'
      +(canApply?'<button type="button" class="hm-action-btn" onclick="progressSwapApply(\''+cid+'\','+fi+')">Βάλε «'+esc(fl.top.n)+'» στο πλάνο</button>':'')
      +'<button type="button" class="hm-action-btn" style="background:#fff;color:#8a5b00;border:1px solid #f0d998" onclick="progressSwapNote(\''+cid+'\','+fi+')">📝 Σημείωσέ το για το ραντεβού</button>'
      +'<button type="button" class="pr-sw-link" onclick="progressSwapDismiss(\''+cid+'\','+fi+')">Αγνόησε</button>'
      +'</div></div>';
  });
  // Πίνακας ημέρα × γεύμα της τρέχουσας εβδομάδας
  var wk=ckWeekDates(0), today=ckDayKey(new Date());
  var maxN=0, rowLbl=[];
  wk.forEach(function(k){ maxN=Math.max(maxN,progressSwapMealsTotal(c,ckByDate[k],k)); });
  for(var j=0;j<maxN;j++){
    var lbl='';
    for(var d=0;d<7 && !lbl;d++){ var m=((c.weekPlan||{})[d]||[])[j]; if(m&&m.name) lbl=m.name; }
    rowLbl.push(lbl||('Γεύμα '+(j+1)));
  }
  if(maxN){
    html+='<div class="pr-sw-sub">Ποια γεύματα έφαγε αυτή την εβδομάδα</div><div class="pr-wk-scroll"><table class="pr-sw-grid"><thead><tr><th></th>'
      +PROGRESS_SWAP_DAYS.map(function(d){return '<th>'+d+'</th>';}).join('')+'</tr></thead><tbody>';
    for(var r=0;r<maxN;r++){
      html+='<tr><td class="pr-sw-rl">'+esc(rowLbl[r])+'</td>';
      wk.forEach(function(k){
        var tot=progressSwapMealsTotal(c,ckByDate[k],k);
        if(k>today || r>=tot || k<firstKey){ html+='<td><span class="pr-sw-c pr-sw-cf"></span></td>'; return; }
        var v=(log[k]||{})[r];
        if(v && typeof v==='object' && !v.mx) html+='<td><span class="pr-sw-c pr-sw-ca" title="Εναλλακτική: '+esc(v.n||'')+'">↻</span></td>';
        else if(v) html+='<td><span class="pr-sw-c pr-sw-cp" title="Όπως στο πλάνο"></span></td>';
        else html+='<td><span class="pr-sw-c pr-sw-cn" title="Δεν τσεκαρίστηκε"></span></td>';
      });
      html+='</tr>';
    }
    html+='</tbody></table></div>'
      +'<div class="pr-wk-legend"><span><span class="pr-sw-c pr-sw-cp"></span>όπως στο πλάνο</span><span><span class="pr-sw-c pr-sw-ca">↻</span>εναλλακτική</span><span><span class="pr-sw-c pr-sw-cn"></span>δεν τσεκαρίστηκε</span></div>';
  }
  // Λίστα «παλιό → νέο»
  html+='<div class="pr-sw-sub">Λίστα αντικαταστάσεων'+(_progressSwapRange==='4w'?' (4 εβδομάδες)':' (αυτή η εβδομάδα)')+'</div>';
  if(!st.swaps.length){
    html+='<div class="hm-empty">Καμία αντικατάσταση'+(_progressSwapRange==='4w'?' τις τελευταίες 4 εβδομάδες.':' αυτή την εβδομάδα.')+'</div>';
  } else {
    // Πάτημα σε γραμμή ⇒ πλάνο ↔ τι έφαγε (progress-insights.js, 2026-10-22).
    var hasDet=typeof piSwapDetailHtml==='function';
    html+=st.swaps.map(function(x){
      var wd=(new Date(x.date+'T00:00:00').getDay()+6)%7;
      var row='<span class="pr-sw-when">'+PROGRESS_SWAP_DAYS[wd]+' '+progressShortDate(x.date)+' · '+esc(x.s)+'</span>'
        +'<span class="pr-sw-from">'+esc(x.o)+'</span><span class="pr-sw-arrow">→</span><span class="pr-sw-to">'+esc(x.n)+'</span>';
      if(!hasDet) return '<div class="pr-sw-row">'+row+'</div>';
      return '<details class="pr-sw-det"><summary class="pr-sw-row" title="Δες τι ακριβώς έφαγε">'+row+'</summary>'+piSwapDetailHtml(c,x)+'</details>';
    }).join('');
  }
  if(typeof piSwapPrefsHtml==='function') html+=piSwapPrefsHtml(st4.swaps);
  return html+'</div>';
}

// ── Λεπτομέρεια πελάτη ───────────────────────────────────────────────────────────────────────
// Καθαρά προβολή: για να απαντήσεις σε κάτι (σημείωση/feedback/ραντεβού), πάει στο tab όπου ήδη
// ζει αυτή η ενέργεια — δεν ξαναγράφουμε reply/resolve εδώ (θα ήταν 2ο σημείο με το ίδιο state).
function progressBuildTimeline(c){
  var items=[];
  try{
    collectAllClientMessages().filter(function(m){return m.c.id===c.id;}).forEach(function(m){
      if(m.type==='note') items.push({date:m.date,icon:'💬',title:'Σημείωση πελάτη',detail:esc(m.noteRaw)});
      else items.push({date:m.date,icon:'⭐',title:'Χαμηλή αξιολόγηση πλάνου',detail:'Εβδομάδα '+esc(m.date)});
    });
  }catch(e){}
  (c.appointments||[]).forEach(function(a){
    items.push({date:a.date,icon:'🗓',title:'Ραντεβού'+(a.flagged?' 🚩':''),detail:esc(a.notes||'')});
  });
  (c.weightLog||[]).forEach(function(w){
    items.push({date:w.date,icon:'⚖️',title:'Μέτρηση',detail:w.weight+' kg'+(w.bf>0?' · '+w.bf+'% λίπος':'')});
  });
  // Phase 8, ιδέα #1 (μετά από 3ο mockup): δικές σου σημειώσεις (c.dietologistNotes, βλ.
  // progressAddNote) — ξεχωριστές από τις 💬 που στέλνει ο πελάτης από το portal, με e.mine=true
  // ώστε το progressTimelineHtml να τις τονίσει (τεαλ πλαίσιο + ετικέτα "εσύ").
  (c.dietologistNotes||[]).forEach(function(n){
    items.push({date:n.date,icon:'📝',title:'Σημείωση διαιτολόγου',detail:esc(n.note),mine:true});
  });
  // Phase 8, ιδέα #3: ορόσημο ΤΡΕΧΟΝΤΟΣ πλάνου — δεν υπάρχει πουθενά στο app ιστορικό ΠΑΛΙΟΤΕΡΩΝ
  // πλάνων (κάθε νέο genPlan αντικαθιστά το c.weekPlan χωρίς backup, μόνο το undo/redo stack το
  // κρατά και μόνο μέχρι το reload) — οπότε δείχνουμε μία μόνο εγγραφή για το τωρινό πλάνο, με το
  // ΙΔΙΟ apptCurrentKcalTarget που ήδη δείχνει το "📝 Ραντεβού" (appointments/appointments.js).
  if(c.planGeneratedAt){
    var kcalNow=(typeof apptCurrentKcalTarget==='function')?apptCurrentKcalTarget(c):null;
    items.push({date:new Date(c.planGeneratedAt).toISOString().slice(0,10),icon:'📋',title:'Τρέχον πλάνο δημιουργήθηκε',detail:kcalNow?('🎯 '+kcalNow+' kcal/ημ'):'',milestone:true});
  }
  items.sort(function(a,b){return a.date<b.date?1:(a.date>b.date?-1:0);});
  return items;
}
// Χειροκίνητη προσθήκη σημείωσης ΔΙΑΙΤΟΛΟΓΟΥ στο ιστορικό πελάτη (idea #1) — τοπικό πεδίο,
// c.dietologistNotes:[{date,note}], ίδιο μοτίβο "guard-init array + push + sort by date" με το
// c.weightLog/c.appointments (client-editor/tracker.js, appointments/appointments.js). Σαρώνεται
// στο ίδιο whole-blob save() με τα υπόλοιπα — δεν χρειάζεται ξεχωριστό Cloud-sync, όπως ούτε εκείνα.
function progressAddNote(id){
  var input=document.getElementById('progress-note-input');
  var text=input?input.value.trim():'';
  if(!text) return;
  var c=clients.find(function(x){return x.id===id;});
  if(!c) return;
  if(!c.dietologistNotes) c.dietologistNotes=[];
  c.dietologistNotes.push({date:new Date().toISOString().slice(0,10),note:text});
  save();
  openProgressClient(id);
}
// Idea #5 (mockup συζήτησης 2026-09-15): έδειχνε σιωπηλά μόνο τα πρώτα 60 γεγονότα — για έναν
// παλιό πελάτη τα παλιότερα απλά εξαφανίζονταν χωρίς ένδειξη ότι υπάρχουν κι άλλα. Αντί για νέο
// "Δες παλιότερα" κουμπί, ΕΠΑΝΑΧΡΗΣΙΜΟΠΟΙΕΙ το ήδη υπάρχον homeCard (tabs/home-diets.js) — το ίδιο
// component που δείχνει τις κάρτες της Αρχικής: πάνω από maxRows, ΟΛΑ τα γεγονότα μπαίνουν σε
// scrollable σώμα με το συνολικό πλήθος ως badge, αντί να κόβονται. Το δικό του σχόλιο εξηγεί γιατί
// ΟΧΙ ένα "+N ακόμα"/κουμπί: δοκιμάστηκε παλιότερα στην Αρχική και δεν πατιόταν.
// Idea #1: quick-add πάνω από το ίδιο το ιστορικό — ίδιο σημείο αλήθειας με progressAddNote
// παραπάνω, ένα input+κουμπί, Enter ή κλικ στέλνουν το ίδιο.
function progressAddNoteHtml(id){
  return '<div class="hm-card" style="margin-bottom:10px;display:flex;gap:8px">'
    +'<input type="text" id="progress-note-input" placeholder="Πρόσθεσε σημείωση (π.χ. τηλεφώνησα, είπε ότι...)" style="flex:1;padding:7px 10px;border:1px solid #e0e0e0;border-radius:10px;font-size:12px;font-family:inherit" onkeydown="if(event.key===\'Enter\')progressAddNote(\''+id+'\')">'
    +'<button type="button" class="hm-action-btn" style="flex-shrink:0" onclick="progressAddNote(\''+id+'\')">📝 Πρόσθεσε</button>'
    +'</div>';
}
function progressTimelineHtml(items,clientId){
  // addNoteHtml μπαίνει ΕΞΩ από το homeCard (δεν δέχεται extra περιεχόμενο στον τίτλο του, μόνο
  // title/rows/moreLabel/variant/maxRows) — ξεχωριστό block ακριβώς πάνω από την κάρτα Ιστορικού.
  var addNoteHtml=clientId?progressAddNoteHtml(clientId):'';
  if(!items.length) return addNoteHtml+'<div class="hm-card"><div class="hm-card-title">🗂 Ιστορικό</div><div class="hm-empty">Κανένα καταγεγραμμένο γεγονός ακόμα.</div></div>';
  // e.mine (Phase 8, ιδέα #1): δικές σου σημειώσεις σε τεαλ πλαίσιο + ετικέτα "εσύ", ξεχωριστές με
  // την πρώτη ματιά από τα 💬 που στέλνει ο πελάτης. e.milestone (ιδέα #3): ουδέτερο γκρι φόντο,
  // δεν είναι ούτε δικό σου ούτε του πελάτη — απλά ένα σύστημα-γεγονός (νέο πλάνο).
  var rows=items.map(function(e){
    var rowStyle='cursor:default;align-items:flex-start'
      +(e.mine?';background:#f0f7f7;border-left:3px solid var(--teal);padding-left:5px;border-radius:6px':'')
      +(e.milestone?';background:#fafcfc;border-radius:6px':'');
    return '<div class="hm-row" style="'+rowStyle+'">'
      +'<span style="width:20px;flex-shrink:0">'+e.icon+'</span>'
      +'<span style="flex:1;min-width:0"><b style="font-size:12px">'+e.title+(e.mine?' <span style="font-size:12px;font-weight:700;color:var(--teal);background:#e2eee5;padding:1px 6px;border-radius:999px;margin-left:4px">εσύ</span>':'')+'</b>'
      +(e.detail?'<div class="hm-row-sub" style="white-space:normal">'+e.detail+'</div>':'')
      +'</span>'
      +'<span class="hm-row-sub">'+esc(e.date)+'</span>'
      +'</div>';
  });
  return addNoteHtml+((typeof homeCard==='function')?homeCard('🗂 Ιστορικό',rows,null,'info',20):'<div class="hm-card"><div class="hm-card-title">🗂 Ιστορικό</div>'+rows.join('')+'</div>');
}
// Χειροκίνητη καταγραφή επικοινωνίας — για επαφή ΕΚΤΟΣ app (τηλεφώνημα, δια ζώσης) που καμία από
// τις υπάρχουσες WhatsApp/email συναρτήσεις δεν θα καταγράψει μόνη της.
function progressMarkContactedNow(id){
  var c=clients.find(function(x){return x.id===id;});
  if(!c) return;
  markDietologistContacted(c);
  save();
  openProgressClient(id);
}
function openProgressClient(id){
  var c=clients.find(function(x){return x.id===id;});
  var main=document.getElementById('main');
  if(!c || !main) return;
  _progressOpenId=id;
  // Χωρίς c.shareToken gate: πελάτης με απενεργοποιημένο λινκ κρατά το ιστορικό των παλιών του λινκ.
  var rows=(window.Cloud && window.Cloud.checkinsFor)?window.Cloud.checkinsFor(c):[];
  var expDays=progressDaysUntilExpiry(c);
  var planTxt=expDays==null?'Χωρίς ενεργό πλάνο':(expDays<0?'Το πλάνο έχει λήξει':'Ενεργό πλάνο · λήγει σε '+expDays+' ημέρες');
  var contactDays=c.lastDietologistContact?Math.floor((Date.now()-c.lastDietologistContact)/86400000):null;
  var contactTxt=contactDays==null?'Καμία καταγεγραμμένη επικοινωνία ακόμα':('📞 Τελ. επικοινωνία: '+(contactDays===0?'σήμερα':'πριν '+contactDays+' ημέρες'));
  var isMuted=progressIsMuted(c);
  var html='<div class="hm-wrap">';
  html+='<div class="hm-title"><span onclick="renderProgress()" style="cursor:pointer;color:var(--teal);font-weight:600;font-size:14px">← Πίσω σε όλους</span></div>';
  html+='<div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;flex-wrap:wrap">'
    +'<div class="hm-avatar'+(isMuted?'':' hm-avatar-teal')+'" style="width:40px;height:40px;font-size:15px">'+initials(c.name)+'</div>'
    +'<div><div style="font-size:17px;font-weight:700">'+esc(c.name||'')+(c.group?' <span class="cc-group-tag">🏷️ '+esc(c.group)+'</span>':'')+'</div>'
    +'<div class="hm-row-sub">'+esc(planTxt)+' · '+esc(contactTxt)+(isMuted?' · <span style="color:var(--text-muted)">🔇 Σε σίγαση · '+progressMuteLabel(c)+'</span>':'')+'</div></div>'
    +'<div style="margin-left:auto;display:flex;gap:8px;flex-wrap:wrap">'
    +'<button type="button" class="hm-action-btn" style="background:#f0f7f7;color:var(--teal)" title="Κατέγραψε επικοινωνία εκτός app (τηλέφωνο, δια ζώσης)" onclick="progressMarkContactedNow(\''+c.id+'\')">📞 Σημείωσε επικοινωνία</button>'
    +'<button type="button" class="hm-action-btn" style="background:#f0f7f7;color:var(--teal)" title="Άνοιγμα στα Μηνύματα" onclick="progressOpenMessages(\''+escJsAttr(c.name)+'\')">✉️ Μηνύματα</button>'
    +progressMuteButtonHtml(c,false)
    +'<button type="button" class="hm-action-btn" onclick="selectClient(\''+c.id+'\');swTab(1)">Άνοιγμα πλήρους καρτέλας</button>'
    +'</div></div>';
  html+=progressAdherenceChartPanel(c,rows);
  html+=progressWeeklyConsistencyHtml(c,rows);
  if(typeof progressSkipsHtml==='function') html+=progressSkipsHtml(c,rows);
  html+=(typeof pmxIsMix==='function' && pmxIsMix(c))?progressMixHtml(c,rows):progressSwapsHtml(c,rows);   // 🧩 Μενού επιλογών: τι διάλεξε
  if(typeof progressRejectsHtml==='function') html+=progressRejectsHtml(c);
  if(typeof progressSuppsHtml==='function') html+=progressSuppsHtml(c);
  if(typeof progressShopHtml==='function') html+=progressShopHtml(c);
  html+=(typeof progressWeightPanelHtml==='function')?progressWeightPanelHtml(c):'';
  html+='<div style="margin-top:14px">'+progressTimelineHtml(progressBuildTimeline(c),c.id)+'</div>';
  html+='</div>';
  main.innerHTML=html;
  // Λίστα αγορών + ονόματα συμπληρωμάτων ζουν στο snapshot του λινκ — φέρνεται μία φορά ανά πελάτη
  // (cache, και null σε αποτυχία ώστε να μη ξαναζητιέται), μετά ξαναζωγραφίζουμε αν είμαστε ακόμα εδώ.
  if(window.Cloud && typeof Cloud.fetchPublishedSnapshot==='function'){
    Cloud.fetchPublishedSnapshot(c).then(function(got){
      if(got && curTab===10 && _progressOpenId===id) openProgressClient(id);
    }).catch(function(){});
  }
}

// ── Phase 4 (2026-09-15, μετά από mockup συζήτησης): γράφημα βάρους αντί για το διπλό panel ──────
// Το openProgressClient καλούσε ΑΥΤΟΥΣΙΟ το buildClientProgressHtml εδώ (score/streak/πυλώνες
// τρέχουσας εβδομάδας/4-εβδ. μπάρες/14-ημ. sparkline) — όλα ήδη καλυμμένα, και σε μεγαλύτερο βάθος
// χρόνου, από το progressAdherenceChartPanel ΑΠΟ ΠΑΝΩ του στην ίδια σελίδα. Το μόνο πραγματικά
// μοναδικό κομμάτι ήταν το weightStrip (δήλωση βάρους πελάτη vs δική σου μέτρηση) — τώρα ξεχωριστή
// συνάρτηση (clientWeightStripHtml, client-editor/form-controls.js) ώστε να μη ξαναγραφτεί εδώ. Το
// γράφημα βάρους στον χρόνο χρησιμοποιεί το ΙΔΙΟ γενικό sparkline component (apptSparkline,
// appointments/appointments.js) που ήδη σχεδιάζει το γράφημα στόχου θερμίδων στο "📝 Ραντεβού" —
// όχι νέο chart-εργαλείο. buildClientProgressHtml παραμένει άθικτο ως fallback (appointments.js).
// Phase 8, ιδέα #2 (μετά από 3ο mockup): "πόσο μένει μέχρι τον στόχο" αντί μόνο για το raw Δ βάρους.
// clientGoalWeightSummary (lib/helpers.js) είναι το ΙΔΙΟ helper με την κάρτα "🎯 Στόχος βάρους" στο
// "📝 Ραντεβού" (appointments/appointments.js, εξήχθη από εκεί) — ώστε το νούμερο να μην μπορεί ποτέ
// να αποκλίνει ανάμεσα στα δύο tabs. Κενό όταν δεν υπάρχει c.goalWeight ή καμία μέτρηση ακόμα.
function progressGoalProgressHtml(c){
  var s=(typeof clientGoalWeightSummary==='function')?clientGoalWeightSummary(c):null;
  if(!s) return '';
  var barHtml=s.goalPct!=null
    ?'<div style="height:7px;border-radius:99px;background:#E2EEE5;overflow:hidden;margin-top:6px"><div style="height:100%;width:'+s.goalPct+'%;background:'+(s.goalDone?'var(--good)':'var(--teal)')+'"></div></div>'
    :'';
  return '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:#f0f7f7;border-radius:10px;padding:10px 14px;margin-bottom:10px">'
    +'<div><div style="font-size:20px;font-weight:700;color:var(--teal)">'+s.lastWeight+' kg</div><div style="font-size:12px;color:var(--text-muted)">τελευταία μέτρηση</div></div>'
    +'<div style="flex:1;min-width:140px">'+barHtml+'<div style="font-size:12px;color:var(--text-muted);margin-top:4px"><b style="color:'+(s.goalDone?'var(--good)':'var(--teal)')+'">'+s.goalTxt+'</b>'+(s.goalPct!=null?' · '+s.goalPct+'% της διαδρομής προς τον στόχο ('+c.goalWeight+' kg)':' · στόχος '+c.goalWeight+' kg')+'</div></div>'
    +'</div>';
}
function progressWeightPanelHtml(c){
  var wl=(c.weightLog||[]).filter(function(w){return w.weight>0;});
  var stripHtml=(typeof clientWeightStripHtml==='function')?clientWeightStripHtml(c):'';
  var goalHtml=progressGoalProgressHtml(c);
  if(wl.length<2) return (stripHtml||goalHtml)?('<div class="tracker-section"><div class="tracker-head">⚖️ Βάρος</div>'+goalHtml+stripHtml+'</div>'):'';
  var vals=wl.map(function(w){return w.weight;});
  var mn=Math.min.apply(null,vals), mx=Math.max.apply(null,vals);
  if(mn===mx){mn-=1;mx+=1;}
  var chart=(typeof apptSparkline==='function')?apptSparkline(wl,'weight','#025857','Βάρος (kg) — τελευταίες '+wl.length+' μετρήσεις',mn,mx):'';
  return '<div class="tracker-section"><div class="tracker-head">⚖️ Βάρος</div>'+goalHtml+stripHtml+chart+'</div>';
}

// ── Phase 3: μίκρυνση του παλιού per-client panel ───────────────────────────────────────────────
// Το "📝 Ραντεβού" tab (buildAppointmentsHtml, js/appointments/appointments.js) καλούσε ΑΥΤΟΥΣΙΟ το
// buildClientProgressHtml εκεί — σκορ/streak/πυλώνες/4-εβδ. μπάρες/14-ημ. sparkline, τα ΙΔΙΑ που
// τώρα δείχνει πλήρη το tab "📈 Πρόοδος (και σε μεγαλύτερο βάθος, 10 εβδ.). Δύο πλήρη αντίγραφα του
// ίδιου panel σε δύο tabs δεν προσθέτουν κάτι, απλά διπλασιάζουν τι πρέπει να προσέχεις όταν αλλάζει
// κάτι εκεί. Αυτό αντικαθιστά εκείνη την κλήση με μια συμπτυγμένη περίληψη (σκορ/trend/streak) +
// λινκ για το πλήρες ιστορικό — ό,τι είναι ΜΟΝΑΔΙΚΟ στο Ραντεβού (π.χ. "↔️ Από το προηγούμενο
// ραντεβού", clientLogsPanelHtml/planFeedbackPanelHtml με τα δικά τους reply/resolve κουμπιά) μένει
// εκεί ανέγγιχτο.
function progressCompactSummaryHtml(c){
  if(!c.shareToken) return '';
  var openLink='<a href="javascript:void(0)" onclick="swTab(10);openProgressClient(\''+c.id+'\')" style="font-size:12px;font-weight:600;color:var(--teal);white-space:nowrap">Πλήρες ιστορικό (γράφημα 10 εβδ., timeline) →</a>';
  var rows=(window.Cloud&&window.Cloud.checkinsFor)?window.Cloud.checkinsFor(c):[];
  if(!rows.length){
    return '<div class="tracker-section"><div class="tracker-head" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">'
      +'<span>📲 Πρόοδος πελάτη (portal)</span>'+openLink+'</div>'
      +'<div style="font-size:12px;color:#888;padding:6px 0">Ο πελάτης δεν έχει κάνει ακόμα check-in στο πλάνο του.</div></div>';
  }
  var byDate=ckRowsByDate(rows);
  var score=ckWeekScore(byDate,0), prevScore=ckWeekScore(byDate,-1), streak=ckStreak(byDate);
  var trendChip='';
  if(score!=null && prevScore!=null){
    var dS=score-prevScore;
    if(dS>=CK_TREND_MIN_PP) trendChip=' <span style="font-size:12px;font-weight:700;color:var(--good)">▲ +'+dS+'</span>';
    else if(dS<=-CK_TREND_MIN_PP) trendChip=' <span style="font-size:12px;font-weight:700;color:#c62828">▼ '+dS+'</span>';
  }
  return '<div class="tracker-section">'
    +'<div class="tracker-head" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">'
    +'<span>📲 Πρόοδος πελάτη (portal)</span>'+openLink+'</div>'
    +'<div style="font-size:13px"><b style="font-size:20px;color:#025857">'+(score==null?'—':score+'%')+'</b> σκορ εβδομάδας'+trendChip
    +' &nbsp; 🔥 <b>'+streak+'</b> μέρες σερί</div></div>';
}

// Badge sidebar "📈 Πρόοδος" — πελάτες με σήμα προσοχής (χαμηλή τήρηση ή σταμάτησαν). Το "🌱 πρώτη
// εβδομάδα"/"⏳ λήγει πλάνο" ΔΕΝ μετράνε εδώ (δεν είναι επείγοντα, ίδιο σκεπτικό με το γιατί δεν
// μπαίνουν στο homeClientsNeedingAttention). Ίδια πηγή δεδομένων με τη λίστα/KPI — δεν μπορεί να
// δείξει διαφορετικό νούμερο απ' ό,τι βλέπεις ανοίγοντας το tab.
function updateProgressNavBadge(){
  var n=0;
  try{ n=progressRosterData().filter(function(x){return x.flags.indexOf('low')>-1 || x.flags.indexOf('gone')>-1;}).length; }catch(e){ n=0; }
  var txt=n>99?'99+':String(n);
  ['progress-nav-badge','progress-nav-badge-mobile'].forEach(function(id){
    var el=document.getElementById(id);
    if(!el) return;
    el.textContent=txt;
    el.style.display=n>0?'inline-block':'none';
  });
  if(typeof setMoreNavBadgeCount==='function') setMoreNavBadgeCount('progress', n);
}
