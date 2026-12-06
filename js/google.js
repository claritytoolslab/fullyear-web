// Google Calendar access straight from the browser: OAuth 2.0 token flow via
// full-page redirect (works in installed PWAs, where pop-ups are unreliable).
import { GOOGLE_CLIENT_ID } from './config.js';
import { ymd, pad, addDaysYMD } from './dates.js';

const API = 'https://www.googleapis.com/calendar/v3';
const TOKEN_KEY = 'fy.google.token';
const STATE_KEY = 'fy.google.state';
const SCOPES = [
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
  'https://www.googleapis.com/auth/calendar.events',
].join(' ');

// Google Calendar event colors (colorId 1–11).
const EVENT_COLORS = {
  1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e',
  7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000',
};

export class AuthError extends Error {}

export const isConfigured = () => GOOGLE_CLIENT_ID.trim().length > 0;
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

/** Call once at startup: picks the token out of the URL after Google redirects back. */
export function handleRedirect() {
  if (!location.hash || !/access_token=|error=/.test(location.hash)) return null;
  const p = new URLSearchParams(location.hash.slice(1));
  history.replaceState(null, '', location.pathname + location.search);
  const expected = localStorage.getItem(STATE_KEY);
  localStorage.removeItem(STATE_KEY);
  if (p.get('error')) return { error: p.get('error') };
  if (!expected || p.get('state') !== expected) return { error: 'state_mismatch' };
  const expiresIn = Number(p.get('expires_in') || 3600);
  localStorage.setItem(TOKEN_KEY, JSON.stringify({
    token: p.get('access_token'),
    exp: Date.now() + (expiresIn - 60) * 1000,
  }));
  return { ok: true };
}

function stored() {
  try { return JSON.parse(localStorage.getItem(TOKEN_KEY)); } catch { return null; }
}
export function token() {
  const t = stored();
  return t && t.exp > Date.now() ? t.token : null;
}
/** True when the user signed in before (even if the token has expired since). */
export const hadSession = () => stored() !== null;

export function signIn() {
  const state = crypto.randomUUID();
  localStorage.setItem(STATE_KEY, state);
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: SCOPES,
    include_granted_scopes: 'true',
    state,
  });
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
}

export function signOut() {
  const t = stored()?.token;
  localStorage.removeItem(TOKEN_KEY);
  if (t) {
    fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'token=' + encodeURIComponent(t),
    }).catch(() => {});
  }
}

async function api(path, { method = 'GET', body } = {}) {
  const t = token();
  if (!t) throw new AuthError('signed_out');
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: 'Bearer ' + t, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) {
    const s = stored();
    if (s) localStorage.setItem(TOKEN_KEY, JSON.stringify({ ...s, exp: 0 }));
    throw new AuthError('expired');
  }
  if (!r.ok) {
    let msg = `HTTP ${r.status}`;
    try { msg = (await r.json()).error.message || msg; } catch {}
    throw new Error(msg);
  }
  return r.status === 204 ? null : r.json();
}

export async function listCalendars() {
  const out = [];
  let pageToken;
  do {
    const q = new URLSearchParams({ maxResults: '250' });
    if (pageToken) q.set('pageToken', pageToken);
    const j = await api('/users/me/calendarList?' + q);
    out.push(...(j.items || []));
    pageToken = j.nextPageToken;
  } while (pageToken);
  return out.map((c) => ({
    id: c.id,
    name: c.summaryOverride || c.summary || c.id,
    color: c.backgroundColor || '#4c7cf3',
    writable: c.accessRole === 'owner' || c.accessRole === 'writer',
    primary: !!c.primary,
    selected: c.selected !== false,
  })).sort((a, b) => (b.primary - a.primary) || a.name.localeCompare(b.name));
}

export function normalize(e, cal) {
  if (!e || e.status === 'cancelled' || !e.start) return null;
  const base = {
    key: `${cal.id}|${e.id}`, id: e.id, calendarId: cal.id,
    title: e.summary || '(No title)', color: EVENT_COLORS[e.colorId] || cal.color,
    link: e.htmlLink || null, writable: cal.writable,
  };
  if (e.start.date) {
    const end = addDaysYMD(e.end?.date || e.start.date, -1);
    return { ...base, allDay: true, start: e.start.date, end: end < e.start.date ? e.start.date : end };
  }
  const s = new Date(e.start.dateTime);
  const en = new Date(e.end?.dateTime || e.start.dateTime);
  const endDay = new Date(Math.max(s.getTime(), en.getTime() - 1));
  return {
    ...base, allDay: false, start: ymd(s), end: ymd(endDay),
    startTime: `${pad(s.getHours())}:${pad(s.getMinutes())}`,
    endTime: `${pad(en.getHours())}:${pad(en.getMinutes())}`,
  };
}

/** All events of `cal` that touch the given calendar year. */
export async function listEvents(cal, year) {
  const out = [];
  let pageToken;
  do {
    const q = new URLSearchParams({
      timeMin: new Date(year, 0, 1).toISOString(),
      timeMax: new Date(year + 1, 0, 1).toISOString(),
      singleEvents: 'true', maxResults: '2500', orderBy: 'startTime',
    });
    if (pageToken) q.set('pageToken', pageToken);
    const j = await api(`/calendars/${encodeURIComponent(cal.id)}/events?` + q);
    for (const e of j.items || []) {
      const n = normalize(e, cal);
      if (n) out.push(n);
    }
    pageToken = j.nextPageToken;
  } while (pageToken);
  return out;
}

export async function createEvent(cal, d) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const body = d.allDay
    ? { summary: d.title, start: { date: d.start }, end: { date: addDaysYMD(d.end, 1) } }
    : {
        summary: d.title,
        start: { dateTime: `${d.start}T${d.startTime}:00`, timeZone: tz },
        end: { dateTime: `${d.end}T${d.endTime}:00`, timeZone: tz },
      };
  const e = await api(`/calendars/${encodeURIComponent(cal.id)}/events`, { method: 'POST', body });
  return normalize(e, cal);
}

export async function deleteEvent(calendarId, eventId) {
  await api(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' });
}
