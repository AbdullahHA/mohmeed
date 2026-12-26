import { supabase } from './supabase';
import { toIsoDate } from './tripDates';

export type EventRow = {
  id: string;
  name: string;
  city: string;
  category: string;
  starts_at: string;
  ends_at: string;
  official_url: string | null;
  audience: 'public' | 'internal' | 'kids' | 'women_only';
  notify_interested: boolean;
  place_id: string | null;
  // From 0085_event_photo_and_price.sql. Missing until that file is run, which
  // is why the queries ask for every column instead of naming these.
  image_url?: string | null;
  price_from?: number | null;
};

/** Events that haven't ended, soonest first. */
export async function loadUpcomingEvents(): Promise<EventRow[]> {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    // Staff accounts can read these two as well.
    .eq('is_draft', false)
    .neq('audience', 'internal')
    .gte('ends_at', new Date().toISOString())
    .order('starts_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as EventRow[];
}

const LOCALE = 'ar-SA-u-ca-gregory-nu-latn';
const DAY_MS = 24 * 3600 * 1000;

/** One evening, even when it ends after midnight. */
function isOneDay(startsAt: string, endsAt: string, timeZone?: string): boolean {
  const day = (iso: string) => new Date(iso).toLocaleDateString(LOCALE, { timeZone });
  return day(startsAt) === day(endsAt) || Date.parse(endsAt) - Date.parse(startsAt) < DAY_MS / 2;
}

/** "4 العصر", "8:30 الليل" */
function clock(iso: string, timeZone?: string): { time: string; part: string } {
  const [hour, minute] = new Date(iso)
    .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone })
    .split(':')
    .map(Number);
  const part =
    hour < 4 || hour >= 19 ? 'الليل' : hour < 12 ? 'الصباح' : hour < 15 ? 'الظهر' : hour < 18 ? 'العصر' : 'المغرب';
  return { time: `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''}`, part };
}

/** "4 العصر إلى 11 الليل", or "تبدأ 4 العصر" for one that goes on for days.
 * Null when only its days were entered. */
export function eventHours(startsAt: string, endsAt: string, timeZone?: string): string | null {
  const from = clock(startsAt, timeZone);
  const to = clock(endsAt, timeZone);
  if (from.time === '12' && from.part === 'الليل') return null;
  if (!isOneDay(startsAt, endsAt, timeZone)) return `تبدأ ${from.time} ${from.part}`;
  if (startsAt === endsAt) return `${from.time} ${from.part}`;
  return from.part === to.part ? `${from.time} إلى ${to.time} ${to.part}` : `${from.time} ${from.part} إلى ${to.time} ${to.part}`;
}

/** "الأحد 3 يناير", or "الأحد 3 يناير إلى الخميس 7 يناير" */
export function eventDays(startsAt: string, endsAt: string, timeZone?: string): string {
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', timeZone }).replace('،', '');
  return isOneDay(startsAt, endsAt, timeZone) ? day(startsAt) : `${day(startsAt)} إلى ${day(endsAt)}`;
}

/** A moment as its city's clock shows it. */
function localTime(iso: string, timeZone?: string): Date {
  return new Date(new Date(iso).toLocaleString('sv-SE', { timeZone }).replace(' ', 'T'));
}

/** For a line in a list: "الأحد 3 يناير، 4 العصر", "25 ديسمبر إلى 3 يناير", or
 * "حتى 3 يناير" once it has started. */
export function eventDates(startsAt: string, endsAt: string, timeZone?: string): string {
  if (isOneDay(startsAt, endsAt, timeZone)) {
    const { time, part } = clock(startsAt, timeZone);
    const day = eventDays(startsAt, endsAt, timeZone);
    return eventHours(startsAt, endsAt, timeZone) ? `${day}، ${time} ${part}` : day;
  }
  const day = (iso: string) => new Date(iso).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', timeZone });
  return Date.parse(startsAt) < Date.now() ? `حتى ${day(endsAt)}` : `${day(startsAt)} إلى ${day(endsAt)}`;
}

/** The price the team entered, or null when they left it empty. */
export function eventPrice(from: number | null | undefined): string | null {
  if (from === null || from === undefined) return null;
  return Number(from) === 0 ? 'مجاني' : `من ${Number(from)} ريال`;
}

/** Its first and last day and the hour it starts, by its city's clock, for a trip's schedule. */
export function eventForTrip(startsAt: string, endsAt: string, timeZone?: string): { from: string; to: string; startsAt: string | null } {
  const start = localTime(startsAt, timeZone);
  const from = toIsoDate(start);
  return {
    from,
    to: isOneDay(startsAt, endsAt, timeZone) ? from : toIsoDate(localTime(endsAt, timeZone)),
    startsAt: eventHours(startsAt, endsAt, timeZone) ? start.toTimeString().slice(0, 5) : null,
  };
}
