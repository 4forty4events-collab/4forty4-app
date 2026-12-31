// Secret scan for the web build: run before every deploy; exits 1 (block) on a hit.
// Prints only variable names and counts, never a value.
//   - every non-EXPO_PUBLIC_ value in .env must be absent from the build
//   - every embedded Supabase JWT must have role "anon"
//   - common key formats (private keys, OpenRouter/Anthropic/AWS/Google/GitHub, Supabase secret keys)
//   - no secret-bearing files (.env*, google-services.json, *.map, *.pem, *.p8, keystores)
// Usage: node scripts/web/secret-scan.mjs [distDir=dist]
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } })(dist);

const env = fs.existsSync('.env') ? Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/)
  .filter((l) => /^[A-Z0-9_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^"|"$/g, '')]; })) : {};
const privateVars = Object.entries(env).filter(([k, v]) => !k.startsWith('EXPO_PUBLIC_') && v.length >= 8);
const patterns = {
  'private key': /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  'OpenRouter key': /sk-or-v1-[0-9a-f]{20,}/,
  'Anthropic key': /sk-ant-[A-Za-z0-9_-]{20,}/,
  'AWS key id': /AKIA[0-9A-Z]{16}/,
  'Google API key': /AIza[0-9A-Za-z_-]{35}/,
  'Supabase secret key': /sb_secret_[A-Za-z0-9_-]{10,}/,
  'GitHub token': /gh[pousr]_[A-Za-z0-9]{30,}/,
};
const findings = [];
// Compressed scripts (pack-scripts.mjs) cannot be read: scanning them would find nothing and say CLEAN.
if (fs.existsSync(path.join(dist, '_headers')) && fs.readFileSync(path.join(dist, '_headers'), 'utf8').includes('pack-scripts.mjs')) findings.push('already packed: build again, then scan');
const roles = {};
for (const f of files) {
  const rel = path.relative(dist, f);
  if (/(^|[\\/])(\.env[^\\/]*|google-services\.json|GoogleService-Info\.plist|[^\\/]*\.(map|pem|p8|p12|jks|keystore))$/.test(rel)) findings.push(`${rel}: forbidden file`);
  const t = fs.readFileSync(f).toString('latin1');
  for (const [k, v] of privateVars) if (t.includes(v)) findings.push(`${rel}: contains the value of ${k}`);
  for (const [name, re] of Object.entries(patterns)) if (re.test(t)) findings.push(`${rel}: ${name} pattern`);
  for (const m of t.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g)) {
    let role = 'unparseable';
    try { role = JSON.parse(Buffer.from(m[0].split('.')[1], 'base64url').toString()).role ?? 'none'; } catch { /* keep */ }
    roles[role] = (roles[role] ?? 0) + 1;
    if (role !== 'anon') findings.push(`${rel}: JWT with role "${role}"`);
  }
}
console.log(`secret-scan: ${files.length} files; ${privateVars.length} private .env vars checked (${privateVars.map(([k]) => k).join(', ') || 'none'}); JWTs by role ${JSON.stringify(roles)}`);
if (findings.length) { console.error(`SCAN FAILED: deploy blocked\n${findings.join('\n')}`); process.exit(1); }
console.log('SCAN CLEAN');
