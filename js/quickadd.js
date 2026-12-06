// Natural-language quick add: "Ski trip Feb 10-15", "Dentist Fri 9am",
// "Standup tomorrow 9:00-9:30", "Cottage 10.7. for 3 days".
import { ymd, parseYMD, addDays, addDaysYMD, daysInMonth, pad, minutesOf, hhmm } from './dates.js';

const MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const WD_RE = '(sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?)';
const ORD = '(?:st|nd|rd|th)?';
const DASH = '\\s*(?:-|–|—|to|until|through)\\s*';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14 };

const mi = (s) => MONTHS.indexOf(s.slice(0, 3).toLowerCase());
const num = (s) => (s in NUM_WORDS ? NUM_WORDS[s] : Number(s));

/**
 * @param {string} input
 * @param {{viewYear?: number, today?: Date, fallbackDate?: string}} opts
 * @returns {{title, start, end, allDay, startTime, endTime, hasDate}}
 */
export function parseQuickAdd(input, opts = {}) {
  const today = opts.today || new Date();
  const todayKey = ymd(today);
  const viewYear = opts.viewYear ?? today.getFullYear();
  let s = ` ${input} `;
  let start = null, end = null, startTime = null, endTime = null;

  const take = (re) => {
    const m = s.match(re);
    if (m) s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
    return m;
  };
  // Year for a month/day without an explicit year: the viewed year, but a
  // date that already passed this year means next year.
  const resolve = (y, m, d) => {
    let year = y ? Number(y) : viewYear;
    if (!y && year === today.getFullYear() && m >= 0 && d <= daysInMonth(year, m)
      && ymd(new Date(year, m, d)) < todayKey) year += 1;
    if (m < 0 || d < 1 || d > daysInMonth(year, m)) return null;
    return ymd(new Date(year, m, d));
  };
  const re = (src) => new RegExp(src, 'i');

  // ---- Dates (first rule that matches wins) ----
  let m;
  if ((m = take(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/))) {
    start = resolve(m[1], Number(m[2]) - 1, Number(m[3]));
  } else if ((m = take(re(`\\b${MON_RE}\\.?\\s+(\\d{1,2})${ORD}${DASH}(?:${MON_RE}\\.?\\s+)?(\\d{1,2})${ORD}(?:,?\\s+(\\d{4}))?\\b`)))) {
    start = resolve(m[5], mi(m[1]), Number(m[2]));
    const endMonth = m[3] ? mi(m[3]) : mi(m[1]);
    if (start) {
      const sy = parseYMD(start).getFullYear();
      end = resolve(String(endMonth < mi(m[1]) ? sy + 1 : sy), endMonth, Number(m[4]));
    }
  } else if ((m = take(re(`\\b(\\d{1,2})${ORD}${DASH}(\\d{1,2})${ORD}\\s+(?:of\\s+)?${MON_RE}\\.?(?:,?\\s+(\\d{4}))?\\b`)))) {
    start = resolve(m[4], mi(m[3]), Number(m[1]));
    if (start) end = resolve(String(parseYMD(start).getFullYear()), mi(m[3]), Number(m[2]));
  } else if ((m = take(re(`\\b${MON_RE}\\.?\\s+(\\d{1,2})${ORD}(?:,?\\s+(\\d{4}))?\\b`)))) {
    start = resolve(m[3], mi(m[1]), Number(m[2]));
  } else if ((m = take(re(`\\b(\\d{1,2})${ORD}\\s+(?:of\\s+)?${MON_RE}\\.?(?:,?\\s+(\\d{4}))?\\b`)))) {
    start = resolve(m[3], mi(m[2]), Number(m[1]));
  } else if ((m = take(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})?(?:\s*[-–]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})?)?/))) {
    start = resolve(m[3], Number(m[2]) - 1, Number(m[1]));
    if (start && m[4]) end = resolve(m[6] || String(parseYMD(start).getFullYear()), Number(m[5]) - 1, Number(m[4]));
  } else if ((m = take(/\b(today|tonight|tomorrow|tmrw|day after tomorrow)\b/i))) {
    const w = m[1].toLowerCase();
    start = ymd(addDays(today, w === 'tomorrow' || w === 'tmrw' ? 1 : w === 'day after tomorrow' ? 2 : 0));
  } else if ((m = take(/\bnext\s+(week|month)\b/i))) {
    if (m[1].toLowerCase() === 'week') start = ymd(addDays(today, 7 - ((today.getDay() + 6) % 7)));
    else start = ymd(new Date(today.getFullYear(), today.getMonth() + 1, 1));
  } else if ((m = take(/\bin\s+(\d+|a|an|one|two|three)\s+(days?|weeks?)\b/i))) {
    start = ymd(addDays(today, num(m[1].toLowerCase()) * (/week/i.test(m[2]) ? 7 : 1)));
  } else if ((m = take(re(`\\b(?:(next|this|on)\\s+)?${WD_RE}\\b`)))) {
    const target = WDAYS.indexOf(m[2].slice(0, 3).toLowerCase());
    let diff = (target - today.getDay() + 7) % 7;
    if (m[1] && m[1].toLowerCase() === 'next' && diff === 0) diff = 7;
    start = ymd(addDays(today, diff));
  }

  // "for 3 days", "for a week", "for 2 nights"
  if ((m = take(/\bfor\s+(\d+|a|an|one|two|three|four|five|six|seven|ten|fourteen)\s+(days?|weeks?|nights?)\b/i))) {
    const n = num(m[1].toLowerCase());
    const days = /week/i.test(m[2]) ? n * 7 : /night/i.test(m[2]) ? n + 1 : n;
    if (!start) start = opts.fallbackDate || todayKey;
    end = addDaysYMD(start, Math.max(1, days) - 1);
  }

  // ---- Times ----
  const to24 = (h, min, ap) => {
    let hh = Number(h) % 24;
    if (ap) { hh = hh % 12 + (ap.toLowerCase() === 'pm' ? 12 : 0); }
    return Number.isFinite(hh) && hh < 24 && Number(min || 0) < 60 ? `${pad(hh)}:${pad(Number(min || 0))}` : null;
  };
  if ((m = take(/\b(?:at\s+|@\s*|from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i))) {
    endTime = to24(m[4], m[5], m[6]);
    startTime = to24(m[1], m[2], m[3] || m[6]);
    if (startTime && endTime && !m[3] && startTime > endTime) startTime = to24(m[1], m[2], 'am');
  } else if ((m = take(/\b(?:at\s+|@\s*|from\s+|klo\s+)?(\d{1,2})[:.](\d{2})\s*(?:-|–|to)\s*(\d{1,2})[:.](\d{2})\b/i))) {
    startTime = to24(m[1], m[2]);
    endTime = to24(m[3], m[4]);
  } else if ((m = take(/\b(?:at\s+|@\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i))) {
    startTime = to24(m[1], m[2], m[3]);
  } else if ((m = take(/\b(?:at\s+|@\s*|klo\s+)?(\d{1,2}):(\d{2})\b/i))) {
    startTime = to24(m[1], m[2]);
  } else if ((m = take(/\b(?:at|@|klo)\s+(\d{1,2})\b/i))) {
    const h = Number(m[1]);
    startTime = to24(h >= 1 && h <= 6 ? h + 12 : h, 0);
  } else if ((m = take(/\b(?:at\s+)?(noon|midday)\b/i))) {
    startTime = '12:00';
  }
  if ((m = take(/\bfor\s+(\d+(?:\.\d+)?)\s*(h|hrs?|hours?|m|mins?|minutes?)\b/i))) {
    const mins = Math.round(Number(m[1]) * (/^h/i.test(m[2]) ? 60 : 1));
    if (startTime) endTime = hhmm(Math.min(minutesOf(startTime) + mins, 23 * 60 + 59));
  }

  const hasDate = !!start;
  if (!start) start = opts.fallbackDate || todayKey;
  if (!end || end < start) end = start;
  const allDay = !startTime;
  if (startTime && !endTime) endTime = hhmm(Math.min(minutesOf(startTime) + 60, 23 * 60 + 59));
  if (startTime && endTime && end === start && endTime <= startTime) end = addDaysYMD(start, 1);

  let title = s.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) {
    title = title.replace(/^(?:on|at|from|in|to|,|-|–)\s+/i, '').replace(/\s+(?:on|at|from|in|to|,|-|–)$/i, '').trim();
  }
  title = title.replace(/[,\s]+$/, '');
  if (title) title = title[0].toUpperCase() + title.slice(1);

  return { title, start, end, allDay, startTime: allDay ? null : startTime, endTime: allDay ? null : endTime, hasDate };
}
