import React, { useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { AppText, colors, space, radius, type, useLayout } from '../../lib/theme';
import { dropStatus } from '../../lib/events/status';
import { useLocale } from '../../providers/LocaleProvider';
import { CoverImage } from '../ui/CoverImage';
import { Button } from '../ui/Button';
import { EventStatus } from '../events/EventStatus';

// A Drop is a fixed number of spots, so that number is what you see: one mark per spot,
// lime while it's free. It fills as people really claim (realtime), and says nothing about
// demand beyond that count.
const pad = (n) => String(n).padStart(2, '0');
function clock(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  return [h, Math.floor((s % 3600) / 60), s % 60].map(pad).join(':');
}

function Spots({ total, left }) {
  return (
    <View style={styles.spots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: total }, (_, i) => <View key={i} style={[styles.spot, i < total - left && styles.spotTaken]} />)}
    </View>
  );
}

export function DropHero({ state }) {
  const { t } = useLocale();
  const { isDesktop } = useLayout();
  const { drop, phase, msRemaining, remaining, claiming, claimResult, actionError, claim, remind, waitlist } = state;
  const [reminded, setReminded] = useState(false);
  const [phone, setPhone] = useState('');
  const [listed, setListed] = useState(false);
  if (!drop || !phase) return null;

  const total = drop.allocation;
  const teaser = phase === 'teaser';
  const onWaitlist = async () => { if (await waitlist(phone.trim())) { setListed(true); setPhone(''); } };

  return (
    <View style={[styles.wrap, isDesktop && styles.wrapDesk]}>
      {teaser || !drop.coverImageUrl ? null : <CoverImage uri={drop.coverImageUrl} variant="hero" style={[styles.img, isDesktop && styles.imgDesk]} fallbackColor={colors.forest} />}
      <View style={[styles.words, isDesktop && { flex: 1 }]}>
        <View style={styles.top}>
          <AppText variant="meta" color={colors.onPhotoLo}>{t('drop.kicker')}</AppText>
          <EventStatus status={dropStatus(drop)} onPhoto style={styles.badge} />
        </View>
        <AppText variant="display" color={colors.onPhoto} accessibilityRole="header">{teaser ? (drop.teaser ?? t('drop.teaser')) : drop.title}</AppText>
        {!teaser && drop.venueName ? <AppText variant="body" color={colors.onPhotoLo}>{drop.venueName}</AppText> : null}

        {teaser ? (
          <>
            <AppText variant="title" color={colors.mark} style={styles.clock}>{t('drop.opensIn', { time: clock(msRemaining) })}</AppText>
            <Button full={false} variant="onForest" disabled={reminded} label={t(reminded ? 'drop.reminded' : 'drop.remind')} onPress={async () => setReminded(await remind())} style={styles.action} />
          </>
        ) : null}

        {phase === 'live' ? (
          <>
            <Spots total={total} left={remaining} />
            <AppText variant="label" color={colors.onPhoto}>{t('drop.left', { n: remaining, total })}</AppText>
            {claimResult
              ? <AppText variant="heading" color={colors.mark} accessibilityLiveRegion="polite">{t('drop.yours', { n: claimResult.position, total })}</AppText>
              : <Button full={false} variant="onForest" loading={claiming} label={t('drop.claim')} onPress={claim} style={styles.action} />}
            {actionError ? <AppText variant="label" color={colors.onPhoto} accessibilityRole="alert">{t(actionError)}</AppText> : null}
          </>
        ) : null}

        {phase === 'aftermath' ? (
          <>
            <Spots total={total} left={0} />
            <AppText variant="label" color={colors.onPhoto}>{t('drop.allGone', { total })}</AppText>
            {listed ? <AppText variant="label" color={colors.mark} accessibilityLiveRegion="polite">{t('drop.listed')}</AppText> : (
              <View style={styles.wait}>
                <AppText variant="meta" color={colors.onPhotoLo}>{t('drop.wait')}</AppText>
                <View style={styles.waitRow}>
                  <TextInput style={styles.input} value={phone} onChangeText={setPhone} accessibilityLabel={t('drop.phone')} placeholder={t('drop.phone')} placeholderTextColor={colors.onPhotoLo} keyboardType="phone-pad" returnKeyType="done" onSubmitEditing={onWaitlist} />
                  <Button full={false} variant="onForest" disabled={phone.trim().length < 6} label={t('drop.join')} onPress={onWaitlist} />
                </View>
              </View>
            )}
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.forest, borderRadius: radius.sm, overflow: 'hidden', marginBottom: space.xl },
  wrapDesk: { flexDirection: 'row', alignItems: 'stretch' },
  img: { width: '100%', height: 220 },
  imgDesk: { width: '45%', height: 'auto', minHeight: 320 },
  words: { padding: space.lg, gap: space.sm },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  badge: { borderColor: colors.onPhotoLo },
  clock: { fontVariant: ['tabular-nums'] },
  action: { alignSelf: 'flex-start', marginTop: space.sm },
  spots: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: space.sm },
  spot: { width: 10, height: 18, backgroundColor: colors.mark },
  spotTaken: { backgroundColor: 'rgba(255,255,255,0.22)' },
  wait: { gap: space.sm, marginTop: space.sm },
  waitRow: { flexDirection: 'row', gap: space.sm },
  input: { ...type.body, flex: 1, minWidth: 0, minHeight: 50, borderWidth: 1, borderColor: colors.onPhotoLo, borderRadius: radius.md, paddingHorizontal: space.base, color: colors.onPhoto },
});
