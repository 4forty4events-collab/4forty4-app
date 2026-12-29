"""A throwaway copy of production for rehearsals: no network, production's own structure and rows, gone afterwards."""
import json, subprocess as sp, sys, time, pathlib
R = pathlib.Path(__file__).resolve().parents[2]
run = lambda *a, **k: sp.run(a, capture_output=True, **k)
norm = lambda s: ' '.join((s or '').split())
class Box:
    def __init__(self, backup, name): self.D = pathlib.Path(backup); self.N = name; self.bad = []; self.t0 = time.time()
    def ok(self, what, good, more=''):
        print('PASS' if good else 'FAIL', what, more if more != '' else '', flush=True)
        if not good: self.bad.append(what)
    def q(self, s, stop=True, user='postgres'):
        r = run('docker', 'exec', '-i', self.N, 'psql', '-U', user, '-X', '-q', '-tA', *(['-v', 'ON_ERROR_STOP=1'] if stop else []), '-d', 'r', input=s.encode())
        if stop and r.returncode: raise SystemExit('SQL failed: ' + r.stderr.decode()[:900])
        return r.stdout.decode().replace('\r', '')
    def one(self, s): return self.q(s).strip()
    def file(self, p): return self.q((R / p).read_text(encoding='utf8'))
    def start(self, schema=None):
        """Production's structure as dumped on 26 December at 00:41, before anything released since."""
        run('docker', 'rm', '-f', self.N); run('docker', 'run', '-d', '--name', self.N, '--network', 'none', '-e', 'POSTGRES_PASSWORD=throwaway', 'public.ecr.aws/supabase/postgres:17.6.1.134')
        for _ in range(120):
            r = run('docker', 'logs', self.N)
            if b'init process complete' in r.stdout + r.stderr and run('docker', 'exec', self.N, 'pg_isready', '-q', '-h', 'localhost').returncode == 0: break
            time.sleep(1)
        time.sleep(2); run('docker', 'exec', self.N, 'psql', '-U', 'supabase_admin', '-d', 'postgres', '-c', 'create database r owner postgres')
        self.q('create schema if not exists extensions; grant usage on schema extensions to public; create extension postgis; create extension pg_trgm; create extension unaccent; create extension "uuid-ossp" schema extensions; create extension pgcrypto schema extensions; create publication supabase_realtime; alter publication supabase_realtime owner to postgres; grant all on schema public to postgres, anon, authenticated, service_role;', user='supabase_admin')
        # a stand-in for the scheduler: jobs are written down, never run
        self.q("create schema if not exists cron; create table cron.job (jobid bigserial, jobname text, schedule text, command text, active boolean default true); create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ insert into cron.job (jobname, schedule, command) values (a, b, c) returning jobid $$; create function cron.unschedule(a text) returns boolean language sql as $$ delete from cron.job where jobname = a returning true $$; create function cron.unschedule(a bigint) returns boolean language sql as $$ delete from cron.job where jobid = a returning true $$; grant all on schema cron to postgres; grant all on all tables in schema cron to postgres; grant all on all sequences in schema cron to postgres", user='supabase_admin')
        self.q((schema or self.D.parent / "2026-12-26-before-rc3" / "schema.sql").read_text(encoding='utf8'), stop=False, user='supabase_admin')
    def since(self, upto): return [f.name[:-4] for f in sorted((R / 'supabase/migrations').glob('*.sql')) if '20261225170000' <= f.name[:14] < upto]
    def has(self, t): return self.one(f"select to_regclass('public.{t}') is not null") == 't'
    def structure(self):
        s = (self.D.parent / 'structure.sql').read_text(encoding='utf8').strip().rstrip(';'); return {(x['kind'], x['name']): x['def'] for x in json.loads(self.q(f'select json_agg(z) from ({s}) z'))}
    def tables(self): return self.q("select tablename from pg_tables where schemaname='public' and tablename <> 'spatial_ref_sys' order by 1").split()
    def load(self):
        """Every production row and only those, in one go."""
        data = json.load(open(self.D / 'public-data.json', encoding='utf8')); here = set(self.tables()); missing = [t for t, r in data.items() if r and t.split('.')[1] not in here]
        cols = json.loads(self.one("select json_object_agg(t, c) from (select c.relname t, json_agg(a.attname order by attnum) c from pg_attribute a join pg_class c on c.oid=a.attrelid where c.relnamespace='public'::regnamespace and c.relkind in ('r','p') and attnum>0 and not attisdropped and attgenerated='' group by 1) z"))
        s = ['set session_replication_role=replica;', *(f'delete from public."{t}";' for t in here)]
        for t, rows in data.items():
            if not rows or t in missing: continue
            c = ','.join(f'"{x}"' for x in cols[t.split('.')[1]] if x in rows[0])
            s.append(f"insert into {t} ({c}) overriding system value select {c} from jsonb_populate_recordset(null::{t}, $snap${json.dumps(rows, ensure_ascii=False)}$snap$::jsonb);")
        self.q('begin; ' + '\n'.join(s) + ' commit;', user='supabase_admin'); self.q('analyze')
        print(f'{sum(map(len, data.values()))} production rows loaded, {time.time() - self.t0:.0f}s', flush=True); self.ok('every table of production exists here', not missing, missing); return data
    def prints(self): return dict(x.split('=', 1) for x in self.q(';'.join(f"select '{t}='||count(*)||' '||coalesce(md5(string_agg(h,'' order by h)),'') from (select md5(to_jsonb(x)::text) h from public.{t} x) y" for t in self.tables())).split('\n') if '=' in x)
    def end(self, label):
        if sys.exc_info()[0]: self.bad.append('stopped halfway') # a crash is never a pass
        run('docker', 'rm', '-f', self.N); print(f'\n{label}: {"passed" if not self.bad else str(len(self.bad)) + " FAILED"}, {time.time() - self.t0:.0f}s'); return 1 if self.bad else 0
