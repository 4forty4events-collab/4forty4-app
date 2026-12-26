import React, { useEffect, useRef, useState } from 'react';
import { View, ScrollView, Pressable, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { leave } from '../../lib/leave';
import { useSession } from '../../providers/SessionProvider';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';
import { errorText } from '../../lib/i18n/errors';
import { useJoinOuting, useOutingCard } from '../../lib/coordination/joining';
import { forgetJoin, rememberJoin, wantsJoin } from '../../lib/auth/returnTo';
import { AppText, colors, space, radius } from '../../lib/theme';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Spinner } from '../ui/Spinner';
import { CoverImage } from '../ui/CoverImage';
import { Avatar } from '../social/PostCard';
import { FollowToggle } from '../social/FollowToggle';
import { PersonLink } from '../common/PersonLink';

const TITLES = { gone: 'gone', expired: 'expired', over: 'over', cancelled: 'cancelled', full: 'full', signin: 'signin' };

// An outing, seen by someone who isn't on it: what it is, who runs it, and one big Join.
// Reached from an invitation link (/join/…), a public outing's address, the map or a list.
export function OutingWelcome({ tripId = null, token = null, navigation }) {
  const { session, loading } = useSession();
  const { t, language } = useLocale();
  const userId = session?.user?.id ?? null;
  const key = token ?? tripId;
  const { data: card, isLoading, isError, refetch } = useOutingCard({ tripId, token, userId, enabled: !loading });
  const join = useJoinOuting(userId);
  const [err, setErr] = useState(null);
  const auto = useRef(false);

  const enter = (id) => { if (token) navigation.replace('TripWorkspace', { tripId: id }); };
  const doJoin = () => {
    if (!userId) { rememberJoin(key); navigation.navigate('SignIn'); return; }
    forgetJoin(); setErr(null);
    join.mutate({ tripId, token }, { onSuccess: enter, onError: (e) => { setErr(errorText(e, t)); refetch(); } });
  };
  // Pressed Join, went to sign in, came back: finish joining.
  useEffect(() => {
    if (userId && card?.state === 'open' && !auto.current && wantsJoin(key)) { auto.current = true; doJoin(); }
    if (userId && card?.state === 'member') { forgetJoin(); enter(card.id); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, card?.state, key]);

  const state = card?.state;
  const day = (ymd) => new Date(`${ymd}T00:00:00`).toLocaleDateString(intlLocale(language), { weekday: 'long', day: 'numeric', month: 'long' });
  const back = (
    <Pressable onPress={() => leave(navigation)} hitSlop={10} style={styles.back} accessibilityRole="button" accessibilityLabel={t('ppl.back')}><Icon name="back" size={22} color={colors.textHi} /></Pressable>
  );
  const shell = (children) => <SafeAreaView style={styles.page} edges={['top', 'left', 'right']}><View style={styles.bar}>{back}</View>{children}</SafeAreaView>;

  if (isError && !card) return shell(<View style={styles.center}><AppText variant="body" color={colors.textLo} style={styles.mid}>{t('join.loadErr')}</AppText><Button label={t('err.retry')} full={false} onPress={() => refetch()} /></View>);
  if (isLoading || loading || !card || state === 'member') return shell(<View style={styles.center}><Spinner size="large" color={colors.accent} /></View>);

  if (state !== 'open' && !card.title) {
    const k = state === 'gone' && !token ? 'hidden' : TITLES[state];
    return shell(
      <View style={styles.center}>
        <AppText variant="title" accessibilityRole="header" style={styles.mid}>{t(`join.${k}T`)}</AppText>
        <AppText variant="body" color={colors.textLo} style={styles.mid}>{t(`join.${k}B`)}</AppText>
        {state === 'signin' ? <Button label={t('common.signIn')} full={false} onPress={() => navigation.navigate('SignIn')} />
          : <Button label={t('join.findTitle')} full={false} onPress={() => navigation.navigate('Main', { screen: 'TripsTab' })} />}
      </View>,
    );
  }

  const org = card.organiser ?? {};
  const open = state === 'open';
  const facts = [card.startDate ? (card.endDate && card.endDate !== card.startDate ? `${day(card.startDate)} – ${day(card.endDate)}` : day(card.startDate)) : t('join.noDate'),
    card.people === 1 ? t('join.going1') : t('join.goingN', { n: card.people })];
  const plan = card.plan ?? [];
  return shell(
    <>
      <ScrollView contentContainerStyle={styles.body}>
        {card.cover ? <CoverImage uri={card.cover} variant="hero" style={styles.cover} fallbackColor={colors.forest} /> : null}
        <View style={styles.org}>
          <PersonLink userId={org.id} name={org.name} style={styles.orgWho}>
            <Avatar url={org.avatarUrl} name={org.name} size={44} />
            <View style={{ flex: 1 }}>
              <AppText variant="bodySemi" numberOfLines={2}>{t(token ? 'join.invited' : 'join.by', { name: org.name || t('ppl.explorer') })}</AppText>
              {card.isPublic ? <AppText variant="meta" color={colors.textLo}>{t('join.publicOuting')}</AppText> : null}
            </View>
          </PersonLink>
          {userId ? <FollowToggle userId={org.id} /> : null}
        </View>
        <AppText variant="display" accessibilityRole="header">{card.title}</AppText>
        <View style={styles.facts}>
          {card.live ? <AppText variant="label" color={colors.accent2}>{t('out.liveNow')}</AppText> : null}
          {facts.map((f, i) => <View key={f} style={styles.fact}><Icon name={i ? 'people' : 'calendar'} size={18} color={colors.accent} /><AppText variant="body">{f}</AppText></View>)}
        </View>

        {open ? (
          <View style={styles.act}>
            <Button label={t(userId ? 'join.join' : 'join.signInJoin')} loading={join.isPending} onPress={doJoin} />
            <AppText variant="meta" color={colors.textLo}>{t(userId ? 'join.joinSub' : 'join.signInNote')}</AppText>
          </View>
        ) : (
          <View style={styles.act}>
            <AppText variant="heading">{t(`join.${TITLES[state]}T`)}</AppText>
            {state !== 'cancelled' ? <AppText variant="body" color={colors.textLo}>{t(`join.${TITLES[state]}B`)}</AppText> : null}
          </View>
        )}
        {err ? <AppText variant="label" color={colors.danger} role="alert">{err}</AppText> : null}

        {card.isPublic ? (
          <View style={styles.plan}>
            <AppText variant="title" accessibilityRole="header">{t('join.plan')}</AppText>
            {plan.length === 0 ? <AppText variant="body" color={colors.textLo}>{t('join.noPlan')}</AppText> : plan.map((s, i) => (
              <Pressable key={`${s.id ?? s.title}-${i}`} disabled={!s.id} accessibilityRole={s.id ? 'link' : undefined} style={styles.stop} onPress={() => navigation.navigate('ListingDetail', { kind: s.kind, id: s.id })}>
                <AppText variant="label" color={colors.accent2} style={styles.time}>{s.time ? s.time.slice(0, 5) : `${i + 1}`}</AppText>
                <AppText variant="bodySemi" style={{ flex: 1 }}>{s.title ?? '—'}</AppText>
                {s.id ? <Icon name="forward" size={16} color={colors.textMute} /> : null}
              </Pressable>
            ))}
            {plan.length ? (
              <View style={styles.copy}>
                <Button label={t('join.copy')} variant="secondary" full={false} onPress={() => navigation.navigate('BlueprintPreview', { tripId: card.id })} />
                <AppText variant="meta" color={colors.textLo}>{t('join.copySub')}</AppText>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </>,
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  bar: { paddingHorizontal: space.base, paddingVertical: space.sm },
  back: { width: 44, height: 44, justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.base, padding: space.xl },
  mid: { textAlign: 'center', maxWidth: 420 },
  body: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: space.base, paddingBottom: space.xxl * 2, gap: space.lg },
  cover: { width: '100%', height: 200, borderRadius: radius.sm },
  org: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  orgWho: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
  facts: { gap: space.sm },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  act: { gap: space.sm },
  plan: { gap: space.sm, borderTopWidth: 1, borderColor: colors.line, paddingTop: space.lg },
  stop: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
  time: { minWidth: 44 },
  copy: { gap: space.sm, marginTop: space.md },
});
