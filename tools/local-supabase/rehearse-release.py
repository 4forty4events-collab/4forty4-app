"""The release and the whole way back, on a copy of production's own data.
  python tools/local-supabase/rehearse-release.py <backup folder>
The folder holds public-data.json (every public row) and structure.json (every table, rule, function, trigger
and permission), both read from production. They go into a throwaway database without any network. Then:
structure equal to production? -> two migrations -> five data files, twice -> checks -> everything undone, newest
first -> every row and every definition equal to the start? -> applied once more, so the way back is not one-way."""
import json, sys
from rehearse_lib import Box, norm
MIG = ['20261228100000_event_evidence', '20261228120000_time_and_menus']
DATA = ['catalogue', 'events', 'agencies', 'places', 'covers']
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
    # Photos: swap, never blank. Nothing leaves the screen except a cover for which a licensed one takes its place.
    now = {x[0]: x[1:] for x in json.loads(one('select json_agg(json_build_array(id, cover_image_url, image_urls, is_stub)) from venues'))}; was = {v['id']: (v['cover_image_url'], v['image_urls'], v['is_stub']) for v in data['public.venues']}
    google = lambda u: '/listings/google/' in (u or '')
    ok('no place was added or lost', set(now) == set(was), len(now))
    ok('no place lost its cover', not [i for i in was if was[i][0] and not now[i][0]], f"{sum(bool(x[0]) for x in was.values())} covers before, {sum(bool(x[0]) for x in now.values())} after")
    ok('no gallery was touched', not [i for i in was if was[i][1] != now[i][1]])
    sw = [i for i in was if was[i][0] != now[i][0]]; ok('11 covers were replaced, each from Google Maps by another photo', len(sw) == 11 and all(google(was[i][0]) and now[i][0] and not google(now[i][0]) for i in sw), len(sw))
    ids = ','.join(f"'{i}'" for i in sw); kept = {x[0]: x[1] for x in json.loads(one(f"select json_agg(json_build_array(venue_id, source_ref)) from venue_attributions where venue_id in ({ids}) and field = 'cover_replaced:2026-12-28'"))}
    ok('each replaced cover is written down for reversal', all(kept.get(i, '').endswith(was[i][0]) for i in sw))
    ok('each new cover has its author, licence and source page', one(f"select count(*) from venue_attributions where venue_id in ({ids}) and field = 'cover' and licence like 'CC%' and length(credit) > 2 and source_ref like 'https://commons.wikimedia.org/wiki/File:%'") == '11')
    pub = lambda d: sum(bool(x[0]) and not x[2] for x in d.values()); print('covers on public places:', pub(was), '->', pub(now), '| from Google Maps:', sum(google(x[0]) and not x[2] for x in was.values()), '->', sum(google(x[0]) and not x[2] for x in now.values()))
    vid = next(i for i in was if google(was[i][0]) and i not in sw and not now[i][2]); ok('saving a place keeps its Google Maps photo', one(f"begin; update venues set cover_image_url = cover_image_url, image_urls = image_urls, description = 'x' where id = '{vid}'; select cover_image_url from venues where id = '{vid}'; rollback;") == was[vid][0])
    ok('nothing in the database hides photos', one("select count(*) from pg_trigger where tgname = 'venues_photo_rights'") == '0' and one("select to_regclass('public.venue_photo_rights') is null") == 't')
    disc = json.loads(one("select json_agg((d.item->>'cover_image_url') is not null) from discover('DZ', p_limit => 50) d")); ok('Discover still leads with photos', sum(disc) >= 45, f'{sum(disc)} of {len(disc)}')
    priv = 'rc3_venues_before rc3_notes_before rc3_events_before rc3_agencies_before event_decisions agency_posts'.split()
    ok('the undo tables are private', one(' union all '.join(f"select '{t}' where has_table_privilege('anon','public.{t}','select') and not (select relrowsecurity from pg_class where oid='public.{t}'::regclass)" for t in priv)) == '')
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
        forward(); fin = prints(); ok('it can be released again after an undo', one(f"select count(*) from venues where id in ({ids}) and cover_image_url !~ '/listings/google/'") == '11')
finally:
    code = b.end('release rehearsal')
sys.exit(code)
