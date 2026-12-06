// Shared view helpers.

export function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/** A clickable event bar/pill. Titles always go through textContent. */
export function makeBar(ev, { showTime = false, cls = 'bar' } = {}) {
  const b = el('button', cls);
  b.type = 'button';
  b.dataset.key = ev.key;
  b.style.setProperty('--c', ev.color);
  if (showTime && !ev.allDay && ev.startTime) b.append(el('span', 'time', ev.startTime));
  b.append(el('span', 'label', ev.title));
  b.title = ev.title;
  return b;
}

/**
 * Greedy lane packing. items: [{s, t}] with inclusive integer ranges,
 * pre-sorted. Sets item.lane and returns the number of lanes used.
 */
export function packLanes(items) {
  const laneEnd = [];
  for (const it of items) {
    let l = laneEnd.findIndex((end) => end < it.s);
    if (l < 0) { l = laneEnd.length; laneEnd.push(0); }
    laneEnd[l] = it.t;
    it.lane = l;
  }
  return laneEnd.length;
}

export const byStartThenLength = (a, b) =>
  a.s - b.s || (b.t - b.s) - (a.t - a.s)
  || (a.e.allDay === b.e.allDay ? 0 : a.e.allDay ? -1 : 1)
  || String(a.e.startTime || '').localeCompare(String(b.e.startTime || ''));

/**
 * Mouse drag across [data-date] cells to pick a date range; tap/click picks
 * one day. Calls onRange(startYMD, endYMD).
 */
export function attachRangeSelect(root, onRange) {
  let anchor = null, current = null, lastType = 'mouse';
  const cells = () => root.querySelectorAll('[data-date]');
  const paint = () => {
    const [a, b] = [anchor, current].sort();
    for (const c of cells()) c.classList.toggle('sel', !!anchor && c.dataset.date >= a && c.dataset.date <= b);
  };
  const dateAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-date]')?.dataset.date;

  root.addEventListener('pointerdown', (e) => {
    lastType = e.pointerType;
    if (e.button !== 0 || e.pointerType === 'touch' || e.target.closest('button, a')) return;
    const d = e.target.closest('[data-date]')?.dataset.date;
    if (!d) return;
    anchor = current = d;
    paint();
    root.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  root.addEventListener('pointermove', (e) => {
    if (!anchor) return;
    const d = dateAt(e.clientX, e.clientY);
    if (d && d !== current) { current = d; paint(); }
  });
  const finish = () => {
    if (!anchor) return;
    const [a, b] = [anchor, current].sort();
    anchor = current = null;
    onRange(a, b);
    setTimeout(paint, 250);
  };
  root.addEventListener('pointerup', finish);
  root.addEventListener('pointercancel', () => { anchor = current = null; paint(); });
  // Touch: a plain tap on a day.
  root.addEventListener('click', (e) => {
    if (lastType !== 'touch') return;
    if (e.target.closest('button, a')) return;
    const d = e.target.closest('[data-date]')?.dataset.date;
    if (d) onRange(d, d);
  });
}
