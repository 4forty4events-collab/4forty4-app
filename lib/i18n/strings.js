// i18n string catalogs. Nested by namespace; resolved via dot-path by the locale
// provider (missing keys fall back to English, then to the key itself). Only the
// Profile / Settings / gateway chrome is translated for now — legacy screens are
// localized incrementally. Category and data labels are NOT translated here.
export { SUPPORTED_LANGUAGES } from './languages.js';
import en from './strings.en.js';
import fr from './strings.fr.js';
import ar from './strings.ar.js';

// All languages at once: for tests and tooling. The app imports strings.en directly and
// loads the others on demand (providers/LocaleProvider.js).
export const STRINGS = { en, fr, ar };
