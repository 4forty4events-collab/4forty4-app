// The harvest function needs the lib/events files below beside it to deploy.
// `node scripts/sync-harvest.mjs` copies them; the test suite fails if they ever differ.
import fs from 'node:fs';
export const FILES = ['jsonld.js', 'listing.js', 'harvest.js', 'places.js', 'feeds.js', 'quality.js', 'reader.js', 'schedule.js', 'facts.js', 'describe.js', 'post.js', 'posts.js'];
const to = 'supabase/functions/harvest-events/lib/';
export const stale = () => FILES.filter((f) => !fs.existsSync(to + f) || fs.readFileSync(to + f, 'utf8') !== fs.readFileSync(`lib/events/${f}`, 'utf8'));
if (process.argv[1]?.endsWith('sync-harvest.mjs')) { fs.mkdirSync(to, { recursive: true }); for (const f of FILES) fs.copyFileSync(`lib/events/${f}`, to + f); console.log('synced'); }
