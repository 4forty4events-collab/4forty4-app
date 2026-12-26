import React, { useEffect, useState } from 'react';
import { fitSheet } from '../ui/KeyboardAwareView';
import { Modal, View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { Chip } from '../ui/Chip';
import { CATEGORY_COLORS, categoryLabel } from '../../lib/categories';
import { useLocale } from '../../providers/LocaleProvider';
import { catText } from '../moment/RouteTimeline';

export const DEFAULT_FILTERS = { kind: 'all', category: 'all', sort: 'relevance' };

// 'people' is handled by the SCREEN, not by the discover RPC: people come from
// search_people(), which enforces profile_visibility and blocks server-side. The venue
// /event query is skipped entirely when this is selected.
const KINDS = ['all', 'venue', 'event', 'people'];
const SORTS = ['relevance', 'rating', 'distance', 'recent'];

// Advanced filters for search — kind, sort, and category, all of which the `discover`
// RPC already understands (so results stay correctly paginated, not client-filtered).
// Edits a draft and applies on confirm, so backing out changes nothing.
export function SearchFilterSheet({ visible, filters, facets = [], hasLocation, onApply, onClose }) {
  const [draft, setDraft] = useState(filters ?? DEFAULT_FILTERS);
  useEffect(() => { if (visible) setDraft(filters ?? DEFAULT_FILTERS); }, [visible, filters]);

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const { t } = useLocale();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <View style={styles.headRow}>
          <AppText variant="title" accessibilityRole="header">{t('srch.filters')}</AppText>
          <TouchableOpacity accessibilityRole="button" onPress={() => setDraft(DEFAULT_FILTERS)}><AppText variant="label" color={colors.accent2}>{t('srch.reset')}</AppText></TouchableOpacity>
        </View>

        <AppText variant="caption" color={colors.textMute} style={styles.label}>{t('srch.show')}</AppText>
        <View style={styles.segment}>
          {KINDS.map((k) => (
            <TouchableOpacity key={k} accessibilityRole="button" aria-pressed={draft.kind === k} style={[styles.segItem, draft.kind === k && styles.segItemOn]} onPress={() => set({ kind: k })}>
              <AppText variant="label" color={draft.kind === k ? colors.textHi : colors.textLo}>{t(`srch.k_${k}`)}</AppText>
            </TouchableOpacity>
          ))}
        </View>

        <AppText variant="caption" color={colors.textMute} style={styles.label}>{t('srch.sortBy')}</AppText>
        <View style={styles.wrapRow}>
          {SORTS.map((s) => {
            const disabled = s === 'distance' && !hasLocation;
            return (
              <Chip key={s} label={disabled ? `${t(`srch.s_${s}`)} ${t('srch.needsLoc')}` : t(`srch.s_${s}`)} selected={draft.sort === s} onPress={() => !disabled && set({ sort: s })} style={disabled ? styles.disabled : null} />
            );
          })}
        </View>

        <AppText variant="caption" color={colors.textMute} style={styles.label}>{t('srch.category')}</AppText>
        <ScrollView style={styles.catScroll} contentContainerStyle={styles.wrapRow}>
          <Chip label={t('srch.all')} selected={draft.category === 'all'} onPress={() => set({ category: 'all' })} />
          {facets.map(({ category: c }) => (
            <Chip key={c} label={catText(c, t)} tint={CATEGORY_COLORS[c]} selected={draft.category === c} onPress={() => set({ category: c })} />
          ))}
        </ScrollView>

        <TouchableOpacity accessibilityRole="button" style={styles.apply} onPress={() => { onApply(draft); onClose(); }}>
          <AppText variant="bodySemi" color={colors.onAccent}>{t('srch.apply')}</AppText>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: tint(colors.shade, 0.6) },
  sheet: { ...fitSheet, position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: colors.bgElevated, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderTopWidth: 1, borderColor: colors.line, padding: space.lg, paddingBottom: space.xxl },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: space.base },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { marginTop: space.base, marginBottom: space.sm },
  segment: { flexDirection: 'row', backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 3 },
  segItem: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: radius.sm },
  segItemOn: { backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  catScroll: { maxHeight: 140 },
  disabled: { opacity: 0.4 },
  apply: { marginTop: space.lg, backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center' },
});
