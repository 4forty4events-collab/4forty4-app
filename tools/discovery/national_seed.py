"""Every Overture place in Algeria -> JSON lines, in one read of the public release.
python national_seed.py <release> <out.jsonl>"""
import json, sys
import duckdb
con = duckdb.connect()
con.execute("install httpfs; load httpfs; set s3_region='us-west-2'; set memory_limit='1200MB'; set threads=3; set preserve_insertion_order=false;")
cur = con.execute(f"""select id, names.primary as name, basic_category, taxonomy.primary as cat, (bbox.ymin + bbox.ymax) / 2 as lat, (bbox.xmin + bbox.xmax) / 2 as lng, confidence, operating_status, websites, socials, phones,
  list_transform(sources, lambda s: struct_pack(dataset := s.dataset, license := s.license, record_id := s.record_id)) as sources
  from read_parquet('s3://overturemaps-us-west-2/release/{sys.argv[1]}/theme=places/type=place/*', hive_partitioning=1)
  where bbox.xmin between -8.7 and 12.0 and bbox.ymin between 18.9 and 37.2 and addresses[1].country = 'DZ'""")
cols = [d[0] for d in cur.description]; n = 0
with open(sys.argv[2] + '.part', 'w', encoding='utf-8') as f:
    while rows := cur.fetchmany(5000):
        for r in rows: f.write(json.dumps(dict(zip(cols, r)), ensure_ascii=False, default=str) + '\n'); n += 1
import os; os.replace(sys.argv[2] + '.part', sys.argv[2]); print(n)
