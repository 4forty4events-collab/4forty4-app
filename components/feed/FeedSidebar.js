// Desktop Feed context column. On a phone these live behind taps (the + button,
// Discover's rows); a desktop has room to keep them beside the posts. Everything here
// is a real query: people recently active in your market, events listed for the next
// days. Sections with no rows are left out rather than shown empty.
import React, { useMemo } from 'react';
import { View, Pressable, Image, ScrollView, StyleSheet } from 'react-native';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { Button } from '../ui/Button';
import { useActiveTravelers } from '../../lib/social/hooks';
import { useProgramme } from '../../lib/events/useProgramme';
import { eventBucket, eventWhen, eventWhere } from '../../lib/events/status';
import { intlLocale } from '../../lib/i18n/intl';
import { useLocale } from '../../providers/LocaleProvider';
import { imageVariant } from '../../lib/images/variants';

function Card({ title, children, action }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <AppText variant="heading">{title}</AppText>
        {action}
      </View>
      {children}
    </View>
  );
}

export function FeedSidebar({ navigation, userId, market, onCreate }) {
  const { t, isRTL, language } = useLocale();
  const { data: people = [] } = useActiveTravelers(market, userId);
  // The programme the rest of the Feed reads: what is still ahead, soonest first.
  const { data } = useProgramme(market); const events = useMemo(() => (data ?? []).filter((e) => ['today', 'week', 'later'].includes(eventBucket(e))), [data]);

  return (
    <ScrollView style={styles.col} contentContainerStyle={styles.colContent} showsVerticalScrollIndicator={false}>
      <Card title={t('feed.sideT')}>
        <AppText variant="body" color={colors.textLo}>{t('feed.sideB')}</AppText>
        <Button label={userId ? t('feed.postMoment') : t('feed.signPost')} onPress={onCreate} />
      </Card>

      {events.length ? (
        <Card
          title={t('feed.coming')}
          action={<Pressable onPress={() => navigation.navigate('DailyPulse')} hitSlop={8} accessibilityRole="link"><AppText variant="label" color={colors.accent2}>{t('feed.allEvents')}</AppText></Pressable>}
        >
          {events.slice(0, 4).map((e) => (
            <Pressable
              key={`${e.kind}-${e.id}`}
              onPress={() => navigation.navigate('ListingDetail', { item: e })}
              accessibilityRole="link"
              style={({ hovered }) => [styles.row, hovered && styles.rowHover]}
            >
              <Icon name="calendar" size={16} color={colors.accent} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="bodySemi" numberOfLines={1}>{e.title}</AppText>
                <AppText variant="caption" color={colors.textMute} numberOfLines={1}>
                  {[eventWhen(e, intlLocale(language)), eventWhere(e, t)].filter(Boolean).join(' · ')}
                </AppText>
              </View>
            </Pressable>
          ))}
        </Card>
      ) : null}

      {people.length ? (
        <Card title={t('feed.active')}>
          {people.slice(0, 6).map((p) => (
            <Pressable
              key={p.id}
              onPress={() => navigation.navigate('PublicProfile', { userId: p.id })}
              accessibilityRole="link"
              accessibilityLabel={t('feed.profileOf', { n: p.full_name || t('ui.traveler') })}
              style={({ hovered }) => [styles.row, hovered && styles.rowHover]}
            >
              {p.avatar_url
                ? <Image source={{ uri: imageVariant(p.avatar_url, 'card') }} style={styles.avatar} />
                : <View style={[styles.avatar, styles.avatarFallback]}><AppText variant="label">{(p.full_name || 'T').slice(0, 1).toUpperCase()}</AppText></View>}
              <AppText variant="bodyMed" numberOfLines={1} style={{ flex: 1 }}>{p.full_name || t('ui.traveler')}</AppText>
              <Icon name="forward" size={16} color={colors.textMute} />
            </Pressable>
          ))}
        </Card>
      ) : null}

      <View style={styles.links}>
        {[[t('feed.safety'), 'Safety'], [t('feed.help'), 'Support'], [t('feed.about'), 'About']].map(([label, route]) => (
          <Pressable key={route} onPress={() => navigation.navigate(route)} accessibilityRole="link" hitSlop={6}>
            <AppText variant="meta" color={colors.textMute}>{label}</AppText>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  col: { width: 340, flexGrow: 0, borderStartWidth: 1, borderStartColor: colors.line },
  colContent: { padding: space.lg, gap: space.base },
  card: { gap: space.sm, padding: space.base, borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8, paddingHorizontal: 6, borderRadius: radius.md },
  rowHover: { backgroundColor: colors.bgElevated2 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.bgElevated2 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: space.base, paddingHorizontal: 4 },
});
