import React, { useState } from 'react';
import { View, Alert, Platform, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';
import { AppText, colors, space, radius } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { intlLocale } from '../../lib/i18n/intl';
import { errorText } from '../../lib/i18n/errors';
import { shareContent, copyText } from '../../lib/share';
import { useSession } from '../../providers/SessionProvider';
import { useChatExtras } from '../../lib/chat/extras';
import { SendToFriendSheet } from '../social/SendToFriendSheet';
import { inviteLink, outingLink, useOutingInvite, useResetInvite } from '../../lib/coordination/joining';

// The outing's link: share it or copy it. Organisers share the invitation (it works whether or
// not the outing is public and can be replaced); anyone on a public outing shares its page.
export function InviteSheet({ visible, onClose, tripId, title, isPublic, canManage, justCreated }) {
  const { t, language } = useLocale();
  const useToken = canManage && !isPublic;
  const { data, isLoading, error } = useOutingInvite(tripId, visible && useToken);
  const reset = useResetInvite(tripId);
  const [note, setNote] = useState(null);
  const url = useToken ? (data?.token ? inviteLink(data.token) : null) : outingLink(tripId);

  const share = async () => {
    const r = await shareContent({ title, text: t('join.shareText', { title }), url });
    setNote(r === 'copied' ? t('join.copied') : r === 'failed' ? t('join.copyFail') : null);
  };
  const copy = async () => setNote(t(await copyText(url) ? 'join.copied' : 'join.copyFail'));
  const replace = () => Alert.alert(t('join.resetQ'), t('join.resetB'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('join.reset'), onPress: () => reset.mutate(undefined, { onSuccess: () => setNote(t('join.resetDone')), onError: (e) => setNote(errorText(e, t)) }) },
  ]);

  const { session } = useSession(); const meId = session?.user?.id ?? null; const [sending, setSending] = useState(false);
  const canSend = useChatExtras(visible && !!meId);
  if (sending) return <SendToFriendSheet visible={visible} onClose={() => { setSending(false); onClose(); }} meId={meId} listing={{ kind: 'outing', id: tripId, title, isPublic }} />;

  return (
    <Sheet visible={visible} onClose={() => { setNote(null); onClose(); }} title={t(justCreated ? 'join.createdT' : 'join.inviteT')}>
      <AppText variant="body" color={colors.textLo}>{t(isPublic ? 'join.inviteBPub' : 'join.inviteB')}</AppText>
      {isLoading ? <Spinner color={colors.accent} style={{ marginVertical: space.xl }} /> : error ? (
        <AppText variant="body" color={colors.danger} role="alert" style={styles.gap}>{errorText(error, t)}</AppText>
      ) : url ? (
        <>
          <View style={styles.link}><AppText variant="body" selectable numberOfLines={2} style={{ writingDirection: 'ltr' }}>{url.replace(/^https?:\/\//, '')}</AppText></View>
          <View style={styles.row}>
            <Button label={t('join.share')} icon="share" onPress={share} style={styles.btn} />
            {Platform.OS === 'web' ? <Button label={t('join.copyLink')} icon="link" variant="secondary" onPress={copy} style={styles.btn} /> : null}
            {canSend ? <Button label={t('chat.sendInChat')} icon="comment" variant="secondary" onPress={() => setSending(true)} style={styles.btn} /> : null}
          </View>
          {useToken && data?.expiresAt ? <AppText variant="meta" color={colors.textLo} style={styles.gap}>{t('join.until', { date: new Date(data.expiresAt).toLocaleDateString(intlLocale(language), { day: 'numeric', month: 'long' }) })}</AppText> : null}
        </>
      ) : null}
      {note ? <AppText variant="label" color={colors.accent2} accessibilityLiveRegion="polite" style={styles.gap}>{note}</AppText> : null}
      <View style={[styles.row, styles.foot]}>
        {useToken && url ? <Button label={t('join.reset')} variant="ghost" full={false} loading={reset.isPending} onPress={replace} /> : <View />}
        <Button label={t('join.done')} variant="ghost" full={false} onPress={() => { setNote(null); onClose(); }} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  link: { marginTop: space.lg, padding: space.base, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.md },
  btn: { flexGrow: 1, flexBasis: 150, alignSelf: 'auto' },
  gap: { marginTop: space.md },
  foot: { justifyContent: 'space-between' },
});
