// One row: alerts on this phone or computer while Purday is closed. Says what is true of this browser, and shows nothing where
// the feature is not switched on. `quiet`: only while they are off and could be turned on (the Notifications page).
import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { AppText, colors, space } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { alertState, turnOffAlerts, turnOnAlerts } from '../../lib/notifications/webPush';

export function DeviceAlerts({ quiet, after }) {
  const { t } = useLocale(); const [state, setState] = useState('none'); const [busy, setBusy] = useState(false); const [failed, setFailed] = useState(false); const [began, setBegan] = useState(null);
  useEffect(() => { let on = true; alertState().then((s) => { if (on) { setState(s); setBegan(s); } }); return () => { on = false; }; }, []);
  if (state === 'none' || (quiet && !['off', 'install'].includes(began))) return null;
  const press = async (v) => { setBusy(true); setFailed(false); try { setState(await (v ? turnOnAlerts() : turnOffAlerts())); } catch { setFailed(true); setState(await alertState()); } setBusy(false); };
  const line = failed ? 'alerts.failed' : { install: 'alerts.install', unsupported: 'alerts.unsupported', blocked: 'alerts.blocked' }[state] ?? 'alerts.what';
  return (
    <>
      <View style={[styles.row, quiet && styles.alone]}>
        <View style={styles.words}><AppText variant="bodySemi">{t('alerts.title')}</AppText><AppText variant="meta" color={failed ? colors.danger : colors.textLo} style={styles.line} accessibilityLiveRegion="polite">{t(line)}</AppText></View>
        {state === 'on' || state === 'off' ? <Switch accessibilityLabel={t('alerts.title')} disabled={busy} value={state === 'on'} onValueChange={press} trackColor={{ true: colors.accent, false: colors.lineStrong }} thumbColor={colors.bgElevated} /> : null}
      </View>
      {after}
    </>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 14 }, words: { flex: 1 }, line: { marginTop: 3, lineHeight: 18 },
  alone: { paddingHorizontal: space.base, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});
