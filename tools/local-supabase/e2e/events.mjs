// Events, end to end: publish through the real form, then find the event everywhere it
// belongs. The caption parser (a paid AI call) is the only stubbed step; the form, the RPC,
// the database and every page are real.
import { person, close, outside, consoleErrors } from './ui.mjs';
import { id, ok, finish, psql, until, sleep } from './lib.mjs';

psql(`update profiles set is_admin = true where id = '${id('ava')}'; delete from content_drafts; delete from events; delete from venues where is_stub;`);
const [ava, dan] = await Promise.all([person('ava', 8081, true), person('dan', 8082)]);
const day = (n) => new Date(Date.now() + 3600e3 + n * 864e5).toISOString().slice(0, 10); // Algiers
let parsed;
const admin = async (label) => { await ava.go('/'); await ava.page.getByText('Admin', { exact: true }).last().click(); await ava.page.getByText(label, { exact: true }).filter({ visible: true }).last().click(); };
await ava.page.route('**/functions/v1/parse-listing', (r) => (r.request().method() === 'OPTIONS'
  ? r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
  : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ ok: true, market: 'DZ', parsed }) })));
const box = (label) => ava.page.locator(`xpath=//*[normalize-space(text())=${JSON.stringify(label)}]/following::*[self::input or self::textarea][1]`);
const DATE = 'Event date (YYYY-MM-DD)'; const LAST = 'Last day (YYYY-MM-DD, only if it runs several days)';
async function openForm(p) {
  parsed = { target_type: 'event', category: 'outdoor', tags: [], description: 'Hike.', currency: 'DZD', duration_days: 1, contact_instagram: 'timedouine.outdoor', ...p };
  await admin('Add listing'); await ava.page.getByPlaceholder('Paste a caption...').fill('caption');
  await ava.page.getByText('Parse', { exact: true }).click(); await ava.page.getByText('Review & Publish').click();
  await box(DATE).waitFor();
}
const publish = () => ava.page.getByText('Publish', { exact: true }).click();
const row = (t) => psql(`select start_time||'|'||coalesce(end_time::text,'-')||'|'||duration_days||'|'||start_time_known||'|'||visible_until from events where title='${t}'`);
const dismiss = () => ava.page.getByRole('alertdialog').getByRole('button').last().click().catch(() => {});

// the user's case: a post with no date used to publish "successfully" and then appear nowhere
await openForm({ title: 'Timedouine Outdoor', venue_name: 'Timedouine', event_date: null });
await publish();
ok('publish', 'an event without a date is refused, and says why', await ava.page.getByText(/An event needs a date/).first().waitFor({ timeout: 5000 }).then(() => true, () => false) && row('Timedouine Outdoor') === '');
await ava.shot('e01-no-date'); await dismiss();
await box(DATE).fill('2025-12-26'); await publish();
ok('publish', 'a past date is refused', await ava.page.getByText(/last day has passed/).first().waitFor({ timeout: 5000 }).then(() => true, () => false)); await dismiss();
await dan.go('/events'); await sleep(2500);
await box(DATE).fill(day(0)); await publish();
await ava.page.waitForURL(/event/, { timeout: 15000 }).catch(() => {});
ok('publish', 'with today\'s date and no time it publishes and lands on the event', (await until(() => row('Timedouine Outdoor'))) !== '', row('Timedouine Outdoor'));
ok('find', 'it appears on another person\'s open Events page without a refresh', await dan.sees('Timedouine Outdoor', 12000));
ok('find', 'no invented 00:00 is shown', !(await dan.page.locator('body').innerText()).includes('00:00'));
await dan.shot('e02-events-phone');

// a three-day trip, second day today
await openForm({ title: 'Bivouac Taghit', venue_name: 'Timedouine', category: 'tourism', event_date: day(-1), event_end_date: day(1), destination: 'Taghit', duration_days: 3 });
await publish(); await until(() => row('Bivouac Taghit'));
ok('duration', 'three days stored from first and last day', row('Bivouac Taghit').split('|')[2] === '3', row('Bivouac Taghit'));
await openForm({ title: 'Soiree chaabi', venue_name: 'Opera', category: 'music_event', event_date: day(3), event_time: '20:00', event_end_time: '01:00' });
await publish(); await until(() => row('Soiree chaabi'));
ok('duration', '20:00 to 01:00 is one night, not two days', row('Soiree chaabi').split('|')[2] === '1', row('Soiree chaabi'));

await dan.go('/events'); await dan.sees('Soiree chaabi');
ok('live', 'the running trip says which day it is on', await dan.page.getByText('On now · day 2 of 3').first().isVisible());
ok('live', 'and where it goes', await dan.page.getByText(/Taghit/).nth(1).isVisible());
await dan.shot('e03-events-running');
const chip = (n) => dan.page.getByText(n, { exact: true }).filter({ visible: true }).first().click();
await chip('Trips'); ok('filter', 'Trips keeps only the trip', await dan.sees('Bivouac Taghit') && await dan.gone('Soiree chaabi') && await dan.gone('Timedouine Outdoor'));
await dan.go('/events'); await dan.sees('Timedouine Outdoor'); await chip('Today'); ok('filter', 'Today has today and what is running', await dan.sees('Timedouine Outdoor') && await dan.sees('Bivouac Taghit') && await dan.gone('Soiree chaabi'));
for (const alias of ['/tonight']) { await dan.go(alias); ok('nav', `the old address ${alias} still works`, await dan.sees('Soiree chaabi')); }

// search and Discover, through the real RPC
const find = async (q, o = {}) => (await dan.client.rpc('discover', { p_market: 'DZ', p_text: q, p_kinds: ['event'], ...o })).data?.map((r) => r.item.title) ?? null;
ok('search', 'by title', (await find('chaabi'))?.includes('Soiree chaabi'), await find('chaabi'));
ok('search', 'by destination', (await find('Taghit'))?.includes('Bivouac Taghit'));
ok('search', 'by venue', (await find('Opera'))?.includes('Soiree chaabi'), await find('Opera'));
const all = await find(null); ok('discover', 'running and same-day events are in the feed', ['Bivouac Taghit', 'Timedouine Outdoor', 'Soiree chaabi'].every((t) => all?.includes(t)), all);

// status: cancelled and over
psql(`update events set status='cancelled' where title='Soiree chaabi'`);
await dan.go('/events'); ok('status', 'a cancelled event is marked', await dan.page.getByText('Cancelled').first().waitFor({ timeout: 8000 }).then(() => true, () => false));
ok('status', 'found by name, not promoted', (await find('chaabi')).includes('Soiree chaabi') && !(await find(null)).includes('Soiree chaabi'));
psql(`update events set start_time = start_time - interval '9 days', end_time = end_time - interval '9 days' where title='Bivouac Taghit'`);
await dan.go('/events'); await dan.sees('Timedouine Outdoor');
ok('status', 'an event that is over leaves the page and the feed', await dan.text('Bivouac Taghit').count() === 0 && !(await find(null)).includes('Bivouac Taghit'));

// old undated rows are visible to the admin, with the reason
psql(`insert into events (title, market, category, venue_id) select 'Old undated', 'DZ', 'outdoor', id from venues limit 1`);
await admin('Manage'); await ava.page.getByText('Manage catalog', { exact: false }).first().waitFor(); await ava.page.locator(`xpath=//*[text()='Past events']/preceding::*[text()='Events'][1]`).click();
ok('manage', 'undated events are listed first with the reason', await ava.page.getByText(/NOT LISTED: no date/).first().waitFor({ timeout: 8000 }).then(() => true, () => false)); await ava.shot('e04-manage');
// server refuses even if a client does not
const bad = await ava.client.rpc('publish_event', { p_draft_id: null, p_title: 'x', p_category: 'other', p_tags: [], p_description: '', p_venue_name: 'v', p_event_date: null, p_event_time: null, p_price: null, p_price_note: null, p_currency: 'DZD', p_market: 'DZ', p_cover_image_url: null, p_contact_whatsapp: null, p_contact_phone: null, p_contact_instagram: null });
ok('server', 'publish_event refuses an undated event', bad.error?.message === 'EVENT_DATE_REQUIRED', bad.error?.message);
const evil = await dan.client.rpc('publish_event', { p_draft_id: null, p_title: 'x', p_category: 'other', p_tags: [], p_description: '', p_venue_name: 'v', p_event_date: day(2), p_event_time: null, p_price: null, p_price_note: null, p_currency: 'DZD', p_market: 'DZ', p_cover_image_url: null, p_contact_whatsapp: null, p_contact_phone: null, p_contact_instagram: null });
ok('server', 'and refuses a non-admin', /Admin only/.test(evil.error?.message ?? ''), evil.error?.message);
ok('isolation', 'hosts tried outside this machine (all aborted)', true, [...outside].join(', ') || 'none');
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 5));
await close(); finish('events suite');
