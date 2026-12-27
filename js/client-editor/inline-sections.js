// js/client-editor/inline-sections.js
// Unfolds the five "modal" settings (Χρόνοι Γευμάτων / Προπονήσεις MET / Διατροφή /
// Ιατρικές Συνθήκες / Συμπληρώματα) into inline collapsible section-cards inside the
// s1 tab's #modal-btns-grid container — same collapse pattern (getSecState/toggleSec +
// preview line) as Βασικά/Ανθρωπομετρία. The dietitian tabs down the page once instead
// of opening five modals.
//
// The section BODIES reuse the exact input IDs the existing modal save functions read
// (meal-breakfast…, dietType-modal, chk-*-modal, medications-modal, supp checkboxes),
// so each "✓ Εφαρμογή" button just calls the existing saveMealTimes / saveDietSettings /
// saveMedicalConditions (unchanged — their closeXModal() calls are no-ops with no modal
// in the DOM) plus a renderMain() where the save fn doesn't already do one. Supplements
// gets a thin applySuppsInline() because savePage1Supplements() is hard-scoped to the
// #supp-selector-modal element it also hides on save.
//
// The modal openers stay defined (one internal caller: saveFoodPicker's stale-count
// refresh) but no button opens them anymore. Loads right after overview.js.

function _inlSecHd(key, icon, title, previewWhenCollapsed){
  var st=(typeof getSecState==='function' && typeof getC==='function' && getC()) ? getSecState(getC()) : {};
  var collapsed=!!st[key];
  return '<div class="section-header sec-collapse-hd" onclick="toggleSec(\''+key+'\')">'
    +'<div><span class="section-icon">'+icon+'</span>'+title
    +(collapsed?'<div class="sec-collapse-preview">'+esc(previewWhenCollapsed||'')+'</div>':'')
    +'</div><span class="sec-chevron'+(collapsed?'':' open')+'">▸</span></div>';
}
function _inlSecBodyOpen(key){
  var st=(typeof getSecState==='function' && typeof getC==='function' && getC()) ? getSecState(getC()) : {};
  return '<div id="sec-'+key+'-body" style="display:'+(st[key]?'none':'block')+'">';
}
function _inlApplyBtn(onclick){
  return '<div style="margin-top:12px;text-align:right"><button type="button" class="btn primary" style="font-size:12px;padding:8px 16px" onclick="'+onclick+'">✓ Εφαρμογή</button></div>';
}

// ── Χρόνοι Γευμάτων ─────────────────────────────────────────────────────────
function _inlMealTimesSection(c){
  var mt=c.mealTimes||{};
  var preview=[mt.breakfast||'—', mt.lunch||'—', mt.dinner||'—'].join(' · ');
  var row=function(id,icon,label,dflt){
    return '<div><label style="font-weight:600;font-size:12px;color:var(--text-strong);display:block;margin-bottom:3px">'+icon+' '+label+'</label>'
      +'<input type="time" id="'+id+'" value="'+(mt[id.replace('meal-','')]||dflt)+'" style="width:100%;padding:7px;border:1px solid var(--border-light);border-radius:5px;font-size:13px"></div>';
  };
  return '<div class="section-card" id="sec-mealtimes">'
    +_inlSecHd('mealtimes','⏱️','Χρόνοι Γευμάτων', mt.breakfast?preview:'προεπιλογή')
    +_inlSecBodyOpen('mealtimes')
    +'<div style="background:#E2EEE5;padding:9px 11px;border-radius:6px;margin-bottom:12px;font-size:12px;color:#025857">💡 Εμφανίζονται στο link/PDF του πελάτη.</div>'
    +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">'
      +row('meal-breakfast','🌅','Πρωινό','07:00')
      +row('meal-snack','🥤','Πρωινό ενδιάμεσο','10:00')
      +row('meal-lunch','🍽️','Μεσημέρι','13:00')
      +row('meal-snack2','🍎','Απογευματινό ενδιάμεσο','16:00')
      +row('meal-dinner','🌙','Βράδυ','19:00')
      +row('meal-snack3','🥪','Έξτρα ενδιάμεσο (3ο)','21:00')
    +'</div>'
    +_inlApplyBtn('saveMealTimes();renderMain()')
    +'</div></div>';
}

// ── Προπονήσεις (MET) — buildMetHtml self-wires via upd/save + renderMain ────
function _inlMetSection(c,t){
  var n=(c.metActivities||[]).length;
  return '<div class="section-card" id="sec-mettrain">'
    +_inlSecHd('mettrain','🏃','Προπονήσεις (MET)', n?(n+' δραστηριότητ'+(n===1?'α':'ες')):'χωρίς — απλός πολλαπλασιαστής (PAL)')
    +_inlSecBodyOpen('mettrain')
    +'<div style="background:#E2EEE5;padding:9px 11px;border-radius:6px;margin-bottom:12px;font-size:12px;color:#025857">💡 Συγκεκριμένες δραστηριότητες για ακριβέστερο υπολογισμό θερμίδων. Για 2 προπονήσεις/μέρα, πρόσθεσε 2 με διαφορετική ώρα.</div>'
    +buildMetHtml(c,t)
    +'</div></div>';
}

// ── Διατροφή & Αποκλεισμοί ──────────────────────────────────────────────────
var _INL_DIET_OPTS=[['normal','🍗 Κανονική'],['vegetarian','🥬 Χορτοφαγική'],['vegan','🌱 Vegan'],['keto','⚡ Κετογονική'],['bodybuilding_clean','🏋️ Bodybuilding Clean'],['intermittent_fasting','⏰ Intermittent Fasting'],['orthodox_fasting','✝️ Ορθόδοξη Νηστεία'],['kids_10_14','👧 Παιδιά 10-14'],['mediterranean','🫒 Μεσογειακή']];
var _INL_DIET_LBL={normal:'Κανονική',vegetarian:'Χορτοφαγική',vegan:'Vegan',keto:'Κετογονική',bodybuilding_clean:'BB Clean',intermittent_fasting:'IF',orthodox_fasting:'Νηστεία',kids_10_14:'Παιδιά 10-14',mediterranean:'Μεσογειακή'};
function _inlDietSection(c){
  var dt=c.dietType||'normal';
  var nx=(c.foodExclude||[]).length;
  var nAuto=(typeof dietAutoExcludedFoods==='function')?dietAutoExcludedFoods(dt).length:0;
  var nAl=(typeof clientAllergyKeys==='function')?clientAllergyKeys(c).length:0;
  var preview=(nAl?('⚠️ '+nAl+' αλλεργ'+(nAl===1?'ία':'ίες')+' · '):'')+(_INL_DIET_LBL[dt]||dt)+(nAuto?(' · 🔒 '+nAuto+' αυτόματα'):'')+(nx?(' · '+nx+' αποκλεισμ'+(nx===1?'ός':'οί')):'');
  var opts=_INL_DIET_OPTS.map(function(o){return '<option value="'+o[0]+'"'+(dt===o[0]?' selected':'')+'>'+o[1]+'</option>';}).join('');
  return '<div class="section-card" id="sec-dietsec">'
    +_inlSecHd('dietsec','🥗','Διατροφή &amp; αποφυγές', preview)
    +_inlSecBodyOpen('dietsec')
    +((typeof buildAllergyHtml==='function')?buildAllergyHtml(c):'')
    +'<div style="margin-bottom:14px"><label style="font-weight:600;color:var(--text-strong);display:block;margin-bottom:6px;font-size:12px">📋 Τύπος διατροφής</label>'
      +'<select id="dietType-modal" onchange="refreshDietExceptionsSection()" style="width:100%;padding:9px;border:1px solid var(--border-light);border-radius:5px;font-size:13px">'+opts+'</select></div>'
    +'<div id="diet-exceptions-section">'+((typeof buildDietExceptionsHtml==='function')?buildDietExceptionsHtml(dt, c.dietExceptionDays):'')+'</div>'
    +'<div style="margin-bottom:14px"><label style="font-weight:600;color:var(--text-strong);display:block;margin-bottom:6px;font-size:12px">🚫 Αποκλεισμοί τροφών</label>'
      +'<button type="button" onclick="openFoodPickerModal()" style="width:100%;padding:10px;background:#025857;color:#fff;border:none;border-radius:5px;cursor:pointer;font-weight:600;font-size:13px">📋 Επίλεξε τρόφιμα ('+nx+')</button>'
      +'<div style="font-size:12px;color:#666;padding:7px 9px;background:#FFF3E0;border-radius:4px;margin-top:6px">'
      +((c.foodExclude&&c.foodExclude.length)?('✓ '+esc(c.foodExclude.slice(0,4).join(', '))+(c.foodExclude.length>4?'…':'')):'💡 Κάνε κλικ για να επιλέξεις')
      +'</div></div>'
    +'<div style="margin-bottom:4px"><label style="font-weight:600;color:var(--text-strong);display:block;margin-bottom:6px;font-size:12px">💡 Προτιμήσεις</label>'
      +'<textarea id="preferences-modal" oninput="updatePreferencesDetectedHint()" style="width:100%;padding:9px;border:1px solid var(--border-light);border-radius:5px;font-size:13px;height:64px;font-family:inherit" placeholder="π.χ. Όχι κόκκινο κρέας, Περισσότερο ψάρι">'+esc(c.preferences||'')+'</textarea>'
      +'<div id="preferences-detected-hint" style="font-size:12px;color:#025857;margin-top:5px"></div>'
      +'<div style="font-size:12px;color:var(--text-muted);margin-top:2px">Μόνο ρητές φράσεις αποφυγής («Όχι…», «Αποφυγή…») γίνονται αυτόματα αποκλεισμός.</div></div>'
    +_inlApplyBtn('saveDietSettings()')
    +'</div></div>';
}

// ── Ιατρικές Συνθήκες ──────────────────────────────────────────────────────
var _INL_MED_CHK=[['diabetes','🍬 Διαβήτης'],['hypertension','🩸 Υψηλή Πίεση'],['renal','🫘 Νεφρική επιβάρυνση / ΧΝΝ'],['cholesterol','🩸 Υψηλή Χοληστερόλη'],['celiac','🌾 Κοιλιοκάκη'],['ibs','🔄 IBS'],['fodmap','🌿 IBS — Low-FODMAP'],['lactose','🥛 Δυσανεξία Λακτόζης'],['ironDeficiency','🔋 Σιδηροπενία/Αναιμία'],['hydration','💧 Ενυδάτωση & Ηλεκτρολύτες']];
function _inlMedicalSection(c){
  var mc=c.medConditions||{};
  var active=_INL_MED_CHK.filter(function(x){return mc[x[0]];}).map(function(x){return x[1].replace(/^\S+\s/,'');});
  var mens=(c.menstrualCycle==='irregular'||c.menstrualCycle==='absent')?c.menstrualCycle:'regular';
  var preview=active.length?active.join(', '):'— καμία —';
  var chk=_INL_MED_CHK.map(function(x){
    return '<label style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--panel-bg);border-radius:5px;cursor:pointer;font-size:12px;font-weight:600">'
      +'<input type="checkbox" id="chk-'+x[0]+'-modal"'+(mc[x[0]]?' checked':'')+' style="width:16px;height:16px">'
      +'<span style="flex:1">'+x[1]+'</span>'
      +'<button type="button" onclick="event.stopPropagation();event.preventDefault();showMedicalProtocol(\''+x[0]+'\')" style="background:var(--card-bg);border:1px solid #025857;color:#025857;border-radius:4px;padding:3px 7px;font-size:12px;cursor:pointer;white-space:nowrap">📋</button>'
      +'</label>';
  }).join('');
  var mr=function(v,lbl,bg){
    return '<label style="display:flex;align-items:center;gap:8px;padding:7px 9px;background:'+bg+';border-radius:4px;font-size:12px">'
      +'<input type="radio" name="menstrual" value="'+v+'"'+(mens===v?' checked':'')+' style="width:15px;height:15px"><span>'+lbl+'</span></label>';
  };
  return '<div class="section-card" id="sec-medsec">'
    +_inlSecHd('medical','🩺','Ιατρικές Συνθήκες', preview)
    +_inlSecBodyOpen('medical')
    +'<div style="background:#FFEBEE;padding:9px 11px;border-radius:6px;margin-bottom:12px;font-size:12px;color:#c62828">⚠️ Ενεργές συνθήκες → προσαρμογή του πλάνου.</div>'
    +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px">'+chk+'</div>'
    +'<div style="margin-bottom:14px"><label for="medications-modal" style="font-weight:600;color:var(--text-strong);display:block;margin-bottom:6px;font-size:12px">💊 Φάρμακα / συμπληρώματα</label>'
      +'<textarea id="medications-modal" style="width:100%;padding:9px;border:1px solid var(--border-light);border-radius:5px;font-size:13px;height:56px;font-family:inherit" placeholder="π.χ. Λεβοθυροξίνη 50mcg το πρωί — ή κενό">'+esc(c.medications||'')+'</textarea></div>'
    +'<div><label style="font-weight:600;color:var(--text-strong);display:block;margin-bottom:8px;font-size:12px">👩 Μητρικός κύκλος (γυναίκες)</label>'
      +'<div style="display:grid;gap:6px">'
      +mr('regular','✅ Κανονικός','var(--panel-bg)')
      +mr('irregular','⚠️ Ακανόνιστος (Monitor RED-S)','#FFF3E0')
      +mr('absent','🔴 Απών (HIGH RED-S RISK!)','#FFCDD2')
      +'</div></div>'
    +_inlApplyBtn('saveMedicalConditions()')
    +'</div></div>';
}

// ── Συμπληρώματα ───────────────────────────────────────────────────────────
function _inlSuppsSection(c){
  var n=(c.selectedSupplements||[]).length+(c.supps||[]).length;
  var list=(typeof COMMON_SUPPS!=='undefined')?COMMON_SUPPS:[];
  var rows=list.map(function(s,idx){
    var cur=selectedSuppFor(c,s.name), sel=!!cur;
    var fromGap=!!(cur&&cur.src==='gap');   // δόση που έγραψε ο διαιτολόγος στο «💊» του Πλάνου
    return '<label style="display:flex;align-items:flex-start;gap:9px;padding:9px 10px;background:var(--panel-bg);border-radius:5px;cursor:pointer;border:1.5px solid '+(sel?'#025857':'var(--border-light)')+'">'
      +'<input type="checkbox" data-supp-idx="'+idx+'"'+(sel?' checked':'')+' style="width:16px;height:16px;margin-top:2px">'
      +'<div style="flex:1"><div style="font-weight:600;color:var(--text-strong);font-size:12.5px">'+esc(s.name)+'<span style="color:#c62828;font-weight:400">'+esc(suppDietitianFlags(c,suppKey(s.name)))+'</span></div>'
      +'<div style="font-size:12px;color:#666">📋 '+esc(fromGap?cur.dose+' (από την ανάλυση ελλείψεων)':(s.dosage||''))+'</div>'
      +'<div style="font-size:12px;color:var(--text-muted)">⏰ '+esc((fromGap?cur.timing:s.timing)||'—')+'</div></div></label>';
  }).join('');
  return '<div class="section-card" id="sec-suppsec">'
    +_inlSecHd('suppsec','💊','Συμπληρώματα', n?(n+' επιλεγμέν'+(n===1?'ο':'α')):'—')
    +_inlSecBodyOpen('suppsec')
    +oldGapSuppsHtml(c)
    +'<div style="background:#E2EEE5;padding:9px 11px;border-radius:6px;margin-bottom:12px;font-size:12px;color:#025857">💡 Βασικά συμπληρώματα εδώ· τα αθλητικά (ηλεκτρολύτες, gel, καφεΐνη…) στις ομάδες από κάτω, με ώρες λήψης. Προτάσεις βάσει πλάνου: «💊» στην καρτέλα «Πλάνο».</div>'
    +'<div style="display:grid;gap:8px">'+rows+'</div>'
    +_inlSuppsGroupsHtml(c)
    +_inlApplyBtn('applySuppsInline()')
    +'</div></div>';
}

// The full SUPPS catalogue (electrolytes, gels, caffeine, ...) grouped by s.cat, below the
// fixed COMMON_SUPPS list. These toggle c.supps — the same ids the sport box in render-main.js
// writes — so they get timings in «Πρωτόκολλο συμπληρωμάτων», the PDF and the 4-lang plan link.
// Ids already covered by a COMMON_SUPPS row are hidden so nothing can be ticked twice.
var INL_SUPP_HIDDEN_IDS=['iron','multivit','vit_d3','magn','calc','zinc','omega3','creatine'];
var INL_SUPP_GROUPS=[
  {cat:'Pre-Workout',          label:'🏃 Προπόνηση & αγώνας', open:true},
  {cat:'Αμινοξέα & Πρωτεΐνες', label:'💪 Πρωτεΐνες & αμινοξέα'},
  {cat:'Ύπνος & Αποκατάσταση', label:'😴 Αποκατάσταση & ύπνος'},
  {cat:'Βιταμίνες & Μέταλλα',  label:'🧪 Άλλες βιταμίνες'},
  {cat:'Αναβολικά & Ορμόνες',  label:'⚠️ «Boosters» ορμονών', hint:'χαμηλή τεκμηρίωση · κίνδυνος επιμόλυνσης/doping'}
];
function _inlSuppsGroupsHtml(c){
  if(typeof SUPPS==='undefined') return '';
  var have=c.supps||[];
  return INL_SUPP_GROUPS.map(function(g){
    var items=SUPPS.filter(function(s){return s.cat===g.cat&&INL_SUPP_HIDDEN_IDS.indexOf(s.id)===-1
      &&(!isHiddenSupp(s.id)||have.indexOf(s.id)>-1);});   // ⛔ αποσυρμένα: μόνο αν τα έχει ήδη, για να τα βγάλει
    if(!items.length) return '';
    var nSel=items.filter(function(s){return have.indexOf(s.id)>-1;}).length;
    var rows=items.map(function(s){
      var sel=have.indexOf(s.id)>-1;
      var dose=s.dose||((s.timing||[]).filter(function(ti){return ti.d;})[0]||{}).d||'';
      var times=(s.timing||[]).map(function(ti){return ti.t;}).join(' · ');
      return '<label style="display:flex;align-items:flex-start;gap:9px;padding:8px 10px;background:var(--panel-bg);border-radius:5px;cursor:pointer;border:1.5px solid '+(sel?'#025857':'var(--border-light)')+'">'
        +'<input type="checkbox" data-supp-id="'+esc(s.id)+'"'+(sel?' checked':'')+' style="width:16px;height:16px;margin-top:2px">'
        +'<div style="flex:1"><div style="font-weight:600;color:var(--text-strong);font-size:12.5px">'+esc(s.name)+'<span style="color:#c62828;font-weight:400">'+esc(suppDietitianFlags(c,s.id))+'</span></div>'
        +(dose?'<div style="font-size:12px;color:#666">📋 '+esc(dose)+'</div>':'')
        +'<div style="font-size:12px;color:var(--text-muted)">⏰ '+esc(times)+'</div></div></label>';
    }).join('');
    return '<details'+((g.open||nSel)?' open':'')+' style="margin-top:12px">'
      +'<summary style="cursor:pointer;font-weight:700;font-size:12.5px;color:#025857;padding:4px 0">'+g.label
        +(nSel?' <span style="font-weight:600;color:var(--text-muted)">('+nSel+')</span>':'')
        +(g.hint?' <span style="font-weight:400;font-size:12px;color:var(--text-muted)">— '+g.hint+'</span>':'')+'</summary>'
      +'<div style="display:grid;gap:8px;margin-top:8px">'+rows+'</div></details>';
  }).join('');
}

// Faithful copy of savePage1Supplements()'s merge core, scoped to the inline section
// (savePage1Supplements() is hard-wired to the #supp-selector-modal element it also hides).
function applySuppsInline(){
  var c=(typeof getC==='function')?getC():null; if(!c) return;
  var body=document.getElementById('sec-suppsec-body'); if(!body) return;
  var list=(typeof COMMON_SUPPS!=='undefined')?COMMON_SUPPS:[];
  var picked=[];
  body.querySelectorAll('input[type="checkbox"][data-supp-idx]:checked').forEach(function(cb){
    var s=list[parseInt(cb.getAttribute('data-supp-idx'),10)];
    if(s) picked.push(s);
  });
  applyBasicSupps(c,picked);
  // SUPPS catalogue rows → c.supps. Only ids rendered here are touched, so a hidden id the
  // sport box ticked (e.g. creatine) survives.
  if(!c.supps) c.supps=[];
  body.querySelectorAll('input[type="checkbox"][data-supp-id]').forEach(function(cb){
    var id=cb.getAttribute('data-supp-id'), at=c.supps.indexOf(id);
    if(cb.checked&&at===-1) c.supps.push(id);
    else if(!cb.checked&&at>-1) c.supps.splice(at,1);
  });
  if(typeof save==='function') save();
  if(typeof renderMain==='function') renderMain();
  if(typeof showSuccessToast==='function') showSuccessToast('✓ Συμπληρώματα αποθηκεύτηκαν!');
}

// The full #modal-btns-grid replacement — 5 collapsible sections instead of 5 modal buttons.
function buildInlineModalSectionsHtml(c,t){
  if(!c) return '';
  return _inlMealTimesSection(c)
    + _inlMetSection(c,t)
    + _inlDietSection(c)
    + _inlMedicalSection(c)
    + _inlSuppsSection(c);
}
