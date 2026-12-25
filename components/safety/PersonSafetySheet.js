import React, { useState } from 'react';
import { View, TextInput, TouchableOpacity, Alert, StyleSheet } from 'react-native';
import { Sheet } from '../ui/Sheet';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { useLocale } from '../../providers/LocaleProvider';
import { REASONS } from '../../lib/safety/safetyRepository';
import { useRelationship, useSetBlocked, useSetMuted, useReportUser } from '../../lib/safety/hooks';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { Spinner } from '../ui/Spinner';

// Everything you can do ABOUT a person, in one sheet: mute, restrict, block, report.
//
// The three visibility controls are deliberately presented as a ladder of increasing
// severity with their consequences written out, rather than as a row of equal-looking
// buttons. Someone reaching for this sheet is usually upset, and the difference between
// "their posts leave my feed" and "we disappear from each other" is exactly the thing
// they need to understand in that moment. The hint under each row is not decoration —
// it is the only place the semantics are stated.
//
// None of these controls is what enforces anything. Every action here is an RPC, and the
// rules are held in RLS policies and insert triggers, so the same outcome holds for a
// client that never rendered this sheet.

function Row({ icon, label, hint, tone = 'default', active, onPress, busy }) {
  const tint = tone === 'danger' ? colors.danger : colors.textHi;
  return (
    <TouchableOpacity
      style={[styles.row, active && styles.rowActive]}
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      aria-pressed={!!active} aria-disabled={!!busy}
      accessibilityLabel={`${label}. ${hint}`}
    >
      <Icon name={icon} size={18} color={active ? colors.accent : tint} />
      <View style={styles.rowText}>
        <AppText variant="bodySemi" color={active ? colors.accent : tint}>{label}</AppText>
        <AppText variant="meta" color={colors.textLo} style={styles.hint}>{hint}</AppText>
      </View>
      {busy ? <Spinner size="small" color={colors.textLo} />
            : active ? <Icon name="check" size={16} color={colors.accent} /> : null}
    </TouchableOpacity>
  );
}

export function PersonSafetySheet({ visible, onClose, userId, name, market, onBlocked }) {
  const { t } = useLocale();
  const display = name || 'this person';

  const { data: rel, isLoading } = useRelationship(visible ? userId : null);
  const setBlocked = useSetBlocked();
  const setMuted = useSetMuted();
  const report = useReportUser(market);

  const [mode, setMode] = useState('menu');   // 'menu' | 'report'
  const [reason, setReason] = useState(null);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);

  const close = () => { setMode('menu'); setReason(null); setDetails(''); setAlsoBlock(true); onClose(); };

  const blocked = !!rel?.blocked;
  const muted = !!rel?.muted;
  const restricted = !!rel?.restricted;

  const fail = (e) => Alert.alert(t('pp.notUpdated'), t('pp.tryAgain'));

  // Blocking is the one irreversible-feeling action here, so it confirms first and says
  // what it will do to the follow edges — which the server removes, not the client.
  const onBlockPress = () => {
    if (blocked) {
      Alert.alert(t('safety.unblockConfirm', { name: display }), undefined, [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('safety.unblock'), onPress: () => setBlocked.mutate({ targetId: userId, blocked: false }, { onError: fail }) },
      ]);
      return;
    }
    Alert.alert(t('safety.blockConfirm', { name: display }), t('safety.blockConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('safety.block'),
        style: 'destructive',
        onPress: () => setBlocked.mutate({ targetId: userId, blocked: true }, {
          onSuccess: () => { close(); onBlocked?.(); },
          onError: fail,
        }),
      },
    ]);
  };

  // Mute and restrict are two modes of one row in the database, so selecting one clears
  // the other rather than stacking.
  const toggleMute = (next) => {
    const already = next === 'mute' ? muted : restricted;
    setMuted.mutate({ targetId: userId, mode: already ? null : next }, { onError: fail });
  };

  const submitReport = () => {
    if (!reason) return;
    report.mutate({ targetId: userId, reason, details, block: alsoBlock }, {
      onSuccess: () => { close(); if (alsoBlock) onBlocked?.(); Alert.alert(t('safety.thanks')); },
      onError: fail,
    });
  };

  const title = mode === 'report' ? t('safety.reportPersonTitle', { name: display }) : display;

  return (
    <Sheet visible={visible} onClose={close} title={title}>
      {isLoading && mode === 'menu' ? (
        <View style={styles.center}><Spinner color={colors.accent} /></View>
      ) : mode === 'report' ? (
        <View>
          <AppText variant="meta" color={colors.textLo} style={styles.label}>{t('safety.reason')}</AppText>
          <View style={styles.chips}>
            {REASONS.map((r) => {
              const on = reason === r;
              return (
                <TouchableOpacity key={r} style={[styles.chip, on && styles.chipOn]} onPress={() => setReason(r)}
                  accessibilityRole="button" aria-pressed={on}>
                  <AppText variant="label" color={on ? colors.onAccent : colors.textLo}>{t(`safety.reason_${r}`)}</AppText>
                </TouchableOpacity>
              );
            })}
          </View>

          <TextInput
            style={styles.input}
            value={details} onChangeText={setDetails}
            placeholder={t('safety.describe')} placeholderTextColor={colors.textMute}
            multiline maxLength={500}
          />

          {/* Checked by default: reporting someone is usually the same wish as not
              hearing from them again, and the server does both in one call so the block
              cannot fail after the report has already landed. */}
          <TouchableOpacity style={styles.checkRow} onPress={() => setAlsoBlock((v) => !v)}
            accessibilityRole="checkbox" aria-checked={alsoBlock}>
            <View style={[styles.box, alsoBlock && styles.boxOn]}>
              {alsoBlock ? <Icon name="check" size={13} color={colors.onAccent} /> : null}
            </View>
            <AppText variant="body">{t('safety.alsoBlock')}</AppText>
          </TouchableOpacity>

          <Button label={t('safety.submit')} loading={report.isPending} disabled={!reason} onPress={submitReport} style={styles.submit} />
          <TouchableOpacity accessibilityRole="button" onPress={() => setMode('menu')} style={styles.back}>
            <AppText variant="meta" color={colors.textLo}>{t('common.back')}</AppText>
          </TouchableOpacity>
        </View>
      ) : (
        <View>
          {/* Ordered least to most severe. A blocked person's mute/restrict rows are
              hidden because a block already supersedes both — the server deletes any
              mute when a block is placed, so offering them would be a lie. */}
          {!blocked && (
            <>
              <Row icon="bell" label={muted ? t('safety.unmute') : t('safety.mute')} hint={t('safety.muteHint')}
                active={muted} busy={setMuted.isPending} onPress={() => toggleMute('mute')} />
              <Row icon="close" label={restricted ? t('safety.unrestrict') : t('safety.restrict')} hint={t('safety.restrictHint')}
                active={restricted} busy={setMuted.isPending} onPress={() => toggleMute('restrict')} />
            </>
          )}
          <Row icon="trash" label={blocked ? t('safety.unblock') : t('safety.block')} hint={t('safety.blockHint')}
            tone="danger" active={blocked} busy={setBlocked.isPending} onPress={onBlockPress} />
          <Row icon="flag" label={t('safety.reportPerson')} hint={t('safety.reportTitle')}
            tone="danger" onPress={() => setMode('report')} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  center: { paddingVertical: space.xl, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.base, paddingHorizontal: space.sm, borderRadius: radius.md },
  rowActive: { backgroundColor: colors.bgElevated2 },
  rowText: { flex: 1, gap: 3 },
  hint: { lineHeight: 17 },
  label: { marginBottom: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.base },
  chip: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, borderRadius: radius.sm, paddingVertical: 8, paddingHorizontal: 13 },
  chipOn: { backgroundColor: colors.danger, borderColor: colors.danger },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, borderRadius: radius.md, padding: 12, fontSize: 15, fontFamily: fonts.body, color: colors.textHi, minHeight: 90, textAlignVertical: 'top', marginBottom: space.base },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  box: { width: 20, height: 20, borderRadius: 5, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  submit: { marginTop: space.sm },
  back: { alignSelf: 'center', paddingVertical: space.md },
});
