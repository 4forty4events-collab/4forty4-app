import React, { useEffect, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { AppText, colors, space, radius } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { ROLES, ROLE_LABEL, ROLE_HINT, orderPlan } from '../../lib/planit/scenario';
import { CustomPlaceForm } from './CustomPlaceForm';

// My Picks — add a place you chose, and say where it goes and how much it matters.
// The placement (after which stop) and role are chosen first; then the place comes
// either from Purday's catalog (the existing picker) or is typed in by you. The screen
// commits it through apply_plan_changes so the insert and the renumber are one write.

export function AddPlaceSheet({ visible, onClose, items, currency, busy, onPickCatalog, onSubmitCustom }) {
  const { t, isRTL } = useLocale();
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
            <Pressable style={styles.back} onPress={() => setPage('main')} accessibilityRole="button" accessibilityLabel={t('addp.back')}>
              <Icon name={isRTL ? 'chevronRight' : 'chevronLeft'} size={20} color={colors.textHi} />
              <AppText variant="heading">{t('addp.ownPlace')}</AppText>
            </Pressable>
            <CustomPlaceForm currency={currency} busy={busy} submitLabel="Add to plan"
              onSubmit={(place) => onSubmitCustom?.(place, { role, after })} />
          </>
        ) : (
          <>
            <AppText variant="heading">{t('addp.title')}</AppText>

            <AppText variant="caption" color={colors.textMute} style={styles.section}>{t('addp.howImportant')}</AppText>
            <View style={styles.row}>
              {ROLES.map((r) => <Chip key={r} label={t(`stop.role_${r}`)} selected={role === r} onPress={() => setRole(r)} />)}
            </View>
            <AppText variant="caption" color={colors.textLo}>{t(`stop.hint_${role}`)}</AppText>

            <AppText variant="caption" color={colors.textMute} style={styles.section}>{t('addp.where')}</AppText>
            <View style={styles.row}>
              <Chip label={t('addp.atEnd')} selected={after == null} onPress={() => setAfter(null)} />
              {ordered.map((it) => (
                <Chip key={it.id} label={t('addp.afterX', { s: it.title ?? t('addp.stop') })} selected={after === it.id} onPress={() => setAfter(it.id)} />
              ))}
            </View>

            <Button label={t('addp.fromPurday')} onPress={() => onPickCatalog?.({ role, after })} style={styles.btn} />
            <Button label={t('addp.notInPurday')} variant="secondary" onPress={() => setPage('custom')} style={styles.btn} />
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
