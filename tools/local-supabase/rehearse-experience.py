"""The three December 29 migrations, forward, back and forward again, on a copy of production made from its own
fresh backup (public-data.json, structure.json, schema.sql, auth-storage.sql), without any network.
  python tools/local-supabase/rehearse-experience.py <backup folder> <number of accounts in production>"""
import json, sys
from rehearse_lib import Box, norm
MIG = ['20261229090000_radar_event_end', '20261229100000_saved_event_changes', '20261229110000_chat_extras']
b = Box(sys.argv[1], 'purday-rehearsal'); D, q, one, file, ok, structure, prints, bad = b.D, b.q, b.one, b.file, b.ok, b.structure, b.prints, b.bad
raw = json.load(open(D / 'raw.json', encoding='utf8'))['rows']; json.dump({r['t']: json.loads(r['j']) for r in raw}, open(D / 'public-data.json', 'w', encoding='utf8'), ensure_ascii=False)
prod = {(x['kind'], x['name']): x['def'] for x in json.load(open(D / 'structure.json', encoding='utf8'))['rows']}
ONLY = ('function', 'function grant', 'table grant', 'trigger', 'policy', 'constraint', 'view', 'index', 'column', 'table')
diff = lambda a, c: [(k, 'missing' if k not in c else 'new' if k not in a else 'differs') for k in sorted(set(a) | set(c)) if k[0] in ONLY and norm(a.get(k)) != norm(c.get(k))]
try:
    b.start(D / 'schema-all.sql')
    # Production's realtime service owns this table; a stand-in with the same shape for the rules to sit on.
    b.q("create schema if not exists realtime; create table if not exists realtime.messages (id bigserial, topic text, extension text, payload jsonb); alter table realtime.messages enable row level security; alter table realtime.messages owner to postgres; create or replace function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$; grant usage, create on schema realtime to postgres; grant usage on schema realtime to authenticated", stop=False, user='supabase_admin')
    # Accounts, and the trigger that could not be made before its function existed. The storage part has no tables here.
    users = (D / 'auth-storage.sql').read_text(encoding='utf8'); b.q(users, stop=False, user='supabase_admin')
    trig = prod[('trigger', 'auth.users.on_auth_user_created')]; b.q(trig, user='supabase_admin')
    s0 = structure(); d = diff(prod, s0); print('differences from production:', len(d), d[:12], flush=True)
    ok('functions, triggers, rules, constraints and columns are production\'s own', not [x for x in d if x[0][0] not in ('table grant', 'function grant')], [x for x in d if x[0][0] not in ('table grant', 'function grant')][:5])
    data = b.load(); wrong = [t for t, r in data.items() if int(q(f'select count(*) from {t}')) != len(r)]; ok('the backup restores: every table holds production\'s rows', not wrong, wrong)
    n = one('select count(*) from auth.users'); ok('the accounts restore', n == sys.argv[2], n + ' accounts')
    h0 = prints()
    for m in MIG: file(f'supabase/migrations/{m}.sql')
    s1 = structure(); print('changed or new definitions:'); [print('  ', w, *k) for k, w in diff(s0, s1)]
    # rows as before, once the new empty columns are set aside
    lost = [t for t, r in data.items() if int(q(f'select count(*) from {t}')) != len(r)]; ok('no row was added or lost', not lost, lost)
    same = {t: v for t, v in prints().items() if t in h0 and h0[t] != v}; ok('only the tables that gained columns read differently', set(same) <= {'direct_messages', 'group_messages', 'trip_messages', 'user_settings'}, list(same))
    ev = json.loads(one("select row_to_json(e) from (select s.event_id, s.user_id, e.start_time from saved_items s join events e on e.id = s.event_id limit 1) e") or 'null'); print('a saved event exists to test with:', bool(ev))
    if ev:
        n = one(f"begin; insert into user_settings (user_id) values ('{ev['user_id']}') on conflict do nothing; update user_settings set notify_event_reminders = true where user_id = '{ev['user_id']}'; update events set start_time = now() + interval '3 days', end_time = null, status = 'scheduled' where id = '{ev['event_id']}'; delete from notifications where type = 'event_change'; update events set status = 'cancelled' where id = '{ev['event_id']}'; select count(*) || ' ' || max(title) from notifications where type = 'event_change'; rollback;"); ok('a cancelled saved event tells its saver once', n.startswith('1 Cancelled'), n[:60])
    ok('Radar answers', int(one('select count(*) from radar_scan(36.7538, 3.0588, 1500, 80)')) > 0)
    for m in reversed(MIG): file(f'supabase/rollbacks/{m}.rollback.sql')
    h2 = prints(); off = [t for t in h0 if h0[t] != h2.get(t)]; ok(f'undone: all {len(h0)} tables hold exactly the rows they held', not off and set(h0) == set(h2), off)
    left = diff(s0, structure()); ok('undone: every definition and right is as it was', not left, left)
    for m in MIG: file(f'supabase/migrations/{m}.sql')
    ok('applied a second time, same result', not diff(s1, structure()))
finally: code = b.end('rehearsal')
sys.exit(code)
