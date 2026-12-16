// The app's language as an Intl locale, for dates and times. LocaleProvider keeps it in
// step; anything formatting a date calls intlLocale() instead of passing `undefined`
// (which would use the browser's language, not the one chosen in Purday).
const TAGS = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-DZ' };
let current = 'en';
export function setIntlLanguage(lang) { if (TAGS[lang]) current = lang; }
export function intlLocale(lang) { return TAGS[lang ?? current] ?? 'en-GB'; }
