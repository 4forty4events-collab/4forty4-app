// Purday's design tokens: the single source for colour, type, spacing and shape.
//
// Where they come from:
//   Ground  limewashed ivory and forest ink. Algiers is "la blanche", white walls and trees.
//   Lime    a highlighter, not a text colour. It marks what is selected or new and always
//           carries forest text (`mark` + `onMark`), so it reads the same in light and dark.
//   Live    the hot red end of the logo's ribbon. Used only for something happening now.
//   Shape   the logo is a square-cut ribbon that ends in a pin: corners are tight, and full
//           rounds are kept for pins, avatars and status dots.
//
// The logo keeps its own colours. Nothing in the interface copies its gradient.
import { isDark } from './scheme';

const light = {
  bgBase: '#FAF9F2',      // the page: limewash ivory
  bgElevated: '#FFFFFF',  // sheets, inputs, anything that sits on the page
  bgElevated2: '#F0EFE3', // pressed, nested, image placeholders
  bgFrame: '#F3F2E8',     // desktop rail and margins
  line: '#DEDDCE',        // hairlines
  lineStrong: '#8C9182',  // borders that must be seen (3:1)

  textHi: '#17221A',
  textLo: '#4A564C',
  textMute: '#626D62',

  accent: '#1D4A31',      // forest: primary action, active text and icons
  accentPress: '#143623',
  onAccent: '#FBFAF3',
  accent2: '#546A12',     // olive: links and secondary actions
  accent2Press: '#42540D',

  danger: '#B3261E',
  success: '#1E7340',
  warning: '#8A5300',
  info: '#2A5D70',
  star: '#946200',
};

const dark = {
  bgBase: '#0F1611',
  bgElevated: '#182019',
  bgElevated2: '#232D25',
  bgFrame: '#0B110D',
  line: '#2B362D',
  lineStrong: '#6D7A6E',

  textHi: '#F3F3E9',
  textLo: '#B4BEB2',
  textMute: '#94A094',

  accent: '#CBE94A',      // on the dark ground lime can carry text itself
  accentPress: '#B3D034',
  onAccent: '#14210F',
  accent2: '#A9CF86',
  accent2Press: '#8FB66C',

  danger: '#F2857C',
  success: '#6CCB8D',
  warning: '#E9B65A',
  info: '#8FC1D4',
  star: '#EDBE57',
};

// The same in both schemes: brand marks, and everything that sits on a photograph.
const fixed = {
  mark: '#CBE94A',        // lime highlighter fill
  onMark: '#14210F',
  live: '#D42A47',        // LIVE NOW only (white text 5:1)
  onLive: '#FFFFFF',
  forest: '#1D4A31',
  shade: '#0C140E',       // scrims over photos
  onPhoto: '#FFFFFF',
  onPhotoLo: 'rgba(255,255,255,0.84)',
  scrimTop: 'rgba(12,20,14,0)',
  scrimMid: 'rgba(12,20,14,0.38)',
  scrimBottom: 'rgba(12,20,14,0.92)',
  glass: 'rgba(12,20,14,0.72)', // a control sitting on a photo: solid enough to read, no blur
  glassBorder: 'rgba(255,255,255,0.16)',
};

export const colors = { ...(isDark ? dark : light), ...fixed };

// A colour at partial strength: tint(colors.danger, 0.12).
export function tint(hex, alpha) {
  const h = hex.slice(1);
  return `rgba(${[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',')},${alpha})`;
}

export const space = { xs: 4, sm: 8, md: 12, base: 16, lg: 20, xl: 24, xxl: 32, huge: 48 };

export const radius = { sm: 3, md: 6, lg: 8, xl: 14, pill: 999 };

export const motion = { fast: 120, base: 220, slow: 360 };

// One stroke weight for the whole bespoke icon system (Icon.js + NavIcons.js), so
// the header marks and the nav pod can never visually drift apart.
export const strokeW = 1.75;

// Each weight is its own family (fontWeight is a no-op with loaded files).
// Alexandria sets titles in every language: it is wide and geometric like the PURDAY
// wordmark, and was drawn with its Arabic. IBM Plex Sans sets reading text, alongside
// IBM Plex Sans Arabic, so a page mixing French and Arabic still looks like one page.
export const fonts = {
  display: 'Alexandria_700Bold',
  displaySemi: 'Alexandria_600SemiBold',
  body: 'IBMPlexSans_400Regular',
  bodyMed: 'IBMPlexSans_500Medium',
  bodySemi: 'IBMPlexSans_600SemiBold',
  bodyBold: 'IBMPlexSans_700Bold',
  arabic: 'IBMPlexSansArabic_400Regular',
  arabicSemi: 'IBMPlexSansArabic_600SemiBold',
  arabicBold: 'IBMPlexSansArabic_700Bold',
};

export const type = {
  display: { fontFamily: fonts.display, fontSize: 30, lineHeight: 38, letterSpacing: -0.6 },
  title: { fontFamily: fonts.displaySemi, fontSize: 21, lineHeight: 28, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.displaySemi, fontSize: 16, lineHeight: 23, letterSpacing: -0.1 },
  bodyLg: { fontFamily: fonts.body, fontSize: 17, lineHeight: 27 },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 23 },
  bodyMed: { fontFamily: fonts.bodyMed, fontSize: 15, lineHeight: 23 },
  bodySemi: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 23 },
  label: { fontFamily: fonts.bodySemi, fontSize: 14, lineHeight: 19 },
  meta: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 }, // supporting text under a title
  caption: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 16 },
  num: { fontFamily: fonts.bodySemi, fontSize: 15, fontVariant: ['tabular-nums'] },
};

// Arabic text: titles stay in Alexandria, reading text goes to IBM Plex Sans Arabic.
export const ARABIC_RE = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

const ARABIC_FOR = {
  display: fonts.display,
  title: fonts.displaySemi,
  heading: fonts.displaySemi,
  bodyLg: fonts.arabic,
  body: fonts.arabic,
  bodyMed: fonts.arabic,
  bodySemi: fonts.arabicSemi,
  label: fonts.arabicSemi,
  meta: fonts.arabic,
  caption: fonts.arabicSemi,
  num: fonts.arabicSemi,
};

export function fontForVariant(variant, isArabic) {
  if (isArabic) return ARABIC_FOR[variant] ?? fonts.arabic;
  return (type[variant] ?? type.body).fontFamily;
}

// The full list App.js hands to useFonts. Kept here so the token module owns the
// font contract end-to-end.
export function fontAssets() {
  return {
    Alexandria_600SemiBold: require('@expo-google-fonts/alexandria/600SemiBold/Alexandria_600SemiBold.ttf'),
    Alexandria_700Bold: require('@expo-google-fonts/alexandria/700Bold/Alexandria_700Bold.ttf'),
    IBMPlexSans_400Regular: require('@expo-google-fonts/ibm-plex-sans/400Regular/IBMPlexSans_400Regular.ttf'),
    IBMPlexSans_500Medium: require('@expo-google-fonts/ibm-plex-sans/500Medium/IBMPlexSans_500Medium.ttf'),
    IBMPlexSans_600SemiBold: require('@expo-google-fonts/ibm-plex-sans/600SemiBold/IBMPlexSans_600SemiBold.ttf'),
    IBMPlexSans_700Bold: require('@expo-google-fonts/ibm-plex-sans/700Bold/IBMPlexSans_700Bold.ttf'),
    IBMPlexSansArabic_400Regular: require('@expo-google-fonts/ibm-plex-sans-arabic/400Regular/IBMPlexSansArabic_400Regular.ttf'),
    IBMPlexSansArabic_600SemiBold: require('@expo-google-fonts/ibm-plex-sans-arabic/600SemiBold/IBMPlexSansArabic_600SemiBold.ttf'),
    IBMPlexSansArabic_700Bold: require('@expo-google-fonts/ibm-plex-sans-arabic/700Bold/IBMPlexSansArabic_700Bold.ttf'),
  };
}
