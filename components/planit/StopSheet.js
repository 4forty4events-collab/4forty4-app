import { streetAddress } from '../../lib/format';
import React, { useEffect, useMemo, useState } from 'react';
import {
  View, ScrollView, TextInput, Pressable, TouchableOpacity, ActivityIndicator, Alert, Switch, StyleSheet,
} from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { AppText, TEXT_END, colors, space, radius, fonts } from '../../lib/theme';
import { StopBadges } from './StopBadges';
import {
  ROLES, ROLE_LABEL, stopBadges, stopCost, switchImpact, toMins, ASK_OPTIONS,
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
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { CoverImage } from '../ui/CoverImage';
import { CATEGORY_COLORS } from '../../lib/categories';

// One stop, everything you can do about it, without leaving the itinerary.
//
// Pages are internal state rather than stacked modals (iOS cannot present a modal over a
// modal reliably), so Plan B, Find alternatives and Quick Switch all live in this sheet
// and closing it always returns you to exactly where you were in the timeline.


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


export function StopSheet({
  visible, onClose, stop, items, alternatives = [], canEdit, market, currency,
  onOpenDetail, onAskAi, onCapture, isLive, tripId, initialPage = 'main', onRemove,
}) {
  const { t, isRTL } = useLocale();
  const fail = (k) => (e) => Alert.alert(t(`stop.err_${k}`), errorText(e, t));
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
      { onSuccess: () => setPage('main'), onError: fail('saveBackup') },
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
    Alert.alert(t('stop.removeBackupQ'), t('stop.removeBackupBody', { s: alt.title ?? t('stop.thisPlace') }), [
      { text: t('stop.keep'), style: 'cancel' },
      { text: t('stop.removeShort'), style: 'destructive', onPress: () => removeAlt.mutate(alt.id, { onError: fail('removeBackup') }) },
    ]);
  };

  const setRole = (role) => update.mutate({ itemId: stop.id, role }, { onError: fail('role') });

  const saveDetails = () => {
    const t = timeDraft.trim();
    const time = t ? (/^\d{1,2}:\d{2}$/.test(t) && toMins(t.padStart(5, '0')) != null ? t.padStart(5, '0') : undefined) : null;
    if (time === undefined) { Alert.alert(t('stop.timeTitle'), t('stop.timeErr')); return; }
    const dur = durDraft.trim() ? Number(durDraft) : null;
    if (dur != null && !(dur >= 5 && dur <= 1440)) { Alert.alert(t('stop.durTitle'), t('stop.durErr')); return; }
    const c = costDraft.trim() ? Number(costDraft.replace(/[^\d.]/g, '')) : null;
    if (c != null && !(c >= 0)) { Alert.alert(t('stop.estTitle'), t('stop.estErr')); return; }
    update.mutate(
      { itemId: stop.id, startTime: time, durationMins: dur, estCost: c },
      { onSuccess: () => setPage('main'), onError: fail('save') },
    );
  };

  const askCancel = () => {
    const isMust = stop.role === 'must_visit';
    Alert.alert(
      isMust ? t('stop.cancelMustQ') : t('stop.cancelQ'),
      isMust ? t('stop.cancelMustBody') : t('stop.cancelBody'),
      [{ text: t('stop.keep'), style: 'cancel' }, { text: t('stop.cancelStop'), style: 'destructive', onPress: () => cancel.mutate(stop.id, { onError: fail('cancel') }) }],
    );
  };

  const askRemove = () => {
    Alert.alert(t('stop.removeQ'), t('stop.removeBody', { s: stop.title ?? '' }), [
      { text: t('stop.keep'), style: 'cancel' },
      { text: t('stop.remove'), style: 'destructive', onPress: () => onRemove(stop) },
    ]);
  };

  // ---------------------------------------------------------------- pages
  const renderMain = () => (
    <>
      <View style={styles.head}>
        {stop.coverImageUrl
          ? <CoverImage uri={stop.coverImageUrl} style={styles.cover} fallbackColor={CATEGORY_COLORS[stop.category] ?? CATEGORY_COLORS.other} />
          : <View style={[styles.cover, styles.coverEmpty]}><Icon name="pin" size={22} color={colors.textMute} /></View>}
        <View style={{ flex: 1 }}>
          {stop.note ? <AppText variant="caption" color={colors.accent2}>{stop.note}</AppText> : null}
          <AppText variant="heading" numberOfLines={2}>{stop.title ?? t('stop.stopFallback')}</AppText>
          <StopBadges badges={badges} onAction={(a) => setPage(a === 'plan_b' ? 'planb' : 'role')} />
        </View>
      </View>

      <View style={styles.kvBlock}>
        <Row label={t('stop.kTime')} value={stop.startTime ? `${stop.startTime}${stop.durationMins ? ` · ${t('stop.mins', { n: stop.durationMins })}` : ''}` : (stop.durationMins ? t('stop.mins', { n: stop.durationMins }) : null)} />
        <Row label={t('stop.kCost')} value={cost.amount != null ? `${formatMoney(cost.amount, currency)} · ${t(`stop.src_${cost.source}`)}` : t('stop.noPriceRecord')} tone={cost.amount == null ? colors.textMute : undefined} />
        <Row label={t('stop.kHours')} value={hoursText ? `${hs?.open === false ? t('stop.closedNowDot') : ''}${hoursText}` : null} tone={hs?.open === false ? colors.danger : undefined} />
        <Row label={t('stop.kAddress')} value={streetAddress(stop.address)} />
        {stop.customPlace ? (
          <AppText variant="caption" color={colors.textMute} style={styles.unverified}>
            {t('stop.addedByYouNote')}
          </AppText>
        ) : null}
        {stop.customPlace?.notes ? <Row label={t('stop.kNotes')} value={stop.customPlace.notes} /> : null}
      </View>

      <View style={styles.pills}>
        {stop.lat != null || stop.googleMapsUrl ? <ActionPill icon="directions" label={t('stop.navigate')} onPress={() => navigateToStop(stop)} /> : null}
        {stop.phone ? <ActionPill label={t('stop.call')} onPress={() => callVenue(stop.phone)} /> : null}
        {stop.whatsapp ? <ActionPill label="WhatsApp" onPress={() => openLink(`https://wa.me/${String(stop.whatsapp).replace(/[^\d]/g, '')}`)} /> : null}
        {stop.website ? <ActionPill label={t('stop.website')} onPress={() => openLink(stop.website)} /> : null}
        {stop.instagram ? <ActionPill label="Instagram" onPress={() => openLink(`https://instagram.com/${String(stop.instagram).replace(/^@/, '')}`)} /> : null}
        {stop.kind !== 'custom' && stop.targetId ? <ActionPill label={t('stop.details')} onPress={() => { onClose?.(); onOpenDetail?.(stop.kind, stop.targetId); }} /> : null}
        {isLive && onCapture ? <ActionPill icon="image" label={t('stop.capture')} onPress={() => { onClose?.(); onCapture(stop); }} /> : null}
      </View>

      {canEdit ? (
        <>
          <AppText variant="caption" color={colors.textMute} style={styles.section}>{t('stop.planB')}</AppText>
          <Pressable style={styles.planB} onPress={() => setPage('planb')} accessibilityRole="button" accessibilityLabel={t('stop.openPlanB')}>
            <AppText variant="bodySemi" color={alternatives.length ? colors.accent2 : colors.textLo}>
              {alternatives.length ? (alternatives.length === 1 ? t('stop.backups1') : t('stop.backupsN', { n: alternatives.length })) : t('stop.noBackups')}
            </AppText>
            <Icon name="forward" size={16} color={colors.textLo} />
          </Pressable>

          <View style={styles.pills}>
            {!done ? <ActionPill icon="search" label={t('stop.findAlts')} onPress={() => setPage('find')} /> : null}
            {onAskAi && !done ? <ActionPill icon="spark" label={t('stop.askPurday')} tone={colors.accent2} onPress={() => setPage('ask')} /> : null}
            <ActionPill icon="edit" label={t('stop.timeCost')} onPress={() => setPage('edit')} />
            <ActionPill label={t('stop.roleIs', { r: t(`stop.role_${ROLE_LABEL[stop.role] ? stop.role : 'primary'}`) })} onPress={() => setPage('role')} />
          </View>

          <View style={styles.pills}>
            {settled ? (
              <ActionPill label={t('stop.reopenStop')} onPress={() => reopen.mutate(stop.id, { onError: fail('reopen') })} disabled={busy} />
            ) : !done ? (
              <ActionPill label={t('stop.cancelStop')} tone={colors.danger} onPress={askCancel} disabled={busy} />
            ) : null}
            {onRemove ? <ActionPill icon="trash" label={t('stop.remove')} tone={colors.danger} onPress={askRemove} disabled={busy} /> : null}
          </View>
        </>
      ) : alternatives.length ? (
        <AppText variant="meta" color={colors.textLo} style={styles.section}>{alternatives.length === 1 ? t('stop.backupsFor1') : t('stop.backupsForN', { n: alternatives.length })}</AppText>
      ) : null}
    </>
  );

  const renderAltRow = (a, { onPrimary, primaryLabel, onSecondary, secondaryLabel }) => {
    const c = stopCost(a);
    const impact = switchImpact(items, stop.id, a);
    return (
      <View key={a.id ?? a.targetId} style={styles.altRow}>
        {a.coverImageUrl ? <CoverImage uri={a.coverImageUrl} style={styles.altThumb} fallbackColor={CATEGORY_COLORS[a.category] ?? CATEGORY_COLORS.other} /> : <View style={[styles.altThumb, styles.coverEmpty]} />}
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodySemi" numberOfLines={1}>{a.title ?? t('stop.placeFallback')}</AppText>
          <AppText variant="caption" color={colors.textLo} numberOfLines={1}>
            {[
              c.amount != null ? `${formatMoney(c.amount, currency)}${c.source !== 'listed' ? t('stop.est') : ''}` : t('stop.noPrice'),
              impact?.costDelta != null ? formatDelta(impact.costDelta, currency) : null,
              a.distanceM != null ? t('stop.fromStop', { d: formatDistance(a.distanceM) }) : null,
              a.customPlace ? t('stop.addedByYou') : null,
            ].filter(Boolean).join(' · ')}
          </AppText>
        </View>
        <View style={styles.altBtns}>
          {onSecondary ? (
            <TouchableOpacity onPress={onSecondary} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${secondaryLabel} ${a.title}`}>
              <AppText variant="meta" color={colors.textLo}>{secondaryLabel}</AppText>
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
      <Back onPress={() => setPage('main')} title={t('stop.planBTitle')} />
      <AppText variant="meta" color={colors.textLo} style={styles.lead}>
        {t('stop.planBLead', { s: stop.title ?? t('stop.thisStop') })}
      </AppText>
      {alternatives.length === 0 ? (
        <AppText variant="body" color={colors.textMute} style={styles.empty}>{t('stop.nothingSaved')}</AppText>
      ) : alternatives.map((a) => renderAltRow(a, {
        primaryLabel: t('stop.switch'), onPrimary: () => { setPending({ alt: a }); setPage('switch'); },
        secondaryLabel: t('stop.removeShort'), onSecondary: () => confirmRemoveAlt(a),
      }))}
      {canEdit && !done ? (
        <View style={styles.pills}>
          <ActionPill icon="search" label={t('stop.findBackup')} onPress={() => setPage('find')} />
          <ActionPill icon="plus" label={t('stop.addOwn')} onPress={() => setPage('custom')} />
        </View>
      ) : null}
    </>
  );

  const renderFind = () => {
    const results = (search.data?.items ?? []).map((v) => ({ ...listingAsStop(v), id: v.id }));
    return (
      <>
        <Back onPress={() => setPage('main')} title={t('stop.altsTitle')} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modes}>
          {ALT_MODES.map((m) => <Chip key={m.id} label={t(`stop.mode_${m.id}`)} selected={mode === m.id} onPress={() => setMode(m.id)} />)}
        </ScrollView>
        {!search.data?.hasLocation && search.data ? (
          <AppText variant="caption" color={colors.textMute} style={styles.lead}>{t('stop.noLocation')}</AppText>
        ) : null}
        {search.isLoading ? <ActivityIndicator accessibilityLabel={t('stop.loading')} color={colors.accent} style={styles.empty} />
          : search.isError ? <AppText variant="body" color={colors.danger} style={styles.empty}>{t('stop.searchErr')}</AppText>
          : search.data?.needsPrice ? <AppText variant="body" color={colors.textMute} style={styles.empty}>{t('stop.needsPrice')}</AppText>
          : results.length === 0 ? <AppText variant="body" color={colors.textMute} style={styles.empty}>{t('stop.noMatches')}</AppText>
          : results.map((r) => renderAltRow(r, {
            primaryLabel: t('stop.useInstead'), onPrimary: () => { setPending({ listing: r }); setPage('switch'); },
            secondaryLabel: t('stop.saveAsPlanB'), onSecondary: () => saveAsBackup({ id: r.targetId, kind: r.kind }),
          }))}
      </>
    );
  };

  const renderSwitch = () => {
    const target = pending?.alt ?? pending?.listing;
    const impact = switchImpact(items, stop.id, target);
    return (
      <>
        <Back onPress={() => setPage(pending?.alt ? 'planb' : 'find')} title={t('stop.quickSwitch')} />
        <View style={styles.compare}>
          <View style={styles.compareCol}>
            <AppText variant="caption" color={colors.textMute}>{t('stop.currentPlan')}</AppText>
            <AppText variant="bodySemi" numberOfLines={2}>{impact?.current.title ?? stop.title}</AppText>
            <AppText variant="meta" color={colors.textLo}>{impact?.current.cost.amount != null ? formatMoney(impact.current.cost.amount, currency) : t('stop.noPrice')}</AppText>
          </View>
          <Icon name="forward" size={18} color={colors.textMute} />
          <View style={styles.compareCol}>
            <AppText variant="caption" color={colors.accent}>{t('stop.newOption')}</AppText>
            <AppText variant="bodySemi" numberOfLines={2}>{target?.title}</AppText>
            <AppText variant="meta" color={colors.textLo}>{impact?.proposed.cost.amount != null ? formatMoney(impact.proposed.cost.amount, currency) : t('stop.noPrice')}</AppText>
          </View>
        </View>
        <View style={styles.kvBlock}>
          <Row label={t('stop.kCost')} value={impact?.costDelta != null ? formatDelta(impact.costDelta, currency) : t('stop.cantCompare')} tone={impact?.costDelta < 0 ? colors.success : undefined} />
          <Row label={t('stop.kTravel')} value={impact?.travelDeltaM != null
            ? `${t('stop.travelDelta', { sign: impact.travelDeltaM >= 0 ? '+' : '−', d: formatDistance(Math.abs(impact.travelDeltaM)) ?? '0 m' })}${impact.travelDeltaWalk ? t('stop.travelWalk', { n: Math.abs(impact.travelDeltaWalk) }) : ''}`
            : t('stop.travelUnknown')} />
          <Row label={t('stop.kSchedule')} value={impact?.scheduleAffected ? t('stop.mayStartLater', { s: impact.nextTitle }) : t('stop.sameTimes')} tone={impact?.scheduleAffected ? colors.accent : undefined} />
        </View>
        <View style={styles.keepRow}>
          <AppText variant="label" color={colors.textHi} style={{ flex: 1 }}>{t('stop.keepAsBackup', { s: stop.title ?? t('stop.currentPlace') })}</AppText>
          <Switch accessibilityLabel={t('stop.keepAsBackup', { s: stop.title ?? t('stop.currentPlace') })} value={keepOriginal} onValueChange={setKeepOriginal} trackColor={{ true: colors.accent, false: colors.line }} thumbColor="#fff" />
        </View>
        <Button label={doSwitch.isPending || addAlt.isPending ? t('stop.switching') : t('stop.switchTo', { s: target?.title ?? t('stop.thisOne') })} onPress={confirmSwitch} loading={busy} />
        <Button label={t('stop.keepCurrent')} variant="ghost" textColor={colors.textLo} onPress={() => { setPending(null); setPage('main'); }} style={{ marginTop: space.sm }} />
      </>
    );
  };

  const renderRole = () => (
    <>
      <Back onPress={() => setPage('main')} title={t('stop.roleTitle')} />
      {ROLES.map((r) => (
        <Pressable key={r} style={[styles.roleRow, stop.role === r && styles.roleOn]} onPress={() => canEdit && setRole(r)}
          disabled={!canEdit || busy} accessibilityRole="radio" aria-checked={stop.role === r}>
          <View style={{ flex: 1 }}>
            <AppText variant="bodySemi">{t(`stop.role_${r}`)}</AppText>
            <AppText variant="meta" color={colors.textLo}>{t(`stop.hint_${r}`)}</AppText>
          </View>
          {stop.role === r ? <Icon name="check" size={18} color={colors.accent} /> : null}
        </Pressable>
      ))}
    </>
  );

  const renderEdit = () => (
    <>
      <Back onPress={() => setPage('main')} title={t('stop.timeCost')} />
      <AppText variant="caption" color={colors.textMute}>{t('stop.startTime24')}</AppText>
      <TextInput style={styles.input} value={timeDraft} onChangeText={setTimeDraft} placeholder={t('stop.startTimePh')}
        placeholderTextColor={colors.textMute} keyboardType="numbers-and-punctuation" />
      <AppText variant="caption" color={colors.textMute}>{t('stop.howLong')}</AppText>
      <TextInput style={styles.input} value={durDraft} onChangeText={setDurDraft} placeholder={t('stop.howLongPh')} placeholderTextColor={colors.textMute} keyboardType="number-pad" />
      <AppText variant="caption" color={colors.textMute}>{t('stop.yourEstimate', { c: currency })}</AppText>
      <TextInput style={styles.input} value={costDraft} onChangeText={setCostDraft}
        placeholder={stop.pricePerPerson != null ? t('stop.listedPh', { v: formatMoney(stop.pricePerPerson, currency) }) : t('stop.optional')} placeholderTextColor={colors.textMute} keyboardType="numeric" />
      <AppText variant="caption" color={colors.textMute} style={styles.lead}>{t('stop.estimateNote')}</AppText>
      <Button label={t('stop.save')} onPress={saveDetails} loading={update.isPending} />
    </>
  );

  const renderCustom = () => (
    <>
      <Back onPress={() => setPage('planb')} title={t('stop.addOwnBackup')} />
      <CustomPlaceForm
        currency={currency}
        submitLabel={t('stop.saveAsPlanB')}
        busy={addAlt.isPending}
        onSubmit={(place) => addAlt.mutate(
          { itemId: stop.id, target: { type: 'custom', place }, rank: alternatives.length },
          { onSuccess: () => setPage('planb'), onError: fail('savePlace') },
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
      <Back onPress={() => setPage('main')} title={t('stop.askPurday')} />
      <AppText variant="caption" color={colors.textMute} style={styles.lead}>
        {t('stop.askLead', { s: stop.title ?? t('stop.thisStop') })}
      </AppText>
      <View style={styles.pills}>
        {ASK_OPTIONS.map((o) => (
          <ActionPill key={o.id} label={t(`stop.ask_${o.id}`)} onPress={() => askAbout(o.text)} />
        ))}
      </View>
      <AppText variant="caption" color={colors.textMute} style={styles.section}>{t('stop.orAsk')}</AppText>
      <TextInput style={styles.input} value={askDraft} onChangeText={setAskDraft}
        placeholder={t('stop.askPh')} placeholderTextColor={colors.textMute}
        onSubmitEditing={() => askAbout(askDraft)} returnKeyType="send" />
      <Button label={t('stop.ask')} onPress={() => askAbout(askDraft)} disabled={!askDraft.trim()} />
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
  const { t, isRTL } = useLocale();
  return (
    <View style={styles.backRow}>
      <TouchableOpacity onPress={onPress} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('stop.back')}>
        <Icon name="back" size={20} color={colors.textHi} />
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
  kvVal: { flex: 1, textAlign: TEXT_END },
  unverified: { marginTop: 2 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.sm },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase },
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
  altPrimary: { backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 7, paddingHorizontal: 12, minHeight: 32, justifyContent: 'center' },
  compare: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  compareCol: { flex: 1, gap: 3, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line },
  keepRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md },
  roleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, marginBottom: space.sm },
  roleOn: { borderColor: colors.accent },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.bgBase, paddingVertical: 11, paddingHorizontal: 14, fontSize: 15, fontFamily: fonts.body, color: colors.textHi, marginTop: 4, marginBottom: space.md },
});
