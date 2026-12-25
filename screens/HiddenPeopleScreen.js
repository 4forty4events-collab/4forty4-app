import React, { useState } from 'react';
import { leave } from '../lib/leave';
import { View, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocale } from '../providers/LocaleProvider';
import { useMarket } from '../providers/MarketProvider';
import { useHiddenPeople } from '../lib/safety/hooks';
import { PersonSafetySheet } from '../components/safety/PersonSafetySheet';
import { Avatar } from '../components/social/PostCard';
import { AppText, colors, space, radius } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { Spinner } from '../components/ui/Spinner';

// Everyone the viewer has hidden, and the single place to undo it.
//
// This screen exists because a safety control you cannot review is only half a control:
// someone who blocked a person in anger months ago should be able to find that decision
// again without remembering the name. Blocks, mutes and restrictions are listed together
// — they are three strengths of one idea, and splitting them into three screens would
// make the difference between them harder to see, not easier.
//
// Tapping a row reopens the same sheet used everywhere else, so there is exactly one
// place in the app where these decisions are made.

const RELATION_TONE = {
  block: colors.danger,
  restrict: colors.accent,
  mute: colors.textLo,
};

export default function HiddenPeopleScreen({ navigation }) {
  const { t } = useLocale();
  const { market } = useMarket();
  const { data: people = [], isLoading, isError, refetch, isRefetching } = useHiddenPeople();
  const [selected, setSelected] = useState(null);

  const renderItem = ({ item }) => (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.75}
      onPress={() => setSelected({ id: item.userId, name: item.name })}
      accessibilityRole="button"
      accessibilityLabel={`${item.name ?? t('pp.explorer')}, ${t(`safety.relation_${item.relation}`)}. ${t('safety.manageSomeone')}`}
    >
      <Avatar url={item.avatarUrl} name={item.name} size={44} />
      <View style={styles.rowBody}>
        <AppText variant="bodySemi" numberOfLines={1}>{item.name ?? t('pp.explorer')}</AppText>
        <AppText variant="label" color={RELATION_TONE[item.relation] ?? colors.textLo}>
          {t(`safety.relation_${item.relation}`)}
        </AppText>
      </View>
      <Icon name="forward" size={18} color={colors.textMute} />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('ppl.back')}>
          <Icon name="back" size={22} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading">{t('safety.hiddenPeople')}</AppText>
        <View style={{ width: 22 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}><Spinner size="large" color={colors.accent} /></View>
      ) : isError ? (
        // Distinct from the empty state on purpose. Rendering "you haven't hidden anyone"
        // when the query actually FAILED would tell someone their blocks are gone, which
        // is the most alarming possible lie this screen could tell.
        <View style={styles.center}>
          <AppText variant="bodySemi" color={colors.danger}>{t('near.broke')}</AppText>
          <AppText variant="meta" color={colors.textLo} style={styles.errBody} numberOfLines={3}>
            {t('pp.tryAgain')}
          </AppText>
          <TouchableOpacity onPress={refetch} style={styles.retry} accessibilityRole="button">
            <AppText variant="bodySemi" color={colors.accent}>{t('err.retry')}</AppText>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={people}
          keyExtractor={(p) => `${p.relation}-${p.userId}`}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListEmptyComponent={(
            <View style={styles.center}>
              <AppText variant="body" color={colors.textLo}>{t('safety.hiddenNone')}</AppText>
            </View>
          )}
        />
      )}

      <PersonSafetySheet
        visible={!!selected}
        onClose={() => { setSelected(null); refetch(); }}
        userId={selected?.id ?? null}
        name={selected?.name}
        market={market}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.sm, paddingBottom: space.xs },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: space.xxl },
  listContent: { padding: space.base, gap: space.sm, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.base, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md },
  rowBody: { flex: 1, gap: 3 },
  errBody: { textAlign: 'center', paddingHorizontal: space.xl, marginTop: space.sm },
  retry: { marginTop: space.lg, paddingVertical: space.sm, paddingHorizontal: space.base },
});
