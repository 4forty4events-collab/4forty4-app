import React, { useMemo, useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, Pressable, ScrollView, StyleSheet, TextInput, Linking, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { addOrganiser, editFind, getFinderSettings, listFinds, listOrganisers, listScans, publishFinds, refreshEvents, scanOrganisers, setFindState, setFinderSettings, setOrganiserStatus } from '../lib/organisers/organisersRepository';
import { problem, reason } from '../lib/organisers/adminWords';
import { AppText, colors, radius, space, useLayout } from '../lib/theme';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { Icon } from '../components/ui/Icon';
import { Spinner } from '../components/ui/Spinner';

// Admin: scan organisers' own pages, look over what was found, publish the good ones.
// Nothing here publishes by itself. (Admin tools are in English, like the rest of them.)
const BATCH = 4;
const WHY = {
  no_time: 'No start time stated', date_only_on_list: 'Date only on the list page, not on its own page', not_opened: 'Own page not opened yet', detail_unreachable: 'Own page did not load',
  destination_unclear: 'Destination not clear', town_unclear: 'Town not clear', year_from_weekday: 'Page gives no year: worked out from the weekday', possible_duplicate: 'Same hall and hour as another find: maybe the same event', trade: 'Looks like a trade show, not a day out', long_run: 'Runs for weeks: probably film screenings', same_as_published: 'Already published from another page', same_as_found: 'Same event found on another page',
};
const AUDIENCE = { trade: 'a trade show', academic: 'an academic or professional meeting', programme: "a month's programme, not one event", film: 'a cinema film', online: 'online only', abroad: 'outside Algeria' };
const RESULT = { published: 'published', updated: 'updated', already: 'already published', over: 'already over', cancelled: 'cancelled by the source', postponed: 'postponed by the source', rejected: 'rejected earlier', needs_reason: 'not published: a reason is needed' };
const why = (n) => { const [k, v] = n.split(/:(.*)/); return k === 'date_conflict' ? `List says ${v.split('/')[0]}, its own page says ${v.split('/')[1]}` : k === 'time_conflict' ? `Page gives two start times (${v.replace('/', ' and ')})` : k === 'moved_from' ? `Date changed from ${v}` : k === 'status' ? `Source now says: ${v.split('/')[1]}` : WHY[k] ?? n; };
const needsReason = (f) => (f.problems ?? []).length > 0 || f.level === 'low'; // the database asks for one too
const flagged = (f) => needsReason(f) || f.verdict === 'conflict' || f.notes.some((n) => !['no_time'].includes(n)) || (f.evidence === 'listing') || ['cancelled', 'postponed'].includes(f.event_status);
const VIEWS = [
  { key: 'ready', label: 'Ready', match: (f) => ['new', 'updated'].includes(f.verdict) && !f.audience && !flagged(f) }, { key: 'check', label: 'Needs a look', match: (f) => f.verdict !== 'duplicate' && !f.audience && flagged(f) }, { key: 'other', label: 'Not for everyone', match: (f) => f.verdict !== 'duplicate' && !!f.audience },
  { key: 'updated', label: 'Changed', match: (f) => f.verdict === 'updated' }, { key: 'duplicate', label: 'Duplicates', match: (f) => f.verdict === 'duplicate' }, { key: 'rejected', label: 'Rejected' }, { key: 'published', label: 'Published' },
];
const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const failed = (e) => (e?.message === 'admin_only' ? 'Admins only.' : 'That did not work. Check your connection and try again.');

function Tick({ on, label, onPress }) { return <Pressable onPress={onPress} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={label} style={styles.tick}><View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check" size={16} color={colors.onAccent} /> : null}</View></Pressable>; }

function Find({ f, on, toggle, onSave }) {
  const [edit, setEdit] = useState(null); const [more, setMore] = useState(false); const proof = !!f.words || Object.keys(f.quotes ?? {}).length > 0; const locked = f.state !== 'pending';
  const facts = [day(f.start_date) + (f.end_date ? ` to ${day(f.end_date)}` : ''), f.start_time, f.destination ?? f.city, f.price != null ? (Number(f.price) === 0 ? 'Free' : `${Number(f.price).toLocaleString('en-GB')} ${f.currency ?? ''}`) : null, f.category.replace('_', ' ')].filter(Boolean).join(' · ');
  const save = async () => { const p = { title: edit.title.trim(), start_time: /^\d\d:\d\d$/.test(edit.start_time) ? edit.start_time : null, destination: edit.destination.trim() || null, city: edit.city.trim() || null }; if (p.title.length < 3) return; await onSave(f.id, p); setEdit(null); };
  return (
    <View style={styles.row}>
      {locked ? null : <Tick on={on} label={`Select ${f.title}`} onPress={toggle} />}
      <View style={styles.text}>
        {edit ? <View style={{ gap: space.sm }}>
          {[['title', 'Title'], ['start_time', 'Start time (HH:MM), empty if unknown'], ['destination', 'Destination'], ['city', 'Town']].map(([k, l]) => <TextInput key={k} value={edit[k]} onChangeText={(v) => setEdit({ ...edit, [k]: v })} accessibilityLabel={l} placeholder={l} placeholderTextColor={colors.textMute} style={styles.input} />)}
          <View style={styles.line}><Button full={false} label="Save" onPress={save} /><Button full={false} variant="ghost" label="Cancel" onPress={() => setEdit(null)} /></View>
        </View> : <>
          <AppText variant="bodySemi">{f.title}</AppText>
          <AppText variant="meta" color={colors.textLo}>{facts}</AppText>
          <AppText variant="meta" color={colors.textLo}>{f.organiser?.name}{f.host_name ? `, for ${f.host_name}` : ''} · {f.evidence === 'structured' ? 'dates stated in page data' : f.evidence === 'post' ? "from the organiser's own post" : f.evidence === 'page' ? 'date confirmed on its own page' : 'date from a list page'}</AppText>
          {f.event && f.verdict === 'updated' ? <AppText variant="meta" color={colors.textLo}>Now on Purday: {f.event.title}, {day(f.event.start_time.slice(0, 10))}, {f.event.status}</AppText> : null}
          {f.event_status !== 'scheduled' ? <AppText variant="meta" color={colors.danger}>Source says {f.event_status.replace('_', ' ')}</AppText> : null}
          {f.audience ? <AppText variant="meta" color={colors.textHi}>Looks like {AUDIENCE[f.audience] ?? f.audience}.</AppText> : null}
          {(f.problems ?? []).length ? <AppText variant="meta" color={colors.danger}>{f.problems.map(problem).join('. ')}.</AppText> : null}
          {f.notes.filter((n) => !(f.problems ?? []).includes(n)).length ? <AppText variant="meta" color={colors.textHi}>{f.notes.filter((n) => !(f.problems ?? []).includes(n)).map(why).join('. ')}.</AppText> : null}
          {(f.corrections ?? []).length ? <AppText variant="meta" color={colors.textLo}>Corrected from its page: {f.corrections.map((c) => (typeof c === 'string' ? c : `${c.field ?? c.f ?? ''} ${c.from ?? c.was ?? ''} → ${c.to ?? c.now ?? ''}`)).join('; ')}.</AppText> : null}
          {more ? <View style={styles.proof}>
            {Object.entries(f.quotes ?? {}).map(([k, v]) => <AppText key={k} variant="meta" color={colors.textLo}>{k.replace('_', ' ')}: “{String(v)}”</AppText>)}
            {f.words ? <AppText variant="meta" color={colors.textLo}>{f.words}</AppText> : null}
            {f.trip && Object.keys(f.trip).length ? <AppText variant="meta" color={colors.textLo}>{Object.entries(f.trip).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${Array.isArray(v) ? v.join(', ') : v}`).join(' · ')}</AppText> : null}
          </View> : null}
          <View style={styles.line}><Pressable accessibilityRole="link" onPress={() => Linking.openURL(f.source_url)} style={styles.link}><AppText variant="label" color={colors.accent2}>Open source page</AppText></Pressable>{proof ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={styles.link}><AppText variant="label" color={colors.accent2}>{more ? 'Hide the original words' : 'Show the original words'}</AppText></Pressable> : null}{locked ? null : <Pressable accessibilityRole="button" onPress={() => setEdit({ title: f.title, start_time: f.start_time ?? '', destination: f.destination ?? '', city: f.city ?? '' })} style={styles.link}><AppText variant="label" color={colors.accent2}>Edit</AppText></Pressable>}</View>
        </>}
      </View>
    </View>
  );
}

export default function FindEventsScreen({ navigation }) {
  const { market } = useMarket(); const { profile } = useSession(); const { gutter } = useLayout(); const qc = useQueryClient(); const admin = !!profile?.is_admin;
  const [tab, setTab] = useState('review'); const [view, setView] = useState('ready'); const [picked, setPicked] = useState(() => new Set()); const [orgs, setOrgs] = useState(() => new Set());
  const [because, setBecause] = useState(''); const [text, setText] = useState(''); const [busy, setBusy] = useState(null); const [note, setNote] = useState(null); const [adding, setAdding] = useState(null);
  const state = ['rejected', 'published'].includes(view) ? view : 'pending';
  const finds = useQuery({ queryKey: ['finds', market, state], queryFn: () => listFinds({ market, state }), enabled: admin && !!market });
  const dir = useQuery({ queryKey: ['organisersAdmin', market, text], queryFn: () => listOrganisers({ market, text, admin: true }), enabled: admin && !!market && tab === 'scan' });
  const auto = useQuery({ queryKey: ['finderSettings'], queryFn: getFinderSettings, enabled: admin && tab === 'scan' });
  const flipAuto = (k) => run('auto', async () => { await setFinderSettings({ [k]: !auto.data[k] }); await qc.invalidateQueries({ queryKey: ['finderSettings'] }); return 'Saved.'; });
  const scans = useQuery({ queryKey: ['scans'], queryFn: listScans, enabled: admin && tab === 'history' });
  const all = finds.data ?? []; const shown = useMemo(() => { const m = VIEWS.find((v) => v.key === view)?.match; return m ? all.filter(m) : all; }, [all, view]);
  const reload = () => Promise.all([qc.invalidateQueries({ queryKey: ['finds'] }), qc.invalidateQueries({ queryKey: ['organisersAdmin'] }), qc.invalidateQueries({ queryKey: ['scans'] })]);
  const run = async (what, fn) => { setBusy(what); setNote(null); try { setNote(await fn()); } catch (e) { setNote(failed(e)); } finally { setBusy(null); reload(); } };
  const flip = (set, id) => (s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; };

  // Scanned in small batches so progress is real: each number is a batch that has come back.
  const scan = () => run('scan', async () => {
    const ids = [...orgs]; const sum = { new: 0, updated: 0, duplicate: 0, conflict: 0 }; const bad = [];
    for (let i = 0; i < ids.length; i += BATCH) { setNote(`Scanned ${i} of ${ids.length}`); const r = await scanOrganisers(ids.slice(i, i + BATCH)); for (const k of Object.keys(sum)) sum[k] += r.counts[k] ?? 0; bad.push(...r.failures); }
    setOrgs(new Set()); if (sum.new + sum.updated + sum.conflict) { setTab('review'); setView('ready'); }
    return `${ids.length} scanned: ${sum.new} new, ${sum.updated} changed, ${sum.duplicate} already known, ${sum.conflict} with conflicting details.${bad.length ? ` Not read: ${bad.map((b) => `${b.name} (${reason(b.reason)})`).join('; ')}.` : ''}`;
  });
  const refresh = () => run('refresh', async () => { const r = await refreshEvents(); if (r.counts.updated) { setTab('review'); setView('updated'); } return `${r.counts.verified} confirmed, ${r.counts.updated} changed.${r.failures.length ? ` Check: ${r.failures.map((b) => `${b.name} (${reason(b.reason)})`).join('; ')}.` : ''}`; });
  const chosen = shown.filter((f) => picked.has(f.id));
  const publish = () => run('publish', async () => { const r = await publishFinds(chosen.map((f) => f.id), because.trim() || null); setBecause(''); setPicked(new Set()); qc.invalidateQueries({ queryKey: ['organiser'] }); const n = {}; r.forEach((x) => { n[x.result] = (n[x.result] ?? 0) + 1; }); return Object.entries(n).map(([k, v]) => `${v} ${RESULT[k] ?? k}`).join(', ') + '.'; });
  const askPublish = () => { if (chosen.some(needsReason) && because.trim().length < 5) { setNote('Some of these have a problem. Say why they are right before publishing: it is kept with the decision.'); return; } const risky = chosen.filter(flagged).length; Alert.alert(`Publish ${chosen.length} to Purday?`, `Everyone will see ${chosen.length === 1 ? 'it' : 'them'}.${risky ? ` ${risky} still ${risky === 1 ? 'has' : 'have'} something to check.` : ''}`, [{ text: 'Cancel', style: 'cancel' }, { text: 'Publish', onPress: publish }]); };
  const move = (to) => run('move', async () => { await setFindState(chosen.map((f) => f.id), to); setPicked(new Set()); return to === 'rejected' ? `${chosen.length} rejected. A new scan will not bring them back.` : `${chosen.length} back in the queue.`; });
  const add = () => run('add', async () => { const url = adding.url.trim(); if (adding.name.trim().length < 2 || !/^https?:\/\/[^/]+\./.test(url)) return 'Give a name and a full web address (https://...).'; try { const id = await addOrganiser({ market, name: adding.name.trim(), kind: 'other', website: url, scan_urls: [url], sources: ['admin'] }); setOrgs(new Set([id])); setAdding(null); return 'Added and selected. Press Scan.'; } catch (e) { if (e.code === '23505') return 'That website is already in the directory.'; throw e; } });

  if (!admin) return <SafeAreaView style={styles.page}><ScreenHeader title="Find events" onBack={() => navigation.navigate('Main')} /><AppText variant="body" color={colors.textLo} style={{ padding: gutter }}>This page is for admins.</AppText></SafeAreaView>;
  const pad = { paddingHorizontal: gutter }; const rows = dir.data?.rows ?? [];
  const q = tab === 'review' ? finds : tab === 'scan' ? dir : scans;
  const list = tab === 'review' ? shown : tab === 'scan' ? rows : scans.data ?? [];
  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Find events" onBack={() => leave(navigation)} />
      <View style={[pad, { gap: space.sm }]}>
        <SegmentedTabs tabs={[{ id: 'scan', label: 'Scan' }, { id: 'review', label: 'Review' }, { id: 'history', label: 'History' }]} value={tab} onChange={setTab} />
        {note ? <View style={styles.note} accessibilityLiveRegion="polite"><AppText variant="body">{note}</AppText></View> : null}
      </View>
      <FlatList data={list} keyExtractor={(x) => x.id} extraData={[picked, orgs]} contentContainerStyle={[pad, styles.list]} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={tab === 'review' ? (
          <View style={styles.head}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>{VIEWS.map((v) => <Chip key={v.key} label={v.match && state === 'pending' ? `${v.label} (${all.filter(v.match).length})` : v.label} selected={view === v.key} onPress={() => { setView(v.key); setPicked(new Set()); }} />)}</ScrollView>
            {state !== 'published' && shown.length ? <View style={styles.line}><Button full={false} variant="secondary" label={chosen.length === shown.length ? 'Select none' : `Select all ${shown.length}`} onPress={() => setPicked(chosen.length === shown.length ? new Set() : new Set(shown.map((f) => f.id)))} /></View> : null}
          </View>
        ) : tab === 'scan' ? (
          <View style={styles.head}>
            <AppText variant="body" color={colors.textLo}>Reads each organiser's own public pages. Instagram and Facebook posts are in Agencies.</AppText>
            <TextInput value={text} onChangeText={setText} placeholder="Find an organiser" accessibilityLabel="Find an organiser" placeholderTextColor={colors.textMute} style={styles.input} />
            {adding ? <View style={{ gap: space.sm }}>{[['name', 'Name'], ['url', 'Page with their dates (https://...)']].map(([k, l]) => <TextInput key={k} value={adding[k]} onChangeText={(v) => setAdding({ ...adding, [k]: v })} placeholder={l} accessibilityLabel={l} autoCapitalize="none" placeholderTextColor={colors.textMute} style={styles.input} />)}<View style={styles.line}><Button full={false} label="Add organiser" loading={busy === 'add'} onPress={add} /><Button full={false} variant="ghost" label="Cancel" onPress={() => setAdding(null)} /></View></View> : null}
            <View style={styles.line}>
              <Button full={false} label={orgs.size ? `Scan ${orgs.size}` : 'Scan'} disabled={!orgs.size || !!busy} loading={busy === 'scan'} onPress={scan} />
              <Button full={false} variant="secondary" label="Select shown" onPress={() => setOrgs(new Set(rows.filter((o) => o.website).slice(0, 24).map((o) => o.id)))} />
              <Button full={false} variant="secondary" label="Recheck published events" disabled={!!busy} loading={busy === 'refresh'} onPress={refresh} />
              <Button full={false} variant="ghost" label="Agencies and their posts" onPress={() => navigation.navigate('Agencies')} />
              {adding ? null : <Button full={false} variant="ghost" label="Add an organiser" onPress={() => setAdding({ name: '', url: '' })} />}
            </View>
            {auto.data ? <View style={styles.note}>
              <View style={styles.line}><Tick on={auto.data.enabled} label="Check organisers automatically" onPress={() => flipAuto('enabled')} /><View style={styles.text}><AppText variant="bodySemi">Check organisers automatically</AppText><AppText variant="meta" color={colors.textLo}>A few sites every 20 minutes, each at most once a day. Finds wait here for you.</AppText></View></View>
              {auto.data.enabled ? <View style={styles.line}><Tick on={auto.data.auto_publish} label="Publish certain finds without review" onPress={() => flipAuto('auto_publish')} /><View style={styles.text}><AppText variant="bodySemi">Publish certain finds without review</AppText><AppText variant="meta" color={colors.textLo}>Only when the event's own page states the date and nothing is unclear.</AppText></View></View> : null}
            </View> : null}
            {dir.data ? <AppText variant="meta" color={colors.textLo}>{dir.data.total} in the directory{dir.data.total > rows.length ? `, showing ${rows.length}. Search to find others.` : ''}</AppText> : null}
          </View>
        ) : null}
        renderItem={({ item: x }) => (tab === 'review' ? <Find f={x} on={picked.has(x.id)} toggle={() => setPicked(flip(picked, x.id))} onSave={async (id, p) => { await run('save', async () => { await editFind(id, p); return 'Saved.'; }); }} />
          : tab === 'scan' ? (
            <View style={styles.row}>
              {x.website ? <Tick on={orgs.has(x.id)} label={`Select ${x.name}`} onPress={() => setOrgs(flip(orgs, x.id))} /> : <View style={styles.tick} />}
              <View style={styles.text}><AppText variant="bodySemi">{x.name}</AppText><AppText variant="meta" color={colors.textLo}>{[x.kind.replace('_', ' '), x.city, x.website ? x.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : 'no website'].filter(Boolean).join(' · ')}</AppText>
                <AppText variant="meta" color={colors.textLo}>{x.lastCheckedAt ? `Last scan ${new Date(x.lastCheckedAt).toLocaleDateString('en-GB')}: ${/found$/.test(x.lastResult ?? '') ? x.lastResult : reason(x.lastResult)}` : 'Never scanned'}</AppText></View>
              {x.status === 'unverified' ? <Button full={false} variant="secondary" label="List publicly" onPress={() => run('list', async () => { await setOrganiserStatus(x.id, 'listed'); return `${x.name} is now in the public directory.`; })} /> : null}
            </View>
          ) : (
            <View style={styles.row}><View style={styles.text}>
              <AppText variant="bodySemi">{x.action === 'scan' ? `Scanned ${x.organisers} organiser${x.organisers === 1 ? '' : 's'}` : 'Rechecked published events'}</AppText>
              <AppText variant="meta" color={colors.textLo}>{new Date(x.started_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}{x.finished_at ? '' : ' · did not finish'} · {Object.entries(x.counts).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`).join(', ') || 'nothing found'}</AppText>
              {x.failures.length ? <AppText variant="meta" color={colors.danger}>{x.failures.map((b) => `${b.name}: ${reason(b.reason)}`).join('. ')}</AppText> : null}
            </View></View>
          ))}
        ListEmptyComponent={q.isPending ? <Spinner color={colors.accent} style={{ marginTop: space.xl }} /> : <View style={{ gap: space.sm, marginTop: space.xl, alignItems: 'flex-start' }}><AppText variant="body" color={colors.textLo}>{q.isError ? 'Could not load this.' : tab === 'review' ? 'Nothing here.' : tab === 'scan' ? 'No organiser matches.' : 'No scans yet.'}</AppText>{q.isError ? <Button full={false} label="Try again" onPress={() => q.refetch()} /> : tab === 'review' && !all.length ? <Button full={false} label="Scan organisers" onPress={() => setTab('scan')} /> : null}</View>}
      />
      {tab === 'review' && chosen.length ? (
        <View style={[styles.bar, pad]}>
          {view !== 'rejected' && chosen.some(needsReason) ? <TextInput value={because} onChangeText={setBecause} placeholder="Why is it right? (kept with the decision)" accessibilityLabel="Why is it right?" placeholderTextColor={colors.textMute} style={[styles.input, { flex: 1, minWidth: 180 }]} /> : null}
          {view === 'rejected' ? <Button full={false} label={`Restore ${chosen.length}`} disabled={!!busy} onPress={() => move('pending')} /> : <><Button full={false} label={`Publish ${chosen.length}`} disabled={!!busy} loading={busy === 'publish'} onPress={askPublish} /><Button full={false} variant="secondary" label="Reject" disabled={!!busy} onPress={() => move('rejected')} /></>}
        </View>
      ) : null}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, height: '100%', backgroundColor: colors.bgBase }, list: { paddingBottom: space.huge * 2 }, head: { gap: space.md, paddingVertical: space.md },
  note: { padding: space.md, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }, text: { flex: 1, minWidth: 0, gap: 3 },
  tick: { width: 44, height: 44, marginStart: -10, alignItems: 'center', justifyContent: 'center' }, box: { width: 24, height: 24, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' }, boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }, link: { minHeight: 36, justifyContent: 'center', marginEnd: space.md },
  input: { minHeight: 46, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: space.base, fontSize: 16, color: colors.textHi },
  proof: { gap: 4, paddingVertical: space.sm, paddingStart: space.md, borderStartWidth: 1, borderStartColor: colors.lineStrong }, bar: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bgBase },
});
