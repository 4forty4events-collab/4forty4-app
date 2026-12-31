// Transpile the pure modules to CommonJS so Node can execute them directly.
// They use Metro-style extensionless imports ('../geo'), which Node ESM refuses; the
// CJS require() resolver handles them natively.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(path.join(process.cwd(), 'noop.js'));
const babel = require('@babel/core');

const OUT = process.argv[2];
const FILES = [
  'lib/geo.js',
  'lib/format.js',
  'lib/events/status.js',
  'lib/events/identity.js',
  'lib/events/scenes.js',
  'lib/events/comingUp.js',
  'lib/events/form.js',
  'lib/voice/format.js',
  'lib/events/jsonld.js',
  'lib/i18n/intl.js',
  'lib/i18n/strings.js',
  'lib/i18n/languages.js',
  'lib/i18n/strings.en.js',
  'lib/i18n/strings.fr.js',
  'lib/i18n/strings.ar.js',
  'lib/i18n/errors.js',
  'lib/notifications/links.js',
  'lib/coordination/shortlistRank.js',
  'lib/discovery/searchIntent.js',
  'lib/live/progress.js',
  'lib/live/venueHours.js',
  'lib/live/placeSources.js',
  'lib/live/companion.js',
  'lib/safety/visibility.js',
  'lib/planit/scenario.js',
  'lib/money.js',
  'components/merch/paymentConfig.js',
  'lib/radar/radarModel.js',
  'lib/moment/moment.js',
  'lib/time/dayParts.js',
  'lib/events/excursions.js',
  'lib/events/happening.js',
  'lib/taste/taste.js',
  'lib/coordination/expenses.js',
  'lib/images/variants.js',
  'lib/architect/select.js',
  'lib/architect/meal.js',
  'lib/places/openAir.js', 'lib/places/cities.js', 'lib/discovery/lists.js', 'lib/discovery/query.js', 'lib/discovery/seasons.js', 'lib/occasion/traits.js', 'lib/experience/signals.js', 'lib/experience/compose.js', 'lib/experience/picks.js', 'lib/occasion/profiles.js', 'lib/occasion/compose.js',
  'lib/architect/day.js',
  'lib/architect/intents.js',
  'lib/architect/outingLink.js',
  'lib/search/areaList.js',
  'lib/search/understand.js',
  'lib/travel/stations.js', 'lib/search/recommend.js', 'lib/search/ask.js',
];
for (const f of FILES) {
  const { code } = babel.transformFileSync(f, {
    babelrc: false, configFile: false,
    plugins: [require.resolve('@babel/plugin-transform-modules-commonjs')],
  });
  const dest = path.join(OUT, f);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, code);
}
console.log(`transpiled ${FILES.length} modules -> CJS`);
