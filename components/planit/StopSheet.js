import React, { useEffect, useMemo, useState } from 'react';
import {
  View, ScrollView, Image, TextInput, Pressable, TouchableOpacity, ActivityIndicator, Alert, Switch, StyleSheet,
} from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { StopBadges } from './StopBadges';
import {
  ROLES, ROLE_LABEL, ROLE_HINT, stopBadges, stopCost, switchImpact, toMins, ASK_OPTIONS,
} from '../../lib/planit/scenario';
import { ALT_MODES, listingAsStop } from '../../lib/planit/planitRepository';
import {
  useAddAlternative, useRemoveAlternative, useSwitchToAlternative, useAlternativeSearch,
  useCancelStop, useReopenStop,
} from '../../lib/planit/hooks';
import { useUpdateTripItem } from '../../lib/coordination/hooks';
import { formatMoney, formatDelta } from '../../lib/money';
import { formatDistance } from '../../lib/geo';
import { navigateToStop, callVenue, openLink } from '../../lib/live/navigate';
import { todayHoursText, hoursStatus } from '../../lib/live/venueHours';
import { CustomPlaceForm } from './CustomPlaceForm';

// One stop, everything you can do about it, without leaving the itinerary.
//
// Pages are internal state rather than stacked modals (iOS cannot present a modal over a
// modal reliably), so Plan B, Find alternatives and Quick Switch all live in this sheet
// and closing it always returns you to exactly where you were in the timeline.

const SOURCE_LABEL = { yours: 'your estimate', listed: 'listed price', estimated: 'estimated price' };

function Row({ label, value, tone }) {
  if (value == null || value === '') return null;
  return (
    <View style={styles.kv}>
      <AppText variant="caption" color={colors.textMute}>{label}</AppText>
      <AppText variant="label" color={tone ?? colors.textHi} style={styles.kvVal}>{value}</AppText>
    </View>
  );
}

function ActionPill({ icon, label, onPress, tone, disabled }) {
  return (
    <TouchableOpacity style={[styles.pill, disabled && styles.dim]} onPress={onPress} disabled={disabled}
      accessibilityRole="button" accessibilityLabel={label}>
      {icon ? <Icon name={icon} size={15} color={tone ?? colors.textHi} /> : null}
      <AppText variant="label" color={tone ?? colors.textHi}>{label}</AppText>
    </TouchableOpacity>
  );
}

const fail = (what) => (e) => Alert.alert(`Could not ${what}`, String(e?.message ?? e));

export function StopSheet({
  visible, onClose, stop, items, alternatives = [], canEdit, market, currency,
  onOpenDetail, onAskAi, onCapture, isLive, tripId, initialPage = 'main',
}) {
  const [page, setPage] = useState(initialPage);
  const [mode, setMode] = useState('similar');
  const [pending, setPending] = useState(null);       // { alt?, listing? } for Quick Switch
  const [keepOriginal, setKeepOriginal] = useState(true);
  const [timeDraft, setTimeDraft] = useState('');
  const [durDraft, setDurDraft] = useState('');
  const [costDraft, setCostDraft] = useState('');
  const [askDraft, setAskDraft] = useState('');

  useEffect(() => {
    if (visible) {
      setPage(initialPage); setPending(null); setKeepOriginal(true); setAskDraft('');
      setTimeDraft(stop?.startTime ?? ''); setDurDraft(stop?.durationMins ? String(stop.durationMins) : '');
      setCostDraft(stop?.estCost != null ? String(stop.estCost) : '');
    }
  }, [visible, stop?.id, initialPage]); // eslint-disable-line react-hooks/exhaustive-deps

  const addAlt = useAddAlternative(tripId);
  const removeAlt = useRemoveAlternative(tripId);
  const doSwitch = useSwitchToAlternative(tripId);
  const cancel = useCancelStop(tripId);
  const reopen = useReopenStop(tripId);
  const update = useUpdateTripItem(tripId);

  const excludeIds = useMemo(() => alternatives.map((a) => a.targetId).filter(Boolean), [alternatives]);
  const search = useAlternativeSearch({ market, stop, mode, excludeIds, enabled: visible && page === 'find' });

  if (!stop) return null;
  const cost = stopCost(stop);
  const badges = stopBadges(stop, { altCount: alternatives.length });
  const hoursText = todayHoursText(stop.hours);
  const hs = hoursStatus(stop.hours);
  const done = stop.state === 'completed';
  const settled = stop.state === 'skipped' || stop.state === 'cancelled';
  const busy = addAlt.isPending || doSwitch.isPending || cancel.isPending || reopen.isPending || update.isPending;

  // ---------------------------------------------------------------- actions
  const saveAsBackup = (listing) => {
    addAlt.mutate(
      { itemId: stop.id, target: { type: listing.kind ?? 'venue', id: listing.id }, rank: alternatives.length },
      { onSuccess: () => setPage('main'), onError: fail('save that backup') },
    );
  };

  const confirmSwitch = () => {
    const run = (altId) => doSwitch.mutate(
      { itemId: stop.id, altId, keepOriginal },
      { onSuccess: () => { setPending(null); setPage('main'); onClose?.(); }, onError: fail('switch') },
    );
    if (pending?.alt) { run(pending.alt.id); return; }
    // A fresh listing becomes a backup first, then the switch runs against it — the
    // server only ever swaps a stop with one of its own recorded backups.
    addAlt.mutate(
      { itemId: stop.id, target: { type: pending.listing.kind ?? 'venue', id: pending.listing.targetId }, rank: alternatives.length },
      { onSuccess: (alt) => run(alt.id), onError: fail('switch') },
    );
  };

  const confirmRemoveAlt = (alt) => {
    Alert.alert('Remove backup', `Remove ${alt.title ?? 'this place'} from Plan B? The place itself stays in Purday.`, [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeAlt.mutate(alt.id, { onError: fail('remove that backup') }) },
    ]);
  };

  const setRole = (role) => update.mutate({ itemId: stop.id, role }, { onError: fail('change the role') });

  const saveDetails = () => {
    const t = timeDraft.trim();
    const time = t ? (/^\d{1,2}:\d{2}$/.test(t) && toMins(t.padStart(5, '0')) != null ? t.padStart(5, '0') : undefined) : null;
    if (time === undefined) { Alert.alert('Time', 'Use a 24-hour time like 13:30.'); return; }
    const dur = durDraft.trim() ? Number(durDraft) : null;
    if (dur != null && !(dur >= 5 && dur <= 1440)) { Alert.alert('Duration', 'Between 5 and 1440 minutes.'); return; }
    const c = costDraft.trim() ? Number(costDraft.replace(/[^\d.]/g, '')) : null;
    if (c != null && !(c >= 0)) { Alert.alert('Estimate', 'Enter a positive amount.'); return; }
    update.mutate(
      { itemId: stop.id, startTime: time, durationMins: dur, estCost: c },
      { onSuccess: () => setPage('main'), onError: fail('save') },
    );
  };

  const askCancel = () => {
    const isMust = stop.role === 'must_visit';
    Alert.alert(
      isMust ? 'Cancel a must-visit?' : 'Cancel this stop?',
      isMust ? 'You marked this as must-visit. It stays on the plan as cancelled, and you can reopen it.' : 'It stays on the plan as cancelled, and you can reopen it.',
      [{ text: 'Keep', style: 'cancel' }, { text: 'Cancel stop', style: 'destructive', onPress: () => cancel.mutate(stop.id, { onError: fail('cancel') }) }],
    );
  };

  // ---------------------------------------------------------------- pages
  const renderMain = () => (
    <>
      <View style={styles.head}>
        {stop.coverImageUrl
          ? <Image source={{ uri: stop.coverImageUrl }} style={styles.cover} />
          : <View style={[styles.cover, styles.coverEmpty]}><Icon name="pin" size={22} color={colors.textMute} /></View>}
        <View style={{ flex: 1 }}>
          {stop.note ? <AppText variant="caption" color={colors.accent2}>{stop.note}</AppText> : null}
          <AppText variant="heading" numberOfLines={2}>{stop.title ?? 'Stop'}</AppText>
          <StopBadges badges={badges} onAction={(a) => setPage(a === 'plan_b' ? 'planb' : 'role')} />
        </View>
      </View>

      <View style={styles.kvBlock}>
        <Row label="TIME" value={stop.startTime ? `${stop.startTime}${stop.durationMins ? ` · ${stop.durationMins} min` : ''}` : (stop.durationMins ? `${stop.durationMins} min` : null)} />
        <Row label="COST" value={cost.amount != null ? `${formatMoney(cost.amount, currency)} · ${SOURCE_LABEL[cost.source]}` : 'No price on record'} tone={cost.amount == null ? colors.textMute : undefined} />
        <Row label="HOURS" value={hoursText ? `${hs?.open === false ? 'Closed now · ' : ''}${hoursText}` : null} tone={hs?.open === false ? colors.danger : undefined} />
        <Row label="ADDRESS" value={stop.address} />
        {stop.customPlace ? (
          <AppText variant="caption" color={colors.textMute} style={styles.unverified}>
            ADDED BY YOU · details are as you entered them and haven’t been checked by Purday
          </AppText>
        ) : null}
        {stop.customPlace?.notes ? <Row label="NOTES" value={stop.customPlace.notes} /> : null}
      </View>

      <View style={styles.pills}>
        {stop.lat != null || stop.googleMapsUrl ? <ActionPill icon="directions" label="Navigate" onPress={() => navigateToStop(stop)} /> : null}
        {stop.phone ? <ActionPill label="Call" onPress={() => callVenue(stop.phone)} /> : null}
        {stop.whatsapp ? <ActionPill label="WhatsApp" onPress={() => openLink(`https://wa.me/${String(stop.whatsapp).replace(/[^\d]/g, '')}`)} /> : null}
        {stop.website ? <ActionPill label="Website" onPress={() => openLink(stop.website)} /> : null}
        {stop.instagram ? <ActionPill label="Instagram" onPress={() => openLink(`https://instagram.com/${String(stop.instagram).replace(/^@/, '')}`)} /> : null}
        {stop.kind !== 'custom' && stop.targetId ? <ActionPill label="Details" onPress={() => { onClose?.(); onOpenDetail?.(stop.kind, stop.targetId); }} /> : null}
        {isLive && onCapture ? <ActionPill icon="image" label="Capture" onPress={() => { onClose?.(); onCapture(stop); }} /> : null}
      </View>

      {canEdit ? (
        <>
          <AppText variant="caption" color={colors.textMute} style={styles.section}>PLAN B</AppText>
          <Pressable style={styles.planB} onPress={() => setPage('planb')} accessibilityRole="button" accessibilityLabel="Open Plan B">
            <AppText variant="bodySemi" color={alternatives.length ? colors.accent2 : colors.textLo}>
              {alternatives.length ? `${alternatives.length} backup${alternatives.length === 1 ? '' : 's'} saved` : 'No backups yet'}
            </AppText>
            <Icon name="chevronRight" size={16} color={colors.textLo} />
          </Pressable>

          <View style={styles.pills}>
            {!done ? <ActionPill icon="search" label="Find alternatives" onPress={() => setPage('find')} /> : null}
            {onAskAi && !done ? <ActionPill icon="spark" label="Ask Purday" tone={colors.accent2} onPress={() => setPage('ask')} /> : null}
            <ActionPill icon="edit" label="Time & cost" onPress={() => setPage('edit')} />
            <ActionPill label={`Role: ${ROLE_LABEL[stop.role] ?? 'Primary'}`} onPress={() => setPage('role')} />
          </View>

          <View style={styles.pills}>
            {settled ? (
              <ActionPill label="Reopen stop" onPress={() => reopen.mutate(stop.id, { onError: fail('reopen') })} disabled={busy} />
            ) : !done ? (
              <ActionPill label="Cancel stop" tone={colors.danger} onPress={askCancel} disabled={busy} />
            ) : null}
          </View>
        </>
      ) : alternatives.length ? (
        <AppText variant="label" color={colors.textLo} style={styles.section}>{alternatives.length} backup{alternatives.length === 1 ? '' : 's'} saved for this stop</AppText>
      ) : null}
    </>
  );

  const renderAltRow = (a, { onPrimary, primaryLabel, onSecondary, secondaryLabel }) => {
    const c = stopCost(a);
    const impact = switchImpact(items, stop.id, a);
    return (
      <View key={a.id ?? a.targetId} style={styles.altRow}>
        {a.coverImageUrl ? <Image source={{ uri: a.coverImageUrl }} style={styles.altThumb} /> : <View style={[styles.altThumb, styles.coverEmpty]} />}
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodySemi" numberOfLines={1}>{a.title ?? 'Place'}</AppText>
          <AppText variant="caption" color={colors.textLo} numberOfLines={1}>
            {[
              c.amount != null ? `${formatMoney(c.amount, currency)}${c.source !== 'listed' ? ' (est.)' : ''}` : 'No price',
              impact?.costDelta != null ? formatDelta(impact.costDelta, currency) : null,
              a.distanceM != null ? `${formatDistance(a.distanceM)} from stop` : null,
              a.customPlace ? 'added by you' : null,
            ].filter(Boolean).join(' · ')}
          </AppText>
        </View>
        <View style={styles.altBtns}>
          {onSecondary ? (
            <TouchableOpacity onPress={onSecondary} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${secondaryLabel} ${a.title}`}>
              <AppText variant="label" color={colors.textLo}>{secondaryLabel}</AppText>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.altPrimary} onPress={onPrimary} disabled={busy} accessibilityRole="button" accessibilityLabel={`${primaryLabel} ${a.title}`}>
            <AppText variant="label" color={colors.onAccent}>{primaryLabel}</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderPlanB = () => (
    <>
      <Back onPress={() => setPage('main')} title="Plan B" />
      <AppText variant="label" color={colors.textLo} style={styles.lead}>
        Backups for {stop.title ?? 'this stop'}. Your plan stays as it is until you choose to switch.
      </AppText>
      {alternatives.length === 0 ? (
        <AppText variant="body" color={colors.textMute} style={styles.empty}>Nothing saved yet.</AppText>
      ) : alternatives.map((a) => renderAltRow(a, {
        primaryLabel: 'Switch', onPrimary: () => { setPending({ alt: a }); setPage('switch'); },
        secondaryLabel: 'Remove', onSecondary: () => confirmRemoveAlt(a),
      }))}
      {canEdit && !done ? (
        <View style={styles.pills}>
          <ActionPill icon="search" label="Find a backup" onPress={() => setPage('find')} />
          <ActionPill icon="plus" label="Add your own place" onPress={() => setPage('custom')} />
        </View>
      ) : null}
    </>
  );

  const renderFind = () => {
    const results = (search.data?.items ?? []).map((v) => ({ ...listingAsStop(v), id: v.id }));
    return (
      <>
        <Back onPress={() => setPage('main')} title="Alternatives" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modes}>
          {ALT_MODES.map((m) => <Chip key={m.id} label={m.label} selected={mode === m.id} onPress={() => setMode(m.id)} />)}
        </ScrollView>
        {!search.data?.hasLocation && search.data ? (
          <AppText variant="caption" color={colors.textMute} style={styles.lead}>This stop has no map location, so results aren’t sorted by distance.</AppText>
        ) : null}
        {search.isLoading ? <ActivityIndicator accessibilityLabel="Loading" color={colors.accent} style={styles.empty} />
          : search.isError ? <AppText variant="body" color={colors.danger} style={styles.empty}>Couldn’t search right now. Check your connection.</AppText>
          : search.data?.needsPrice ? <AppText variant="body" color={colors.textMute} style={styles.empty}>This stop has no price on record, so “cheaper” can’t be worked out. Add your estimate under Time & cost.</AppText>
          : results.length === 0 ? <AppText variant="body" color={colors.textMute} style={styles.empty}>No matching places in Purday near this stop.</AppText>
          : results.map((r) => renderAltRow(r, {
            primaryLabel: 'Use instead', onPrimary: () => { setPending({ listing: r }); setPage('switch'); },
            secondaryLabel: 'Save as Plan B', onSecondary: () => saveAsBackup({ id: r.targetId, kind: r.kind }),
          }))}
      </>
    );
  };

  const renderSwitch = () => {
    const target = pending?.alt ?? pending?.listing;
    const impact = switchImpact(items, stop.id, target);
    return (
      <>
        <Back onPress={() => setPage(pending?.alt ? 'planb' : 'find')} title="Quick switch" />
        <View style={styles.compare}>
          <View style={styles.compareCol}>
            <AppText variant="caption" color={colors.textMute}>CURRENT PLAN</AppText>
            <AppText variant="bodySemi" numberOfLines={2}>{impact?.current.title ?? stop.title}</AppText>
            <AppText variant="label" color={colors.textLo}>{impact?.current.cost.amount != null ? formatMoney(impact.current.cost.amount, currency) : 'No price'}</AppText>
          </View>
          <Icon name="chevronRight" size={18} color={colors.textMute} />
          <View style={styles.compareCol}>
            <AppText variant="caption" color={colors.accent}>NEW OPTION</AppText>
            <AppText variant="bodySemi" numberOfLines={2}>{target?.title}</AppText>
            <AppText variant="label" color={colors.textLo}>{impact?.proposed.cost.amount != null ? formatMoney(impact.proposed.cost.amount, currency) : 'No price'}</AppText>
          </View>
        </View>
        <View style={styles.kvBlock}>
          <Row label="COST" value={impact?.costDelta != null ? formatDelta(impact.costDelta, currency) : 'Can’t compare — a price is missing'} tone={impact?.costDelta < 0 ? colors.success : undefined} />
          <Row label="TRAVEL" value={impact?.travelDeltaM != null
            ? `${impact.travelDeltaM >= 0 ? '+' : '−'}${formatDistance(Math.abs(impact.travelDeltaM)) ?? '0 m'} straight-line${impact.travelDeltaWalk ? ` (~${Math.abs(impact.travelDeltaWalk)} min walk, estimate)` : ''}`
            : 'Travel change can’t be measured — a location is missing'} />
          <Row label="SCHEDULE" value={impact?.scheduleAffected ? `${impact.nextTitle} may need to start later.` : 'Times and order stay the same.'} tone={impact?.scheduleAffected ? colors.accent : undefined} />
        </View>
        <View style={styles.keepRow}>
          <AppText variant="label" color={colors.textHi} style={{ flex: 1 }}>Keep {stop.title ?? 'the current place'} as a backup</AppText>
          <Switch accessibilityLabel={`Keep ${stop.title ?? 'the current place'} as a backup`} value={keepOriginal} onValueChange={setKeepOriginal} trackColor={{ true: colors.accent, false: colors.line }} thumbColor="#fff" />
        </View>
        <Button label={doSwitch.isPending || addAlt.isPending ? 'Switching…' : `Switch to ${target?.title ?? 'this'}`} onPress={confirmSwitch} loading={busy} />
        <Button label="Keep current plan" variant="ghost" textColor={colors.textLo} onPress={() => { setPending(null); setPage('main'); }} style={{ marginTop: space.sm }} />
      </>
    );
  };

  const renderRole = () => (
    <>
      <Back onPress={() => setPage('main')} title="How important is this stop?" />
      {ROLES.map((r) => (
        <Pressable key={r} style={[styles.roleRow, stop.role === r && styles.roleOn]} onPress={() => canEdit && setRole(r)}
          disabled={!canEdit || busy} accessibilityRole="radio" aria-checked={stop.role === r}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodySemi">{ROLE_LABEL[r]}</AppText>
            <AppText variant="label" color={colors.textLo}>{ROLE_HINT[r]}</AppText>
          </View>
          {stop.role === r ? <Icon name="check" size={18} color={colors.accent} /> : null}
        </Pressable>
      ))}
    </>
  );

  const renderEdit = () => (
    <>
      <Back onPress={() => setPage('main')} title="Time & cost" />
      <AppText variant="caption" color={colors.textMute}>START TIME (24H)</AppText>
      <TextInput style={styles.input} value={timeDraft} onChangeText={setTimeDraft} placeholder="e.g. 13:30 — leave empty for unscheduled"
        placeholderTextColor={colors.textMute} keyboardType="numbers-and-punctuation" />
      <AppText variant="caption" color={colors.textMute}>HOW LONG (MINUTES)</AppText>
      <TextInput style={styles.input} value={durDraft} onChangeText={setDurDraft} placeholder="e.g. 90" placeholderTextColor={colors.textMute} keyboardType="number-pad" />
      <AppText variant="caption" color={colors.textMute}>YOUR COST ESTIMATE PER PERSON ({currency})</AppText>
      <TextInput style={styles.input} value={costDraft} onChangeText={setCostDraft}
        placeholder={stop.pricePerPerson != null ? `Listed: ${formatMoney(stop.pricePerPerson, currency)}` : 'Optional'} placeholderTextColor={colors.textMute} keyboardType="numeric" />
      <AppText variant="caption" color={colors.textMute} style={styles.lead}>Your estimate is shown as yours and replaces the listed price in totals.</AppText>
      <Button label="Save" onPress={saveDetails} loading={update.isPending} />
    </>
  );

  const renderCustom = () => (
    <>
      <Back onPress={() => setPage('planb')} title="Add your own backup" />
      <CustomPlaceForm
        currency={currency}
        submitLabel="Save as Plan B"
        busy={addAlt.isPending}
        onSubmit={(place) => addAlt.mutate(
          { itemId: stop.id, target: { type: 'custom', place }, rank: alternatives.length },
          { onSuccess: () => setPage('planb'), onError: fail('save that place') },
        )}
      />
    </>
  );

  // Ask Purday about THIS stop. Each quick option's text carries the keyword the curator
  // routes on (cheaper / indoor / eat) and refers to "this stop" rather than its name, so
  // a name like "Budget Inn" can't change which question gets answered.
  const askAbout = (text) => {
    const t = String(text ?? '').trim();
    if (!t) return;
    onClose?.();
    onAskAi(stop, t);
  };
  const renderAsk = () => (
    <>
      <Back onPress={() => setPage('main')} title="Ask Purday" />
      <AppText variant="caption" color={colors.textMute} style={styles.lead}>
        About {stop.title ?? 'this stop'}. The answer arrives in the chat, and only real places in Purday are suggested.
      </AppText>
      <View style={styles.pills}>
        {ASK_OPTIONS.map((o) => (
          <ActionPill key={o.id} label={o.label} onPress={() => askAbout(o.text)} />
        ))}
      </View>
      <AppText variant="caption" color={colors.textMute} style={styles.section}>OR ASK IN YOUR OWN WORDS</AppText>
      <TextInput style={styles.input} value={askDraft} onChangeText={setAskDraft}
        placeholder="e.g. somewhere quieter nearby" placeholderTextColor={colors.textMute}
        onSubmitEditing={() => askAbout(askDraft)} returnKeyType="send" />
      <Button label="Ask" onPress={() => askAbout(askDraft)} disabled={!askDraft.trim()} />
    </>
  );

  const content = {
    ask: renderAsk,
    main: renderMain, planb: renderPlanB, find: renderFind, switch: renderSwitch,
    role: renderRole, edit: renderEdit, custom: renderCustom,
  }[page] ?? renderMain;

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {content()}
      </ScrollView>
    </Sheet>
  );
}

function Back({ onPress, title }) {
  return (
    <View style={styles.backRow}>
      <TouchableOpacity onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
        <Icon name="chevronLeft" size={20} color={colors.textHi} />
      </TouchableOpacity>
      <AppText variant="heading" style={{ flex: 1 }}>{title}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 560 },
  head: { flexDirection: 'row', gap: space.md, alignItems: 'center', marginBottom: space.md },
  cover: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.bgElevated2 },
  coverEmpty: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgElevated2 },
  kvBlock: { gap: 6, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line, marginBottom: space.md },
  kv: { flexDirection: 'row', gap: space.md },
  kvVal: { flex: 1, textAlign: 'right' },
  unverified: { marginTop: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.sm },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase },
  dim: { opacity: 0.4 },
  section: { marginTop: space.sm, marginBottom: 6 },
  planB: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: space.md, borderRadius: radius.md, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, marginBottom: space.md },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  lead: { marginBottom: space.sm },
  empty: { textAlign: 'center', marginVertical: space.lg },
  modes: { gap: space.sm, paddingVertical: space.xs, paddingBottom: space.md },
  altRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  altThumb: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: colors.bgElevated2 },
  altBtns: { alignItems: 'flex-end', gap: 6 },
  altPrimary: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 7, paddingHorizontal: 12, minHeight: 32, justifyContent: 'center' },
  compare: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  compareCol: { flex: 1, gap: 3, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line },
  keepRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md },
  roleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, marginBottom: space.sm },
  roleOn: { borderColor: colors.accent },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.bgBase, paddingVertical: 11, paddingHorizontal: 14, fontSize: 15, fontFamily: fonts.body, color: colors.textHi, marginTop: 4, marginBottom: space.md },
});
