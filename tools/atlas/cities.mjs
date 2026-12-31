// The places Purday grows into, and how far around each one a day out still makes sense.
// Adding a city is adding a line here; everything else in tools/atlas works from it.
export const CITIES = [
  { key: 'oran', name: 'Oran', fr: 'Oran', ar: 'وهران', lat: 35.6987, lng: -0.6349, km: 30, voy: { fr: ['Oran'], en: ['Oran'] } },
  { key: 'constantine', name: 'Constantine', fr: 'Constantine', ar: 'قسنطينة', lat: 36.3650, lng: 6.6147, km: 30, voy: { fr: ['Constantine (Algérie)', 'Constantine'], en: ['Constantine'] } },
  { key: 'bejaia', name: 'Béjaïa', fr: 'Béjaïa', ar: 'بجاية', lat: 36.7509, lng: 5.0567, km: 45, voy: { fr: ['Béjaïa'], en: ['Bejaia', 'Béjaïa'] } },
  { key: 'tizi-ouzou', name: 'Tizi Ouzou', fr: 'Tizi Ouzou', ar: 'تيزي وزو', lat: 36.7118, lng: 4.0459, km: 45, voy: { fr: ['Tizi Ouzou'], en: ['Tizi Ouzou'] } },
  { key: 'tipaza', name: 'Tipaza', fr: 'Tipaza', ar: 'تيبازة', lat: 36.5897, lng: 2.4475, km: 32, voy: { fr: ['Tipaza'], en: ['Tipaza', 'Tipasa'] } },
  { key: 'boumerdes', name: 'Boumerdès', fr: 'Boumerdès', ar: 'بومرداس', lat: 36.7664, lng: 3.4772, km: 40, voy: { fr: ['Boumerdès'], en: ['Boumerdès', 'Boumerdes'] } },
  { key: 'setif', name: 'Sétif', fr: 'Sétif', ar: 'سطيف', lat: 36.1911, lng: 5.4137, km: 45, voy: { fr: ['Sétif', 'Djemila'], en: ['Setif', 'Djemila', 'Djémila'] } },
  { key: 'annaba', name: 'Annaba', fr: 'Annaba', ar: 'عنابة', lat: 36.9, lng: 7.7667, km: 40, voy: { fr: ['Annaba'], en: ['Annaba'] } },
  { key: 'tlemcen', name: 'Tlemcen', fr: 'Tlemcen', ar: 'تلمسان', lat: 34.8783, lng: -1.3150, km: 35, voy: { fr: ['Tlemcen'], en: ['Tlemcen'] } },
  { key: 'ghardaia', name: 'Ghardaïa', fr: 'Ghardaïa', ar: 'غرداية', lat: 32.4909, lng: 3.6735, km: 35, voy: { fr: ['Ghardaïa', "M'Zab"], en: ['Ghardaia', 'Ghardaïa'] } },
];
export const UA = 'open-travel-research/1.0';
