// Turning what someone types about an event into dates. Pure, and shared by the admin and
// organiser forms, so neither can publish an event that no page would ever show.
import { eventEnd } from './status';

const OFFSET_H = { DZ: 1, ZW: 2 };
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function isDate(s) {
  const m = DATE.exec((s ?? '').trim());
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
const at = (date, time, market, plusDays = 0) => {
  const [, y, m, d] = DATE.exec(date.trim());
  const t = TIME.exec((time ?? '').trim());
  return new Date(Date.UTC(+y, +m - 1, +d + plusDays, (t ? +t[1] : 0) - (OFFSET_H[market] ?? 0), t ? +t[2] : 0)).toISOString();
};

// The same reading of the end as event_end_from() in the database.
export function eventTimes({ date, time, endDate, endTime, durationDays, market }) {
  const hasTime = TIME.test((time ?? '').trim()); const hasEnd = TIME.test((endTime ?? '').trim());
  const ed = (endDate ?? '').trim() || null;
  const startTime = at(date, time, market);
  let end = null;
  if (hasEnd) {
    end = at(ed ?? date, endTime, market);
    if (!ed && end <= startTime) end = at(date, endTime, market, 1);
  } else if (ed) end = at(ed, null, market, 1);
  const span = ed ? Math.round((Date.parse(at(ed, null, market)) - Date.parse(at(date, null, market))) / 86400e3) + 1 : null;
  const overnight = end && Date.parse(end) - Date.parse(startTime) < 36 * 3600e3;
  return { startTime, endTime: end, startTimeKnown: hasTime, durationDays: overnight ? 1 : span ?? Math.max(1, Math.trunc(Number(durationDays)) || 1) };
}

// What stops this event from being listed, in words, or null when it is fine.
export function eventFormProblem(f, now = Date.now()) {
  const bad = (k, title, text) => ({ k, title, text });
  if (!(f.date ?? '').trim()) return bad('noDate', 'Add the date', 'An event needs a date to appear on the Events page. If it has not been announced, keep it as a draft.');
  if (!isDate(f.date)) return bad('badDate', 'Check the date', 'Write the date as YYYY-MM-DD, for example 2026-12-31.');
  if ((f.time ?? '').trim() && !TIME.test(f.time.trim())) return bad('badTime', 'Check the start time', 'Write the time as HH:MM, for example 20:00, or leave it empty.');
  if ((f.endDate ?? '').trim() && !isDate(f.endDate)) return bad('badDate', 'Check the last day', 'Write the last day as YYYY-MM-DD, or leave it empty.');
  if ((f.endTime ?? '').trim() && !TIME.test(f.endTime.trim())) return bad('badTime', 'Check the end time', 'Write the end time as HH:MM, or leave it empty.');
  const v = eventTimes(f);
  if (v.endTime && v.endTime <= v.startTime) return bad('endBefore', 'Check the end', 'The event ends before it starts.');
  if (now >= eventEnd({ ...v, market: f.market })) return bad('past', 'This event is over', 'Its last day has passed, so it would not appear anywhere. Check the year and the month.');
  return null;
}

// The stored end back into form fields. "End of the last day" is stored as the following
// midnight; the form must show the last day itself, or every save would add a day.
export function formEnd(ev) {
  const e = ev?.endTime ? Date.parse(ev.endTime) : NaN;
  if (!Number.isFinite(e)) return { date: '', time: '' };
  const local = (ms) => new Date(ms + (OFFSET_H[ev.market] ?? 0) * 3600e3).toISOString();
  const s = local(e);
  if (s.slice(11, 16) !== '00:00') return { date: s.slice(0, 10), time: s.slice(11, 16) };
  return { date: local(e - 60e3).slice(0, 10), time: '' };
}
