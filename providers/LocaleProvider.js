import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { I18nManager, Platform, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import en from '../lib/i18n/strings.en';

// English ships in the main bundle; the other catalogs are separate chunks fetched only when
// that language is chosen (they were ~16% of the entry bundle when all three were bundled).
const LOADERS = {
  fr: () => import('../lib/i18n/strings.fr'),
  ar: () => import('../lib/i18n/strings.ar'),
};
const catalogs = { en };
const KNOWN = new Set(['en', ...Object.keys(LOADERS)]);
function loadCatalog(lang) {
  if (catalogs[lang]) return Promise.resolve(catalogs[lang]);
  return LOADERS[lang]().then((m) => (catalogs[lang] = m.default ?? m));
}
import { setIntlLanguage } from '../lib/i18n/intl';

// App localization. Owns the single render language + a t() resolver, and exposes
// isRTL so screens can mirror direction. Persists to AsyncStorage (works for
// guests + instant); the Settings language row also writes app_language to the DB
// for cross-device. Full app-wide layout mirroring (I18nManager.forceRTL) needs a
// reload. On web the whole document switches direction live (`dir` on <html> for layout
// and portals, and on a root View so react-native-web resolves start/end styles); see
// components/ui/Direction.js for the few things that must stay left-to-right. On native,
// direction is still per-component from isRTL.
const RTL_LANGUAGES = new Set(['ar']);
const STORAGE_KEY = 'app.language';

// Allow RTL text rendering without forcing a global (reload-requiring) flip.
I18nManager.allowRTL(true);

function resolvePath(obj, path) {
  return path.split('.').reduce((acc, k) => (acc == null ? undefined : acc[k]), obj);
}

function interpolate(str, vars) {
  if (!vars || typeof str !== 'string') return str;
  return str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : `{${k}}`));
}

// The first visit follows the device's own language: most people here read French or Arabic
// and shouldn't have to find Settings, in English, to say so. Not stored until they choose.
function deviceLanguage() {
  try {
    const list = typeof navigator !== 'undefined' && navigator.languages?.length ? navigator.languages : [Intl.DateTimeFormat().resolvedOptions().locale];
    return list.map((l) => String(l).slice(0, 2).toLowerCase()).find((l) => KNOWN.has(l)) ?? 'en';
  } catch { return 'en'; }
}

export const LocaleContext = createContext(undefined);

export function LocaleProvider({ children }) {
  const [language, setLang] = useState('en');
  // null until storage is read; then whether someone picked a language on this device.
  const [chosenHere, setChosenHere] = useState(null);
  // Dates and times follow the chosen language (set during render so the first paint matches).
  setIntlLanguage(language);
  // Web: tell assistive tech which language the page is in (screen readers pick the voice
  // from <html lang>) and which way it reads.
  useEffect(() => {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = language;
      document.documentElement.dir = RTL_LANGUAGES.has(language) ? 'rtl' : 'ltr';
    }
  }, [language]);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY).then((v) => {
      const known = !!(v && KNOWN.has(v));
      setChosenHere(known);
      // Switch only once the catalog is here, so the screen never shows raw keys.
      const lang = known ? v : deviceLanguage();
      if (lang !== 'en') loadCatalog(lang).then(() => setLang(lang), () => {});
    }).catch(() => setChosenHere(false));
  }, []);

  const setLanguage = useCallback((lang) => {
    if (!KNOWN.has(lang)) return;
    setChosenHere(true);
    AsyncStorage.setItem(STORAGE_KEY, lang).catch(() => {});
    loadCatalog(lang).then(() => setLang(lang), () => {});
  }, []);

  const t = useCallback(
    (key, vars) => {
      const value = resolvePath(catalogs[language], key) ?? resolvePath(en, key) ?? key;
      return interpolate(value, vars);
    },
    [language],
  );

  const isRTL = RTL_LANGUAGES.has(language);
  const value = useMemo(() => ({ language, isRTL, setLanguage, t, chosenHere }), [language, isRTL, setLanguage, t, chosenHere]);

  return (
    <LocaleContext.Provider value={value}>
      {Platform.OS === 'web'
        ? <View dir={isRTL ? 'rtl' : 'ltr'} style={{ flex: 1 }}>{children}</View>
        : children}
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useLocale must be used within LocaleProvider');
  return ctx;
}
