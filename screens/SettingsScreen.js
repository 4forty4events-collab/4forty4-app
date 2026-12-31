import React, { useEffect, useState } from 'react';
import { leave } from '../lib/leave';
import {
  View, ScrollView, TouchableOpacity, Switch, StyleSheet, Linking, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '../providers/SessionProvider';
import { useMarket } from '../providers/MarketProvider';
import { useCalls } from '../lib/calls/CallContext';
import { errorText } from '../lib/i18n/errors';
import { useLocale } from '../providers/LocaleProvider';
import { supabase } from '../lib/supabase';
import { deleteAccount } from '../lib/profile/profileRepository';
import { useSettings, useUpdateSettings } from '../lib/profile/hooks';
import { AuthGateway } from '../components/auth/AuthGateway';
import { SUPPORTED_LANGUAGES } from '../lib/i18n/languages';
import { MARKETS } from '../lib/markets';
import { AppText, colors, space, radius, tint } from '../lib/theme';
import { Button } from '../components/ui/Button';
import { unregisterPushToken } from '../lib/notifications/push';
import { turnOffAlerts } from '../lib/notifications/webPush';
import { DeviceAlerts } from '../components/notifications/DeviceAlerts';
import { webBase } from '../lib/share';
import { Spinner } from '../components/ui/Spinner';
import { Icon } from '../components/ui/Icon';
import { BirthdaySettings } from '../components/birthdays/BirthdaySettings';
import { themeChoice, setThemeChoice } from '../lib/theme';

// Hoisted (not defined inside render) so toggling one Switch doesn't remount all
// the others.
function SettingRow({ label, description, value, onValueChange }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <AppText variant="bodySemi">{label}</AppText>
        {description ? <AppText variant="meta" color={colors.textLo} style={styles.rowDesc}>{description}</AppText> : null}
      </View>
      <Switch accessibilityLabel={label} value={!!value} onValueChange={onValueChange} trackColor={{ true: colors.accent, false: colors.lineStrong }} thumbColor={colors.bgElevated} />
    </View>
  );
}

export default function SettingsScreen({ navigation }) {
  const { session } = useSession();
  const { t, language, setLanguage, chosenHere } = useLocale();
  const { available: callsOn } = useCalls();
  const { market, setMarket } = useMarket();
  const userId = session?.user?.id ?? null;
  const { data: s, isLoading } = useSettings(userId);
  const updateSettings = useUpdateSettings(userId);

  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);

  // A new device takes the account's language. A language already picked on this device
  // wins: the account defaults to English, so someone who chose Arabic before signing in
  // would otherwise be switched to English just by opening Settings.
  useEffect(() => {
    // ('en' is also the column's default, so it doesn't override the device's own language)
    if (chosenHere === false && s?.appLanguage && s.appLanguage !== 'en' && s.appLanguage !== language) setLanguage(s.appLanguage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.appLanguage, chosenHere]);

  const set = (key) => (value) => updateSettings.mutate({ [key]: value });

  const changeLanguage = (lang) => {
    setLanguage(lang);
    if (userId) updateSettings.mutate({ appLanguage: lang });
  };

  // Detach this device's push token first, while the session can still authorise it.
  const signOut = async () => { await unregisterPushToken(); await turnOffAlerts().catch(() => {}); await supabase.auth.signOut(); navigation.navigate('Main'); };

  const doDelete = async () => {
    setDeleting(true); setError(null);
    try {
      await deleteAccount();
      await supabase.auth.signOut();
      navigation.navigate('Main');
    } catch (e) {
      setDeleting(false);
      setError(errorText(e, t) || t('settings.deleteError'));
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity accessibilityRole="button" onPress={() => leave(navigation)} hitSlop={10}>
          <AppText variant="label" color={colors.textHi}>‹ {t('common.back')}</AppText>
        </TouchableOpacity>
        <AppText variant="heading">{t('settings.title')}</AppText>
        <View style={{ width: 48 }} />
      </View>

      {!userId ? (
        // Settings belong to an account; a guest (e.g. arriving at /settings) signs in here.
        <AuthGateway onGuest={() => navigation.navigate('Main')} />
      ) : isLoading || !s ? (
        <View style={styles.center}><Spinner size="large" color={colors.accent} /></View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
          {/* Preferences: language + country */}
          <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('settings.preferences')}</AppText>
          <View style={styles.card}>
            <View style={styles.prefBlock}>
              <AppText variant="bodySemi">{t('settings.language')}</AppText>
              <View style={styles.segRow}>
                {SUPPORTED_LANGUAGES.map((l) => {
                  const on = language === l.code;
                  return (
                    <TouchableOpacity accessibilityRole="button" key={l.code} style={[styles.seg, on && styles.segOn]} onPress={() => changeLanguage(l.code)}>
                      <AppText variant="label" color={on ? colors.onMark : colors.textLo}>{l.label}</AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.divider} />

            {/* Who may ASK. Even 'Anyone' does not open the inbox: a request waits in
                Message requests and never rings, so this controls who may knock rather
                than who may enter. */}
            <View style={styles.prefBlock}>
              <AppText variant="bodySemi">{t('settings.allowRequests')}</AppText>
              <AppText variant="meta" color={colors.textLo} style={styles.rowDesc}>{t('settings.allowRequestsDesc')}</AppText>
              <View style={styles.segRow}>
                {['everyone', 'shared', 'nobody'].map((k) => {
                  const on = (s.allowRequestsFrom ?? 'everyone') === k;
                  return (
                    <TouchableOpacity
                      key={k}
                      style={[styles.seg, on && styles.segOn]}
                      onPress={() => updateSettings.mutate({ allowRequestsFrom: k })}
                      accessibilityRole="button"
                      aria-pressed={on}
                    >
                      <AppText variant="label" style={{ textAlign: 'center' }} color={on ? colors.onMark : colors.textLo}>{t(`settings.req_${k}`)}</AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {s.showOnline !== undefined ? (
              <>
                <View style={styles.divider} />
                <SettingRow label={t('chat.setOnline')} description={t('chat.setOnlineDesc')} value={!!s.showOnline} onValueChange={set('showOnline')} />
              </>
            ) : null}

            {callsOn && s.allowCalls !== null ? (
              <>
                <View style={styles.divider} />
                <SettingRow label={t('call.allow')} description={t('call.allowDesc')} value={s.allowCalls} onValueChange={set('allowCalls')} />
              </>
            ) : null}

            <View style={styles.divider} />

            <View style={styles.prefBlock}>
              <AppText variant="bodySemi" style={{ marginBottom: 6 }}>{t('settings.country')}</AppText>
              {MARKETS.map((m) => {
                const selected = market === m.code;
                return (
                  <TouchableOpacity accessibilityRole="button"
                    key={m.code}
                    disabled={!m.live}
                    activeOpacity={m.live ? 0.6 : 1}
                    style={styles.marketRow}
                    onPress={() => m.live && setMarket(m.code)}
                  >
                    <AppText style={styles.flag}>{m.flag}</AppText>
                    <AppText variant="bodyMed" color={m.live ? colors.textHi : colors.textMute} style={styles.marketLabel}>{m.label}</AppText>
                    {!m.live
                      ? <AppText variant="caption" color={colors.star} style={styles.soon}>{t('common.comingSoon')}</AppText>
                      : selected ? <Icon name="check" size={20} color={colors.accent} /> : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Appearance: web only, where the theme is chosen; phones follow the device. */}
          {Platform.OS === 'web' ? (
            <>
              <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('settings.appearance')}</AppText>
              <View style={styles.card}>
                <View style={styles.prefBlock}>
                  <AppText variant="meta" color={colors.textLo}>{t('settings.appearanceDesc')}</AppText>
                  <View style={styles.segRow}>
                    {[['light', 'sun'], ['dark', 'moon'], ['system', 'settings']].map(([k, ic]) => {
                      const on = themeChoice() === k;
                      return (
                        <TouchableOpacity key={k} style={[styles.seg, on && styles.segOn]} onPress={() => setThemeChoice(k)} accessibilityRole="button" aria-pressed={on}>
                          <Icon name={ic} size={16} color={on ? colors.onMark : colors.textLo} fill={on && k !== 'system'} />
                          <AppText variant="label" color={on ? colors.onMark : colors.textLo}>{t(`settings.theme_${k}`)}</AppText>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </View>
            </>
          ) : null}

          {userId ? <BirthdaySettings userId={userId} Row={SettingRow} sectionStyle={styles.sectionLabel} groupStyle={styles.card} dividerStyle={styles.divider} /> : null}

          {/* Privacy */}
          <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('settings.privacy')}</AppText>
          <View style={styles.card}>
            <SettingRow label={t('settings.publicProfile')} description={t('settings.publicProfileDesc')}
              value={s.profileVisibility === 'public'}
              onValueChange={(v) => updateSettings.mutate({ profileVisibility: v ? 'public' : 'private' })} />
            <View style={styles.divider} />
            <SettingRow label={t('settings.shareActivity')} description={t('settings.shareActivityDesc')} value={s.shareActivity} onValueChange={set('shareActivity')} />
            <View style={styles.divider} />
            {/* Not a switch: three states, and the middle one is the default. This only
                controls who may ASK — every tag still needs an explicit approval, so
                there is no setting here that can make you appear in someone's photo
                without answering for it. */}
            <View style={styles.prefBlock}>
              <AppText variant="bodySemi">{t('settings.allowTags')}</AppText>
              <AppText variant="meta" color={colors.textLo} style={styles.rowDesc}>{t('settings.allowTagsDesc')}</AppText>
              <View style={styles.segRow}>
                {['everyone', 'participants', 'nobody'].map((k) => {
                  const on = (s.allowTagsFrom ?? 'participants') === k;
                  return (
                    <TouchableOpacity
                      key={k}
                      style={[styles.seg, on && styles.segOn]}
                      onPress={() => updateSettings.mutate({ allowTagsFrom: k })}
                      accessibilityRole="button"
                      aria-pressed={on}
                    >
                      <AppText variant="label" color={on ? colors.onMark : colors.textLo}>{t(`settings.tags_${k}`)}</AppText>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <View style={styles.divider} />
            <SettingRow label={t('settings.personalizedRecs')} description={t('settings.personalizedRecsDesc2')} value={s.personalizedRecs} onValueChange={set('personalizedRecs')} />
          </View>

          {/* Notifications */}
          <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('settings.notifications')}</AppText>
          <View style={styles.card}>
            <DeviceAlerts after={<View style={styles.divider} />} />
            <SettingRow label={t('settings.eventReminders')} description={t('settings.eventRemindersDesc')} value={s.notifyEventReminders} onValueChange={set('notifyEventReminders')} />
            <View style={styles.divider} />
            <SettingRow label={t('settings.nearbyAlerts')} description={t('settings.nearbyAlertsDesc')} value={s.notifyNearby} onValueChange={set('notifyNearby')} />
            <View style={styles.divider} />
            <SettingRow label={t('settings.recommendations')} description={t('settings.recommendationsDesc')} value={s.notifyRecommendations} onValueChange={set('notifyRecommendations')} />
            <View style={styles.divider} />
            <SettingRow label={t('settings.organizerUpdates')} description={t('settings.organizerUpdatesDesc')} value={s.notifyOrganizerUpdates} onValueChange={set('notifyOrganizerUpdates')} />
            {s.notifyOutings !== null ? (
              <>
                <View style={styles.divider} />
                <SettingRow label={t('settings.outingInvites')} description={t('settings.outingInvitesDesc')} value={s.notifyOutings} onValueChange={set('notifyOutings')} />
              </>
            ) : null}
          </View>

          {/* Safety & Support */}
          <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('safety.title')}</AppText>
          <View style={styles.card}>
            <TouchableOpacity accessibilityRole="button" style={styles.accountRow} onPress={() => navigation.navigate('Safety')}>
              <AppText variant="bodySemi">{t('safety.directory')}</AppText>
            </TouchableOpacity>
            <View style={styles.divider} />
            {/* The one place a block, mute or restriction can be reviewed and undone. */}
            <TouchableOpacity accessibilityRole="button" style={styles.accountRow} onPress={() => navigation.navigate('HiddenPeople')}>
              <AppText variant="bodySemi">{t('safety.hiddenPeople')}</AppText>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity accessibilityRole="button" style={styles.accountRow} onPress={() => navigation.navigate('TagRequests')}>
              <AppText variant="bodySemi">{t('settings.tagRequests')}</AppText>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity accessibilityRole="button" style={styles.accountRow} onPress={() => navigation.navigate('MessageRequests')}>
              <AppText variant="bodySemi">{t('settings.messageRequests')}</AppText>
            </TouchableOpacity>
          </View>

          {/* About & Help */}
          <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('drop.aboutHelp')}</AppText>
          <View style={styles.card}>
            <TouchableOpacity accessibilityRole="button" style={styles.accountRow} onPress={() => navigation.navigate('Support')}>
              <AppText variant="bodySemi">{t('pp.help')}</AppText>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity accessibilityRole="button" style={styles.accountRow} onPress={() => navigation.navigate('About')}>
              <AppText variant="bodySemi">{t('pp.about')}</AppText>
            </TouchableOpacity>
            <View style={styles.divider} />
            <TouchableOpacity accessibilityRole="link" style={styles.accountRow} onPress={() => Linking.openURL(`${Platform.OS === 'web' ? '' : webBase()}/privacy?lang=${language}`)}>
              <AppText variant="bodySemi">{t('pp.privacy')}</AppText>
            </TouchableOpacity>
          </View>

          {/* Account */}
          <AppText variant="heading" accessibilityRole="header" style={styles.sectionLabel}>{t('settings.account')}</AppText>
          <View style={styles.card}>
            <TouchableOpacity accessibilityRole="button" style={styles.accountRow} onPress={signOut}>
              <AppText variant="bodySemi">{t('settings.signOut')}</AppText>
            </TouchableOpacity>
          </View>

          {!confirming ? (
            <TouchableOpacity accessibilityRole="button" style={styles.dangerBtn} onPress={() => setConfirming(true)}>
              <AppText variant="bodySemi" color={colors.danger}>{t('settings.deleteAccount')}</AppText>
            </TouchableOpacity>
          ) : (
            <View style={styles.confirmBox}>
              <AppText variant="heading" color={colors.danger} style={styles.confirmTitle}>{t('settings.deleteTitle')}</AppText>
              <AppText variant="body" color={colors.textLo} style={styles.confirmBody}>{t('settings.deleteBody')}</AppText>
              {error ? <AppText variant="label" color={colors.danger} style={styles.confirmError}>{error}</AppText> : null}
              <View style={styles.confirmActions}>
                <Button label={t('common.cancel')} variant="secondary" onPress={() => { setConfirming(false); setError(null); }} disabled={deleting} style={styles.confirmBtn} />
                <Button label={t('settings.deleteEverything')} variant="danger" textColor="#fff" loading={deleting} onPress={doDelete} style={[styles.confirmBtn, styles.deleteFill]} />
              </View>
            </View>
          )}

          <View style={{ height: space.xxl }} />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, height: '100%', backgroundColor: colors.bgBase },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingTop: space.md, paddingBottom: space.sm },
  content: { padding: space.base, paddingBottom: space.huge },
  sectionLabel: { marginTop: space.xxl, marginBottom: space.xs },
  card: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, gap: space.md },
  rowText: { flex: 1 },
  rowDesc: { marginTop: 2, lineHeight: 16 },
  divider: { height: 1, backgroundColor: colors.line },

  prefBlock: { paddingVertical: 14 },
  segRow: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  seg: { paddingHorizontal: 6, flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm, minHeight: 44, alignItems: 'center' },
  segOn: { backgroundColor: colors.mark, borderColor: colors.mark },
  marketRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 11 },
  flag: { fontSize: 20 },
  marketLabel: { flex: 1 },
  soon: { backgroundColor: tint(colors.star, 0.14), paddingVertical: 3, paddingHorizontal: 8, borderRadius: 6, overflow: 'hidden' },
  check: { fontSize: 17 },

  accountRow: { paddingVertical: 15, paddingHorizontal: 14 },
  dangerBtn: { marginTop: space.xl, paddingVertical: 14, borderRadius: radius.md, borderWidth: 1, borderColor: tint(colors.danger, 0.4), alignItems: 'center' },
  confirmBox: { marginTop: space.xl, backgroundColor: tint(colors.danger, 0.1), borderWidth: 1, borderColor: tint(colors.danger, 0.35), borderRadius: radius.lg, padding: space.base },
  confirmTitle: { marginBottom: 6 },
  confirmBody: { lineHeight: 19, marginBottom: space.md },
  confirmError: { marginBottom: space.sm },
  confirmActions: { flexDirection: 'row', gap: space.sm },
  confirmBtn: { flex: 1 },
  deleteFill: { backgroundColor: colors.danger, borderColor: colors.danger },
});
