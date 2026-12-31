// Watches a two-phone session on the live database and keeps the evidence. Reads only.
//   node tools/local-supabase/watch-session.mjs [minutes=45] [--local] [--out folder]
// The server does not store that a call dropped and came back. It does store when each phone last checked in (every 15 s):
// a gap that closes while the call goes on is the evidence of a recovery, and only shows to someone watching.
// Evidence goes to ~/purday-evidence (never into this repository: it is public). One query at a time: two would lock each other out.
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), local = args.includes('--local');
const minutes = Number(args.find((a) => /^[\d.]+$/.test(a)) ?? 45), start = new Date(), stamp = start.toISOString().slice(0, 16).replace(/[:T]/g, '-');
const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : path.join(os.homedir(), 'purday-evidence', `${stamp}${local ? '-LOCAL-SIMULATION' : ''}`); fs.mkdirSync(out, { recursive: true });
const sql = fs.readFileSync(path.join(here, 'sql', 'session-sample.sql'), 'utf8').replaceAll('@SINCE@', new Date(start - 60_000).toISOString()), file = path.join(out, 'question.sql'), LOOKS = local ? 4 : 15, EVERY = local ? 1 : 5;
// One request takes many looks and brings them back together: starting a request takes up to half a minute on a slow line, longer than
// the dropouts we are after. The block writes nothing; it ends by raising its answer.
fs.writeFileSync(file, `do $w$ declare j jsonb := '[]'; begin for i in 1..${LOOKS} loop j := j || jsonb_build_array((${sql.replace(/^--.*$/gm, '').trim().replace(/;$/, '')})::jsonb); if i < ${LOOKS} then perform pg_sleep(${EVERY}); end if; end loop; raise exception 'LOOKS64 % END', replace(encode(convert_to(j::text, 'utf8'), 'base64'), E'\\n', ''); end $w$;`);
const look = () => {
  const r = local ? spawnSync('docker', ['exec', '-i', 'supabase_db_purday-local', 'psql', '-U', 'postgres', '-XAtq'], { input: fs.readFileSync(file, 'utf8'), encoding: 'utf8' })
    : spawnSync(`npx supabase db query --linked -f "${file}"`, { shell: true, encoding: 'utf8', timeout: 150_000 });
  const m = `${r.stdout}${r.stderr}`.match(/LOOKS64 ([A-Za-z0-9+/=]+) END/); if (m) return JSON.parse(Buffer.from(m[1], 'base64').toString());
  fs.appendFileSync(path.join(out, 'errors.txt'), `${new Date().toISOString()} ${String(r.stderr || r.stdout).slice(-400)}\n`); return null;
};
const phones = {}, said = {}; let looks = 0, failed = 0, last = null, clock = new Date();
const say = (k, text) => { if (said[k] === text) return; said[k] = text; const line = `${clock.toLocaleTimeString('en-GB')}  ${text}`; console.log(line); fs.appendFileSync(path.join(out, 'timeline.txt'), `${line}\n`); };
const summary = () => {
  const s = last; if (!s) return 'Nothing could be read.';
  const L = [`${local ? 'SIMULATION on this computer. Proves nothing about real phones.' : 'Live database.'} Watched from ${start.toISOString()} to ${new Date().toISOString()}, ${looks} looks, ${failed} requests failed.`,
    `Messages: ${s.messages.one_way} one way, ${s.messages.other_way} the other, ${s.messages.pairs} pair(s): ${s.messages.pairs === 1 && s.messages.one_way && s.messages.other_way ? 'BOTH WAYS' : 'not shown both ways'}. Joined an outing: ${s.joined_by_link}; organiser told: ${s.organiser_told}; missed-call notices: ${s.missed_call_notices}.`];
  for (const c of s.calls) { const p = phones[c.n] ?? {}, both = (c.phones ?? []).filter((x) => x.seconds > 0).length;
    L.push(`Call ${c.n} (${c.kind}): ${c.status}${c.why ? `, ${c.why}` : ''}; answered ${c.answered ? 'yes' : 'no'}; connected ${c.connected ? 'yes' : 'no'}; time counted for ${both}.`);
    for (const x of c.phones ?? []) { const g = p[x.who] ?? { worst: 0, back: 0 }; L.push(`  ${x.who}: ${x.seconds} s, ${x.mb} MB, camera used: ${g.camera ? 'yes' : 'no'}, longest silence seen ${g.worst} s, came back from a silence ${g.back} time(s)`); } }
  L.push(`Phones' own reports: ${s.reports.map((r) => `${r.role} ${r.device} ${r.outcome} at ${r.stage} (${r.total ?? '?'} ms, ${r.retries} retries)`).join('; ') || 'none'}.`, 'The verdict for each call is sql/call-check.sql, not this file.'); return L.join('\n'); };
console.log(`Watching for ${minutes} minutes. Evidence: ${out}`);
while (Date.now() - start < minutes * 60_000) {
  const got = look();
  if (!got) { failed += 1; say('read', 'could not read this time'); } else for (const s of got) { looks += 1; last = s; clock = new Date(s.at); say('read', 'watching'); fs.appendFileSync(path.join(out, 'samples.jsonl'), `${JSON.stringify(s)}\n`);
    say('m', `messages: ${s.messages.one_way} one way, ${s.messages.other_way} the other`); if (s.joined_by_link) say('j', `someone joined an outing (${s.joined_by_link}), organiser told ${s.organiser_told}`);
    for (const c of s.calls) { say(`c${c.n}`, `call ${c.n}: ${c.status}${c.connected ? ', a phone hears the other' : ''}${c.why ? ` (${c.why})` : ''}`);
      for (const x of c.phones ?? []) { const g = ((phones[c.n] ??= {})[x.who] ??= { worst: 0, back: 0, camera: false }); if (x.camera) g.camera = true;
        if (c.status === 'ended' || !x.seconds && x.state !== 'joined') continue; g.worst = Math.max(g.worst, x.silent_s);
        if (x.silent_s > 22) g.lost = true; else if (g.lost) { g.lost = false; g.back += 1; } // 15 s is the rhythm; more means a check-in was missed
        say(`p${c.n}${x.who}`, `call ${c.n}, ${x.who}: ${x.state}${g.lost ? `, NOT CHECKING IN` : g.back ? ', back' : ''}${x.camera ? ', camera on' : ''}`); } }
    for (const [i, r] of s.reports.entries()) say(`r${i}`, `a phone reports: ${r.role}, ${r.device}, ${r.outcome} at ${r.stage}`); }
  fs.writeFileSync(path.join(out, 'summary.txt'), summary()); await new Promise((r) => { setTimeout(r, 300); });
}
console.log(`\n${summary()}`);
