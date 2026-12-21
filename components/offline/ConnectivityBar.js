// A thin bar across the app while the device is offline: says so, and points to what's
// actually kept on this device (or says nothing is, and how to fix that next time).
import React, { useEffect, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText, colors, space, fonts } from '../../lib/theme';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';
import { useSession } from '../../providers/SessionProvider';
import { useOnline } from '../../lib/offline/useOnline';
import { readSnapshot } from '../../lib/offline/offlinePack';

export function ConnectivityBar({ current, onOpen }) {
  const online = useOnline();
  const { t } = useLocale();
  const { session } = useSession();
  const uid = session?.user?.id ?? 'guest';
  const [hasPack, setHasPack] = useState(false);
  useEffect(() => {
    if (online) return;
    let live = true;
    readSnapshot(uid, 'pack').then((s) => { if (live) setHasPack(!!s); });
    return () => { live = false; };
  }, [online, uid]);
  if (online || current === 'Offline') return null;
  return (
    <View style={styles.bar} role="status" aria-live="polite">
      <Icon name="download" size={16} color={colors.textHi} />
      <AppText variant="label" color={colors.textHi} style={styles.text}>
        <AppText variant="label" color={colors.textHi} style={styles.strong}>{t('off.offlineNow')}. </AppText>
        {hasPack ? t('off.offlineHas') : t('off.offlineHasNot')}
      </AppText>
      {hasPack ? (
        <Pressable onPress={onOpen} accessibilityRole="button" hitSlop={8} style={styles.btn}>
          <AppText variant="label" color={colors.accent}>{t('off.open')}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.base, paddingVertical: space.sm, backgroundColor: colors.bgElevated, borderBottomWidth: 1, borderColor: colors.line },
  text: { flex: 1 },
  strong: { fontFamily: fonts.bodySemi },
  btn: { minHeight: 32, justifyContent: 'center' },
});
