// The app's language as an Intl locale, for dates and times. LocaleProvider keeps it in
// step; anything formatting a date calls intlLocale() instead of passing `undefined`
// (which would use the browser's language, not the one chosen in Purday).
const TAGS = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-DZ' };
let current = 'en';
export function setIntlLanguage(lang) { if (TAGS[lang]) current = lang; }
export function getIntlLanguage() { return current; }
export function intlLocale(lang) { return TAGS[lang ?? current] ?? 'en-GB'; }

// Short units in the app's language. Latin "m" inside an Arabic line makes the browser
// reorder the numbers around it ("5 400 · m"), so Arabic uses its own letters.
const UNITS = { en: { m: 'm', km: 'km', min: 'min', here: 'right here' }, fr: { m: 'm', km: 'km', min: 'min', here: 'juste ici' }, ar: { m: 'م', km: 'كم', min: 'د', here: 'هنا تمامًا' } };
export function unit(k) { return UNITS[current][k]; }
