import React, { useEffect, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { AppText, colors, space, radius } from '../../lib/theme';
import { ROLES, ROLE_LABEL, ROLE_HINT, orderPlan } from '../../lib/planit/scenario';
import { CustomPlaceForm } from './CustomPlaceForm';

// My Picks — add a place you chose, and say where it goes and how much it matters.
// The placement (after which stop) and role are chosen first; then the place comes
// either from Purday's catalog (the existing picker) or is typed in by you. The screen
// commits it through apply_plan_changes so the insert and the renumber are one write.

export function AddPlaceSheet({ visible, onClose, items, currency, busy, onPickCatalog, onSubmitCustom }) {
  const [role, setRole] = useState('primary');
  const [after, setAfter] = useState(null);      // item id, or null = end of plan
  const [page, setPage] = useState('main');

  useEffect(() => { if (visible) { setRole('primary'); setAfter(null); setPage('main'); } }, [visible]);

  const ordered = orderPlan(items ?? []).filter((it) => it.state !== 'cancelled');

  return (
    <Sheet visible={visible} onClose={onClose}>
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {page === 'custom' ? (
          <>
            <Pressable style={styles.back} onPress={() => setPage('main')} accessibilityRole="button" accessibilityLabel="Back">
              <Icon name="chevronLeft" size={20} color={colors.textHi} />
              <AppText variant="heading">Your own place</AppText>
            </Pressable>
            <CustomPlaceForm currency={currency} busy={busy} submitLabel="Add to plan"
              onSubmit={(place) => onSubmitCustom?.(place, { role, after })} />
          </>
        ) : (
          <>
            <AppText variant="heading">Add a place</AppText>

            <AppText variant="caption" color={colors.textMute} style={styles.section}>HOW IMPORTANT</AppText>
            <View style={styles.row}>
              {ROLES.map((r) => <Chip key={r} label={ROLE_LABEL[r]} selected={role === r} onPress={() => setRole(r)} />)}
            </View>
            <AppText variant="caption" color={colors.textLo}>{ROLE_HINT[role]}</AppText>

            <AppText variant="caption" color={colors.textMute} style={styles.section}>WHERE IN THE DAY</AppText>
            <View style={styles.row}>
              <Chip label="At the end" selected={after == null} onPress={() => setAfter(null)} />
              {ordered.map((it) => (
                <Chip key={it.id} label={`After ${it.title ?? 'stop'}`} selected={after === it.id} onPress={() => setAfter(it.id)} />
              ))}
            </View>

            <Button label="Choose from Purday" onPress={() => onPickCatalog?.({ role, after })} style={styles.btn} />
            <Button label="Add a place Purday doesn’t have" variant="secondary" onPress={() => setPage('custom')} style={styles.btn} />
          </>
        )}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 600 },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  section: { marginTop: space.md, marginBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: 6 },
  btn: { marginTop: space.md },
  pad: { borderRadius: radius.md },
});
