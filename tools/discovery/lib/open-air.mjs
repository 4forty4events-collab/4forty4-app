// No door and no opening hours: beaches, peaks, forests, viewpoints. Same idea as lib/places/openAir.js in the app.
const GATE = /mus[ée]e|museum|grotte|cave|garden|jardin|\bzoo\b|attraction|aqua|h[ôo]tel|resort|restaurant|caf[ée]|\bclub\b|complexe|camp|barrage|متحف|حديقة/i;
export const isOpenAirName = (name, type) => ['beach', 'forest', 'viewpoint', 'hiking_trail', 'lake_dam'].includes(type) && !GATE.test(String(name ?? ''));
