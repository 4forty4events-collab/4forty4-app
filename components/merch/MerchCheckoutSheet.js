import React, { useEffect, useMemo, useState } from 'react';
import { Modal, View, Pressable, ScrollView, TextInput, Image, StyleSheet } from 'react-native';
import { Icon } from '../ui/Icon';
import { KeyboardAwareView } from '../ui/KeyboardAwareView';
import { AppText, TEXT_END, colors, space, radius, fonts, tint } from '../../lib/theme';
import { useLocale } from '../../providers/LocaleProvider';
import { useMerchPayment } from '../../lib/merch/hooks';
import { placeMerchOrder } from '../../lib/merch/merchRepository';
import { MARKETS, configuredPayment } from './catalog';
import { imageVariant } from '../../lib/images/variants';

// Only admin-entered, real details. A method that isn't configured is null — never a
// sample account (see configuredPayment).
function mergePayment(dbPay) {
  return { CCP: configuredPayment('CCP', dbPay?.CCP), EcoCash: configuredPayment('EcoCash', dbPay?.EcoCash) };
}

// One payment destination, rendered as a card. The account values are `selectable`
// so a long-press natively copies them — no clipboard dependency, no fake gateway.
function PaymentBlock({ p, primary }) {
  const { t } = useLocale();
  if (!p) return null;
  return (
    <View style={[styles.payCard, primary && styles.payCardPrimary]}>
      <View style={styles.payHead}>
        <AppText variant="bodySemi" color={primary ? colors.textHi : colors.textLo}>{p.label}</AppText>
        {primary ? <View style={styles.recommend}><AppText style={styles.recommendText}>{t('shop.region')}</AppText></View> : null}
      </View>
      <AppText variant="caption" color={colors.textMute} style={styles.payTag}>{p.tag}</AppText>
      <View style={styles.lines}>
        {p.lines.map(([k, v]) => (
          <View key={k} style={styles.lineRow}>
            <AppText variant="meta" color={colors.textMute} style={styles.lineKey}>{k}</AppText>
            <AppText variant="bodySemi" color={colors.textHi} style={styles.lineVal} selectable>{v}</AppText>
          </View>
        ))}
      </View>
      <AppText variant="meta" color={colors.textLo} style={styles.payNote}>{p.note}</AppText>
    </View>
  );
}

// Manual-payment checkout. NO card fields / Stripe / gateway — strictly CCP (Algeria)
// or EcoCash (Zimbabwe), with fulfilment by local courier / livraison. `order` is the
// generic { title, priceLabel } shape shared by apparel and the tip jar.
//
// The delivery step CAPTURES name/phone/address locally (no backend): on confirm the
// sheet flips to a summary the buyer sends alongside their payment receipt, which is
// how orders are reconciled manually today.
export function MerchCheckoutSheet({ visible, order, market, onClose }) {
  const m = MARKETS[market] ?? MARKETS.DZ;
  const { t } = useLocale();
  const primaryKey = m.method; // 'CCP' | 'EcoCash'
  const otherKey = primaryKey === 'CCP' ? 'EcoCash' : 'CCP';
  const isTip = order?.kind === 'tip';

  // Live admin-entered destinations only.
  const { data: dbPay, isLoading: payLoading, isError: payError } = useMerchPayment();
  const payment = useMemo(() => mergePayment(dbPay), [dbPay]);
  // No real account for this region (or we couldn't load one): say so, take no order.
  const canPay = !!payment[primaryKey];

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [size, setSize] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  // Reset the form each time the sheet opens for a new order.
  useEffect(() => {
    if (visible) { setName(''); setPhone(''); setAddress(''); setSize(null); setSubmitted(false); setPlacing(false); setSaveFailed(false); }
  }, [visible, order]);

  const hasSizes = !isTip && Array.isArray(order?.sizes) && order.sizes.length > 0;
  // A tip needs no shipping address — just a name/phone so we can say thanks. Apparel
  // with sizes also needs a size chosen.
  const ready = canPay && name.trim() && phone.trim() && (isTip || address.trim()) && (!hasSizes || !!size);

  // Persist the order, then flip to the confirmation. A failed save says so and asks the
  // buyer not to pay: there is no public inbox where they could send a receipt.
  const confirm = async () => {
    if (!ready || placing) return;
    setPlacing(true);
    setSaveFailed(false);
    try {
      await placeMerchOrder({
        kind: isTip ? 'tip' : 'product',
        itemName: order?.title ?? 'Order',
        size: hasSizes ? size : null,
        amountLabel: order?.priceLabel ?? null,
        market,
        payMethod: m.method,
        name: name.trim(),
        phone: phone.trim(),
        address: isTip ? null : address.trim(),
        imageUrl: order?.images?.[0] ?? null,
      });
      setSubmitted(true);
    } catch {
      setSaveFailed(true); // stay on the form, with everything still typed in
    } finally {
      setPlacing(false);
    }
  };

  const steps = [
    t('shop.s1', { method: primaryKey }), t('shop.s2'), t(isTip ? 'shop.s3t' : 'shop.s3'),
  ];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAwareView>
        <View style={styles.fill}>
          <Pressable style={styles.backdrop} onPress={onClose} />
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
              {submitted ? (
                <>
                  <ConfirmationView order={order} market={market} name={name} phone={phone} address={address} size={size} isTip={isTip} onClose={onClose} />
                </>
              ) : (
                <>
                  <AppText variant="caption" color={colors.accent} style={styles.kicker}>{t('shop.nocard')}</AppText>
                  <AppText variant="title" style={styles.title}>{t(isTip ? 'shop.checkoutT' : 'shop.checkout')}</AppText>

                  {order ? (
                    <>
                      <View style={styles.orderRow}>
                        <View style={{ flex: 1 }}>
                          <AppText variant="bodySemi" numberOfLines={2}>{order.title}</AppText>
                          {order.subtitle ? <AppText variant="meta" color={colors.textLo} style={styles.orderSub}>{order.subtitle}</AppText> : null}
                        </View>
                        <View style={styles.orderPrice}><AppText style={styles.orderPriceText}>{order.priceLabel}</AppText></View>
                      </View>
                      {order.images?.length ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.orderThumbs} keyboardShouldPersistTaps="handled">
                          {order.images.map((uri, i) => <Image key={`${uri}-${i}`} source={{ uri: imageVariant(uri, 'card') }} style={styles.orderThumb} />)}
                        </ScrollView>
                      ) : null}
                    </>
                  ) : null}

                  {/* Size selection (apparel with sizes) */}
                  {hasSizes ? (
                    <>
                      <AppText variant="caption" color={colors.textMute} style={styles.section}>{t('shop.pickSize')}</AppText>
                      <View style={styles.sizeRow}>
                        {order.sizes.map(({ size: code, soldOut }) => {
                          const on = size === code;
                          return (
                            <Pressable
                              key={code}
                              onPress={() => !soldOut && setSize(code)}
                              disabled={soldOut}
                              style={[styles.sizeChip, on && styles.sizeChipOn, soldOut && styles.sizeChipGone]}
                              accessibilityRole="button"
                              aria-pressed={on} aria-disabled={soldOut}
                            >
                              <AppText variant="label" color={on ? colors.onAccent : (soldOut ? colors.textMute : colors.textHi)} style={soldOut ? styles.sizeStrike : null}>{code}</AppText>
                            </Pressable>
                          );
                        })}
                      </View>
                    </>
                  ) : null}

                  {/* Delivery capture */}
                  <AppText variant="caption" color={colors.textMute} style={styles.section}>
                    {t(isTip ? 'shop.details' : 'shop.delivery')}
                  </AppText>
                  <TextInput
                    style={styles.input}
                    value={name} onChangeText={setName}
                    placeholder={t('shop.name')} aria-label={t('shop.name')} placeholderTextColor={colors.textMute}
                    returnKeyType="next"
                  />
                  <TextInput
                    style={styles.input}
                    value={phone} onChangeText={setPhone}
                    placeholder={t('shop.phone')} aria-label={t('shop.phone')} placeholderTextColor={colors.textMute}
                    keyboardType="phone-pad"
                  />
                  {!isTip ? (
                    <TextInput
                      style={[styles.input, styles.inputMulti]}
                      value={address} onChangeText={setAddress}
                      placeholder={t('shop.addr')} aria-label={t('shop.addr')}
                      placeholderTextColor={colors.textMute}
                      multiline
                    />
                  ) : null}

                  {/* Payment destinations */}
                  <AppText variant="caption" color={colors.textMute} style={styles.section}>{t('shop.pay')}</AppText>
                  {canPay ? (
                    <PaymentBlock p={payment[primaryKey]} primary />
                  ) : (
                    <View style={styles.notRecorded}>
                      <AppText variant="bodySemi">
                        {payLoading ? t('shop.payLoad') : payError ? t('shop.payErr') : t('shop.payOff', { method: primaryKey })}
                      </AppText>
                      {!payLoading ? (
                        <AppText variant="meta" color={colors.textLo}>
                          {t(payError ? 'shop.payErrB' : 'shop.payOffB')}
                        </AppText>
                      ) : null}
                    </View>
                  )}
                  {payment[otherKey] ? (
                    <>
                      <AppText variant="meta" color={colors.textMute} style={styles.alsoLabel}>{t('shop.also')}</AppText>
                      <PaymentBlock p={payment[otherKey]} />
                    </>
                  ) : null}

                  {/* How it works */}
                  <AppText variant="caption" color={colors.textMute} style={styles.section}>{t('shop.how')}</AppText>
                  {steps.map((s, i) => (
                    <View key={i} style={styles.stepRow}>
                      <View style={styles.stepNum}><AppText style={styles.stepNumText}>{i + 1}</AppText></View>
                      <AppText variant="body" color={colors.textLo} style={styles.stepText}>{s}</AppText>
                    </View>
                  ))}

                  {saveFailed ? (
                    <View style={styles.notRecorded}>
                      <AppText variant="bodySemi" color={colors.danger}>{t('shop.fail')}</AppText>
                      <AppText variant="meta" color={colors.textLo}>{t('shop.failB')}</AppText>
                    </View>
                  ) : null}
                  <Pressable
                    onPress={confirm}
                    disabled={!ready || placing}
                    style={({ pressed }) => [styles.done, (!ready || placing) && styles.doneOff, pressed && ready && !placing && styles.donePressed]}
                    accessibilityRole="button"
                  >
                    <AppText variant="label" color={colors.onAccent}>{t(placing ? 'shop.placing' : isTip ? 'shop.placeT' : 'shop.place')}</AppText>
                    {!placing ? <Icon name="forward" size={18} color={colors.onAccent} /> : null}
                  </Pressable>
                  {!ready ? (
                    <AppText variant="caption" color={colors.textMute} style={styles.gateHint}>
                      {t(hasSizes && !size ? 'shop.needSize' : isTip ? 'shop.needT' : 'shop.need')}
                    </AppText>
                  ) : null}
                  <View style={{ height: space.md }} />
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </KeyboardAwareView>
    </Modal>
  );
}

// Post-confirm summary. Everything is `selectable` so the buyer can copy the whole
// block into WhatsApp/Instagram alongside their payment receipt to finalise the order.
function ConfirmationView({ order, market, name, phone, address, size, isTip, onClose }) {
  const m = MARKETS[market] ?? MARKETS.DZ;
  const { t } = useLocale();
  const rows = [
    [t('shop.r_item'), order?.title],
    ...(size ? [[t('shop.pickSize'), size]] : []),
    [t('shop.r_amount'), order?.priceLabel],
    [t('shop.r_pay'), m.method],
    [t('shop.r_name'), name.trim()],
    [t('shop.r_phone'), phone.trim()],
    ...(isTip ? [] : [[t('shop.r_to'), address.trim()]]),
  ];
  return (
    <View>
      <View style={styles.successBadge}><Icon name="check" size={26} color={colors.onAccent} /></View>
      <AppText variant="title" style={styles.successTitle}>{t(isTip ? 'shop.notedT' : 'shop.noted')}</AppText>
      <AppText variant="body" color={colors.textLo} style={styles.successLede}>{t('shop.next')}</AppText>

      <View style={styles.summaryCard}>
        {rows.map(([k, v]) => (
          <View key={k} style={styles.summaryRow}>
            <AppText variant="meta" color={colors.textMute} style={styles.summaryKey}>{k}</AppText>
            <AppText variant="bodySemi" color={colors.textHi} style={styles.summaryVal} selectable>{v}</AppText>
          </View>
        ))}
      </View>

      <Pressable onPress={onClose} style={({ pressed }) => [styles.done, pressed && styles.donePressed]} accessibilityRole="button">
        <Icon name="check" size={18} color={colors.onAccent} />
        <AppText variant="label" color={colors.onAccent}>{t('shop.done')}</AppText>
      </Pressable>
      <View style={{ height: space.md }} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: tint(colors.shade, 0.66) },
  sheet: { maxHeight: '90%', backgroundColor: colors.bgElevated, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderTopWidth: 1, borderColor: colors.line, paddingTop: space.sm },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.line, marginBottom: space.sm },
  scroll: { paddingHorizontal: space.lg, paddingBottom: space.lg },

  kicker: { marginTop: space.xs },
  title: { marginTop: 4, marginBottom: space.base },

  orderRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.base },
  orderSub: { marginTop: 3 },
  orderPrice: { backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 7, paddingHorizontal: 14 },
  orderPriceText: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.onAccent },
  orderThumbs: { gap: space.sm, paddingTop: space.md },
  orderThumb: { width: 72, height: 90, borderRadius: radius.md, backgroundColor: colors.bgElevated2 },

  section: { marginTop: space.xl, marginBottom: space.md },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, fontFamily: fonts.body, color: colors.textHi, marginBottom: space.sm },
  inputMulti: { minHeight: 64, textAlignVertical: 'top' },

  sizeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sizeChip: { minWidth: 48, alignItems: 'center', paddingVertical: 11, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bgBase },
  sizeChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  sizeChipGone: { opacity: 0.45, borderStyle: 'dashed' },
  sizeStrike: { textDecorationLine: 'line-through' },

  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginBottom: space.md },
  stepNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.bgElevated2, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontFamily: fonts.bodyBold, fontSize: 12, color: colors.accent },
  stepText: { flex: 1, lineHeight: 21 },

  notRecorded: { gap: 4, backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.base, marginBottom: space.md },
  payCard: { backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.base, marginBottom: space.md },
  payCardPrimary: { borderColor: colors.accent, backgroundColor: tint(colors.accent, 0.07) },
  payHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  recommend: { backgroundColor: colors.accent, borderRadius: radius.sm, paddingVertical: 3, paddingHorizontal: 8 },
  recommendText: { fontFamily: fonts.bodyBold, fontSize: 9, color: colors.onAccent },
  payTag: { marginTop: 3, letterSpacing: 0.5 },
  lines: { marginTop: space.md, gap: space.sm },
  lineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  lineKey: { width: 96 },
  lineVal: { flex: 1, textAlign: TEXT_END },
  payNote: { marginTop: space.md, lineHeight: 19 },

  alsoLabel: { marginBottom: space.sm },

  deliveryCard: { flexDirection: 'row', gap: space.md, backgroundColor: tint(colors.success, 0.09), borderWidth: 1, borderColor: tint(colors.success, 0.32), borderRadius: radius.lg, padding: space.base, marginTop: space.md },
  deliveryIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(colors.success, 0.16) },
  deliveryEmoji: { fontSize: 20, lineHeight: 26 },
  deliveryText: { marginTop: 4, lineHeight: 19 },

  done: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, marginTop: space.xl, backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: 15 },
  donePressed: { backgroundColor: colors.accentPress },
  doneOff: { opacity: 0.45 },
  gateHint: { textAlign: 'center', marginTop: space.sm },

  // Confirmation
  successBadge: { alignSelf: 'center', width: 56, height: 56, borderRadius: 28, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center', marginTop: space.md, marginBottom: space.base },
  successTitle: { textAlign: 'center' },
  successLede: { textAlign: 'center', marginTop: space.sm, lineHeight: 22 },
  summaryCard: { backgroundColor: colors.bgBase, borderWidth: 1, borderColor: colors.line, borderRadius: radius.lg, padding: space.base, marginTop: space.lg, gap: space.sm },
  summaryRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: space.md },
  summaryKey: { width: 88, paddingTop: 1 },
  summaryVal: { flex: 1, textAlign: TEXT_END },
  nextCard: { flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: colors.bgElevated2, borderRadius: radius.lg, padding: space.base, marginTop: space.md },
  nextEmoji: { fontSize: 20, lineHeight: 26 },
  nextText: { flex: 1, lineHeight: 19 },
});
