// Device (guest) saves: toggling, and the merge into an account on sign-in.
// AsyncStorage and the account save call are replaced with in-memory fakes.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const OUT = process.argv[2];
const require = createRequire(path.join(process.cwd(), 'noop.js'));
const babel = require('@babel/core');
const { code } = babel.transformFileSync('lib/guestSaves.js', { babelrc: false, configFile: false, plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')] });
const file = path.join(OUT, 'lib/guestSaves.js');
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, code);

const store = new Map();
const accountWrites = [];
let failIds = new Set();
const fakes = {
  '@react-native-async-storage/async-storage': { __esModule: true, default: {
    getItem: async (k) => (store.has(k) ? store.get(k) : null),
    setItem: async (k, v) => { store.set(k, v); },
  } },
  './saves': {
    setSaveList: async (userId, kind, id, list) => { if (failIds.has(id)) throw new Error('network'); accountWrites.push([userId, kind, id, list]); },
    resolveSavedRows: async (rows) => rows,
  },
};
const orig = Module._load;
Module._load = function (req, parent, isMain) { return fakes[req] ?? orig.call(this, req, parent, isMain); };
const G = orig(file, null, false);

let pass = 0, fail = 0; const out = [];
async function t(name, fn) { try { await fn(); pass++; out.push(['PASS', name, '']); } catch (e) { fail++; out.push(['FAIL', name, e.message.split('\n')[0]]); } }
const reset = () => { store.clear(); accountWrites.length = 0; failIds = new Set(); };

await t('save, move between lists, and remove on the device', async () => {
  reset();
  await G.setGuestSave('venue', 'v1', 'favorite');
  assert.equal(await G.getGuestSaveList('venue', 'v1'), 'favorite');
  await G.setGuestSave('venue', 'v1', 'wishlist');
  assert.equal(await G.getGuestSaveList('venue', 'v1'), 'wishlist');
  assert.equal((await G.getGuestSaves()).length, 1, 'moving lists must not duplicate');
  await G.setGuestSave('venue', 'v1', null);
  assert.equal(await G.getGuestSaveList('venue', 'v1'), null);
});
await t('list filter for the Saved tab', async () => {
  reset();
  await G.setGuestSave('venue', 'v1', 'favorite');
  await G.setGuestSave('event', 'e1', 'wishlist');
  const fav = await G.fetchGuestSavedItems(null, null, { list: 'favorite' });
  assert.deepEqual(fav, [{ venue_id: 'v1', event_id: null, pinned: false }]);
  const wish = await G.fetchGuestSavedItems(null, null, { list: 'wishlist' });
  assert.deepEqual(wish, [{ venue_id: null, event_id: 'e1', pinned: false }]);
});
await t('sign-in merge copies every save to the account, oldest first, then clears the device', async () => {
  reset();
  await G.setGuestSave('venue', 'v1', 'favorite');
  await G.setGuestSave('event', 'e1', 'wishlist');
  const n = await G.mergeGuestSaves('user-1');
  assert.equal(n, 2);
  assert.deepEqual(accountWrites, [['user-1', 'venue', 'v1', 'favorite'], ['user-1', 'event', 'e1', 'wishlist']]);
  assert.equal((await G.getGuestSaves()).length, 0);
});
await t('a save that fails to copy stays on the device for next time', async () => {
  reset();
  await G.setGuestSave('venue', 'v1', 'favorite');
  await G.setGuestSave('venue', 'v2', 'favorite');
  failIds = new Set(['v2']);
  assert.equal(await G.mergeGuestSaves('user-1'), 1);
  assert.deepEqual((await G.getGuestSaves()).map((s) => s.id), ['v2']);
});
await t('nothing to merge, or no user: no account writes', async () => {
  reset();
  assert.equal(await G.mergeGuestSaves('user-1'), 0);
  await G.setGuestSave('venue', 'v1', 'favorite');
  assert.equal(await G.mergeGuestSaves(null), 0);
  assert.equal(accountWrites.length, 0);
});
await t('corrupt storage reads as empty, never crashes', async () => {
  reset();
  store.set('purday.guestSaves.v1', '{not json');
  assert.deepEqual(await G.getGuestSaves(), []);
});

Module._load = orig;
const w = Math.max(...out.map((r) => r[1].length));
for (const [s, n, m] of out) console.log(`  ${s}  ${n.padEnd(w)}  ${m}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
