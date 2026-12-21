import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, TextInput, Pressable, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { conflictText } from '../../lib/planit/scenario';
import {
  applyOps, comparePlans, shiftOps, budgetCapOps, orderPlan, isActiveStop,
} from '../../lib/planit/scenario';
import { usePlanVersion, useApplyPlanChanges } from '../../lib/planit/hooks';
import { formatMoney, formatDelta } from '../../lib/money';

// What If? — explore a change without touching the real plan.
//
// A scenario is a list of CHANGES, each a group of the same ops the server's
// apply_plan_changes accepts. The preview runs them over an in-memory copy with the same
// maths the server's result will produce, and Apply sends them as one all-or-nothing
// call pinned to the plan_version the scenario was built on. If anyone edited the plan
// in the meantime, the server refuses the whole thing — a scenario never overwrites
// edits it did not see. Discard just forgets; nothing was ever written.

const SHIFTS = [-30, -15, 15, 30, 60];

export function WhatIfSheet({ visible, onClose, tripId, items, alternativesByItem, budget, currency, canEdit }) {
  const { t } = useLocale();
  const [changes, setChanges] = useState([]);   // [{ key, label, ops }]
  const [capDraft, setCapDraft] = useState('');
  const [picking, setPicking] = useState(null); // 'skip' | 'switch' | null
  const version = usePlanVersion(visible ? tripId : null);
  const apply = useApplyPlanChanges(tripId);
  const [baseVersion, setBaseVersion] = useState(null);

  useEffect(() => {
    if (visible) { setChanges([]); setCapDraft(''); setPicking(null); setBaseVersion(null); }
  }, [visible]);
  // Pin the version the moment the scenario is first built against.
  useEffect(() => {
    if (visible && baseVersion == null && version.data != null) setBaseVersion(version.data);
  }, [visible, baseVersion, version.data]);

  const allAlts = useMemo(() => {
    const m = new Map();
    alternativesByItem?.forEach((list) => list.forEach((a) => m.set(a.id, a)));
    return m;
  }, [alternativesByItem]);

  const ops = useMemo(() => changes.flatMap((c) => c.ops), [changes]);
  const preview = useMemo(
    () => applyOps(items, ops, { lookupAlt: (id) => allAlts.get(id) ?? null }),
    [items, ops, allAlts],
  );
  const cmp = useMemo(() => comparePlans(items, preview.items, { budget }), [items, preview.items, budget]);

  const open = orderPlan(preview.items).filter((it) => isActiveStop(it) && it.state !== 'completed' && !it.isPreview);
  const firstOpen = open[0] ?? null;

  const addChange = (key, label, newOps) => {
    if (!newOps.length) { Alert.alert(t('whatif.nothing'), t('whatif.nothingBody')); return; }
    setChanges((cur) => [...cur.filter((c) => c.key !== key), { key, label, ops: newOps }]);
    setPicking(null);
  };

  const onShift = (mins) => {
    const o = shiftOps(preview.items, mins, { fromItemId: firstOpen?.id ?? null, dayDate: firstOpen ? firstOpen.dayDate ?? null : undefined });
    addChange('shift', mins > 0 ? t('whatif.later', { n: mins }) : t('whatif.earlier', { n: -mins }), o);
  };

  const onCap = () => {
    const cap = Number(capDraft.replace(/[^\d.]/g, ''));
    if (!(cap > 0)) { Alert.alert(t('whatif.budget'), t('whatif.budgetErr')); return; }
    const r = budgetCapOps(preview.items, cap);
    if (!r.ops.length && r.fits) { Alert.alert(t('whatif.fits'), t('whatif.fitsBody', { v: formatMoney(r.total, currency) })); return; }
    addChange('cap', `${t('whatif.capLabel', { v: formatMoney(cap, currency) })}${r.fits ? '' : t('whatif.cantFit')}`, r.ops);
  };

  const onApply = () => {
    if (baseVersion == null) return;
    apply.mutate({ baseVersion, ops }, {
      onSuccess: () => { setChanges([]); onClose?.(); },
      onError: (e) => {
        Alert.alert(e?.code === 'STALE' ? t('whatif.stale') : t('whatif.applyErr'), errorText(e, t));
        if (e?.code === 'STALE') { setChanges([]); setBaseVersion(null); version.refetch(); }
      },
    });
  };

  const switchable = open.filter((it) => (alternativesByItem?.get(it.id)?.length ?? 0) > 0);

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <AppText variant="heading">{t('whatif.title')}</AppText>
        <AppText variant="label" color={colors.textLo} style={styles.lead}>
          {t('whatif.lead')}
        </AppText>

        {!canEdit ? (
          <AppText variant="body" color={colors.textMute}>{t('whatif.editorsOnly')}</AppText>
        ) : (
          <>
            <AppText variant="caption" color={colors.textMute}>{t('whatif.shift')}</AppText>
            <View style={styles.row}>
              {SHIFTS.map((m) => <Chip key={m} label={m > 0 ? `+${t('whatif.mins', { n: m })}` : t('whatif.mins', { n: m })} onPress={() => onShift(m)} />)}
            </View>

            <AppText variant="caption" color={colors.textMute}>{t('whatif.spendAtMost', { c: currency ?? '' })}</AppText>
            <View style={styles.capRow}>
              <TextInput style={styles.input} value={capDraft} onChangeText={setCapDraft} keyboardType="numeric"
                placeholder={t('whatif.capPh')} placeholderTextColor={colors.textMute} accessibilityLabel={t('whatif.capA11y')} />
              <Button label={t('whatif.try')} full={false} variant="secondary" onPress={onCap} />
            </View>
            <AppText variant="caption" color={colors.textMute} style={styles.hint}>
              {t('whatif.capHint')}
            </AppText>

            <View style={styles.row}>
              <Chip label={t('whatif.skipAStop')} selected={picking === 'skip'} onPress={() => setPicking(picking === 'skip' ? null : 'skip')} />
              {switchable.length ? <Chip label={t('whatif.useBackup')} selected={picking === 'switch'} onPress={() => setPicking(picking === 'switch' ? null : 'switch')} /> : null}
            </View>

            {picking === 'skip' ? open.filter((it) => it.role !== 'must_visit').map((it) => (
              <Pressable key={it.id} style={styles.pick} onPress={() => addChange(`skip:${it.id}`, t('whatif.skipX', { s: it.title }), [{ op: 'skip', item: it.id }])}
                accessibilityRole="button" accessibilityLabel={t('whatif.skipX', { s: it.title })}>
                <AppText variant="bodySemi" numberOfLines={1} style={{ flex: 1 }}>{it.title}</AppText>
                <Icon name="plus" size={16} color={colors.textLo} />
              </Pressable>
            )) : null}

            {picking === 'switch' ? switchable.map((it) => (alternativesByItem.get(it.id) ?? []).map((a) => (
              <Pressable key={a.id} style={styles.pick}
                onPress={() => addChange(`switch:${it.id}`, `${it.title} → ${a.title}`, [{ op: 'switch', item: it.id, alt: a.id, keep: true }])}
                accessibilityRole="button" accessibilityLabel={t('whatif.useXInstead', { a: a.title, s: it.title })}>
                <AppText variant="label" numberOfLines={1} style={{ flex: 1 }}>{it.title} → {a.title}</AppText>
                <Icon name="plus" size={16} color={colors.textLo} />
              </Pressable>
            ))) : null}

            {changes.length ? (
              <>
                <AppText variant="caption" color={colors.textMute} style={styles.section}>{t('whatif.scenario')}</AppText>
                {changes.map((c) => (
                  <View key={c.key} style={styles.change}>
                    <AppText variant="label" style={{ flex: 1 }}>{c.label}</AppText>
                    <TouchableOpacity onPress={() => setChanges((cur) => cur.filter((x) => x.key !== c.key))} hitSlop={8}
                      accessibilityRole="button" accessibilityLabel={t('whatif.removeChange', { c: c.label })}>
                      <Icon name="close" size={16} color={colors.textLo} />
                    </TouchableOpacity>
                  </View>
                ))}

                <View style={styles.impact}>
                  <Impact label={t('whatif.kCost')} value={
                    cmp.costDelta === 0 ? t('whatif.noChange')
                      : `${t('whatif.total', { d: formatDelta(cmp.costDelta, currency), v: formatMoney(cmp.after.total, currency) })}${cmp.after.unpriced ? t('whatif.plusUnpriced', { n: cmp.after.unpriced }) : ''}`
                  } tone={cmp.costDelta < 0 ? colors.success : undefined} />
                  {cmp.after.budget != null ? (
                    <Impact label={t('whatif.kBudget')} value={cmp.after.overBudget ? t('whatif.overBy', { v: formatMoney(-cmp.after.remaining, currency) }) : t('whatif.left', { v: formatMoney(cmp.after.remaining, currency) })}
                      tone={cmp.after.overBudget ? colors.danger : colors.success} />
                  ) : null}
                  <Impact label={t('whatif.kStops')} value={cmp.stopDelta === 0 ? `${cmp.after.stops}` : `${cmp.before.stops} → ${cmp.after.stops}`} />
                  <Impact label={t('whatif.kFinish')} value={cmp.finishBefore || cmp.finishAfter
                    ? `${cmp.finishBefore ?? '—'} → ${cmp.finishAfter ?? '—'}` : t('whatif.finishUnknown')} />
                  {cmp.newConflicts.map((c) => <Impact key={`n${c.itemId}`} label={t('whatif.kClash')} value={conflictText(c, t)} tone={colors.danger} />)}
                  {cmp.resolvedConflicts.map((c) => <Impact key={`r${c.itemId}`} label={t('whatif.kFixed')} value={conflictText(c, t)} tone={colors.success} />)}
                  {cmp.droppedMustVisit.length ? <Impact label={t('whatif.kMust')} value={t('whatif.drops', { s: cmp.droppedMustVisit.map((x) => x.title).join(', ') })} tone={colors.danger} /> : null}
                  {preview.errors.length ? <Impact label={t('whatif.kCant')} value={preview.errors.join('; ')} tone={colors.danger} /> : null}
                </View>

                <Button label={apply.isPending ? t('whatif.applying') : t('whatif.apply')} onPress={onApply}
                  loading={apply.isPending} disabled={baseVersion == null || preview.errors.length > 0} />
                <Button label={t('whatif.discard')} variant="ghost" textColor={colors.textLo} onPress={() => setChanges([])} style={{ marginTop: space.sm }} />
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

function Impact({ label, value, tone }) {
  return (
    <View style={styles.kv}>
      <AppText variant="caption" color={colors.textMute} style={styles.kvLabel}>{label}</AppText>
      <AppText variant="label" color={tone ?? colors.textHi} style={{ flex: 1 }}>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 600 },
  lead: { marginTop: 4, marginBottom: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: 6, marginBottom: space.md },
  capRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: 6 },
  hint: { marginTop: 6, marginBottom: space.md },
  input: { flex: 1, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, backgroundColor: colors.bgBase, paddingVertical: 10, paddingHorizontal: 14, fontSize: 15, fontFamily: fonts.body, color: colors.textHi },
  pick: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, marginBottom: 6 },
  section: { marginTop: space.md, marginBottom: 6 },
  change: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  impact: { gap: 8, marginVertical: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line },
  kv: { flexDirection: 'row', gap: space.md },
  kvLabel: { width: 78 },
});
