import React, { useEffect, useMemo, useState } from 'react';
import { View, ScrollView, TextInput, Pressable, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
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
    if (!newOps.length) { Alert.alert('Nothing to change', 'No stop in the plan is affected by that.'); return; }
    setChanges((cur) => [...cur.filter((c) => c.key !== key), { key, label, ops: newOps }]);
    setPicking(null);
  };

  const onShift = (mins) => {
    const o = shiftOps(preview.items, mins, { fromItemId: firstOpen?.id ?? null, dayDate: firstOpen ? firstOpen.dayDate ?? null : undefined });
    addChange('shift', mins > 0 ? `Start ${mins} min later` : `Start ${-mins} min earlier`, o);
  };

  const onCap = () => {
    const cap = Number(capDraft.replace(/[^\d.]/g, ''));
    if (!(cap > 0)) { Alert.alert('Budget', 'Enter an amount greater than zero.'); return; }
    const r = budgetCapOps(preview.items, cap);
    if (!r.ops.length && r.fits) { Alert.alert('Already fits', `The priced stops already come to ${formatMoney(r.total, currency)} or less.`); return; }
    addChange('cap', `Spend at most ${formatMoney(cap, currency)}${r.fits ? '' : ' (can’t fully fit)'}`, r.ops);
  };

  const onApply = () => {
    if (baseVersion == null) return;
    apply.mutate({ baseVersion, ops }, {
      onSuccess: () => { setChanges([]); onClose?.(); },
      onError: (e) => {
        Alert.alert(e?.code === 'STALE' ? 'The plan changed' : 'Could not apply', String(e?.message ?? e));
        if (e?.code === 'STALE') { setChanges([]); setBaseVersion(null); version.refetch(); }
      },
    });
  };

  const switchable = open.filter((it) => (alternativesByItem?.get(it.id)?.length ?? 0) > 0);

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <AppText variant="heading">What if…?</AppText>
        <AppText variant="label" color={colors.textLo} style={styles.lead}>
          Try changes here. Your plan stays exactly as it is until you apply them.
        </AppText>

        {!canEdit ? (
          <AppText variant="body" color={colors.textMute}>Only the outing’s owner and editors can change the plan.</AppText>
        ) : (
          <>
            <AppText variant="caption" color={colors.textMute}>SHIFT THE REST OF THE DAY</AppText>
            <View style={styles.row}>
              {SHIFTS.map((m) => <Chip key={m} label={m > 0 ? `+${m} min` : `${m} min`} onPress={() => onShift(m)} />)}
            </View>

            <AppText variant="caption" color={colors.textMute}>SPEND AT MOST ({currency ?? ''})</AppText>
            <View style={styles.capRow}>
              <TextInput style={styles.input} value={capDraft} onChangeText={setCapDraft} keyboardType="numeric"
                placeholder="e.g. 3000" placeholderTextColor={colors.textMute} accessibilityLabel="Budget cap" />
              <Button label="Try" full={false} variant="secondary" onPress={onCap} />
            </View>
            <AppText variant="caption" color={colors.textMute} style={styles.hint}>
              Drops optional stops first, then flexible ones. Must-visit and completed stops are never dropped.
            </AppText>

            <View style={styles.row}>
              <Chip label="Skip a stop" selected={picking === 'skip'} onPress={() => setPicking(picking === 'skip' ? null : 'skip')} />
              {switchable.length ? <Chip label="Use a backup" selected={picking === 'switch'} onPress={() => setPicking(picking === 'switch' ? null : 'switch')} /> : null}
            </View>

            {picking === 'skip' ? open.filter((it) => it.role !== 'must_visit').map((it) => (
              <Pressable key={it.id} style={styles.pick} onPress={() => addChange(`skip:${it.id}`, `Skip ${it.title}`, [{ op: 'skip', item: it.id }])}
                accessibilityRole="button" accessibilityLabel={`Skip ${it.title}`}>
                <AppText variant="bodySemi" numberOfLines={1} style={{ flex: 1 }}>{it.title}</AppText>
                <Icon name="plus" size={16} color={colors.textLo} />
              </Pressable>
            )) : null}

            {picking === 'switch' ? switchable.map((it) => (alternativesByItem.get(it.id) ?? []).map((a) => (
              <Pressable key={a.id} style={styles.pick}
                onPress={() => addChange(`switch:${it.id}`, `${it.title} → ${a.title}`, [{ op: 'switch', item: it.id, alt: a.id, keep: true }])}
                accessibilityRole="button" accessibilityLabel={`Use ${a.title} instead of ${it.title}`}>
                <AppText variant="label" numberOfLines={1} style={{ flex: 1 }}>{it.title} → {a.title}</AppText>
                <Icon name="plus" size={16} color={colors.textLo} />
              </Pressable>
            ))) : null}

            {changes.length ? (
              <>
                <AppText variant="caption" color={colors.textMute} style={styles.section}>THIS SCENARIO</AppText>
                {changes.map((c) => (
                  <View key={c.key} style={styles.change}>
                    <AppText variant="label" style={{ flex: 1 }}>{c.label}</AppText>
                    <TouchableOpacity onPress={() => setChanges((cur) => cur.filter((x) => x.key !== c.key))} hitSlop={8}
                      accessibilityRole="button" accessibilityLabel={`Remove change: ${c.label}`}>
                      <Icon name="close" size={16} color={colors.textLo} />
                    </TouchableOpacity>
                  </View>
                ))}

                <View style={styles.impact}>
                  <Impact label="COST" value={
                    cmp.costDelta === 0 ? 'No change'
                      : `${formatDelta(cmp.costDelta, currency)} · ${formatMoney(cmp.after.total, currency)} total${cmp.after.unpriced ? ` + ${cmp.after.unpriced} unpriced` : ''}`
                  } tone={cmp.costDelta < 0 ? colors.success : undefined} />
                  {cmp.after.budget != null ? (
                    <Impact label="BUDGET" value={cmp.after.overBudget ? `Over by ${formatMoney(-cmp.after.remaining, currency)}` : `${formatMoney(cmp.after.remaining, currency)} left`}
                      tone={cmp.after.overBudget ? colors.danger : colors.success} />
                  ) : null}
                  <Impact label="STOPS" value={cmp.stopDelta === 0 ? `${cmp.after.stops}` : `${cmp.before.stops} → ${cmp.after.stops}`} />
                  <Impact label="FINISH" value={cmp.finishBefore || cmp.finishAfter
                    ? `${cmp.finishBefore ?? '—'} → ${cmp.finishAfter ?? '—'}` : 'Unknown — add times and durations to see this'} />
                  {cmp.newConflicts.map((c) => <Impact key={`n${c.itemId}`} label="CLASH" value={c.text} tone={colors.danger} />)}
                  {cmp.resolvedConflicts.map((c) => <Impact key={`r${c.itemId}`} label="FIXED" value={c.text} tone={colors.success} />)}
                  {cmp.droppedMustVisit.length ? <Impact label="MUST-VISIT" value={`Drops ${cmp.droppedMustVisit.map((x) => x.title).join(', ')}`} tone={colors.danger} /> : null}
                  {preview.errors.length ? <Impact label="CAN’T" value={preview.errors.join('; ')} tone={colors.danger} /> : null}
                </View>

                <Button label={apply.isPending ? 'Applying…' : 'Apply to my plan'} onPress={onApply}
                  loading={apply.isPending} disabled={baseVersion == null || preview.errors.length > 0} />
                <Button label="Discard" variant="ghost" textColor={colors.textLo} onPress={() => setChanges([])} style={{ marginTop: space.sm }} />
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
