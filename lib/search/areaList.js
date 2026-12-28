// The areas themselves, apart from the code that counts places in them, so the sentence reader and
// its tests need no network code. See areas.js for what an area means on screen.
export const AREAS = {
  DZ: [
    { key: 'centre', en: 'Alger Centre', fr: 'Alger-Centre', ar: 'الجزائر الوسطى', lat: 36.7727, lng: 3.0590 },
    { key: 'casbah', en: 'Casbah', fr: 'La Casbah', ar: 'القصبة', lat: 36.7850, lng: 3.0600 },
    { key: 'babeloued', en: 'Bab El Oued', fr: 'Bab El Oued', ar: 'باب الوادي', lat: 36.7930, lng: 3.0510 },
    { key: 'telemly', en: 'Telemly', fr: 'Télemly', ar: 'تيليملي', lat: 36.7640, lng: 3.0470 },
    { key: 'belouizdad', en: 'Belouizdad', fr: 'Belouizdad', ar: 'بلوزداد', lat: 36.7530, lng: 3.0720 },
    { key: 'elbiar', en: 'El Biar', fr: 'El Biar', ar: 'الأبيار', lat: 36.7680, lng: 3.0300 },
    { key: 'hydra', en: 'Hydra', fr: 'Hydra', ar: 'حيدرة', lat: 36.7440, lng: 3.0420 },
    { key: 'benaknoun', en: 'Ben Aknoun', fr: 'Ben Aknoun', ar: 'بن عكنون', lat: 36.7570, lng: 3.0130 },
    { key: 'kouba', en: 'Kouba', fr: 'Kouba', ar: 'القبة', lat: 36.7270, lng: 3.0850 },
    { key: 'husseindey', en: 'Hussein Dey', fr: 'Hussein Dey', ar: 'حسين داي', lat: 36.7420, lng: 3.0950 },
    { key: 'bologhine', en: 'Bologhine', fr: 'Bologhine', ar: 'بولوغين', lat: 36.8030, lng: 3.0390 },
    { key: 'raishamidou', en: 'Raïs Hamidou', fr: 'Raïs Hamidou', ar: 'الرايس حميدو', lat: 36.8130, lng: 3.0150 },
    { key: 'cheraga', en: 'Chéraga', fr: 'Chéraga', ar: 'الشراقة', lat: 36.7600, lng: 2.9590 },
    { key: 'delyibrahim', en: 'Dely Ibrahim', fr: 'Dely Ibrahim', ar: 'دالي إبراهيم', lat: 36.7540, lng: 2.9830 },
    { key: 'elharrach', en: 'El Harrach', fr: 'El Harrach', ar: 'الحراش', lat: 36.7200, lng: 3.1330 },
    { key: 'babezzouar', en: 'Bab Ezzouar', fr: 'Bab Ezzouar', ar: 'باب الزوار', lat: 36.7200, lng: 3.1830 },
    { key: 'bordjelkiffan', en: 'Bordj El Kiffan', fr: 'Bordj El Kiffan', ar: 'برج الكيفان', lat: 36.7480, lng: 3.1930 },
  ],
};

export const areaName = (a, language) => (a ? a[language] ?? a.en : '');
