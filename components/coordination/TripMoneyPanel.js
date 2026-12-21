// Outing money: who paid for what, and the fewest transfers that settle everyone.
// A shared record, not a payment — Purday never moves money. Every figure is derived
// from rows people entered (trip_expenses); nothing is estimated or invented.
import React, { useMemo, useState } from 'react';
import { useLocale } from '../../providers/LocaleProvider';
import { errorText } from '../../lib/i18n/errors';
import { View, ScrollView, Pressable, TextInput, StyleSheet, Alert, Platform } from 'react-native';
import { AppText, colors, space, radius, fonts } from '../../lib/theme';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Sheet } from '../ui/Sheet';
import { useTripExpenses, useAddTripExpense, useDeleteTripExpense } from '../../lib/coordination/hooks';
import { balances, settleUp, totalMinor, shares } from '../../lib/coordination/expenses';
import { toMinor, fromMinor, formatMoney } from '../../lib/money';

const money = (minor, cur) => formatMoney(fromMinor(minor, cur), cur) ?? '—';

export function TripMoneyPanel({ tripId, participants, currency, userId, canEdit, isParticipant }) {
  const { t: tr } = useLocale();
  const { data: expenses = [], isLoading, error } = useTripExpenses(tripId, isParticipant);
  const del = useDeleteTripExpense(tripId);
  const [addOpen, setAddOpen] = useState(false);

  const nameOf = useMemo(() => {
    const m = new Map((participants ?? []).map((p) => [p.userId, p.userId === userId ? tr('money.you') : (p.name ?? tr('out.explorer'))]));
    return (id) => m.get(id) ?? tr('money.formerMember');
  }, [participants, userId, tr]);

  // Expenses in another currency (if the outing's currency changed) are shown but kept
  // out of the maths rather than silently converted.
  const same = expenses.filter((e) => e.currency === currency);
  const other = expenses.length - same.length;
  const rows = useMemo(() => balances(same), [same]);
  const transfers = useMemo(() => settleUp(rows), [rows]);
  const total = totalMinor(same);
  const me = rows.find((r) => r.userId === userId);

  if (!isParticipant) {
    return (
      <View style={styles.center}>
        <AppText variant="body" color={colors.textLo} style={styles.centerText}>{tr('money.membersOnly')}</AppText>
      </View>
    );
  }

  const confirmDelete = (e) => {
    const go = () => del.mutate(e.id, { onError: (err) => Alert.alert(tr('money.couldNotDelete'), errorText(err, tr)) });
    if (Platform.OS === 'web') { go(); return; }
    Alert.alert(tr('money.deleteQ'), `${e.title} · ${money(e.amountMinor, e.currency)}`, [
      { text: tr('money.cancel'), style: 'cancel' },
      { text: tr('money.delete'), style: 'destructive', onPress: go },
    ]);
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content}>
      <View style={styles.summary}>
        <AppText variant="caption" color={colors.textMute}>{tr('money.spentTogether')}</AppText>
        {/* While loading the total is unknown: show a dash, never a made-up 0. */}
        <AppText variant="title" color={colors.textHi}>{isLoading ? '—' : money(total, currency)}</AppText>
        {me ? (
          <AppText variant="bodyMed" color={me.netMinor > 0 ? colors.success : me.netMinor < 0 ? colors.accent : colors.textLo}>
            {me.netMinor > 0 ? tr('money.owed', { v: money(me.netMinor, currency) })
              : me.netMinor < 0 ? tr('money.owe', { v: money(-me.netMinor, currency) })
              : tr('money.even')}
          </AppText>
        ) : null}
        <AppText variant="label" color={colors.textMute}>
          {tr('money.note')}
        </AppText>
      </View>

      <Button label={tr('money.add')} onPress={() => setAddOpen(true)} />

      {error ? <AppText variant="body" color={colors.danger}>{tr('money.loadErr', { e: errorText(error, tr) })}</AppText> : null}
      {isLoading ? <AppText variant="body" color={colors.textLo}>{tr('money.loading')}</AppText> : null}

      {transfers.length ? (
        <View style={styles.block}>
          <AppText variant="caption" color={colors.textMute}>{transfers.length === 1 ? tr('money.settle1') : tr('money.settleN', { n: transfers.length })}</AppText>
          {transfers.map((t) => (
            <View key={`${t.from}>${t.to}`} style={styles.transfer}>
              <AppText variant="bodySemi" color={colors.textHi} style={{ flex: 1 }}>
                {nameOf(t.from)} <AppText variant="body" color={colors.textLo}>{t.from === userId ? tr('money.payYou') : tr('money.pays')}</AppText> {nameOf(t.to)}
              </AppText>
              <AppText variant="num" color={colors.textHi}>{money(t.amountMinor, currency)}</AppText>
            </View>
          ))}
        </View>
      ) : same.length ? (
        <AppText variant="bodyMed" color={colors.success}>{tr('money.allEven')}</AppText>
      ) : null}

      {rows.length ? (
        <View style={styles.block}>
          <AppText variant="caption" color={colors.textMute}>BALANCES</AppText>
          {rows.map((r) => (
            <View key={r.userId} style={styles.balance}>
              <View style={{ flex: 1 }}>
                <AppText variant="bodySemi" color={colors.textHi}>{nameOf(r.userId)}</AppText>
                <AppText variant="label" color={colors.textMute}>paid {money(r.paidMinor, currency)} · share {money(r.shareMinor, currency)}</AppText>
              </View>
              <AppText variant="num" color={r.netMinor > 0 ? colors.success : r.netMinor < 0 ? colors.accent : colors.textLo}>
                {r.netMinor > 0 ? '+' : r.netMinor < 0 ? '−' : ''}{money(Math.abs(r.netMinor), currency)}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.block}>
        <AppText variant="caption" color={colors.textMute}>{tr('money.expensesN', { n: expenses.length })}</AppText>
        {!isLoading && !expenses.length ? (
          <AppText variant="body" color={colors.textLo}>{tr('money.empty')}</AppText>
        ) : null}
        {other ? (
          <AppText variant="label" color={colors.textMute}>{other} in another currency — listed, not included in the totals.</AppText>
        ) : null}
        {expenses.map((e) => {
          const mine = shares(e.amountMinor, e.splitAmong).get(userId);
          const canDelete = e.createdBy === userId || canEdit;
          return (
            <View key={e.id} style={styles.expense}>
              <View style={{ flex: 1 }}>
                <AppText variant="bodySemi" color={colors.textHi}>{e.title}</AppText>
                <AppText variant="label" color={colors.textMute}>
                  {nameOf(e.paidBy)} paid · split {e.splitAmong.length} way{e.splitAmong.length === 1 ? '' : 's'}
                  {mine != null ? ` · your share ${money(mine, e.currency)}` : ''}
                </AppText>
              </View>
              <AppText variant="num" color={colors.textHi}>{money(e.amountMinor, e.currency)}</AppText>
              {canDelete ? (
                <Pressable onPress={() => confirmDelete(e)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr('money.deleteA11y', { title: e.title })} style={styles.del}>
                  <Icon name="trash" size={16} color={colors.textMute} />
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>

      <AddExpenseSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        tripId={tripId}
        participants={participants ?? []}
        currency={currency}
        userId={userId}
        nameOf={nameOf}
      />
    </ScrollView>
  );
}

function AddExpenseSheet({ visible, onClose, tripId, participants, currency, userId, nameOf }) {
  const { t: tr } = useLocale();
  const add = useAddTripExpense(tripId);
  const everyone = participants.map((p) => p.userId);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(userId);
  const [split, setSplit] = useState(null); // null = everyone
  const splitIds = split ?? everyone;

  const amountMinor = toMinor(Number(String(amount).replace(',', '.')), currency);
  const valid = title.trim().length > 0 && amountMinor > 0 && splitIds.length > 0 && !!paidBy;
  const perHead = valid ? shares(amountMinor, splitIds) : null;

  const reset = () => { setTitle(''); setAmount(''); setPaidBy(userId); setSplit(null); };
  const toggle = (id) => {
    const cur = new Set(splitIds);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    setSplit(everyone.filter((x) => cur.has(x)));
  };
  const save = () => {
    if (!valid) return;
    add.mutate(
      { title, amountMinor, currency, paidBy, splitAmong: splitIds },
      {
        onSuccess: () => { reset(); onClose(); },
        onError: (e) => Alert.alert(tr('money.couldNotSave'), errorText(e, tr)),
      },
    );
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={tr('pp.expense')}>
      <View style={styles.form}>
        <AppText variant="label" color={colors.textLo}>{tr('money.what')}</AppText>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder={tr('money.whatPh')}
          placeholderTextColor={colors.textMute}
          maxLength={80}
          style={styles.input}
          accessibilityLabel={tr('money.whatA11y')}
        />
        <AppText variant="label" color={colors.textLo}>Amount ({currency})</AppText>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          placeholder="0"
          placeholderTextColor={colors.textMute}
          keyboardType="decimal-pad"
          style={styles.input}
          accessibilityLabel={tr('money.amountA11y', { c: currency })}
        />
        <AppText variant="label" color={colors.textLo}>{tr('money.whoPaid')}</AppText>
        <View style={styles.chips}>
          {participants.map((p) => (
            <Chip key={p.userId} on={paidBy === p.userId} label={nameOf(p.userId)} onPress={() => setPaidBy(p.userId)} role="radio" />
          ))}
        </View>
        <AppText variant="label" color={colors.textLo}>{tr('money.split')}</AppText>
        <View style={styles.chips}>
          {participants.map((p) => (
            <Chip key={p.userId} on={splitIds.includes(p.userId)} label={nameOf(p.userId)} onPress={() => toggle(p.userId)} role="checkbox" />
          ))}
        </View>
        {perHead && perHead.size ? (
          <AppText variant="label" color={colors.textMute}>
            {[...new Set(perHead.values())].length === 1
              ? `${money([...perHead.values()][0], currency)} each`
              : `${money(Math.min(...perHead.values()), currency)}–${money(Math.max(...perHead.values()), currency)} each (the odd unit goes to the first people)`}
          </AppText>
        ) : null}
        <Button label={tr('money.save')} onPress={save} disabled={!valid} loading={add.isPending} />
      </View>
    </Sheet>
  );
}

function Chip({ on, label, onPress, role }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      aria-checked={on}
      style={[styles.chip, on && styles.chipOn]}
    >
      <AppText variant="label" color={on ? colors.onAccent : colors.textHi}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: space?.lg ?? 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  centerText: { textAlign: 'center' },
  summary: { gap: 4, padding: 16, borderRadius: radius?.lg ?? 16, backgroundColor: colors.bgElevated, borderWidth: 1, borderColor: colors.line },
  block: { gap: 8 },
  transfer: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius?.md ?? 12, backgroundColor: colors.bgElevated },
  balance: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  expense: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.line },
  del: { padding: 6, minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  form: { gap: 10, paddingBottom: 8 },
  input: {
    minHeight: 46, paddingHorizontal: 14, borderRadius: radius?.md ?? 12, borderWidth: 1, borderColor: colors.line,
    backgroundColor: colors.bgBase, color: colors.textHi, fontFamily: fonts.body, fontSize: 16,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgElevated },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
});
