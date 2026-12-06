// Year view: one row per month, day columns 1–31, events as stacked bars.
import { ymd, pad, daysInMonth, isoWeek, WD, MON } from '../dates.js';
import { el, makeBar, packLanes, byStartThenLength, attachRangeSelect } from './common.js';

export function renderYear(ctx) {
  const year = ctx.anchor.getFullYear();
  const today = ctx.today;
  const root = el('div', 'yearview');

  for (let m = 0; m < 12; m++) {
    const dim = daysInMonth(year, m);
    const first = `${year}-${pad(m + 1)}-01`;
    const last = `${year}-${pad(m + 1)}-${pad(dim)}`;
    // Like the app's Year view: only all-day events, so daily timed routines
    // don't bury holidays and trips.
    const items = ctx.events
      .filter((e) => e.allDay && e.start <= last && e.end >= first)
      .map((e) => ({ e, s: e.start < first ? 1 : Number(e.start.slice(8)), t: e.end > last ? dim : Number(e.end.slice(8)) }))
      .sort(byStartThenLength);
    const lanes = Math.max(1, packLanes(items));

    const row = el('section', 'ymonth');
    row.dataset.month = String(m);
    row.dataset.lanes = String(lanes);
    row.style.gridTemplateRows = `var(--y-head) repeat(${lanes}, var(--y-lane)) minmax(var(--y-pad), 1fr)`;

    const label = el('button', 'ylabel', MON[m].toUpperCase());
    label.type = 'button';
    label.dataset.gotoMonth = `${year}-${pad(m + 1)}-01`;
    label.title = `Open ${MON[m]} ${year}`;
    if (today.startsWith(`${year}-${pad(m + 1)}`)) label.classList.add('current');
    row.append(label);

    for (let d = 1; d <= 31; d++) {
      const cell = el('div', 'yday');
      cell.style.gridColumn = String(d + 1);
      if (d > dim) { cell.classList.add('void'); row.append(cell); continue; }
      const date = new Date(year, m, d);
      const key = ymd(date);
      const wd = date.getDay();
      cell.dataset.date = key;
      if (wd === 0 || wd === 6) cell.classList.add('weekend');
      if (key === today) cell.classList.add('today');
      const head = el('div', 'yhead');
      if (wd === 1) head.append(el('span', 'wk', `W${isoWeek(date)}`));
      head.append(el('b', null, String(d)), el('span', 'wd', WD[wd]));
      cell.append(head);
      row.append(cell);
    }

    for (const it of items) {
      const b = makeBar(it.e);
      b.style.gridColumn = `${it.s + 1} / ${it.t + 2}`;
      b.style.gridRow = String(it.lane + 2);
      if (it.e.start < first) b.classList.add('cont-l');
      if (it.e.end > last) b.classList.add('cont-r');
      row.append(b);
    }
    root.append(row);
  }

  attachRangeSelect(root, ctx.onRange);
  return root;
}

/** Scroll so today's month (and on narrow screens today's column) is visible. */
export function scrollYearToToday(container, today) {
  const cell = container.querySelector(`.yday[data-date="${today}"]`);
  if (!cell) return;
  const month = cell.closest('.ymonth');
  const top = month.offsetTop - container.clientHeight / 3;
  container.scrollTo({ top: Math.max(0, top), left: Math.max(0, cell.offsetLeft - container.clientWidth / 2) });
}

/**
 * Size lanes so all 12 months fit the window height (like the app), within
 * readable limits; past the minimum the view scrolls.
 */
export function fitYear(container) {
  const root = container.querySelector('.yearview');
  if (!root) return;
  const rows = [...root.querySelectorAll('.ymonth')];
  const lanes = rows.reduce((n, r) => n + Number(r.dataset.lanes || 1), 0);
  const head = 20, pad = 4, bottom = 72; // bottom = room for the quick-add bar
  const avail = container.clientHeight - bottom - rows.length; // 1px borders
  const lane = Math.max(15, Math.min(26, Math.floor((avail - rows.length * (head + pad)) / lanes)));
  root.style.setProperty('--y-head', `${head}px`);
  root.style.setProperty('--y-pad', `${pad}px`);
  root.style.setProperty('--y-lane', `${lane}px`);
  root.style.setProperty('--y-font', `${Math.max(10, Math.min(13, lane - 6))}px`);
}
