"""Overture Maps places inside a bounding box -> JSON lines.

python overture.py <release> <minLat> <minLng> <maxLat> <maxLng> <out.jsonl>

Reads the public GeoParquet release on S3 directly (DuckDB httpfs, bbox predicate pushdown);
nothing is downloaded beyond the row groups that intersect the box.
"""
import json
import sys

import duckdb

release, min_lat, min_lng, max_lat, max_lng, out = sys.argv[1], *map(float, sys.argv[2:6]), sys.argv[6]
con = duckdb.connect()
con.execute("install httpfs; load httpfs; set s3_region='us-west-2';")
rows = con.execute(
    f"""
    select id, names.primary as name, basic_category, taxonomy.primary as cat, taxonomy.hierarchy as hierarchy,
           (bbox.ymin + bbox.ymax) / 2 as lat, (bbox.xmin + bbox.xmax) / 2 as lng, confidence, operating_status,
           websites, socials, emails, phones, addresses[1].freeform as address,
           list_transform(sources, lambda s: struct_pack(dataset := s.dataset, license := s.license, record_id := s.record_id)) as sources
    from read_parquet('s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*', hive_partitioning=1)
    where bbox.xmin between ? and ? and bbox.ymin between ? and ?
    """,
    [min_lng, max_lng, min_lat, max_lat],
).fetchall()
cols = ["id", "name", "basic_category", "cat", "hierarchy", "lat", "lng", "confidence", "operating_status", "websites", "socials", "emails", "phones", "address", "sources"]
with open(out, "w", encoding="utf-8") as f:
    for r in rows:
        f.write(json.dumps(dict(zip(cols, r)), ensure_ascii=False, default=str) + "\n")
print(len(rows))
