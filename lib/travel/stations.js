// Metro and tram stops in service in Algiers. Data © OpenStreetMap contributors (ODbL), read 29 December 2026.
// Made by tools/discovery/scripts/stations.py, which says what is left out and why. Bus lines are not known.
import { haversineM } from '../geo';

export const STATIONS = [
  ["metro", "1er Mai", "أول ماي", 36.7602, 3.05661],
  ["metro", "Ali Boumendjel", "علي بومنجل", 36.78021, 3.05861],
  ["metro", "Aïn Naâdja", "عين النعجة", 36.70574, 3.08229],
  ["metro", "Aïssat Idir", "عيسات إدير", 36.75686, 3.06176],
  ["metro", "Bachdjarah", "باش جراح", 36.72181, 3.11827],
  ["metro", "Bachdjarah Tennis", "باش جراح - تنس", 36.71822, 3.11059],
  ["metro", "Cité Amirouche", "حي عميروش", 36.73791, 3.09444],
  ["metro", "El Harrach Centre", "الحراش وسط", 36.722, 3.13716],
  ["metro", "El Harrach Gare", "الحراش", 36.72209, 3.13173],
  ["metro", "Gué de Constantine", "جسر قسنطينة", 36.7096, 3.09021],
  ["metro", "Hamma", "الحامة", 36.75291, 3.06653],
  ["metro", "Haï El Badr", "حي البدر", 36.72543, 3.10227],
  ["metro", "Jardin d'Essai", "حديقة التجارب", 36.74668, 3.07274],
  ["metro", "Khelifa Boukhalfa", "خليفة بوخالفة", 36.76611, 3.05362],
  ["metro", "Les Ateliers", "الورشات", 36.71552, 3.10083],
  ["metro", "Les Fusillés", "المعدومين", 36.74216, 3.08314],
  ["metro", "Mer et Soleil", "البحر و الشمس", 36.73359, 3.10095],
  ["metro", "Place des Martyrs", "ساحة الشهداء", 36.78578, 3.06237],
  ["metro", "Tafourah - Grande Poste", "تافورة - البريد المركزي", 36.77204, 3.05809],
  ["tram", "Bab Ezzouar - Le Pont", "باب الزوار - الجسر", 36.72435, 3.18478],
  ["tram", "Bekri Bouguerra", "بكري بوقرة", 36.72781, 3.14344],
  ["tram", "Bellevue", "المنظر الجميل", 36.7295, 3.13605],
  ["tram", "Ben Mered", "بن مراد", 36.75899, 3.2294],
  ["tram", "Ben Mrabet", "بن مرابط", 36.75357, 3.2201],
  ["tram", "Ben Redouan", "بن رضوان", 36.75544, 3.22422],
  ["tram", "Benzerga", "بن زرقة", 36.77304, 3.24516],
  ["tram", "Bordj El Kiffan - Centre", "برج الكيفان - وسط", 36.74703, 3.191],
  ["tram", "Bordj El Kiffan - Lycée", "برج الكيفان - الثانوية", 36.74533, 3.18767],
  ["tram", "Bordj El Kiffan - Polyclinique", "برج الكيفان - العيادة", 36.74816, 3.19708],
  ["tram", "Café Chergui", "مقهى شرقي", 36.77745, 3.25016],
  ["tram", "Caroubier", "الخروبة", 36.73571, 3.11818],
  ["tram", "Cinq Maisons", "الديار الخمس", 36.72588, 3.1508],
  ["tram", "Cité 5 juillet", "حي 5 جويلية", 36.72153, 3.18282],
  ["tram", "Cité 8 Mai 1945", "حي 8 ماي 1945", 36.73733, 3.18491],
  ["tram", "Cité Claire Matin", "حي الصباح", 36.74097, 3.18609],
  ["tram", "Cité Diplomatique", "الحي الدبلوماسي", 36.77396, 3.25936],
  ["tram", "Cité Mokhtar Zerhouni", "حي مختار زرهوني", 36.72948, 3.17432],
  ["tram", "Cité Rabia", "حي رابية", 36.72448, 3.17697],
  ["tram", "Cité Universitaire - CUB 1", "الإقامة الجامعية - ح ج ب 1", 36.73225, 3.18407],
  ["tram", "Dergana Centre", "درڨانة وسط", 36.77197, 3.26031],
  ["tram", "Faculté Biomédicale", "جامعة درقانة", 36.7777, 3.25886],
  ["tram", "Foire d'Alger", "قصر المعارض", 36.73127, 3.16137],
  ["tram", "La Glacière", "الهواء الجميل", 36.73282, 3.12463],
  ["tram", "Les Fusillés", "المعدومين", 36.74599, 3.08681],
  ["tram", "Les Pins", "الصنوبر", 36.7322, 3.16703],
  ["tram", "Mimouni Hamoudi", "ميموني محمود", 36.75031, 3.21199],
  ["tram", "Mouhous", "موحوس", 36.7493, 3.20648],
  ["tram", "Pont El Harrach", "جسر الحراش", 36.73028, 3.13016],
  ["tram", "Ruisseau", "العناصر", 36.74288, 3.08349],
  ["tram", "Sidi Dris", "سيدي ادريس", 36.76604, 3.23842],
  ["tram", "Tamaris", "حي المندرين", 36.73255, 3.17329],
  ["tram", "Tripoli - Hamadeche", "طرابلس - حمداش", 36.74072, 3.10409],
  ["tram", "Tripoli - Makaria", "طرابلس - المقرية", 36.73703, 3.11368],
  ["tram", "Tripoli - Mosquée", "طرابلس - المسجد", 36.74326, 3.09741],
  ["tram", "Tripoli - Thâalibia", "طرابلس- الثعالبية", 36.74522, 3.09229],
  ["tram", "Université de Bab Ezzouar", "جامعة باب الزوار", 36.72081, 3.17958],
].map(([kind, name, ar, lat, lng]) => ({ kind, name, ar, lat, lng }));

export const STATION_M = 800; // about ten minutes on foot, in a straight line

const kept = new WeakMap(); // a place does not move while it is held
// The nearest stop within walking reach of a place, or null: { kind, name, ar, distM }.
export function nearestStation(v, max = STATION_M) {
  if (v?.latitude == null || v?.longitude == null) return null;
  let best = kept.get(v);
  if (best === undefined) {
    best = null;
    for (const s of STATIONS) { const distM = haversineM({ lat: s.lat, lng: s.lng }, { lat: v.latitude, lng: v.longitude }); if (!best || distM < best.distM) best = { ...s, distM }; }
    kept.set(v, best);
  }
  return best && best.distM <= max ? best : null;
}
export const stationName = (s, language) => (language === 'ar' && s.ar ? s.ar : s.name);
