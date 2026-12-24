// Shared by the two pages people open from a link: index.html and trip.html.
const API = import.meta.env.VITE_SUPABASE_URL + '/rest/v1/';
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isAndroid = /Android/i.test(navigator.userAgent);
export const INVITE_CODE = /^[A-Za-z0-9]{4,20}$/;

export const $ = (id) => document.getElementById(id);

/** An element holding one value from the server, as text and never as markup. */
export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** A name in any language, without upsetting the direction of the words around it. */
export const isolated = (value) => el('bdi', '', value);

/** Rows of a public table, or an empty list when they can't be read. */
export const read = (path) => fetch(API + path, { headers: { apikey: KEY } }).then((r) => (r.ok ? r.json() : []));

/** Calls a database function. `error` is null, 'offline', or the database's own word for what went wrong. */
export async function call(name, args, timeout = 15000) {
  try {
    const response = await fetch(`${API}rpc/${name}`, {
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout?.(timeout),
    });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    return response.ok ? { data, error: null } : { data: null, error: data?.message ?? 'failed' };
  } catch {
    return { data: null, error: 'offline' };
  }
}

/** Midnight UTC of a day like 2026-12-23, or null for a trip with no dates ("—"). */
export function dayOf(text) {
  const date = new Date(/^\d{4}-\d{2}-\d{2}/.test(text || '') ? text.slice(0, 10) : NaN);
  return isNaN(date) ? null : date;
}

export const formatDay = (date, options) =>
  date.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', timeZone: 'UTC', ...options });

/** Same as the app (src/lib/tripDates.ts): "23 – 27 ديسمبر", and '' for a trip with no dates. */
export function tripDates(start, end) {
  const [from, to] = [dayOf(start), dayOf(end)];
  if (!from) return '';
  const full = { month: 'long', ...(from.getUTCFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) };
  if (!to || to <= from) return formatDay(from, full);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return formatDay(from, sameMonth ? {} : { month: 'long' }) + ' – ' + formatDay(to, full);
}

/** عضو واحد، عضوين، 4 أعضاء، 11 عضو. '' when there is no number. */
export function countOf(n, one, two, few, many) {
  if (!Number.isInteger(n) || n < 1) return '';
  if (n < 3) return n === 1 ? one : two;
  return n + ' ' + (n % 100 >= 3 && n % 100 <= 10 ? few : many);
}
