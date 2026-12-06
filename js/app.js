import * as G from './google.js';
import { sampleCalendars, demoEvents, demoCreate, demoDelete } from './demo.js';
import { parseQuickAdd } from './quickadd.js';
import {
  ymd, parseYMD, addDays, startOfWeek, isoWeek, MON, MON_LONG, WD_LONG,
  describeWhen, todayYMD, minutesOf, hhmm, addDaysYMD,
} from './dates.js';
import { renderYear, scrollYearToToday, fitYear } from './views/year.js';
import { renderMonth } from './views/month.js';
import { renderTimeline, weekDays, scrollTimeline } from './views/timeline.js';

const $ = (s) => document.querySelector(s);
const VIEWS = ['year', 'month', 'week', 'day'];
const CACHE_CALS = 'fy.cache.cals';
const cacheKey = (y) => `fy.cache.events.${y}`;

const state = {
  view: VIEWS.includes(localStorage.getItem('fy.view')) ? localStorage.getItem('fy.view') : 'year',
  anchor: new Date(),
  mode: 'demo',          // 'demo' | 'google'
  expired: false,        // google token expired; showing cached data
  calendars: [],
  byYear: new Map(),     // year -> events
  fresh: new Set(),      // years fetched from Google during this session
  hidden: new Set(),
  loading: 0,
  eventsByKey: new Map(),
  lastFetch: 0,
};

// ---------------------------------------------------------------- data

const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const hiddenKey = () => `fy.hidden.${state.mode}`;

function loadHidden() {
  const saved = readJSON(hiddenKey());
  state.hidden = new Set(saved || []);
  return saved !== null;
}
function saveHidden() { localStorage.setItem(hiddenKey(), JSON.stringify([...state.hidden])); }

function yearsForView() {
  const a = state.anchor;
  let from = a, to = a;
  if (state.view === 'month') {
    from = startOfWeek(new Date(a.getFullYear(), a.getMonth(), 1));
    to = addDays(startOfWeek(new Date(a.getFullYear(), a.getMonth() + 1, 0)), 6);
  } else if (state.view === 'week') {
    from = startOfWeek(a);
    to = addDays(from, 6);
  }
  return [...new Set([from.getFullYear(), to.getFullYear()])];
}

function visibleEvents() {
  const seen = new Set();
  const out = [];
  for (const y of yearsForView()) {
    for (const e of state.byYear.get(y) || []) {
      if (seen.has(e.key) || state.hidden.has(e.calendarId)) continue;
      seen.add(e.key);
      out.push(e);
    }
  }
  return out;
}

async function ensureData() {
  const years = yearsForView();
  if (state.mode === 'demo') {
    state.calendars = sampleCalendars();
    for (const y of years) state.byYear.set(y, demoEvents(y));
    return render();
  }

  // Google: show cached data immediately, then refresh from the API.
  if (!state.calendars.length) state.calendars = readJSON(CACHE_CALS) || [];
  for (const y of years) {
    if (!state.byYear.has(y)) {
      const cached = readJSON(cacheKey(y));
      if (cached) state.byYear.set(y, cached);
    }
  }
  render();

  const todo = years.filter((y) => !state.fresh.has(y));
  if (!todo.length || state.expired) return;
  state.loading++;
  renderStatus();
  try {
    if (!state.fresh.size) {
      state.calendars = await G.listCalendars();
      localStorage.setItem(CACHE_CALS, JSON.stringify(state.calendars));
      if (!loadHidden()) {
        state.hidden = new Set(state.calendars.filter((c) => !c.selected).map((c) => c.id));
        saveHidden();
      }
    }
    for (const y of todo) {
      const lists = await Promise.all(state.calendars.map((c) => G.listEvents(c, y).catch((err) => {
        if (err instanceof G.AuthError) throw err;
        console.warn('Calendar failed:', c.name, err.message);
        return [];
      })));
      const events = lists.flat();
      state.byYear.set(y, events);
      state.fresh.add(y);
      try { localStorage.setItem(cacheKey(y), JSON.stringify(events)); } catch { /* storage full */ }
    }
    state.lastFetch = Date.now();
  } catch (err) {
    if (err instanceof G.AuthError) {
      state.expired = true;
      updateAccount();
    } else {
      toast(navigator.onLine ? `Couldn't load events: ${err.message}` : 'You are offline. Showing saved events.');
    }
  } finally {
    state.loading--;
    renderStatus();
    render();
  }
}

function insertEvent(ev) {
  const y0 = Number(ev.start.slice(0, 4)), y1 = Number(ev.end.slice(0, 4));
  for (let y = y0; y <= y1; y++) {
    if (!state.byYear.has(y)) continue;
    const list = state.byYear.get(y).filter((e) => e.key !== ev.key);
    list.push(ev);
    state.byYear.set(y, list);
    if (state.mode === 'google') try { localStorage.setItem(cacheKey(y), JSON.stringify(list)); } catch {}
  }
}

function removeEvent(ev) {
  for (const [y, list] of state.byYear) {
    const next = list.filter((e) => e.key !== ev.key);
    state.byYear.set(y, next);
    if (state.mode === 'google') try { localStorage.setItem(cacheKey(y), JSON.stringify(next)); } catch {}
  }
}

// ---------------------------------------------------------------- render

let pendingFlash = null;

function render({ reset = false } = {}) {
  const vp = $('#viewport');
  const prev = { top: vp.scrollTop, left: vp.scrollLeft, tl: vp.querySelector('.tl-scroll')?.scrollTop };
  const sameView = vp.dataset.view === state.view && vp.dataset.period === periodKey();
  const today = todayYMD();
  const ctx = {
    anchor: state.anchor, today, events: visibleEvents(),
    onRange: (a, b) => openCreate({ title: '', start: a, end: b, allDay: true }),
    onSlot: (d, mins) => openCreate({ title: '', start: d, end: d, allDay: false,
      startTime: hhmm(mins), endTime: hhmm(Math.min(mins + 60, 23 * 60 + 59)) }),
  };
  state.eventsByKey = new Map(ctx.events.map((e) => [e.key, e]));

  let node;
  let days = null;
  if (state.view === 'year') node = renderYear(ctx);
  else if (state.view === 'month') node = renderMonth(ctx);
  else {
    days = state.view === 'week' ? weekDays(state.anchor) : [ymd(state.anchor)];
    node = renderTimeline(ctx, days);
  }
  vp.replaceChildren(node);
  if (state.view === 'year') fitYear(vp);
  vp.dataset.view = state.view;
  vp.dataset.period = periodKey();

  if (sameView && !reset) {
    vp.scrollTo(prev.left, prev.top);
    const tl = vp.querySelector('.tl-scroll');
    if (tl && prev.tl != null) tl.scrollTop = prev.tl;
  } else if (state.view === 'year') {
    if (state.anchor.getFullYear() === new Date().getFullYear()) scrollYearToToday(vp, today);
    else vp.scrollTo(0, 0);
  } else if (days) {
    vp.scrollTo(0, 0);
    scrollTimeline(node, days, today);
  } else {
    vp.scrollTo(0, 0);
  }

  if (pendingFlash) {
    const b = vp.querySelector(`[data-key="${CSS.escape(pendingFlash)}"]`);
    if (b) {
      b.classList.add('flash');
      b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
    pendingFlash = null;
  }
  updateHeader();
}

function periodKey() {
  const a = state.anchor;
  if (state.view === 'year') return String(a.getFullYear());
  if (state.view === 'month') return `${a.getFullYear()}-${a.getMonth()}`;
  if (state.view === 'week') return ymd(startOfWeek(a));
  return ymd(a);
}

function updateHeader() {
  const a = state.anchor;
  let title;
  if (state.view === 'year') title = String(a.getFullYear());
  else if (state.view === 'month') title = `${MON_LONG[a.getMonth()]} ${a.getFullYear()}`;
  else if (state.view === 'week') {
    const s = startOfWeek(a), e = addDays(s, 6);
    const left = `${MON[s.getMonth()]} ${s.getDate()}`;
    const right = s.getMonth() === e.getMonth() ? `${e.getDate()}` : `${MON[e.getMonth()]} ${e.getDate()}`;
    title = `${left} – ${right}, ${e.getFullYear()}`;
    $('#periodSub').textContent = `Week ${isoWeek(s)}`;
  } else {
    title = `${WD_LONG[a.getDay()]}, ${MON[a.getMonth()]} ${a.getDate()}`;
    $('#periodSub').textContent = String(a.getFullYear());
  }
  if (state.view === 'year' || state.view === 'month') $('#periodSub').textContent = '';
  $('#periodTitle').textContent = title;
  document.title = `${title} · FullYear`;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === state.view));
}

function renderStatus() {
  $('#sync').hidden = state.loading === 0;
}

function updateAccount() {
  const btn = $('#accountBtn');
  const banner = $('#banner');
  banner.hidden = true;
  if (state.mode === 'google' && state.expired) {
    btn.textContent = 'Reconnect';
    btn.classList.add('accent');
    banner.hidden = false;
    $('#bannerText').textContent = 'Your Google session ended. Reconnect to sync your calendar. Showing saved events.';
    $('#bannerBtn').textContent = 'Reconnect';
  } else if (state.mode === 'google') {
    const primary = state.calendars.find((c) => c.primary);
    btn.textContent = 'Sign out';
    btn.title = primary ? `Signed in as ${primary.id}` : 'Signed in with Google';
    btn.classList.remove('accent');
  } else {
    btn.textContent = matchMedia('(max-width: 720px)').matches ? 'Connect Google' : 'Connect Google Calendar';
    btn.classList.add('accent');
    if (!sessionStorage.getItem('fy.bannerDismissed')) {
      banner.hidden = false;
      $('#bannerText').textContent = 'You’re looking at sample events. Connect Google Calendar to see your own year.';
      $('#bannerBtn').textContent = 'Connect';
    }
  }
}

// ---------------------------------------------------------------- navigation

function setView(v, anchor) {
  if (!VIEWS.includes(v)) return;
  state.view = v;
  if (anchor) state.anchor = anchor;
  localStorage.setItem('fy.view', v);
  render({ reset: true });
  ensureData();
}

function step(dir) {
  const a = state.anchor;
  if (state.view === 'year') state.anchor = new Date(a.getFullYear() + dir, a.getMonth(), Math.min(a.getDate(), 28));
  else if (state.view === 'month') state.anchor = new Date(a.getFullYear(), a.getMonth() + dir, 1);
  else state.anchor = addDays(a, dir * (state.view === 'week' ? 7 : 1));
  render({ reset: true });
  ensureData();
}

function goToday() {
  state.anchor = new Date();
  render({ reset: true });
  ensureData();
}

// ---------------------------------------------------------------- account

function connect() {
  if (!G.isConfigured()) {
    $('#setupDialog').showModal();
    return;
  }
  G.signIn();
}

function onAccountClick() {
  if (state.mode === 'google' && !state.expired) {
    if (!confirm('Sign out of Google Calendar on this device?')) return;
    G.signOut();
    for (const y of [...state.byYear.keys()]) localStorage.removeItem(cacheKey(y));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith('fy.cache.')) localStorage.removeItem(k);
    }
    state.mode = 'demo';
    state.byYear.clear();
    state.fresh.clear();
    state.calendars = [];
    loadHidden();
    updateAccount();
    ensureData();
    return;
  }
  connect();
}

// ---------------------------------------------------------------- dialogs

const writableCalendars = () => state.calendars.filter((c) => c.writable);
function defaultCalendarId() {
  const w = writableCalendars();
  const saved = localStorage.getItem(`fy.defaultCal.${state.mode}`);
  return (w.find((c) => c.id === saved) || w.find((c) => c.primary) || w[0])?.id;
}

function openCreate(draft) {
  const f = $('#eventForm');
  const cals = writableCalendars();
  if (!cals.length) { toast('No calendar you can add events to.'); return; }
  f.title.value = draft.title || '';
  f.allDay.checked = draft.allDay;
  f.startDate.value = draft.start;
  f.endDate.value = draft.end;
  f.startTime.value = draft.startTime || '09:00';
  f.endTime.value = draft.endTime || '10:00';
  const sel = f.calendar;
  sel.replaceChildren(...cals.map((c) => {
    const o = new Option(c.name, c.id);
    return o;
  }));
  sel.value = defaultCalendarId();
  $('#formError').hidden = true;
  syncAllDay();
  $('#eventDialog').showModal();
  setTimeout(() => f.title.focus(), 30);
}

function syncAllDay() {
  const f = $('#eventForm');
  for (const n of f.querySelectorAll('.time')) n.hidden = f.allDay.checked;
}

async function submitCreate(e) {
  e.preventDefault();
  const f = $('#eventForm');
  const d = {
    title: f.title.value.trim(),
    allDay: f.allDay.checked,
    start: f.startDate.value,
    end: f.endDate.value || f.startDate.value,
    startTime: f.startTime.value,
    endTime: f.endTime.value,
  };
  const err = (m) => { $('#formError').textContent = m; $('#formError').hidden = false; };
  if (!d.title) return err('Add a title.');
  if (!d.start) return err('Pick a start date.');
  if (d.end < d.start) return err('The end date is before the start date.');
  if (!d.allDay && d.end === d.start && d.endTime <= d.startTime) return err('The end time is before the start time.');
  if (d.allDay) { d.startTime = null; d.endTime = null; }
  const ok = await saveDraft(d, f.calendar.value);
  if (ok) $('#eventDialog').close();
}

async function saveDraft(d, calId) {
  const cal = state.calendars.find((c) => c.id === calId);
  try {
    const ev = state.mode === 'demo' ? demoCreate(calId, d) : await G.createEvent(cal, d);
    localStorage.setItem(`fy.defaultCal.${state.mode}`, calId);
    if (state.hidden.has(calId)) { state.hidden.delete(calId); saveHidden(); }
    insertEvent(ev);
    pendingFlash = ev.key;
    const a = parseYMD(ev.start);
    const visible = visibleRange();
    if (ev.start > visible[1] || ev.end < visible[0]) state.anchor = a;
    render();
    ensureData();
    toast(`Added “${ev.title}” · ${describeWhen(ev)}`);
    return true;
  } catch (err) {
    if (err instanceof G.AuthError) { state.expired = true; updateAccount(); toast('Reconnect Google Calendar to add events.'); }
    else toast(`Couldn't add the event: ${err.message}`);
    return false;
  }
}

function visibleRange() {
  const a = state.anchor;
  if (state.view === 'year') return [`${a.getFullYear()}-01-01`, `${a.getFullYear()}-12-31`];
  if (state.view === 'month') return [ymd(new Date(a.getFullYear(), a.getMonth(), 1)), ymd(new Date(a.getFullYear(), a.getMonth() + 1, 0))];
  if (state.view === 'week') { const s = startOfWeek(a); return [ymd(s), ymd(addDays(s, 6))]; }
  return [ymd(a), ymd(a)];
}

let detailEvent = null;
function openDetail(ev) {
  detailEvent = ev;
  const cal = state.calendars.find((c) => c.id === ev.calendarId);
  $('#dDot').style.background = ev.color;
  $('#dTitle').textContent = ev.title;
  $('#dWhen').textContent = describeWhen(ev);
  $('#dCal').textContent = cal ? cal.name : '';
  const open = $('#dOpen');
  open.hidden = !ev.link;
  if (ev.link) open.href = ev.link;
  $('#dDelete').hidden = !ev.writable;
  $('#detailDialog').showModal();
}

async function deleteDetail() {
  const ev = detailEvent;
  if (!ev || !confirm(`Delete “${ev.title}”?`)) return;
  try {
    if (state.mode === 'demo') demoDelete(ev.id);
    else await G.deleteEvent(ev.calendarId, ev.id);
    removeEvent(ev);
    $('#detailDialog').close();
    render();
    toast(`Deleted “${ev.title}”`);
  } catch (err) {
    if (err instanceof G.AuthError) { state.expired = true; updateAccount(); }
    toast(`Couldn't delete: ${err.message}`);
  }
}

function toggleCalendars() {
  const panel = $('#calendarsPanel');
  if (!panel.hidden) { panel.hidden = true; return; }
  const list = $('#calendarsList');
  list.replaceChildren(...state.calendars.map((c) => {
    const row = document.createElement('label');
    row.className = 'calrow';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !state.hidden.has(c.id);
    cb.style.setProperty('--c', c.color);
    cb.addEventListener('change', () => {
      if (cb.checked) state.hidden.delete(c.id); else state.hidden.add(c.id);
      saveHidden();
      render();
    });
    const name = document.createElement('span');
    name.textContent = c.name;
    row.append(cb, name);
    return row;
  }));
  panel.hidden = false;
}

// ---------------------------------------------------------------- quick add

function quickDraft() {
  return parseQuickAdd($('#qaInput').value, {
    viewYear: state.anchor.getFullYear(),
    fallbackDate: state.view === 'day' ? ymd(state.anchor) : undefined,
  });
}

function updatePreview() {
  const v = $('#qaInput').value.trim();
  const p = $('#qaPreview');
  if (!v) { p.textContent = ''; p.hidden = true; return; }
  const d = quickDraft();
  p.hidden = false;
  p.textContent = d.title ? describeWhen(d) : 'Add a title';
}

async function submitQuickAdd(e) {
  e.preventDefault();
  const input = $('#qaInput');
  if (!input.value.trim()) return;
  const d = quickDraft();
  if (!d.title) { openCreate(d); return; }
  const calId = defaultCalendarId();
  if (!calId) { toast('No calendar you can add events to.'); return; }
  if (await saveDraft(d, calId)) { input.value = ''; updatePreview(); }
}

// ---------------------------------------------------------------- misc UI

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
}

function isTyping(e) {
  const t = e.target;
  return t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || document.querySelector('dialog[open]');
}

function bindUI() {
  $('#prevBtn').addEventListener('click', () => step(-1));
  $('#nextBtn').addEventListener('click', () => step(1));
  $('#todayBtn').addEventListener('click', goToday);
  for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => setView(b.dataset.view));
  $('#accountBtn').addEventListener('click', onAccountClick);
  $('#bannerBtn').addEventListener('click', connect);
  $('#bannerClose').addEventListener('click', () => { sessionStorage.setItem('fy.bannerDismissed', '1'); $('#banner').hidden = true; });
  $('#calendarsBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleCalendars(); });
  document.addEventListener('click', (e) => {
    const panel = $('#calendarsPanel');
    if (!panel.hidden && !panel.contains(e.target)) panel.hidden = true;
  });

  $('#viewport').addEventListener('click', (e) => {
    const bar = e.target.closest('[data-key]');
    if (bar) { const ev = state.eventsByKey.get(bar.dataset.key); if (ev) openDetail(ev); return; }
    const gm = e.target.closest('[data-goto-month]');
    if (gm) { setView('month', parseYMD(gm.dataset.gotoMonth)); return; }
    const gd = e.target.closest('[data-goto-day]');
    if (gd) setView('day', parseYMD(gd.dataset.gotoDay));
  });

  const f = $('#eventForm');
  f.addEventListener('submit', submitCreate);
  f.allDay.addEventListener('change', syncAllDay);
  f.startDate.addEventListener('change', () => { if (f.endDate.value < f.startDate.value) f.endDate.value = f.startDate.value; });
  f.startTime.addEventListener('change', () => {
    if (!f.startTime.value) return;
    const s = minutesOf(f.startTime.value);
    if (!f.endTime.value || minutesOf(f.endTime.value) <= s) f.endTime.value = hhmm(Math.min(s + 60, 23 * 60 + 59));
  });
  $('#cancelBtn').addEventListener('click', () => $('#eventDialog').close());
  $('#dClose').addEventListener('click', () => $('#detailDialog').close());
  $('#dDelete').addEventListener('click', deleteDetail);
  $('#setupClose').addEventListener('click', () => $('#setupDialog').close());
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); // backdrop
  }

  $('#quickAdd').addEventListener('submit', submitQuickAdd);
  $('#qaInput').addEventListener('input', updatePreview);
  $('#qaMore').addEventListener('click', () => openCreate(quickDraft()));
  $('#qaInput').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.target.value = ''; updatePreview(); e.target.blur(); }
    if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); $('#qaMore').click(); }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#qaInput').focus(); return; }
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (e.key === '/') { e.preventDefault(); $('#qaInput').focus(); }
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
    else if (k === 't') goToday();
    else if (k === 'y') setView('year');
    else if (k === 'm') setView('month');
    else if (k === 'w') setView('week');
    else if (k === 'd') setView('day');
  });

  // Refresh when the app comes back to the foreground after a while.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.mode === 'google' && Date.now() - state.lastFetch > 5 * 60 * 1000) {
      state.fresh.clear();
      state.expired = !G.token();
      updateAccount();
      ensureData();
    }
  });
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (state.view === 'year') fitYear($('#viewport')); }, 100);
  });
  window.addEventListener('online', () => { state.fresh.clear(); ensureData(); });
  // Keep "today" and the now-line current.
  setInterval(() => { if (!document.querySelector('dialog[open]')) render(); }, 5 * 60 * 1000);
}

// ---------------------------------------------------------------- start

function init() {
  const r = G.handleRedirect();
  if (r?.error) toast(r.error === 'access_denied' ? 'Google sign-in was cancelled.' : `Google sign-in failed (${r.error}).`);
  if (G.isConfigured() && G.hadSession()) {
    state.mode = 'google';
    state.expired = !G.token();
  }
  loadHidden();
  bindUI();
  updateAccount();
  render({ reset: true });
  ensureData().then(updateAccount);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

init();
