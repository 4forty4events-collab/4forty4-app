import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Animated, StyleSheet, Platform } from 'react-native';
import { dur, ease, ND } from '../../lib/motion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, isDark, fonts, useReducedMotion } from '../../lib/theme';
import { NAV_ICONS, ExploreIcon } from './NavIcons';
import { useLocale } from '../../providers/LocaleProvider';

// Distinctive but self-explanatory names — a step up from the generic
// Explore/Saved/Trips set (which reads like every travel app) while staying
// instantly legible for new users. The custom icons + capsule carry the flair.
const LABELS = {
  BrowseTab: 'Discover',    // the live feed — active, on-brand
  FeedTab: 'Feed',          // the social surface — moments from people
  TripsTab: 'Outings',      // on-brand for a going-out app; Budget folds in here
  SavedTab: 'Saved',        // bookmark = curating a collection, not a social heart
  ProfileTab: 'You',        // friendly + modern, not stock "Profile"
};

const MARK_W = 34; // the lime marker over the active tab

// The phone's navigation: a solid bar on the bottom edge, so it never covers what you are
// reading. A square-cut lime marker (the start of the logo's ribbon) slides to the active tab.
export function FloatingTabBar({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const { t, language } = useLocale();
  const navLabel = (s) => { const v = t(`nav.${s}`); return v === `nav.${s}` ? s : v; };
  const reduced = useReducedMotion();
  const [podWidth, setPodWidth] = useState(0);

  const n = state.routes.length;
  const tabW = podWidth ? podWidth / n : 0;

  // One shared value = the active index; the capsule's X is index × tabWidth.
  const anim = useRef(new Animated.Value(state.index)).current;
  useEffect(() => {
    if (reduced) { anim.setValue(state.index); return; }
    Animated.timing(anim, { toValue: state.index, duration: dur.enter, easing: ease.standard, useNativeDriver: ND }).start();
  }, [state.index, reduced, anim]);
  // On web the pod itself mirrors for Arabic, so the capsule slides from the right.
  const rtl = Platform.OS === 'web' && language === 'ar';
  const translateX = Animated.multiply(anim, rtl ? -tabW : tabW);

  return (
    <View dataSet={{ hideOnKb: '1' }} style={[styles.wrap, { paddingBottom: insets.bottom }]} pointerEvents="box-none">
      <View style={styles.pod} onLayout={(e) => setPodWidth(e.nativeEvent.layout.width)}>
        {tabW > 0 && (
          <Animated.View pointerEvents="none" style={[styles.track, { width: tabW, transform: [{ translateX }] }]}><View style={styles.mark} /></Animated.View>
        )}

        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const Icon = NAV_ICONS[route.name] ?? ExploreIcon;
          const label = navLabel(LABELS[route.name] ?? route.name);
          const onPress = () => {
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
          };
          return (
            <Pressable
              key={route.key}
              style={styles.tab}
              onPress={onPress}
              accessibilityRole="button"
              aria-current={(focused) ? 'page' : undefined}
              accessibilityLabel={label}
            >
              <View style={styles.iconWrap}>
                <Icon active={focused} size={23} />
              </View>
              <Text numberOfLines={1} style={[styles.label, language === 'ar' && { fontFamily: fonts.arabicSemi, letterSpacing: 0 }, focused ? styles.labelOn : styles.labelOff]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.bgBase, borderTopWidth: 1, borderTopColor: colors.line },
  pod: { flexDirection: 'row' },
  track: { position: 'absolute', start: 0, top: -1, alignItems: 'center' },
  mark: { width: MARK_W, height: 4, backgroundColor: isDark ? colors.mark : colors.accent },
  tab: { flex: 1, minHeight: 58, alignItems: 'center', justifyContent: 'center', paddingTop: 6, paddingBottom: 6, gap: 2 },
  iconWrap: { width: 28, height: 25, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 16 },
  labelOn: { color: colors.textHi },
  labelOff: { color: colors.textLo },
});
