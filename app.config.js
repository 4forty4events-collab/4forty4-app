// Dynamic layer over app.json (which stays the source of truth).
//
// Push on Android needs Firebase's google-services.json. It holds project identifiers,
// not secrets, but it is owner-specific, so it is not committed. Provide it either as
//   - a local file ./google-services.json (gitignored), or
//   - an EAS file environment variable GOOGLE_SERVICES_JSON
//     (eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json)
// When neither exists the build is exactly what app.json describes, and push simply
// can't reach Android devices yet.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const file = process.env.GOOGLE_SERVICES_JSON
    || (fs.existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : null);
  if (!file) return config;
  return { ...config, android: { ...config.android, googleServicesFile: file } };
};
