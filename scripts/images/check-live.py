"""Are photos really served small? Reads a fixed sample of live covers at the sizes the app asks for.
  python scripts/images/check-live.py [n]     (public reads only, about a minute)"""
import json, random, sys, urllib.request, concurrent.futures as cf, statistics as st
R2 = 'https://pub-df4dc318b10c45a7b70d95d32305f204.r2.dev'; IMG = 'https://img.purday.app'
env = dict(l.strip().split('=', 1) for l in open('.env', encoding='utf8') if '=' in l and not l.startswith('#'))
base = env['EXPO_PUBLIC_SUPABASE_URL']; key = env.get('EXPO_PUBLIC_SUPABASE_ANON_KEY') or env.get('EXPO_PUBLIC_SUPABASE_KEY')
q = urllib.request.Request(f"{base}/rest/v1/venues?select=cover_image_url&market=eq.DZ&is_stub=eq.false&cover_image_url=like.{R2}*&order=id&limit=1000", headers={'apikey': key})
urls = [r['cover_image_url'] for r in json.load(urllib.request.urlopen(q, timeout=30))]; random.Random(7).shuffle(urls); urls = urls[:int(sys.argv[1]) if len(sys.argv) > 1 else 24]
def head(u, method='HEAD'):
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, method=method, headers={'Accept': 'image/avif,image/webp,*/*', 'User-Agent': 'Mozilla/5.0'}), timeout=25); n = r.headers.get('content-length'); b = int(n) if n else len(r.read()); return r.status, r.headers.get('content-type'), b
    except Exception as e: return getattr(e, 'code', 0), str(e)[:60], 0
def one(u):
    p = u[len(R2):]; return head(u), head(f"{IMG}/cdn-cgi/image/width=400,quality=75,format=auto{p}", 'GET'), head(f"{IMG}/cdn-cgi/image/width=800,quality=75,format=auto{p}", 'GET')
with cf.ThreadPoolExecutor(6) as ex: rows = list(ex.map(one, urls))
for name, i in (('original', 0), ('card 400', 1), ('hero 800', 2)):
    ok = [r[i] for r in rows if r[i][0] == 200]; types = {}; [types.__setitem__(x[1], types.get(x[1], 0) + 1) for x in ok]
    print(f"{name}: {len(ok)}/{len(rows)} ok, median {st.median([x[2] for x in ok])/1024 if ok else 0:.0f} KB, largest {max([x[2] for x in ok] or [0])/1024:.0f} KB, {types}", [r[i][:2] for r in rows if r[i][0] != 200][:3])
