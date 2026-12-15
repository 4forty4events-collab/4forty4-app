import React, { useState } from 'react';
import { View, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMarket } from '../providers/MarketProvider';
import { useSession } from '../providers/SessionProvider';
import { AppText, colors, space, radius, fonts, useLayout, columnsFor } from '../lib/theme';
import { Icon } from '../components/ui/Icon';
import { LookbookCard } from '../components/merch/LookbookCard';
import { TipJarCard } from '../components/merch/TipJarCard';
import { MerchCheckoutSheet } from '../components/merch/MerchCheckoutSheet';
import { useMerchProducts } from '../lib/merch/hooks';
import { BRAND, PROCEEDS_TAG, MARKETS, formatPrice } from '../components/merch/catalog';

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
    setOrder({ kind: 'tip', title: 'Direct contribution', subtitle: 'Tip the Vision · thank you 🙏', priceLabel: amountLabel });

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={10}>
          <Icon name="chevronLeft" size={24} color={colors.textHi} />
        </TouchableOpacity>
        <AppText variant="heading">Merch & Support</AppText>
        {profile?.is_admin ? (
          <TouchableOpacity onPress={() => navigation.navigate('MerchManager')} hitSlop={10}>
            <AppText variant="label" color={colors.accent2}>Manage</AppText>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.content, isDesktop && { width: '100%', maxWidth: MEASURE + space.lg * 2, alignSelf: 'center' }]} showsVerticalScrollIndicator={false}>
        {/* Editorial masthead */}
        <AppText variant="caption" color={colors.accent} style={styles.brandKicker}>{BRAND} · OFFICIAL CAPSULE</AppText>
        <AppText style={styles.h1}>Support the Vision</AppText>
        <AppText style={styles.h1sub}>· Wear the Flagship</AppText>
        <AppText variant="bodyLg" color={colors.textLo} style={styles.lede}>
          A small-batch streetwear capsule, cut heavy and finished clean. Every piece keeps 4Forty4
          independent — no ads, no investors, just you and the culture.
        </AppText>

        {/* Proceeds pledge */}
        <View style={styles.pledge}>
          <View style={styles.pledgeDot} />
          <AppText variant="label" color={colors.textHi} style={styles.pledgeText}>{PROCEEDS_TAG}</AppText>
        </View>

        {/* The lookbook */}
        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>THE COLLECTION</AppText>
        <View style={cols > 1 ? styles.grid : null}>
          {products.map((p) => (
            <LookbookCard key={p.id} product={p} market={market} onPress={() => openProduct(p)} width={cellW} />
          ))}
        </View>
        {!products.length ? (
          <View style={styles.collectionEmpty}>
            <AppText variant="body" color={colors.textLo}>
              {productsLoading ? 'Loading the collection…' : productsError ? 'Couldn’t load the collection.' : 'The next drop isn’t up yet.'}
            </AppText>
            {productsError ? (
              <TouchableOpacity onPress={() => refetch()} hitSlop={8}>
                <AppText variant="label" color={colors.accent2}>Try again</AppText>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Direct support */}
        <AppText variant="caption" color={colors.textMute} style={styles.sectionLabel}>OR JUST SUPPORT</AppText>
        <TipJarCard market={market} onContribute={openTip} />

        {/* Fulfilment footer */}
        <View style={styles.footer}>
          <AppText variant="label" color={colors.textHi} style={styles.footerHead}>Made to last · delivered local</AppText>
          <AppText variant="body" color={colors.textLo} style={styles.footerText}>
            Pay by {m.method} — no card required. We fulfil every order by local courier / {m.courier} across {m.country},
            confirming your address personally before it ships.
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

  brandKicker: { letterSpacing: 2.4, marginBottom: space.sm },
  h1: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, color: colors.textHi },
  h1sub: { fontFamily: fonts.display, fontSize: 40, lineHeight: 46, color: colors.accent },
  lede: { marginTop: space.base, lineHeight: 25 },

  pledge: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg, backgroundColor: 'rgba(79,190,143,0.09)', borderWidth: 1, borderColor: 'rgba(79,190,143,0.3)', borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.base },
  pledgeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success },
  pledgeText: { flex: 1, lineHeight: 19 },

  sectionLabel: { marginTop: space.huge, marginBottom: space.lg, letterSpacing: 2 },

  footer: { marginTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: space.lg },
  footerHead: { letterSpacing: 0.3 },
  footerText: { marginTop: space.sm, lineHeight: 22 },
});
