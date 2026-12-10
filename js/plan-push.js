/* 🔔 Ειδοποιήσεις στο κινητό από το link του πελάτη (plan.html, 2026-12-04).
 *
 * Ο πελάτης τις ενεργοποιεί μόνος του (κάρτα στην Αρχική ή καμπανάκι στην μπάρα) και τις ρυθμίζει μόνος
 * του (καμπανάκι → ρυθμίσεις). Ό,τι αποφασίζει ΤΙ και ΠΟΤΕ θα σταλεί είναι στο scripts/push_notify.py
 * (GitHub Actions)· εδώ είναι μόνο: ενεργοποίηση, ρυθμίσεις, και οι οθόνες που ανοίγει μια ειδοποίηση
 * (&go=catchup / workout / tomorrow / prog). Τίποτα δεν περνά από WhatsApp.
 *
 * Φορτώνεται από το plan.html και χρησιμοποιεί τα globals του (SNAP, LANG, sb, el, esc, lk, go, T, …).
 * Χωρίς το sql/2026-12-04_push_notifications.sql η ενεργοποίηση αποτυγχάνει ήπια («δοκίμασε ξανά»).
 */
var PUSH_VAPID = 'BBoAhSK_k4YBw_M2qCnlNo5KwKVjB6A26xLi2z6-EXz1ijnVAG-mS5mge-bUZ-NcRkRzi9e18ZhQRAE4yCSkZW0';
var PUSH_SW = 'push-sw.js';
var PUSH_GROUPS = [
  { id: 'rem', kinds: ['supps', 'meals', 'evening', 'trainCheck'] },
  { id: 'use', kinds: ['trainDay', 'tomorrow', 'fasting'] },
  { id: 'prog', kinds: ['streak', 'weekly', 'month'] }
];
var PUSH_FROM_OPTS = ['07:00', '08:00', '09:00', '10:00'];
var PUSH_TO_OPTS = ['20:30', '21:30', '22:30'];
var PUSH = { on: false, endpoint: null, prefs: { off: {}, from: '08:00', to: '21:30' }, paused: false, ready: false, saveTimer: null, tomorrowIdx: null };

var PUSH_I18N = {
  el: {
    bellOn: 'Ειδοποιήσεις: ενεργές', bellOff: 'Ειδοποιήσεις',
    askTitle: 'Θες να σου θυμίζω;',
    askSub: 'Μόνο όταν ξεχάσεις να σημειώσεις γεύματα ή συμπληρώματα, και λίγα χρήσιμα, όπως το αυριανό πρωινό. Τις ρυθμίζεις όλες εσύ.',
    askYes: 'Ναι, ενεργοποίηση', askLater: 'Όχι τώρα',
    iosNeed: 'Στο iPhone οι ειδοποιήσεις δουλεύουν μόνο αν ανοίξεις το πλάνο από την οθόνη Αφετηρίας. Πάτησε «Δες πώς», πρόσθεσέ το και άνοιξέ το από το εικονίδιο.',
    iosHow: 'Δες πώς',
    denied: 'Οι ειδοποιήσεις είναι μπλοκαρισμένες για αυτή τη σελίδα. Άνοιξέ τες από τις ρυθμίσεις του κινητού ή του browser και δοκίμασε ξανά.',
    failed: 'Δεν έγινε η ενεργοποίηση. Δοκίμασε ξανά σε λίγο.',
    enabled: 'Έτοιμο! Θα σου θυμίζω μόνο όταν χρειάζεται.',
    setTitle: 'Ειδοποιήσεις',
    grp_rem: 'Υπενθυμίσεις', grpSub_rem: 'Το πολύ μία τη μέρα',
    grp_use: 'Χρήσιμα', grpSub_use: 'Για να οργανώνεσαι',
    grp_prog: 'Πρόοδος', grpSub_prog: 'Μπράβο και συνόψεις',
    k_supps: 'Συμπληρώματα', kd_supps: 'Αν δεν τα σημειώσεις 2+ μέρες',
    k_meals: 'Γεύματα', kd_meals: 'Αν δεν σημειώσεις γεύματα 2+ μέρες',
    k_evening: 'Βραδινή υπενθύμιση', kd_evening: '20:30, αν η μέρα είναι ακόμα άδεια',
    k_trainCheck: 'Έκανες την προπόνηση;', kd_trainCheck: 'Βράδυ, αν δεν την τσέκαρες',
    k_trainDay: 'Μέρα προπόνησης', kd_trainDay: 'Πρωί: τι έχεις σήμερα',
    k_tomorrow: 'Αυριανό πρωινό', kd_tomorrow: 'Βράδυ, όταν αλλάζει από το σημερινό',
    k_fasting: 'Νηστεία αύριο', kd_fasting: 'Το βράδυ πριν',
    k_streak: 'Σειρά ημερών', kd_streak: 'Στις 3, 6, 13 και 29 μέρες',
    k_weekly: 'Η εβδομάδα σου', kd_weekly: 'Κάθε Κυριακή βράδυ',
    k_month: 'Ορόσημο μήνα', kd_month: '1ος, 3ος και 6ος μήνας',
    quiet: 'Ώρες ησυχίας', quietFrom: 'Όχι πριν τις', quietTo: 'Όχι μετά τις',
    autoStop: 'Αν αγνοήσεις 3 υπενθυμίσεις στη σειρά, σταματάμε μόνοι μας μέχρι να ξανασημειώσεις κάτι.',
    paused: 'Οι υπενθυμίσεις σταμάτησαν προσωρινά. Ξαναξεκινούν μόλις σημειώσεις κάτι ή αλλάξεις κάτι εδώ.',
    offAll: 'Απενεργοποίηση όλων', close: 'Κλείσιμο', offDone: 'Οι ειδοποιήσεις απενεργοποιήθηκαν.',
    catchSupps: 'Τα συμπληρώματά σου', catchMeals: 'Τα γεύματά σου', catchBoth: 'Συμπλήρωσε τις μέρες που λείπουν',
    catchSub: 'Τσέκαρε ό,τι πήρες ή έφαγες. Αν δεν θυμάσαι, άφησέ το κενό, δεν πειράζει.',
    catchSave: 'Αποθήκευση', catchNone: 'Δεν λείπει τίποτα, είσαι εντάξει!',
    today: 'Σήμερα', yesterday: 'Χθες',
    tomorrow: 'Αύριο', fastChip: 'Νηστεία', breakfast: 'Πρωινό',
    tomorrowSub: 'Δες τι τρως αύριο και ετοίμασε ό,τι χρειάζεται από απόψε.',
    fastSub: 'Αύριο νηστεύεις. Αυτό είναι το αυριανό σου πλάνο.',
    monthHdr: 'Οι τελευταίες 30 μέρες', monthDays: '{n}/30 μέρες με καταγραφή',
    monthCmp: 'Πρώτη εβδομάδα {a} από 7, τελευταία {b} από 7.'
  },
  en: {
    bellOn: 'Notifications: on', bellOff: 'Notifications',
    askTitle: 'Want me to remind you?',
    askSub: 'Only when you forget to log meals or supplements, plus a few useful ones, like tomorrow’s breakfast. You control all of them.',
    askYes: 'Yes, turn on', askLater: 'Not now',
    iosNeed: 'On iPhone, notifications only work if you open your plan from the Home Screen. Tap “Show me”, add it, then open it from the icon.',
    iosHow: 'Show me',
    denied: 'Notifications are blocked for this page. Allow them in your phone or browser settings and try again.',
    failed: 'Couldn’t turn them on. Please try again in a bit.',
    enabled: 'Done! I’ll only remind you when it helps.',
    setTitle: 'Notifications',
    grp_rem: 'Reminders', grpSub_rem: 'At most one a day',
    grp_use: 'Useful', grpSub_use: 'To help you plan ahead',
    grp_prog: 'Progress', grpSub_prog: 'Well-dones and summaries',
    k_supps: 'Supplements', kd_supps: 'If you don’t log them for 2+ days',
    k_meals: 'Meals', kd_meals: 'If you don’t log meals for 2+ days',
    k_evening: 'Evening reminder', kd_evening: '20:30, if the day is still empty',
    k_trainCheck: 'Did you train?', kd_trainCheck: 'Evening, if you didn’t tick it',
    k_trainDay: 'Training day', kd_trainDay: 'Morning: what’s on today',
    k_tomorrow: 'Tomorrow’s breakfast', kd_tomorrow: 'Evening, when it differs from today’s',
    k_fasting: 'Fasting tomorrow', kd_fasting: 'The evening before',
    k_streak: 'Streak', kd_streak: 'At 3, 6, 13 and 29 days',
    k_weekly: 'Your week', kd_weekly: 'Every Sunday evening',
    k_month: 'Monthly milestone', kd_month: '1st, 3rd and 6th month',
    quiet: 'Quiet hours', quietFrom: 'Not before', quietTo: 'Not after',
    autoStop: 'If you ignore 3 reminders in a row, we stop on our own until you log something again.',
    paused: 'Reminders are paused for now. They restart as soon as you log something or change anything here.',
    offAll: 'Turn all off', close: 'Close', offDone: 'Notifications are off.',
    catchSupps: 'Your supplements', catchMeals: 'Your meals', catchBoth: 'Fill in the missing days',
    catchSub: 'Tick what you took or ate. If you don’t remember, leave it blank — that’s fine.',
    catchSave: 'Save', catchNone: 'Nothing missing — you’re all set!',
    today: 'Today', yesterday: 'Yesterday',
    tomorrow: 'Tomorrow', fastChip: 'Fasting', breakfast: 'Breakfast',
    tomorrowSub: 'See what you eat tomorrow and get anything ready tonight.',
    fastSub: 'You fast tomorrow. This is tomorrow’s plan.',
    monthHdr: 'Last 30 days', monthDays: '{n}/30 days logged',
    monthCmp: 'First week {a} of 7, last week {b} of 7.'
  },
  ru: {
    bellOn: 'Уведомления: вкл.', bellOff: 'Уведомления',
    askTitle: 'Напоминать вам?',
    askSub: 'Только когда вы забываете отметить приёмы пищи или добавки, и немного полезного — например, завтрак на завтра. Всё настраиваете вы.',
    askYes: 'Да, включить', askLater: 'Не сейчас',
    iosNeed: 'На iPhone уведомления работают, только если открыть план с экрана «Домой». Нажмите «Как это сделать», добавьте его и откройте через значок.',
    iosHow: 'Как это сделать',
    denied: 'Уведомления для этой страницы заблокированы. Разрешите их в настройках телефона или браузера и попробуйте снова.',
    failed: 'Не удалось включить. Попробуйте чуть позже.',
    enabled: 'Готово! Буду напоминать только когда это нужно.',
    setTitle: 'Уведомления',
    grp_rem: 'Напоминания', grpSub_rem: 'Не больше одного в день',
    grp_use: 'Полезное', grpSub_use: 'Чтобы планировать заранее',
    grp_prog: 'Прогресс', grpSub_prog: 'Похвала и итоги',
    k_supps: 'Добавки', kd_supps: 'Если не отмечаете их 2+ дня',
    k_meals: 'Питание', kd_meals: 'Если не отмечаете еду 2+ дня',
    k_evening: 'Вечернее напоминание', kd_evening: '20:30, если день ещё пуст',
    k_trainCheck: 'Была тренировка?', kd_trainCheck: 'Вечером, если не отмечена',
    k_trainDay: 'День тренировки', kd_trainDay: 'Утром: что сегодня',
    k_tomorrow: 'Завтрак на завтра', kd_tomorrow: 'Вечером, если отличается от сегодняшнего',
    k_fasting: 'Пост завтра', kd_fasting: 'Накануне вечером',
    k_streak: 'Серия дней', kd_streak: 'На 3, 6, 13 и 29 день',
    k_weekly: 'Ваша неделя', kd_weekly: 'Каждое воскресенье вечером',
    k_month: 'Итог месяца', kd_month: '1-й, 3-й и 6-й месяц',
    quiet: 'Тихие часы', quietFrom: 'Не раньше', quietTo: 'Не позже',
    autoStop: 'Если вы пропустите 3 напоминания подряд, мы сами остановимся, пока вы снова что-то не отметите.',
    paused: 'Напоминания приостановлены. Они возобновятся, как только вы что-то отметите или измените здесь.',
    offAll: 'Выключить все', close: 'Закрыть', offDone: 'Уведомления выключены.',
    catchSupps: 'Ваши добавки', catchMeals: 'Ваше питание', catchBoth: 'Заполните пропущенные дни',
    catchSub: 'Отметьте, что вы приняли или съели. Если не помните — оставьте пустым, ничего страшного.',
    catchSave: 'Сохранить', catchNone: 'Ничего не пропущено — всё в порядке!',
    today: 'Сегодня', yesterday: 'Вчера',
    tomorrow: 'Завтра', fastChip: 'Пост', breakfast: 'Завтрак',
    tomorrowSub: 'Посмотрите, что вы едите завтра, и подготовьте всё нужное с вечера.',
    fastSub: 'Завтра у вас пост. Вот план на завтра.',
    monthHdr: 'Последние 30 дней', monthDays: '{n}/30 дней с отметками',
    monthCmp: 'Первая неделя: {a} из 7, последняя: {b} из 7.'
  },
  tr: {
    bellOn: 'Bildirimler: açık', bellOff: 'Bildirimler',
    askTitle: 'Sana hatırlatayım mı?',
    askSub: 'Sadece öğünleri veya takviyeleri işaretlemeyi unuttuğunda, bir de yarınki kahvaltı gibi birkaç faydalı bildirim. Hepsini sen ayarlarsın.',
    askYes: 'Evet, aç', askLater: 'Şimdi değil',
    iosNeed: 'iPhone’da bildirimler yalnızca planı Ana Ekran’dan açarsan çalışır. “Nasıl yapılır”a dokun, ekle ve simgeden aç.',
    iosHow: 'Nasıl yapılır',
    denied: 'Bu sayfa için bildirimler engellenmiş. Telefon veya tarayıcı ayarlarından izin verip tekrar dene.',
    failed: 'Açılamadı. Biraz sonra tekrar dene.',
    enabled: 'Tamam! Sadece gerektiğinde hatırlatacağım.',
    setTitle: 'Bildirimler',
    grp_rem: 'Hatırlatmalar', grpSub_rem: 'Günde en fazla bir tane',
    grp_use: 'Faydalı', grpSub_use: 'Önceden plan yapman için',
    grp_prog: 'İlerleme', grpSub_prog: 'Tebrikler ve özetler',
    k_supps: 'Takviyeler', kd_supps: '2+ gün işaretlemezsen',
    k_meals: 'Öğünler', kd_meals: '2+ gün öğün işaretlemezsen',
    k_evening: 'Akşam hatırlatması', kd_evening: '20:30, gün hâlâ boşsa',
    k_trainCheck: 'Antrenman yaptın mı?', kd_trainCheck: 'Akşam, işaretlemediysen',
    k_trainDay: 'Antrenman günü', kd_trainDay: 'Sabah: bugün ne var',
    k_tomorrow: 'Yarınki kahvaltı', kd_tomorrow: 'Akşam, bugünküden farklıysa',
    k_fasting: 'Yarın oruç', kd_fasting: 'Bir önceki akşam',
    k_streak: 'Seri', kd_streak: '3, 6, 13 ve 29. günde',
    k_weekly: 'Haftan', kd_weekly: 'Her pazar akşamı',
    k_month: 'Aylık kilometre taşı', kd_month: '1., 3. ve 6. ay',
    quiet: 'Sessiz saatler', quietFrom: 'Şundan önce değil', quietTo: 'Şundan sonra değil',
    autoStop: 'Arka arkaya 3 hatırlatmayı görmezden gelirsen, tekrar bir şey işaretleyene kadar kendimiz dururuz.',
    paused: 'Hatırlatmalar şimdilik durdu. Bir şey işaretlediğinde veya burada bir şey değiştirdiğinde yeniden başlar.',
    offAll: 'Hepsini kapat', close: 'Kapat', offDone: 'Bildirimler kapatıldı.',
    catchSupps: 'Takviyelerin', catchMeals: 'Öğünlerin', catchBoth: 'Eksik günleri doldur',
    catchSub: 'Aldığını veya yediğini işaretle. Hatırlamıyorsan boş bırak, sorun değil.',
    catchSave: 'Kaydet', catchNone: 'Eksik bir şey yok, her şey yolunda!',
    today: 'Bugün', yesterday: 'Dün',
    tomorrow: 'Yarın', fastChip: 'Oruç', breakfast: 'Kahvaltı',
    tomorrowSub: 'Yarın ne yiyeceğine bak ve gerekenleri bu akşamdan hazırla.',
    fastSub: 'Yarın oruçlusun. Yarınki planın bu.',
    monthHdr: 'Son 30 gün', monthDays: '30 günün {n} gününde kayıt',
    monthCmp: 'İlk hafta 7 günün {a} günü, son hafta {b} günü.'
  }
};
function PT(key, vars) {
  var d = PUSH_I18N[LANG] || PUSH_I18N.el;
  var s = d[key] != null ? d[key] : (PUSH_I18N.el[key] != null ? PUSH_I18N.el[key] : key);
  if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
  return s;
}

(function injectPushCss() {
  var css =
    '.push-card .in-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}' +
    '.push-card .in-acts .in-btn{margin-top:0;min-height:40px}' +
    '.push-msg{font-size:12.5px;line-height:1.45;margin-top:8px;color:var(--danger)}' +
    '.push-sheet{max-height:86vh;overflow-y:auto}' +
    '.push-grp{margin:12px 0 4px;font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--teal-d)}' +
    '.push-grp small{display:block;font-size:11.5px;font-weight:400;letter-spacing:0;text-transform:none;color:var(--muted)}' +
    '.push-rows{border:.5px solid var(--bord);border-radius:12px;padding:0 12px}' +
    '.push-row{display:flex;align-items:center;gap:12px;min-height:52px;padding:8px 0;border-bottom:.5px solid var(--bord-l);cursor:pointer}' +
    '.push-row:last-child{border-bottom:none}' +
    '.push-row .pr-t{font-size:14px;font-weight:600;color:var(--ink)}' +
    '.push-row .pr-d{font-size:12px;color:var(--muted);line-height:1.4}' +
    '.push-row input{width:22px;height:22px;accent-color:var(--teal);flex-shrink:0}' +
    '.push-quiet{display:flex;gap:10px;margin-top:6px}' +
    '.push-quiet label{flex:1;display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted)}' +
    '.push-quiet select{min-height:44px;border:.5px solid var(--bord);border-radius:10px;font-size:15px;font-family:inherit;color:var(--ink);background:var(--card);padding:0 10px}' +
    '.push-note{font-size:12.5px;line-height:1.5;color:var(--muted);margin:12px 2px}' +
    '.push-paused{background:var(--tint2);border-radius:10px;padding:10px 12px;font-size:12.5px;line-height:1.45;color:var(--teal-d);margin-top:10px}' +
    '.push-off{width:100%;background:none;border:.5px solid var(--bord);border-radius:12px;padding:11px;font-size:13px;color:var(--danger);font-weight:600;cursor:pointer;margin:4px 0 6px;font-family:inherit}' +
    '.push-day{margin-top:12px}' +
    '.push-day h4{margin:0 0 4px;font-size:14px;color:var(--teal-d);display:flex;justify-content:space-between}' +
    '.push-day h4 span{font-size:12px;font-weight:400;color:var(--muted)}' +
    '.push-ck{display:flex;align-items:center;gap:12px;min-height:44px;border-top:.5px solid var(--bord-l);font-size:14px;color:var(--ink);cursor:pointer}' +
    '.push-ck input{width:22px;height:22px;accent-color:var(--teal);flex-shrink:0}' +
    '.push-ck small{margin-left:auto;font-size:12px;color:var(--muted);text-align:right}' +
    '.push-save{width:100%;background:var(--teal);color:#fff;border:none;border-radius:12px;padding:12px;font-size:14px;font-weight:700;cursor:pointer;margin-top:14px;font-family:inherit}' +
    '.push-toast{position:fixed;left:50%;bottom:calc(90px + env(safe-area-inset-bottom));transform:translateX(-50%);background:var(--teal-d);color:var(--card);padding:10px 16px;border-radius:12px;font-size:13px;z-index:60;max-width:88vw;text-align:center}' +
    '.push-banner{background:var(--tint2);border:.5px solid var(--bord);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:4px}' +
    '.push-banner .pb-t{font-size:14px;font-weight:700;color:var(--teal-d);display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
    '.push-banner .pb-s{font-size:12.5px;color:var(--muted);line-height:1.45}' +
    '.push-chip{font-size:11px;font-weight:700;color:var(--teal-d);background:var(--card);border:.5px solid var(--bord);border-radius:999px;padding:2px 8px}' +
    '.plan-grid .card.push-hl{box-shadow:0 0 0 2px var(--teal-l)}' +
    '.wk-row.push-hl{box-shadow:0 0 0 2px var(--teal-l);border-radius:10px}' +
    '.push-month{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:4px;margin:10px 0}' +
    '.push-month span{aspect-ratio:1;border-radius:4px;background:var(--bord-l)}' +
    '.push-month span.on{background:var(--teal)}' +
    '.hdr-btn.push-bell.on{background:var(--tint);color:var(--teal-d);border-color:transparent}';
  try { var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); } catch (e) {}
})();

// ── Υποστήριξη / κατάσταση ─────────────────────────────────────────────────────────
function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext !== false;
}
// iPhone σε Safari (όχι από την οθόνη Αφετηρίας): οι ειδοποιήσεις γίνονται, αλλά μόνο αφού προστεθεί.
function pushNeedsInstall() { return typeof isIOS === 'function' && isIOS() && !isStandalone() && !pushSupported(); }
// 👪 Link γονιού (&g=1): καμία ειδοποίηση — οι υπενθυμίσεις είναι για το παιδί, όχι για τη συσκευή του γονιού.
function pushAvailable() {
  if (typeof isParentView === 'function' && isParentView()) return false;
  return pushSupported() || pushNeedsInstall();
}
function pushKindVisible(k) {
  var s = SNAP || {}, days = s.days || [];
  var mix = typeof isMix === 'function' && isMix();
  if (k === 'supps') return !!(s.supps && s.supps.length);
  if (k === 'trainDay' || k === 'trainCheck') return days.some(function (d) { return d && (d.isTrain || (d.workouts && d.workouts.length)); });
  if (k === 'fasting') return days.some(function (d) { return d && d.fast; });
  if (k === 'tomorrow') return !mix;
  return true;
}
function pushB64ToU8(b64) {
  var pad = '='.repeat((4 - b64.length % 4) % 4);
  var raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  var out = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
function pushTz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || null; } catch (e) { return null; } }
function pushLocalPrefs() { try { var p = JSON.parse(localStorage.getItem(lk('pushPrefs')) || 'null'); return p && typeof p === 'object' ? p : null; } catch (e) { return null; } }
function pushStoreLocalPrefs() { try { localStorage.setItem(lk('pushPrefs'), JSON.stringify(PUSH.prefs)); } catch (e) {} }
function pushNormPrefs(p) {
  p = p && typeof p === 'object' ? p : {};
  return { off: (p.off && typeof p.off === 'object') ? p.off : {}, from: PUSH_FROM_OPTS.indexOf(p.from) > -1 ? p.from : '08:00', to: PUSH_TO_OPTS.indexOf(p.to) > -1 ? p.to : '21:30' };
}
function pushToast(msg) {
  var t = el('div', 'push-toast', esc(msg)); t.setAttribute('role', 'status');
  document.body.appendChild(t); setTimeout(function () { t.remove(); }, 3200);
}
async function pushReg() {
  return navigator.serviceWorker.register(PUSH_SW);
}

// Σε κάθε άνοιγμα: αν η συσκευή έχει ήδη ενεργές ειδοποιήσεις, ξαναγράφουμε token/κλειδιά/ζώνη ώρας
// (νέο link = νέο token) και φέρνουμε τις ρυθμίσεις. Αν ήρθε από ειδοποίηση, το σημειώνουμε.
async function pushInit() {
  PUSH.prefs = pushNormPrefs(pushLocalPrefs());
  var params = new URLSearchParams(location.search);
  var fromPush = params.get('src') === 'push', logId = parseInt(params.get('pl') || '', 10);
  try {
    if (pushSupported() && Notification.permission === 'granted') {
      var reg = await navigator.serviceWorker.getRegistration(PUSH_SW);
      var sub = reg && await reg.pushManager.getSubscription();
      if (sub) {
        PUSH.on = true; PUSH.endpoint = sub.endpoint;
        var j = sub.toJSON();
        var r = await sb.rpc('save_push_sub', { p_token: token(), p_endpoint: sub.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_prefs: null, p_tz: pushTz(), p_ua: navigator.userAgent });
        if (r && r.data && r.data.ok) { PUSH.prefs = pushNormPrefs(r.data.prefs); PUSH.paused = !!r.data.paused; pushStoreLocalPrefs(); }
      }
    }
  } catch (e) { console.warn('[FYH push] init:', e); }
  if (fromPush && sb) {
    try { await sb.rpc('push_opened', { p_token: token(), p_endpoint: PUSH.endpoint, p_log_id: isNaN(logId) ? null : logId }); } catch (e) {}
  }
  PUSH.ready = true;
  pushRefreshUi();
}
function pushRefreshUi() {
  var b = document.getElementById('push-bell');
  if (b) b.outerHTML = pushBellHtml();
  if (typeof curTab === 'function' && curTab() === 'home' && document.getElementById('scroll')) {
    var sc = document.getElementById('scroll'), y = sc.scrollTop, wy = window.scrollY;
    go('home'); sc.scrollTop = y; window.scrollTo(0, wy);
  }
}

// ── Καμπανάκι στην μπάρα ───────────────────────────────────────────────────────────
function pushBellHtml() {
  if (!pushAvailable()) return '<span id="push-bell" hidden></span>';
  var on = PUSH.on;
  var lbl = on ? PT('bellOn') : PT('bellOff');
  return '<button type="button" id="push-bell" class="hdr-btn push-bell' + (on ? ' on' : '') + '" onclick="pushBellClick()" title="' + esc(lbl) + '" aria-label="' + esc(lbl) + '">'
    + '<i class="ti ' + (on ? 'ti-bell-ringing' : 'ti-bell-off') + '"></i></button>';
}
function pushBellClick() { if (PUSH.on) openPushSettings(); else openPushAsk(); }

// ── Κάρτα στην Αρχική / ερώτηση ────────────────────────────────────────────────────
function pushAskInner() {
  var ios = pushNeedsInstall();
  return '<div class="in-t">' + esc(PT('askTitle')) + '</div><div class="in-s">' + esc(PT('askSub')) + '</div>'
    + (ios ? '<div class="in-s" style="margin-top:6px">' + esc(PT('iosNeed')) + '</div>' : '')
    + '<div class="in-acts">'
    + (ios ? '<button type="button" class="in-btn" data-push="how">' + esc(PT('iosHow')) + '</button>'
           : '<button type="button" class="in-btn" data-push="yes">' + esc(PT('askYes')) + '</button>')
    + '<button type="button" class="in-btn in-btn-ghost" data-push="later">' + esc(PT('askLater')) + '</button></div>'
    + '<div class="push-msg" role="alert"></div>';
}
function pushWireAsk(root, onDone) {
  var msg = root.querySelector('.push-msg');
  root.querySelectorAll('[data-push]').forEach(function (b) {
    b.onclick = function (e) {
      e.stopPropagation();
      var a = b.getAttribute('data-push');
      if (a === 'how') { openA2HSSheet(); return; }
      if (a === 'later') { try { localStorage.setItem(lk('pushLater'), '1'); } catch (err) {} onDone(false); return; }
      b.disabled = true;
      pushEnable().then(function (res) {
        b.disabled = false;
        if (res === 'ok') { onDone(true); pushToast(PT('enabled')); }
        else if (msg) msg.textContent = PT(res === 'denied' ? 'denied' : 'failed');
      });
    };
  });
}
function pushHomeCard(installShown) {
  if (!PUSH.ready || PUSH.on || !pushAvailable()) return null;
  if (pushNeedsInstall() && installShown) return null;   // ίδιο μήνυμα με την κάρτα «πρόσθεσε στην οθόνη»
  try { if (localStorage.getItem(lk('pushLater')) === '1') return null; } catch (e) {}
  if (pushSupported() && Notification.permission === 'denied') return null;
  var c = el('div', 'inline-notice push-card');
  c.innerHTML = '<i class="ti ti-bell in-ic"></i><div class="in-txt">' + pushAskInner() + '</div>';
  pushWireAsk(c, function () { pushRefreshUi(); });
  return c;
}
function openPushAsk() {
  var bg = el('div', 'sheet-bg'); bg.onclick = function (e) { if (e.target === bg) bg.remove(); };
  bg.innerHTML = '<div class="sheet push-sheet" role="dialog" aria-modal="true"><div class="inline-notice push-card" style="padding-right:14px"><i class="ti ti-bell in-ic"></i><div class="in-txt">' + pushAskInner() + '</div></div>'
    + '<button class="close" type="button">' + esc(PT('close')) + '</button></div>';
  bg.querySelector('.close').onclick = function () { bg.remove(); };
  pushWireAsk(bg, function (ok) { bg.remove(); if (ok) pushRefreshUi(); });
  document.body.appendChild(bg);
}

// Πρέπει να καλείται μέσα στο πάτημα του κουμπιού (iPhone: αλλιώς δεν βγαίνει η ερώτηση άδειας).
async function pushEnable() {
  if (!pushSupported()) return 'failed';
  try {
    var perm = await Notification.requestPermission();
    if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'failed';
    var reg = await pushReg();
    await navigator.serviceWorker.ready;
    var sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushB64ToU8(PUSH_VAPID) });
    var j = sub.toJSON();
    var r = await sb.rpc('save_push_sub', { p_token: token(), p_endpoint: sub.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_prefs: PUSH.prefs, p_tz: pushTz(), p_ua: navigator.userAgent });
    if (!r || r.error || !r.data || !r.data.ok) {
      console.warn('[FYH push] save_push_sub:', r && (r.error || r.data));
      try { await sub.unsubscribe(); } catch (e) {}
      return 'failed';
    }
    PUSH.on = true; PUSH.endpoint = sub.endpoint; PUSH.paused = false;
    PUSH.prefs = pushNormPrefs(r.data.prefs); pushStoreLocalPrefs();
    return 'ok';
  } catch (e) {
    console.warn('[FYH push] enable:', e);
    return 'failed';
  }
}

// ── Ρυθμίσεις ──────────────────────────────────────────────────────────────────────
function openPushSettings() {
  var bg = el('div', 'sheet-bg'); bg.onclick = function (e) { if (e.target === bg) bg.remove(); };
  var html = '<div class="sheet push-sheet" role="dialog" aria-modal="true"><h3>' + esc(PT('setTitle')) + '</h3>';
  if (PUSH.paused) html += '<div class="push-paused">' + esc(PT('paused')) + '</div>';
  PUSH_GROUPS.forEach(function (g) {
    var kinds = g.kinds.filter(pushKindVisible);
    if (!kinds.length) return;
    html += '<div class="push-grp">' + esc(PT('grp_' + g.id)) + '<small>' + esc(PT('grpSub_' + g.id)) + '</small></div><div class="push-rows">';
    kinds.forEach(function (k) {
      html += '<label class="push-row"><span style="flex:1;min-width:0"><span class="pr-t">' + esc(PT('k_' + k)) + '</span><br><span class="pr-d">' + esc(PT('kd_' + k)) + '</span></span>'
        + '<input type="checkbox" data-kind="' + k + '"' + (PUSH.prefs.off[k] ? '' : ' checked') + '></label>';
    });
    html += '</div>';
  });
  html += '<div class="push-grp">' + esc(PT('quiet')) + '</div><div class="push-quiet">'
    + '<label>' + esc(PT('quietFrom')) + '<select data-q="from">' + PUSH_FROM_OPTS.map(function (o) { return '<option' + (o === PUSH.prefs.from ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select></label>'
    + '<label>' + esc(PT('quietTo')) + '<select data-q="to">' + PUSH_TO_OPTS.map(function (o) { return '<option' + (o === PUSH.prefs.to ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select></label></div>'
    + '<div class="push-note">' + esc(PT('autoStop')) + '</div>'
    + '<button type="button" class="push-off">' + esc(PT('offAll')) + '</button>'
    + '<button type="button" class="close">' + esc(PT('close')) + '</button></div>';
  bg.innerHTML = html;
  bg.querySelectorAll('[data-kind]').forEach(function (cb) {
    cb.onchange = function () {
      var k = cb.getAttribute('data-kind');
      if (cb.checked) delete PUSH.prefs.off[k]; else PUSH.prefs.off[k] = true;
      pushSavePrefs();
    };
  });
  bg.querySelectorAll('[data-q]').forEach(function (s) {
    s.onchange = function () { PUSH.prefs[s.getAttribute('data-q')] = s.value; pushSavePrefs(); };
  });
  bg.querySelector('.close').onclick = function () { bg.remove(); };
  bg.querySelector('.push-off').onclick = function () {
    pushDisableAll().then(function () { bg.remove(); pushToast(PT('offDone')); pushRefreshUi(); });
  };
  document.body.appendChild(bg);
}
function pushSavePrefs() {
  pushStoreLocalPrefs();
  PUSH.paused = false;
  var p = document.querySelector('.push-paused'); if (p) p.remove();
  clearTimeout(PUSH.saveTimer);
  PUSH.saveTimer = setTimeout(function () {
    if (!PUSH.endpoint || !sb) return;
    sb.rpc('update_push_prefs', { p_token: token(), p_endpoint: PUSH.endpoint, p_prefs: PUSH.prefs }).then(null, function () {});
  }, 500);
}
async function pushDisableAll() {
  var ep = PUSH.endpoint;
  try {
    var reg = await navigator.serviceWorker.getRegistration(PUSH_SW);
    var sub = reg && await reg.pushManager.getSubscription();
    if (sub) { ep = sub.endpoint; await sub.unsubscribe(); }
  } catch (e) {}
  try { if (ep && sb) await sb.rpc('delete_push_sub', { p_token: token(), p_endpoint: ep }); } catch (e) {}
  PUSH.on = false; PUSH.endpoint = null; PUSH.paused = false;
  try { localStorage.setItem(lk('pushLater'), '1'); } catch (e) {}   // μην ξαναβγεί η κάρτα στην Αρχική
}

// ── Οθόνες που ανοίγει μια ειδοποίηση (&go=…) ──────────────────────────────────────
// Επιστρέφει true αν το χειρίστηκε (το plan.html κρατά δικό του το &go=today).
function pushDeepLink(target) {
  var params = new URLSearchParams(location.search);
  if (target === 'catchup') { setTimeout(function () { openPushCatchup(params.get('k') || ''); }, 80); return true; }
  if (target === 'tomorrow') {
    PUSH.tomorrowIdx = (defaultDay() + 1) % 7;
    if (!(SNAP.days && SNAP.days[PUSH.tomorrowIdx])) return false;
    curDay = PUSH.tomorrowIdx; go('plan');
    setTimeout(function () { window.scrollTo(0, 0); }, 30);
    return true;
  }
  if (target === 'prog') { go('prog'); return true; }
  return false;
}
function pushDayLabel(d) {
  var k = dKey(d), t = todayKey();
  var y = new Date(); y.setDate(y.getDate() - 1);
  if (k === t) return PT('today');
  if (k === dKey(y)) return PT('yesterday');
  try { var s = d.toLocaleDateString(planLocale(), { weekday: 'long', day: 'numeric', month: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); } catch (e) { return k; }
}
// Μέρες που λείπουν: έως 3 πριν από σήμερα (όσες είναι ημιτελείς) + σήμερα.
function pushCatchupDays(kind) {
  var s = SNAP, out = [];
  var suppLog = getSuppLog();
  for (var back = 3; back >= 0; back--) {
    var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - back);
    var pd = planForDate(d); if (!pd) continue;
    var k = dKey(d);
    var needSupps = kind !== 'meals' && s.supps && s.supps.length && s.supps.some(function (su) { return !(suppLog[k] && suppLog[k][su.name]); });
    var meals = getMealsFor(k), mealsN = (pd.meals || []).length;
    var needMeals = kind !== 'supps' && mealsN && (pd.meals || []).some(function (m, i) { return !meals[i]; });
    if (back === 0 || needSupps || needMeals) out.push({ date: d, key: k, plan: pd, supps: !!needSupps || (back === 0 && kind !== 'meals' && !!(s.supps && s.supps.length)), meals: !!needMeals || (back === 0 && kind !== 'supps' && !!mealsN) });
  }
  return out.filter(function (x) { return x.supps || x.meals; });
}
function openPushCatchup(kind) {
  var days = pushCatchupDays(kind);
  var bg = el('div', 'sheet-bg'); bg.onclick = function (e) { if (e.target === bg) bg.remove(); };
  var title = kind === 'supps' ? PT('catchSupps') : kind === 'meals' ? PT('catchMeals') : PT('catchBoth');
  var suppLog = getSuppLog();
  var html = '<div class="sheet push-sheet" role="dialog" aria-modal="true"><h3>' + esc(title) + '</h3><div class="ssub">' + esc(PT('catchSub')) + '</div>';
  if (!days.length) html += '<div class="push-note">' + esc(PT('catchNone')) + '</div>';
  days.forEach(function (x) {
    html += '<div class="push-day"><h4>' + esc(pushDayLabel(x.date)) + '</h4>';
    if (x.meals) {
      var eaten = getMealsFor(x.key);
      (x.plan.meals || []).forEach(function (m, i) {
        html += '<label class="push-ck"><input type="checkbox" data-d="' + x.key + '" data-m="' + i + '"' + (eaten[i] ? ' checked' : '') + '><span>' + esc(m.label || T('mealFallback')) + '</span><small>' + esc(m.title || '') + '</small></label>';
      });
    }
    if (x.supps) {
      (SNAP.supps || []).forEach(function (su) {
        var on = !!(suppLog[x.key] && suppLog[x.key][su.name]);
        html += '<label class="push-ck"><input type="checkbox" data-d="' + x.key + '" data-s="' + esc(su.name) + '"' + (on ? ' checked' : '') + '><span>' + esc(su.name) + '</span><small>' + esc(su.timing || '') + '</small></label>';
      });
    }
    html += '</div>';
  });
  html += (days.length ? '<button type="button" class="push-save">' + esc(PT('catchSave')) + '</button>' : '')
    + '<button type="button" class="close">' + esc(PT('close')) + '</button></div>';
  bg.innerHTML = html;
  bg.querySelector('.close').onclick = function () { bg.remove(); };
  var save = bg.querySelector('.push-save');
  if (save) save.onclick = function () {
    var touched = {}, lg = getSuppLog();
    bg.querySelectorAll('input[data-d]').forEach(function (cb) {
      var k = cb.getAttribute('data-d');
      if (cb.hasAttribute('data-m')) {
        var e = getMealsFor(k), i = +cb.getAttribute('data-m');
        if (!!e[i] !== cb.checked) { if (cb.checked) e[i] = true; else delete e[i]; setMealsFor(k, e); touched[k] = (touched[k] || '') + 'm'; }
      } else {
        var n = cb.getAttribute('data-s');
        var was = !!(lg[k] && lg[k][n]);
        if (was !== cb.checked) { if (!lg[k]) lg[k] = {}; if (cb.checked) lg[k][n] = true; else delete lg[k][n]; touched[k] = (touched[k] || '') + 's'; }
      }
    });
    setSuppLog(lg);
    Object.keys(touched).forEach(function (k) {
      if (touched[k].indexOf('m') > -1) syncMealCheckin(k);
      if (touched[k].indexOf('s') > -1) syncSuppCheckin(k);
      pushCheckin(k);
    });
    bg.remove();
    go(curTab());
  };
  document.body.appendChild(bg);
}
// Πάνω στο Πλάνο, μόνο όταν ήρθε από την ειδοποίηση «αύριο» (C/D).
function pushPlanBanner(dayIdx, day) {
  if (PUSH.tomorrowIdx == null || dayIdx !== PUSH.tomorrowIdx || !day) return null;
  var b = el('div', 'push-banner');
  b.innerHTML = '<div class="pb-t"><i class="ti ti-calendar-event"></i>' + esc(PT('tomorrow') + ', ' + (day.label || ''))
    + (day.fast ? ' <span class="push-chip">' + esc(PT('fastChip')) + '</span>' : '') + '</div>'
    + '<div class="pb-s">' + esc(PT(day.fast ? 'fastSub' : 'tomorrowSub')) + '</div>';
  return b;
}
// Ημέρες με οποιαδήποτε καταγραφή (γεύμα/συμπλήρωμα/νερό/προπόνηση), από το τοπικό cache.
function pushLoggedDays() {
  var maps = [];
  ['meals', 'supps', 'workouts'].forEach(function (key) { try { maps.push(JSON.parse(localStorage.getItem(lk(key)) || '{}')); } catch (e) { maps.push({}); } });
  var water = {}; try { water = JSON.parse(localStorage.getItem(lk('water')) || '{}'); } catch (e) {}
  var set = {};
  maps.forEach(function (m) { Object.keys(m).forEach(function (k) { if (m[k] && Object.keys(m[k]).length) set[k] = 1; }); });
  Object.keys(water).forEach(function (k) { if (water[k] > 0) set[k] = 1; });
  return set;
}
// K — κάρτα «τελευταίες 30 μέρες» στην Πρόοδο, όταν ο πελάτης έχει τουλάχιστον 4 εβδομάδες ιστορικό.
function pushMonthCard() {
  var set = pushLoggedDays(), keys = Object.keys(set).sort();
  if (!keys.length) return null;
  var first = new Date(keys[0] + 'T12:00:00'), now = new Date(); now.setHours(12, 0, 0, 0);
  if ((now - first) / 864e5 < 27) return null;
  var cells = '', n = 0, a = 0, b = 0;
  for (var back = 29; back >= 0; back--) {
    var d = new Date(now); d.setDate(d.getDate() - back);
    var on = !!set[dKey(d)];
    if (on) { n++; if (back >= 23) a++; if (back <= 6) b++; }
    cells += '<span' + (on ? ' class="on"' : '') + '></span>';
  }
  var c = el('div', 'card'), cp = el('div', 'card-pad');
  cp.innerHTML = '<div class="card-hdr"><i class="ti ti-calendar-stats"></i>' + esc(PT('monthHdr')) + '<span style="margin-left:auto;font-size:12px;color:var(--teal-l);font-weight:400">' + esc(PT('monthDays', { n: n })) + '</span></div>'
    + '<div class="push-month" aria-hidden="true">' + cells + '</div>'
    + '<div style="font-size:12.5px;color:var(--muted)">' + esc(PT('monthCmp', { a: a, b: b })) + '</div>';
  c.appendChild(cp);
  return c;
}
