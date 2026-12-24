// Booking introductions: the message a person sends a business they found on Purday.
// Pure (no app imports) so it can be tested in Node. Purday never books anything itself:
// it writes a clear enquiry, the person sends it through the business's own channel, and
// only the business can confirm. Nothing here may imply a reservation exists.

// What kind of enquiry suits a place. Decides which details we ask for.
export function enquiryKind(category, tags = []) {
  const t = (tags ?? []).map((x) => String(x).toLowerCase());
  if (t.some((x) => /travel_agency|tour_operator|agence/.test(x))) return 'trip';
  switch (category) {
    case 'hotel': return 'stay';
    case 'restaurant': case 'cafe': case 'nightlife': return 'table';
    case 'tourism': return 'trip';
    case 'travel': return 'trip';
    case 'entertainment': case 'sports': case 'wellness': case 'outdoor': case 'culture': return 'activity';
    default: return 'general';
  }
}

// Fields asked for each kind, in order. Everything is optional except what the
// business can't answer without (dates / party size), and nothing is invented.
export const KIND_FIELDS = {
  stay: ['checkIn', 'checkOut', 'adults', 'children', 'room', 'notes'],
  table: ['date', 'time', 'people', 'notes'],
  trip: ['package', 'date', 'adults', 'children', 'departure', 'notes'],
  activity: ['date', 'time', 'people', 'notes'],
  general: ['notes'],
};

// Algerian numbers arrive as +213…, 00213…, 213… or 0…; one form: +213XXXXXXXXX.
export function normalizePhone(raw, market = 'DZ') {
  if (!raw) return null;
  let d = String(raw).replace(/[^\d+]/g, '');
  if (market === 'DZ') {
    if (d.startsWith('00213')) d = '+' + d.slice(2);
    else if (d.startsWith('213')) d = '+' + d;
    else if (d.startsWith('0')) d = '+213' + d.slice(1);
    if (!/^\+213\d{8,9}$/.test(d)) return null;
    return d;
  }
  if (!d.startsWith('+')) return null;
  return /^\+\d{8,15}$/.test(d) ? d : null;
}

// Mobile numbers (05/06/07 + 8 digits) can receive SMS and may be on WhatsApp.
export function isMobileDZ(e164) { return /^\+213[567]\d{8}$/.test(e164 ?? ''); }

// The ways to reach a place, strongest first. `likely` marks a guess (a mobile number
// that may or may not use WhatsApp) so the interface can say so.
export function channelsFor(v) {
  const out = [];
  const wa = normalizePhone(v.contactWhatsapp, v.market);
  const ph = normalizePhone(v.contactPhone, v.market);
  const ig = v.contactInstagram ? String(v.contactInstagram).replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/.*$/, '') : null;
  if (wa) out.push({ id: 'whatsapp', to: wa, likely: false });
  else if (ph && isMobileDZ(ph)) out.push({ id: 'whatsapp', to: ph, likely: true });
  if (ph && isMobileDZ(ph)) out.push({ id: 'sms', to: ph });
  if (ig) out.push({ id: 'instagram', to: ig });
  if (v.contactEmail) out.push({ id: 'email', to: v.contactEmail });
  if (ph) out.push({ id: 'call', to: ph });
  return out;
}

export function channelUrl(ch, message, subject) {
  const enc = encodeURIComponent(message);
  switch (ch.id) {
    case 'whatsapp': return `https://wa.me/${ch.to.replace('+', '')}?text=${enc}`;
    case 'sms': return `sms:${ch.to}?body=${enc}`; // iOS and Android both accept ?body=
    case 'instagram': return `https://instagram.com/${ch.to}`; // no prefill: the message is copied first
    case 'email': return `mailto:${ch.to}?subject=${encodeURIComponent(subject ?? '')}&body=${enc}`;
    case 'call': return `tel:${ch.to}`;
    default: return null;
  }
}

// The language the business is written to. Algerian businesses read French most widely;
// Arabic when the person uses Arabic. The person can switch.
export function defaultMessageLanguage(appLanguage, market = 'DZ') {
  if (appLanguage === 'ar') return 'ar';
  if (market === 'DZ') return 'fr';
  return appLanguage === 'fr' ? 'fr' : 'en';
}

const L = {
  en: {
    hello: 'Hello,', sign: 'Thank you.', from: (n) => `${n}`,
    intro: { stay: (p) => `I found ${p} on Purday and would like to ask about a stay.`, table: (p) => `I found ${p} on Purday and would like to ask about booking a table.`, trip: (p) => `I found ${p} on Purday and would like to ask about booking a trip.`, activity: (p) => `I found ${p} on Purday and would like to ask about booking.`, general: (p) => `I found ${p} on Purday and have a question.` },
    ask: { stay: 'Could you confirm availability, the rate and how to book?', table: 'Could you confirm whether you have a table and how to reserve?', trip: 'Could you confirm availability, the price and the booking procedure?', activity: 'Could you confirm availability, the price and how to book?', general: 'Thank you for your help.' },
    f: { checkIn: 'Arrival', checkOut: 'Departure', adults: 'Adults', children: 'Children', room: 'Room', date: 'Date', time: 'Time', people: 'People', package: 'Trip / package', departure: 'Departure from', notes: 'Details' },
    contact: 'You can reach me at', subject: (p) => `Enquiry from Purday: ${p}`,
  },
  fr: {
    hello: 'Bonjour,', sign: 'Merci.', from: (n) => `${n}`,
    intro: { stay: (p) => `J'ai découvert ${p} sur Purday et je souhaiterais me renseigner pour un séjour.`, table: (p) => `J'ai découvert ${p} sur Purday et je souhaiterais réserver une table.`, trip: (p) => `J'ai découvert ${p} sur Purday et je souhaiterais me renseigner pour réserver un voyage.`, activity: (p) => `J'ai découvert ${p} sur Purday et je souhaiterais me renseigner pour réserver.`, general: (p) => `J'ai découvert ${p} sur Purday et j'ai une question.` },
    ask: { stay: 'Pourriez-vous me confirmer la disponibilité, le tarif et la marche à suivre pour réserver ?', table: 'Pourriez-vous me confirmer si une table est disponible et comment réserver ?', trip: 'Pourriez-vous me confirmer la disponibilité, le prix et la procédure de réservation ?', activity: 'Pourriez-vous me confirmer la disponibilité, le prix et comment réserver ?', general: 'Merci pour votre aide.' },
    f: { checkIn: 'Arrivée', checkOut: 'Départ', adults: 'Adultes', children: 'Enfants', room: 'Chambre', date: 'Date', time: 'Heure', people: 'Personnes', package: 'Voyage / formule', departure: 'Départ de', notes: 'Précisions' },
    contact: 'Vous pouvez me joindre au', subject: (p) => `Demande via Purday : ${p}`,
  },
  ar: {
    hello: 'السلام عليكم،', sign: 'شكرًا لكم.', from: (n) => `${n}`,
    intro: { stay: (p) => `وجدت ${p} على Purday وأودّ الاستفسار عن إقامة.`, table: (p) => `وجدت ${p} على Purday وأودّ حجز طاولة.`, trip: (p) => `وجدت ${p} على Purday وأودّ الاستفسار عن حجز رحلة.`, activity: (p) => `وجدت ${p} على Purday وأودّ الاستفسار عن الحجز.`, general: (p) => `وجدت ${p} على Purday ولديّ سؤال.` },
    ask: { stay: 'هل يمكنكم تأكيد التوفر والسعر وطريقة الحجز؟', table: 'هل يمكنكم تأكيد توفر طاولة وطريقة الحجز؟', trip: 'هل يمكنكم تأكيد التوفر والسعر وإجراءات الحجز؟', activity: 'هل يمكنكم تأكيد التوفر والسعر وطريقة الحجز؟', general: 'شكرًا على مساعدتكم.' },
    f: { checkIn: 'الوصول', checkOut: 'المغادرة', adults: 'البالغون', children: 'الأطفال', room: 'الغرفة', date: 'التاريخ', time: 'الوقت', people: 'عدد الأشخاص', package: 'الرحلة / العرض', departure: 'الانطلاق من', notes: 'تفاصيل' },
    contact: 'يمكنكم التواصل معي على', subject: (p) => `استفسار عبر Purday: ${p}`,
  },
};

// details: { checkIn, checkOut, date, time, adults, children, people, room, package,
// departure, notes, name, contact }. Empty fields are left out entirely.
export function buildEnquiryMessage({ kind = 'general', lang = 'fr', placeName, details = {} }) {
  const s = L[lang] ?? L.fr;
  const lines = [s.hello, '', s.intro[kind](placeName), ''];
  for (const k of KIND_FIELDS[kind] ?? KIND_FIELDS.general) {
    const v = details[k];
    if (v === undefined || v === null || String(v).trim() === '' || (k === 'children' && Number(v) === 0)) continue;
    lines.push(`${s.f[k]}: ${String(v).trim()}`);
  }
  if (lines[lines.length - 1] !== '') lines.push('');
  lines.push(s.ask[kind]);
  if (details.contact) lines.push(`${s.contact} ${String(details.contact).trim()}`);
  lines.push('', s.sign);
  if (details.name) lines.push(s.from(String(details.name).trim()));
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function enquirySubject(lang, placeName) { return (L[lang] ?? L.fr).subject(placeName); }

// Statuses. Only the person can say what the business replied; "confirmed" means the
// business confirmed to them, which they record. Purday never sets it on its own.
export const ENQUIRY_STATUSES = ['sent', 'awaiting', 'confirmed', 'declined', 'cancelled'];
