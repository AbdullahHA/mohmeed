const MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/** `trips.start_date`/`end_date` are stored as ISO `YYYY-MM-DD`, or the
 * placeholder `'—'` for a trip with no dates yet. Non-ISO values are
 * returned as-is instead of being mangled. */
export function formatTripDate(isoDate: string): string {
  if (!ISO_RE.test(isoDate)) return isoDate;
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return `${d.getDate()} ${MONTHS_AR[d.getMonth()]}`;
}

/** Just the month name, for prompts like "قائمة تجهيز لشهر نوفمبر". */
export function formatTripMonth(isoDate: string): string | null {
  if (!ISO_RE.test(isoDate)) return null;
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return MONTHS_AR[d.getMonth()];
}

/** The year is written only when the days aren't in this one. */
export function formatTripDateRange(startIso: string, endIso: string, now = new Date()): string {
  if (!ISO_RE.test(startIso) || !ISO_RE.test(endIso)) return `${startIso} – ${endIso}`;
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return `${startIso} – ${endIso}`;
  const thisYear = start.getFullYear() === now.getFullYear() && end.getFullYear() === now.getFullYear();
  const year = thisYear ? '' : ` ${end.getFullYear()}`;
  if (startIso === endIso) return `${formatTripDate(startIso)}${year}`;
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()} – ${end.getDate()} ${MONTHS_AR[start.getMonth()]}${year}`;
  }
  return `${formatTripDate(startIso)} – ${formatTripDate(endIso)}${year}`;
}

/** The calendar day a Date falls on for the person holding the phone.
 * `toISOString()` gives the UTC day, which is the day before for a date
 * picked in Riyadh. */
export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Local midnight of an ISO day, or null for the no-dates placeholder. */
export function parseIsoDate(isoDate: string | null | undefined): Date | null {
  if (!isoDate || !ISO_RE.test(isoDate)) return null;
  const d = new Date(`${isoDate}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** The ISO day `days` after another one. */
export function dateAfter(isoDate: string, days: number): string {
  const d = parseIsoDate(isoDate);
  return d ? toIsoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days)) : isoDate;
}

export function weekdayOf(isoDate: string): string {
  return WEEKDAYS_AR[parseIsoDate(isoDate)?.getDay() ?? 0];
}

/** The written day of a schedule item. Its date says which day it is; without
 * dates it's the day's number in the plan. */
export function itemDayName(itemDate: string | null, dayNumber?: number | null): string {
  if (itemDate) return weekdayOf(itemDate);
  return dayNumber ? `اليوم ${dayNumber}` : 'غير محدد';
}

/** How many days a plan covers, from the days its items are on. 0 when none has a day. */
export function planLength(items: { dayNumber?: number | null }[]): number {
  return items.reduce((last, item) => Math.max(last, item.dayNumber ?? 0), 0);
}

/** Whole days from one ISO day to another; negative when the second is earlier. */
export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86400000);
}

/** A schedule item's day, moved. The written day follows the date only when it
 * was that date's name. Same rule as shift_trip_schedule in 0093. */
export function moveItemDay<T extends { itemDate: string | null; day: string }>(item: T, days: number): T {
  const from = parseIsoDate(item.itemDate);
  if (!from) return item;
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  const itemDate = toIsoDate(to);
  let day = item.day;
  if (day === item.itemDate) day = itemDate;
  else if (day === WEEKDAYS_AR[from.getDay()]) day = WEEKDAYS_AR[to.getDay()];
  return { ...item, itemDate, day };
}

export type TripPhase = 'undated' | 'upcoming' | 'ongoing' | 'ended';

type Dated = { startDate: string; endDate: string };

/** Whole calendar days until the trip starts; 0 today, negative after. */
export function daysUntilTrip(trip: Dated, now = new Date()): number | null {
  const start = parseIsoDate(trip.startDate);
  if (!start) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((start.getTime() - today.getTime()) / 86400000);
}

export function tripPhase(trip: Dated, now = new Date()): TripPhase {
  if (!parseIsoDate(trip.startDate) || !parseIsoDate(trip.endDate)) return 'undated';
  const today = toIsoDate(now);
  if (today < trip.startDate) return 'upcoming';
  return today > trip.endDate ? 'ended' : 'ongoing';
}

/** The one going on now, then the nearest, and those without dates last. */
export function sortTrips<T extends Dated>(trips: T[]): T[] {
  const order: Record<TripPhase, number> = { ongoing: 0, upcoming: 1, undated: 2, ended: 3 };
  return [...trips].sort((a, b) => {
    const [first, second] = [tripPhase(a), tripPhase(b)];
    if (first !== second) return order[first] - order[second];
    if (first === 'undated') return 0;
    return first === 'ended' ? b.endDate.localeCompare(a.endDate) : a.startDate.localeCompare(b.startDate);
  });
}

/** يوم واحد، يومين، 3 أيام، 11 يوم */
export function countDays(n: number): string {
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومين';
  return `${n} ${n >= 3 && n <= 10 ? 'أيام' : 'يوم'}`;
}

/** The badge shown on a trip, or null when it has no dates. */
export function tripCountdownLabel(trip: Dated, now = new Date()): string | null {
  const phase = tripPhase(trip, now);
  if (phase === 'undated') return null;
  if (phase === 'ended') return 'انتهت';
  const days = daysUntilTrip(trip, now) ?? 0;
  if (phase === 'ongoing') return trip.startDate === trip.endDate ? 'اليوم' : `اليوم ${1 - days} من ${daysBetween(trip.startDate, trip.endDate) + 1}`;
  return days === 1 ? 'بكرة' : `بعد ${countDays(days)}`;
}
