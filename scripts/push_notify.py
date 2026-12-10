#!/usr/bin/env python3
"""🔔 Ειδοποιήσεις στο κινητό του πελάτη από το link (2026-12-04).

Τρέχει από το GitHub Actions (.github/workflows/push-notify.yml) κάθε 15 λεπτά. Για κάθε συσκευή που
ενεργοποίησε ειδοποιήσεις στο link (πίνακας push_subs, sql/2026-12-04_push_notifications.sql) διαβάζει
το πλάνο (shared_plans.snapshot) και την καταγραφή του (client_meal/supp/water/workout_log) και
αποφασίζει, στην τοπική ώρα του πελάτη, αν «ήρθε η ώρα» για κάποιο από τα παρακάτω:

  Υπενθυμίσεις (το πολύ ΜΙΑ τη μέρα, παύση μετά από 3 αγνοημένες στη σειρά)
    supps       19:00  2+ μέρες χωρίς συμπληρώματα (είχε ξεκινήσει να τα σημειώνει)
    meals       19:00  2+ μέρες χωρίς γεύματα (είχε ξεκινήσει)
    trainCheck  20:00  μέρα προπόνησης, έχει σημειώσει κάτι σήμερα αλλά όχι την προπόνηση
    evening     20:30  σήμερα τίποτα, χθες κάτι
  Χρήσιμα
    trainDay    08:00  σήμερα έχει προπόνηση
    fasting     21:00  αύριο νηστεία (σήμερα όχι)
    tomorrow    21:00  το αυριανό πρωινό διαφέρει από το σημερινό
  Πρόοδος (το πολύ μία τη μέρα)
    streak      21:15  σερί 3/6/13/29 μέρες ΜΑΖΙ με σήμερα
    month       Κυρ. 20:00  1ος/3ος/6ος μήνας, αν η συνέπεια ≥60% ή ανεβαίνει
    weekly      Κυρ. 20:00  «Η εβδομάδα σου: X από 7»

  Ευχές / ανακοινώσεις του διαιτολόγου (📣, sql/2026-12-10_announcements.sql)
    ann         την ώρα που όρισε ο διαιτολόγος (μέσα στις ώρες ησυχίας), μία φορά ανά ανακοίνωση.
                Εκείνη τη μέρα ΔΕΝ φεύγει καμία υπενθύμιση («Καλά Χριστούγεννα» και μετά «δεν σημείωσες…» = όχι).

Ο πελάτης κλείνει όποιο θέλει (prefs.off) και ορίζει ώρες ησυχίας (prefs.from/to) από το link.
Τίποτα δεν περνά από WhatsApp ή από τον διαιτολόγο.

Μεταβλητές περιβάλλοντος (GitHub → Settings → Secrets and variables → Actions):
  SUPABASE_SERVICE_KEY  service_role key (ίδιο με το βραδινό email)
  VAPID_PRIVATE_KEY     το ιδιωτικό κλειδί ειδοποιήσεων (το δημόσιο είναι στο js/plan-push.js)
  SUPABASE_URL          (προαιρετικό)
  PUSH_DRY_RUN=1        δείξε τι θα έστελνε, χωρίς αποστολή και χωρίς να γράψει τίποτα
"""
import datetime as dt, json, os, sys, urllib.error, urllib.parse, urllib.request

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None

DEFAULT_SUPABASE_URL = 'https://vqmzrmotdqqoswlgfgrn.supabase.co'
PLAN_URL = 'https://feedyourhealth.github.io/plan.html'
VAPID_SUB = 'https://feedyourhealth.github.io'
DEFAULT_TZ = 'Asia/Nicosia'
HISTORY_DAYS = 200
GRACE_MIN = 20          # το cron του GitHub αργεί καμιά φορά — λίγη ανοχή μετά το «Όχι μετά τις»
WINDOW_MIN = 60         # πόση ώρα μετά την ώρα του είδους μπορεί ακόμα να φύγει (αν το cron του GitHub άργησε)
IGNORE_LIMIT = 3
RULE1_COOLDOWN_DAYS = 3
STREAK_AT = (3, 6, 13, 29)
MONTH_AT = (30, 90, 180)
ANN_WINDOW_MIN = 180    # μια ευχή μπορεί να φύγει έως 3 ώρες μετά την ώρα της (αν το cron άργησε / ήταν ώρες ησυχίας)

REMINDERS = ('supps', 'meals', 'trainCheck', 'evening')
PROGRESS = ('streak', 'month', 'weekly')
SLOTS = {'trainDay': '08:00', 'supps': '19:00', 'meals': '19:00', 'trainCheck': '20:00', 'evening': '20:30',
         'fasting': '21:00', 'tomorrow': '21:00', 'streak': '21:15', 'month': '20:00', 'weekly': '20:00'}
# Σειρά ελέγχου: μέσα σε κάθε ομάδα, το πρώτο που ισχύει κερδίζει.
ORDER = ('trainDay', 'meals', 'supps', 'trainCheck', 'evening', 'fasting', 'tomorrow', 'month', 'weekly', 'streak')

# ── Κείμενα (4 γλώσσες, ίδιες με το link) ─────────────────────────────────────────────────────
MSG = {
    'el': {
        'supps_t': 'Τα συμπληρώματά σου', 'supps_b': 'Δεν έχεις σημειώσει συμπληρώματα εδώ και {n} μέρες. Τα πήρες; Πάτα για να τα τσεκάρεις.',
        'meals_t': 'Πώς πάνε οι μέρες;', 'meals_b': 'Δεν έχεις σημειώσει γεύματα εδώ και {n} μέρες. Πάτα για να συμπληρώσεις όσα θυμάσαι.',
        'trainCheck_t': 'Έκανες την προπόνηση σήμερα;', 'trainCheck_b': 'Ένα πάτημα για να τη σημειώσεις.',
        'evening_t': '2 λεπτά για τη σημερινή μέρα', 'evening_b': 'Χθες σημείωσες τη μέρα σου. Κλείσε και τη σημερινή πριν κοιμηθείς.',
        'trainDay_t': 'Σήμερα: {w}', 'trainDay_b': 'Καλή προπόνηση! Δες τι τρως σήμερα γύρω από αυτήν.',
        'training': 'προπόνηση',
        'fasting_t': 'Αύριο νηστεύεις', 'fasting_b': 'Δες τι αλλάζει στο αυριανό σου πλάνο.',
        'tomorrow_t': 'Αύριο πρωινό: {m}', 'tomorrow_b': 'Δες αν θέλει κάτι να ετοιμάσεις από απόψε.',
        'streak_t': '{n} μέρες στη σειρά', 'streak_b': 'Σημείωσε και αύριο και φτάνεις τις {next}!',
        'month_t1': 'Ένας μήνας μαζί', 'month_t3': '3 μήνες μαζί', 'month_t6': '6 μήνες μαζί',
        'month_b': '{n} από τις τελευταίες 30 μέρες με καταγραφή{up}. Δες τον μήνα σου.', 'month_up': ', και ανεβαίνεις',
        'weekly_t': 'Η εβδομάδα σου: {x} από 7 μέρες',
        'weekly_up': 'Καλύτερη από την προηγούμενη ({y}/7). Δες τι πήγε καλά.',
        'weekly_same': 'Ίδια με την προηγούμενη. Δες την εβδομάδα σου.',
        'weekly_down': 'Νέα εβδομάδα, νέα αρχή. Δες τι πήγε καλά.',
    },
    'en': {
        'supps_t': 'Your supplements', 'supps_b': 'You haven’t logged supplements for {n} days. Did you take them? Tap to tick them.',
        'meals_t': 'How are your days going?', 'meals_b': 'You haven’t logged meals for {n} days. Tap to fill in what you remember.',
        'trainCheck_t': 'Did you train today?', 'trainCheck_b': 'One tap to log it.',
        'evening_t': '2 minutes for today', 'evening_b': 'You logged yesterday. Close today too before bed.',
        'trainDay_t': 'Today: {w}', 'trainDay_b': 'Have a good session! See what you eat around it today.',
        'training': 'training',
        'fasting_t': 'You fast tomorrow', 'fasting_b': 'See what changes in tomorrow’s plan.',
        'tomorrow_t': 'Tomorrow’s breakfast: {m}', 'tomorrow_b': 'See if there’s anything to get ready tonight.',
        'streak_t': '{n} days in a row', 'streak_b': 'Log tomorrow too and you reach {next}!',
        'month_t1': 'One month together', 'month_t3': '3 months together', 'month_t6': '6 months together',
        'month_b': '{n} of the last 30 days logged{up}. See your month.', 'month_up': ', and improving',
        'weekly_t': 'Your week: {x} of 7 days',
        'weekly_up': 'Better than last week ({y}/7). See what went well.',
        'weekly_same': 'Same as last week. See your week.',
        'weekly_down': 'New week, fresh start. See what went well.',
    },
    'ru': {
        'supps_t': 'Ваши добавки', 'supps_b': 'Вы не отмечали добавки уже {n} {dn}. Вы их принимали? Нажмите, чтобы отметить.',
        'meals_t': 'Как проходят дни?', 'meals_b': 'Вы не отмечали питание уже {n} {dn}. Нажмите и заполните то, что помните.',
        'trainCheck_t': 'Была сегодня тренировка?', 'trainCheck_b': 'Одно нажатие, чтобы отметить.',
        'evening_t': '2 минуты на сегодняшний день', 'evening_b': 'Вчера вы отметили свой день. Закройте и сегодняшний перед сном.',
        'trainDay_t': 'Сегодня: {w}', 'trainDay_b': 'Хорошей тренировки! Посмотрите, что вы едите сегодня до и после.',
        'training': 'тренировка',
        'fasting_t': 'Завтра у вас пост', 'fasting_b': 'Посмотрите, что меняется в плане на завтра.',
        'tomorrow_t': 'Завтрак на завтра: {m}', 'tomorrow_b': 'Посмотрите, нужно ли что-то подготовить с вечера.',
        'streak_t': '{n} {dn} подряд', 'streak_b': 'Отметьте и завтра — и будет {next}!',
        'month_t1': 'Месяц вместе', 'month_t3': '3 месяца вместе', 'month_t6': '6 месяцев вместе',
        'month_b': '{n} из последних 30 дней с отметками{up}. Посмотрите свой месяц.', 'month_up': ', и вы растёте',
        'weekly_t': 'Ваша неделя: {x} из 7 дней',
        'weekly_up': 'Лучше прошлой ({y}/7). Посмотрите, что получилось.',
        'weekly_same': 'Как и прошлая. Посмотрите свою неделю.',
        'weekly_down': 'Новая неделя — новый старт. Посмотрите, что получилось.',
    },
    'tr': {
        'supps_t': 'Takviyelerin', 'supps_b': '{n} gündür takviye işaretlemedin. Aldın mı? İşaretlemek için dokun.',
        'meals_t': 'Günler nasıl geçiyor?', 'meals_b': '{n} gündür öğün işaretlemedin. Hatırladıklarını doldurmak için dokun.',
        'trainCheck_t': 'Bugün antrenman yaptın mı?', 'trainCheck_b': 'İşaretlemek için tek dokunuş.',
        'evening_t': 'Bugün için 2 dakika', 'evening_b': 'Dün gününü işaretledin. Yatmadan önce bugünü de kapat.',
        'trainDay_t': 'Bugün: {w}', 'trainDay_b': 'İyi antrenmanlar! Bugün çevresinde ne yiyeceğine bak.',
        'training': 'antrenman',
        'fasting_t': 'Yarın oruçlusun', 'fasting_b': 'Yarınki planında neyin değiştiğine bak.',
        'tomorrow_t': 'Yarınki kahvaltı: {m}', 'tomorrow_b': 'Bu akşamdan hazırlanacak bir şey var mı bak.',
        'streak_t': 'Arka arkaya {n} gün', 'streak_b': 'Yarın da işaretle, {next} güne ulaş!',
        'month_t1': 'Birlikte bir ay', 'month_t3': 'Birlikte 3 ay', 'month_t6': 'Birlikte 6 ay',
        'month_b': 'Son 30 günün {n} gününde kayıt{up}. Ayına bak.', 'month_up': ' ve gelişiyorsun',
        'weekly_t': 'Haftan: 7 günün {x} günü',
        'weekly_up': 'Geçen haftadan iyi ({y}/7). Neyin iyi gittiğine bak.',
        'weekly_same': 'Geçen haftayla aynı. Haftana bak.',
        'weekly_down': 'Yeni hafta, yeni başlangıç. Neyin iyi gittiğine bak.',
    },
}

def ru_days(n):
    n10, n100 = n % 10, n % 100
    if n10 == 1 and n100 != 11: return 'день'
    if 2 <= n10 <= 4 and not 12 <= n100 <= 14: return 'дня'
    return 'дней'

def msg(lang, key, **kw):
    d = MSG.get(lang) or MSG['el']
    s = d.get(key) if d.get(key) is not None else MSG['el'][key]
    if lang == 'ru' and 'n' in kw: kw.setdefault('dn', ru_days(int(kw['n'])))
    for k, v in kw.items(): s = s.replace('{' + k + '}', str(v))
    return s

def clip(s, n=60):
    s = ' '.join(str(s or '').split())
    return s if len(s) <= n else s[:n - 1].rstrip() + '…'


# ── Χρόνος ──────────────────────────────────────────────────────────────────────────────────
def _last_sunday(year, month):
    d = dt.date(year, month + 1, 1) - dt.timedelta(days=1)
    return d - dt.timedelta(days=(d.weekday() + 1) % 7)

def cyprus_fallback(now_utc):
    """Χωρίς βάση ζωνών ώρας: ώρα Κύπρου με τον κανόνα θερινής ώρας της ΕΕ (ίδιο με το notif_digest)."""
    y = now_utc.year
    start = dt.datetime.combine(_last_sunday(y, 3), dt.time(1), dt.timezone.utc)
    end = dt.datetime.combine(_last_sunday(y, 10), dt.time(1), dt.timezone.utc)
    off = 3 if start <= now_utc < end else 2
    return now_utc.astimezone(dt.timezone(dt.timedelta(hours=off)))

def local_now(tz, now_utc):
    if ZoneInfo:
        for name in (tz, DEFAULT_TZ):
            if not name: continue
            try: return now_utc.astimezone(ZoneInfo(name))
            except Exception: pass
    return cyprus_fallback(now_utc)

def hm(s):
    h, m = str(s).split(':'); return int(h) * 60 + int(m)

def plan_idx(d):
    """date → index της μέρας του πλάνου (0 = Δευτέρα), ίδιο με το planForDate του link."""
    return d.weekday()

def due(kind, prefs, now_min):
    """Ήρθε η ώρα του είδους (μέσα στις ώρες ησυχίας του πελάτη);"""
    frm, to = hm(prefs.get('from') or '08:00'), hm(prefs.get('to') or '21:30')
    slot = min(max(hm(SLOTS[kind]), frm), to)
    return slot <= now_min < slot + WINDOW_MIN and now_min < to + GRACE_MIN


# ── Δεδομένα πελάτη ───────────────────────────────────────────────────────────────────────────
class Logs:
    """Η καταγραφή ενός token, ανά ημερομηνία (ISO string)."""
    def __init__(self, meals=None, supps=None, water=None, workouts=None, last_activity=None):
        self.meals, self.supps, self.water, self.workouts = meals or {}, supps or {}, water or {}, workouts or {}
        self.last_activity = last_activity

    def has_meals(self, k): return bool(self.meals.get(k))
    def has_supps(self, k): return bool(self.supps.get(k))
    def any(self, k):
        return bool(self.meals.get(k) or self.supps.get(k) or (self.water.get(k) or 0) > 0 or self.workouts.get(k))
    def first_day(self):
        ks = [k for k in set(self.meals) | set(self.supps) | set(self.water) | set(self.workouts) if self.any(k)]
        return min(ks) if ks else None

def build_logs(tables, token):
    def rows(name): return [r for r in tables.get(name) or [] if r.get('token') == token]
    meals = {r['date']: (r.get('meals_map') or {}) for r in rows('client_meal_log')}
    supps = {r['date']: (r.get('supps_map') or {}) for r in rows('client_supp_log')}
    water = {r['date']: (r.get('glasses') or 0) for r in rows('client_water_log')}
    workouts = {r['date']: (r.get('data') or {}) for r in rows('client_workout_log')}
    stamps = [r.get('updated_at') for n in ('client_meal_log', 'client_supp_log', 'client_water_log', 'client_workout_log') for r in rows(n) if r.get('updated_at')]
    return Logs(meals, supps, water, workouts, max(stamps) if stamps else None)

def is_train(day): return bool(day and (day.get('isTrain') or day.get('workouts')))

def water_target(snap, day):
    h = snap.get('hydration') or {}
    per = h.get('glassMl') or 250
    ml = (h.get('matchMl') if day.get('isMatch') and h.get('matchMl') else
          h.get('trainMl') if day.get('isTrain') and h.get('trainMl') else (h.get('baseMl') or 2000))
    return max(6, round(ml / per))

def day_status(snap, logs, d):
    """Ίδιο με το status() του streakInfo στο link: good / missed / noplan."""
    days = snap.get('days') or []
    pd = days[plan_idx(d)] if plan_idx(d) < len(days) else None
    if not pd: return 'noplan'
    k = d.isoformat()
    m, s, w = logs.meals.get(k), logs.supps.get(k), logs.water.get(k)
    if not (m or s or (k in logs.water)): return 'noplan'
    n = len(pd.get('meals') or [])
    if n and sum(1 for j in range(n) if (m or {}).get(str(j))) < n: return 'missed'
    sup = [x.get('name') for x in snap.get('supps') or []]
    if sup and sum(1 for nm in sup if (s or {}).get(nm)) < len(sup): return 'missed'
    if (w or 0) < water_target(snap, pd): return 'missed'
    return 'good'

def streak_with_today(snap, logs, today):
    """Σερί που ΠΕΡΙΛΑΜΒΑΝΕΙ το σήμερα (0 αν το σήμερα δεν είναι ακόμα πλήρες), με το «πάγωμα» μία φορά τον μήνα."""
    if day_status(snap, logs, today) != 'good': return 0
    n, d, frozen = 0, today, set()
    while n <= 366:
        st = day_status(snap, logs, d)
        if st == 'good': n += 1
        elif st == 'missed':
            mk = (d.year, d.month)
            if mk in frozen: break
            frozen.add(mk); n += 1
        else: break
        d -= dt.timedelta(days=1)
    return n

def missed_days(has, today, look=40):
    """Ολόκληρες μέρες χωρίς καταγραφή πριν από σήμερα (χθες, προχθές, …), ΜΟΝΟ αν σήμερα επίσης τίποτα
    και αν υπάρχει παλαιότερη καταγραφή (= «είχε ξεκινήσει»). 0 = τίποτα να θυμίσουμε."""
    if has(today.isoformat()): return 0
    for i in range(1, look):
        if has((today - dt.timedelta(days=i)).isoformat()): return i - 1
    return 0

def meal_sig(m):
    if not m: return ''
    fs = m.get('foods') or []
    return '|'.join(sorted(str(f.get('name') or '') for f in fs)) or str(m.get('title') or '')

def workout_name(day, lang):
    ws = day.get('workouts') or []
    parts = [(w.get('n') or msg(lang, 'training')) + (f" {w['m']}′" if w.get('m') else '') for w in ws]
    return ' + '.join(parts) if parts else msg(lang, 'training')


# ── 📣 Ευχές / ανακοινώσεις ──────────────────────────────────────────────────────────────────
def ann_target(ann, token):
    t = (ann.get('targets') or {}).get(token)
    return t if isinstance(t, dict) else None

def ann_push_day(ann, token):
    t = ann_target(ann, token)
    p = (t or {}).get('push') or ''
    return p[:10] if len(p) >= 16 else None

def ann_fill(s, name):
    import re
    s = str(s or '')
    if not name: return re.sub(r'\s*\{name\}', '', re.sub(r',\s*\{name\}', '', s))
    return s.replace('{name}', name)

def ann_text(ann, lang):
    tx = ann.get('texts') or {}
    for l in (lang, 'en', 'el'):
        x = tx.get(l) or {}
        if x.get('t') or x.get('b'): return x
    return {}

def ann_items(sub, anns, snap, now_local):
    """Οι ευχές που πρέπει να φύγουν ΤΩΡΑ σε αυτή τη συσκευή (σέβονται τις ώρες ησυχίας)."""
    prefs = sub.get('prefs') or {}
    sent = sub.get('sent') or {}
    token = sub.get('token')
    today = now_local.date().isoformat()
    now_min = now_local.hour * 60 + now_local.minute
    frm, to = hm(prefs.get('from') or '08:00'), hm(prefs.get('to') or '21:30')
    out = []
    for a in anns or []:
        t = ann_target(a, token)
        if not t or ann_push_day(a, token) != today: continue
        mark = 'ann:' + str(a.get('id'))
        if sent.get(mark): continue
        try: slot = hm(t['push'][11:16])
        except (KeyError, ValueError): continue
        slot = min(max(slot, frm), to)
        if not (slot <= now_min < slot + ANN_WINDOW_MIN and now_min < to + GRACE_MIN): continue
        lang = t.get('l') or snap.get('lang') or 'el'
        x = ann_text(a, lang)
        name = t.get('n') or ''
        title = clip(ann_fill(x.get('t'), name), 80) or clip(ann_fill(x.get('b'), name), 80)
        body = clip(ann_fill(x.get('b'), name), 180) if x.get('t') else ''
        if not title: continue
        out.append({'kind': 'ann', 'title': title, 'body': body, 'go': 'ann', 'mark': mark, 'ann_id': a.get('id')})
    return out


# ── Απόφαση (καθαρή συνάρτηση — δοκιμάζεται χωρίς δίκτυο) ──────────────────────────────────────
def decide(sub, snap, logs, now_local, anns=None):
    """Επιστρέφει λίστα από {kind, title, body, go} που πρέπει να φύγουν ΤΩΡΑ σε αυτή τη συσκευή.
    anns: οι ανακοινώσεις του διαιτολόγου — όποια μέρα φεύγει ευχή σε αυτό το token, καμία υπενθύμιση."""
    prefs = sub.get('prefs') or {}
    off = prefs.get('off') or {}
    sent = sub.get('sent') or {}
    today = now_local.date()
    tk = today.isoformat()
    now_min = now_local.hour * 60 + now_local.minute
    lang = snap.get('lang') if snap.get('lang') in MSG else 'el'
    days = snap.get('days') or []
    tday = days[plan_idx(today)] if plan_idx(today) < len(days) else None
    tomorrow = today + dt.timedelta(days=1)
    nday = days[plan_idx(tomorrow)] if plan_idx(tomorrow) < len(days) else None
    mix = snap.get('mode') == 'mix'
    sent_today = {k for k, v in sent.items() if v == tk}
    reminder_sent = any(k in sent_today for k in REMINDERS)
    progress_sent = any(k in sent_today for k in PROGRESS)
    paused = bool(sub.get('paused_at'))
    greeting_day = any(ann_push_day(a, sub.get('token')) == tk for a in anns or [])
    out = ann_items(sub, anns, snap, now_local)

    def ok(kind):
        return not off.get(kind) and kind not in sent_today and due(kind, prefs, now_min)

    def recently(kind, n):
        v = sent.get(kind)
        try: return v and (today - dt.date.fromisoformat(v)).days < n
        except ValueError: return False

    for kind in ORDER:
        if not ok(kind): continue
        if kind in REMINDERS and (reminder_sent or paused or greeting_day): continue
        if kind in PROGRESS and progress_sent: continue
        item = None
        if kind == 'trainDay' and is_train(tday):
            item = {'title': msg(lang, 'trainDay_t', w=clip(workout_name(tday, lang), 40)), 'body': msg(lang, 'trainDay_b'), 'go': 'today'}
        elif kind == 'meals' and tday and not recently('meals', RULE1_COOLDOWN_DAYS):
            g = missed_days(logs.has_meals, today)
            if g >= 2:
                both = bool(snap.get('supps')) and not off.get('supps')
                k = '' if (both and missed_days(logs.has_supps, today) >= 2) else 'meals'
                item = {'title': msg(lang, 'meals_t'), 'body': msg(lang, 'meals_b', n=g), 'go': 'catchup', 'k': k}
        elif kind == 'supps' and snap.get('supps') and not recently('supps', RULE1_COOLDOWN_DAYS):
            g = missed_days(logs.has_supps, today)
            if g >= 2:
                item = {'title': msg(lang, 'supps_t'), 'body': msg(lang, 'supps_b', n=g), 'go': 'catchup', 'k': 'supps'}
        elif kind == 'trainCheck' and is_train(tday) and tday.get('isTrain'):
            if logs.any(tk) and not (logs.workouts.get(tk) or {}).get('d'):
                item = {'title': msg(lang, 'trainCheck_t'), 'body': msg(lang, 'trainCheck_b'), 'go': 'workout'}
        elif kind == 'evening' and tday:
            if not logs.any(tk) and logs.any((today - dt.timedelta(days=1)).isoformat()):
                item = {'title': msg(lang, 'evening_t'), 'body': msg(lang, 'evening_b'), 'go': 'today'}
        elif kind == 'fasting' and nday and nday.get('fast') and not (tday or {}).get('fast'):
            item = {'title': msg(lang, 'fasting_t'), 'body': msg(lang, 'fasting_b'), 'go': 'tomorrow'}
        elif kind == 'tomorrow' and not mix and nday and tday and 'fasting' not in sent_today and not any(o['kind'] == 'fasting' for o in out):
            nb, tb = (nday.get('meals') or [None])[0], (tday.get('meals') or [None])[0]
            if nb and meal_sig(nb) and meal_sig(nb) != meal_sig(tb):
                item = {'title': msg(lang, 'tomorrow_t', m=clip(nb.get('title') or nb.get('label'), 40)), 'body': msg(lang, 'tomorrow_b'), 'go': 'tomorrow'}
        elif kind == 'month' and today.weekday() == 6:
            first = logs.first_day()
            if first:
                age = (today - dt.date.fromisoformat(first)).days
                for m in MONTH_AT:
                    if age >= m and age < m + 30 and not sent.get(f'month{m}'):
                        last30 = [logs.any((today - dt.timedelta(days=i)).isoformat()) for i in range(30)]
                        n, a, b = sum(last30), sum(last30[23:30]), sum(last30[0:7])
                        if n >= 18 or b > a:
                            item = {'title': msg(lang, {30: 'month_t1', 90: 'month_t3', 180: 'month_t6'}[m]),
                                    'body': msg(lang, 'month_b', n=n, up=msg(lang, 'month_up') if b > a else ''), 'go': 'prog', 'mark': f'month{m}'}
                        break
        elif kind == 'weekly' and today.weekday() == 6:
            mon = today - dt.timedelta(days=6)
            x = sum(1 for i in range(7) if logs.any((mon + dt.timedelta(days=i)).isoformat()))
            y = sum(1 for i in range(7) if logs.any((mon - dt.timedelta(days=7 - i)).isoformat()))
            if x or y:
                body = msg(lang, 'weekly_up', y=y) if x > y else msg(lang, 'weekly_same') if x == y else msg(lang, 'weekly_down')
                item = {'title': msg(lang, 'weekly_t', x=x), 'body': body, 'go': 'prog'}
        elif kind == 'streak':
            n = streak_with_today(snap, logs, today)
            if n in STREAK_AT:
                nxt = {3: 7, 6: 7, 13: 14, 29: 30}[n]
                item = {'title': msg(lang, 'streak_t', n=n), 'body': msg(lang, 'streak_b', next=nxt), 'go': 'prog'}
        if not item: continue
        item['kind'] = kind
        out.append(item)
        if kind in REMINDERS: reminder_sent = True
        if kind in PROGRESS: progress_sent = True
    return out

def ts(s):
    if not s: return None
    try: return dt.datetime.fromisoformat(str(s).replace('Z', '+00:00'))
    except ValueError: return None

def after(a, b):
    a, b = ts(a), ts(b)
    return bool(a and b and a > b)

def unpause_patch(sub, logs):
    """Σε παύση και ο πελάτης ξανασημείωσε κάτι → οι υπενθυμίσεις ξαναξεκινούν."""
    if sub.get('paused_at') and after(logs.last_activity, sub['paused_at']):
        return {'paused_at': None, 'ignored': 0}
    return {}

def apply_ignore_rule(sub, logs, now_iso):
    """Πριν από μια υπενθύμιση: αντέδρασε στην προηγούμενη (άνοιξε ειδοποίηση ή σημείωσε κάτι);
    Αν όχι, +1 στις αγνοημένες· στις 3 → παύση αντί για αποστολή. Επιστρέφει (patch, μπορεί_να_σταλεί)."""
    last = sub.get('last_reminder_at')
    reacted = not last or after(sub.get('opened_at'), last) or after(logs.last_activity, last)
    ignored = 0 if reacted else (sub.get('ignored') or 0) + 1
    if ignored >= IGNORE_LIMIT:
        return {'ignored': ignored, 'paused_at': now_iso}, False
    return {'ignored': ignored}, True

def push_url(token, item, log_id):
    q = {'t': token, 'go': item['go'], 'src': 'push'}
    if item.get('k'): q['k'] = item['k']
    if log_id: q['pl'] = log_id
    return PLAN_URL + '?' + urllib.parse.urlencode(q)


# ── Supabase (PostgREST, service key) ──────────────────────────────────────────────────────────
class Rest:
    def __init__(self, url, key): self.url, self.key = url.rstrip('/'), key
    def _req(self, method, path, body=None, extra=None):
        h = {'apikey': self.key, 'Authorization': 'Bearer ' + self.key, 'Content-Type': 'application/json'}
        h.update(extra or {})
        data = json.dumps(body).encode('utf-8') if body is not None else None
        req = urllib.request.Request(f'{self.url}/rest/v1/{path}', data=data, headers=h, method=method)
        with urllib.request.urlopen(req, timeout=60) as r:
            txt = r.read().decode('utf-8')
            return json.loads(txt) if txt else None
    def get(self, table, params):
        out, off = [], 0
        while True:
            q = urllib.parse.urlencode(params, safe='(),.*:')
            rows = self._req('GET', f'{table}?{q}', extra={'Range-Unit': 'items', 'Range': f'{off}-{off + 999}'})
            out += rows
            if len(rows) < 1000: return out
            off += 1000
    def by_tokens(self, table, cols, tokens, extra=None):
        rows = []
        for i in range(0, len(tokens), 60):
            p = {'select': cols, 'token': 'in.(' + ','.join(tokens[i:i + 60]) + ')'}
            p.update(extra or {})
            rows += self.get(table, p)
        return rows
    def patch_sub(self, endpoint, patch):
        self._req('PATCH', 'push_subs?endpoint=eq.' + urllib.parse.quote(endpoint, safe=''), patch, {'Prefer': 'return=minimal'})
    def delete_sub(self, endpoint):
        self._req('DELETE', 'push_subs?endpoint=eq.' + urllib.parse.quote(endpoint, safe=''), None, {'Prefer': 'return=minimal'})
    def ann_pushed(self, ann_id, token, when):
        self._req('POST', 'announcement_views?on_conflict=ann_id,token', {'ann_id': ann_id, 'token': token, 'pushed_at': when},
                  {'Prefer': 'resolution=merge-duplicates,return=minimal'})
    def log(self, endpoint, token, kind):
        r = self._req('POST', 'push_log', {'endpoint': endpoint, 'token': token, 'kind': kind}, {'Prefer': 'return=representation'})
        return (r or [{}])[0].get('id')

def fetch(rest, today):
    subs = rest.get('push_subs', {'select': '*'})
    tokens = sorted({s['token'] for s in subs if s.get('token')})
    if not tokens: return subs, {}, {}
    since = 'gte.' + (today - dt.timedelta(days=HISTORY_DAYS)).isoformat()
    plans = {r['token']: r for r in rest.by_tokens('shared_plans', 'token,snapshot,expires_at', tokens)}
    t = {
        'client_meal_log': rest.by_tokens('client_meal_log', 'token,date,meals_map,updated_at', tokens, {'date': since}),
        'client_supp_log': rest.by_tokens('client_supp_log', 'token,date,supps_map,updated_at', tokens, {'date': since}),
        'client_water_log': rest.by_tokens('client_water_log', 'token,date,glasses,updated_at', tokens, {'date': since}),
        'client_workout_log': rest.by_tokens('client_workout_log', 'token,date,data,updated_at', tokens, {'date': since}),
    }
    return subs, plans, t

def fetch_announcements(rest):
    """Οι ανακοινώσεις με τουλάχιστον ένα push (λίγες γραμμές — όλες μαζί). Χωρίς τον πίνακα → []."""
    try:
        rows = rest.get('announcements', {'select': 'id,kind,icon,texts,signature,targets'})
    except urllib.error.HTTPError as e:
        if e.code == 404: return []
        raise
    return [r for r in rows if any(isinstance(t, dict) and t.get('push') for t in (r.get('targets') or {}).values())]

def send_push(sub, payload, vapid_key):
    from pywebpush import webpush, WebPushException
    from py_vapid import Vapid
    try:
        webpush(subscription_info={'endpoint': sub['endpoint'], 'keys': {'p256dh': sub['p256dh'], 'auth': sub['auth']}},
                data=json.dumps(payload, ensure_ascii=False), vapid_private_key=Vapid.from_raw(vapid_key.strip().encode()),
                vapid_claims={'sub': VAPID_SUB}, ttl=6 * 3600, timeout=30)
        return 'ok'
    except WebPushException as e:
        code = getattr(getattr(e, 'response', None), 'status_code', None)
        return 'gone' if code in (404, 410) else f'error {code}'
    except Exception as e:   # δίκτυο κ.λπ. — δοκιμάζει ξανά σε 15′ (το είδος δεν σημειώνεται ως σταλμένο)
        return 'error ' + str(e)[:120]

def expired(plan, now_utc):
    exp = plan.get('expires_at')
    if not exp: return False
    try: return dt.datetime.fromisoformat(str(exp).replace('Z', '+00:00')) < now_utc
    except ValueError: return False

def main():
    env = os.environ
    key, vapid = env.get('SUPABASE_SERVICE_KEY'), env.get('VAPID_PRIVATE_KEY')
    if not key or not vapid:
        print('Οι ειδοποιήσεις δεν έχουν ρυθμιστεί (λείπουν GitHub secrets) — τίποτα να γίνει.'); return 0
    dry = env.get('PUSH_DRY_RUN') == '1'
    now_utc = dt.datetime.now(dt.timezone.utc)
    rest = Rest(env.get('SUPABASE_URL') or DEFAULT_SUPABASE_URL, key)
    try:
        subs, plans, tables = fetch(rest, (now_utc + dt.timedelta(hours=3)).date())
    except urllib.error.HTTPError as e:
        if e.code == 404:
            print('Ο πίνακας push_subs δεν υπάρχει ακόμα (τρέξε το sql/2026-12-04_push_notifications.sql).'); return 0
        raise
    now_iso = now_utc.strftime('%Y-%m-%dT%H:%M:%S+00:00')
    anns = fetch_announcements(rest)
    sent_n = 0
    for sub in subs:
        plan = plans.get(sub.get('token'))
        if not plan or expired(plan, now_utc): continue
        snap = plan.get('snapshot') or {}
        logs = build_logs(tables, sub['token'])
        now_local = local_now(sub.get('tz'), now_utc)
        patch = unpause_patch(sub, logs)
        sub.update(patch)
        items = decide(sub, snap, logs, now_local, anns)
        if not items:
            if patch and not dry: rest.patch_sub(sub['endpoint'], patch)
            continue
        sent = dict(sub.get('sent') or {})
        for it in items:
            if it['kind'] in REMINDERS:
                p, can = apply_ignore_rule(sub, logs, now_iso)
                patch.update(p)
                if not can:
                    print(f"  {sub['token'][:6]}… {it['kind']}: παύση (αγνοήθηκαν {IGNORE_LIMIT} στη σειρά)"); continue
            print(f"  {sub['token'][:6]}… {it['kind']}: {it['title']} — {it['body']}")
            if dry: continue
            log_id = None
            try: log_id = rest.log(sub['endpoint'], sub['token'], it['kind'])
            except Exception as e: print('    push_log:', str(e)[:120])
            res = send_push(sub, {'title': it['title'], 'body': it['body'], 'url': push_url(sub['token'], it, log_id), 'tag': it.get('mark') or it['kind']}, vapid)
            if res == 'gone':
                print('    η συσκευή δεν δέχεται πια ειδοποιήσεις — διαγράφεται'); rest.delete_sub(sub['endpoint']); patch = None; break
            if res != 'ok': print('    αποτυχία:', res); continue
            sent_n += 1
            sent[it['kind']] = now_local.date().isoformat()
            if it.get('mark'): sent[it['mark']] = now_local.date().isoformat()
            if it['kind'] in REMINDERS: patch['last_reminder_at'] = now_iso
            if it.get('ann_id'):
                try: rest.ann_pushed(it['ann_id'], sub['token'], now_iso)
                except Exception as e: print('    announcement_views:', str(e)[:120])
        if dry or patch is None: continue
        patch['sent'] = sent
        rest.patch_sub(sub['endpoint'], patch)
    print(f'Συσκευές: {len(subs)} · στάλθηκαν: {sent_n}' + (' (δοκιμή, τίποτα δεν στάλθηκε)' if dry else ''))
    return 0

if __name__ == '__main__':
    sys.exit(main())
