"""🔔 Ειδοποιήσεις από το link (scripts/push_notify.py) — χωρίς δίκτυο, χωρίς αποστολή.

1. Υπενθυμίσεις: 2+ μέρες χωρίς γεύματα / συμπληρώματα, μόνο μετά τις 19:00, μία τη μέρα, αναμονή 3 ημερών,
   ώρες ησυχίας, κλειστό είδος, «σήμερα σημείωσε» = τίποτα, «δεν ξεκίνησε ποτέ» = τίποτα.
2. Βράδυ (σήμερα άδειο, χθες κάτι) και «Έκανες την προπόνηση;».
3. Χρήσιμα: μέρα προπόνησης (πρωί), αυριανό πρωινό, νηστεία αύριο (κρύβει το πρωινό).
4. Πρόοδος: σερί μαζί με σήμερα, εβδομάδα (Κυριακή), μήνας (κερδίζει την εβδομάδα).
5. 3 αγνοημένες → παύση· νέα καταγραφή → ξαναξεκινούν.
6. Κείμενα el/en/ru (πληθυντικός), url με &src=push&pl=.
8. 📣 Ευχές: ώρα, ώρες ησυχίας, ru στις 7/1, καμία υπενθύμιση τη μέρα της ευχής.
7. Αποστολή (αν υπάρχει το pywebpush): σωστά headers, κρυπτογραφημένο σώμα, 410 = «gone».
"""
import datetime as dt, io, json, sys
from pathlib import Path
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import push_notify as pn

fails = []
def check(cond, msg):
    print(('  ok   ' if cond else '  FAIL ') + msg)
    if not cond: fails.append(msg)

TZ = dt.timezone(dt.timedelta(hours=2))
THU = dt.date(2026, 12, 3)                       # Πέμπτη
def at(d, h, m=0): return dt.datetime(d.year, d.month, d.day, h, m, tzinfo=TZ)
def dk(d, back=0): return (d - dt.timedelta(days=back)).isoformat()

def meal(label, foods): return {'label': label, 'title': ' & '.join(foods), 'foods': [{'name': f} for f in foods]}
def day(label, bf, train=False, fast=False):
    return {'label': label, 'isTrain': train, 'fast': fast, 'workouts': [{'n': 'Τρέξιμο', 'm': 45}] if train else [],
            'meals': [meal('Πρωινό', bf), meal('Μεσημεριανό', ['Κοτόπουλο', 'Ρύζι']), meal('Βραδινό', ['Ψάρι', 'Πατάτες'])]}
DAYS = [day('Δευτέρα', ['Βρώμη']), day('Τρίτη', ['Βρώμη']), day('Τετάρτη', ['Αυγά']), day('Πέμπτη', ['Βρώμη'], train=True),
        day('Παρασκευή', ['Γιαούρτι', 'Μέλι']), day('Σάββατο', ['Αυγά']), day('Κυριακή', ['Αυγά'])]
SNAP = {'lang': 'el', 'days': DAYS, 'supps': [{'name': 'Βιταμίνη D3'}, {'name': 'Ωμέγα-3'}],
        'hydration': {'baseMl': 2000, 'trainMl': 2500, 'glassMl': 250}}
FULL_MEALS = {'0': True, '1': True, '2': True}
FULL_SUPPS = {'Βιταμίνη D3': True, 'Ωμέγα-3': True}

def logs(meals=(), supps=(), water=None, workouts=None, last=None):
    return pn.Logs({k: FULL_MEALS for k in meals}, {k: FULL_SUPPS for k in supps}, water or {}, workouts or {}, last)
def sub(**kw):
    s = {'prefs': {}, 'sent': {}}; s.update(kw); return s
def kinds(items): return [i['kind'] for i in items]

print('1. Υπενθυμίσεις «2+ μέρες»')
L = logs(meals=[dk(THU, 3)], supps=[dk(THU, 3)])          # τελευταία καταγραφή Δευτέρα → Τρ+Τε χαμένες
check(pn.missed_days(L.has_meals, THU) == 2, 'missed_days = 2 (Τρίτη, Τετάρτη)')
out = pn.decide(sub(), SNAP, L, at(THU, 19, 5))
check(kinds(out) == ['meals'], 'γεύματα + συμπληρώματα λείπουν → ΜΙΑ ειδοποίηση (γεύματα)')
check(out and out[0]['go'] == 'catchup' and out[0]['k'] == '', '…ανοίγει τη συμπλήρωση και για τα δύο')
check(out and '2 μέρες' in out[0]['body'], 'κείμενο: «εδώ και 2 μέρες»')
check(pn.decide(sub(), SNAP, L, at(THU, 18, 50)) == [], 'πριν τις 19:00 → τίποτα')
o = pn.decide(sub(sent={'meals': dk(THU, 1)}), SNAP, L, at(THU, 19, 5))
check(kinds(o) == ['supps'], 'γεύματα στάλθηκαν χθες (αναμονή) → σήμερα μόνο τα συμπληρώματα')
check(pn.decide(sub(sent={'meals': dk(THU, 1), 'supps': dk(THU, 2)}), SNAP, L, at(THU, 19, 5)) == [], 'και τα δύο σε αναμονή → τίποτα')
check(kinds(pn.decide(sub(sent={'meals': dk(THU, 3)}), SNAP, L, at(THU, 19, 5))) == ['meals'], 'μετά από 3 μέρες ξαναστέλνεται')
L2 = logs(meals=[dk(THU, i) for i in range(1, 6)], supps=[dk(THU, 4)])
o = pn.decide(sub(), SNAP, L2, at(THU, 19, 5))
check(kinds(o) == ['supps'] and o[0]['k'] == 'supps', 'σημειώνει γεύματα, όχι συμπληρώματα (3 μέρες) → «Τα συμπληρώματά σου»')
check('3 μέρες' in o[0]['body'], '…«εδώ και 3 μέρες»')
check(pn.decide(sub(), SNAP, logs(meals=[dk(THU, 3), dk(THU, 0)], supps=[dk(THU, 0)]), at(THU, 19, 5)) == [], 'σήμερα σημείωσε → τίποτα')
check(pn.decide(sub(), SNAP, logs(meals=[dk(THU, 2)], supps=[dk(THU, 2)]), at(THU, 19, 5)) == [], 'μόνο 1 χαμένη μέρα (χθες) → τίποτα ακόμα')
check(pn.decide(sub(), SNAP, logs(), at(THU, 19, 5)) == [], 'δεν ξεκίνησε ποτέ να σημειώνει → τίποτα')
o = pn.decide(sub(prefs={'off': {'meals': True}}), SNAP, L, at(THU, 19, 5))
check(kinds(o) == ['supps'], 'γεύματα κλειστά από τον πελάτη → μόνο συμπληρώματα')
check(pn.decide(sub(prefs={'off': {'meals': True, 'supps': True}}), SNAP, L, at(THU, 19, 5)) == [], 'και τα δύο κλειστά → τίποτα')
check(kinds(pn.decide(sub(prefs={'to': '20:30'}), SNAP, L, at(THU, 18, 40))) == [], '«Όχι μετά τις 20:30» δεν αλλάζει τις 19:00')
check(kinds(pn.decide(sub(prefs={'from': '10:00', 'to': '20:30'}), SNAP, L, at(THU, 19, 5))) == ['meals'], 'ώρες ησυχίας 10:00-20:30 → κανονικά στις 19:00')
check(pn.due('meals', {'to': '20:30'}, 19 * 60) and not pn.due('meals', {'to': '20:30'}, 20 * 60 + 55), 'τίποτα μετά το «Όχι μετά τις» (+20′ ανοχή)')
check(pn.due('tomorrow', {'to': '20:30'}, 20 * 60 + 35), 'αυριανό (21:00) με «Όχι μετά τις 20:30» → φεύγει στις 20:30')
check(not pn.decide(sub(paused_at='2026-12-01T10:00:00+00:00'), SNAP, L, at(THU, 19, 5)), 'σε παύση → καμία υπενθύμιση')

print('2. Βράδυ / προπόνηση')
LY = logs(meals=[dk(THU, 1)])
check(kinds(pn.decide(sub(), SNAP, LY, at(THU, 20, 35))) == ['evening'], 'σήμερα τίποτα, χθες κάτι → 20:30 «2 λεπτά για τη σημερινή μέρα»')
check(pn.decide(sub(sent={'supps': dk(THU)}), SNAP, LY, at(THU, 20, 35)) == [], 'ήδη μία υπενθύμιση σήμερα → όχι δεύτερη')
check(pn.decide(sub(), SNAP, logs(meals=[dk(THU, 2)]), at(THU, 20, 35)) == [], 'ούτε χθες → όχι βραδινή')
LT = logs(meals=[dk(THU, 1), dk(THU)])
o = pn.decide(sub(), SNAP, LT, at(THU, 20, 5))
check(kinds(o) == ['trainCheck'] and o[0]['go'] == 'workout', 'μέρα προπόνησης, σημείωσε γεύματα, όχι προπόνηση → 20:00 «Έκανες την προπόνηση;»')
check(pn.decide(sub(), SNAP, logs(meals=[dk(THU)], workouts={dk(THU): {'d': True}}), at(THU, 20, 5)) == [], 'την τσέκαρε → τίποτα')
check(pn.decide(sub(), SNAP, logs(meals=[dk(THU, 1)]), at(THU + dt.timedelta(days=1), 20, 5)) == [], 'όχι μέρα προπόνησης → τίποτα')

print('3. Χρήσιμα')
o = pn.decide(sub(), SNAP, logs(), at(THU, 8, 10))
check(kinds(o) == ['trainDay'] and 'Τρέξιμο 45′' in o[0]['title'], 'Πέμπτη 08:10 → «Σήμερα: Τρέξιμο 45′»')
check(pn.decide(sub(prefs={'from': '09:00'}), SNAP, logs(), at(THU, 8, 10)) == [], '«Όχι πριν τις 09:00» → όχι στις 08:10')
check(kinds(pn.decide(sub(prefs={'from': '09:00'}), SNAP, logs(), at(THU, 9, 5))) == ['trainDay'], '…φεύγει στις 09:00')
o = pn.decide(sub(), SNAP, logs(meals=[dk(THU)]), at(THU, 21, 5))
check(kinds(o) == ['tomorrow'] and 'Γιαούρτι' in o[0]['title'], 'Πέμπτη 21:05: το πρωινό της Παρασκευής διαφέρει → «Αύριο πρωινό: Γιαούρτι & Μέλι»')
check(pn.decide(sub(), SNAP, logs(meals=[dk(THU)]), at(THU - dt.timedelta(days=3), 21, 5)) == [], 'Δευτέρα→Τρίτη ίδιο πρωινό → τίποτα')
FAST = dict(SNAP, days=[dict(d, fast=(i == 4)) for i, d in enumerate(DAYS)])
o = pn.decide(sub(), FAST, logs(meals=[dk(THU)]), at(THU, 21, 5))
check(kinds(o) == ['fasting'] and o[0]['go'] == 'tomorrow', 'αύριο νηστεία → «Αύριο νηστεύεις» (και όχι και το αυριανό πρωινό)')
FAST2 = dict(SNAP, days=[dict(d, fast=True) for d in DAYS])
check('fasting' not in kinds(pn.decide(sub(), FAST2, logs(), at(THU, 21, 5))), 'νηστεία και σήμερα και αύριο → καμία «αύριο νηστεύεις»')
check(pn.decide(sub(), dict(SNAP, mode='mix'), logs(), at(THU, 21, 5)) == [], 'Μενού επιλογών → όχι «αυριανό πρωινό»')

print('4. Πρόοδος')
def good(back): return dk(THU, back)
GW = {good(i): 10 for i in range(0, 6)}
LG = pn.Logs({good(i): FULL_MEALS for i in range(0, 6)}, {good(i): FULL_SUPPS for i in range(0, 6)}, GW, {})
check(pn.streak_with_today(SNAP, LG, THU) == 6, 'σερί 6 μαζί με σήμερα')
o = pn.decide(sub(), SNAP, LG, at(THU, 21, 20))
check('streak' in kinds(o) and any('6 μέρες' in i['title'] for i in o), '21:15 → «6 μέρες στη σειρά»')
check(any('7' in i['body'] for i in o if i['kind'] == 'streak'), '…«φτάνεις τις 7»')
LG5 = pn.Logs({good(i): FULL_MEALS for i in range(1, 6)}, {good(i): FULL_SUPPS for i in range(1, 6)}, GW, {})
check(pn.streak_with_today(SNAP, LG5, THU) == 0, 'σήμερα όχι πλήρες → καμία ειδοποίηση σερί (να μη ξαναστείλει το ίδιο νούμερο)')
SUN = THU + dt.timedelta(days=3)
LW = logs(meals=[dk(SUN, i) for i in (0, 1, 2, 4, 5)] + [dk(SUN, 8), dk(SUN, 9)])
o = pn.decide(sub(), SNAP, LW, at(SUN, 20, 5))
check(kinds(o) == ['weekly'] and '5 από 7' in o[0]['title'] and '(2/7)' in o[0]['body'], 'Κυριακή 20:05 → «Η εβδομάδα σου: 5 από 7», καλύτερη από 2/7')
check('weekly' not in kinds(pn.decide(sub(), SNAP, LW, at(SUN - dt.timedelta(days=1), 20, 5))), 'Σάββατο → όχι εβδομαδιαία')
LM = logs(meals=[dk(SUN, i) for i in range(0, 34) if i % 3 != 2])   # ~2/3 των ημερών, πρώτη καταγραφή πριν 33 μέρες
o = pn.decide(sub(), SNAP, LM, at(SUN, 20, 5))
check(kinds(o) == ['month'] and o[0].get('mark') == 'month30', 'πρώτος μήνας, 20/30 μέρες → «Ένας μήνας μαζί» (και όχι και εβδομαδιαία)')
check('weekly' in kinds(pn.decide(sub(sent={'month30': dk(SUN, 7)}), SNAP, LM, at(SUN, 20, 5))), 'μήνας ήδη σταλμένος → κανονικά η εβδομαδιαία')
LBAD = logs(meals=[dk(SUN, i) for i in range(20, 34)])
check('month' not in kinds(pn.decide(sub(), SNAP, LBAD, at(SUN, 20, 5))), 'χαμηλή και πεσμένη συνέπεια → κανένα «μπράβο» μήνα')

print('5. Αγνοημένες / παύση')
s = sub(last_reminder_at='2026-12-01T17:00:00+00:00', ignored=2)
p, can = pn.apply_ignore_rule(s, logs(last='2026-11-30T10:00:00+00:00'), '2026-12-03T17:00:00+00:00')
check(not can and p.get('paused_at') and p['ignored'] == 3, '3η αγνοημένη → παύση, δεν στέλνεται')
p, can = pn.apply_ignore_rule(s, logs(last='2026-12-02T09:00:00.123456+00:00'), '2026-12-03T17:00:00+00:00')
check(can and p['ignored'] == 0, 'σημείωσε κάτι μετά την προηγούμενη → μετρητής 0, στέλνεται')
p, can = pn.apply_ignore_rule(dict(s, opened_at='2026-12-01T18:00:00+00:00'), logs(), '2026-12-03T17:00:00+00:00')
check(can and p['ignored'] == 0, 'άνοιξε την ειδοποίηση → μετρητής 0')
check(pn.unpause_patch({'paused_at': '2026-12-01T10:00:00+00:00'}, logs(last='2026-12-02T10:00:00+00:00')) == {'paused_at': None, 'ignored': 0}, 'σε παύση + νέα καταγραφή → ξαναξεκινούν')
check(pn.unpause_patch({'paused_at': '2026-12-02T10:00:00+00:00'}, logs(last='2026-12-01T10:00:00+00:00')) == {}, 'σε παύση χωρίς νέα καταγραφή → μένει')

print('6. Κείμενα / url')
o = pn.decide(sub(), dict(SNAP, lang='en'), L, at(THU, 19, 5))
check(o and o[0]['title'] == 'How are your days going?', 'en')
o = pn.decide(sub(), dict(SNAP, lang='ru'), logs(meals=[dk(THU, 6)], supps=[dk(THU, 6)]), at(THU, 19, 5))
check(o and '5 дней' in o[0]['body'], 'ru: «5 дней»')
check(pn.msg('ru', 'supps_b', n=2).count('2 дня') == 1 and pn.msg('ru', 'supps_b', n=21).count('21 день') == 1, 'ru πληθυντικοί 2 дня / 21 день')
u = pn.push_url('tokA', {'go': 'catchup', 'k': 'supps'}, 42)
check(u == 'https://feedyourhealth.github.io/plan.html?t=tokA&go=catchup&src=push&k=supps&pl=42', 'url: ' + u)
check(pn.local_now('Asia/Nicosia', dt.datetime(2026, 7, 1, 16, 0, tzinfo=dt.timezone.utc)).hour == 19, 'ζώνη ώρας Κύπρου (θερινή UTC+3)')
check(pn.local_now('Not/AZone', dt.datetime(2026, 12, 1, 16, 0, tzinfo=dt.timezone.utc)).hour == 18, 'άγνωστη ζώνη → Κύπρος')

print('8. 📣 Ευχές του διαιτολόγου (announcements)')
XM = dt.date(2026, 12, 25)
ANN = {'id': 'a1', 'kind': 'xmas', 'icon': 'christmas-tree',
       'texts': {'el': {'t': 'Καλά Χριστούγεννα, {name}!', 'b': 'Χρόνια πολλά, {name}.'}, 'ru': {'t': 'С Рождеством, {name}!', 'b': 'Б'}},
       'targets': {'TK': {'n': 'Μαρία', 'l': 'el', 'from': '2026-12-24', 'to': '2026-12-27', 'push': '2026-12-25T10:00'},
                   'RU': {'n': 'Ольга', 'l': 'ru', 'from': '2027-01-06', 'to': '2027-01-08', 'push': '2027-01-07T10:00'},
                   'NP': {'n': 'Νίκο', 'l': 'el', 'from': '2026-12-24', 'to': '2026-12-27'}}}
L = logs(meals=[dk(XM, 3)], supps=[dk(XM, 3)])            # 2 μέρες χωρίς γεύματα → κανονικά υπενθύμιση στις 19:00
o = pn.decide(sub(token='TK'), SNAP, L, at(XM, 10, 5), [ANN])
check(kinds(o) == ['ann'] and o[0]['title'] == 'Καλά Χριστούγεννα, Μαρία!', 'ώρα της ευχής → push με το όνομα')
check(o and o[0]['mark'] == 'ann:a1' and o[0]['go'] == 'ann' and o[0]['body'] == 'Χρόνια πολλά, Μαρία.', '…σημάδι ann:a1, ανοίγει την Αρχική')
check(pn.decide(sub(token='TK'), SNAP, L, at(XM, 9, 50), [ANN]) == [], 'πριν την ώρα → τίποτα')
check(kinds(pn.decide(sub(token='TK'), SNAP, L, at(XM, 12, 30), [ANN])) == ['ann'], 'το cron άργησε 2,5 ώρες → φεύγει ακόμα')
check(pn.decide(sub(token='TK', sent={'ann:a1': '2026-12-25'}), SNAP, L, at(XM, 10, 20), [ANN]) == [], 'στάλθηκε ήδη → όχι ξανά')
check(kinds(pn.decide(sub(token='TK'), SNAP, L, at(XM, 19, 5))) == ['meals'], 'χωρίς ευχή: στις 19:00 υπενθύμιση γευμάτων')
check(pn.decide(sub(token='TK', sent={'ann:a1': '2026-12-25'}), SNAP, L, at(XM, 19, 5), [ANN]) == [], 'μέρα ευχής → ΚΑΜΙΑ υπενθύμιση')
check(kinds(pn.decide(sub(token='TK'), SNAP, L, at(XM + dt.timedelta(days=1), 19, 5), [ANN])) == ['meals'], 'την επόμενη μέρα οι υπενθυμίσεις ξαναξεκινούν')
check(pn.decide(sub(token='XX'), SNAP, L, at(XM, 10, 5), [ANN]) == [], 'άλλος πελάτης → τίποτα')
check(pn.decide(sub(token='NP'), SNAP, L, at(XM, 10, 5), [ANN]) == [], 'παραλήπτης χωρίς push → μόνο κάρτα')
check(pn.decide(sub(token='RU'), SNAP, L, at(XM, 10, 5), [ANN]) == [], 'ρωσόφωνος: όχι στις 25/12…')
o = pn.decide(sub(token='RU'), dict(SNAP, lang='ru'), L, at(dt.date(2027, 1, 7), 10, 5), [ANN])
check(kinds(o) == ['ann'] and o[0]['title'] == 'С Рождеством, Ольга!', '…αλλά στις 7/1, στα ρωσικά')
EARLY = dict(ANN, targets={'TK': dict(ANN['targets']['TK'], push='2026-12-25T07:00')})
check(pn.decide(sub(token='TK'), SNAP, L, at(XM, 7, 5), [EARLY]) == [], 'ώρα ευχής μέσα στις ώρες ησυχίας → περιμένει')
check(kinds(pn.decide(sub(token='TK'), SNAP, L, at(XM, 8, 5), [EARLY])) == ['ann'], '…και φεύγει στις 08:00')
check(pn.ann_fill('Καλή χρονιά, {name}!', '') == 'Καλή χρονιά!', 'χωρίς όνομα → «Καλή χρονιά!»')

print('7. Αποστολή')
try:
    import base64, requests
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives import serialization
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b'=').decode()
    vk = ec.generate_private_key(ec.SECP256R1())
    vapid_raw = b64(vk.private_numbers().private_value.to_bytes(32, 'big'))
    rk = ec.generate_private_key(ec.SECP256R1())
    rpub = b64(rk.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
    S = {'endpoint': 'https://fcm.googleapis.com/fcm/send/abc', 'p256dh': rpub, 'auth': b64(b'0123456789abcdef')}
    seen = {}
    class Resp:
        def __init__(self, code): self.status_code, self.reason, self.text, self.content, self.headers = code, 'Gone' if code == 410 else 'Created', '', b'', {}
    def fake_post(url, data=None, headers=None, timeout=None, **kw):
        seen.update(url=url, headers=headers or {}, data=data)
        return Resp(seen.get('code', 201))
    requests.post = fake_post            # το pywebpush στέλνει με requests.post — καμία πραγματική σύνδεση
    r = pn.send_push(S, {'title': 'Τα συμπληρώματά σου', 'body': 'x', 'url': 'u', 'tag': 'supps'}, vapid_raw)
    h = {k.lower(): v for k, v in seen.get('headers', {}).items()}
    check(r == 'ok' and seen.get('url') == S['endpoint'], 'στάλθηκε στη διεύθυνση της συσκευής')
    check(str(h.get('authorization', '')).startswith('vapid t=') and h.get('content-encoding') == 'aes128gcm', 'VAPID + aes128gcm headers')
    check(isinstance(seen.get('data'), (bytes, bytearray)) and b'Tom' not in seen['data'], 'σώμα κρυπτογραφημένο')
    seen['code'] = 410
    check(pn.send_push(S, {'title': 't'}, vapid_raw) == 'gone', '410 → η συσκευή διαγράφεται')
except ImportError as e:
    print('  skip (λείπει ' + str(e) + ')')

print()
print('FAILED: ' + str(len(fails)) if fails else 'ALL PASSED')
sys.exit(1 if fails else 0)
