import React from 'react';
import { View, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { categoryLabel, CATEGORY_COLORS } from '../../lib/categories';
import { AppText, colors, space, radius, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';

// The Passport — what a Purday profile is instead of a follower count. ("Explorer"
// survives as the person and the level, not as a prefix on the object: your Passport
// shows your Explorer Level.)
//
// Opening someone's profile should answer "how does this person experience the world?",
// not "how popular are they?". Every figure here is derived from real rows by the
// explorer_passport RPC; a stat with nothing behind it is HIDDEN rather than shown as a
// zero, because a passport full of noughts reads as failure instead of "new explorer".
//
// The one number that carries weight is verified experiences: those were confirmed by
// the server at the moment of posting and cannot be self-declared.

const PASSPORT_GRADIENT = [colors.forest, colors.forest];
const LIVE_GREEN = colors.live;   // the same green the verified badge uses — earned status

// Screen readers get "12 verified experiences", not a bare number floating next to a
// truncated label.
function Stat({ value, label, a11y }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={a11y ?? `${value} ${label}`}>
      <AppText variant="title" color={colors.textHi} style={styles.statValue}>{value}</AppText>
      <AppText variant="caption" color={colors.textLo}>{label}</AppText>
    </View>
  );
}

function Row({ label, children }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" color={colors.textMute} style={styles.rowLabel}>{label}</AppText>
      <View style={styles.rowBody}>{children}</View>
    </View>
  );
}

export function Passport({ passport, name, loading }) {
  const { t } = useLocale();
  if (loading || !passport) return null;

  const {
    level = 1, experiences = 0, verified = 0, cities = [], categories = [],
    streakWeeks = 0, blueprints = 0, clones = 0, helpful = 0, answers = 0, outings = 0,
  } = passport;

  // A closed profile. Rendered as a deliberate, stated state rather than as an empty
  // passport: a grid of zeroes would read "this person has done nothing", which is a
  // different and untrue claim. It also says nothing about the viewer — a private
  // profile looks identical to everyone who is not its owner.
  if (passport.isPrivate) {
    return (
      <View style={styles.card}>
        <LinearGradient colors={PASSPORT_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={styles.head}>
          <AppText variant="caption" color={colors.accent} style={styles.eyebrow}>{t('pp.passport')}</AppText>
        </View>
        {name ? <AppText variant="title" color={colors.textHi} style={styles.name} numberOfLines={1}>{name}</AppText> : null}
        <AppText variant="body" color={colors.textLo} style={styles.newText}>
          {t('pp.private')}
        </AppText>
      </View>
    );
  }

  // A brand-new explorer still gets a passport — it just says so, honestly, instead of
  // rendering a grid of zeroes.
  const isNew = experiences === 0 && outings === 0 && blueprints === 0;

  return (
    <View style={styles.card}>
      <LinearGradient colors={PASSPORT_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />

      <View style={styles.head}>
        <AppText variant="caption" color={colors.accent} style={styles.eyebrow}>{t('pp.passport')}</AppText>
        <View style={styles.levelPill} accessible accessibilityLabel={t('pp.level', { n: level })}>
          <AppText variant="caption" color={colors.onAccent}>{t('pp.level', { n: level })}</AppText>
        </View>
      </View>
      {name ? <AppText variant="title" color={colors.textHi} style={styles.name} numberOfLines={1}>{name}</AppText> : null}

      {isNew ? (
        <AppText variant="body" color={colors.textLo} style={styles.newText}>
          {t('pp.isNew')}
        </AppText>
      ) : (
        <>
          <View style={styles.stats}>
            {verified > 0 ? (
              <Stat value={verified} label={t('pp.verified')} />
            ) : null}
            {experiences > 0 ? <Stat value={experiences} label={t('pp.experiences')} /> : null}
            {outings > 0 ? <Stat value={outings} label={t('pp.outings')} /> : null}
            {cities.length > 0 ? (
              <Stat value={cities.length} label={t('pp.cities')} />
            ) : null}
          </View>

          {/* Cities are STAMPS, not a comma-separated list — the point of a passport is
              that a place is a thing you collected by going there. Each one is here
              because a post or review of theirs is tied to a venue in that city; none
              of it can be typed in. */}
          {cities.length > 0 ? (
            <Row label={t('pp.cityStamps')}>
              <View style={styles.stamps}>
                {cities.map((c) => (
                  <View key={c} style={styles.stamp} accessible accessibilityLabel={c}>
                    <AppText variant="caption" color={colors.accent} style={styles.stampText} numberOfLines={1}>{c.toUpperCase()}</AppText>
                  </View>
                ))}
              </View>
            </Row>
          ) : null}

          {categories.length > 0 ? (
            <Row label={t('pp.favCats')}>
              <View style={styles.chips}>
                {categories.map((c) => {
                  const tint = CATEGORY_COLORS[c] ?? CATEGORY_COLORS.other;
                  return (
                    <View key={c} style={[styles.chip, { borderColor: `${tint}88`, backgroundColor: `${tint}1A` }]}>
                      <AppText variant="caption" color={colors.textHi}>{t(`now.c_${c}`)}</AppText>
                    </View>
                  );
                })}
              </View>
            </Row>
          ) : null}

          {streakWeeks > 1 ? (
            <Row label={t('pp.streak')}>
              <AppText variant="label" color={colors.accent}>
                {t('pp.streakN', { n: streakWeeks })}
              </AppText>
            </Row>
          ) : null}

          {blueprints > 0 ? (
            <Row label={t('pp.blueprints')}>
              <AppText variant="label" color={colors.textHi}>
                {t('pp.sharedN', { n: blueprints })}{clones > 0 ? ` · ${t('pp.copiedN', { n: clones })}` : ''}
              </AppText>
            </Row>
          ) : null}

          {/* Two different things, kept apart rather than blended into one flattering
              number: replies they wrote, and helpful marks their reviews received. */}
          {answers > 0 ? (
            <Row label={t('pp.replies')}>
              <AppText variant="label" color={colors.textHi}>{t('pp.answeredN', { n: answers })}</AppText>
            </Row>
          ) : null}

          {helpful > 0 ? (
            <Row label={t('pp.trusted')}>
              <AppText variant="label" color={colors.textHi}>{t('pp.helpfulN', { n: helpful })}</AppText>
            </Row>
          ) : null}
        </>
      )}
    </View>
  );
}

// What exploring opens up for the viewer. Only the one thing that exists: starting a
// conversation from anywhere (enforced by the database). No ladder of future features.
export function PassportUnlocks({ passport }) {
  const { t } = useLocale();
  if (!passport) return null;
  const open = !!passport.unlocks?.chat;
  return (
    <View style={styles.unlockCard}>
      <AppText variant="caption" color={colors.textMute} style={styles.eyebrow}>{t('pp.startChats')}</AppText>
      <AppText variant="caption" color={open ? LIVE_GREEN : colors.textLo} style={styles.unlockHint}>
        {open ? t('pp.chatOpen') : t('pp.chatLocked')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden', padding: space.base, borderWidth: 1, borderColor: colors.line, gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { letterSpacing: 1.2 },
  levelPill: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 3, paddingHorizontal: 10 },
  name: { fontSize: 22 },
  newText: { lineHeight: 20, marginTop: 2 },

  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xl, marginTop: space.xs },
  stat: { gap: 1 },
  statValue: { fontSize: 22 },

  row: { marginTop: space.sm, gap: 3 },
  rowLabel: { letterSpacing: 1 },
  rowBody: {},
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingVertical: 3, paddingHorizontal: 9 },
  // Passport stamps: a dashed border and a slight tilt, so a row of cities reads as
  // something collected rather than a list of tags.
  stamps: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  stamp: {
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: tint(colors.accent, 0.55),
    borderRadius: radius.sm, paddingVertical: 5, paddingHorizontal: 10,
    transform: [{ rotate: '-2deg' }], maxWidth: 150,
  },
  stampText: { letterSpacing: 1 },

  unlockCard: { borderRadius: radius.lg, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, padding: space.base, gap: 6 },
  unlockRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  unlockGlyph: { width: 16, color: colors.accent, fontSize: 13 },
  unlockLabel: { flex: 1 },
  unlockHint: { marginTop: 4, lineHeight: 17 },
});
