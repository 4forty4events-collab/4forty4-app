// "Your next idea": one place given real room and four more, each a different kind of thing to do,
// each with the reason it is here. Not what is nearest and not what is open: that is Tonight's job.
import React, { useEffect } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { CoverImage } from '../ui/CoverImage';
import { Icon } from '../ui/Icon';
import { CATEGORY_COLORS } from '../../lib/categories';
import { AppText, colors, space, radius } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { reasonLine, townOf } from '../../lib/experience/words';
import { noteShown } from '../../lib/experience/memory';
import { dayKey } from '../../lib/experience/compose';

export function NextIdea({ rows, now, sunset, personal, onPressItem, onAnother, wide }) {
  const { t, language } = useLocale(); const ids = (rows ?? []).map((r) => r.item.id).join();
  useEffect(() => { if (personal && ids) noteShown(ids.split(','), dayKey(now)); }, [ids, personal]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rows) return <View style={[styles.leadImg, wide && styles.leadImgWide, styles.blank]} />;
  const [lead, ...rest] = rows; if (!lead) return null;
  const where = (it) => [it.category ? t(`now.c_${it.category}`) : null, townOf(it, t)].filter(Boolean).join(' · '); const why = (r) => reasonLine(r, t, { language, sunset });
  return (
    <View style={!wide && { paddingBottom: space.base }}>
      <View style={[styles.head, !wide && styles.inset]}>
        <View style={{ flex: 1 }}>
          <AppText variant="title" accessibilityRole="header">{t('xp.idea')}</AppText>
          <AppText variant="meta" color={colors.textLo}>{t('xp.ideaB')}</AppText>
        </View>
        <Pressable onPress={onAnother} accessibilityRole="button" style={styles.other}><AppText variant="label" color={colors.accent2}>{t('xp.another')}</AppText></Pressable>
      </View>
      <View style={wide ? styles.wide : null}>
        <Pressable onPress={() => onPressItem?.(lead.item)} accessibilityRole="button" style={({ pressed }) => [wide && styles.leadCol, pressed && styles.pressed]}>
          <CoverImage uri={lead.item.imageUrl} variant="hero" style={[styles.leadImg, wide && styles.leadImgWide]} fallbackColor={CATEGORY_COLORS[lead.item.category] ?? CATEGORY_COLORS.other} />
          <View style={[styles.leadWords, !wide && styles.inset]}>
            <AppText variant="display" numberOfLines={2}>{lead.item.title}</AppText>
            <AppText variant="label" color={colors.accent}>{why(lead)}</AppText>
            <AppText variant="body" color={colors.textLo}>{where(lead.item)}</AppText>
          </View>
        </Pressable>
        <View style={wide ? styles.listCol : styles.inset}>
          {rest.map((r) => (
            <Pressable key={r.item.id} onPress={() => onPressItem?.(r.item)} accessibilityRole="button" style={({ pressed, hovered }) => [styles.row, hovered && styles.rowOn, pressed && styles.pressed]}>
              <CoverImage uri={r.item.imageUrl} style={styles.thumb} fallbackColor={CATEGORY_COLORS[r.item.category] ?? CATEGORY_COLORS.other} />
              <View style={styles.rowWords}>
                <AppText variant="heading" numberOfLines={2}>{r.item.title}</AppText>
                <AppText variant="label" color={colors.accent} numberOfLines={2}>{why(r)}</AppText>
                <AppText variant="meta" color={colors.textLo} numberOfLines={1}>{where(r.item)}</AppText>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginBottom: space.md }, other: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  wide: { flexDirection: 'row', gap: space.xxl }, leadCol: { flex: 1.6 }, listCol: { flex: 1 }, inset: { paddingHorizontal: space.base }, pressed: { opacity: 0.8 },
  leadImg: { width: '100%', height: 280, backgroundColor: colors.bgElevated2 }, leadImgWide: { height: 400, borderRadius: radius.sm }, blank: { marginBottom: space.xl }, leadWords: { paddingTop: space.base, paddingBottom: space.sm, gap: space.xs },
  row: { flexDirection: 'row', gap: space.base, alignItems: 'center', paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.line }, rowOn: { borderTopColor: colors.textHi }, rowWords: { flex: 1, minWidth: 0, gap: 1 }, thumb: { width: 96, height: 84, borderRadius: radius.sm },
});
