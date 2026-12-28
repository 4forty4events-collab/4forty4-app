"""The release and the whole way back, on a copy of production's own data.
  python tools/local-supabase/rehearse-release.py <backup folder>
The folder holds public-data.json (every public row) and structure.json (every table, rule, function, trigger
and permission), both read from production. They go into a throwaway database without any network. Then:
structure equal to production? -> three migrations -> five data files, twice -> checks -> everything undone, newest
first -> every row and every definition equal to the start? -> applied once more, so the way back is not one-way."""
import json, sys
from rehearse_lib import Box, norm
MIG = ['20261228100000_event_evidence', '20261228120000_time_and_menus', '20261228140000_photo_rights']
DATA = ['photos', 'catalogue', 'events', 'agencies', 'places']
b = Box(sys.argv[1], 'purday-rehearsal'); D, q, one, file, ok, structure, prints, bad = b.D, b.q, b.one, b.file, b.ok, b.structure, b.prints, b.bad
try:
    b.start()
    for m in b.since(MIG[0][:14]): file(f'supabase/migrations/{m}.sql')
    prod = {(x['kind'], x['name']): x['def'] for x in json.load(open(D / 'structure.json', encoding='utf8'))['rows']}
    s0 = structure()
    ONLY = ('function', 'trigger', 'policy', 'constraint', 'view', 'index', 'column', 'table')
    diff = [(k, 'missing here' if k not in s0 else 'only here' if k not in prod else 'differs') for k in sorted(set(prod) | set(s0)) if k[0] in ONLY and norm(prod.get(k)) != norm(s0.get(k))]
    json.dump([[*k, w, prod.get(k), s0.get(k)] for k, w in diff], open(D / 'structure-differences.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
    print('structure against production:', len(prod), 'definitions,', len(diff), 'differences', [f'{k[0]} {k[1]}: {w}' for k, w in diff][:40], flush=True)
    ok('the structure is production\'s own', not diff)
    data = b.load(); tables = b.tables()
    wrong = [t for t, rows in data.items() if t.split('.')[1] in tables and int(q(f'select count(*) from {t}')) != len(rows)]; ok('every table holds the rows production holds', not wrong, wrong)
    h0 = prints(); start = {t: json.loads(one(f'select json_agg(x) from public.{t} x') or 'null') for t in ('venues', 'venue_attributions', 'events', 'organiser_directory')}
    G = "(cover_image_url ~ '/listings/google/' or array_to_string(image_urls, ' ') ~ '/listings/google/')"
    SEEN = lambda: one("begin; set local role anon; select count(*) from public.venues; commit;")
    before = dict(public=SEEN(), google=one(f'select count(*) from venues where {G}'), hidden=one('select count(*) from venues where is_stub'))
    def forward():
        for m in MIG: file(f'supabase/migrations/{m}.sql')
        for d in DATA: file(f'tools/discovery/release/rc3-{d}.sql')
    forward(); after = prints(); print('before', before, '| after', dict(public=SEEN(), google=one(f'select count(*) from venues where {G}'), hidden=one('select count(*) from venues where is_stub')))
    (D / 'after-release-venues.json').write_text(one("select json_agg(to_jsonb(v) - 'location') from venues v where not is_stub"), encoding='utf8') # for check-planner.mjs
    ok('no Google Maps photo is left on any place', one(f'select count(*) from venues where {G}') == '0')
    ok('every withheld photo is in the register, with its address', one("select count(distinct r.venue_id) || ' places, ' || count(*) from venue_photo_rights r"), one("select count(distinct venue_id) || ' places, ' || count(*) || ' photos, ' || count(*) filter (where was_cover) || ' covers' from venue_photo_rights"))
    addr = {(v['id'], u) for v in data['public.venues'] for u in [v['cover_image_url'], *(v['image_urls'] or [])] if u and '/listings/google/' in u}
    ok('the register holds exactly the addresses production shows', addr == {tuple(x) for x in json.loads(one('select json_agg(json_build_array(venue_id, url)) from venue_photo_rights'))}, len(addr))
    ownp = {(v['id'], u) for v in data['public.venues'] for u in (v['image_urls'] or []) if '/listings/google/' not in u} | {(v['id'], v['cover_image_url']) for v in data['public.venues'] if v['cover_image_url'] and '/listings/google/' not in v['cover_image_url']}
    ok('every other photo is still there', ownp == {tuple(x) for x in json.loads(one("select json_agg(json_build_array(id, u)) from (select id, unnest(image_urls) u from venues union select id, cover_image_url from venues) z where u is not null"))}, len(ownp))
    ok('no place was added or lost', one('select count(*) from venues') == str(len(data['public.venues'])))
    priv = 'venue_photo_rights rc3_photos_before rc3_venues_before rc3_notes_before rc3_events_before rc3_agencies_before event_decisions agency_posts'.split()
    ok('the register and the undo tables are private', one(' union all '.join(f"select '{t}' where has_table_privilege('anon','public.{t}','select') and not (select relrowsecurity from pg_class where oid='public.{t}'::regclass)" for t in priv)) == '' and one("select has_table_privilege('anon','public.venue_photo_rights','select') or has_table_privilege('authenticated','public.venue_photo_rights','select')") == 'f')
    vid = one("select venue_id from venue_photo_rights limit 1"); u = one(f"select url from venue_photo_rights where venue_id='{vid}' limit 1")
    try_ = lambda s: one(f"begin; {s}; select coalesce(cover_image_url,'none')||' '||coalesce(array_length(image_urls,1),0) from venues where id='{vid}'; rollback;")
    ok('writing a Google photo back leaves it out', try_(f"update venues set cover_image_url='{u}', image_urls=array['{u}'] where id='{vid}'") == 'none 0')
    ok('with a granted right it may show', try_(f"update venue_photo_rights set rights='granted', rights_note='the owner sent it by e-mail' where url='{u}' and venue_id='{vid}'; update venues set cover_image_url='{u}' where id='{vid}'").startswith(u))
    ok('a new place cannot arrive with one', one(f"begin; insert into venues (name, market, category, cover_image_url, image_urls) values ('Essai', 'DZ', 'cafe', '{u}', array['{u}', 'https://own.example/a.jpg']) returning coalesce(cover_image_url,'none')||' '||image_urls::text; rollback;") == 'none {https://own.example/a.jpg}')
    near = json.loads(one("select json_agg(d) from (select round(distance_m) d from discover('DZ', p_lat => 36.7538, p_lng => 3.0588, p_radius_m => 5000, p_sort => 'distance', p_limit => 50)) z")); ok('Nearby is in order of distance', near == sorted(near) and len(near) == 50, [round(x) for x in near[:6]])
    ok('both switches off, nobody watched', one("select (select not enabled and not auto_publish from harvest_settings) and not exists (select 1 from organiser_directory where watch) and not (select enabled from google_photo_config)") == 't')
    for d in DATA: file(f'tools/discovery/release/rc3-{d}.sql')
    again = prints(); same = [t for t in after if after[t] != again[t]]; ok('the data files run twice change nothing more', not same, same)
    def back():
        for d in reversed(DATA): file(f'tools/discovery/release/rc3-{d}.rollback.sql')
        for m in reversed(MIG): file(f'supabase/rollbacks/{m}.rollback.sql')
    back(); h1 = prints(); off = [f'{t}: {h0[t]} -> {h1.get(t)}' for t in h0 if h0[t] != h1.get(t)]
    ok(f'undone: all {len(h0)} tables hold exactly the rows they held', not off, off)
    for t in h0:
        if h0[t] == h1.get(t): continue
        now = {json.dumps(x.get('id')): x for x in json.loads(one(f'select json_agg(x) from public.{t} x'))}; was = {json.dumps(x.get('id')): x for x in start[t]}
        rows = [(i, {k: (was[i].get(k), now.get(i, {}).get(k)) for k in was[i] if was[i].get(k) != now.get(i, {}).get(k)}) for i in was if was[i] != now.get(i)]; print('   ', t, len(rows), 'rows differ', str(rows[:3])[:900], {k for _, x in rows for k in x})
    s1 = structure(); d = sorted(f'{k[0]} {k[1]}' for k in set(s0) | set(s1) if norm(s0.get(k)) != norm(s1.get(k))); ok(f'undone: all {len(s0)} definitions and permissions as they were', not d, d[:20])
    ok('visitors see what they saw', SEEN() == before['public'], SEEN())
    if not d:
        forward(); fin = prints(); keys = [t for t in ('venues', 'events', 'venue_photo_rights') if t in fin]; ok('it can be released again after an undo', one(f'select count(*) from venues where {G}') == '0', keys)
finally:
    code = b.end('release rehearsal')
sys.exit(code)
