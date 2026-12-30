// What is said and what is done while it is said. One line of speech, one action. The words are the
// script: they claim only what the screen shows.
import { sleep } from './lib.mjs';
const tap = (page, l) => l.filter({ visible: true }).first().click({ timeout: 8000 }).catch((e) => console.log('   could not press:', String(l), e.message.split('\n')[0]));
const type = async (page, l, text, d = 55) => { await tap(page, l); await page.keyboard.type(text, { delay: d }); };
// The catalogue is read before filming, so the video shows answers and not a first load.
export const warm = async (p, ask = 'museum') => { await p.open('search'); const b = p.getByRole('textbox').first(); await b.fill(ask); await p.getByText(/^\d+ (places|مكان|أماكن)/).first().waitFor({ timeout: 40000 }).catch(() => console.log('   no answers yet')); await sleep(2500); /* its photos too */ await b.fill(''); await sleep(1200); };
export const SCENES = [
  { id: '01-hello', kind: 'card', title: 'Purday', steps: [['Purday helps you decide where to go in Algiers, and go there together.'], ['This is a tour of the next version. Every screen is the real app, with the real places it knows.']] },
  { id: '02-discover', title: 'Start with today', tag: 'Discover', setup: async ({ real }) => { const p = await real(); await p.open(''); await tap(p, p.getByText('Got it', { exact: true })); await sleep(1200); return p; }, steps: [
    ['Discover opens on the day in front of you. You can look around without an account.'],
    ['It is half past three, so it starts with this afternoon: places whose published hours say they are open now.', (p, { glideTo }) => glideTo(p, 'This afternoon', 70)],
    ['Below that are events, outings to join, and lesser known places. Every row opens into its full list.', async (p, { glide }) => { await glide(p, 1500, 2600); await sleep(900); await glide(p, 2500, 2600); }],
    ['Radar looks at what is around you. Hidden gems are well rated places that few people have written about.', async (p, { glide }) => { await glide(p, 3500, 2600); }]] },
  { id: '03-search', title: 'Say it in your own words', tag: 'Search', setup: async ({ real }) => { const p = await real(); await warm(p, 'quiet cafe in Hydra this afternoon'); return p; }, steps: [
    ['Search takes a whole sentence, in English, French, Arabic or Darja.', (p) => type(p, p.getByRole('textbox'), 'quiet cafe in Hydra this afternoon')],
    ['It shows what it understood. Take any part away and the answer changes.', async () => { await sleep(1500); }],
    ['Nobody has recorded how quiet these cafés are. So it says it cannot check that, instead of guessing.', (p, { glide }) => glide(p, 160)],
    ['Each answer gives its reasons: the rating, whether it is open then, and how long the walk is.', (p, { glide }) => glide(p, 620, 2600)]] },
  { id: '04-programme', title: 'Two wishes, one route', tag: 'Search', setup: async ({ real }) => { const p = await real({ at: '10:00' }); await warm(p, 'museum then lunch in the Casbah'); return p; }, steps: [
    ['Ask for more than one thing, and you get a programme.', (p) => type(p, p.getByRole('textbox'), 'museum then lunch in the Casbah', 60)],
    ['It puts the stops in order, with the time you would arrive and the walk between them.', async (p, { glide }) => { await p.getByText('Open this outing', { exact: true }).first().waitFor({ timeout: 20000 }).catch(() => console.log('   no programme')); await sleep(800); await glide(p, 90, 1200); }],
    ['It checks opening hours at the minute you would get there. When hours are not known, it tells you to check.', async (p, { glide }) => { await sleep(1500); await glide(p, 230, 2000); }]] },
  { id: '05-now', title: 'Two free hours', tag: 'Right now', setup: async ({ real }) => { const p = await real(); await p.open('now'); return p; }, steps: [
    ['Already out? Right now starts from where you are standing.'],
    ['Say how long you have, and it finds a short walk where every stop is open when you arrive.', async (p) => { await sleep(700); await tap(p, p.getByText('3 h', { exact: true })); }],
    ['Change the mood, and the walk changes too.', async (p, { glide }) => { await tap(p, p.getByText('Outdoors', { exact: true })); await sleep(1500); await glide(p, 330, 1800); }],
    ['One press opens the whole route in Google Maps.', (p, { glide }) => glide(p, 520, 1600)]] },
  { id: '06-place', title: 'What we know about a place', tag: 'Place page', setup: async ({ real }) => { const p = await real({ at: '11:00' }); await p.open('p/venue/2c33cbb4-bd5a-490e-ad13-7e9c5534e992'); return p; }, steps: [
    ['This is the Bardo Museum. Its page says whether it is open, how to get there, and what other people made of it.'],
    ['Keep it for later, add it to an outing, or send it to a friend.', (p, { glide }) => glide(p, 330, 2000)],
    ['If Purday has no price for a place, there is no price on its page. Nothing here is estimated to fill a gap.', (p, { glide }) => glide(p, 980, 3200)]] },
  { id: '07-events', title: "What's on", tag: 'Events', setup: async ({ real }) => { const p = await real(); await p.open('events'); return p; }, steps: [
    ['Events have a date, a place and an organiser. What is on now comes first, then what is next.'],
    ['Exhibitions, matches, concerts and trips leave the list by themselves, at the minute they end.', (p, { glide }) => glide(p, 1000, 3000)],
    ['Trips from agencies and clubs have their own filter.', async (p, { glide }) => { await glide(p, 0, 1000); await tap(p, p.getByText('Trips', { exact: true })); await p.getByText(/Ghardaïa|Taghit|Djanet|Timimoun/).filter({ visible: true }).nth(1).waitFor({ timeout: 15000 }).catch(() => console.log('   no trips yet')); await sleep(900); await glide(p, 480, 1600); }],
    ['A trip lists what the organiser published, and names what is missing, so you know what to ask before you book.', async (p, { glide }) => { await p.evaluate(() => {}); await tap(p, p.getByText(/Ghardaïa|Taghit|Djanet|Timimoun/).filter({ visible: true })); await sleep(2600); await glide(p, 420, 2200); }]] },
  { id: '08-looks', title: 'Each event has its own look', tag: 'Example events', setup: async () => { const { looks } = await import('./local.mjs'); return looks(); }, steps: [
    ['Some events come without a picture. Purday draws one from what the event is.'],
    ['Neon belongs to a night out. A match gets a pitch, a concert gets a stage, a tasting gets a table.', async (p, { glide }) => { await glide(p, 420, 2600); await sleep(1500); await glide(p, 700, 2200); }],
    ['They are drawings, never fake photographs of a crowd that was not there.', (p, { glide }) => glide(p, 1100, 2400)]], done: async () => (await import('./local.mjs')).tidy() },
  { id: '09-feed', title: "See what's happening", tag: 'Feed', setup: async ({ real }) => { const p = await real(); await p.open('feed'); await p.evaluate(() => document.fonts.ready); const { glideTo } = await import('./stage.mjs'); await glideTo(p, 'Happening now', 20); return p; /* past the stories: they belong to real people */ }, steps: [
    ['The feed brings it together: what is on now, this week, and which outings are looking for people.'],
    ['Every post says when and where, and the price when there is a published one.', async (p, { glide }) => { await glide(p, 1000, 2600); await sleep(600); await glide(p, 1950, 2600); }]] },
  { id: '10-plan', title: 'Build a day out', tag: 'Plan an outing', setup: async ({ real }) => { const p = await real({ at: '10:00' }); await p.open('plan'); return p; }, steps: [
    ['Or let Purday lay out a day. Choose when, how long, and who is coming.', async (p, { glide }) => { await sleep(500); await glide(p, 330, 1500); await tap(p, p.getByText('Friends', { exact: true })); }],
    ['It works from real hours and real distances, and shows the plan stop by stop.', async (p) => { await tap(p, p.getByText('Plan my outing', { exact: true })); await p.getByText('Reshuffle', { exact: true }).filter({ visible: true }).waitFor({ timeout: 25000 }).catch(() => console.log('   no plan yet')); await sleep(2600); }],
    ['Not what you wanted? Reshuffle gives you another plan. When you like it, save it as an outing.', (p, { glide }) => glide(p, 520, 2800)]] },
  { id: '11-outing', title: 'Go together', tag: 'Outings · example accounts', setup: async () => { const { outing } = await import('./local.mjs'); return outing(); }, steps: [
    ['An outing is shared. Everyone sees the same plan and the same times.'],
    ['Undecided? Put places to a vote.', async (p) => { await tap(p, p.getByRole('tab', { name: 'Decide' }).or(p.getByRole('button', { name: 'Decide', exact: true }))); }],
    ['Money keeps track of who paid and who owes what. It only records. Purday never moves your money.', async (p, { glide }) => { await tap(p, p.getByRole('tab', { name: 'Money' }).or(p.getByRole('button', { name: 'Money', exact: true }))); await sleep(2500); await glide(p, 380, 1800); }]], done: async () => (await import('./local.mjs')).tidy() },
  { id: '12-chat', title: 'Talk where you plan', tag: 'Messages · example accounts', setup: async () => { const { chat } = await import('./local.mjs'); return chat(); }, steps: [
    ['Messages do more in this version. You can see when the other person is typing.', async () => (await import('./local.mjs')).other('Shall we go to the Casbah on Friday?')],
    ['Answer one message in particular, and the question stays with your answer.', async (p) => { await tap(p, p.getByText('Shall we go to the Casbah on Friday?', { exact: true })); await sleep(700); await tap(p, p.getByRole('button', { name: 'Reply', exact: true })); await sleep(500); await p.keyboard.type('Yes, Friday at ten', { delay: 45 }); await tap(p, p.getByRole('button', { name: 'Send message' })); }],
    ['Made a mistake? You have fifteen minutes to correct it, and it is marked as edited.', async (p) => { await sleep(600); await tap(p, p.getByText('Yes, Friday at ten', { exact: true })); await sleep(700); await tap(p, p.getByRole('button', { name: 'Edit', exact: true })); await sleep(300); await p.getByRole('textbox', { name: 'Message…' }).fill('Yes, Friday at eleven'); await sleep(700); await tap(p, p.getByRole('button', { name: 'Send message' })); }],
    ['And an outing can be sent as a card, so your friend can open it and join.', async (p) => { await tap(p, p.getByRole('button', { name: 'Add to the conversation' })); await sleep(800); await tap(p, p.getByRole('button', { name: /^Send an outing/ })); await sleep(1100); await tap(p, p.getByRole('button', { name: /^Friday in the Casbah/ })); await sleep(1800); }],
    ['Online status is off until both people say yes. When you were online is never written down.']], done: async () => (await import('./local.mjs')).tidy() },
  { id: '13-arabic', title: 'Arabic, French, English', tag: 'Every screen, light or dark', setup: async ({ real }) => { const p = await real({ lang: 'ar', dark: true, at: '18:30' }); await warm(p, 'مطعم سمك هذا المساء'); await p.open(''); await tap(p, p.getByText('حسنًا', { exact: true })); await sleep(1200); return p; }, steps: [
    ['The whole app reads from right to left in Arabic, and follows your light or dark setting.'],
    ['You can write your wish in Arabic too, the way you would say it.', async (p) => { await tap(p, p.getByRole('textbox').or(p.getByText('ابحث عن مكان أو فعالية'))); await sleep(900); await type(p, p.getByRole('textbox'), 'مطعم سمك هذا المساء', 70); await sleep(5000); }]] },
  { id: '14-desktop', kind: 'desktop', title: 'On a computer', tag: 'The same app, wider', setup: async ({ real }) => { const p = await real({ desktop: true }); await p.open(''); return p; }, steps: [
    ['On a computer there is room for more at once, and everything stays one press away.'],
    ['It works in the browser, and you can add it to your home screen like any other app.', async (p, { glide }) => { await glide(p, 700, 2600); await sleep(500); await glide(p, 1500, 2600); }]] },
  { id: '15-end', kind: 'card', title: 'Real places. Real hours.', steps: [['There is still a lot to collect. Only one place in five has its opening hours, and very few have published prices.'], ['Purday tells you when it does not know. That is the promise the rest is built on.'], ['Purday. Decide where to go, and go there together.']] },
];
