"""A data script and its undo, on a throwaway copy of production.  python rehearse-data.py <backup folder> <file.sql> <file.undo.sql>"""
import sys, pathlib
from rehearse_lib import Box
b = Box(sys.argv[1], 'purday-rehearsal'); do, un = [pathlib.Path(x).read_text(encoding='utf8') for x in sys.argv[2:4]]
try:
    b.start(b.D / 'schema-all.sql'); b.load(); h0 = b.prints(); b.q(do); h1 = b.prints(); ch = [t for t in h0 if h0[t] != h1[t]]; print('tables changed:', ch, 'with hours now:', b.one('select count(*) from venues where hours is not null'))
    b.q(do); again = b.prints(); b.ok('applying twice changes nothing more', all(again[t] == h1[t] for t in h1), [t for t in h1 if again[t] != h1[t]])
    b.q(un); h2 = b.prints(); b.ok('undone: every row as it was', h2 == h0, [t for t in h0 if h0[t] != h2[t]])
finally: code = b.end('data rehearsal')
sys.exit(code)
