// Month view: Monday-first 7-column grid, multi-day events as bars across
// each week row, timed events as pills with their start time.
import { ymd, addDays, startOfWeek, isoWeek, WD } from '../dates.js';
import { el, makeBar, packLanes, byStartThenLength, attachRangeSelect } from './common.js';

const MAX_LANES = 4;

export function renderMonth(ctx) {
  const a = ctx.anchor;
  const monthStart = new Date(a.getFullYear(), a.getMonth(), 1);
  const gridStart = startOfWeek(monthStart);
  const monthEnd = new Date(a.getFullYear(), a.getMonth() + 1, 0);
  const weeks = Math.ceil(((monthEnd - gridStart) / 86400000 + 1) / 7);

  const root = el('div', 'monthview');
  const header = el('div', 'mhead');
  header.append(el('div', 'mwk-h'));
  for (let i = 0; i < 7; i++) header.append(el('div', i >= 5 ? 'weekend' : null, WD[(i + 1) % 7]));
  root.append(header);

  const body = el('div', 'mbody');
  body.style.gridTemplateRows = `repeat(${weeks}, minmax(var(--m-row), 1fr))`;

  for (let w = 0; w < weeks; w++) {
    const wStart = addDays(gridStart, w * 7);
    const first = ymd(wStart);
    const last = ymd(addDays(wStart, 6));
    const row = el('section', 'mweek');
    row.style.gridTemplateRows = `var(--m-head) repeat(${MAX_LANES + 1}, var(--m-lane))`;

    const wk = el('div', 'mwk', String(isoWeek(wStart)));
    row.append(wk);

    const days = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(wStart, i);
      const key = ymd(date);
      days.push(key);
      const cell = el('div', 'mday');
      cell.style.gridColumn = String(i + 2);
      cell.dataset.date = key;
      if (date.getMonth() !== a.getMonth()) cell.classList.add('outside');
      if (i >= 5) cell.classList.add('weekend');
      if (key === ctx.today) cell.classList.add('today');
      const num = el('button', 'mnum', String(date.getDate()));
      num.type = 'button';
      num.dataset.gotoDay = key;
      num.title = 'Open day';
      cell.append(num);
      row.append(cell);
    }

    const items = ctx.events
      .filter((e) => e.start <= last && e.end >= first)
      .map((e) => ({ e, s: e.start < first ? 0 : days.indexOf(e.start), t: e.end > last ? 6 : days.indexOf(e.end) }))
      .sort(byStartThenLength);
    packLanes(items);

    const hidden = new Array(7).fill(0);
    for (const it of items) {
      if (it.lane >= MAX_LANES) {
        for (let i = it.s; i <= it.t; i++) hidden[i]++;
        continue;
      }
      const multi = it.e.allDay || it.s !== it.t;
      const b = makeBar(it.e, { showTime: !multi, cls: multi ? 'bar' : 'chip' });
      b.style.gridColumn = `${it.s + 2} / ${it.t + 3}`;
      b.style.gridRow = String(it.lane + 2);
      if (it.e.start < first) b.classList.add('cont-l');
      if (it.e.end > last) b.classList.add('cont-r');
      row.append(b);
    }
    hidden.forEach((n, i) => {
      if (!n) return;
      const more = el('button', 'more', `+${n} more`);
      more.type = 'button';
      more.dataset.gotoDay = days[i];
      more.style.gridColumn = String(i + 2);
      more.style.gridRow = String(MAX_LANES + 2);
      row.append(more);
    });
    body.append(row);
  }
  root.append(body);
  attachRangeSelect(body, ctx.onRange);
  return root;
}
