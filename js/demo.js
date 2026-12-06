// Demo mode: sample calendars and events, with local add/delete kept in localStorage.
import { ymd, pad, addDays, startOfWeek, addDaysYMD } from './dates.js';

const ADDED_KEY = 'fy.demo.added';
const DELETED_KEY = 'fy.demo.deleted';

export function sampleCalendars() {
  return [
    { id: 'family', name: 'Family', color: '#f09a4a', writable: true, primary: true, selected: true },
    { id: 'work', name: 'Work', color: '#4c7cf3', writable: true, primary: false, selected: true },
    { id: 'kids', name: 'Kids', color: '#4fbf63', writable: true, primary: false, selected: true },
    { id: 'holidays', name: 'Holidays', color: '#a66be8', writable: true, primary: false, selected: true },
    { id: 'personal', name: 'Personal', color: '#e8587a', writable: true, primary: false, selected: true },
  ];
}

// [calendar, title, month (1–12), day, length in days]
const YEARLY = [
  ['holidays', "New Year's Day 🎉", 1, 1, 1],
  ['kids', 'Back to School', 1, 7, 1],
  ['family', 'Kids’ Snowboard Camp 🏂', 1, 12, 5],
  ['work', 'Parent-Teacher Conference', 1, 26, 5],
  ['family', 'Birthday Party', 2, 7, 2],
  ['personal', 'Valentine’s Day 💝', 2, 14, 1],
  ['kids', 'Ski Week ⛷️', 2, 16, 7],
  ['work', 'Science Fair', 3, 13, 2],
  ['family', 'Spring Break', 3, 16, 6],
  ['kids', 'Hockey Tournament', 3, 17, 5],
  ['family', 'Grandma’s Visit', 3, 21, 3],
  ['holidays', 'Easter Weekend 🐣', 4, 3, 4],
  ['personal', 'Doctor Checkup', 4, 7, 1],
  ['kids', 'Soccer Game', 4, 11, 1],
  ['family', 'Camping Trip', 4, 20, 4],
  ['holidays', 'Mother’s Day', 5, 10, 1],
  ['personal', 'Helsinki City Run', 5, 16, 1],
  ['family', 'Cottage Opening Weekend 🏡', 5, 22, 3],
  ['work', 'Work Offsite – Tallinn ✈️', 6, 8, 2],
  ['holidays', 'Midsummer', 6, 19, 3],
  ['family', 'Summer Holiday 🌴', 6, 22, 31],
  ['kids', 'Kids’ Summer Camp ⛺', 7, 6, 5],
  ['family', 'Cottage Week 🏡', 8, 2, 6],
  ['kids', 'First Day of School', 8, 12, 1],
  ['work', 'Company Strategy Days', 9, 8, 2],
  ['kids', 'Kids’ Soccer Tournament', 9, 19, 2],
  ['personal', 'Marathon 🏃', 9, 26, 1],
  ['holidays', 'Autumn Break 🍁', 10, 12, 5],
  ['personal', 'Halloween 🎃', 10, 31, 1],
  ['family', 'Snowboard Season Opener', 11, 7, 2],
  ['family', 'Thanksgiving Break', 11, 25, 4],
  ['work', 'Company Holiday Party', 12, 11, 1],
  ['kids', 'School Christmas Show', 12, 12, 1],
  ['holidays', 'Winter Break ❄️', 12, 19, 13],
];

// Timed events placed in the current week so Week and Day views have content.
// [calendar, title, weekday offset from Monday, start, end]
const THIS_WEEK = [
  ['work', 'Team standup', 0, '09:00', '09:30'],
  ['work', 'Planning 2027', 0, '13:00', '15:00'],
  ['personal', 'Gym', 1, '07:00', '08:00'],
  ['work', 'Lunch with Anna', 1, '11:30', '12:30'],
  ['personal', 'Dentist', 2, '15:00', '16:00'],
  ['kids', 'Swim practice', 2, '17:30', '18:30'],
  ['work', 'Design review', 3, '10:00', '11:30'],
  ['work', 'Customer call', 3, '10:30', '11:00'],
  ['family', 'Date night 💝', 4, '18:00', '21:00'],
  ['kids', 'Football match', 5, '10:00', '12:00'],
  ['family', 'Brunch', 6, '11:00', '13:00'],
];

function withCalendar(ev) {
  const cal = sampleCalendars().find((c) => c.id === ev.calendarId);
  return { ...ev, color: cal.color, writable: true, link: null, key: `${ev.calendarId}|${ev.id}` };
}

function sampleEvents(year) {
  const out = YEARLY.map(([cal, title, m, d, len], i) => {
    const start = `${year}-${pad(m)}-${pad(d)}`;
    return { id: `s${year}-${i}`, calendarId: cal, title, start, end: addDaysYMD(start, len - 1), allDay: true };
  });
  const monday = startOfWeek(new Date());
  if (monday.getFullYear() === year || addDays(monday, 6).getFullYear() === year) {
    THIS_WEEK.forEach(([cal, title, off, s, e], i) => {
      const day = ymd(addDays(monday, off));
      out.push({ id: `w${ymd(monday)}-${i}`, calendarId: cal, title, start: day, end: day,
        allDay: false, startTime: s, endTime: e });
    });
  }
  return out;
}

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || []; } catch { return []; } };

export function demoEvents(year) {
  const deleted = new Set(read(DELETED_KEY));
  const first = `${year}-01-01`, last = `${year}-12-31`;
  return [...sampleEvents(year), ...read(ADDED_KEY)]
    .filter((e) => !deleted.has(e.id) && e.start <= last && e.end >= first)
    .map(withCalendar);
}

export function demoCreate(calendarId, d) {
  const ev = { id: 'u' + Date.now().toString(36), calendarId, title: d.title, start: d.start, end: d.end,
    allDay: d.allDay, startTime: d.startTime || null, endTime: d.endTime || null };
  localStorage.setItem(ADDED_KEY, JSON.stringify([...read(ADDED_KEY), ev]));
  return withCalendar(ev);
}

export function demoDelete(id) {
  localStorage.setItem(ADDED_KEY, JSON.stringify(read(ADDED_KEY).filter((e) => e.id !== id)));
  localStorage.setItem(DELETED_KEY, JSON.stringify([...read(DELETED_KEY), id]));
}
