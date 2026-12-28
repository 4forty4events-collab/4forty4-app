import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, useLayout } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';
import { useOpenOutings } from '../../lib/coordination/joining';
import { CoverImage } from '../ui/CoverImage';
import { Icon } from '../ui/Icon';
import { Avatar } from '../social/PostCard';

// Public outings that can be joined. `showEmpty` says so when there are none (Outings tab);
// elsewhere the section is simply absent.
export function OpenOutings({ navigation, market = null, hostId = null, userId = null, showEmpty = false, hideJoined = false, limit = 12, title, style }) {
  const { t, language } = useLocale();
  const { isDesktop } = useLayout();
  const { data, isSuccess } = useOpenOutings({ market, hostId, userId, limit });
  const rows = (data ?? []).filter((o) => !hideJoined || !o.joined);
  if (!isSuccess || (!rows.length && !showEmpty)) return null;
  const when = (o) => (o.live ? t('out.liveNow') : o.startDate ? new Date(`${o.startDate}T00:00:00`).toLocaleDateString(intlLocale(language), { weekday: 'short', day: 'numeric', month: 'short' }) : t('join.noDate'));
  return (
    <View style={[styles.wrap, style]}>
      <AppText variant="title" accessibilityRole="header">{title ?? t('join.findTitle')}</AppText>
      <AppText variant="meta" color={colors.textLo} style={styles.sub}>{t(rows.length ? 'join.findSub' : 'join.findNone')}</AppText>
      <View style={isDesktop ? styles.grid : null}>
        {rows.map((o) => (
          <Pressable key={o.id} onPress={() => navigation.navigate('TripWorkspace', { tripId: o.id })} accessibilityRole="button" style={({ hovered, pressed }) => [styles.row, o.cover && styles.rowPhoto, isDesktop && styles.cell, (hovered || pressed) && styles.on]}>
            {o.cover ? <CoverImage uri={o.cover} style={styles.photo} fallbackColor={colors.forest} /> : <View style={[styles.pic, styles.noPic]}><Icon name="people" size={24} color={colors.onForest ?? colors.onPhoto} /></View>}
            <View style={[styles.words, o.cover && { flexGrow: 0, flexBasis: 'auto' }]}>
              <AppText variant="heading" numberOfLines={2}>{o.title}</AppText>
              <AppText variant="meta" color={colors.textLo}>{[when(o), o.people === 1 ? t('join.going1') : t('join.goingN', { n: o.people })].join(' · ')}</AppText>
              <View style={styles.host}><Avatar url={o.host.avatarUrl} name={o.host.name} size={22} /><AppText variant="meta" numberOfLines={1} style={{ flexShrink: 1 }}>{o.host.name ?? t('ppl.explorer')}</AppText></View>
            </View>
            <View style={[styles.tag, o.joined && styles.tagOn]}><AppText variant="label" color={o.joined ? colors.textLo : colors.onAccent}>{t(o.joined ? 'join.going' : 'join.joinShort')}</AppText></View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: space.xxl },
  sub: { marginTop: 2, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.xxl },
  cell: { flexGrow: 1, flexBasis: '45%', maxWidth: '49%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.base, paddingVertical: space.base, borderTopWidth: 1, borderTopColor: colors.line },
  rowPhoto: { flexDirection: 'column', alignItems: 'stretch', gap: space.md, borderTopWidth: 0 }, photo: { width: '100%', height: 190, borderRadius: radius.sm },
  on: { borderTopColor: colors.textHi },
  pic: { width: 72, height: 72, borderRadius: radius.sm },
  noPic: { backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0, gap: 4 },
  host: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tag: { backgroundColor: colors.accent, borderRadius: radius.sm, paddingHorizontal: space.md, minHeight: 36, justifyContent: 'center' },
  tagOn: { backgroundColor: 'transparent' },
});
