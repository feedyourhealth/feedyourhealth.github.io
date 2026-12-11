"""📷 scripts/diary_photo_cleanup.py: καλεί food_diary_photo_expired, σβήνει expired + ορφανά σε batches, ανεκτικό σε σφάλματα."""
import io, sys
from pathlib import Path
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import diary_photo_cleanup as m

fails = []
def check(c, msg):
    print(('  ok   ' if c else '  FAIL ') + msg)
    if not c: fails.append(msg)

calls = []
def fake(url, key, method='POST', body=None):
    calls.append((method, url, body))
    if url.endswith('/rpc/food_diary_photo_expired'):
        return {'expired': [f'd1/{i:036d}.jpg' for i in range(150)], 'orphans': ['d2/x.jpg', 'd1/000000000000000000000000000000000000.jpg']}
    return []
log = []
m.run({'SUPABASE_SERVICE_KEY': 'k'}, fake, log.append)
check(calls[0][1].endswith('/rest/v1/rpc/food_diary_photo_expired') and calls[0][2] == {'p_days': 30}, 'calls the RPC with 30 days')
dels = [c for c in calls if c[0] == 'DELETE']
check(len(dels) == 2 and all(c[1].endswith('/storage/v1/object/food-diary-photos') for c in dels), 'deletes in 2 batches from the bucket')
check(sum(len(c[2]['prefixes']) for c in dels) == 151, 'expired + orphans, duplicates removed (151)')

calls.clear(); log.clear()
m.run({}, fake, log.append)
check(not calls and 'παράλειψη' in log[0], 'no key → skip, no calls')

calls.clear(); log.clear()
m.run({'SUPABASE_SERVICE_KEY': 'k', 'CLEANUP_DRY_RUN': '1'}, fake, log.append)
check(not calls, 'dry run → no calls at all (the RPC itself deletes rows)')

def boom(url, key, method='POST', body=None):
    raise OSError('relation does not exist')
log.clear()
check(m.run({'SUPABASE_SERVICE_KEY': 'k'}, boom, log.append) == 0 and '⚠️' in log[0], 'RPC failure → warning, exit 0')

def half(url, key, method='POST', body=None):
    if method == 'DELETE': raise OSError('500')
    return {'expired': ['a/b.jpg'], 'orphans': []}
log.clear()
check(m.run({'SUPABASE_SERVICE_KEY': 'k'}, half, log.append) == 0 and any('ορφανά' in l for l in log), 'storage failure → retried tomorrow as orphans, exit 0')

print('\nFAILURES:' if fails else '\nALL OK', *fails, sep='\n  ')
sys.exit(1 if fails else 0)
