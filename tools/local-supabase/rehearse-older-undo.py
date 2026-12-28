"""Every step released since 25 December, walked back one at a time on a copy of production, and put on again.
  python tools/local-supabase/rehearse-older-undo.py <backup folder>
Replaces rollback.mjs, rollback-late.mjs, rollback-voice-calls.mjs, test-catalogue-sql.mjs and test-events-release.mjs, which
assumed databases that no longer exist. RC3 must be undone first (rehearse-release.py proves that)."""
import json, sys
from rehearse_lib import Box, norm
b = Box(sys.argv[1], 'purday-rehearsal-older'); q, one, file, ok = b.q, b.one, b.file, b.ok
KEEP = 'profiles user_settings follows venues events saved_items collections collection_items collaborative_trips trip_participants trip_items trip_messages trip_expenses reviews posts stories direct_messages interactions organizers'.split()
# What an undo leaves different on purpose, or stricter than it was. Anything else is a failure.
LEFT = {
    'publish_finds(uuid[])': 'the scheduled run loses a permission it only uses when the schedule is on',
    'clear_trip_invite_notifications()': 'also clears message notices of an outing somebody left',
    'subscribe_to_trip(uuid)': 'closed to visitors who are not signed in', 'create_group_trip(text,text,date,date)': 'closed to visitors who are not signed in',
    'trip_messages.trip_messages read': 'only people in the outing read its chat',
    'voice_note_trash_kept': 'the list of stored voice files, so they can still be removed',
    'public_profiles': 'a security fix that must not be undone: nobody may write to profiles through this view',
}
leftover = lambda s, w: [f'{k[0]} {k[1]}' for k in sorted(set(s) | set(w)) if norm(s.get(k)) != norm(w.get(k)) and not any(k[1] == x or k[1].startswith((x + ' ', x + '.')) for x in LEFT)]
try:
    b.start(); before = {}; steps = b.since('20261228100000')
    for m in steps: before[m] = b.structure(); file(f'supabase/migrations/{m}.sql')
    released = b.structure(); b.load(); keep = [t for t in KEEP if b.has(t)]; counts = lambda: {t: one(f'select count(*) from {t}') for t in keep}
    old = json.load(open(b.D.parent / '2026-12-26-before-discover-rc2' / 'public-data.json', encoding='utf8')); was = {v['id']: v for v in old['public.venues']}
    for f in ('events-final', 'covers', 'catalogue-quality'): file(f'tools/discovery/release/{f}.rollback.sql')
    now = {v['id']: v for v in json.loads(one('select json_agg(v) from venues v'))}
    for k in ('is_stub', 'category', 'city', 'cover_image_url', 'image_urls'):
        d = [(i, was[i][k], now.get(i, {}).get(k)) for i in was if was[i][k] != now.get(i, {}).get(k)]; ok(f'RC2 data undone: {k} of all {len(was)} places as before RC2', not d, d[:3])
    extra = [v['name'] for i, v in now.items() if i not in was]; ok('and no place is left over from it', not extra, extra[:5])
    ev = {e['id'] for e in old['public.events']}; left = json.loads(one('select coalesce(json_agg(json_build_object(\'id\', id, \'status\', status)), \'[]\') from events')); ok('the events from before are all there, the added ones gone or hidden', ev <= {e['id'] for e in left} and all(e['id'] in ev or e['status'] == 'cancelled' for e in left), f'{len(left)} left, {len(ev)} before')
    c0 = counts()
    for m in reversed(steps):
        file(f'supabase/rollbacks/{m}.rollback.sql'); s = b.structure(); d = leftover(s, before[m]); ok(f'{m} undone: structure as before it', not d, d[:8])
    c1 = counts(); d = {t: (c0[t], c1[t]) for t in keep if c0[t] != c1[t]}; ok('nobody\'s own content was lost on the way back', not d, d or c1)
    for m in steps: file(f'supabase/migrations/{m}.sql')
    s = b.structure(); d = leftover(s, released); ok('and all of it goes on again', not d, d[:8])
finally:
    code = b.end('older undo rehearsal')
sys.exit(code)
