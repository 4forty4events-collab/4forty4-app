// node scripts/enquiries.test.mjs
import { enquiryKind, normalizePhone, isMobileDZ, channelsFor, channelUrl, buildEnquiryMessage, defaultMessageLanguage } from '../lib/enquiryMessage.js';

let p = 0, f = 0; const ok = (n, c, d = '') => { c ? p++ : f++; if (!c) console.log('FAIL', n, d); };

ok('hotel is a stay', enquiryKind('hotel') === 'stay');
ok('restaurant is a table', enquiryKind('restaurant') === 'table');
ok('tourism is a trip', enquiryKind('tourism') === 'trip');
ok('agency tag wins', enquiryKind('other', ['travel_agency']) === 'trip');
ok('unknown is general', enquiryKind('other') === 'general');

ok('0-prefixed DZ', normalizePhone('0668 27 72 12') === '+213668277212');
ok('+213 kept', normalizePhone('+213541651280') === '+213541651280');
ok('00213', normalizePhone('00213 23 07 66 73') === '+21323076673');
ok('garbage rejected', normalizePhone('call us') === null && normalizePhone('12') === null);
ok('mobile detection', isMobileDZ('+213668277212') && !isMobileDZ('+21323076673'));

const mob = channelsFor({ market: 'DZ', contactPhone: '0668277212' });
ok('mobile: WhatsApp marked as a guess, then SMS, then call', mob.map((c) => c.id).join() === 'whatsapp,sms,call' && mob[0].likely === true, JSON.stringify(mob));
const land = channelsFor({ market: 'DZ', contactPhone: '+21323076673' });
ok('landline: only call, no WhatsApp or SMS invented', land.map((c) => c.id).join() === 'call', JSON.stringify(land));
const wa = channelsFor({ market: 'DZ', contactWhatsapp: '+213555800000', contactInstagram: '@agence.x', contactPhone: '+21323076673' });
ok('recorded WhatsApp is not a guess; Instagram handle cleaned', wa[0].id === 'whatsapp' && wa[0].likely === false && wa.find((c) => c.id === 'instagram').to === 'agence.x');
ok('nothing known: no channels', channelsFor({ market: 'DZ' }).length === 0);

const m = buildEnquiryMessage({ kind: 'trip', lang: 'fr', placeName: 'Agence Atlas', details: { package: 'Week-end à Tikjda', date: '12/02', adults: 2, children: 0, departure: 'Alger', notes: '', name: 'Amel', contact: '0550 00 00 00' } });
ok('says it came from Purday', /découvert Agence Atlas sur Purday/.test(m), m);
ok('includes the details given', /Voyage \/ formule: Week-end à Tikjda/.test(m) && /Adultes: 2/.test(m) && /Départ de: Alger/.test(m));
ok('leaves out empty and zero-children fields', !/Enfants/.test(m) && !/Précisions/.test(m));
ok('asks, does not assume a booking', /confirmer la disponibilité, le prix et la procédure de réservation/.test(m) && !/réservation confirmée/i.test(m));
ok('signed with the name', /\nAmel$/.test(m));
const h = buildEnquiryMessage({ kind: 'stay', lang: 'en', placeName: 'Hotel X', details: { checkIn: '1 Mar', checkOut: '3 Mar', adults: 2 } });
ok('a hotel enquiry reads as a stay', /ask about a stay/.test(h) && /Arrival: 1 Mar/.test(h) && !/table/.test(h));
const r = buildEnquiryMessage({ kind: 'table', lang: 'ar', placeName: 'مطعم', details: { date: 'الجمعة', people: 4 } });
ok('Arabic table enquiry', /حجز طاولة/.test(r) && /عدد الأشخاص: 4/.test(r));
ok('WhatsApp link carries the message', channelUrl({ id: 'whatsapp', to: '+213668277212' }, 'Bonjour') === 'https://wa.me/213668277212?text=Bonjour');
ok('SMS link', channelUrl({ id: 'sms', to: '+213668277212' }, 'a b') === 'sms:+213668277212?body=a%20b');
ok('message language: Arabic users write Arabic, otherwise French in Algeria', defaultMessageLanguage('ar') === 'ar' && defaultMessageLanguage('en') === 'fr' && defaultMessageLanguage('en', 'ZW') === 'en');

console.log(`enquiries: ${p} checks passed${f ? `, ${f} failed` : ''}`);
process.exit(f ? 1 : 0);
