import React, { useState } from 'react';
import { leave } from '../lib/leave';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { useLocale } from '../providers/LocaleProvider';
import { useSession } from '../providers/SessionProvider';
import { AppText, colors, space, radius, fonts, useLayout, columnsFor, tint } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { LookbookCard } from '../components/merch/LookbookCard';
import { TipJarCard } from '../components/merch/TipJarCard';
import { MerchCheckoutSheet } from '../components/merch/MerchCheckoutSheet';
import { useMerchProducts } from '../lib/merch/hooks';
import { BRAND, MARKETS, formatPrice } from '../components/merch/catalog';

// The Merch & Support lookbook — an ultra-premium storefront for the TOZVINZWISISA
// capsule that funds the platform. Editorial, spacious, image-forward. Checkout is
// strictly local manual payment (CCP / EcoCash) + courier delivery; see catalog.js.
const MEASURE = 1120;

export default function MerchScreen({ navigation }) {
  const { market } = useMarket();
  // Desktop: a centred measure with the lookbook as a grid of plates.
  const { isDesktop, contentW } = useLayout();
  const inner = Math.min(contentW, MEASURE + space.lg * 2) - space.lg * 2;
  const cols = isDesktop ? columnsFor(inner, 320, space.lg, 3) : 1;
  const cellW = cols > 1 ? Math.floor((inner - space.lg * (cols - 1)) / cols) : undefined;
  const { t } = useLocale();
  const { profile } = useSession();
  const m = MARKETS[market] ?? MARKETS.DZ;
  const [order, setOrder] = useState(null); // { title, subtitle, priceLabel } | null

  // Only what's actually for sale: the admin-managed merch_products table. Offline or
  // empty says so — a built-in list could show pieces (or prices) that aren't real.
  const { data: liveProducts, isLoading: productsLoading, isError: productsError, refetch } = useMerchProducts();
  const products = liveProducts ?? [];

  const openProduct = (p) =>
    setOrder({
      kind: 'product', title: p.name, subtitle: `${p.category} · ${BRAND}`,
      priceLabel: formatPrice(p.price, market),
      images: p.images?.length ? p.images : (p.image ? [p.image] : []),
      sizes: p.sizes ?? [],
    });
  const openTip = (amountLabel) =>
    setOrder({ kind: 'tip', title: t('shop.tip'), subtitle: null, priceLabel: amountLabel });

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => leave(navigation)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.back')}>
          <Icon name="back" size={24} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading">{t('shop.title')}</AppText>
        {profile?.is_admin ? (
          <TouchableOpacity accessibilityRole="button" onPress={() => navigation.navigate('MerchManager')} hitSlop={10}>
            <AppText variant="label" color={colors.accent2}>{t('shop.manage')}</AppText>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, isDesktop && { width: '100%', maxWidth: MEASURE + space.lg * 2, alignSelf: 'center' }]} showsVerticalScrollIndicator={false}>
        <AppText variant="display">{BRAND}</AppText>
        <AppText variant="bodyLg" color={colors.textLo} style={styles.lede}>{t('shop.kicker')}. {t('shop.lede')}</AppText>

        {/* The lookbook */}
        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>{t('shop.coll')}</AppText>
        <View style={cols > 1 ? styles.grid : null}>
          {products.map((p) => (
            <LookbookCard key={p.id} product={p} market={market} onPress={() => openProduct(p)} width={cellW} />
          ))}
        </View>
        {!products.length ? (
          <View style={styles.collectionEmpty}>
            <AppText variant="body" color={colors.textLo}>
              {productsLoading ? t('shop.loading') : productsError ? t('shop.err') : t('shop.empty')}
            </AppText>
            {productsError ? (
              <TouchableOpacity accessibilityRole="button" onPress={() => refetch()} hitSlop={8}>
                <AppText variant="label" color={colors.accent2}>{t('shop.retry')}</AppText>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Direct support */}
        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>{t('shop.or')}</AppText>
        <TipJarCard market={market} onContribute={openTip} />

        {/* Fulfilment footer */}
        <View style={styles.footer}>
          <AppText variant="label" color={colors.textHi} style={styles.footerHead}>{t('shop.foot')}</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.footerText}>
            {t('shop.footB', { method: m.method, country: t(MARKETS[market] ? `shop.c_${market}` : 'shop.c_DZ') })}
          </AppText>
        </View>
        <View style={{ height: space.huge }} />
      </ScrollView>

      <MerchCheckoutSheet visible={!!order} order={order} market={market} onClose={() => setOrder(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  collectionEmpty: { gap: space.sm, paddingVertical: space.lg, alignItems: 'flex-start' },
  container: { flex: 1, backgroundColor: colors.bgBase },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.base, paddingVertical: space.sm },
  content: { paddingHorizontal: space.lg, paddingTop: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.lg },

  brandKicker: { marginBottom: space.sm },
  h1: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, color: colors.textHi },
  h1sub: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, color: colors.accent },
  lede: { marginTop: space.base, lineHeight: 25 },

  pledge: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg, backgroundColor: tint(colors.success, 0.09), borderWidth: 1, borderColor: tint(colors.success, 0.3), borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.base },
  pledgeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  pledgeText: { flex: 1, lineHeight: 19 },

  sectionLabel: { marginTop: space.huge, marginBottom: space.lg },

  footer: { marginTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: space.lg },
  footerHead: { letterSpacing: 0.3 },
  footerText: { marginTop: space.sm, lineHeight: 22 },
});
