import React, { useMemo, useState } from 'react';
import { View, TextInput, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { TrustBadge } from '../safety/TrustBadge';
import { useLocale } from '../../providers/LocaleProvider';
import { useSession } from '../../providers/SessionProvider';
import { useQuestions, useAskQuestion, useAnswerQuestion } from '../../lib/community/hooks';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { PersonLink } from '../common/PersonLink';
import { PersonSafetySheet } from '../safety/PersonSafetySheet';
import { Spinner } from '../ui/Spinner';

// Inline Q&A for a Detail view: anyone signed in can ask; answers show their
// author, and answers from an admin/organizer carry an "Official" verified badge.
export function QAPanel({ item, navigation }) {
  // Q&A answers had no route to moderation either. Same treatment as ReviewCard: the
  // report acts on the PERSON, because `reports` has no 'answer' target type and a
  // repeatedly abusive answerer is the actual problem.
  const [safetyFor, setSafetyFor] = useState(null);
  const { t } = useLocale();
  const { session, profile } = useSession();
  const userId = session?.user?.id ?? null;
  const isOrganizer = !!profile?.is_admin;
  const target = useMemo(() => ({ kind: item.kind, id: item.id }), [item.kind, item.id]);

  const { data: questions = [], isLoading } = useQuestions(target);
  const ask = useAskQuestion(target, userId, item.market);
  const answer = useAnswerQuestion(target, userId);

  const [draft, setDraft] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState({});

  const submitQuestion = () => {
    if (!userId) { navigation?.navigate('SignIn'); return; }
    const body = draft.trim();
    if (!body) return;
    ask.mutate(body, { onSuccess: () => setDraft('') });
  };

  const submitAnswer = (questionId) => {
    const body = (answerDrafts[questionId] ?? '').trim();
    if (!userId || !body) return;
    answer.mutate({ questionId, body, isOfficial: isOrganizer }, {
      onSuccess: () => setAnswerDrafts((d) => ({ ...d, [questionId]: '' })),
    });
  };

  return (
    <View style={styles.wrap}>
      <AppText variant="title" style={styles.heading}>{t('community.qa')}</AppText>

      <View style={styles.askRow}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          value={draft} onChangeText={setDraft}
          placeholder={t('community.askPlaceholder')} placeholderTextColor={colors.textMute}
          returnKeyType="send" onSubmitEditing={submitQuestion}
        />
        <TouchableOpacity accessibilityRole="button" style={styles.askBtn} onPress={submitQuestion} disabled={ask.isPending}>
          <AppText variant="label" color={colors.onAccent}>{t('community.ask')}</AppText>
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <Spinner style={{ marginVertical: space.md }} color={colors.accent} />
      ) : questions.length === 0 ? (
        <AppText variant="body" color={colors.textLo} style={styles.empty}>{t('community.noQuestions')}</AppText>
      ) : (
        questions.map((q) => (
          <View key={q.id} style={styles.qBlock}>
            <AppText variant="bodySemi">{q.body}</AppText>
            <View style={styles.authorRow}>
              <PersonLink userId={q.author?.id} name={q.author?.name}><AppText variant="caption" color={colors.textLo}>{q.author?.name ?? t('profile.explorer')}</AppText></PersonLink>
              <TrustBadge tier={q.author?.trustTier} compact />
            </View>

            {q.answers.map((a) => (
              <View key={a.id} style={styles.answer}>
                <View style={styles.answerHead}>
                  <PersonLink userId={a.author?.id} name={a.author?.name}><AppText variant="label">{a.author?.name ?? t('profile.explorer')}</AppText></PersonLink>
                  <TrustBadge tier={a.author?.trustTier} compact />
                  {a.isOfficial ? <AppText variant="caption" color={colors.success} style={styles.official}>✓ {t('community.official')}</AppText> : null}
                  <View style={styles.grow} />
                  {userId && a.author?.id && a.author.id !== userId ? (
                    <Pressable
                      onPress={() => setSafetyFor({ id: a.author.id, name: a.author?.name })}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel={t('feed.manage', { n: a.author?.name || t('feed.thisPerson') })}
                    >
                      <Icon name="more" size={15} color={colors.textMute} />
                    </Pressable>
                  ) : null}
                </View>
                <AppText variant="body" color={colors.textLo} style={styles.answerBody}>{a.body}</AppText>
              </View>
            ))}

            {safetyFor ? (
              <PersonSafetySheet
                visible
                onClose={() => setSafetyFor(null)}
                userId={safetyFor.id}
                name={safetyFor.name}
                market={item.market}
              />
            ) : null}

            {userId ? (
              <View style={styles.answerInputRow}>
                <TextInput
                  style={[styles.answerInput, { flex: 1 }]}
                  value={answerDrafts[q.id] ?? ''}
                  onChangeText={(v) => setAnswerDrafts((d) => ({ ...d, [q.id]: v }))}
                  placeholder={t('community.answerPlaceholder')} placeholderTextColor={colors.textMute}
                />
                <TouchableOpacity accessibilityRole="button" style={styles.answerBtn} onPress={() => submitAnswer(q.id)}>
                  <AppText variant="label" color={colors.textHi}>{t('community.answer')}</AppText>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space.xl },
  heading: { marginBottom: space.md },
  askRow: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated, borderRadius: radius.md, padding: 11, fontSize: 15, fontFamily: fonts.body, color: colors.textHi },
  askBtn: { backgroundColor: colors.accent, borderRadius: radius.md, paddingHorizontal: space.base, justifyContent: 'center' },
  empty: { paddingVertical: space.sm },
  qBlock: { backgroundColor: colors.bgElevated, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: space.base, marginBottom: space.md },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  grow: { flex: 1 },
  answer: { marginTop: space.sm, paddingStart: space.md, borderStartWidth: 2, borderStartColor: colors.line },
  answerHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  official: { overflow: 'hidden' },
  answerBody: { marginTop: 3 },
  answerInputRow: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  answerInput: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, borderRadius: radius.sm, paddingVertical: 8, paddingHorizontal: space.sm, fontSize: 14, fontFamily: fonts.body, color: colors.textHi },
  answerBtn: { paddingHorizontal: space.base, justifyContent: 'center', backgroundColor: colors.bgElevated2, borderRadius: radius.sm },
});
