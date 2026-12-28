import React, { useState } from 'react';
import { View, FlatList, Pressable, StyleSheet, TextInput, Linking } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { leave } from '../lib/leave';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { addAgency, collectPosts, eventReport, listAgencies, listPosts, pastePost, setOrganiserStatus, updateOrganiser } from '../lib/organisers/organisersRepository';
import { askPaid } from '../lib/paidAction';
import { FAIL, PROBLEM, reason } from '../lib/organisers/adminWords';
import { AppText, colors, radius, space, useLayout } from '../lib/theme';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { SegmentedTabs } from '../components/ui/SegmentedTabs';
import { Button } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { Spinner } from '../components/ui/Spinner';

// Admin: the agencies we know, their public posts, and how the whole thing is doing.
// Collecting never publishes: every outing found waits in Find events. (Admin tools are in English.)
const FILTERS = [['all', 'All'], ['instagram', 'With Instagram'], ['watch', 'Watched'], ['failing', 'Failing'], ['unverified', 'Not public yet']];
const KIND = { excursion: 'An outing', several: 'Several trips in one post: enter them by hand', general: 'General post', irrelevant: 'Nothing to do with a trip' };
const OUTCOME = { new: 'new outing, waiting for review', updated: 'changes an outing we have', duplicate: 'already known', expired: 'already over', cancelled: 'cancelled, and we never listed it' };
const when = (d) => (d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : null);
const COUNT = { posts: 'read', read_before: 'unchanged', new: 'new', updated: 'changed', duplicate: 'already known', expired: 'over', cancelled: 'cancelled', called_off: 'called off', general: 'general', irrelevant: 'not trips', several: 'with several trips', to_check: 'to check' };
const said = (n) => Object.entries(COUNT).filter(([k]) => n[k]).map(([k, w]) => `${n[k]} ${w}`).join(', ') || 'no posts';

function Field({ label, value, onChange, multiline }) {
  return <TextInput value={value} onChangeText={onChange} placeholder={label} accessibilityLabel={label} autoCapitalize="none" autoCorrect={false} multiline={multiline} placeholderTextColor={colors.textMute} style={[styles.input, multiline && styles.tall]} />;
}
const Line = ({ children }) => <AppText variant="meta" color={colors.textLo}>{children}</AppText>;

function Agency({ o, open, onOpen, run, busy }) {
  const posts = useQuery({ queryKey: ['agencyPosts', o.id], queryFn: () => listPosts(o.id), enabled: open }); const [paste, setPaste] = useState(null); const failing = o.postsTriedAt && (!o.postsReadAt || o.postsTriedAt > o.postsReadAt) && FAIL[o.postsResult];
  const collect = () => askPaid('posts', `Collect the latest posts of ${o.name}.`, () => run(o.id, async () => { const r = await collectPosts([o.id]); return r.failures.length ? `${o.name}: ${reason(r.failures[0].reason)}.` : `${o.name}: ${said(r.counts)}.`; }));
  const sendPaste = () => run(o.id, async () => { const r = await pastePost({ organiserId: o.id, ...paste }); setPaste(null); return `${o.name}: ${said(r.counts)}.`; });
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onOpen} style={styles.top}>
        <AppText variant="bodySemi">{o.name}</AppText>
        <Line>{[o.kind.replace('_', ' '), o.city, o.instagram ? `@${o.instagram}` : 'no Instagram', o.watch ? 'watched' : null, o.status === 'unverified' ? 'not public yet' : null].filter(Boolean).join(' · ')}</Line>
        <AppText variant="meta" color={failing ? colors.danger : colors.textLo}>{failing ? `Last try ${when(o.postsTriedAt)}: ${failing}` : o.postsReadAt ? `Posts read ${when(o.postsReadAt)}: ${o.postsResult}` : 'Never collected from Instagram'}</AppText>
      </Pressable>
      {open ? (
        <View style={styles.open}>
          {o.about || o.foundVia ? <Line>{[o.foundVia ? `Found: ${o.foundVia}` : null, o.confidence != null ? `match ${Math.round(o.confidence * 100)}%` : null, o.about].filter(Boolean).join('. ')}</Line> : null}
          <View style={styles.line}>{[o.instagram ? ['Instagram', `https://www.instagram.com/${o.instagram}/`] : null, o.facebook ? ['Facebook', o.facebook] : null, o.website ? ['Website', o.website] : null].filter(Boolean).map(([l, u]) => <Pressable key={l} accessibilityRole="link" onPress={() => Linking.openURL(u)} style={styles.link}><AppText variant="label" color={colors.accent2}>{l}</AppText></Pressable>)}</View>
          <View style={styles.line}>
            <Button full={false} label="Collect latest posts (can cost money)" disabled={!o.instagram || !!busy} loading={busy === o.id} onPress={collect} />
            <Button full={false} variant="secondary" label="Paste a post" onPress={() => setPaste(paste ? null : { url: '', caption: '', postedAt: '' })} />
            <Button full={false} variant="secondary" label={o.watch ? 'Pause watching' : 'Watch'} disabled={!o.instagram || !!busy} onPress={() => run('watch', async () => { await updateOrganiser(o.id, { watch: !o.watch, posts_next_at: null }); return o.watch ? `${o.name} is paused.` : `${o.name} will be read on schedule, once the schedule is on.`; })} />
            {o.status === 'unverified' ? <Button full={false} variant="secondary" label="List publicly" disabled={!!busy} onPress={() => run('list', async () => { await setOrganiserStatus(o.id, 'listed'); return `${o.name} is now in the public directory.`; })} /> : null}
            <Button full={false} variant="ghost" label="Not an organiser: hide" disabled={!!busy} onPress={() => run('hide', async () => { await setOrganiserStatus(o.id, 'hidden'); return `${o.name} is hidden. Nothing was deleted.`; })} />
          </View>
          {paste ? <View style={styles.gap}><Field label="Post address (https://...)" value={paste.url} onChange={(v) => setPaste({ ...paste, url: v })} /><Field label="The post's text" multiline value={paste.caption} onChange={(v) => setPaste({ ...paste, caption: v })} /><Field label="Day it was posted (YYYY-MM-DD)" value={paste.postedAt} onChange={(v) => setPaste({ ...paste, postedAt: v })} /><View style={styles.line}><Button full={false} label="Read this post" disabled={!!busy} onPress={sendPaste} /></View></View> : null}
          {posts.isPending ? <Spinner color={colors.accent} /> : (posts.data ?? []).length === 0 ? <Line>No posts read yet.</Line> : posts.data.map((p) => (
            <View key={p.id} style={styles.post}><Line>{[p.posted_at ? new Date(p.posted_at).toLocaleDateString('en-GB') : 'no date', KIND[p.kind], OUTCOME[p.outcome], p.edits ? `edited ${p.edits}×` : null, p.via === 'pasted' ? 'pasted by hand' : null].filter(Boolean).join(' · ')}</Line>
              <AppText variant="body" numberOfLines={3}>{p.caption}</AppText><Pressable accessibilityRole="link" onPress={() => Linking.openURL(p.url)} style={styles.link}><AppText variant="label" color={colors.accent2}>Open post</AppText></Pressable></View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const Table = ({ title, rows }) => (<View style={styles.block}><AppText variant="heading" accessibilityRole="header">{title}</AppText>{rows.length ? rows.map(([k, v]) => <View key={k} style={styles.pair}><AppText variant="body" style={styles.key}>{k}</AppText><AppText variant="bodySemi">{v}</AppText></View>) : <Line>Nothing to show.</Line>}</View>);
function Report() {
  const [days, setDays] = useState(7); const q = useQuery({ queryKey: ['eventReport', days], queryFn: () => eventReport(days) }); const r = q.data;
  if (q.isPending) return <Spinner color={colors.accent} style={{ marginTop: space.xl }} />; if (q.isError) return <Line>Could not load the report.</Line>;
  const words = (o, map = {}) => Object.entries(o ?? {}).map(([k, v]) => [map[k] ?? k.replace(/_/g, ' '), v]);
  return (
    <View>
      <View style={styles.line}>{[7, 30, 90].map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => setDays(d)} />)}</View>
      <Table title="Waiting for you" rows={words(r.waiting, { ready: 'Ready to publish', check: 'Needs a look', duplicate: 'Duplicates', other: 'Not for everyone' })} />
      <Table title="Why finds are held" rows={words(r.problems, PROBLEM).sort((a, b) => b[1] - a[1])} />
      <Table title="Live on Purday" rows={[...words(r.live), ['outings ahead', r.outings_ahead]]} />
      <Table title="Events ahead, by week" rows={(r.ahead ?? []).map((x) => [new Date(`${x.week}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), x.events])} />
      <Table title="Agencies" rows={words(r.agencies)} />
      <Table title="Posts read" rows={words(r.posts, { ...KIND, ...OUTCOME })} />
      <Table title="Websites" rows={words(r.sources)} />
      <Table title="Decisions" rows={words(r.done)} />
    </View>
  );
}

export default function AgenciesScreen({ navigation }) {
  const { market } = useMarket(); const { profile } = useSession(); const { gutter } = useLayout(); const qc = useQueryClient(); const admin = !!profile?.is_admin; const pad = { paddingHorizontal: gutter };
  const [tab, setTab] = useState('list'); const [text, setText] = useState(''); const [filter, setFilter] = useState('all'); const [open, setOpen] = useState(null); const [busy, setBusy] = useState(null); const [note, setNote] = useState(null); const [adding, setAdding] = useState(null);
  const q = useQuery({ queryKey: ['agencies', market, text, filter], queryFn: () => listAgencies({ market, text, filter }), enabled: admin && !!market && tab === 'list' });
  const run = async (what, fn) => { setBusy(what); setNote(null); try { setNote(await fn()); } catch (e) { setNote(FAIL[e?.message] ? `${FAIL[e.message]}.` : e?.message === 'admin_only' ? 'Admins only.' : 'That did not work. Check your connection and try again.'); } finally { setBusy(null); for (const k of ['agencies', 'agencyPosts', 'finds', 'eventReport']) qc.invalidateQueries({ queryKey: [k] }); } };
  const add = () => run('add', async () => { const { id, message } = await addAgency({ market, ...adding }); if (id) { setAdding(null); setOpen(id); setText(''); setFilter('all'); } return message; });
  if (!admin) return <SafeAreaView style={styles.page}><ScreenHeader title="Agencies" onBack={() => navigation.navigate('Main')} /><AppText variant="body" color={colors.textLo} style={{ padding: gutter }}>This page is for admins.</AppText></SafeAreaView>;
  return (
    <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}>
      <ScreenHeader title="Agencies" onBack={() => leave(navigation)} />
      <View style={[pad, styles.gap]}><SegmentedTabs tabs={[{ id: 'list', label: 'Directory' }, { id: 'report', label: 'Report' }]} value={tab} onChange={setTab} />{note ? <View style={styles.note} accessibilityLiveRegion="polite"><AppText variant="body">{note}</AppText></View> : null}</View>
      <FlatList data={tab === 'list' ? q.data?.rows ?? [] : []} keyExtractor={(o) => o.id} extraData={[open, busy]} contentContainerStyle={[pad, styles.list]} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={tab === 'report' ? <Report /> : (
          <View style={styles.head}>
            <Field label="Find an agency by name, town or @profile" value={text} onChange={setText} />
            <View style={styles.line}>{FILTERS.map(([k, l]) => <Chip key={k} label={l} selected={filter === k} onPress={() => setFilter(k)} />)}</View>
            <View style={styles.line}><Button full={false} variant="secondary" label={adding ? 'Cancel' : 'Add an agency'} onPress={() => setAdding(adding ? null : { profile: '', name: '', city: '' })} /><Button full={false} variant="ghost" label="Review what was found" onPress={() => navigation.navigate('FindEvents')} /></View>
            {adding ? <View style={styles.gap}><Field label="Instagram or Facebook address, or @name" value={adding.profile} onChange={(v) => setAdding({ ...adding, profile: v })} /><Field label="Name" value={adding.name} onChange={(v) => setAdding({ ...adding, name: v })} /><Field label="Town, if known" value={adding.city} onChange={(v) => setAdding({ ...adding, city: v })} /><View style={styles.line}><Button full={false} label="Save agency" disabled={!!busy} onPress={add} /></View></View> : null}
            {q.data ? <Line>{q.data.total} found{q.data.total > q.data.rows.length ? `, showing ${q.data.rows.length}. Search to find others.` : ''}</Line> : null}
          </View>)}
        renderItem={({ item: o }) => <Agency o={o} open={open === o.id} onOpen={() => setOpen(open === o.id ? null : o.id)} run={run} busy={busy} />}
        ListEmptyComponent={tab === 'report' ? null : q.isPending ? <Spinner color={colors.accent} style={{ marginTop: space.xl }} /> : <Line>{q.isError ? 'Could not load this.' : 'No agency matches.'}</Line>}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, height: '100%', backgroundColor: colors.bgBase }, list: { paddingBottom: space.huge * 2, width: '100%', maxWidth: 980 }, head: { gap: space.md, paddingVertical: space.md }, gap: { gap: space.sm },
  note: { padding: space.md, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md }, row: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line }, top: { paddingVertical: space.md, gap: 3 }, open: { gap: space.md, paddingBottom: space.lg },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, alignItems: 'center' }, link: { minHeight: 36, justifyContent: 'center', marginEnd: space.md }, post: { gap: 4, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  input: { minHeight: 46, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: space.base, fontSize: 16, color: colors.textHi }, tall: { minHeight: 140, paddingVertical: space.md, textAlignVertical: 'top' },
  block: { marginTop: space.lg, gap: 2, maxWidth: 560 }, pair: { flexDirection: 'row', gap: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }, key: { flex: 1 },
});
