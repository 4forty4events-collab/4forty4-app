// The group screens, driven as four people in real browsers. Rows 1-9, 11, 12.
import { person, close, outside, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, until, sleep, accounts, root } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';

const G = 'Saturday';
// A run that stopped half way leaves its group behind, and this one would then see two.
psql(`delete from notifications where payload->>'name' = '${G}'; delete from group_chats where name = '${G}'`);
const [ava, ben, cleo, dan] = await Promise.all([person('ava', 8081, true), person('ben', 8082), person('cleo', 8081), person('dan', 8082)]);
const notes = (who, type = 'group_message') => psql(`select coalesce(string_agg(body, ' | '), '') from notifications where user_id='${id(who)}' and type='${type}' and read_at is null and payload->>'name'='${G}'`);
const roles = () => psql(`select string_agg(p.full_name||':'||m.role, ', ' order by p.full_name) from group_members m join profiles p on p.id=m.user_id where m.group_id='${gid}'`);
let gid;

// 1 + 2: create through the sheet
await ava.go('/messages'); await ava.btn('New group').click();
await ava.page.getByRole('checkbox').first().waitFor();
const offered = await ava.page.getByRole('checkbox').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
ok(2, 'the sheet offers only people ava knows (not eve, not fay)', offered.join() === 'Ben Test,Cleo Test,Dan Test', offered);
await ava.page.getByRole('textbox', { name: 'Group name' }).fill(G);
for (const n of ['Ben', 'Cleo', 'Dan']) await ava.page.getByRole('checkbox', { name: `${n} Test` }).click();
await ava.shot('01-new-group'); await ava.btn('Create group · 3 selected').click();
await until(() => { gid = psql(`select id from group_chats where name='${G}' order by created_at desc limit 1`); return gid; });
ok(1, 'group created with ava as owner', roles() === 'Ava Test:owner, Ben Test:member, Cleo Test:member, Dan Test:member', roles());
ok(1, 'the thread opens for ava', await ava.page.getByRole('textbox', { name: 'Message…' }).waitFor().then(() => true, () => false));
await Promise.all([ben, cleo, dan].map(async (p) => {
  await p.go('/notifications'); ok(1, `${p.name} is told`, await p.sees(`Ava Test added you to ${G}`));
  await p.go('/messages'); ok(1, `${p.name} has the group in the inbox`, await p.sees(G));
}));
await cleo.shot('01-inbox-cleo');

// 3: live delivery on another origin, thread open, no refresh (the fallback poll is every 30 s)
await ben.openGroup(G); await sleep(3500); ben.frames.length = 0;
for (const n of [1, 2, 3]) {
  const t = Date.now(); await ava.say(`hello ${n}`); const seen = await ben.sees(`hello ${n}`, 6000); const ms = Date.now() - t;
  ok(3, `hello ${n} appears for ben without refresh`, seen && ms < 6000, `${ms} ms`);
}
ok(3, 'it arrived by Realtime push', ben.frames.filter((f) => f.includes('postgres_changes') && f.includes(gid)).length >= 3, `${ben.frames.filter((f) => f.includes(gid)).length} frames for this group`);
await ben.shot('03-live-ben');

// 4: one refreshed notification per group, opening the thread
ok(4, 'cleo has one unread row holding the newest message', notes('cleo') === 'Ava Test: hello 3', notes('cleo'));
await cleo.go('/notifications'); await cleo.sees('Ava Test: hello 3');
ok(4, 'and sees exactly one', await cleo.page.getByText(/^Ava Test: hello/).count() === 1);
await cleo.shot('04-notifications-cleo');
await cleo.page.getByRole('tab', { name: 'Activity' }).or(cleo.btn('Activity')).first().click().catch(() => {}); await sleep(400);
ok(4, 'group rows are under Activity, like other messages', await cleo.text('Ava Test: hello 3').count() === 1);
await cleo.go('/notifications'); await cleo.text('Ava Test: hello 3').first().click();
ok(4, 'tapping it opens the thread', await cleo.sees('hello 1'));
ok(4, 'opening the thread clears it', (await until(() => notes('cleo') === '')) === true, notes('cleo') || 'no unread');

// 5: mute
await ben.info(); await ben.page.getByRole('switch').click();
await until(() => psql(`select muted from group_members where group_id='${gid}' and user_id='${id('ben')}'`) === 't');
await ben.shot('05-mute-ben'); await ben.go('/messages'); await ben.sees(G); await sleep(3000);
await ava.say('are you muted'); await cleo.sees('are you muted');
ok(5, 'muted ben gets no notification', notes('ben') === '', notes('ben') || 'none');
ok(5, 'but the message still arrives in the inbox', await ben.sees('are you muted'));

// 12: unsend
await cleo.go('/messages'); await ben.openGroup(G); await ben.say('secret plan'); await ava.sees('secret plan');
await until(() => notes('dan').includes('secret plan'));
ok(12, "dan's notification previews it first", notes('dan') === 'Ben Test: secret plan', notes('dan'));
await ben.text('secret plan').click(); await ben.text('Unsend').click();
ok(12, 'gone for the sender', await ben.gone('secret plan'));
ok(12, 'gone for ava live, thread open', await ava.gone('secret plan'));
ok(12, 'the notification preview is gone', !notes('dan').includes('secret plan'), notes('dan') || 'none');

// blocks, as the screen shows them
await dan.client.rpc('block_user', { p_user: id('ben') });
await ben.say('dan should not see this'); await ava.sees('dan should not see this'); await dan.openGroup(G); await dan.sees('hello 3');
ok('blocks', 'a blocked person is hidden in the thread, others are not', await dan.text('hello 3').count() === 1 && await dan.text('dan should not see this').count() === 0);
await dan.client.rpc('unblock_user', { p_user: id('ben') });

// 6: roles
await ava.info(); await ava.row('Ben Test').getByText('Make admin').click();
await until(() => roles().includes('Ben Test:admin')); ok(6, 'ava makes ben an admin', roles().includes('Ben Test:admin'), roles());
await ava.btn('Remove Cleo Test').click(); await until(() => !roles().includes('Cleo')); ok(6, 'ava removes cleo', !roles().includes('Cleo'), roles());
await ava.shot('06-info-ava'); await ava.page.keyboard.press('Escape');
await ben.openGroup(G); await ben.info();
await ben.btn('Remove Dan Test').first().waitFor({ timeout: 10000 }).catch(() => {}); ok(6, 'removing the owner is not offered to an admin', await ben.btn('Remove Ava Test').count() === 0 && await ben.btn('Remove Dan Test').count() === 1);
const rm = await ben.client.rpc('remove_group_member', { p_group: gid, p_user: id('ava') });
ok(6, 'and is refused by the server', rm.error?.code === '42501', `${rm.error?.code} ${rm.error?.message}`);
await ben.text('Add people').click(); await ben.btn('Cleo Test').click();
await until(() => roles().includes('Cleo')); ok(6, 'admin ben adds cleo, whom he knows', roles().includes('Cleo Test:member'), roles()); await ben.shot('06-info-ben');

// 7: hand over
await ava.openGroup(G); await ava.info(); await ava.btn('Make Cleo Test owner').click();
await ava.page.getByRole('alertdialog').getByRole('button', { name: 'Make owner' }).click();
await until(() => roles().includes('Cleo Test:owner')); ok(7, 'cleo owns it, ava is an admin', roles() === 'Ava Test:admin, Ben Test:admin, Cleo Test:owner, Dan Test:member', roles());
await cleo.openGroup(G); await cleo.info(); await cleo.btn('Make Ava Test owner').first().waitFor({ timeout: 10000 }).catch(() => {}); ok(7, 'cleo now has the owner controls', await cleo.btn('Make Ava Test owner').count() === 1); await cleo.shot('07-owner-cleo');

// 8: the owner deletes her account
await cleo.go('/settings'); await cleo.text('Delete account').click(); await cleo.btn('Delete everything').click();
ok(8, 'cleo deletes her account from Settings', (await until(() => psql(`select count(*) from auth.users where id='${id('cleo')}'`) === '0', 15000)) === true);
const r8 = roles(); ok(8, 'the group survives with one owner, a former admin', (r8.match(/:owner/g) ?? []).length === 1 && /(Ava|Ben) Test:owner/.test(r8) && !r8.includes('Cleo'), r8);
delete accounts.cleo; fs.writeFileSync(path.join(root, '.accounts.json'), JSON.stringify(accounts, null, 1)); // the next seed recreates her

// 9: removal while the thread is open
await dan.openGroup(G); await dan.sees('hello 3'); await sleep(3000);
await ava.openGroup(G); await ava.info(); await ava.btn('Remove Dan Test').click(); await until(() => !roles().includes('Dan'));
ok(9, 'dan is removed and his group notifications are gone', !roles().includes('Dan') && psql(`select count(*) from notifications where user_id='${id('dan')}' and payload->>'groupId'='${gid}'`) === '0', roles());
await ava.page.keyboard.press('Escape'); await ava.say('dan has left'); await ben.sees('dan has left');
ok(9, 'nothing new reaches his open thread', !(await dan.sees('dan has left', 2500)));
const t9 = Date.now(); const cleared = await dan.gone('hello 3', 40000);
ok(9, 'his open thread empties', cleared && Date.now() - t9 < 15000, `${Math.round((Date.now() - t9) / 1000)} s after removal`); await dan.shot('09-removed-dan');
ok(9, 'and says the group is gone', await dan.sees("This group no longer exists, or you've left it.", 3000));
await dan.go('/messages'); await dan.sees('Ava Test'); { const t9 = Date.now(); while (await dan.text(G).count() && Date.now() - t9 < 3000) await sleep(100); ok(9, 'the group is out of his inbox', await dan.text(G).count() === 0, `${Date.now() - t9} ms after the inbox showed`); }

// 11: rate limit, as displayed
const sent = Number(psql(`select count(*) from group_messages where sender_id='${id('ava')}' and created_at > now() - interval '1 minute'`));
for (let i = sent; i < 30; i += 1) { const { error } = await ava.client.from('group_messages').insert({ group_id: gid, sender_id: id('ava'), body: `burst ${i}` }); if (error) throw error; }
await ava.say('one too many'); const shown = await ava.page.getByText(/sending messages too fast/i).first().textContent({ timeout: 6000 }).catch(() => null);
ok(11, 'message 31 is refused and the reason shown', !!shown && psql(`select count(*) from group_messages where body='one too many'`) === '0', shown);
ok(11, 'the draft is kept', await ava.page.getByRole('textbox', { name: 'Message…' }).inputValue() === 'one too many'); await ava.shot('11-rate-limit');

ok('isolation', 'no request left this machine except aborted ones', true, [...outside].join(', ') || 'none attempted');
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 5));
await close(); finish('group screens suite');
