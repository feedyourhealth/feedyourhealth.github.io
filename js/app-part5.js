// ✅ MICRONUTRIENTS MODAL — παλιά εκδοχή αφαιρέθηκε (dead code, ίδιο όνομα openMicroModal/closeMicroModal
// με το πραγματικό στο js/app-part4.js, το οποίο φορτώνει ΜΕΤΑ και σιωπηλά υπέγραφε αυτό εδώ — ίδιο
// πρότυπο με το confirmDialog duplicate ακριβώς από κάτω). Το ενεργό modal (#micro-modal, δημιουργείται
// δυναμικά) ζει στο js/app-part4.js openMicroModal()/closeMicroModal().

// ✅ TIER 2: CONFIRMATION DIALOG FUNCTIONS — υλοποιημένες πλέον στο js/app-part2.js
// (showConfirmDialog/closeConfirmDialog/executeConfirm). Αυτό εδώ ήταν παλιότερη εκδοχή που
// ποτέ δεν καλούνταν πουθενά (dead code, ίδιο id="confirmDialog" αλλά διαφορετική σειρά params)
// — αφαιρέθηκε γιατί φόρτωνε ΜΕΤΑ το app-part2.js και σιωπηλά υπέγραφε (override) τη σωστή έκδοση.

// ✅ TIER 2: ENHANCED TOAST NOTIFICATIONS
function showSuccessToast(message) {
  var toast = document.getElementById('successToast');
  document.getElementById('successToastText').textContent = message;
  toast.setAttribute('data-show', 'true');
  toast.style.display = 'block';

  // Auto-hide (5s — long enough for the multi-line confirmations toast now carries)
  clearTimeout(toast._hideTimer);
  toast._hideTimer = setTimeout(function() {
    toast.setAttribute('data-show', 'false');
    toast.style.display = 'none';
  }, 5000);
}

// ✅ MODIFIED DELETE CLIENT WITH CONFIRMATION
var _originalDeleteClient = deleteClient;
deleteClient = function(id) {
  var client = clients.find(function(c) { return c.id === id; });
  if(client) {
    showConfirmDialog(
      'Είστε σίγουρο ότι θέλετε να διαγράψετε τον πελάτη "' + (client.name || 'Unnamed') + '";\nΘα μεταφερθεί στους «Διαγραμμένοι» απ\' όπου μπορείς να τον ανακτήσεις όποτε θες.',
      function() {
        _originalDeleteClient(id);
        showSuccessToast('✓ Πελάτης διαγράφηκε με επιτυχία');
      },
      { title: 'Διαγραφή Πελάτη', icon: '🗑️' }
    );
  }
};

// Close confirmation dialog on overlay click
document.addEventListener('DOMContentLoaded', function() {
  var dialog = document.getElementById('confirmDialog');
  if(dialog) {
    dialog.addEventListener('click', function(e) {
      if (e.target === this) {
        closeConfirmDialog();
      }
    });
  }
});

// ✅ TIER 3: DARK MODE FUNCTIONS
function toggleDarkMode() {
  document.body.classList.toggle('dark-mode');
  var isDarkMode = document.body.classList.contains('dark-mode');
  localStorage.setItem('dietologist-dark-mode', isDarkMode ? '1' : '0');
  showSuccessToast(isDarkMode ? '🌙 Dark Mode ενεργοποιήθηκε' : '☀️ Light Mode ενεργοποιήθηκε');
}

function initializeDarkMode() {
  var isDarkMode = localStorage.getItem('dietologist-dark-mode') === '1';
  if(isDarkMode) {
    document.body.classList.add('dark-mode');
  }
}

// ✅ TIER 3: KEYBOARD SHORTCUTS
document.addEventListener('keydown', function(e) {
  // Check if user is typing in an input field
  var isInput = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT';

  // Ctrl+N: New Client
  if(e.ctrlKey && e.key === 'n' && !isInput) {
    e.preventDefault();
    addClient();
    showSuccessToast('✨ Νέος πελάτης δημιουργήθηκε');
  }

  // Ctrl+S: Save (Auto-save is on, but provide visual feedback)
  if(e.ctrlKey && e.key === 's') {
    e.preventDefault();
    showSuccessToast('✓ Αποθηκεύτηκε (Αυτόματη αποθήκευση ενεργή)');
  }

  // Shift+D: Dark Mode Toggle
  if(e.shiftKey && e.key === 'D' && !isInput) {
    e.preventDefault();
    toggleDarkMode();
  }

  // Ctrl+P: Create Plan (routes through genPlanWithUndo so the shortcut gets
  // the same validation/undo-tracking as the button — see audit finding Ε1)
  if(e.ctrlKey && e.key === 'p' && !isInput) {
    e.preventDefault();
    if(!getC()) {
      showErrorToast('Παρακαλώ επιλέξτε πρώτα ένα πελάτη');
      return;
    }
    genPlanWithUndo();
  }

  // Ctrl+?: Show Help
  if(e.ctrlKey && e.key === '?' && !isInput) {
    e.preventDefault();
    toggleKeyboardHelp();
  }
});

function toggleKeyboardHelp() {
  var helpPanel = document.getElementById('keyboardHelpPanel');
  if(helpPanel) {
    helpPanel.style.display = helpPanel.style.display === 'block' ? 'none' : 'block';
  }
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', function() {
  initializeDarkMode();
});

// ✅ PHASE 2: SETTINGS PANEL FUNCTIONS
function toggleSettingsPanel() {
  var panel = document.getElementById('settingsPanel');
  if(panel.style.display === 'none') {
    updateSettingsPanelStats();
    panel.style.display = 'flex';
  } else {
    panel.style.display = 'none';
  }
}

function closeSettingsPanel() {
  document.getElementById('settingsPanel').style.display = 'none';
}

function updateSettingsPanelStats() {
  // Update statistics
  var totalPlans = clients.reduce(function(sum, c) {
    return sum + (c.savedPlans ? c.savedPlans.length : 0);
  }, 0);

  var totalBackups = Object.keys(localStorage).filter(function(key) {
    return key.startsWith('backup_');
  }).length;

  var storageSize = Object.keys(localStorage).reduce(function(sum, key) {
    return sum + (localStorage.getItem(key) || '').length;
  }, 0);

  document.getElementById('statClients').textContent = clients.length;
  document.getElementById('statPlans').textContent = totalPlans;
  document.getElementById('statBackups').textContent = totalBackups;
  document.getElementById('statStorage').textContent = (Math.round(storageSize / 1024 * 10) / 10) + ' KB';

  // Update preferences
  document.getElementById('prefDarkMode').checked = document.body.classList.contains('dark-mode');

  document.getElementById('clinicTel').value = localStorage.getItem('fyh-clinic-tel') || '';
  document.getElementById('clinicWa').value = localStorage.getItem('fyh-clinic-wa') || '';
  document.getElementById('clinicEmail').value = localStorage.getItem('fyh-clinic-email') || '';
}

function toggleDarkModeFromSettings() {
  toggleDarkMode();
}

// Αποθηκεύει τα στοιχεία επικοινωνίας τοπικά ΚΑΙ τα ενημερώνει άμεσα στο Cloud.CLINIC,
// ώστε η επόμενη δημοσίευση πλάνου (χωρίς reload) να τα περιλαμβάνει ήδη — βλ. audit finding Ε16.
function saveClinicContact() {
  var tel = document.getElementById('clinicTel').value.trim();
  var wa = document.getElementById('clinicWa').value.trim();
  var email = document.getElementById('clinicEmail').value.trim();
  localStorage.setItem('fyh-clinic-tel', tel);
  localStorage.setItem('fyh-clinic-wa', wa);
  localStorage.setItem('fyh-clinic-email', email);
  if (window.Cloud && Cloud.CLINIC) {
    Cloud.CLINIC.tel = tel;
    Cloud.CLINIC.wa = wa;
    Cloud.CLINIC.email = email;
  }
  // Σκανδάλισε cloud sync — το _pushNow() διαβάζει τα clinic πεδία από το Cloud.CLINIC (μόλις
  // ενημερώθηκε παραπάνω) και τα ανεβάζει μέσα στο ενιαίο user_data blob, ώστε να ταξιδεύουν
  // μεταξύ συσκευών όπως τα υπόλοιπα δεδομένα.
  try { if (typeof save === 'function') save(); } catch (e) {}
  // Η αποθήκευση γίνεται σιωπηλά σε κάθε onblur — χωρίς αυτό δεν υπάρχει καμία ένδειξη
  // ότι κάτι αποθηκεύτηκε, οπότε έμοιαζε "δεν σώζεται" παρόλο που η τιμή περνούσε κανονικά.
  if (typeof showSuccessToast === 'function') showSuccessToast('✓ Τα στοιχεία επικοινωνίας αποθηκεύτηκαν');
}

// ✅ PHASE 2: BACKUP SYSTEM
function createManualBackup() {
  try {
    var backup = {
      version: '3.0',
      timestamp: new Date().toISOString(),
      date: new Date().toLocaleDateString('el-GR'),
      clients: clients,
      customTemplates: window.customTemplates || [],
      settings: {
        darkMode: document.body.classList.contains('dark-mode'),
        autoSaveInterval: localStorage.getItem('dietologist-autosave-interval') || '30'
      }
    };

    var key = 'backup_' + Date.now();
    localStorage.setItem(key, JSON.stringify(backup));

    // Keep only last 7 backups
    var allBackups = Object.keys(localStorage)
      .filter(function(k) { return k.startsWith('backup_'); })
      .sort()
      .reverse();

    if(allBackups.length > 7) {
      for(var i = 7; i < allBackups.length; i++) {
        localStorage.removeItem(allBackups[i]);
      }
    }

    showSuccessToast('✓ Εφεδρικό αντίγραφο δημιουργήθηκε: ' + backup.date);
    updateSettingsPanelStats();
  } catch(e) {
    showErrorToast('❌ Σφάλμα δημιουργίας εφεδρικού αντιγράφου: ' + e.message);
  }
}

function exportAllDataAsJSON() {
  try {
    var exportData = {
      version: '3.0',
      exportDate: new Date().toISOString(),
      clients: clients,
      customTemplates: window.customTemplates || []
    };

    var jsonString = JSON.stringify(exportData, null, 2);
    var blob = new Blob([jsonString], {type: 'application/json'});
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = 'dietologist_backup_' + Date.now() + '.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showSuccessToast('✓ Δεδομένα εξάχθησαν με επιτυχία');
  } catch(e) {
    showErrorToast('❌ Σφάλμα εξαγωγής: ' + e.message);
  }
}

function showClearCacheConfirm() {
  showConfirmDialog(
    'Διαγραφή Προσωρινής Μνήμης',
    'Αυτό θα διαγράψει ΟΛΕΣ τις αποθηκευμένες πληροφορίες εκτός από τις εφεδρικές. Είστε σίγουρο;',
    '🗑️',
    function() {
      clearAppCache();
    }
  );
}

function clearAppCache() {
  try {
    var backupKeys = Object.keys(localStorage).filter(function(k) {
      return k.startsWith('backup_');
    });

    // Clear everything except backups
    Object.keys(localStorage).forEach(function(key) {
      if(!backupKeys.includes(key)) {
        localStorage.removeItem(key);
      }
    });

    clients = [];
    curId = null;

    showSuccessToast('✓ Προσωρινή μνήμη διαγράφηκε. Σελίδα θα ανανεωθεί...');
    setTimeout(function() {
      location.reload();
    }, 1500);
  } catch(e) {
    showErrorToast('❌ Σφάλμα διαγραφής: ' + e.message);
  }
}

// Show settings panel button when dark mode is active
document.addEventListener('DOMContentLoaded', function() {
  var isDarkMode = localStorage.getItem('dietologist-dark-mode') === '1';
  var settingsToggle = document.getElementById('settingsToggle');
  if(isDarkMode && settingsToggle) {
    settingsToggle.style.display = 'block';
  }
});

// Close settings panel on overlay click
document.addEventListener('DOMContentLoaded', function() {
  var panel = document.getElementById('settingsPanel');
  if(panel) {
    panel.addEventListener('click', function(e) {
      if(e.target === this) {
        closeSettingsPanel();
      }
    });
  }
});

// ✅ PHASE 3: ACCESSIBILITY ENHANCEMENTS
function announceToScreenReaders(message) {
  // Create a live region for screen reader announcements
  var announcement = document.createElement('div');
  announcement.setAttribute('role', 'status');
  announcement.setAttribute('aria-live', 'polite');
  announcement.setAttribute('aria-atomic', 'true');
  announcement.style.position = 'absolute';
  announcement.style.left = '-9999px';
  announcement.textContent = message;

  document.body.appendChild(announcement);

  setTimeout(function() {
    document.body.removeChild(announcement);
  }, 2000);
}

// Keyboard navigation for modals
document.addEventListener('keydown', function(e) {
  // ESC key closes modals
  if(e.key === 'Escape') {
    var confirmDialog = document.getElementById('confirmDialog');
    if(confirmDialog && confirmDialog.style.display !== 'none') {
      closeConfirmDialog();
    }

    var settingsPanel = document.getElementById('settingsPanel');
    if(settingsPanel && settingsPanel.style.display === 'flex') {
      closeSettingsPanel();
    }

    var microModal = document.getElementById('micro-modal');
    if(microModal && microModal.style.display === 'flex') {
      closeMicroModal();
    }

    var recipeModal = document.getElementById('recipe-modal');
    if(recipeModal && !recipeModal.classList.contains('hidden')) {
      closeRecipeModal();
    }

    var suppModal = document.getElementById('supp-modal');
    if(suppModal && suppModal.style.display === 'flex') {
      closeSupplementModal();
    }

    // Modals που κλείνουν με .remove() αντί για display toggle — απλά κλειδί/id lookup
    ['debug-modal','ref-modal','food-selector-modal','addMealSlotModal'].forEach(function(id){
      var el = document.getElementById(id);
      if(el) el.remove();
    });
  }

  // Tab key focus management (optional enhancement)
  if(e.key === 'Tab') {
    var activeElement = document.activeElement;
    if(activeElement) {
      // Log focus for accessibility debugging
      if(window.DEBUG_ACCESSIBILITY) {
        console.log('Focused element:', activeElement.tagName, activeElement.id || activeElement.className);
      }
    }
  }
});

// Enable accessibility debugging mode (add ?debug=a11y to URL)
if(window.location.search.includes('debug=a11y')) {
  window.DEBUG_ACCESSIBILITY = true;
  console.log('🔍 Accessibility debugging enabled. Monitor tab/focus navigation.');
}

// ✅ BUSINESS SUITE: CLIENT PORTAL + PROGRESS + FEEDBACK + SHOPPING LIST

// Κρυπτογραφικά ασφαλές token (χρησιμοποιείται στα shareable links του client portal —
// είναι η μόνη προστασία δεδομένων υγείας πελάτη εκεί, οπότε ΔΕΝ πρέπει να παράγεται με Math.random()).
function genSecureToken(bytes) {
  var arr = new Uint8Array(bytes || 24);
  crypto.getRandomValues(arr);
  var s = ''; for (var i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// NOTE: rateMeal() is defined earlier (writes ratings to TRACKING_DATA so the
// Meal Stats dashboard can read them, and updates the 👍/👎 button colors).
// A second, inferior duplicate used to live here (wrote to c.mealFeedback and
// popped a prompt()); it overrode the real one and broke the dashboard feed, so
// it was removed.

// NOTE: The real weekly shopping list is generated inside the PDF/plan export
// (computed from the actual weekPlan, with cooked→raw conversion). The old
// standalone .txt generateShoppingList() here used hardcoded placeholder data
// and was never wired to any button — removed to avoid confusion.

// ═══════════════════════════════════════════════════════════════════
// 5B. MEDICAL CONDITIONS PROTOCOL SYSTEM
// ═══════════════════════════════════════════════════════════════════

// Define medical protocols for each condition with OFFICIAL SOURCES
var MEDICAL_PROTOCOLS = {
  diabetes: {
    name: 'Σακχαρώδης Διαβήτης',
    icon: '🩺',
    restrictions: {
      // ✅ 2026-08-01: added 'Μέλι' — concentrated sugar in the same vein as the 4 items already
      // here, but was missing, so raw honey appeared repeatedly (9x/week confirmed live) in
      // diabetic clients' plans unfiltered.
      // ✅ 2026-10-15: 'Μέλι' → 'Μέλι άβραστο' + 'Σάλτσα σόγιας-μελιού'. Το σκέτο 'Μέλι' ταίριαζε ως
      // substring και στις 'Μελιτζάνες' (και σε κάθε συνταγή με μελιτζάνα) — έβγαζε μελιτζάνα από
      // το πλάνο κάθε διαβητικού.
      avoidFoods: ['Σοκολάτα', 'Γλυκίσματα', 'Αναψυκτικά', 'Γλυκά δημητριακά', 'Μέλι άβραστο', 'Σάλτσα σόγιας-μελιού'],
      // H6 (2026-12-18): ΚΑΝΕΝΑ αυτόματο % μακροθρεπτικών. Η πρωτεΐνη έρχεται από το g/kg (H3/H4).
      // Υδατάνθρακες 40–50% = ήπια προειδοποίηση μόνο (ADA 2019 consensus: χωρίς ιδανικό ποσοστό, ποιότητα πρώτα).
      softCarbPct: {lo: 40, hi: 50},
      carbLoadCapPct: 50,   // ανώτατο % υδατανθράκων στις ημέρες carb-loading
      preferFiber: true,
      minFiberGrams: 30
    },
    foodReplacements: {
      'Ρύζι λευκό': 'Ρύζι ολικής',
      'Ψωμί λευκό': 'Ψωμί ολικής',
      'Ζυμαρικά λευκά': 'Ζυμαρικά ολικής'
    },
    // 🔄 Ακριβή ονόματα FOODS για το κουμπί «Εφάρμοσε αντικαταστάσεις» πάνω από το πλάνο (βλ.
    // applyProtocolSwaps) — το foodReplacements πιο πάνω είναι γενικό κείμενο μόνο για την κάρτα.
    planSwaps: [
      {from:'Ρύζι άσπρο (βρ.)', to:'Ρύζι καστανό (βρ.)'},
      {from:'Ψωμί λευκό', to:'Ψωμί ολικής άλεσης'},
      {from:'Μακαρόνια (βρ.)', to:'Σπαγγέτι ολικής (βρ.)'},
      {from:'Τορτίλια (large)', to:'Τορτίλια ολικής άλεσης (Alphamega)'}
    ],
    supplements: ['Μαγνήσιο', 'Χρώμιο', 'Ψευδάργυρος'],
    notes: 'Σταθερή ζάχαρη αίματος. Αποφύγετε γρήγορες αλλαγές γευμάτων. Υδατάνθρακες ~40–50% ως οδηγός (όχι κλείδωμα): ολικής άλεσης, όσπρια, λαχανικά, ίνες ≥30 g/ημ.· λίγα πρόσθετα σάκχαρα.',
    sources: [
      { name: 'American Diabetes Association (ADA)', url: 'https://www.diabetes.org/nutrition', official: true },
      { name: 'NIH - Diabetes Nutrition Guidelines', url: 'https://www.niddk.nih.gov/health-information/diabetes', official: true },
      { name: 'WHO - Global Diabetes Recommendations', url: 'https://www.who.int/news-room/fact-sheets/detail/diabetes', official: true }
    ]
  },

  hypertension: {
    name: 'Υψηλή Πίεση (Υπέρταση)',
    icon: '❤️',
    restrictions: {
      maxSodium: 2300,
      // ✅ 2026-10-15: λίστες εγκεκριμένες από τον διαιτολόγο. avoidFoods = απαγόρευση (substring σε όνομα
      // + υλικά συνταγών — το 'Σάλτσα σόγιας' πιάνει και τις δύο σάλτσες σόγιας). 'Παστράμι'/'Ζαμπόν' δεν
      // υπάρχουν σήμερα στη FOODS — μένουν για μελλοντικές προσθήκες. warnFoods = επιτρέπονται, αλλά
      // μετριούνται σε banner πάνω από το πλάνο (getProtocolWarnHits) — φέτα/ελιές είναι σε 78/44 συνταγές.
      avoidFoods: ['Αλάτι', 'Κύβο λαχανικών', 'Σάλτσα σόγιας', 'Αμπελόφυλλα (τουρσί)', 'Λούτζα', 'Παστράμι', 'Ζαμπόν'],
      warnFoods: ['Χαλλούμι', 'Ελιές', 'Τυρί φέτα', 'Κεφαλοτύρι', 'Παρμεζάνα', 'Κασέρι', 'Γραβιέρα', 'Σαγανάκι (τηγανητό)', 'Πέστο βασιλικού'],
      warnLabel: 'υψηλό νάτριο — μικρές μερίδες',
      increaseKalium: true,
      minKaliumFoods: ['Μπανάνα', 'Ντομάτα', 'Σπανάκι', 'Σέλινο']
    },
    foodReplacements: {
      'Ψάρι αλατισμένο': 'Ψάρι φρέσκο',
      'Ζαμπόν': 'Κοτόπουλο φρέσκο'
    },
    supplements: ['Κάλιο', 'Μαγνήσιο', 'Ασβέστιο'],
    notes: 'Περιορίστε το αλάτι. Αυξήστε φρούτα και λαχανικά.',
    sources: [
      { name: 'American Heart Association (AHA)', url: 'https://www.heart.org/blood-pressure', official: true },
      { name: 'DASH Diet Official Site', url: 'https://www.nhlbi.nih.gov/health-topics/dash-eating-plan', official: true },
      { name: 'ACC - Blood Pressure Guidelines', url: 'https://www.acc.org/latest-in-cardiology/articles/2017/11/08/11/47/2017-acc-aha-guideline', official: true }
    ]
  },

  cholesterol: {
    name: 'Υψηλή Χοληστερόλη (Υπερχοληστερολαιμία)',
    icon: '🩸',
    restrictions: {
      // ✅ 2026-10-15: πριν ήταν κατηγορίες-κείμενο ('Κόκκινο κρέας', 'Βούτυρο & κρέμα'…) που δεν ταίριαζαν
      // με ΚΑΝΕΝΑ τρόφιμο — δεν αφαιρούσαν τίποτα. Τώρα πραγματικά ονόματα, εγκεκριμένα από τον διαιτολόγο.
      // '=Βούτυρο' = ακριβές όνομα (exclTermHit) ώστε να μην πιάνει Φυστικοβούτυρο/Αμυγδαλοβούτυρο.
      // Κόκκινο κρέας: περιορισμός, όχι απαγόρευση (AHA/TLC) → swap σε άπαχο κιμά + warnFoods.
      avoidFoods: ['=Βούτυρο', 'Κρέμα γάλακτος', 'Cream cheese', 'Σαγανάκι (τηγανητό)', 'Λούτζα'],
      warnFoods: ['Γάλα καρύδας', 'Philadelphia Light τυρί κρέμα', 'Κεφαλοτύρι', 'Γραβιέρα', 'Κασέρι', 'Παρμεζάνα', 'Χαλλούμι', 'Τυρί φέτα', 'Dark Chocolate 70%', 'Lindt Excellence Μαύρη Σοκολάτα 70%', 'Χοιρινός κιμάς (μαγ.)', 'Αρνί (ψητό)'],
      warnLabel: 'πολλά κορεσμένα — μικρές μερίδες / όχι συχνά',
      maxSaturatedFatPercentage: 7,
      avoidTransFat: true,
      preferUnsaturatedFat: true,
      preferSolubleFiber: true,
      minFiberGrams: 30,
      preferPhytosterols: true,
      minPhytosterolGrams: 2
    },
    foodReplacements: {
      'Βούτυρο': 'Ελαιόλαδο',
      'Κόκκινο κρέας': 'Ψάρι / Κοτόπουλο / Όσπρια',
      'Πλήρες γάλα': 'Ημίπαχο / Άπαχο γάλα',
      'Λευκά δημητριακά': 'Δημητριακά ολικής αλέσεως (βρώμη/κριθάρι)',
      'Σνακ/Πατατάκια': 'Ανάλατοι ξηροί καρποί'
    },
    // ⚠️ Τα avoidFoods πιο πάνω είναι κατηγορίες-κείμενο και δεν ταιριάζουν με κανένα όνομα FOODS
    // (ελέγχθηκε 2026-10-15) — δεν αφαιρούν τίποτα από το πλάνο. Το 'Βούτυρο' δεν μπαίνει εκεί γιατί
    // ως substring θα έβγαζε και το φυστικοβούτυρο. Η πρακτική αλλαγή γίνεται με αυτές τις αντικαταστάσεις.
    // kcal:true = κρατά τις θερμίδες (βούτυρο 717 → ελαιόλαδο 884 kcal/100g), αλλιώς ίδια γραμμάρια.
    planSwaps: [
      {from:'Βούτυρο', to:'Ελαιόλαδο', kcal:true},
      {from:'Γάλα πλήρες', to:'Γάλα φρέσκο 1.5% Λιπαρά'},
      {from:'Γιαούρτι πλήρες 5%', to:'Γιαούρτι 2%'},
      {from:'Βοδινός κιμάς (μαγ.)', to:'Βοδινός κιμάς άπαχος (μαγ.)'},
      {from:'Μοσχάρι κιμάς (μαγ.)', to:'Βοδινός κιμάς άπαχος (μαγ.)'},
      {from:'Ψωμί λευκό', to:'Ψωμί ολικής άλεσης'},
      {from:'Ρύζι άσπρο (βρ.)', to:'Ρύζι καστανό (βρ.)'}
    ],
    supplements: ['Ω-3 (ιχθυέλαιο)', 'Διαλυτές ίνες / Ψύλλιο', 'Φυτικές στερόλες/στανόλες'],
    notes: 'Κορεσμένα λιπαρά <7% θερμίδων, μηδενικά trans. Αντικαταστήστε κορεσμένα με ακόρεστα (ελαιόλαδο, ξηροί καρποί, λιπαρά ψάρια). 25–30g ίνες/ημέρα με έμφαση σε διαλυτές (βρώμη, ψύλλιο, όσπρια) + ~2g φυτικές στερόλες/ημέρα.',
    sources: [
      { name: 'American Heart Association (AHA) — Saturated Fats', url: 'https://www.heart.org/en/healthy-living/healthy-eating/eat-smart/fats/saturated-fats', official: true },
      { name: 'NHLBI/NIH — Therapeutic Lifestyle Changes (TLC)', url: 'https://www.nhlbi.nih.gov/health/TLC-Therapeutic-Lifestyle-Changes-Lower-Cholesterol', official: true },
      { name: 'NCEP ATP III Guidelines (NIH)', url: 'https://www.nhlbi.nih.gov/files/docs/guidelines/atp3xsum.pdf', official: true }
    ]
  },

  celiac: {
    name: 'Κοιλιοκάκη',
    icon: '🌾',
    restrictions: {
      // Σκόπιμα αντλεί από το QUICK_EXCL['🌾 Γλουτένη'] (data.js) αντί για δική του λίστα — ήταν
      // δύο ξεχωριστές, αποκλίνουσες λίστες (η παλιά εδώ έλεγχε μόνο 'Σίτος'/'Κριθή'/'Σίκαλη'/'Ψωμί'/
      // 'Ζυμαρικά (κανονικά)' ως substring match, άφηνε Κυπριακή πίτα/Τορτίλια/Κους κους/Πλιγούρι/
      // Noodles να περάσουν αφιλτράριστα σε πραγματικό πλάνο — επιβεβαιωμένο). Γενικοί όροι ('Σίτος'
      // κ.λπ.) μένουν σαν επιπλέον ασφάλεια για μελλοντικές τροφές που δεν έχουν προλάβει να μπουν
      // στο QUICK_EXCL.
      avoidFoods: ['Σίτος', 'Κριθή', 'Σίκαλη', 'Ψωμί', 'Ζυμαρικά (κανονικά)'].concat(QUICK_EXCL['🌾 Γλουτένη'] || []),
      glutenFree: true
    },
    foodReplacements: {
      'Ψωμί': 'Ψωμί χωρίς γλουτένη',
      'Ζυμαρικά': 'Ζυμαρικά κινόας/ρυζιού',
      'Σίτος': 'Αμάρανθος / Κινόα / Φαγόπυρο / Ρύζι'
    },
    supplements: ['Σίδηρος', 'Ασβέστιο', 'Βιταμίνη Β12', 'Ψευδάργυρος'],
    notes: 'Απόλυτη αποφυγή γλουτένης. Ελέγξτε όλα τα επεξεργασμένα τρόφιμα.',
    sources: [
      { name: 'Celiac Disease Foundation', url: 'https://celiac.org/gluten-free-living/gluten-free-diet/', official: true },
      { name: 'American Gastroenterological Association', url: 'https://gastro.org/resource/celiac-disease/', official: true },
      { name: 'NIH Celiac Disease Info', url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/celiac-disease', official: true }
    ]
  },

  ibs: {
    name: 'Σύνδρομο Ευερέθιστου Εντέρου (IBS)',
    icon: '🔴',
    restrictions: {
      avoidFoods: ['Μεγάλες ποσότητες λίπους', 'Φρυγανιές', 'Αερώδη ποτά'],
      smallFrequentMeals: true,
      mealsPerDay: 5,
      increaseIsolubileFiber: true
    },
    foodReplacements: {
      'Μεγάλα γεύματα': 'Μικρά, συχνά γεύματα',
      'Τηγανιτά': 'Βραστά/Ψητά'
    },
    supplements: ['Προβιοτικά', 'Ίνα', 'Σπιρουλίνα'],
    notes: 'Μικρά γεύματα κάθε 3-4 ώρες. Αποφύγετε γρήγορες αλλαγές διατροφής.',
    sources: [
      { name: 'American College of Gastroenterology', url: 'https://gi.org/topics/irritable-bowel-syndrome/', official: true },
      { name: 'Digestive Health Association', url: 'https://www.digestivehealth.org/ibs', official: true },
      { name: 'NIH IBS Information', url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/irritable-bowel-syndrome', official: true }
    ]
  },

  // 🌿 IBS — Low-FODMAP, φάση αποκλεισμού (2026-10-15). Λίστες εγκεκριμένες από τον διαιτολόγο (φόρμα,
  // προεπιλογές Monash/ACG, όσπρια = απαγόρευση). Ξεχωριστό από το 'ibs': τσεκάρεται μόνο για τις 2–6
  // εβδομάδες αποκλεισμού, μετά επανεισαγωγή. '=' = ακριβές όνομα (exclTermHit): το 'Μήλο' σκέτο θα
  // έπιανε το Φασκόμηλο, το 'Γίγαντες' τις Γαρίδες γίγαντες. portionLimits = επιτρέπονται ως X g ανά
  // μερίδα (Monash) — banner πάνω από το πλάνο όταν μια μερίδα το ξεπερνά (getProtocolPortionHits).
  fodmap: {
    name: 'IBS — Low-FODMAP (φάση αποκλεισμού)',
    icon: '🌿',
    restrictions: {
      avoidFoods: [
        // Λαχανικά (φρουκτάνες / μαννιτόλη / GOS)
        'Κρεμμύδι', 'Σκόρδο', 'Κρεμμυδάκι (φρέσκο)', 'Αγκινάρες', 'Μανιτάρια', 'Κουνουπίδι', 'Σπαράγγια', 'Μπιζέλια', 'Αρακάς', 'Σάλσα κόκκινη',
        // Φρούτα (φρουκτόζη / σορβιτόλη / φρουκτάνες)
        '=Μήλο', 'Μήλο αποξηραμένο', 'Λανίτης Χυμός Μήλο', 'Alambra Χυμός Παντζάρι, Μήλο, Πορτοκάλι & Καρότο', 'Αχλάδι', 'Ροδάκινο',
        'Νεκταρίνι', 'Βερίκοκα', 'Δαμάσκηνα', 'Κεράσια', 'Βύσσινο', 'Καρπούζι', 'Σύκα', 'Χουρμάδες', 'Σταφίδες', 'Μάνγκο αποξηραμένο', 'Ανανάς αποξηραμένος',
        // Όσπρια (GOS)
        'Φασόλια', 'Κανελλίνι', 'Ρεβίθια', 'Φακές', 'Μαυρομάτικα', 'Φάβα', '=Γίγαντες (βρ.)', 'Κουκιά', 'Λούπινα', 'Hummus', 'Χούμους',
        // Δημητριακά / ξηροί καρποί / γλυκά / σάλτσες
        'Ψωμί σίκαλης', 'Κρίθινο παξιμάδι', 'Κους κους', 'Μούσλι', 'Κάσιους', 'Φιστίκια Αιγίνης', 'Μέλι άβραστο', 'Σάλτσα σόγιας-μελιού',
        'Παστέλι', 'Μαρμελάδα χωρίς ζάχαρη', 'Κύβο λαχανικών', 'Πέστο', 'Τζατζίκι', 'Σάλτσα ντομάτας', 'Σάλτσα κάρι', 'Chicken Katsu Curry',
        // Λακτόζη
        'Γάλα πλήρες', 'Γάλα φρέσκο 1.5% Λιπαρά', 'Γιαούρτι 2%', 'Γιαούρτι πλήρες 5%', 'Γάλα σόγιας'
      ],
      portionLimits: [
        {max: 100, names: ['Μπανάνα'], note: 'σφιχτή, όχι πολύ ώριμη'},
        {max: 30, names: ['Αβοκάντο']}, {max: 12, names: ['Αμύγδαλα']}, {max: 15, names: ['Φουντούκια', 'Αμυγδαλοβούτυρο']},
        {max: 65, names: ['Κολοκυθάκια']}, {max: 75, names: ['Γλυκοπατάτα (ψητή)', 'Μπρόκολο', 'Λάχανο']},
        {max: 40, names: ['Καλαμπόκι (κονσέρβα)', 'Καλαμπόκι (ολόκληρο στον ατμό 200g)', 'Καλαμπόκι (ολόκληρο στον ατμό 400g - Halvatzis)']},
        {max: 20, names: ['Παντζάρι (βραστό)', 'Παντζάρι (ωμό)']},
        {max: 30, names: ['Ψωμί λευκό', 'Ψωμί ολικής άλεσης', 'Ψωμί ολικής άλεσης (φρυγανισμένο)'], note: '1 φέτα'},
        {max: 75, names: ['Μακαρόνια (βρ.)', 'Σπαγγέτι ολικής (βρ.)', 'Κριθαράκι (βρ.)']}, {max: 45, names: ['Πλιγούρι (βρ.)']},
        {max: 40, names: ['Πίτα αραβική', 'Κυπριακή πίτα', 'Ελληνική πίτα (K3)', 'Τορτίλια (large)', 'Τορτίλια ολικής άλεσης (Alphamega)']},
        {max: 20, names: ['Wasa Φρυγανιές Σίκαλης', 'Dark Rye Crispbread (Ryvita)', 'Multigrain Crispbread (Ryvita)']},
        {max: 40, names: ['Ρόδι']}, {max: 80, names: ['Γκρέιπφρούτ']}, {max: 13, names: ['Cranberries αποξηραμένα']},
        {max: 15, names: ['Μπανάνα αποξηραμένη']}, {max: 100, names: ['Γάλα βρώμης', 'Γάλα βρώμης (χωρίς ζάχαρη)']},
        {max: 125, names: ['Πορτοκαλάδα φρέσκια']},
        {max: 40, names: ['Ricotta', 'Cottage cheese', 'Ανθότυρο', 'Μυζήθρα', 'Κρέμα γάλακτος', 'Στραγγιστό γιαούρτι 0%']}
      ],
      smallFrequentMeals: true
    },
    foodReplacements: {
      'Κρεμμύδι / σκόρδο': 'Πράσινο μέρος φρέσκου κρεμμυδιού, σκορδέλαιο, μυρωδικά',
      'Μήλο / αχλάδι / καρπούζι': 'Πορτοκάλι, μανταρίνι, φράουλες, ακτινίδιο, σταφύλια, ανανάς',
      'Γάλα / γιαούρτι': 'Χωρίς λακτόζη (π.χ. Γαλατάκι delact), γάλα αμυγδάλου, σκληρά τυριά',
      'Όσπρια': 'Tofu, edamame, αυγά, κρέας/ψάρι',
      'Ψωμί σίκαλης / κους κους': 'Ψωμί προζύμης, ρύζι, κινόα, βρώμη, φαγόπυρο'
    },
    supplements: [],
    notes: 'Φάση αποκλεισμού 2–6 εβδομάδες — ΟΧΙ μόνιμη δίαιτα. Μετά: επανεισαγωγή μία ομάδα FODMAP τη φορά (φρουκτάνες, GOS, λακτόζη, φρουκτόζη, σορβιτόλη, μαννιτόλη) για 3 ημέρες με αυξανόμενη μερίδα, και τελικά εξατομικευμένη δίαιτα με ό,τι ανέχεται. Τα σκληρά τυριά (φέτα, γραβιέρα, κεφαλοτύρι, παρμεζάνα), το ψωμί προζύμης, ρύζι, κινόα, βρώμη, πατάτες, καρότα, κολοκυθάκια (μικρή μερίδα), σπανάκι, ντομάτα, αγγούρι, πορτοκάλι, φράουλες, ακτινίδιο επιτρέπονται. Τα όρια μερίδας του πίνακα είναι ανά γεύμα (Monash). Ιδανικά υπό καθοδήγηση διαιτολόγου εκπαιδευμένου στο FODMAP.',
    sources: [
      { name: 'Monash University — The Low FODMAP Diet', url: 'https://www.monashfodmap.com/about-fodmap-and-ibs/', official: true },
      { name: 'ACG Clinical Guideline: Management of IBS (Lacy et al., 2021)', url: 'https://pubmed.ncbi.nlm.nih.gov/33315591/', official: true },
      { name: 'BDA — IBS & the low FODMAP diet', url: 'https://www.bda.uk.com/resource/irritable-bowel-syndrome-diet.html', official: true }
    ]
  },

  lactose: {
    name: 'Δυσανεξία Λακτόζης',
    icon: '🥛',
    restrictions: {
      // ✅ 2026-08-01 fix: bare 'Γάλα' matched as a SUBSTRING (foodIsExcludedByNameOrIngredient),
      // so it was ALSO wrongly excluding the plant-milk replacements this same protocol recommends
      // below ('Γάλα αμυγδάλου'/'Γάλα σόγιας'/'Γάλα βρώμης' all contain 'Γάλα'). Replaced with the
      // two actual dairy-milk product names. Also added real cheese/yogurt items (φέτα, γιαούρτι,
      // ανθότυρο, μυζήθρα, etc.) — foodReplacements below already implied these needed a swap, but
      // they were never in avoidFoods (the array genPlan() actually filters against), so a lactose
      // client's plan could still fill up with feta/yogurt/soft cheese unfiltered (confirmed live:
      // 15 dairy hits across one week for a lactose-intolerant client).
      avoidFoods: ['Γάλα πλήρες', 'Γάλα φρέσκο 1.5% Λιπαρά', 'Κρέμα', 'Πάγωτο',
        'Γιαούρτι 2%', 'Γιαούρτι πλήρες 5%', 'Στραγγιστό γιαούρτι 0%',
        'Τυρί φέτα', 'Μοτσαρέλα', 'Ανθότυρο', 'Μυζήθρα',
        'Cottage cheese', 'Cream cheese', 'Philadelphia Light τυρί κρέμα', 'Γραβιέρα', 'Κασέρι', 'Κεφαλοτύρι',
        'Παρμεζάνα', 'Quark (0%)', 'Ricotta', 'Edam light', 'Σαγανάκι (τηγανητό)'],
      lactoseFree: true
    },
    foodReplacements: {
      'Γάλα': 'Φυτικό γάλα (αμύγδαλο, ρύζι, σόγια)',
      'Γιαούρτι': 'Γιαούρτι χωρίς λακτόζη',
      'Τυρί': 'Τυρί χαμηλής λακτόζης'
    },
    supplements: ['Ασβέστιο', 'Βιταμίνη D'],
    notes: 'Αποφύγετε το γάλα. Χρησιμοποιήστε φυτικές εναλλακτικές.',
    sources: [
      { name: 'National Institute of Health (NIH)', url: 'https://www.niddk.nih.gov/health-information/digestive-diseases/lactose-intolerance', official: true },
      { name: 'American Gastroenterological Association', url: 'https://gi.org/topics/lactose-intolerance/', official: true },
      { name: 'Mayo Clinic - Lactose Intolerance', url: 'https://www.mayoclinic.org/diseases-conditions/lactose-intolerance/diagnosis-treatment/drc-20374232', official: true }
    ]
  },

  ironDeficiency: {
    name: 'Σιδηροπενία / Αναιμία (Αθλητές)',
    icon: '🔋',
    restrictions: {
      avoidFoods: [], // καμία τροφή προς αποκλεισμό — η καθοδήγηση αφορά χρονισμό/συνδυασμούς, όχι απαγόρευση
      preferIronRich: true
    },
    foodReplacements: {},
    supplements: ['Σίδηρος (θειούχος ή bisglycinate, κατόπιν εξέτασης φερριτίνης)', 'Βιταμίνη C (ενισχύει απορρόφηση σιδήρου)', 'Βιταμίνη Β12 (αν χαμηλή)'],
    notes: 'Συχνό σε αθλητές αντοχής (π.χ. δρομείς — "footstrike hemolysis") και γυναίκες αθλήτριες. Το λογισμικό ήδη αποφεύγει αυτόματα συνδυασμούς οσπρίων με τανίνες (καφές/τσάι) ή γαλακτοκομικά στο ίδιο γεύμα, που βελτιώνει την απορρόφηση σιδήρου. Ελέγξτε περιοδικά φερριτίνη σε αθλητές αντοχής υψηλού όγκου προπόνησης.',
    sources: [
      { name: 'Sim M, et al. "Iron considerations for the athlete: a narrative review." Eur J Appl Physiol. 2019', url: 'https://pubmed.ncbi.nlm.nih.gov/31055680/', official: true }
    ]
  },

  hydration: {
    name: 'Ενυδάτωση & Ηλεκτρολύτες (Αθλητές)',
    icon: '💧',
    restrictions: {
      avoidFoods: [], // καμία τροφή προς αποκλεισμό — αφορά στόχους υγρών/ηλεκτρολυτών
      hydrationFocus: true
    },
    foodReplacements: {},
    supplements: ['Νάτριο/Ηλεκτρολύτες (προπονήσεις >60 λεπτών ή έντονη εφίδρωση)', 'Ισοτονικό ρόφημα κατά τη διάρκεια παρατεταμένης άσκησης'],
    notes: 'Στόχος: αποφυγή απώλειας >2% σωματικού βάρους από υγρά κατά την άσκηση. Πριν: σταδιακή ενυδάτωση ώρες πριν. Κατά τη διάρκεια (>60 λεπτά, υψηλή ένταση): εξατομικευμένη αναπλήρωση λόγω μεγάλης διακύμανσης ρυθμού εφίδρωσης μεταξύ ατόμων.',
    sources: [
      { name: 'Sawka MN, et al. "ACSM Position Stand: Exercise and Fluid Replacement." Med Sci Sports Exerc. 2007', url: 'https://pubmed.ncbi.nlm.nih.gov/17277604/', official: true }
    ]
  },

  // 🫘 H5 (2026-12-18) — KDIGO 2024. Πρωτεΐνη 0.8 g/kg βάρους αναφοράς (H4) ως ΠΡΟΕΠΙΛΟΓΗ στο calcTDEE
  // (clientProteinInfo)· νάτριο <2000 mg· ενυδάτωση χωρίς αυτόματο στόχο (getHydrationTarget)· κρεατίνη/
  // πρωτεΐνη σε σκόνη → getRenalSuppWarning. Σε εγκυμοσύνη/θηλασμό: καμία αυτόματη αλλαγή.
  renal: {
    name: 'Νεφρική επιβάρυνση / λευκωματουρία / ΧΝΝ',
    icon: '🫘',
    restrictions: {
      avoidFoods: [],
      maxSodium: 2000
    },
    foodReplacements: {},
    supplements: [],
    notes: 'Πρωτεΐνη: προεπιλογή 0,8 g/kg βάρους αναφοράς (KDIGO 2024, ΧΝΝ G3–G5)· αλλάζει χειροκίνητα σύμφωνα με τον νεφρολόγο· ποτέ πάνω από 1,3 g/kg χωρίς έγκριση. Νάτριο <2.000 mg/ημέρα. Ενυδάτωση: χωρίς αυτόματο στόχο — σύμφωνα με τον νεφρολόγο. Κάλιο και φώσφορος: περιορισμός μόνο αν το ζητήσει ο νεφρολόγος (eGFR <45 ή υψηλά επίπεδα). Κρεατίνη και πρωτεΐνη σε σκόνη: μόνο με έγκριση νεφρολόγου. Σε εγκυμοσύνη/θηλασμό: καμία αυτόματη αλλαγή — απαιτείται νεφρολόγος/μαιευτήρας. Κάτω των 18: καμία αυτόματη αλλαγή πρωτεΐνης ή νατρίου — απαιτείται νεφρολόγος.',
    sources: [
      { name: 'KDIGO 2024 Clinical Practice Guideline for the Evaluation and Management of CKD (Kidney Int 2024;105(4S))', url: 'https://kdigo.org/guidelines/ckd-evaluation-and-management/', official: true }
    ]
  },

  pregnancy: {
    name: 'Εγκυμοσύνη',
    icon: '🤰',
    restrictions: {
      // avoidFoods σκόπιμα κενό εκτός συκωτιού: η βάση τροφίμων FOODS δεν περιέχει αλλαντικά, ωμό
      // ψάρι/κρέας ή μη παστεριωμένα γαλακτοκομικά (είναι ήδη whole-foods βάση) — δεν υπάρχει τίποτα
      // ουσιαστικό να αποκλειστεί μηχανικά εκεί· η καθοδήγηση γι' αυτά είναι συμπεριφορική (βλ. notes)
      // και αφορά τη διαιτολόγο/πελάτισσα εκτός του παραγόμενου πλάνου.
      // ✅ 2026-08-26: το συκώτι ΠΡΟΣΤΕΘΗΚΕ ρητά μετά την προσθήκη 'Συκώτι μοσχαρίσιο (σχάρα/φούρνο)'
      // στη FOODS — εξαιρετικά υψηλή βιταμίνη Α (~9442 mcg RAE/100g, ~1000% DV), τερατογόνος κίνδυνος
      // σε υπερβολή· ACOG/NHS συστήνουν αποφυγή συκωτιού στην εγκυμοσύνη.
      avoidFoods: ['Συκώτι μοσχαρίσιο (σχάρα/φούρνο)'],
      maxCaffeineMg: 200
    },
    foodReplacements: {},
    supplements: ['Φυλλικό οξύ (600 μg/ημ.)', 'Σίδηρος (27 mg/ημ.)', 'Ασβέστιο (1000 mg/ημ.)', 'Ιώδιο (220 μg/ημ.)', 'Χολίνη (450 mg/ημ., ανώτατο όριο ασφαλείας 3500 mg/ημ.)', 'DHA (≥200 mg/ημ.)', 'Βιταμίνη D (600 IU/ημ.)'],
    notes: 'Ενεργειακή πρόσληψη: +0 kcal Α\' τρίμηνο, +340 kcal Β\' τρίμηνο, +452 kcal Γ\' τρίμηνο πάνω από το TDEE προ εγκυμοσύνης (IOM/DRI). Πρωτεΐνη-στόχος: 1.1 g/kg βάρους προ εγκυμοσύνης (~71g/ημ.). Καφεΐνη <200mg/ημέρα. Αλκοόλ: πλήρης αποφυγή. Αλλαντικά: μόνο καλά αναθερμασμένα (≥74°C, κίνδυνος λιστερίας). Ψάρια: 227-340g/εβδομάδα ποικιλίας χαμηλού υδραργύρου (σολομός/τόνος κονσέρβα εντάξει, όχι σε κάθε γεύμα). Άσκηση: αποφυγή υπερθέρμανσης (ειδικά Α\' τρίμηνο) και ύπτιας θέσης μετά τις 20 εβδομάδες.',
    sources: [
      { name: 'ACOG — Nutrition During Pregnancy', url: 'https://www.acog.org/womens-health/faqs/healthy-eating-during-pregnancy', official: true },
      { name: 'National Academies — Nutrition During Pregnancy and Lactation (DRI for Energy)', url: 'https://www.nationalacademies.org/read/25841/chapter/3', official: true },
      { name: 'National Academies Press — Weight Gain During Pregnancy: Reexamining the Guidelines (IOM 2009)', url: 'https://nap.nationalacademies.org/read/12584/chapter/9', official: true },
      { name: 'WHO — Calcium Supplementation During Pregnancy for Prevention of Pre-eclampsia', url: 'https://www.who.int/publications/i/item/9789241550451', official: true },
      { name: 'CDC — Safer Food Choices for Pregnant Women', url: 'https://www.cdc.gov/food-safety/foods/pregnant-women.html', official: true },
      { name: 'ODS/NIH — Dietary Supplements and Life Stages: Pregnancy', url: 'https://ods.od.nih.gov/factsheets/Pregnancy-HealthProfessional/', official: true },
      { name: 'ACOG — Physical Activity and Exercise During Pregnancy', url: 'https://www.acog.org/womens-health/faqs/exercise-during-pregnancy', official: true }
    ]
  },

  // 🤱 Θηλασμός (2026-10-14) — ενεργοποιείται από το c.lactating στη φόρμα πελάτη (όπως η εγκυμοσύνη
  // από το c.pregnant), όχι από το modal Ιατρικών Συνθηκών. Οι θερμίδες/νερό/κατώτατο όριο εφαρμόζονται
  // στο calcTDEE· εδώ μόνο συμπληρώματα + καθοδήγηση.
  lactation: {
    name: 'Θηλασμός',
    icon: '🤱',
    restrictions: {
      avoidFoods: [],
      maxCaffeineMg: 200   // L4 (2026-12-18): EFSA 2015 — ήταν 300
    },
    foodReplacements: {},
    supplements: ['DHA (200–300 mg/ημ.)', 'Ιώδιο (290 μg/ημ.)', 'Βιταμίνη D (600 IU/ημ.)', 'Χολίνη (550 mg/ημ.)', 'Ασβέστιο (1000 mg/ημ. από τροφή ή συμπλήρωμα)'],
    notes: 'Ενέργεια: +330 kcal/ημ. τους μήνες 0–6 και +400 kcal/ημ. από τον 7ο μήνα πάνω από το TDEE (IOM/DRI). Ποτέ κάτω από ~1800 kcal/ημ. Απώλεια βάρους: όχι τις πρώτες ~6 εβδομάδες μετά τον τοκετό· μετά, ήπια (έως ~0,5 kg/εβδομάδα) — δεν επηρεάζει την παραγωγή γάλακτος. Πρωτεΐνη ≥1.3 g/kg (≈ +25 g/ημ.). Νερό: +700 ml/ημ. (ένα ποτήρι σε κάθε θηλασμό). Καφεΐνη ≤200 mg/ημ. (EFSA 2015) Αλκοόλ: καλύτερα καθόλου· αν πιει, όχι θηλασμός για ~2 ώρες ανά ποτό. Ψάρια χαμηλού υδραργύρου 2–3 φορές/εβδομάδα για DHA.',
    sources: [
      { name: 'National Academies — Nutrition During Pregnancy and Lactation (DRI for Energy)', url: 'https://www.nationalacademies.org/read/25841/chapter/3', official: true },
      { name: 'CDC — Maternal Diet and Breastfeeding', url: 'https://www.cdc.gov/breastfeeding-special-circumstances/hcp/diet-micronutrients/maternal-diet.html', official: true },
      { name: 'ACOG — Breastfeeding Your Baby', url: 'https://www.acog.org/womens-health/faqs/breastfeeding-your-baby', official: true },
      { name: 'ODS/NIH — Dietary Supplements and Life Stages: Lactation', url: 'https://ods.od.nih.gov/factsheets/list-all/', official: true }
    ]
  }
};

// Αλλάζει τον στόχο σε Διατήρηση (0 kcal) — από τους ελέγχους εγκυμοσύνης/θηλασμού.
function reproSetMaintenanceGoal(client){
  if(!client) return;
  if(typeof getC==='function' && getC()===client && document.getElementById('goal-display') && typeof setGoalCalories==='function'){ setGoalCalories(0); return; }
  client.goal='0';
  if(typeof save==='function') save();
}
// Μόλις τσεκαριστεί εγκυμοσύνη/θηλασμός με στόχο απώλειας: πρόταση για Διατήρηση (ο διαιτολόγος
// μπορεί να το αρνηθεί — τότε θα ξαναρωτηθεί στη «Δημιουργία πλάνου», βλ. getPregnancySafetyFlags).
function reproOfferMaintenance(client, what){
  if(!client || typeof showConfirmDialog!=='function') return;
  var gd=(typeof clientGoalDelta==='function')?clientGoalDelta(client):0;
  if(gd>=0) return;
  if(!client.pregnant && client.lactating){
    var li=(typeof getLactationInfo==='function')?getLactationInfo(client):{dateKnown:false};
    if(li.dateKnown && li.weeks>=6) return;   // μετά τις 6 εβδομάδες επιτρέπεται ήπια απώλεια
  }
  showConfirmDialog('Ο στόχος είναι απώλεια βάρους ('+gd+' kcal/ημ.). Σε '+what+' δεν συστήνεται θερμιδικό έλλειμμα'
    +(client.pregnant?'.':' τις πρώτες ~6 εβδομάδες μετά τον τοκετό.')+'\n\nΝα γίνει ο στόχος Διατήρηση;',
    function(){ reproSetMaintenanceGoal(client); },
    {title:'Στόχος θερμίδων', icon:client.pregnant?'🤰':'🤱', confirmLabel:'Ναι, Διατήρηση'});
}
// Κείμενο δίπλα στην «Ημερομηνία τοκετού», π.χ. «(0–6 μήνες · εβδ. 9, +330 kcal)».
function lactStageBadgeText(client){
  if(!client || !client.lactating || client.pregnant || typeof getLactationInfo!=='function') return '';
  var li=getLactationInfo(client);
  return '('+li.label+', +'+li.add+' kcal)';
}

// Trimester-specific σημείωση (χρησιμοποιείται στο showMedicalProtocol όταν condition==='pregnancy' και
// υπάρχει ενεργός πελάτης με gestationalWeek — τα υπόλοιπα πεδία του πρωτοκόλλου παραμένουν σταθερά).
function getPregnancyTrimesterNote(week){
  var tri=(typeof getPregTrimester==='function')?getPregTrimester(week):null;
  if(tri===1) return 'Α\' τρίμηνο: το φυλλικό οξύ είναι κρίσιμο ΤΩΡΑ (κλείσιμο νευρικού σωλήνα, εβδ. 4-6) — δεν πρέπει να ξεκινά μετά τη διάγνωση. Ναυτία/έμετος συχνά: μικρά, συχνά γεύματα.';
  if(tri===2) return 'Β\' τρίμηνο: αυξημένη ανάγκη σιδήρου λόγω επέκτασης όγκου αίματος. Καλή στιγμή για σταθεροποίηση διατροφικών συνηθειών.';
  if(tri===3) return 'Γ\' τρίμηνο: καούρα/παλινδρόμηση συχνή — μικρότερα, συχνότερα γεύματα, αποφυγή ξάπλωσης αμέσως μετά το φαγητό.';
  return 'Συμπλήρωσε την εβδομάδα κύησης στη φόρμα πελάτη για συγκεκριμένη καθοδήγηση τριμήνου.';
}

// ✅ Κεντρική συνάρτηση ασφαλείας εγκυμοσύνης — τρέχει ΠΑΝΩ από οποιονδήποτε συνδυασμό dietType/άλλου
// ενεργού πρωτοκόλλου, αντί να διορθώνεται το κάθε πρωτόκολλο ξεχωριστά (π.χ. Διαβήτης+έγκυος+keto
// ταυτόχρονα πρέπει να ελέγχεται ενιαία). level: 'block' (χρειάζεται ρητή επιβεβαίωση διαιτολόγου πριν
// τη δημιουργία πλάνου), 'warn' (εμφανίζεται αλλά δεν μπλοκάρει), 'info' (μόνο στο πρωτόκολλο modal).
function getPregnancySafetyFlags(client){
  var flags=[];
  if(!client) return flags;
  var lact=!client.pregnant && !!client.lactating;
  if(!client.pregnant && !lact) return flags;
  var gd=(typeof clientGoalDelta==='function')?clientGoalDelta(client):0;
  var toMaint={fix:function(){ reproSetMaintenanceGoal(client); }, fixLabel:'Στόχος → Διατήρηση & συνέχεια'};

  // 🤰 Στόχος απώλειας σε εγκυμοσύνη (2026-10-14): πριν εφαρμοζόταν σιωπηλά (−500 kcal).
  if(client.pregnant && gd<0){
    flags.push(Object.assign({level:'block', msg:'Στόχος απώλειας βάρους ('+gd+' kcal) σε εγκυμοσύνη: δεν συστήνεται (ACOG/IOM) — ακόμα και σε παχυσαρκία η σύσταση είναι μικρότερη αύξηση βάρους, όχι θερμιδικό έλλειμμα, εκτός αν γίνεται υπό ιατρική παρακολούθηση. Ο στόχος δεν θα πέσει ποτέ κάτω από '+REPRO_KCAL_FLOOR+' kcal.'}, toMaint));
  }
  // 🫘 H5: νεφρικό + εγκυμοσύνη/θηλασμός → τίποτα αυτόματο (πρωτεΐνη/νάτριο), μόνο προειδοποίηση
  if(client.medConditions && client.medConditions.renal){
    flags.push({level:'warn', msg:'Νεφρική επιβάρυνση + '+(client.pregnant?'εγκυμοσύνη':'θηλασμός')+': καμία αυτόματη αλλαγή πρωτεΐνης/νατρίου — απαιτείται νεφρολόγος/μαιευτήρας.'});
  }
  if(lact){
    var li=(typeof getLactationInfo==='function')?getLactationInfo(client):{dateKnown:false};
    if(gd<0 && (!li.dateKnown || li.weeks<6)){
      flags.push(Object.assign({level:'block', msg:'Στόχος απώλειας βάρους ('+gd+' kcal) '+(li.dateKnown?('στην '+li.weeks+'η εβδομάδα μετά τον τοκετό'):'χωρίς ημερομηνία τοκετού')+': τις πρώτες ~6 εβδομάδες δεν συστήνεται θερμιδικό έλλειμμα (αποκατάσταση, εγκατάσταση γαλουχίας).'}, toMaint));
    } else if(gd<0){
      flags.push({level:'info', msg:'Απώλεια βάρους στον θηλασμό: ήπια, έως ~0,5 kg/εβδομάδα (−500 kcal το πολύ) — δεν επηρεάζει την παραγωγή γάλακτος. Ο στόχος δεν θα πέσει κάτω από '+REPRO_KCAL_FLOOR+' kcal.'});
    }
    if(client.dietType==='keto'){
      flags.push({level:'warn', msg:'Κετογονική δίαιτα + θηλασμός: έχουν αναφερθεί περιστατικά κετοξέωσης γαλουχίας — δεν συστήνεται χωρίς ιατρική παρακολούθηση.'});
    }
    return flags;   // τα υπόλοιπα αφορούν μόνο την εγκυμοσύνη
  }
  var mc=client.medConditions||{};

  if(client.dietType==='keto'){
    flags.push({level:'block', msg:'Κετογονική δίαιτα + εγκυμοσύνη: δεν συστήνεται χωρίς στενή ιατρική παρακολούθηση — μελέτες δείχνουν ~30% αυξημένο κίνδυνο ανεγκεφαλίας/spina bifida σε χαμηλή πρόσληψη υδατανθράκων, πέρα από κίνδυνο ανεπάρκειας φυλλικού/μαγνησίου/βιταμινών Α&D. Το 60% των κλινικών δεν τη συστήνει σε εγκυμοσύνη.'});
  }
  if(client.dietType==='intermittent_fasting'){
    flags.push({level:'warn', msg:'Διαλείπουσα νηστεία + εγκυμοσύνη: τα δεδομένα είναι ηπιότερα απ\' ό,τι για την κετογονική (μικρή, οριακή μείωση βάρους γέννησης σε μετα-ανάλυση, όχι αυξημένος κίνδυνος χαμηλού βάρους) — αλλά παρατεταμένη νηστεία στο Α\' τρίμηνο αυξάνει κίνδυνο ναυτίας/αφυδάτωσης. Εξέτασε εναλλακτικό πρότυπο γευμάτων.'});
  }
  if(mc.diabetes){
    flags.push({level:'info', msg:'Διαβήτης + εγκυμοσύνη (πιθανό GDM): μην αφήσεις τους υδατάνθρακες κάτω από 175g/ημέρα (ελάχιστο ασφαλείας IOM/ADA για εγκέφαλο εμβρύου) ακόμα κι αν το πρωτόκολλο διαβήτη ζητά χαμηλότερο ποσοστό. Απόφυγε το Χρώμιο σε μορφή συμπληρώματος — ανεπαρκή δεδομένα ασφάλειας σε εγκυμοσύνη, προτίμησε πηγές από τροφή.'});
  }
  if(mc.hypertension){
    flags.push({level:'info', msg:'Υπέρταση + εγκυμοσύνη: ο περιορισμός νατρίου ΔΕΝ συστήνεται για πρόληψη/διαχείριση προεκλαμψίας (WHO) — μη σφίγγεις το αλάτι πέρα από τη γενική καθοδήγηση. Το Ασβέστιο (ήδη στο πρωτόκολλο υπέρτασης) είναι το τεκμηριωμένο μέτρο πρόληψης προεκλαμψίας.'});
  }
  if(mc.cholesterol){
    flags.push({level:'info', msg:'Χοληστερόλη + εγκυμοσύνη: απόφυγε Φυτικές στερόλες/στανόλες (δεν συστήνονται σε εγκυμοσύνη/θηλασμό, ανεπαρκή δεδομένα ασφάλειας). Χαλάρωσε την ένταση περιορισμού λίπους/κορεσμένων — η φυσιολογική άνοδος χοληστερόλης στην εγκυμοσύνη δεν χρειάζεται επιθετική διορθωτική δίαιτα, και τα λιπαρά/DHA είναι τώρα πιο σημαντικά.'});
  }
  if(mc.ibs){
    flags.push({level:'info', msg:'IBS + εγκυμοσύνη: Σπιρουλίνα μόνο από πιστοποιημένη, ελεγμένη πηγή (κίνδυνος μόλυνσης βαρέων μετάλλων/μικροκυστινών σε μη ελεγμένες πηγές) — Προβιοτικά/Ίνες παραμένουν ασφαλή.'});
  }
  return flags;
}

// 🔴 RED-S από τον μητρικό κύκλο (2026-10-15). Το c.menstrualCycle αποθηκευόταν αλλά δεν έκανε τίποτα.
// Αμηνόρροια = κύριο κλινικό σημάδι χαμηλής ενεργειακής διαθεσιμότητας (IOC Consensus RED-S 2023):
// με στόχο απώλειας → 'block' (ίδιος μηχανισμός με την εγκυμοσύνη, pregnancyBlockCheck)· χωρίς έλλειμμα
// → 'warn'. Ακανόνιστος κύκλος → 'warn' μόνο με έλλειμμα. Δεν αφορά άνδρες ή εγκυμοσύνη/θηλασμό.
function getRedsFlags(client){
  if(!client || client.sex==='M' || client.pregnant || client.lactating) return [];
  var mcy=client.menstrualCycle;
  if(mcy!=='absent' && mcy!=='irregular') return [];
  var gd=(typeof clientGoalDelta==='function')?clientGoalDelta(client):0;
  if(mcy==='absent'){
    if(gd<0) return [{level:'block', reds:true,
      msg:'Απουσία περιόδου (αμηνόρροια) + στόχος απώλειας βάρους ('+gd+' kcal): η αμηνόρροια είναι κύριο κλινικό σημάδι χαμηλής ενεργειακής διαθεσιμότητας / RED-S (IOC 2023) — δεν συστήνεται θερμιδικό έλλειμμα. Προτείνεται παραπομπή σε γυναικολόγο/ενδοκρινολόγο.',
      fix:function(){ reproSetMaintenanceGoal(client); }, fixLabel:'Στόχος → Διατήρηση & συνέχεια'}];
    return [{level:'warn', reds:true, msg:'Απουσία περιόδου: πιθανό σημάδι RED-S — βεβαιώσου ότι υπάρχει ιατρική αξιολόγηση και ότι η ενέργεια καλύπτει πλήρως την προπόνηση.'}];
  }
  if(gd<0) return [{level:'warn', reds:true, msg:'Ακανόνιστος κύκλος + στόχος απώλειας ('+gd+' kcal): παρακολούθησε για RED-S — ήπιο έλλειμμα μόνο, και επανεκτίμηση αν ο κύκλος χαθεί.'}];
  return [];
}

// 🫘 H5: κρεατίνη / πρωτεΐνη σε σκόνη σε νεφρικό πελάτη → «μόνο με έγκριση νεφρολόγου». ΕΝΑ σημείο για
// την προβολή πλάνου (renderSuppNotes) ΚΑΙ το PDF (exports). Ελέγχει c.supps (ids) και c.selectedSupplements
// (ονόματα από τις προτάσεις). Επιστρέφει {names:[…], msg} ή null.
// Όνομα ή κωδικός → κωδικός καταλόγου SUPPS (ή null). Ακριβές ταίριασμα με κωδικό, όνομα καταλόγου σε όποια
// γλώσσα, ή γραμμή της COMMON_SUPPS που δηλώνει id (π.χ. «Πρωτεΐνη Σκόνη» → whey). Οι κανόνες παρακάτω κρίνουν
// με τον κωδικό· τα RX μένουν μόνο για παλιά ελεύθερα ονόματα χωρίς κωδικό (π.χ. «Κρεατίνη Μονοϋδρική»).
function suppIdOf(x) {
  if (!x) return null;
  var hit = (typeof SUPPS !== 'undefined' ? SUPPS : []).find(function(s) {
    return s.id === x || s.name === x || s.nameEn === x || s.nameRu === x || s.nameTr === x; });
  if (hit) return hit.id;
  hit = COMMON_SUPPS.find(function(s) { return s.id && s.name === x; });
  return hit ? hit.id : null;
}
// Κλειδί για «ίδιο συμπλήρωμα»: κωδικός αν υπάρχει, αλλιώς το όνομα
function suppKey(x) { return suppIdOf(x) || x; }
// Παλιά εγγραφή της ανάλυσης ελλείψεων, με δόση που είχε βγάλει ο υπολογισμός (info «… | Ελλείπει: …», χωρίς src).
// Μένει στα δεδομένα, τη βλέπει ο διαιτολόγος με σήμανση, ΔΕΝ βγαίνει στον πελάτη μέχρι να γραφτεί νέα δόση.
function isOldGapSupp(s) { return !!s && s.src !== 'gap' && /Ελλείπει:/.test(s.info || ''); }
// Η εγγραφή του c.selectedSupplements που ισχύει για ένα συμπλήρωμα: η δόση που έγραψε ο διαιτολόγος (src:'gap')
// πάνω από τη βασική λίστα· ποτέ παλιά υπολογισμένη.
function selectedSuppFor(c, idOrName) {
  var k = suppKey(idOrName);
  var l = (c.selectedSupplements || []).filter(function(s) { return s && s.supplement && suppKey(s.supplement) === k && !isOldGapSupp(s); });
  return l.filter(function(s) { return s.src === 'gap'; })[0] || l[0] || null;
}
// ΕΝΑ σημείο για PDF / Word / Google Docs / link: τι από το c.selectedSupplements πάει στον πελάτη, μία εγγραφή ανά
// συμπλήρωμα. Αν υπάρχει ΚΑΙ στο c.supps: δόση διαιτολόγου ή κείμενο φερριτίνης → υπερισχύει (inCatalog:true και το
// c.supps το παραλείπει, βλ. suppOverridden)· δόση βασικής λίστας → μένει η εγγραφή καταλόγου.
function clientSelectedSupps(c) {
  var seen = {}, out = [];
  (c && c.selectedSupplements || []).forEach(function(e) {
    var k = e && e.supplement && suppKey(e.supplement);
    if (!k || seen[k]) return;
    var su = selectedSuppFor(c, k);
    if (!su) return;
    seen[k] = 1;
    var iron = k === 'iron', inCat = (c.supps || []).indexOf(k) > -1, tm = iron ? '' : (su.timing || '');
    if (inCat && su.src !== 'gap' && !iron) return;
    if (inCat && (c.suppExclude || []).indexOf(k + '|' + tm) > -1) {   // ώρα που αφαίρεσε ο διαιτολόγος → η επόμενη διαθέσιμη
      var s = SUPPS.find(function(x) { return x.id === k; });
      tm = ((s && s.timing || []).filter(function(ti) { return c.suppExclude.indexOf(k + '|' + ti.t) === -1; })[0] || {}).t || '';
    }
    out.push({supplement: su.supplement, dose: iron ? SUPP_IRON_TXT.el : su.dose, info: su.info, note: iron ? 'ironFerritin' : su.note, timing: tm, key: k, inCatalog: inCat});
  });
  return out;
}
function suppOverridden(c, id) { return clientSelectedSupps(c).some(function(s) { return s.inCatalog && s.key === id; }); }
// Όνομα στη γλώσσα του πελάτη, και για τα ονόματα της βασικής λίστας (π.χ. «Ψευδάργυρος» → Zinc)
function suppClientName(nm, lang) {
  var id = suppIdOf(nm), s = id && lang && lang !== 'el' && SUPPS.find(function(x) { return x.id === id; });
  return s ? suppLoc(s, 'name', lang) : nm;
}
// Σήμανση για την ΟΘΟΝΗ του διαιτολόγου (φόρμα + προβολή πλάνου)
function oldGapSuppsHtml(c) {
  var l = (c && c.selectedSupplements || []).filter(isOldGapSupp);
  if (!l.length) return '';
  return '<div class="supp-old-gap" style="background:#fff3e0;border-left:4px solid #e65100;border-radius:4px;padding:6px 10px;margin:6px 0;font-size:12px;color:#8a3b00">'
    + '⚠️ <b>Παλιές δόσεις από ανάλυση ελλείψεων — δεν εμφανίζονται στον πελάτη</b> μέχρι να γράψεις νέα δόση («💊» στο Πλάνο): '
    + esc(l.map(function(s) { return s.supplement + ' ' + (s.dose || '—'); }).join(' · ')) + '</div>';
}
// Αποθήκευση των τικ της βασικής λίστας (ticked = γραμμές COMMON_SUPPS). Δόση που έγραψε ο διαιτολόγος (src:'gap') δεν
// την πατάει η δόση της λίστας· παλιά υπολογισμένη εγγραφή μένει στα δεδομένα όσο δεν τικάρεται η γραμμή της.
function applyBasicSupps(c, ticked) {
  var on = {}, basic = {};
  COMMON_SUPPS.forEach(function(s) { basic[suppKey(s.name)] = 1; });
  var picked = ticked.map(function(s) {
    on[suppKey(s.name)] = 1;
    var cur = selectedSuppFor(c, s.name);
    return cur && cur.src === 'gap' ? cur : {supplement: s.name, dose: s.dosage, info: '', timing: s.timing || ''};
  });
  c.selectedSupplements = (c.selectedSupplements || []).filter(function(s) {
    var k = s && suppKey(s.supplement);
    return !basic[k] || (isOldGapSupp(s) && !on[k]);
  }).concat(picked);
}
var RENAL_SUPP_IDS = ['creatine', 'whey', 'casein', 'plant_prot', 'recovery'];
var RENAL_SUPP_RX = /κρεατ[ιί]ν|creatin|whey|casein|πρωτε[ιΐί]νη σε σκόνη|protein powder|φυτικ[ηή] πρωτε[ιΐί]νη/i;
function getRenalSuppWarning(c, isEn) {
  if (!c || !c.medConditions || !c.medConditions.renal) return null;
  var names = [];
  (c.supps || []).forEach(function(id) {
    if (RENAL_SUPP_IDS.indexOf(id) === -1) return;
    var s = (typeof SUPPS !== 'undefined') ? SUPPS.find(function(x) { return x.id === id; }) : null;
    var n = s ? ((isEn && s.nameEn) || s.name) : id;
    if (names.indexOf(n) === -1) names.push(n);
  });
  (c.selectedSupplements || []).forEach(function(sp) {
    var n = sp && sp.supplement;
    if (n && isRenalSuppName(n) && names.indexOf(n) === -1) names.push(n);
  });
  if (!names.length) return null;
  return {names: names,
    // κείμενο για τον ΠΕΛΑΤΗ (PDF / link) — απλή διατύπωση, χωρίς εσωτερικούς όρους
    clientMsg: isEn ? 'Do not start creatine or protein powder without your nephrologist\'s approval.'
                    : 'Μην ξεκινήσετε κρεατίνη ή πρωτεΐνη σε σκόνη χωρίς έγκριση του νεφρολόγου σας.',
    msg: isEn
    ? '⚠️ ' + names.join(', ') + ': only with your nephrologist\'s approval (kidney condition).'
    : '⚠️ ' + names.join(', ') + ': μόνο με έγκριση νεφρολόγου (νεφρική επιβάρυνση).'};
}

// 🫘 H5: νεφρικός πελάτης → κρεατίνη/πρωτεΐνη σε σκόνη ΔΕΝ εμφανίζονται ως προτεινόμενα (c.selectedSupplements)
// σε πλάνο / PDF / link — μόνο η προειδοποίηση. Όσα πρόσθεσε ο διαιτολόγος (c.supps) μένουν, με προειδοποίηση δίπλα.
function isRenalClient(c) { return !!(c && c.medConditions && c.medConditions.renal); }
function isRenalSuppId(id) { return RENAL_SUPP_IDS.indexOf(id) > -1; }
function isRenalSuppName(n) { return _suppMatch(RENAL_SUPP_IDS, RENAL_SUPP_RX, n); }
function isMinorClient(c) { return !!(c && c.age > 0 && c.age < 18); }
// 🧒 <18: εργογόνα συμπληρώματα → food-first (Desbrow 2014, SDA position statement· AAP). ΟΧΙ: βιταμίνες/
// μέταλλα/ω-3 (ιατρική ένδειξη) και αθλητικά τρόφιμα/ροφήματα καυσίμου (gel, ισοτονικά, ηλεκτρολύτες,
// υδατάνθρακες, recovery drink) — αυτά ακολουθούν κανονικά το CHO module.
var MINOR_ERGO_IDS = ['creatine', 'b_alanine', 'caffeine', 'citrulline', 'l_carn', 'nitrate', 'soda', 'hmb', 'bcaa', 'glutamine',
  'whey', 'casein', 'plant_prot', 'tribulus', 'testoboost', 'ecdy', 'hgh'];
var MINOR_ERGO_RX = /κρεατ[ιί]ν|creatin|αλαν[ιί]ν|alanin|καφε[ιΐί]ν|caffein|κιτρουλ|citrullin|καρνιτ[ιί]ν|carnitin|νιτρικ|nitrate|παντζ|beetroot|σόδα|bicarbonate|\bhmb\b|bcaa|γλουταμ[ιί]ν|glutamin|whey|casein|πρωτε[ιΐί]νη σε σκόνη|protein powder|φυτικ[ηή] πρωτε[ιΐί]νη|pre-?workout|tribulus|testo|ecdyster|hgh/i;
function _suppMatch(ids, rx, idOrName) {
  if (!idOrName) return false;
  var id = suppIdOf(idOrName);
  return id ? ids.indexOf(id) > -1 : rx.test(idOrName);
}
function isMinorErgoSupp(idOrName) { return _suppMatch(MINOR_ERGO_IDS, MINOR_ERGO_RX, idOrName); }
// 😴 Συμπληρώματα ύπνου — επίσης όχι για <18 (απόφαση 2026-12-18). Η μελατονίνη δεν είναι στον κατάλογο· πιάνεται με όνομα.
var SLEEP_SUPP_IDS = ['htp', 'gaba', 'zma', 'valerian'];
var SLEEP_SUPP_RX = /5-?htp|\bgaba\b|\bzma\b|βαλερι[αά]ν|valerian|μελατον[ιί]ν|melatonin|мелатонин/i;
function isSleepSupp(idOrName) { return _suppMatch(SLEEP_SUPP_IDS, SLEEP_SUPP_RX, idOrName); }
// 🚫 «Ενισχυτές ορμονών» — ΠΟΤΕ ως πρόταση, σε καμία ηλικία: χωρίς τεκμηρίωση, κίνδυνος doping (η ecdysterone
// είναι στο πρόγραμμα παρακολούθησης του WADA). Αν τα προσθέσει ο διαιτολόγος → «⚠️ χωρίς τεκμηρίωση · κίνδυνος doping».
var HORMONE_SUPP_IDS = ['tribulus', 'testoboost', 'ecdy', 'hgh'];
var HORMONE_SUPP_RX = /tribulus|testo|ecdyster|εκδυστερ|\bhgh\b|hormone booster|ενισχυτ[ήη]ς ορμον|αυξητικ[ήη]ς ορμ/i;
function isHormoneSupp(idOrName) { return _suppMatch(HORMONE_SUPP_IDS, HORMONE_SUPP_RX, idOrName); }
// ⛔ Αποσύρθηκαν (2026-12-23): δεν επιλέγονται πια και δεν μπαίνουν σε PDF / Word / Google Docs / link. Οι κωδικοί
// μένουν στον κατάλογο ώστε παλιοί πελάτες να ανοίγουν και ο διαιτολόγος να τα βλέπει με σήμανση.
var HIDDEN_SUPP_IDS = ['tribulus', 'testoboost', 'ecdy', 'hgh', 'antiflam'];
var SUPP_HIDDEN_FLAG = '⛔ αποσύρθηκε — δεν εμφανίζεται στον πελάτη';
function isHiddenSupp(idOrName) { return HIDDEN_SUPP_IDS.indexOf(suppIdOf(idOrName)) > -1 || isHormoneSupp(idOrName); }
function minorErgoFor(c, idOrName) { return isMinorClient(c) && (isMinorErgoSupp(idOrName) || isSleepSupp(idOrName)); }
// Όχι ως ΠΡΟΤΕΙΝΟΜΕΝΟ: νεφρικό → κρεατίνη/πρωτεΐνη σε σκόνη· <18 → εργογόνα + ύπνου· όλοι → ενισχυτές ορμονών.
// Ό,τι πρόσθεσε ο διαιτολόγος (c.supps) μένει, με προειδοποίηση/όρια και χωρίς οδηγία χρονισμού για απόδοση.
function renalHidesRecommended(c, name) {
  return (isRenalClient(c) && isRenalSuppName(name)) || minorErgoFor(c, name) || isHiddenSupp(name);
}
// Αθλητής (c.sport) + εργογόνο → «μόνο πιστοποιημένα προϊόντα (Informed Sport / NSF Certified for Sport)» στα κείμενα πελάτη.
function suppCertFor(c, idOrName) { return !!(c && c.sport) && isMinorErgoSupp(idOrName); }
var SUPP_CERT_TXT = {el: 'μόνο πιστοποιημένα προϊόντα (Informed Sport / NSF Certified for Sport)',
  en: 'certified products only (Informed Sport / NSF Certified for Sport)',
  ru: 'только сертифицированные продукты (Informed Sport / NSF Certified for Sport)',
  tr: 'yalnızca sertifikalı ürünler (Informed Sport / NSF Certified for Sport)'};
// Ετικέτες για την ΟΘΟΝΗ του διαιτολόγου (όχι για τον πελάτη).
function suppDietitianFlags(c, id) {
  var f = '';
  if (isRenalClient(c) && isRenalSuppId(id)) f += ' ⚠️ μόνο με έγκριση νεφρολόγου';
  if (minorErgoFor(c, id)) f += ' ⚠️ ανήλικος — μόνο με ενημέρωση γονέα';
  if (isHormoneSupp(id)) f += ' ⚠️ χωρίς τεκμηρίωση · κίνδυνος doping';
  if (isHiddenSupp(id)) f += ' ' + SUPP_HIDDEN_FLAG;
  return f;
}

// Δόσεις για τον ΠΕΛΑΤΗ σε γραμμάρια/mg, όχι ανά κιλό: «0.25-0.40g/kg» → «27-44g» (× βάρος αναφοράς
// πρωτεΐνης H4 — ίδιο με το πραγματικό εκτός ΔΜΣ ≥30), «3-6mg/kg» → mg × πραγματικό βάρος. Και ru (г/кг, мг/кг).
// Review 2026-12-18 (Low): ΜΟΝΟ οι πρωτεΐνες σε σκόνη παίρνουν το βάρος αναφοράς πρωτεΐνης· όλα τα άλλα g/kg
// (π.χ. recovery drink «1g/kg CHO») = πραγματικό βάρος, όπως το CHO module.
var PROTEIN_POWDER_IDS = ['whey', 'casein', 'plant_prot'];
var PROTEIN_POWDER_RX = /whey|casein|πρωτε[ιΐί]νη σε σκόνη|protein powder|φυτικ[ηή] πρωτε[ιΐί]νη|plant protein|протеин|protein tozu/i;
function isProteinPowder(idOrName) { return _suppMatch(PROTEIN_POWDER_IDS, PROTEIN_POWDER_RX, idOrName); }
function suppDoseAbs(dose, c, idOrName) {
  if (!dose || !c) return dose || '';
  var w = +c.weight > 0 ? +c.weight : 0;
  var ref = (isProteinPowder(idOrName) && typeof proteinRefWeight === 'function') ? (proteinRefWeight(c).kg || w) : w;
  if (!(w > 0)) return dose;
  return String(dose).replace(/(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(mg|g|мг|г)\s*\/\s*(kg|кг)/g, function(m, a, b, u) {
    var isMg = (u === 'mg' || u === 'мг'), kg = isMg ? w : ref;
    var f = function(x) { return Math.round(parseFloat(String(x).replace(',', '.')) * kg); };
    return f(a) + (b ? '-' + f(b) : '') + (u === 'г' ? 'г' : (u === 'мг' ? 'мг' : u));
  });
}

// ☕ Καφεΐνη (EFSA 2015 · ISSN 2021): 3–6 mg/kg πραγματικού βάρους, ΠΑΝΤΑ μέσα στα απόλυτα όρια —
// ενήλικες: ≤400 mg/ημέρα, μία δόση πριν την άσκηση ~200 mg (ο διαιτολόγος μπορεί να ορίσει άλλη:
// c.caffeineDoseMg, πάντα ≤ ημερήσιο όριο)· εγκυμοσύνη/θηλασμός: ≤200 mg/ημέρα (maxCaffeineMg πρωτοκόλλου)·
// <18: ≤3 mg/kg/ημέρα. Επιστρέφει {single, daily, group, override}.
function caffeinePlan(c) {
  var w = (c && +c.weight > 0) ? +c.weight : 0;
  var minor = !!(c && c.age > 0 && c.age < 18);
  var daily = 400, group = 'adult';
  if (minor) { daily = w > 0 ? Math.round(3 * w) : 0; group = 'minor'; }
  (typeof getActiveProtocols === 'function' ? getActiveProtocols(c) : []).forEach(function(p) {
    var m = p.restrictions && p.restrictions.maxCaffeineMg;
    if (m && m < daily) { daily = m; group = c.pregnant ? 'pregnancy' : 'lactation'; }
  });
  var single = Math.min(w > 0 ? Math.round(6 * w) : 200, 200, daily);
  var ov = (c && +c.caffeineDoseMg > 0) ? Math.round(+c.caffeineDoseMg) : 0;
  if (ov) single = Math.min(ov, daily);
  return {single: single, daily: daily, group: group, override: !!ov};
}
// Κείμενο δόσης καφεΐνης για τον ΠΕΛΑΤΗ (PDF / link), σε 4 γλώσσες.
function caffeineDoseText(c, lang) {
  var k = caffeinePlan(c), s = k.single, d = k.daily;
  // <18: μόνο το ημερήσιο όριο — καμία οδηγία για απόδοση/προπόνηση
  if (k.group === 'minor') {
    if (!(d > 0)) return '';   // <18 χωρίς βάρος: κανένα «όχι πάνω από 0 mg» — η γραμμή δόσης κρύβεται
    if (lang === 'en') return 'no more than ' + d + ' mg per day';
    if (lang === 'ru') return 'не более ' + d + ' мг в сутки';
    if (lang === 'tr') return 'günde en fazla ' + d + ' mg';
    return 'όχι πάνω από ' + d + ' mg την ημέρα';
  }
  if (lang === 'en') return 'up to ' + s + ' mg about 60 minutes before training (no more than ' + d + ' mg in total per day)';
  if (lang === 'ru') return 'до ' + s + ' мг примерно за 60 минут до тренировки (не более ' + d + ' мг в сутки)';
  if (lang === 'tr') return 'antrenmandan yaklaşık 60 dakika önce en fazla ' + s + ' mg (günde toplam ' + d + ' mg\'ı geçmeyin)';
  return 'έως ' + s + ' mg περίπου 60 λεπτά πριν την προπόνηση (όχι πάνω από ' + d + ' mg συνολικά την ημέρα)';
}
function isCaffeineSupp(idOrName) { return idOrName === 'caffeine' || /καφε[ιΐί]ν|caffein|кофеин|kafein/i.test(idOrName || ''); }
// <18 χωρίς βάρος: δεν υπολογίζεται κανένα όριο (≤3 mg/kg) → η καφεΐνη ΔΕΝ εμφανίζεται καθόλου στα κείμενα πελάτη
// (Word / Google Docs / PDF / link)· στον διαιτολόγο: «⚠️ ανήλικος χωρίς βάρος — καφεΐνη κρυμμένη».
function caffeineHiddenFor(c, idOrName) { return isCaffeineSupp(idOrName) && isMinorClient(c) && !(+c.weight > 0); }
// Δόση συμπληρώματος για τον ΠΕΛΑΤΗ: καφεΐνη → caffeineDoseText (με όρια), αλλιώς g/mg αντί ανά κιλό.
var CHOC_MILK_TXT = {el: 'πρώτη επιλογή: σοκολατούχο γάλα', en: 'first choice: chocolate milk',
  ru: 'лучший вариант: шоколадное молоко', tr: 'ilk tercih: çikolatalı süt'};
// Re-review #1: όπως suppClientDose, με «(βάσει ετικέτας προϊόντος)» όταν δεν βγαίνει δόση — ΕΚΤΟΣ από
// καφεΐνη σε <18 (χωρίς βάρος δεν υπάρχει όριο): τότε καμία γραμμή δόσης, όπως στο link.
function suppClientDoseOrLabel(idOrName, dose, c, lang) {
  var d = suppClientDose(idOrName, dose, c, lang);
  if (d || (isCaffeineSupp(idOrName) && isMinorClient(c))) return d || '';
  return lang === 'en' ? '(per product label)' : '(βάσει ετικέτας προϊόντος)';
}
function suppClientDose(idOrName, dose, c, lang) {
  if (isCaffeineSupp(idOrName)) return caffeineDoseText(c, lang);
  var d = suppDoseAbs(dose, c, idOrName);
  // <18 + recovery drink (αθλητικό τρόφιμο, μένει): πρώτη επιλογή σοκολατούχο γάλα
  if (isMinorClient(c) && (idOrName === 'recovery' || /recovery|αποκατάστασ/i.test(idOrName || '')))
    d = (CHOC_MILK_TXT[lang] || CHOC_MILK_TXT.el) + (d ? ' · ' + d : '');
  return d;
}
// 🩸 Σίδηρος (ανάλυση ελλείψεων ΚΑΙ βασική λίστα): κείμενο αντί για δόση
var SUPP_IRON_TXT = {el: 'Έλεγχος φερριτίνης πριν από συμπλήρωμα σιδήρου. Δόση από γιατρό.',
  en: 'Check ferritin before any iron supplement. Dose set by a doctor.',
  ru: 'Проверьте ферритин перед приёмом любых добавок железа. Дозу назначает врач.',
  tr: 'Herhangi bir demir takviyesinden önce ferritin düzeyinizi kontrol ettirin. Dozu doktor belirler.'};
// Δόση εγγραφής του clientSelectedSupps() για τον ΠΕΛΑΤΗ
function suppSelectedDose(su, c, lang) {
  if (su.note === 'ironFerritin') return SUPP_IRON_TXT[lang] || SUPP_IRON_TXT.el;
  return suppClientDose(su.supplement, su.dose || su.info || '', c, lang);
}
// Πεδίο καταλόγου ('name' | 'dose' | 'd') στη γλώσσα του πελάτη, αλλιώς το βασικό
function suppLoc(o, field, lang) {
  return (lang && lang !== 'el' && o[field + lang.charAt(0).toUpperCase() + lang.slice(1)]) || o[field] || '';
}
// Λήψεις ενός συμπληρώματος καταλόγου, χωρίς όσες ώρες αφαίρεσε ο διαιτολόγος: [{t, dose}] με τη δόση ΑΝΑ ΛΗΨΗ
// (timing[].d). Η συνολική s.dose χρησιμοποιείται μόνο όταν η λήψη είναι μία. Κοινό για Word / Google Docs / link.
function suppTakes(c, s, lang) {
  var all = s.timing || [], excl = c.suppExclude || [];
  return all.filter(function(ti) { return excl.indexOf(s.id + '|' + ti.t) === -1; }).map(function(ti) {
    return {t: ti.t, dose: suppClientDose(s.id, suppLoc(ti, 'd', lang) || (all.length === 1 ? suppLoc(s, 'dose', lang) : ''), c, lang)};
  });
}
// 📄 Συμπληρώματα για τα έγγραφα ΠΕΛΑΤΗ Word (RTF) / Google Docs (docx) — ίδιοι κανόνες με PDF/link (review
// 2026-12-18 H-1): νεφρικό (όχι ως πρόταση + σημείωση νεφρολόγου), <18 (εργογόνα/ύπνου όχι ως πρόταση· όσα
// πρόσθεσε ο διαιτολόγος χωρίς χρονισμό), ενισχυτές ορμονών ποτέ ως πρόταση, καφεΐνη με όρια EFSA, δόσεις σε g/mg,
// «μόνο πιστοποιημένα προϊόντα» για αθλητές. Επιστρέφει {groups:[{timing, items:[{name,dose,source}]}], renalMsg}.
// timing '—' = χωρίς ώρα λήψης (εργογόνο ανηλίκου, πρόταση χωρίς χρονισμό στον κατάλογο).
function clientSuppGroups(c, lang) {
  lang = lang || 'el';
  var isEn = lang === 'en', ll = isEn ? 'en' : 'el';
  var out = {groups: [], renalMsg: null};
  if (!c) return out;
  var renalTxt = isEn ? 'only with your nephrologist\'s approval' : 'μόνο με έγκριση του νεφρολόγου σας';
  var byT = {}, extraT = [];
  var list = (typeof SUPPS !== 'undefined') ? SUPPS : [];
  function add(tm, it) { (byT[tm] = byT[tm] || []).push(it); }
  function deco(idOrName, d) {
    return (d || '') + ((isRenalClient(c) && (isRenalSuppId(idOrName) || isRenalSuppName(idOrName))) ? ' — ⚠️ ' + renalTxt : '')
      + (suppCertFor(c, idOrName) ? ' — ' + SUPP_CERT_TXT[ll] : '');
  }
  (c.supps || []).forEach(function(id) {
    var s = list.find(function(x) { return x.id === id; });
    if (!s || isHiddenSupp(id) || suppOverridden(c, id)) return;
    if (caffeineHiddenFor(c, id)) return;
    function item(dose) { return {name: suppLoc(s, 'name', lang), source: 'existing', dose: deco(id, dose)}; }
    // <18 εργογόνα: χωρίς «πριν/μετά την προπόνηση» → μία γραμμή με τη συνολική δόση
    if (minorErgoFor(c, id)) { add('—', item(suppClientDoseOrLabel(id, suppLoc(s, 'dose', lang), c, lang))); return; }
    // σε κάθε ώρα η δόση ΑΝΑ ΛΗΨΗ, όχι η συνολική
    suppTakes(c, s, lang).forEach(function(tk) {
      if (SUPP_TIMINGS.indexOf(tk.t) === -1) return;
      add(tk.t, item(tk.dose || suppClientDoseOrLabel(id, '', c, lang)));
    });
  });
  clientSelectedSupps(c).forEach(function(su) {
    var nm = su.supplement;
    if (renalHidesRecommended(c, nm) || caffeineHiddenFor(c, nm)) return;
    var it = {name: suppClientName(nm, lang), source: su.inCatalog ? 'existing' : 'recommended', dose: deco(nm, suppSelectedDose(su, c, lang))};
    // Re-review #6: η ώρα λήψης που αποθηκεύτηκε με τη σύσταση (su.timing) — ίδια με το link· χωρίς → «—»
    if (!su.timing || minorErgoFor(c, nm)) { add('—', it); return; }
    if (SUPP_TIMINGS.indexOf(su.timing) === -1 && extraT.indexOf(su.timing) === -1) extraT.push(su.timing);
    add(su.timing, it);
  });
  SUPP_TIMINGS.concat(extraT, ['—']).forEach(function(tm) {
    if (byT[tm] && byT[tm].length) out.groups.push({timing: (isEn && tm !== '—' && typeof EN_SUPP_TIMINGS !== 'undefined' && EN_SUPP_TIMINGS[tm]) || tm, items: byT[tm]});
  });
  var w = getRenalSuppWarning(c, isEn);
  out.renalMsg = w ? w.clientMsg : null;
  return out;
}

// Get protocol for a specific condition
function getProtocol(condition) {
  return MEDICAL_PROTOCOLS[condition] || null;
}

// Get all active protocols for a client
function getActiveProtocols(client) {
  var protocols = [];
  // ✅ Εγκυμοσύνη ρέει αυτόματα εδώ από c.pregnant (φόρμα πελάτη) — όχι ξεχωριστό checkbox
  // στο modal Ιατρικές Συνθήκες, ώστε να μην υπάρχουν δύο σημαίες που μπορούν να αποσυγχρονιστούν.
  if(client.pregnant){
    var pregProtocol = getProtocol('pregnancy');
    if(pregProtocol) protocols.push(pregProtocol);
  } else if(client.lactating){
    var lactProtocol = getProtocol('lactation');
    if(lactProtocol) protocols.push(lactProtocol);
  }
  if(!client.medConditions) return protocols;

  Object.keys(client.medConditions).forEach(function(condition) {
    if(client.medConditions[condition]) {
      var protocol = getProtocol(condition);
      if(protocol) protocols.push(protocol);
    }
  });

  return protocols;
}

// Union of avoidFoods across every active protocol (e.g. Διαβήτης + Χοληστερόλη at once) — feeds genPlan()'s exclusion list.
function getProtocolAvoidFoods(client) {
  var avoid = [];
  getActiveProtocols(client).forEach(function(protocol) {
    (protocol.restrictions.avoidFoods || []).forEach(function(food) {
      if (avoid.indexOf(food) === -1) avoid.push(food);
    });
  });
  return avoid;
}

// H6 (2026-12-18): η applyProtocolMacros (Διαβήτης → πρωτεΐνη 35% / υδατ. 40%) αφαιρέθηκε. Η πρωτεΐνη
// έρχεται από το g/kg βάρους αναφοράς (H3/H4)· οι υδατάνθρακες του διαβήτη είναι ήπια προειδοποίηση
// (getDiabetesCarbWarning).

// Ανώτατο % υδατανθράκων για τις ημέρες carb-loading (Διαβήτης: 50%) — το μικρότερο από τα ενεργά
// πρωτόκολλα, ή null. Ο στόχος 10 g/kg του carb-loading δεν ξεπερνά ποτέ αυτό το όριο.
function getProtocolCarbCapPct(client) {
  var candidates = [];
  getActiveProtocols(client).forEach(function(protocol) {
    var r = protocol.restrictions || {};
    if (r.carbLoadCapPct != null) candidates.push(r.carbLoadCapPct);
  });
  return candidates.length ? Math.min.apply(null, candidates) : null;
}
// 🩺 Διαβήτης: ήπια προειδοποίηση αν οι υδατάνθρακες είναι εκτός 40–50% των θερμίδων. Όχι σε εγκυμοσύνη
// (εκεί ισχύει το κατώτατο 175 g/ημ. — GDM). Επιστρέφει {msg, pct} ή null.
function getDiabetesCarbWarning(c, carbG, kcal) {
  if (!c || !c.medConditions || !c.medConditions.diabetes || c.pregnant || !(kcal > 0)) return null;
  var p = PROTOCOLS_SOFT_CARB();
  var pct = Math.round(carbG * 4 / kcal * 100);
  if (pct >= p.lo && pct <= p.hi) return null;
  return {pct: pct, msg: '🩺 Διαβήτης: υδατάνθρακες ' + pct + '% (' + carbG + ' g) — οδηγός ' + p.lo + '–' + p.hi + '%. '
    + 'Ήπια σύσταση, όχι όριο: ποιότητα πρώτα — ολικής άλεσης, όσπρια, λαχανικά, ίνες ≥30 g/ημ., λίγα πρόσθετα σάκχαρα.'};
}
function PROTOCOLS_SOFT_CARB() {
  var r = (typeof MEDICAL_PROTOCOLS !== 'undefined' && MEDICAL_PROTOCOLS.diabetes && MEDICAL_PROTOCOLS.diabetes.restrictions) || {};
  return r.softCarbPct || {lo: 40, hi: 50};
}

// 🌾 Στόχος ινών/ημ. από ενεργά πρωτόκολλα (Διαβήτης, Χοληστερόλη: 30g) — το μεγαλύτερο κερδίζει.
// Επιστρέφει {g, names} ή null. Το banner ινών του εβδομαδιαίου πλάνου παίρνει max(DRI, αυτό).
function getProtocolFiberTarget(client) {
  var best = 0, names = [];
  getActiveProtocols(client).forEach(function(protocol) {
    var m = (protocol.restrictions || {}).minFiberGrams;
    if (m) { if (m > best) best = m; names.push(protocol.icon + ' ' + protocol.name.replace(/\s*\(.*$/, '')); }
  });
  return best ? {g: best, names: names} : null;
}

// 🧂/🩸 Όρια νατρίου (maxSodium, mg/ημ.) και κορεσμένων (maxSaturatedFatPercentage, % θερμίδων) από τα
// ενεργά πρωτόκολλα — το αυστηρότερο κερδίζει. {na, naNames, sfPct, sfNames} ή null. 2026-10-15.
function getProtocolNutrientLimits(client) {
  var o = {na: null, naNames: [], sfPct: null, sfNames: []};
  var repro = !!(client && (client.pregnant || client.lactating));
  // Review 2026-12-18: <18 με νεφρικό → ούτε αυτόματο όριο νατρίου (η παιδική ΧΝΝ μπορεί να έχει απώλεια
  // αλατιού· το νάτριο το ορίζει ο νεφρολόγος) — ίδιο με την πρωτεΐνη (clientProteinInfo).
  var minor = isMinorClient(client);
  // Re-review #3: (νεφρικό + <18) Ή εγκυμοσύνη → ΚΑΝΕΝΑ αυτόματο όριο νατρίου από ΚΑΝΕΝΑ πρωτόκολλο (ούτε
  // υπέρταση) — παιδική ΧΝΝ: πιθανή απώλεια αλατιού· ACOG: όχι συστηματικός περιορισμός αλατιού στην υπέρταση
  // κύησης. Αντί για όριο: o.naDoctor = {reason, names} → ενημέρωση «σύμφωνα με τον γιατρό».
  var renalOn = !!(client && client.medConditions && client.medConditions.renal);
  var naBlock = (renalOn && minor) ? 'ανήλικος με νεφρική επιβάρυνση' : ((client && client.pregnant) ? 'εγκυμοσύνη' : null);
  var naDocNames = [];
  getActiveProtocols(client).forEach(function(protocol) {
    var r = protocol.restrictions || {}, nm = protocol.icon + ' ' + protocol.name.replace(/\s*\(.*$/, '');
    if (r.maxSaturatedFatPercentage) { o.sfPct = o.sfPct == null ? r.maxSaturatedFatPercentage : Math.min(o.sfPct, r.maxSaturatedFatPercentage); o.sfNames.push(nm); }
    if (!r.maxSodium) return;
    if (naBlock) { naDocNames.push(nm); return; }
    // H5: νεφρικό σε εγκυμοσύνη/θηλασμό ή ανήλικο → καμία αυτόματη αλλαγή νατρίου (απαιτείται νεφρολόγος)
    if ((repro || minor) && protocol === MEDICAL_PROTOCOLS.renal) return;
    o.na = o.na == null ? r.maxSodium : Math.min(o.na, r.maxSodium); o.naNames.push(nm);
  });
  if (naDocNames.length) o.naDoctor = {reason: naBlock, names: naDocNames};
  return (o.na != null || o.sfPct != null || o.naDoctor) ? o : null;
}

// ⚠️ «Προειδοποίηση» τρόφιμα (restrictions.warnFoods) που υπάρχουν τώρα στο πλάνο — μετριούνται ανά
// όρο (κάθε φαγητό που τον έχει στο όνομα ή στα υλικά του), ανά πρωτόκολλο. 2026-10-15.
// Επιστρέφει [{icon, name, label, hits:[{term,count}]}] μόνο για πρωτόκολλα με ≥1 εύρημα.
function getProtocolWarnHits(client) {
  if (!client || !client.weekPlan || typeof foodIsExcludedByNameOrIngredient !== 'function') return [];
  var out = [];
  getActiveProtocols(client).forEach(function(protocol) {
    var terms = (protocol.restrictions || {}).warnFoods || [];
    if (!terms.length) return;
    var hits = terms.map(function(t) {
      var norm = [normalizeGreekText(t)], n = 0;
      Object.keys(client.weekPlan).forEach(function(d) {
        (client.weekPlan[d] || []).forEach(function(meal) {
          (meal.foods || []).forEach(function(f) { if (foodIsExcludedByNameOrIngredient(f.n, norm)) n++; });
        });
      });
      return {term: t, count: n};
    }).filter(function(h) { return h.count > 0; }).sort(function(a, b) { return b.count - a.count; });
    if (hits.length) out.push({icon: protocol.icon, name: protocol.name.replace(/\s*\(.*$/, ''), label: protocol.restrictions.warnLabel || '', hits: hits});
  });
  return out;
}

// 🌿 Μερίδες πάνω από το όριο (restrictions.portionLimits, π.χ. Low-FODMAP: μπανάνα ≤100g) — ανά
// εμφάνιση στο πλάνο, ακριβές όνομα. [{icon, name, hits:[{food, max, maxG, count, note}]}]. 2026-10-15.
function getProtocolPortionHits(client) {
  if (!client || !client.weekPlan) return [];
  var out = [];
  getActiveProtocols(client).forEach(function(protocol) {
    var lim = (protocol.restrictions || {}).portionLimits || [];
    if (!lim.length) return;
    var byName = {};
    lim.forEach(function(l) { l.names.forEach(function(n) { byName[n] = l; }); });
    var hits = {};
    Object.keys(client.weekPlan).forEach(function(d) {
      (client.weekPlan[d] || []).forEach(function(meal) {
        (meal.foods || []).forEach(function(f) {
          var l = byName[f.n]; if (!l || !(f.g > l.max)) return;
          var h = hits[f.n] || (hits[f.n] = {food: f.n, max: l.max, maxG: 0, count: 0, note: l.note || ''});
          h.count++; if (f.g > h.maxG) h.maxG = Math.round(f.g);
        });
      });
    });
    var list = Object.keys(hits).map(function(k) { return hits[k]; }).sort(function(a, b) { return b.count - a.count; });
    if (list.length) out.push({icon: protocol.icon, name: protocol.name.replace(/\s*\(.*$/, ''), hits: list});
  });
  return out;
}

// 🔄 Αντικαταστάσεις πρωτοκόλλου που υπάρχουν ΤΩΡΑ στο πλάνο: [{from,to,kcal,count,protocols}].
// Αν δύο πρωτόκολλα έχουν την ίδια αντικατάσταση (π.χ. λευκό ψωμί), μετριέται μία φορά.
function findProtocolSwapsInPlan(client) {
  if (!client || !client.weekPlan) return [];
  var byFrom = {}, order = [];
  getActiveProtocols(client).forEach(function(protocol) {
    (protocol.planSwaps || []).forEach(function(s) {
      if (typeof FOODS !== 'undefined' && !FOODS[s.to]) return;
      if (!byFrom[s.from]) { byFrom[s.from] = {from: s.from, to: s.to, kcal: !!s.kcal, count: 0, protocols: []}; order.push(s.from); }
      if (byFrom[s.from].protocols.indexOf(protocol.icon) === -1) byFrom[s.from].protocols.push(protocol.icon);
    });
  });
  if (!order.length) return [];
  Object.keys(client.weekPlan).forEach(function(d) {
    (client.weekPlan[d] || []).forEach(function(meal) {
      (meal.foods || []).forEach(function(f) { if (byFrom[f.n]) byFrom[f.n].count++; });
    });
  });
  return order.map(function(k) { return byFrom[k]; }).filter(function(s) { return s.count > 0; });
}

// Εφαρμόζει όλες τις αντικαταστάσεις στο πλάνο (με επιβεβαίωση + Αναίρεση/Ctrl+Z).
function applyProtocolSwaps() {
  var c = getC(); if (!c) return;
  var swaps = findProtocolSwapsInPlan(c);
  if (!swaps.length) { dietoToast('✓ Δεν υπάρχουν τρόφιμα για αντικατάσταση'); return; }
  var lines = swaps.map(function(s) {
    return '• ' + s.from + ' → ' + s.to + ' (×' + s.count + ')' + (s.kcal ? ' · ίδιες θερμίδες' : '');
  });
  var msg = lines.join('\n') + '\n\nΟι ποσότητες μένουν ίδιες, εκτός όπου γράφει «ίδιες θερμίδες».';
  showConfirmDialog(msg, function() {
    var oldPlan = deepClone(c.weekPlan), n = 0;
    var map = {}; swaps.forEach(function(s) { map[s.from] = s; });
    Object.keys(c.weekPlan).forEach(function(d) {
      (c.weekPlan[d] || []).forEach(function(meal) {
        (meal.foods || []).forEach(function(f) {
          var s = map[f.n]; if (!s) return;
          if (s.kcal && FOODS[f.n] && FOODS[s.to] && FOODS[s.to].k > 0) f.g = Math.max(1, Math.round(f.g * FOODS[f.n].k / FOODS[s.to].k));
          f.n = s.to; n++;
        });
      });
    });
    var newPlan = deepClone(c.weekPlan);
    var restore = function(p) { c.weekPlan = deepClone(p); save(); renderWeekTable(); };
    // Μπαίνει στο ιστορικό αναίρεσης ώστε να δουλεύει το «↶ Αναίρεση» / Ctrl+Z.
    if (window.undoRedoManager) window.undoRedoManager.execute({execute: function() { restore(newPlan); }, undo: function() { restore(oldPlan); }, redo: function() { restore(newPlan); }});
    else restore(newPlan);
    dietoToast('✓ ' + n + (n === 1 ? ' τρόφιμο αντικαταστάθηκε' : ' τρόφιμα αντικαταστάθηκαν') + ' — ↶ Αναίρεση για επαναφορά');
  }, {icon: '🔄', title: 'Αντικαταστάσεις πρωτοκόλλου', confirmLabel: 'Εφαρμογή'});
}

// Show medical protocol details with official sources
function showMedicalProtocol(condition) {
  var protocol = getProtocol(condition);
  if(!protocol) {
    showErrorToast('Δεν βρέθηκε πρωτόκολο για: ' + condition);
    return;
  }

  var html = '<div style="padding:20px;max-width:600px;font-family:Arial,sans-serif;">';
  html += '<h3 style="color:#025857;margin-top:0;border-bottom:3px solid #E2EEE5;padding-bottom:10px;">' + protocol.icon + ' ' + protocol.name + '</h3>';

  // ✅ ΕΓΚΥΜΟΣΥΝΗ: δυναμικό μπλοκ τριμήνου βάσει της εβδομάδας κύησης του ενεργού πελάτη
  if(condition==='pregnancy'){
    var pc=getC();
    if(pc && pc.pregnant){
      var pt=calcTDEE(pc);
      html += '<div style="background:#E2EEE5;padding:12px;border-radius:6px;margin-bottom:15px;">';
      html += '<strong style="color:#025857;">'+esc(getPregTrimesterLabel(pc.gestationalWeek)||'Τρίμηνο άγνωστο')+'</strong>';
      html += '<div style="display:flex;gap:16px;margin-top:6px;font-size:13px;color:var(--text-strong);">';
      html += '<span>Επιπλέον θερμίδες: <strong>+'+(pt.pregAdd||0)+' kcal</strong></span>';
      html += '<span>Στόχος: <strong>'+pt.target+' kcal</strong> · Π:'+pt.p+'g</span>';
      html += '</div>';
      html += '<div style="margin-top:8px;font-size:12px;color:var(--text-strong);line-height:1.5;">'+esc(getPregnancyTrimesterNote(pc.gestationalWeek))+'</div>';
      html += '</div>';

      var pFlags=(typeof getPregnancySafetyFlags==='function')?getPregnancySafetyFlags(pc):[];
      if(pFlags.length>0){
        html += '<div style="margin-bottom:15px;"><strong style="color:var(--text-strong);font-size:13px;">🔗 Αλληλεπιδράσεις με άλλα ενεργά πρωτόκολλα/ρυθμίσεις:</strong>';
        pFlags.forEach(function(f){
          var bg=f.level==='block'?'#fdecea':(f.level==='warn'?'#fff3e0':'#f5f5f5');
          var bd=f.level==='block'?'#d32f2f':(f.level==='warn'?'#ff9800':'#999');
          var ic=f.level==='block'?'🚫':(f.level==='warn'?'⚠️':'ℹ️');
          html += '<div style="background:'+bg+';border-left:4px solid '+bd+';padding:8px 10px;border-radius:4px;margin-top:6px;font-size:12px;color:var(--text-strong);line-height:1.5;">'+ic+' '+esc(f.msg)+'</div>';
        });
        html += '</div>';
      }

      var wg=(typeof checkGestationalWeightGain==='function')?checkGestationalWeightGain(pc):null;
      if(wg){
        var wgBg=wg.status==='above'?'#fdecea':(wg.status==='below'?'#fff3e0':'#e8f5e9');
        var wgBd=wg.status==='above'?'#d32f2f':(wg.status==='below'?'#ff9800':'#4caf50');
        var wgTxt=wg.status==='above'?'Πάνω από το συνολικό εύρος IOM':(wg.status==='below'?'Κάτω από το αναμενόμενο κοντά στον τοκετό':'Εντός εύρους IOM');
        html += '<div style="background:'+wgBg+';border-left:4px solid '+wgBd+';padding:10px 12px;border-radius:4px;margin-bottom:15px;font-size:12px;color:var(--text-strong);">';
        html += '<strong>⚖️ Αύξηση βάρους κύησης:</strong> '+wg.gained+' kg μέχρι τώρα (ΔΜΣ προ εγκυμοσύνης '+wg.bmi+' — '+wg.range.label+', εύρος IOM '+wg.range.min+'-'+wg.range.max+' kg) — <strong>'+wgTxt+'</strong>';
        html += '</div>';
      }
    }
  }

  // RESTRICTIONS (some protocols, e.g. sports supplement/education-only ones, have nothing to avoid)
  if(protocol.restrictions.avoidFoods && protocol.restrictions.avoidFoods.length > 0) {
    html += '<div style="margin-bottom:15px;"><strong style="color:#d32f2f;">🚫 Αποφύγετε:</strong>';
    html += '<ul style="margin:8px 0;color:var(--text-strong);">';
    protocol.restrictions.avoidFoods.forEach(function(food) {
      html += '<li style="margin:4px 0;">' + food.replace(/^=/, '') + '</li>';
    });
    html += '</ul></div>';
  }

  // ΜΕ ΜΕΤΡΟ (warnFoods) — επιτρέπονται, μετριούνται σε banner πάνω από το πλάνο
  if(protocol.restrictions.warnFoods && protocol.restrictions.warnFoods.length > 0) {
    html += '<div style="margin-bottom:15px;"><strong style="color:#e65100;">⚠️ Με μέτρο (' + esc(protocol.restrictions.warnLabel || '') + '):</strong>';
    html += '<div style="margin:6px 0;color:var(--text-strong);line-height:1.6;">' + protocol.restrictions.warnFoods.map(esc).join(' · ') + '</div></div>';
  }

  // ΟΡΙΟ ΜΕΡΙΔΑΣ (portionLimits) — επιτρέπονται έως X g ανά μερίδα
  if(protocol.restrictions.portionLimits && protocol.restrictions.portionLimits.length > 0) {
    html += '<div style="margin-bottom:15px;"><strong style="color:#e65100;">📏 Επιτρέπονται έως (ανά μερίδα):</strong>';
    html += '<div style="margin:6px 0;color:var(--text-strong);line-height:1.6;">' + protocol.restrictions.portionLimits.map(function(l) {
      return esc(l.names.join(' / ')) + ' ≤' + l.max + 'g' + (l.note ? ' (' + esc(l.note) + ')' : '');
    }).join(' · ') + '</div></div>';
  }

  // FOOD REPLACEMENTS
  if(protocol.foodReplacements && Object.keys(protocol.foodReplacements).length > 0) {
    html += '<div style="margin-bottom:15px;background:var(--panel-bg);padding:10px;border-radius:6px;"><strong style="color:#0277bd;">🔄 Αντικαταστάσεις τροφίμων:</strong>';
    html += '<ul style="margin:8px 0;color:var(--text-strong);">';
    Object.keys(protocol.foodReplacements).forEach(function(original) {
      html += '<li style="margin:4px 0;"><em>"' + original + '"</em> → <strong>"' + protocol.foodReplacements[original] + '"</strong></li>';
    });
    html += '</ul></div>';
  }

  // SUPPLEMENTS
  if(protocol.supplements && protocol.supplements.length > 0) {
    html += '<div style="margin-bottom:15px;"><strong style="color:#388e3c;">💊 Συνιστώμενα συμπληρώματα:</strong>';
    html += '<ul style="margin:8px 0;color:var(--text-strong);">';
    protocol.supplements.forEach(function(supp) {
      html += '<li style="margin:4px 0;">' + supp + '</li>';
    });
    html += '</ul></div>';
  }

  // NOTES
  html += '<div style="background:#e8f5e9;padding:12px;border-left:4px solid #4caf50;margin-bottom:15px;border-radius:4px;">';
  html += '<strong style="color:#1b5e20;">📋 Σημειώσεις:</strong><br>';
  html += '<span style="color:#2e7d32;line-height:1.6;">' + protocol.notes + '</span>';
  html += '</div>';

  // OFFICIAL SOURCES
  if(protocol.sources && protocol.sources.length > 0) {
    html += '<div style="background:#e3f2fd;padding:12px;border-left:4px solid #2196f3;border-radius:4px;">';
    html += '<strong style="color:#0d47a1;">📚 Επίσημες Πηγές:</strong>';
    html += '<ul style="margin:8px 0;color:#0d47a1;">';
    protocol.sources.forEach(function(source) {
      html += '<li style="margin:6px 0;">';
      html += '<a href="' + source.url + '" target="_blank" rel="noopener noreferrer" style="color:#1976d2;text-decoration:none;font-weight:500;">';
      html += source.name + ' ↗';
      html += '</a>';
      html += ' <span style="color:var(--text-muted);font-size:12px;">[Επίσημη πηγή]</span>';
      html += '</li>';
    });
    html += '</ul>';
    html += '<small style="color:#555;margin-top:8px;display:block;">Κλικ για πρόσβαση στις επίσημες κατευθύνσεις</small>';
    html += '</div>';
  }

  // DISCLAIMER
  html += '<div style="background:#fff3e0;padding:10px;border-left:4px solid #ff9800;margin-top:15px;border-radius:4px;font-size:12px;color:#666;">';
  html += '<strong style="color:#e65100;">⚠️ ΣΗΜΑΝΤΙΚΟ:</strong><br>';
  html += 'Αυτές οι κατευθύνσεις βασίζονται σε επίσημες οργανώσεις υγείας. Συμβουλευθείτε πάντα έναν ιατρό πριν αλλάξετε τη διατροφή του πελάτη.';
  html += '</div>';

  html += '</div>';

  // ✅ FIX #3: Clean up old modals before creating new one (prevents memory leak)
  var oldOverlay = document.querySelector('[data-medical-modal-overlay]');
  var oldModal = document.querySelector('[data-medical-modal]');
  if (oldOverlay && oldOverlay.parentNode) oldOverlay.parentNode.removeChild(oldOverlay);
  if (oldModal && oldModal.parentNode) oldModal.parentNode.removeChild(oldModal);

  // Use modal instead of alert for better display
  var modalDiv = document.createElement('div');
  modalDiv.setAttribute('data-medical-modal', 'true');
  modalDiv.innerHTML = html;
  modalDiv.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:var(--card-bg);padding:0;border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,0.3);z-index:9999;max-height:90vh;overflow-y:auto;width:90%;max-width:650px;';

  // Close button
  var closeBtn = document.createElement('button');
  closeBtn.innerHTML = '✕ Κλείσιμο';
  closeBtn.style.cssText = 'position:absolute;top:10px;right:10px;background:#ff6b35;color:white;border:none;padding:8px 15px;border-radius:4px;cursor:pointer;font-weight:bold;';
  closeBtn.onclick = function() {
    if (overlay.parentNode) document.body.removeChild(overlay);
    if (modalDiv.parentNode) document.body.removeChild(modalDiv);
  };
  modalDiv.appendChild(closeBtn);

  // Overlay
  var overlay = document.createElement('div');
  overlay.setAttribute('data-medical-modal-overlay', 'true');
  overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:9998;';
  overlay.onclick = function() {
    if (overlay.parentNode) document.body.removeChild(overlay);
    if (modalDiv.parentNode) document.body.removeChild(modalDiv);
  };

  document.body.appendChild(overlay);
  document.body.appendChild(modalDiv);
}

// Apply medical protocols when checkbox changes
function applyMedicalProtocol(condition, isChecked) {
  var c = getC();
  if(!c) return;

  var protocol = getProtocol(condition);
  if(!protocol) return;

  if(isChecked) {
    showSuccessToast('✅ ' + protocol.icon + ' ' + protocol.name + ' ενεργοποιήθηκε');
  } else {
    showSuccessToast('❌ ' + protocol.icon + ' ' + protocol.name + ' απενεργοποιήθηκε');
  }

  // If there's an active plan, show recommendation to regenerate
  if(c.weekPlan && c.weekPlan.length > 0) {
    var msg = protocol.icon + ' ' + protocol.name + ' ενεργοποιήθηκε.\n\n';
    msg += 'Θέλετε να δημιουργήσετε νέο πλάνο με αυτό το πρωτόκολο;';
    showConfirmDialog(msg, function(){
      genPlanWithUndo();
    }, {icon: protocol.icon, confirmLabel:'Δημιουργία'});
  }
}

// 5. Generate progress report
// ✅ IMPROVED UX: FAB Menu Toggle
function fabMenu(){
  var menu = document.getElementById('fab-menu');
  // ✅ 2026-08-06: η σελίδα Πελάτες έχει πλέον δικό της "+ Νέος πελάτης" κουμπί στο toolbar (βλ.
  // renderClients, js/client-list/clients-tab.js) — η ίδια γραμμή εδώ μέσα είναι διπλότυπη ΜΟΝΟ όσο είσαι ήδη
  // εκεί. Σε κάθε άλλο tab (Αρχική/Διατροφές/Συνταγές/προφίλ πελάτη) παραμένει η μοναδική γρήγορη
  // πρόσβαση, οπότε δεν αφαιρείται ολόκληρη — κρύβεται μόνο όταν είναι πράγματι περιττή. Το
  // #client-list υπάρχει στο DOM μόνο όσο είναι ανοιχτή η λίστα Πελάτες (renderMain/renderHome/κ.λπ.
  // αντικαθιστούν ολόκληρο το #main όταν φεύγεις από εκεί).
  var newClientBtn = document.getElementById('fab-menu-newclient');
  if(newClientBtn) newClientBtn.style.display = document.getElementById('client-list') ? 'none' : '';
  if(menu.style.display === 'none' || !menu.style.display){
    menu.style.display = 'block';
  } else {
    menu.style.display = 'none';
  }
}

// Close FAB menu when clicking elsewhere. Two different buttons open this same menu — the
// circular "+" (#fab-btn) and the "⋯" quick-actions button (#fab-btn-alt) shown instead of it on
// the plan tab (see swTab()) — so a click on either must count as "inside", not just the first one.
document.addEventListener('click', function(e){
  var fab = document.getElementById('fab-btn');
  var fabAlt = document.getElementById('fab-btn-alt');
  var menu = document.getElementById('fab-menu');
  var insideTrigger = (fab && fab.contains(e.target)) || (fabAlt && fabAlt.contains(e.target));
  if(!insideTrigger && !menu.contains(e.target)){
    menu.style.display = 'none';
  }
});

// ✅ IMPROVED UX: Update Breadcrumbs
function updateBreadcrumbs(){
  var c = getC();
  var bc = document.getElementById('breadcrumbs');
  var current = document.getElementById('breadcrumb-current');

  // ✅ Safety checks - breadcrumbs may not exist in all layouts
  if(!bc || !current) return;

  if(c){
    bc.style.display = 'flex';
    current.textContent = '👤 ' + (c.name || 'Πελάτης');
  } else {
    bc.style.display = 'none';
  }
}

// ✅ IMPROVED UX: Onboarding Tour (first time only)
function initOnboarding(){
  // Βήμα 6 (2026-11-22): το tip «Πάτα το + για γρήγορες ενέργειες» καταργήθηκε — έβγαινε πάνω δεξιά
  // πάνω από τα κουμπιά της κεφαλίδας και δεν λέει πια κάτι καινούργιο.
  try{ localStorage.setItem('dietologist-tour-done','true'); }catch(e){}
  return;

  // Show onboarding tooltip after 1 second
  setTimeout(function(){
    showSuccessToast('💡 Tip: Πάτα το + για γρήγορες ενέργειες!');
    localStorage.setItem('dietologist-tour-done', 'true');
  }, 1000);
}

// ✅ IMPROVED UX: Smooth animations for client cards
// ✅ IMPROVED UX: Show onboarding on first load
// ✅ SUPPLEMENT SELECTOR (Page 1)
// Single shared source for the "already taking" quick-pick list — was previously
// duplicated (with independently-editable dosage strings) in both
// toggleSupplementSelector() and savePage1Supplements().
var COMMON_SUPPS = [
  { name: 'Πολυβιταμίνη', dosage: '1 δισκίο/ημέρα', timing: 'πρωί με φαγητό' },
  { name: 'Βιταμίνη D3', dosage: '1000-2000 IU/ημέρα', timing: 'πρωί με φαγητό' },
  { id: 'omega3', name: 'Ωμέγα-3', dosage: '1000-2000 mg/ημέρα', timing: 'με φαγητό' },
  { name: 'Μαγνήσιο', dosage: '300-400 mg/ημέρα', timing: 'βράδυ' },
  { name: 'Ασβέστιο', dosage: '800-1000 mg/ημέρα', timing: 'με φαγητό' },
  { name: 'Σίδηρος', dosage: SUPP_IRON_TXT.el, timing: '' },
  { id: 'zinc', name: 'Ψευδάργυρος', dosage: '10-15 mg/ημέρα', timing: 'με φαγητό' },
  { name: 'Βιταμίνη B12', dosage: '1000 mcg/εβδομάδα', timing: 'οποιαδήποτε ώρα' },
  { name: 'Κρεατίνη', dosage: '5 g/ημέρα', timing: 'με γεύμα' },
  { id: 'whey', name: 'Πρωτεΐνη Σκόνη', dosage: '25-50 g/ημέρα', timing: 'μετά την άσκηση' }
];

// ✅ NEW: Combined supplements modal (merges current + recommended)
function openCombinedSupplementsModal() {
  toggleSupplementSelector(); // Use existing logic
}

function toggleSupplementSelector() {
  var c = getC();
  if (!c) {
    showErrorToast('Δημιουργήστε πρώτα έναν πελάτη');
    return;
  }

  // Create modal if not exists
  var modal = document.getElementById('supp-selector-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'supp-selector-modal';
    modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);display:flex;justify-content:center;align-items:center;z-index:2000;';
    document.body.appendChild(modal);
  }

  // Build HTML with supplement checkboxes
  var suppListHtml = '<div style="background:var(--card-bg);border-radius:10px;padding:25px;max-width:600px;max-height:80vh;overflow-y:auto;box-shadow:0 4px 20px rgba(0,0,0,0.3);">';
  suppListHtml += '<h2 style="color:#025857;margin:0 0 15px 0;">💊 Συμπληρώματα που Παίρνει Ήδη ο Πελάτης</h2>';
  suppListHtml += '<p style="color:#666;font-size:12px;margin:0 0 15px 0;">Τικάρετε ό,τι χρησιμοποιεί ήδη τακτικά. Για προτάσεις νέων συμπληρωμάτων βάσει του πλάνου, δες «💊» στο «Πλάνο» — και τα δύο εμφανίζονται μαζί στο PDF.</p>';

  // List common supplements
  var commonSupps = COMMON_SUPPS;

  suppListHtml += '<div style="display:grid;gap:10px;margin:15px 0;">';

  commonSupps.forEach(function(supp, idx) {
    var isSelected = !!selectedSuppFor(c, supp.name);
    suppListHtml += '<label style="display:flex;align-items:flex-start;gap:10px;padding:10px;background:var(--panel-bg);border-radius:6px;cursor:pointer;border:2px solid '+(isSelected?'#025857':'#ddd')+';transition:all 0.2s;">';
    suppListHtml += '<input type="checkbox" id="supp-cb-'+idx+'" '+(isSelected?'checked':'')+' style="width:18px;height:18px;cursor:pointer;margin-top:2px;">';
    suppListHtml += '<div style="flex:1;">';
    suppListHtml += '<div style="font-weight:600;color:var(--text-strong);">'+supp.name+'</div>';
    suppListHtml += '<div style="font-size:12px;color:#666;">📋 '+supp.dosage+'</div>';
    suppListHtml += '<div style="font-size:12px;color:var(--text-muted);">⏰ '+supp.timing+'</div>';
    suppListHtml += '</div>';
    suppListHtml += '</label>';
  });

  suppListHtml += '</div>';
  suppListHtml += '<div style="display:flex;gap:10px;margin-top:20px;border-top:1px solid #ddd;padding-top:15px;">';
  suppListHtml += '<button onclick="savePage1Supplements()" style="flex:1;background:#025857;color:white;border:none;padding:12px;border-radius:6px;cursor:pointer;font-weight:bold;font-size:13px;">✓ Αποθήκευση</button>';
  suppListHtml += '<button onclick="closePage1SupplementSelector()" style="flex:1;background:#999;color:white;border:none;padding:12px;border-radius:6px;cursor:pointer;font-weight:bold;font-size:13px;">✕ Κλείσιμο</button>';
  suppListHtml += '</div>';
  suppListHtml += '</div>';

  modal.innerHTML = suppListHtml;
  modal.style.display = 'flex';

  // Close on overlay click
  modal.addEventListener('click', function(e) {
    if (e.target === modal) closePage1SupplementSelector();
  });
}

function closePage1SupplementSelector() {
  var modal = document.getElementById('supp-selector-modal');
  if (modal) modal.style.display = 'none';
}

function savePage1Supplements() {
  var c = getC();
  if (!c) return;

  var checkboxes = document.querySelectorAll('#supp-selector-modal input[type="checkbox"]:checked');
  var selectedSupps = [];

  // Common supplements data
  var commonSupps = COMMON_SUPPS;

  checkboxes.forEach(function(cb) {
    var id = cb.id.replace('supp-cb-', '');
    var supp = commonSupps[id];
    if (supp) {
      selectedSupps.push(supp);
    }
  });

  // ✅ Merge instead of overwrite: this modal only knows about the fixed "already taking"
  // list above, so keep whatever the plan-based suggestions modal (Tab 2, "💊" in Εβδομαδιαίο
  // πλάνο) already saved for names outside that list — otherwise saving here would silently
  // wipe out those recommendations from c.selectedSupplements.
  applyBasicSupps(c, selectedSupps);
  save();
  closePage1SupplementSelector();

  showSuccessToast('✓ Συμπληρώματα αποθηκεύτηκαν!');
}

// ✅ FOOD UNIT CYCLING FUNCTION
function cycleUnit(d, mi, fi) {
  var c = getC();
  if (!c || !c.weekPlan[d] || !c.weekPlan[d][mi] || !c.weekPlan[d][mi].foods[fi]) return;

  var food = c.weekPlan[d][mi].foods[fi];
  var fu = FOOD_UNITS[food.n];

  if (!fu) {
    // No predefined units - just use grams
    if (!food.u || food.u === 'g') return;
    food.u = 'g';
  } else {
    // Cycle through: stored unit → g → stored unit
    var possibleUnits = ['g', fu.u];
    var currentIdx = possibleUnits.indexOf(food.u !== undefined ? food.u : fu.u);
    var nextIdx = (currentIdx + 1) % possibleUnits.length;
    food.u = possibleUnits[nextIdx];
  }

  save();
  renderWeekTable();
}

// ✅ MEAL MENU DROPDOWN FUNCTIONS
function toggleMealMenu(menuId) {
  var menu = document.getElementById(menuId);
  if (!menu) return;

  // Close all other menus first
  document.querySelectorAll('.meal-menu-dropdown').forEach(function(m) {
    if (m.id !== menuId) {
      m.style.display = 'none';
    }
  });

  // Toggle current menu
  menu.style.display = menu.style.display === 'none' ? 'block' : 'none';

  // Smart positioning: if menu would be cut off on the left, flip it to open to the right
  if (menu.style.display === 'block') {
    // Reset to default (opens leftward) before measuring
    menu.style.left = 'auto';
    menu.style.right = '0';
    var rect = menu.getBoundingClientRect();
    if (rect.left < 4) {
      // Not enough room on the left → open toward the right side instead
      menu.style.right = 'auto';
      menu.style.left = '0';
    }
  }
}

function closeMealMenu(menuId) {
  var menu = document.getElementById(menuId);
  if (menu) {
    menu.style.display = 'none';
  }
}

// Close meal menus when clicking outside
document.addEventListener('click', function(event) {
  if (!event.target.closest('.meal-menu-dropdown') && !event.target.closest('[onclick*="toggleMealMenu"]')) {
    document.querySelectorAll('.meal-menu-dropdown').forEach(function(menu) {
      menu.style.display = 'none';
    });
  }
});

// Onboarding tip ("Πάτα το + για γρήγορες ενέργειες") is triggered from Cloud._enterApp()
// AFTER login — not on DOMContentLoaded, which fired it on the login screen where there is
// no "+" yet. initOnboarding() keeps its own once-per-browser guard + 1s delay.

// ✅ IMPROVED UX: Enhanced notifications with animations
var originalShowSuccessToast = showSuccessToast;
window.showSuccessToast = function(message) {
  originalShowSuccessToast(message);
  var toast = document.querySelector('[role="status"]');
  if(toast) toast.classList.add('slide-in', 'pulse');
};

var originalShowErrorToast = showErrorToast;
window.showErrorToast = function(message) {
  originalShowErrorToast(message);
  var toast = document.querySelector('[role="alert"]');
  if(toast) toast.classList.add('shake');
};

// ✅ IMPROVED UX: Smooth transitions for renderMain
var originalRenderMain = renderMain;
window.renderMain = function() {
  var main = document.getElementById('main');
  if(main) main.style.opacity = '0.5';

  setTimeout(function(){
    originalRenderMain();
    // originalRenderMain() rebuilds #main from scratch, always defaulting to tab 1 —
    // re-apply whichever client-detail tab (swTab argument) was actually requested most
    // recently, so this delayed rebuild doesn't silently undo a swTab() call that ran
    // synchronously right after renderMain() (e.g. selectClient() + swTab(N) from the
    // sidebar quick actions), which would otherwise always land back on tab 1.
    if(typeof swTab==='function' && window._lastTabN!=null) swTab(window._lastTabN);
    if(main) {
      main.style.opacity = '1';
      main.style.transition = 'opacity 0.3s ease-out';
    }
  }, 100);
};

// ✅ CONTEXT MENU: Right-click actions
// ✅ audit fix (2026-08-24, finding #1): ο selector έψαχνε '.ci', μια κλάση που δεν υπάρχει πουθενά
// στο σημερινό markup της λίστας πελατών (renderSB()/clientCardHtml()/clientRowHtml() βγάζουν πλέον
// '.client-card'/'.cr') — το μενού δεν άνοιγε ΠΟΤΕ. Επιπλέον, contextMenuClientId δηλωνόταν αλλά δεν
// γραφόταν/διαβαζόταν πουθενά· τα κουμπιά του μενού (editClient/duplicateClient/exportClientData/
// deleteClient) δούλευαν πάνω στο global curId, δηλαδή στον ΤΡΕΧΟΝΤΑ επιλεγμένο πελάτη — όχι σε αυτόν
// που δεξί-κλικάρεις. Τώρα πιάνουμε το πραγματικό data-client-id της κάρτας/γραμμής.
var contextMenuClientId = null;
document.addEventListener('contextmenu', function(e){
  var clientEl = e.target.closest('.client-card, .cr');
  if(clientEl){
    e.preventDefault();
    contextMenuClientId = clientEl.getAttribute('data-client-id') || null;
    showContextMenu(e.clientX, e.clientY);
  }
});

function showContextMenu(x, y){
  var menu = document.getElementById('context-menu');
  menu.style.display = 'block';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
}

function hideContextMenu(){
  document.getElementById('context-menu').style.display = 'none';
}

// Close context menu on click elsewhere
document.addEventListener('click', function(){
  hideContextMenu();
});

// ✅ audit fix (2026-08-24, finding #1): κοινή βοηθητική για εύρεση πελάτη by id — το context menu
// πλέον δουλεύει πάνω σε ΣΥΓΚΕΚΡΙΜΕΝΟ πελάτη (contextMenuClientId), όχι στον τρέχοντα επιλεγμένο (curId).
function getClientById(id){ return clients.filter(function(c){return c.id===id;})[0]; }

function editClient(){
  hideContextMenu();
  var c = getClientById(contextMenuClientId);
  if(!c) return;
  // Πριν, αυτό το κουμπί δεν έκανε τίποτα ουσιαστικό (μόνο toast). Τώρα πραγματικά ανοίγει τον
  // πελάτη στην καρτέλα "Στοιχεία πελάτη" (Βασικά Στοιχεία κ.λπ.) — selectClient() ήδη κάνει
  // swTab(1) μόνη της, όπως θα περίμενε κανείς από "Επεξεργασία".
  selectClient(c.id);
}

function duplicateClient(){
  var c = getClientById(contextMenuClientId);
  if(!c) return;

  var newClient = deepClone(c);
  // ✅ audit fix (2026-08-24, finding #1): πριν, το αντίγραφο κρατούσε το ΙΔΙΟ id με τον αρχικό
  // (το deepClone δεν αλλάζει id) — δύο εγγραφές με ίδιο id μπερδεύουν κάθε getC()/επιλογή by id.
  // Χρειάζεται νέο, μοναδικό id, ίδιο format με το addClient().
  newClient.id = 'c'+Date.now();
  newClient.name = c.name + ' (Αντιγραφή)';
  // ✅ το αντίγραφο δεν πρέπει να μοιράζεται δημόσιο link (shareToken) με τον αρχικό πελάτη — αλλιώς
  // ένα "Δημιουργία Πλάνου" πάνω στο αντίγραφο θα αντικαθιστούσε αθόρυβα το πλάνο που βλέπει ήδη ο
  // πραγματικός πελάτης στο link του. window.Cloud.publishPlan() φτιάχνει καινούριο token μόνο του
  // την επόμενη φορά που θα δημοσιευτεί (βλ. js/app-part2.js: "if(!c.shareToken) c.shareToken=...").
  newClient.shareToken = null;
  newClient.prevShareTokens = null;   // το ιστορικό τήρησης παλιών λινκ ανήκει στον αρχικό πελάτη
  clients.push(newClient);
  upd();
  showSuccessToast('📋 Πελάτης αντιγράφηκε!');
  renderSB();
  hideContextMenu();
}

function exportClientData(){
  var c = getClientById(contextMenuClientId);
  if(!c) return;

  var data = JSON.stringify(c, null, 2);
  var blob = new Blob([data], {type: 'application/json'});
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = (c.name || 'Client') + '_data.json';
  a.click();
  showSuccessToast('💾 Πελάτης εξάχθηκε!');
  hideContextMenu();
}

// ✅ BOTTOM NAVIGATION: Update active button
var originalSwTab = swTab;
window.swTab = function(tabNum){
  originalSwTab(tabNum);
  updateBottomNav(tabNum);
  updateSideNav(tabNum);
};

// Πλαϊνό μενού: φωτίζει τη σελίδα που βλέπεις. Οι καρτέλες μέσα σε πελάτη (Επισκόπηση, Στοιχεία,
// Πλάνο, Μετρήσεις, Ραντεβού…) δεν έχουν δικό τους κουμπί → ανάβει το «Πελάτες» (7).
function updateSideNav(tabNum){
  var btns = document.querySelectorAll('.hm-nav-btn[data-nav]');
  var target = String(tabNum);
  var hasOwn = Array.prototype.some.call(btns, function(b){ return b.getAttribute('data-nav') === target; });
  if(!hasOwn) target = '7';
  btns.forEach(function(btn){
    var on = btn.getAttribute('data-nav') === target;
    btn.classList.toggle('hm-nav-active', on);
    if(on) btn.setAttribute('aria-current', 'page'); else btn.removeAttribute('aria-current');
  });
}

function updateBottomNav(tabNum){
  var btns = document.querySelectorAll('.bottom-nav-btn');
  btns.forEach(function(btn){
    btn.classList.remove('active');
    if(btn.getAttribute('data-tab') == tabNum){
      btn.classList.add('active');
    }
  });
}

// ✅ IMPROVED SEARCH: Live filtering with animations
var searchTimeout;
document.addEventListener('input', function(e){
  if(e.target.id === 'client-search'){
    clearTimeout(searchTimeout);
    var inp = e.target;
    inp.style.borderColor = '#025857';

    searchTimeout = setTimeout(function(){
      filterClients(inp.value);
      inp.style.borderColor = '#ddd';
    }, 300);
  }
});

// ✅ Mobile optimization: Swipe gestures
var touchStartX = 0;
var touchEndX = 0;

document.addEventListener('touchstart', function(e){
  touchStartX = e.changedTouches[0].screenX;
}, false);

document.addEventListener('touchend', function(e){
  touchEndX = e.changedTouches[0].screenX;
  handleSwipe();
}, false);

function handleSwipe(){
  var diff = touchEndX - touchStartX;
  if(Math.abs(diff) > 50){ // Swipe threshold
    if(diff > 0 && currentTab > 0){
      swTab(currentTab - 1);
    } else if(diff < 0 && currentTab < 4){
      swTab(currentTab + 1);
    }
  }
}

// ✅ PLAN PAGE ENHANCEMENTS: Daily Totals, Status, Quick Swap

function calculateDailyTotals(dayMeals){
  // Calculate total macros for a single day
  var totals = {k: 0, p: 0, f: 0, c: 0};

  if(!dayMeals || dayMeals.length === 0) return totals;

  dayMeals.forEach(function(meal){
    if(!meal || !meal.foods) return;

    meal.foods.forEach(function(food){
      if(!food) return;
      var foodData = FOODS[food.n];
      if(!foodData) return;

      var qty = food.g || 0;
      totals.k += (foodData.k * qty / 100) || 0;
      totals.p += (foodData.p * qty / 100) || 0;
      totals.f += (foodData.f * qty / 100) || 0;
      totals.c += (foodData.c * qty / 100) || 0;
    });
  });

  return {
    k: Math.round(totals.k),
    p: Math.round(totals.p),
    f: Math.round(totals.f),
    c: Math.round(totals.c)
  };
}

function getDayStatus(dayTotals, targetTotals){
  // Determine if day is OK, Close to limit, or Over
  var kcalDiff = dayTotals.k - targetTotals.k;
  var tolerance = targetTotals.k * 0.05; // ±5% tolerance

  if(Math.abs(kcalDiff) <= tolerance){
    return {status: 'ok', label: '✅ Σωστό', color: 'var(--good)'};
  } else if(kcalDiff > 0 && kcalDiff <= tolerance * 2){
    return {status: 'close', label: '🟡 Κοντά', color: '#e65100'};
  } else if(kcalDiff > tolerance * 2){
    return {status: 'over', label: '🔴 Υπέρβαση', color: '#c62828'};
  } else {
    return {status: 'low', label: '❌ Χαμηλά', color: '#1565C0'};
  }
}

