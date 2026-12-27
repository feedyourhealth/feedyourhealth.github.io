// js/client-editor/modals.js
// The pop-up modals reachable from the client editor / plan view, extracted verbatim
// from js/app-part4.js (module split wave 36): the recipe-ingredients modal
// (showRecipeModal/closeRecipeModal), the micronutrient detail modal
// (openMicroModal/closeMicroModal), and the supplement picker
// (toggleSuppCheckbox, openSupplementModal/closeSupplementModal,
// saveSupplementSelection, getSupplementNameFromId, buildDynamicSupplementHtml).
// Pure fn declarations, no load-time code. showRecipeModal is fired from plan-gen/
// week-table.js + food-lib-favorites.js onclick strings; buildDynamicSupplementHtml
// calls detectMicronutrientGaps/matchSupplementsToGaps (calc/micronutrients.js) — all
// runtime. Loads right after app-part4.js.

/* Recipe Modal Display */
function showRecipeModal(foodName){
  var food=FOODS[foodName];
  var rxModal=(typeof FYH_RECIPE_EXPAND!=='undefined')&&FYH_RECIPE_EXPAND[foodName];
  if((!food||!food.ingredients)&&!rxModal){showErrorToast('Δεν υπάρχουν συστατικά για αυτό το τρόφιμο');return;}

  var modal=document.getElementById('recipe-modal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='recipe-modal';
    modal.className='recipe-modal hidden';
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-modal','true');
    document.body.appendChild(modal);
  }

  var ingHtml='';
  if(food&&food.ingredients){
    food.ingredients.forEach(function(ing){
      var prep=ing.prep?' <span class="recipe-ingredient-prep">('+ing.prep+')</span>':'';
      var unit=ing.unit?' '+ing.unit:'';
      var size=ing.size?' '+ing.size:'';
      ingHtml+='<div class="recipe-ingredient-row">'
        +'<span class="recipe-ingredient-name">'+ing.item+'</span>'
        +'<span class="recipe-ingredient-qty">'+ing.qty+unit+size+'</span>'
        +prep
        +'</div>';
    });
  } else if(rxModal){
    // FYH/expandable recipe → derive readable list from its ingredients (name + grams)
    rxModal.ing.forEach(function(ing){
      ingHtml+='<div class="recipe-ingredient-row">'
        +'<span class="recipe-ingredient-name">'+ing.n+'</span>'
        +'<span class="recipe-ingredient-qty">'+ing.g+'g</span>'
        +'</div>';
    });
  }

  var timeHtml=(food&&food.time)?'<div class="recipe-time">⏱️ Χρόνος: '+food.time+'</div>':'';

  modal.innerHTML='<div class="recipe-modal-content">'
    +'<div class="recipe-modal-title">'
    +'<span>'+foodName+'</span>'
    +'<button class="recipe-modal-close" onclick="closeRecipeModal()">&times;</button>'
    +'</div>'
    +'<div class="recipe-ingredients">'+ingHtml+'</div>'
    +timeHtml
    +'</div>';

  modal.classList.remove('hidden');
  modal.addEventListener('click',function(e){
    if(e.target===modal)closeRecipeModal();
  });
}

function closeRecipeModal(){
  var modal=document.getElementById('recipe-modal');
  if(modal)modal.classList.add('hidden');
}

/* Micronutrients Modal */
function openMicroModal(){
  var c=getC();
  if(!c||!c.weekPlan){
    showErrorToast('Δημιουργήστε πρώτα ένα πλάνο');
    return;
  }

  var modal=document.getElementById('micro-modal');
  if(!modal){
    modal=document.createElement('div');
    modal.id='micro-modal';
    modal.className='micro-modal';
    modal.setAttribute('role','dialog');
    modal.setAttribute('aria-modal','true');
    document.body.appendChild(modal);
  }

  var microHtml=getMicronutrientHtml(c);
  modal.innerHTML='<div class="micro-modal-content">'
    +'<div class="micro-modal-header">'
    +'<h2 style="margin:0;color:#025857;">📊 Μικροθρεπτικά & Κρίσιμες Στόχοι</h2>'
    +'<button onclick="closeMicroModal()" style="background:#ff6b35;padding:8px 12px;border:none;border-radius:4px;cursor:pointer;color:white;font-weight:bold;font-size:14px;padding:8px 12px;">✕ Κλείσιμο</button>'
    +'</div>'
    +'<div id="micro-modal-content" style="overflow-y:auto;max-height:calc(85vh - 80px);">'+microHtml+'</div>'
    +'</div>';

  modal.style.display='flex';
  modal.addEventListener('click',function(e){
    if(e.target===modal)closeMicroModal();
  });
}

function closeMicroModal(){
  var modal=document.getElementById('micro-modal');
  if(modal)modal.style.display='none';
}

/* Toggle supplement checkbox - custom checkbox handler */
function toggleSuppCheckbox(containerEl){
  var suppId=containerEl.getAttribute('data-supp-id');
  var checkbox=document.getElementById(suppId);
  if(!checkbox)return;

  // Toggle the checkbox
  checkbox.checked=!checkbox.checked;

  // Get current state
  var isChecked=checkbox.checked;

  // Update visual appearance
  var checkboxDiv=containerEl.querySelector('.supp-visual-checkbox');
  if(checkboxDiv){
    // Update checkmark
    if(isChecked){
      if(!checkboxDiv.querySelector('span')){
        var checkmark=document.createElement('span');
        checkmark.style.cssText='width:14px;height:14px;display:flex;align-items:center;justify-content:center;color:white;font-size:12px;font-weight:bold;';
        checkmark.textContent='✓';
        checkboxDiv.appendChild(checkmark);
      }
      checkboxDiv.style.background='#025857';
    } else {
      var checkmark=checkboxDiv.querySelector('span');
      if(checkmark)checkmark.remove();
      checkboxDiv.style.background='white';
    }
  }

  // Update border color based on checkbox state
  var borderColor=isChecked?'#4caf50':'#ff6b35';
  containerEl.style.borderLeftColor=borderColor;
}

// Γράφοντας δόση η γραμμή τικάρεται μόνη της
function suppDoseTyped(inp){
  var row=inp.closest('[data-supp-id]');
  var cb=row&&document.getElementById(row.getAttribute('data-supp-id'));
  if(cb&&!cb.checked&&inp.value.trim()) toggleSuppCheckbox(row);
}

/* Supplement Suggestions Modal */
// _lastGapBasedRecs: the gap-based recommendation objects (with .timing, from
// matchSupplementsToGaps) currently shown in #supp-modal, indexed the same as their
// checkbox id ('supp_'+idx) — saveSupplementSelection() reads back from here instead of
// re-parsing the rendered HTML, so timing/dose survive the save (see that function).
var _lastGapBasedRecs=[];

function openSupplementModal(){
  try {
    var c=getC();
    if(!c || !c.weekPlan){
      showErrorToast('Δημιουργήστε πρώτα ένα πλάνο');
      return;
    }

    console.log('[DEBUG] openSupplementModal - Client loaded, weekPlan exists');

    var modal=document.getElementById('supp-modal');
    if(!modal){
      modal=document.createElement('div');
      modal.id='supp-modal';
      modal.className='supp-modal';
      modal.setAttribute('role','dialog');
      modal.setAttribute('aria-modal','true');
      document.body.appendChild(modal);
      console.log('[DEBUG] openSupplementModal - Modal div created');
    }

    // ═════ GENERATE DYNAMIC RECOMMENDATIONS FROM GAP ANALYSIS ═════
    console.log('[DEBUG] openSupplementModal - Calling getWeekMicronutrients');
    var weekAnalysis=getWeekMicronutrients(c.weekPlan);

    console.log('[DEBUG] openSupplementModal - Calling detectMicronutrientGaps');
    var gaps=detectMicronutrientGaps(weekAnalysis, c);

    console.log('[DEBUG] openSupplementModal - Calling matchSupplementsToGaps');
    var gapBasedRecs=matchSupplementsToGaps(gaps, SUPPS);
    // Αποθηκευμένες από εδώ (νέες ή παλιές) χωρίς κενό στο τωρινό πλάνο: γραμμή χωρίς κενά, αλλιώς δεν θα υπήρχε πού να αλλάξει η δόση
    (c.selectedSupplements||[]).forEach(function(s){
      if(!s||!(s.src==='gap'||isOldGapSupp(s))) return;
      var id=suppKey(s.supplement);
      if(!gapBasedRecs.some(function(r){return r.supplement_id===id;}))
        gapBasedRecs.push({supplement:s.supplement, supplement_id:id, gaps:[], timing:{t:s.timing||''}});
    });
    _lastGapBasedRecs=gapBasedRecs;

    // ═════ COMBINE WITH STATIC RECOMMENDATIONS ═════
    console.log('[DEBUG] openSupplementModal - Calling buildDynamicSupplementHtml');
    var suppHtml=buildDynamicSupplementHtml(c, gapBasedRecs, gaps);
    console.log('[DEBUG] openSupplementModal - HTML built, length:', suppHtml.length);

    modal.innerHTML='<div class="supp-modal-content">'
      +'<div class="supp-modal-header">'
      +'<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">'
      +'<div>'
      +'<h2 style="margin:0;color:#025857;">💊 Προτάσεις Συμπληρωμάτων (Βάσει Ανάλυσης)</h2>'
      +'<p style="font-size:12px;color:#666;margin:4px 0 0;">Κενά από την ανάλυση του πλάνου — τη δόση τη γράφεις εσύ. Συνδυάζονται στο PDF με όσα ήδη παίρνει ο πελάτης (Tab 1, «💊 Συμπληρώματα»).</p>'
      +'</div>'
      +'<button onclick="closeSupplementModal()" style="background:#025857;padding:8px 12px;border:none;border-radius:4px;cursor:pointer;color:white;font-weight:bold;font-size:14px;white-space:nowrap;">✕ Κλείσιμο</button>'
      +'</div>'
      +'</div>'
      +'<div id="supp-modal-content" style="overflow-y:auto;max-height:calc(85vh - 120px);">'+suppHtml+'</div>'
      +'</div>';

    console.log('[DEBUG] openSupplementModal - Modal innerHTML set');

    modal.style.display='flex';
    console.log('[DEBUG] openSupplementModal - Modal display set to flex');

    modal.addEventListener('click',function(e){
      if(e.target===modal)closeSupplementModal();
    });

    console.log('[DEBUG] openSupplementModal - COMPLETE - Modal should be visible');
  } catch(err) {
    console.error('[ERROR] openSupplementModal failed:', err.message);
    console.error('[ERROR] Stack:', err.stack);
    showErrorToast('Σφάλμα κατά το άνοιγμα του προτάσεων συμπληρωμάτων: ' + err.message);
  }
}

function closeSupplementModal(){
  var modal=document.getElementById('supp-modal');
  if(modal)modal.style.display='none';
}

// Save selected supplements to client
function saveSupplementSelection(){
  var c=getC();
  if(!c){
    showErrorToast('Δημιουργήστε πρώτα ένα πλάνο');
    return;
  }

  // Get all checked checkboxes — read the recommendation straight from _lastGapBasedRecs
  // (indexed by the 'supp_N' checkbox id) rather than re-parsing the rendered HTML: the
  // current buildDynamicSupplementHtml markup has no <label>, so the old label-scraping
  // version below never matched anything and silently saved zero supplements.
  var checkboxes=document.querySelectorAll('#supp-modal input.supp-checkbox:checked');
  var selectedSupps=[];

  var noDose=[], noUnit=[];
  checkboxes.forEach(function(cb){
    var idx=parseInt((cb.id||'').split('_')[1],10);
    var rec=_lastGapBasedRecs[idx];
    if(!rec)return;

    // Σίδηρος: ποτέ δόση από εδώ — μόνο «έλεγχος φερριτίνης» (SUPP_IRON_TXT, app-part5.js), στη γλώσσα του πελάτη
    if(rec.supplement_id==='iron'){
      selectedSupps.push({supplement:rec.supplement, dose:SUPP_IRON_TXT.el, note:'ironFerritin', info:'', timing:'', src:'gap'});
      return;
    }
    var inp=document.getElementById('supp_dose_'+idx);
    var dose=inp?inp.value.trim():'';
    if(!dose){ noDose.push(rec.supplement); return; }
    if(/^[\d\s.,\-–]+$/.test(dose)){ noUnit.push(rec.supplement); return; }
    // info κενό: τα κενά του πλάνου τα βλέπει μόνο ο διαιτολόγος
    selectedSupps.push({supplement:rec.supplement, dose:dose, info:'', timing:(rec.timing&&rec.timing.t)||'', src:'gap'});
  });

  if(noUnit.length){
    showErrorToast('Γράψε και μονάδα στη δόση (π.χ. mg, mcg, g): '+noUnit.join(', '));
    return;
  }

  // Σύγκριση με suppKey («Ψευδάργυρος» = «Ψευδάργυρος (Zinc)»). Η νέα δόση αντικαθιστά κάθε άλλη εγγραφή του ίδιου
  // συμπληρώματος. Χωρίς νέα δόση φεύγει μόνο ό,τι μπήκε από εδώ (src:'gap') και ξετικαρίστηκε· βασική λίστα και
  // παλιές υπολογισμένες εγγραφές (isOldGapSupp) μένουν ως έχουν.
  var candidates=_lastGapBasedRecs.map(function(rec){return suppKey(rec.supplement);});
  var replaced=selectedSupps.map(function(s){return suppKey(s.supplement);});
  var before=c.selectedSupplements||[];
  var keep=before.filter(function(s){
    var k=suppKey(s.supplement);
    if(replaced.indexOf(k)>-1) return false;
    return s.src!=='gap' || candidates.indexOf(k)===-1;
  });
  if(!selectedSupps.length && keep.length===before.length){
    showErrorToast(noDose.length?'Χωρίς δόση δεν αποθηκεύεται: '+noDose.join(', '):'Επιλέξτε τουλάχιστον ένα συμπλήρωμα');
    return;
  }

  // Save to client
  c.selectedSupplements=keep.concat(selectedSupps);
  save();

  // Show success message
  showSuccessToast('✅ Επιλογή αποθηκεύτηκε! ' + selectedSupps.length + ' συμπληρώματα από την ανάλυση.'
    + (noDose.length?' Χωρίς δόση, δεν αποθηκεύτηκαν: '+noDose.join(', ')+'.':''));

  // Close modal and update display
  closeSupplementModal();
  // Η φόρμα «💊 Συμπληρώματα» (Tab 1) δεν ξαναχτίζεται αλλιώς: με παλιά τικ, το «Εφαρμογή» της θα έσβηνε ό,τι μόλις αποθηκεύτηκε
  var formSec=document.getElementById('sec-suppsec');
  if(formSec&&typeof _inlSuppsSection==='function') formSec.outerHTML=_inlSuppsSection(c);
  renderWeekTable();
}

// ══════════════════════════════════════════════════════════════════════════════
// STRATEGY A: TWO-LEVEL SUPPLEMENT SYSTEM - Helper function to get supplement names
// ══════════════════════════════════════════════════════════════════════════════
function getSupplementNameFromId(suppId){
  var supp=SUPPS.find(function(s){return s.id===suppId;});
  return supp ? supp.name : '';
}

// ══════════════════════════════════════════════════════════════════════════════
// BUILD DYNAMIC SUPPLEMENT RECOMMENDATIONS FROM GAP ANALYSIS
// ══════════════════════════════════════════════════════════════════════════════
function buildDynamicSupplementHtml(c, gapBasedRecs, gaps){
  var html='';
  var savedSupps=c.selectedSupplements||[];

  // STRATEGY A: Get currently taken supplements (Page 1)
  var currentSupps=c.supps||[];
  var currentSuppNames={};
  currentSupps.forEach(function(suppId){
    var name=getSupplementNameFromId(suppId);
    if(name) currentSuppNames[name]=suppId;
  });

  // STRATEGY A: Show current supplements summary
  if(currentSupps.length > 0){
    html += '<div style="background:#e8f5e9;border-left:4px solid #4caf50;padding:12px;margin-bottom:15px;border-radius:4px;">';
    html += '<h4 style="color:#2e7d32;margin-top:0;margin-bottom:8px;">✓ Συμπληρώματα που παίρνετε ήδη</h4>';
    var currentSuppsList=currentSupps.map(function(id){var n=getSupplementNameFromId(id);return n&&isHiddenSupp(id)?n+' ('+SUPP_HIDDEN_FLAG+')':n;}).filter(function(n){return n;}).join(', ');
    html += '<p style="font-size:12px;color:#555;margin:0;">'+currentSuppsList+'</p>';
    html += '</div>';
  }

  // SECTION 1: GAP-BASED RECOMMENDATIONS (from actual meal plan analysis)
  html += '<div style="background:#fff3e0;border-left:4px solid #e65100;padding:15px;margin-bottom:20px;border-radius:4px;">';
  html += '<h3 style="color:#e65100;margin-top:0;">🎯 Προτάσεις Βάσει Ανάλυσης Διατροφής</h3>';
  html += '<p style="font-size:12px;color:#666;margin-bottom:10px;">Τικάρετε και γράψτε τη δόση. Χωρίς δόση δεν αποθηκεύεται (⭐ = παίρνετε ήδη):</p>';

  if(gapBasedRecs.length > 0){
    if(!gapBasedRecs.some(function(r){return r.gaps.length;})) html += '<div style="font-size:12px;color:#2e7d32;margin-bottom:8px;">✅ Κανένα κενό στο τωρινό πλάνο. Παρακάτω όσα έχουν ήδη αποθηκευτεί από εδώ.</div>';
    gapBasedRecs.forEach(function(rec, idx){
      // STRATEGY A: Check if this recommendation overlaps with current supplements
      var alreadyTaking=rec.supplement && currentSuppNames.hasOwnProperty(rec.supplement);

      var suppId='supp_'+idx;
      var recKey=suppKey(rec.supplement);
      var saved=selectedSuppFor(c,recKey);
      var isChecked=!!(saved&&saved.src==='gap');
      var borderColor=alreadyTaking?'#4caf50':'#ff6b35';

      // Build the container
      html += '<div data-supp-id="'+suppId+'" style="padding:10px;background:var(--card-bg);margin-bottom:10px;border-radius:4px;border-left:3px solid '+borderColor+';display:flex;align-items:center;gap:12px;'+(alreadyTaking?'opacity:0.8;':'')+'transition:border-color 0.2s;cursor:pointer;" onclick="toggleSuppCheckbox(this)">';

      // Hidden native checkbox for form submission
      html += '<input type="checkbox" id="'+suppId+'" '+( isChecked ? 'checked' : '')+' style="display:none;" class="supp-checkbox">';

      // Custom visible checkbox
      html += '<div class="supp-visual-checkbox" style="flex-shrink:0;display:flex;align-items:center;justify-content:center;width:24px;height:24px;border:2px solid '+(alreadyTaking?'#4caf50':'#025857')+';border-radius:4px;background:'+(isChecked?'#025857':'white')+';transition:all 0.2s;position:relative;">';
      if(isChecked) html += '<span style="width:14px;height:14px;display:flex;align-items:center;justify-content:center;color:white;font-size:12px;font-weight:bold;">✓</span>';
      html += '</div>';

      // Content
      html += '<div style="flex:1;min-width:0;">';
      html += '<div style="cursor:pointer;font-weight:bold;color:'+(alreadyTaking?'#2e7d32':'#e65100')+';font-size:13px;display:block;user-select:none;margin-bottom:4px;">';
      html += esc(rec.supplement);
      if(alreadyTaking) html += ' <span style="background:#e8f5e9;color:#2e7d32;padding:2px 6px;border-radius:3px;font-size:12px;font-weight:600;margin-left:6px;">⭐ Παίρνετε ήδη</span>';
      html += '</div>';
      rec.gaps.forEach(function(g){
        html += '<div class="supp-gap-line" style="font-size:12px;color:#666;margin-top:3px;">📊 ' + esc(gapLineText(g)) + '</div>';
      });
      if(rec.supplement_id==='iron'){
        html += '<div class="supp-iron-note" style="font-size:12px;font-weight:600;color:#b71c1c;margin-top:5px;">🩸 ' + esc(SUPP_IRON_TXT.el) + '</div>';
      } else {
        // Προσυμπληρώνεται μόνο ό,τι έγραψε ο ίδιος ο διαιτολόγος (src:'gap')· ποτέ δόση καταλόγου ή παλιού υπολογισμού
        html += '<div style="margin-top:5px;font-size:12px;color:#333;">Δόση: <input type="text" id="supp_dose_'+idx+'" class="supp-dose" maxlength="80" value="'+esc(saved&&saved.src==='gap'?saved.dose:'')+'" placeholder="ποσότητα και μονάδα" aria-label="Δόση '+esc(rec.supplement)+'" onclick="event.stopPropagation()" oninput="suppDoseTyped(this)" style="width:190px;max-width:100%;padding:5px 7px;border:1px solid var(--border-light);border-radius:4px;font-size:12px;"></div>';
      }
      savedSupps.filter(function(s){return s&&s.src!=='gap'&&suppKey(s.supplement)===recKey;}).forEach(function(s){
        var old=isOldGapSupp(s), iron=recKey==='iron';
        html += '<div class="supp-saved-note" style="font-size:12px;color:#8a5a00;margin-top:4px;">'
          + (old?'⚠️ Αποθηκευμένη δόση από τον παλιό αυτόματο υπολογισμό: '+esc(s.dose||'—')+' — δεν εμφανίζεται στον πελάτη, '+(iron?'τίκαρε για να μπει το κείμενο φερριτίνης':'γράψε νέα δόση')
            :'ℹ️ Στη βασική λίστα («💊 Συμπληρώματα»)'+(iron?'':': '+esc(s.dose||'—')+' — μένει, εκτός αν γράψεις δόση εδώ')) + '</div>';
      });
      if(rec.timing&&rec.timing.t&&rec.supplement_id!=='iron'){
        html += '<div style="font-size:12px;color:#666;margin-top:2px;">⏰ ' + rec.timing.t + '</div>';
      }
      if(rec.interactions && rec.interactions.length > 0){
        html += '<div style="font-size:12px;color:#d32f2f;margin-top:2px;">⚠️ Λάβετε σε διαφορετικές ώρες (2+ ώρες): ' + rec.interactions.join(', ') + '</div>';
      }
      if(alreadyTaking){
        html += '<div style="font-size:12px;background:#c8e6c9;color:#2e7d32;padding:4px 6px;margin-top:4px;border-radius:3px;">ℹ️ Αυτό το συμπλήρωμα είναι ήδη στο σχέδιό σας από τη Σελίδα 1</div>';
      }
      html += '</div></div>';
    });
  } else {
    html += '<div style="padding:10px;background:#e8f5e9;border-radius:4px;color:#2e7d32;font-size:12px;">';
    html += '✅ Εξαιρετική κάλυψη! Δεν εντοπίστηκαν σημαντικές ελλείψεις στη διατροφή σας.';
    html += '</div>';
  }

  html += '</div>';

  // SECTION 2: GENERAL GUIDELINES (based on diet type)
  html += '<div style="background:var(--panel-bg);padding:15px;border-radius:4px;margin-bottom:20px;">';
  html += '<h3 style="color:#666;margin-top:0;">📖 Γενικές Κατευθυντήριες (Τύπος Διατροφής)</h3>';

  // Add static recommendations from getSupplementRecommendations
  var staticRecs = getSupplementRecommendations(c);
  html += staticRecs;

  html += '</div>';

  // SECTION 3: SAVE SELECTION BUTTON
  html += '<div style="background:#E2EEE5;padding:15px;border-radius:4px;border-left:4px solid #025857;">';
  html += '<button onclick="saveSupplementSelection()" style="background:#025857;color:white;padding:12px 20px;border:none;border-radius:5px;cursor:pointer;font-weight:bold;font-size:14px;width:100%;margin-bottom:10px;">';
  html += '✅ Αποθήκευση Επιλογής στο Πλάνο';
  html += '</button>';
  html += '<p style="font-size:12px;color:#666;margin:0;">Τα επιλεγμένα συμπληρώματα θα εμφανιστούν στο PDF εξαγωγή και στο πλάνο διατροφής.</p>';
  html += '</div>';

  return html;
}

