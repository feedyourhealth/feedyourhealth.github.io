#!/usr/bin/env python3
"""📷 Καθαρισμός φωτογραφιών του ημερολογίου φαγητού (2026-12-11).

Τρέχει κάθε βράδυ από το .github/workflows/nightly-digest.yml (μαζί με τη σύνοψη, όποιο slot κι αν είναι —
είναι ακίνδυνο να τρέξει δύο φορές). Καλεί τη συνάρτηση food_diary_photo_expired() της βάσης
(sql/2026-12-11_food_diary_photos_goals.sql), που:
  • σβήνει τις γραμμές food_diary_photo παλαιότερες από 30 μέρες και επιστρέφει τα ονόματά τους,
  • επιστρέφει και «ορφανά» αρχεία (ο πελάτης έσβησε τη φωτογραφία ή το ανέβασμα δεν ολοκληρώθηκε) > 1 μέρας,
και μετά σβήνει αυτά τα αρχεία από το ιδιωτικό bucket 'food-diary-photos' μέσω του Storage API.
Τα κείμενα του ημερολογίου και τα σχόλια ΔΕΝ αγγίζονται.

Μεταβλητές περιβάλλοντος:
  SUPABASE_SERVICE_KEY  service_role key (το ίδιο secret με τη σύνοψη)
  SUPABASE_URL          (προαιρετικό) default το project της εφαρμογής
  PHOTO_DAYS            (προαιρετικό) default 30
  CLEANUP_DRY_RUN=1     μόνο εμφάνιση — ΠΡΟΣΟΧΗ: η συνάρτηση της βάσης σβήνει ήδη τις γραμμές, οπότε στο dry run
                        ΔΕΝ καλείται καθόλου· τυπώνει μόνο τι θα έκανε.
"""
import json, os, sys, urllib.request

DEFAULT_SUPABASE_URL = 'https://vqmzrmotdqqoswlgfgrn.supabase.co'
BUCKET = 'food-diary-photos'
BATCH = 100


def _req(url, key, method='POST', body=None):
    data = json.dumps(body).encode('utf-8') if body is not None else None
    r = urllib.request.Request(url, data=data, method=method, headers={
        'apikey': key, 'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(r, timeout=60) as resp:
        raw = resp.read().decode('utf-8') or 'null'
        return json.loads(raw)


def run(env=os.environ, req=_req, out=print):
    key = env.get('SUPABASE_SERVICE_KEY', '').strip()
    if not key:
        out('SUPABASE_SERVICE_KEY δεν έχει οριστεί — παράλειψη καθαρισμού φωτογραφιών.')
        return 0
    base = (env.get('SUPABASE_URL') or DEFAULT_SUPABASE_URL).rstrip('/')
    days = int(env.get('PHOTO_DAYS') or 30)
    if env.get('CLEANUP_DRY_RUN') == '1':
        out(f'[dry run] θα καλούσε food_diary_photo_expired(p_days={days}) και θα έσβηνε τα αρχεία από το {BUCKET}.')
        return 0
    try:
        res = req(f'{base}/rest/v1/rpc/food_diary_photo_expired', key, body={'p_days': days}) or {}
    except Exception as e:  # ο πίνακας/η συνάρτηση δεν υπάρχει ακόμα ή δίκτυο → όχι αποτυχία του workflow
        out(f'⚠️ food_diary_photo_expired απέτυχε: {e}')
        return 0
    names = list(dict.fromkeys((res.get('expired') or []) + (res.get('orphans') or [])))
    out(f'Φωτογραφίες: {len(res.get("expired") or [])} έληξαν (>{days} μέρες), {len(res.get("orphans") or [])} ορφανές.')
    failed = 0
    for i in range(0, len(names), BATCH):
        chunk = names[i:i + BATCH]
        try:
            req(f'{base}/storage/v1/object/{BUCKET}', key, method='DELETE', body={'prefixes': chunk})
        except Exception as e:
            failed += len(chunk)
            out(f'⚠️ διαγραφή {len(chunk)} αρχείων απέτυχε: {e} (θα ξαναδοκιμαστούν αύριο ως ορφανά)')
    out(f'Σβήστηκαν {len(names) - failed} αρχεία από το {BUCKET}.')
    return 0


if __name__ == '__main__':
    sys.exit(run())
