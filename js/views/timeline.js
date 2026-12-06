// Week and Day views: an all-day strip on top and a 24-hour timeline below.
import { ymd, addDays, startOfWeek, minutesOf, WD, pad } from '../dates.js';
import { el, makeBar, packLanes, byStartThenLength, attachRangeSelect } from './common.js';

const HOUR = 52; // px per hour, keep in sync with --tl-hour

export const weekDays = (anchor) => {
  const mon = startOfWeek(anchor);
  return Array.from({ length: 7 }, (_, i) => ymd(addDays(mon, i)));
};

/** Side-by-side columns for overlapping timed events of one day. */
function layoutDay(events) {
  const items = events
    .map((e) => ({ e, a: minutesOf(e.startTime), b: Math.max(minutesOf(e.endTime || e.startTime), minutesOf(e.startTime) + 20) }))
    .sort((x, y) => x.a - y.a || y.b - x.b);
  let cluster = [], colEnds = [], clusterEnd = -1;
  const flush = () => { for (const it of cluster) it.cols = colEnds.length; cluster = []; colEnds = []; };
  for (const it of items) {
    if (it.a >= clusterEnd) flush();
    let c = colEnds.findIndex((end) => end <= it.a);
    if (c < 0) { c = colEnds.length; colEnds.push(0); }
    colEnds[c] = it.b;
    it.col = c;
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.b);
  }
  flush();
  return items;
}

export function renderTimeline(ctx, days) {
  const n = days.length;
  const first = days[0], last = days[n - 1];
  const root = el('div', `timeline ${n === 1 ? 'is-day' : 'is-week'}`);
  root.style.setProperty('--cols', String(n));

  // Header with day names.
  const head = el('div', 'tl-head');
  head.append(el('div', 'tl-gutter'));
  for (const d of days) {
    const date = new Date(d + 'T00:00');
    const h = el('button', 'tl-dayname');
    h.type = 'button';
    h.dataset.gotoDay = d;
    if (d === ctx.today) h.classList.add('today');
    if (date.getDay() === 0 || date.getDay() === 6) h.classList.add('weekend');
    h.append(el('span', 'wd', WD[date.getDay()]), el('span', 'num', String(date.getDate())));
    head.append(h);
  }
  root.append(head);

  // All-day strip: all-day events and timed events that cross midnight.
  const isStrip = (e) => e.allDay || e.start !== e.end;
  const stripItems = ctx.events
    .filter((e) => isStrip(e) && e.start <= last && e.end >= first)
    .map((e) => ({ e, s: e.start < first ? 0 : days.indexOf(e.start), t: e.end > last ? n - 1 : days.indexOf(e.end) }))
    .sort(byStartThenLength);
  const lanes = Math.max(1, packLanes(stripItems));
  const strip = el('div', 'tl-allday');
  strip.style.gridTemplateRows = `repeat(${lanes}, var(--y-lane)) 4px`;
  const lbl = el('div', 'tl-gutter tl-allday-label', 'all-day');
  lbl.style.gridRow = '1 / -1';
  strip.append(lbl);
  days.forEach((d, i) => {
    const c = el('div', 'tl-allday-cell');
    c.dataset.date = d;
    c.style.gridColumn = String(i + 2);
    c.style.gridRow = '1 / -1';
    strip.append(c);
  });
  for (const it of stripItems) {
    const b = makeBar(it.e, { showTime: !it.e.allDay });
    b.style.gridColumn = `${it.s + 2} / ${it.t + 3}`;
    b.style.gridRow = String(it.lane + 1);
    if (it.e.start < first) b.classList.add('cont-l');
    if (it.e.end > last) b.classList.add('cont-r');
    strip.append(b);
  }
  attachRangeSelect(strip, ctx.onRange);
  root.append(strip);

  // Hour grid.
  const scroll = el('div', 'tl-scroll');
  const grid = el('div', 'tl-grid');
  const gutter = el('div', 'tl-hours');
  for (let h = 1; h < 24; h++) {
    const t = el('span', null, `${pad(h)}:00`);
    t.style.top = `${h * HOUR}px`;
    gutter.append(t);
  }
  grid.append(gutter);

  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  days.forEach((d) => {
    const col = el('div', 'tl-col');
    col.dataset.slotDate = d;
    const date = new Date(d + 'T00:00');
    if (date.getDay() === 0 || date.getDay() === 6) col.classList.add('weekend');
    const timed = ctx.events.filter((e) => !isStrip(e) && e.start === d && e.startTime);
    for (const it of layoutDay(timed)) {
      const b = makeBar(it.e, { showTime: true, cls: 'block' });
      b.style.top = `${(it.a / 60) * HOUR}px`;
      b.style.height = `${Math.max(((it.b - it.a) / 60) * HOUR - 2, 18)}px`;
      b.style.left = `calc(${(it.col / it.cols) * 100}% + 2px)`;
      b.style.width = `calc(${100 / it.cols}% - 4px)`;
      if (it.b - it.a < 45) b.classList.add('short');
      col.append(b);
    }
    if (d === ctx.today) {
      col.classList.add('today');
      const line = el('div', 'tl-now');
      line.style.top = `${(nowMin / 60) * HOUR}px`;
      col.append(line);
    }
    grid.append(col);
  });

  grid.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const col = e.target.closest('[data-slot-date]');
    if (!col) return;
    const y = e.clientY - col.getBoundingClientRect().top;
    const mins = Math.max(0, Math.min(23 * 60 + 30, Math.floor((y / HOUR) * 2) * 30));
    ctx.onSlot(col.dataset.slotDate, mins);
  });

  scroll.append(grid);
  root.append(scroll);
  return root;
}

/** Start the timeline scrolled to a sensible hour (now, or 7:00). */
export function scrollTimeline(root, days, today) {
  const scroll = root.querySelector('.tl-scroll');
  if (!scroll) return;
  const now = new Date();
  const hour = days.includes(today) ? Math.max(0, now.getHours() - 2) : 7;
  scroll.scrollTop = hour * HOUR;
}
