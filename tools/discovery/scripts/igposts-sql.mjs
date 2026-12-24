// Turns reviewed Instagram post picks (data/enrich/ig_posts.jsonl) into provenance rows the place
// page shows through Instagram's own embed. Each row names the account and the post's permalink.
import fs from 'node:fs';
const q = (s) => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const rows = fs.readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l));
let sql = 'begin;\n';
for (const r of rows) for (const p of r.picked) {
  const [kind, code] = p.split(':');
  sql += `insert into public.venue_attributions (venue_id, field, source, source_ref, licence, credit, retrieved_at) values (${q(r.venue)}, ${q('igpost:' + code)}, 'instagram', ${q(`https://www.instagram.com/${kind}/${code}/ (post by @${r.handle}, the business's own account)`)}, 'shown through Instagram''s own embed, credited and linked; not copied', ${q('@' + r.handle)}, ${q(r.seen)}) on conflict (venue_id, field) do nothing;\n`;
}
fs.writeFileSync(process.argv[3], sql + 'commit;\n');
console.log(rows.reduce((n, r) => n + r.picked.length, 0), 'posts');
