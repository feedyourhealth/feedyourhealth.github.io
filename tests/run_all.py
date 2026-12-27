#!/usr/bin/env python3
"""Runs every test in tests/ one after another and fails if any of them fails.

  smoke_test.py       app opens, add client -> genPlan -> delete, no console errors
  smoke_html_test.py  test/smoke.html: core functions/constants/calc probes exist and run
  sync_test.py        cloud sync: stale/dirty cache, conflicts, other account, failed load
  protein_migration_test.py  H3 one-time protein % → g/kg migration: once, grams kept, never overwrites, no other field
  renal_h5_test.py           H5 renal: 0.8 g/kg default + manual, Na 2000, no auto hydration, supp warning app/PDF/link
  diabetes_h6_test.py        H6 diabetes: no auto macro %, soft 40-50% carbs, GDM 175 g floor, carb-load cap 50%
  review_fixes_test.py       H1-H6 independent review fixes: Word/GDocs supps, water goal 0, renal minor, missing age/height, repro floor, cached-start migration
  snapshot_storage_test.py  snapshots in IndexedDB (not localStorage), legacy move, quota toast once
  backup_restore_test.py  backup file holds everything; import restores all of it (replace/merge, old files)
  disk_backup_test.py     💾 backup δίσκου: banner άδειας/αποτυχίας/παλαιότητας, αλλαγή ίδιου μήκους (73→74) γράφει backup
  backup_complete_test.py 💾 κανένα κανονικό backup πριν φορτώσουν όλα· αποτυχία → «ΕΛΛΙΠΕΣ» + banner· client_supp_log
  favorites_sync_test.py  ⭐ favourite meals ride the cloud blob (old blob keeps local, new PC downloads)
  allergen_test.py    allergen quick-exclude migration + genPlan never serves a group food
  allergy_ui_test.py  ⚠️ Αλλεργίες section: intake apply, genPlan/insert/publish guards
  repro_test.py       pregnancy / lactation kcal, safety flags, form ticks, genPlan gate
  clinical_test.py    diabetes avoid-list, protocol fiber target + swaps, RED-S gate / home card
  household_test.py   🏠 household link/leave, «Εφαρμογή σε…» scaling + allergies, kitchen link + kouzina.html
  food_diary_test.py  📒 food diary: send → client writes (imerologio.html) → comment → read-only after 4 weeks
  food_diary_photos_goals_test.py  📷🎯 diary photos (upload, thumbs, viewer, 30-day «σβήστηκαν», delete) + goals
  diary_csp_test.py               🔒 diary photo decode under the page's REAL CSP (blob: in img-src)
  diary_photo_cleanup_test.py  📷 nightly cleanup script: expired + orphan photos deleted from Storage
  client_tabs_test.py  🗂 καρτέλα πελάτη: 4 υπο-καρτέλες, Παρακολούθηση κάτω από Επισκόπηση, Ιστορικό από Πλάνο
  overview_test.py     📇 Επισκόπηση: συμφωνία, προσπάθεια, φωνή πελάτη, ατζέντα, γρήγορη καταχώρηση
  lifecycle_test.py   ⏸ Ενεργός / Σε παύση / Πρώην: πρόταση 60+ μέρες, εκτός «προσοχής», παράθυρο ελέγχου, αυτόματη επιστροφή
  waiting_test.py     ⏳ «Σε αναμονή»: modal, home card, banner, list filter, reminder el/en, close on publish
  plan_history_test.py  📊 plan history: numbering, backups, auto-save on publish, chart, compare
  plan_history_athlete_test.py  🏁 athletes: races, phase/race per plan, CHO g/kg per day, EA, debrief, repeat
  auto_portion_test.py  ⚠️ target change (carb-load) → banner + chips, plan untouched; ⚖️ from banner = practical amounts, undo
  quick_measure_test.py  📐 simple caliper card → same save; «Αποθήκευση & → Πλάνο» banner (measurement, Katch note), Lean Mass
  alt_preferences_test.py  ⭐ link alternates follow the client's «Αυτό έφαγα» picks (fresh log on publish, ≤2 favourites, exclusions win)
  alt_variety_test.py      link alternates vary: no same main food as the meal, rotate across the week, exclusions still win
  alt_reject_test.py       👎 «Όχι για μένα»: spares + instant swap + reasons + undo in the link, excluded on publish, Πρόοδος section
  push_notify_test.py  🔔 push sender rules (reminders, useful, progress, caps, ignore→pause, texts, send, 📣 greetings)
  announcements_test.py 📣 greetings/announcements: app form + list + home card + client button, link card
  push_link_test.py    🔔 link bell/opt-in/settings/deep-link screens/month card + snapshot fast flag + push-sw.js
  workout_log_test.py  🏃 client-link workout check-off (planned row, extra workout, sync, hydrate) + Πρόοδος «Γυμν.» column
  notifications_test.py  🔔 bell badge (only «needs you»), panel digest, «Το είδα», settings modes + mute, phone width
  notif_digest_test.py  📧 nightly email digest: Cyprus time/DST slot, same items as the panel, prefs, email off, not-configured
  skinfold_history_table_test.py 📐 ιστορικό μετρήσεων: ημερομηνία, βάρος, 5 δερματοπτυχές
  water_partial_test.py  💧 water counts proportionally (6/12 = 50%) in app, link, coordinator; streak still needs the full goal
  plan_header_test.py    📌 link: κεφαλίδα μίας γραμμής, σταθερές μέρες, μενού ⋮, 4 γλώσσες
  trainers_test.py    🏋️ γυμναστές: καρτέλα, πελάτης+συναίνεση, αναφορά gymnastis.html el/en, ανάκληση, cloud/backup
  weighin_test.py     ⚖️ αγώνας με ζύγιση: κατηγορία, επίπεδα κινδύνου, ανήλικοι, κάρτα, αναφορά/λίστα γυμναστή
  trainer_team_test.py  📋 πίνακας ομάδας στον σύνδεσμο προπονητή: σήματα, προπονήσεις με συναίνεση, χωρίς ιατρικά
  trainer_followups_test.py  📤 αναφορές λήγουν μαζί με τη λίστα, «Παλιά», εκκρεμείς στην Αρχική / 🔔 / email
  trainer_workflow_test.py  🏋️ προεπιλογές, ένα κλικ μετά τη μέτρηση, αποστολή όλων, ιστορικό συναίνεσης, ομάδα, σύνοψη, διπλοεγγραφές
  mix_menu_test.py    🧩 Μενού επιλογών: ποσότητες, αποκλεισμοί/νηστεία/vegan/ανήλικοι, editor, clientHasPlan, μπλοκ δημοσίευσης, PDF
  mix_link_test.py    🧩 Μενού στο link: snapshot, Μενού/Αρχική/«Αυτό έφαγα», sync, εβδομάδα, ru, ξεπερασμένο link, Ιστορικό
  mix_progress_test.py  🧩 τι βλέπει ο διαιτολόγος: κάρτα Προόδου (πιάτα, κανόνες, προτιμήσεις, ειδοποιήσεις), ×N/💤 στον editor, 📲 πάνελ
  if_template_order_test.py  ⏰ IF: σειρά γευμάτων κατά ζώνη (σνακ πριν/μετά μεσημεριανό/βραδινό) + ⚠️ «Βάση πλάνου» el/en
  former_search_test.py  αναζήτηση πελάτη βρίσκει και Πρώην (Πελάτες, Αρχική, γρήγορες ενέργειες)
  theme_toggle_test.py   🌓 Αυτόματο/Φωτεινό/Σκοτεινό στα links (plan + 6 μικρές σελίδες)
  supp_phase1_test.py    💊 φάση 1: ελλείψεις χωρίς δόση, δόση ανά λήψη, Πρωτεΐνη Σκόνη = whey, 5 αποσυρμένα
  client_errors_test.py  ⚠️ σφάλματα links/εφαρμογής → client_errors → 🔔 «Τεχνικά προβλήματα»
  version_check_test.py  ?v= stamps up to date + stale page reloads once / banner (scripts/stamp-version.py)

All of them use a fake in-browser Supabase — they never touch real data.
Run locally with: python tests/run_all.py   (or one file: python tests/sync_test.py)
"""
import subprocess, sys, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
TESTS = ['version_check_test.py', 'smoke_test.py', 'smoke_html_test.py', 'sync_test.py', 'protein_migration_test.py', 'renal_h5_test.py', 'diabetes_h6_test.py', 'review_fixes_test.py', 'supp_phase1_test.py', 'snapshot_storage_test.py', 'backup_restore_test.py', 'disk_backup_test.py', 'backup_complete_test.py', 'favorites_sync_test.py', 'allergen_test.py', 'allergy_ui_test.py', 'repro_test.py', 'clinical_test.py', 'household_test.py', 'food_diary_test.py', 'food_diary_photos_goals_test.py', 'diary_csp_test.py', 'diary_photo_cleanup_test.py', 'waiting_test.py', 'lifecycle_test.py', 'client_tabs_test.py', 'overview_test.py', 'plan_history_test.py', 'plan_history_athlete_test.py', 'progress_insights_test.py', 'alt_preferences_test.py', 'alt_variety_test.py', 'alt_reject_test.py', 'auto_portion_test.py', 'quick_measure_test.py', 'workout_log_test.py', 'notifications_test.py', 'notif_digest_test.py', 'usage_proposals_test.py', 'trainers_test.py', 'weighin_test.py', 'trainer_team_test.py', 'trainer_followups_test.py', 'trainer_workflow_test.py', 'mix_menu_test.py', 'mix_link_test.py', 'mix_progress_test.py', 'if_template_order_test.py', 'former_search_test.py', 'theme_toggle_test.py', 'client_errors_test.py', 'push_notify_test.py', 'push_link_test.py', 'announcements_test.py', 'water_partial_test.py', 'skinfold_history_table_test.py', 'plan_header_test.py']

failed = []
for name in TESTS:
    print(f'\n===== {name} =====', flush=True)
    t0 = time.time()
    rc = subprocess.call([sys.executable, str(HERE / name)])
    print(f'----- {name}: {"PASS" if rc == 0 else "FAIL"} ({time.time() - t0:.0f}s)', flush=True)
    if rc != 0:
        failed.append(name)

print('\n===== SUMMARY =====')
for name in TESTS:
    print(('  FAIL ' if name in failed else '  ok   ') + name)
sys.exit(1 if failed else 0)
