// Row 13: 1:1 messages and outing chat beside groups, with the group migration applied.
import { person, close, outside, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, sleep } from './lib.mjs';
const [ava, dan, cleo] = await Promise.all([person('ava', 8081, true), person('dan', 8082), person('cleo', 8082, true)]);
const tag = Date.now().toString(36);
const openDm = async (p, who) => { await p.go('/messages'); await p.page.getByRole('button', { name: new RegExp(`^${who}`) }).first().click(); await p.page.getByRole('textbox', { name: 'Message…' }).waitFor(); };

await Promise.all([openDm(ava, 'Dan Test'), openDm(dan, 'Ava Test')]); await sleep(3500);
let t = Date.now(); await ava.say(`dm ${tag}`); ok(13, '1:1 message arrives live', await dan.sees(`dm ${tag}`, 6000), `${Date.now() - t} ms`);
t = Date.now(); await dan.say(`re ${tag}`); ok(13, 'and the reply', await ava.sees(`re ${tag}`, 6000), `${Date.now() - t} ms`);
ok(13, '1:1 still makes its own notification', Number(psql(`select count(*) from notifications where user_id='${id('dan')}' and type='message' and body='dm ${tag}'`)) === 1);
await dan.shot('13-dm-dan');

const { data, error } = await ava.client.rpc('create_group_trip', { p_title: `Outing ${tag}`, p_market: 'DZ' }); if (error) throw error;
const trip = Array.isArray(data) ? data[0] : data;
const add = await ava.client.rpc('add_trip_participant', { p_trip: trip.id, p_user: id('cleo'), p_role: 'editor' }); ok(13, 'outing invite works', !add.error, add.error?.message ?? 'ok');
ok(13, 'and still notifies', psql(`select count(*) from notifications where user_id='${id('cleo')}' and type='trip_invite' and payload->>'tripId'='${trip.id}'`) === '1');
await Promise.all([ava.go(`/outings/${trip.id}`), cleo.go(`/outings/${trip.id}`)]);
const box = (p) => p.page.getByPlaceholder('Message, or ask AI…').filter({ visible: true }).first();
await Promise.all([box(ava).waitFor(), box(cleo).waitFor()]); await sleep(3500);
t = Date.now(); await box(ava).fill(`trip ${tag}`); await ava.btn('Send').click();
ok(13, 'outing chat arrives live', await cleo.sees(`trip ${tag}`, 6000), `${Date.now() - t} ms`); await cleo.shot('13-outing-cleo');
const { data: hid } = await dan.client.from('trip_messages').select('id').eq('trip_id', trip.id); ok(13, 'someone outside the outing reads nothing', hid.length === 0);
ok('isolation', 'hosts the app tried to reach (all aborted)', true, [...outside].join(', ') || 'none');
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 5));
await close(); finish('existing messaging suite');
