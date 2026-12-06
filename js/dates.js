// Date helpers. Dates are handled as local "YYYY-MM-DD" strings, which sort
// lexicographically, and local Date objects at midnight.

export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYMD = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d, n) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
};
export const addDaysYMD = (s, n) => ymd(addDays(parseYMD(s), n));
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
export const dayDiff = (a, b) => Math.round((parseYMD(b) - parseYMD(a)) / 86400000);
export const startOfWeek = (d) => addDays(d, -((d.getDay() + 6) % 7)); // Monday
export const todayYMD = () => ymd(new Date());

export function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 86400000 + 1) / 7);
}

export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WD_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December'];

export const minutesOf = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const hhmm = (mins) => `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;

export function shortDate(s, withWeekday = true) {
  const d = parseYMD(s);
  return `${withWeekday ? WD[d.getDay()] + ', ' : ''}${MON[d.getMonth()]} ${d.getDate()}`;
}

/** Human-readable when-text for an event or draft. */
export function describeWhen(e) {
  const sameDay = e.start === e.end;
  if (e.allDay) {
    if (sameDay) return `${shortDate(e.start)} · All day`;
    return `${shortDate(e.start)} – ${shortDate(e.end)}`;
  }
  const t = e.endTime ? `${e.startTime}–${e.endTime}` : e.startTime;
  if (sameDay) return `${shortDate(e.start)} · ${t}`;
  return `${shortDate(e.start)} ${e.startTime} – ${shortDate(e.end)} ${e.endTime || ''}`.trim();
}
