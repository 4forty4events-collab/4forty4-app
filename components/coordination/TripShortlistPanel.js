// "Decide": an outing's shortlist. People propose real places, everyone votes yes or no,
// the list ranks itself live, and an editor adds the winner to the plan. Replaces the
// "so where are we going?" chat thread.
//
// Honesty rules: "Leading" only when one proposal is strictly ahead; "Everyone's in"
// only when every person on the outing voted yes. Counts are real rows.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, ActivityIndicator, StyleSheet, Animated, LayoutAnimation, Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { AppText, colors, radius, space, useLayout, useReducedMotion } from '../../lib/theme';
import { dur, ease, ND } from '../../lib/motion';
import { usePop } from '../motion';
import { Icon } from '../ui/Icon';
import { CoverImage } from '../ui/CoverImage';
import { Button } from '../ui/Button';
import { useShortlist, useSetVote, useWithdrawCandidate } from '../../lib/coordination/shortlist';
import { rankShortlist, isUnanimous, nextVote } from '../../lib/coordination/shortlistRank';
import { addTripItem } from '../../lib/coordination/coordinationRepository';
import { appendSortOrder } from './AddToTripSheet';
import { CATEGORY_COLORS } from '../../lib/categories';
import { useLocale } from '../../providers/LocaleProvider';

function namesFor(ids, names, me, t) {
  return ids.map((id) => (id === me ? t('travel.you') : names[id] ?? t('travel.someone')));
}
function joinNames(list, t) {
  if (list.length <= 2) return list.join(` ${t('travel.and')} `);
  return t('travel.andMore', { list: list.slice(0, 2).join(', '), n: list.length - 2 });
}

// On phones the list re-ranks with a short move instead of a jump. (LayoutAnimation is a
// no-op on the web, where the bar and the badge carry the change.)
function smoothReorder() {
  if (Platform.OS === 'web') return;
  LayoutAnimation.configureNext(LayoutAnimation.create(dur.enter, 'easeInEaseOut', 'opacity'));
}

function PopCount({ count, color }) {
  const scale = usePop(count);
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <AppText variant="bodySemi" color={color} style={styles.count}>{count}</AppText>
    </Animated.View>
  );
}

// The yes share, growing to its new length when a vote lands.
function ShareBar({ share, label }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(share)).current;
  useEffect(() => {
    if (reduced) { v.setValue(share); return; }
    Animated.timing(v, { toValue: share, duration: dur.enter, easing: ease.standard, useNativeDriver: false }).start();
  }, [share, reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={styles.bar} role="img" aria-label={label}>
      <Animated.View style={[styles.barFill, { width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
    </View>
  );
}

// The group has decided: everyone on the outing said yes. The one celebratory moment in
// Decide, and it is earned: a lime mark that lands once, then stays still.
function Agreed({ label }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: dur.emphasis, easing: ease.settle, useNativeDriver: ND }).start();
  }, [reduced]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View role="status" aria-live="polite" style={[styles.agreed, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }]}>
      <Icon name="check" size={14} color={colors.onMark} />
      <AppText variant="caption" color={colors.onMark}>{label}</AppText>
    </Animated.View>
  );
}

function VoteButton({ label, count, active, onPress, tone, t }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      aria-pressed={active}
      accessibilityLabel={`${t('travel.voteA11y', { label, n: count })}${active ? `, ${t('travel.yourVote')}` : ''}`}
      onPress={onPress}
      style={({ hovered, pressed }) => [styles.vote, active && (tone === 'yes' ? styles.voteYes : styles.voteNo), (hovered || pressed) && !active && styles.voteHover]}
    >
      <AppText variant="bodySemi" color={active ? colors.onAccent : colors.textHi}>{label}</AppText>
      <PopCount count={count} color={active ? colors.onAccent : colors.textLo} />
    </Pressable>
  );
}

export function TripShortlistPanel({ tripId, userId, participants = [], plannedIds = [], canEdit, isMember, onOpen, onFindPlace }) {
  const qc = useQueryClient();
  const { isDesktop } = useLayout();
  const { t } = useLocale();
  const { data, isLoading, isError, refetch } = useShortlist(tripId, isMember);
  const vote = useSetVote(tripId, userId);
  const withdraw = useWithdrawCandidate(tripId);
  const [adding, setAdding] = useState(null);
  const [added, setAdded] = useState({});
  const [note, setNote] = useState(null);

  const names = useMemo(() => Object.fromEntries(participants.map((p) => [p.userId, p.name ?? t('misc.explorer')])), [participants]);
  const ranked = useMemo(() => rankShortlist(data?.candidates ?? [], data?.votes ?? [], userId), [data, userId]);
  const leader = ranked.length > 1 && ranked[0].score > 0 && ranked[0].score > ranked[1].score ? ranked[0].id : (ranked.length === 1 && ranked[0].score > 0 ? ranked[0].id : null);
  const people = participants.length;

  if (!isMember) {
    return <View style={styles.center}><AppText variant="body" color={colors.textLo} style={styles.centerText}>{t('travel.decideMembersOnly')}</AppText></View>;
  }
  if (isLoading) return <View style={styles.center}><ActivityIndicator accessibilityLabel={t('out.loading')} color={colors.accent} /></View>;
  if (isError) {
    return (
      <View style={styles.center}>
        <AppText variant="body" color={colors.textLo} style={styles.centerText}>{t('travel.decideLoadError')}</AppText>
        <Button label={t('travel.retry')} variant="secondary" full={false} onPress={() => refetch()} />
      </View>
    );
  }

  const addToPlan = async (c) => {
    setAdding(c.id);
    try {
      await addTripItem(tripId, { type: c.listing.kind === 'event' ? 'event' : 'venue', id: c.listing.id }, { addedBy: userId, sortOrder: appendSortOrder() });
      qc.invalidateQueries({ queryKey: ['tripItinerary', tripId] });
      setAdded((a) => ({ ...a, [c.id]: true }));
      setNote(t('travel.nowOnPlan', { title: c.listing.title }));
    } catch (e) {
      setNote(t('travel.addFailed', { title: c.listing.title }));
    } finally {
      setAdding(null);
    }
  };

  return (
    <View style={[styles.wrap, isDesktop && styles.wrapDesk]}>
      <View style={styles.head}>
        <AppText variant="heading">{t('travel.decideTitle')}</AppText>
        <AppText variant="meta" color={colors.textLo}>
          {t('travel.decideLede')}
        </AppText>
      </View>

      {note ? <AppText variant="label" color={colors.textHi} role="status" aria-live="polite" style={styles.note}>{note}</AppText> : null}

      {ranked.length === 0 ? (
        <View style={styles.empty}>
          <AppText variant="bodySemi">{t('travel.decideEmptyTitle')}</AppText>
          <AppText variant="body" color={colors.textLo}>{t('travel.decideEmptyBody')}</AppText>
          <Button label={t('travel.findPlace')} variant="secondary" full={false} onPress={onFindPlace} />
        </View>
      ) : (
        <View style={styles.list}>
          {ranked.map((c) => {
            const it = c.listing;
            const share = people > 0 ? c.yes / people : 0;
            const everyone = isUnanimous(c, people);
            const yesNames = namesFor(c.yesBy, names, userId, t);
            const noNames = namesFor(c.noBy, names, userId, t);
            const canWithdraw = c.proposedBy === userId || canEdit;
            return (
              <View key={c.id} style={[styles.card, c.id === leader && styles.cardLead]}>
                <Pressable accessibilityRole="link" accessibilityLabel={t('travel.openPlace', { title: it.title })} onPress={() => onOpen(it)} style={styles.top}>
                  <CoverImage uri={it.imageUrl} style={styles.thumb} fallbackColor={CATEGORY_COLORS[it.category] ?? CATEGORY_COLORS.other} label={it.category ?? 'place'} />
                  <View style={styles.meta}>
                    {everyone ? <Agreed label={t('travel.everyoneIn')} /> : c.id === leader ? (
                      <AppText variant="label" color={colors.accent}>{t('travel.leading')}</AppText>
                    ) : null}
                    <AppText variant="bodySemi" numberOfLines={2}>{it.title}</AppText>
                    <AppText variant="meta" color={colors.textLo} numberOfLines={1}>
                      {[it.category, t('travel.proposedBy', { name: c.proposedBy === userId ? t('travel.you') : names[c.proposedBy] ?? t('travel.someone') })].filter(Boolean).join(', ')}
                    </AppText>
                    {c.note ? <AppText variant="label" color={colors.textHi} numberOfLines={2}>“{c.note}”</AppText> : null}
                  </View>
                </Pressable>

                <ShareBar share={share} label={t('travel.saidYes', { yes: c.yes, n: people })} />
                <AppText variant="meta" color={colors.textLo}>
                  {c.yes || c.no
                    ? [c.yes ? t('travel.yesBy', { names: joinNames(yesNames, t) }) : null, c.no ? t('travel.noBy', { names: joinNames(noNames, t) }) : null].filter(Boolean).join('. ')
                    : t('travel.noVotes')}
                </AppText>

                <View style={styles.actions}>
                  <VoteButton t={t} label={t('travel.yes')} tone="yes" count={c.yes} active={c.myVote === 1} onPress={() => { smoothReorder(); vote.mutate({ candidateId: c.id, value: nextVote(c.myVote, 1) }); }} />
                  <VoteButton t={t} label={t('travel.no')} tone="no" count={c.no} active={c.myVote === -1} onPress={() => { smoothReorder(); vote.mutate({ candidateId: c.id, value: nextVote(c.myVote, -1) }); }} />
                  <View style={{ flex: 1 }} />
                  {canEdit ? (
                    added[c.id] || plannedIds.includes(it.id) ? (
                      <AppText variant="label" color={colors.success}>{t('travel.onPlan')}</AppText>
                    ) : (
                      <Button label={adding === c.id ? t('travel.adding') : t('travel.addToPlan')} variant={c.id === leader ? 'primary' : 'secondary'} full={false} disabled={!!adding} onPress={() => addToPlan(c)} />
                    )
                  ) : null}
                </View>
                {canWithdraw ? (
                  <Pressable accessibilityRole="button" onPress={() => withdraw.mutate(c.id)} hitSlop={8} style={styles.withdraw}>
                    <AppText variant="meta" color={colors.textMute}>{t('travel.removeShortlist')}</AppText>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.base, gap: space.md },
  wrapDesk: { maxWidth: 760 },
  head: { gap: 4 },
  note: { paddingVertical: space.sm },
  center: { padding: space.xl, alignItems: 'center', gap: space.md },
  centerText: { textAlign: 'center', maxWidth: 420 },
  empty: { gap: space.sm, padding: space.base, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line, alignItems: 'flex-start' },
  list: { gap: space.md },
  card: { gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  cardLead: { borderColor: colors.accent },
  top: { flexDirection: 'row', gap: space.md },
  agreed: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: colors.mark, borderRadius: radius.sm, paddingVertical: 2, paddingHorizontal: 7, marginBottom: 2 },
  thumb: { width: 72, height: 72, borderRadius: radius.md },
  meta: { flex: 1, minWidth: 0, gap: 2 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.bgBase, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3, backgroundColor: colors.success },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  vote: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: space.base, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase },
  voteHover: { borderColor: colors.textLo },
  voteYes: { backgroundColor: colors.success, borderColor: colors.success },
  voteNo: { backgroundColor: colors.danger, borderColor: colors.danger },
  count: { fontVariant: ['tabular-nums'] },
  withdraw: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
});
