// The cards at the top of the app's Home. The app keeps the same keys and
// occasion dates in src/lib/homeCards.ts and src/lib/occasions.ts: change both together.

export type HomeCardKey =
  | 'new-year'
  | 'ramadan'
  | 'eid-fitr'
  | 'eid-adha'
  | 'founding-day'
  | 'national-day'
  | 'year-wrapped'
  | 'birthday'
  | 'trip-return';

export type HomeCard = {
  key: HomeCardKey;
  enabled: boolean;
  lead_days: number;
  lasts_days: number;
  hide_days: number | null;
};

export const MAX_LEAD_DAYS = 60;
export const MAX_LASTS_DAYS = 31;

const RAMADAN = ['2027-02-08', '2028-01-28', '2029-01-16', '2030-01-05', '2030-12-26', '2031-12-16', '2032-12-04', '2033-11-23', '2034-11-12', '2035-11-01'];
const EID_FITR = ['2027-03-09', '2028-02-26', '2029-02-14', '2030-02-04', '2031-01-24', '2032-01-14', '2033-01-03', '2033-12-23', '2034-12-12', '2035-12-01'];
const EID_ADHA = ['2027-05-16', '2028-05-05', '2029-04-24', '2030-04-13', '2031-04-02', '2032-03-22', '2033-03-12', '2034-03-01', '2035-02-19'];

const everyYear = (monthDay: string) => (year: number) => [`${year}-${monthDay}`];

export const CARDS: { key: HomeCardKey; title: string; desc: string; starts?: (year: number) => string[] }[] = [
  { key: 'new-year', title: 'السنة الجديدة', desc: '«ترقبوا السنة الجديدة» مع العد التنازلي', starts: everyYear('01-01') },
  { key: 'year-wrapped', title: 'سنتك في السفر', desc: 'ملخص رحلات السنة، يطلع للي سافر فيها بس', starts: everyYear('01-01') },
  { key: 'ramadan', title: 'رمضان', desc: '«رمضان قرّب» مع العد التنازلي', starts: () => RAMADAN },
  { key: 'founding-day', title: 'يوم التأسيس', desc: 'العد التنازلي ليوم 22 فبراير', starts: everyYear('02-22') },
  { key: 'eid-fitr', title: 'عيد الفطر', desc: '«عيد الفطر قرّب» مع العد التنازلي', starts: () => EID_FITR },
  { key: 'eid-adha', title: 'عيد الأضحى', desc: '«عيد الأضحى قرّب» مع العد التنازلي', starts: () => EID_ADHA },
  { key: 'national-day', title: 'اليوم الوطني', desc: 'العد التنازلي ليوم 23 سبتمبر', starts: everyYear('09-23') },
  { key: 'birthday', title: 'عيد ميلاد المستخدم', desc: 'يطلع له في يوم ميلاده بس' },
  { key: 'trip-return', title: 'كيف كانت رحلتك؟', desc: 'يطلع بعد ما تخلص رحلته' },
];

export const HIDE_CHOICES: { value: number | null; label: string }[] = [
  { value: 0, label: 'أول ما يفتح التطبيق من جديد' },
  { value: 1, label: 'اليوم اللي بعده' },
  { value: 3, label: 'بعد 3 أيام' },
  { value: 7, label: 'بعد أسبوع' },
  { value: null, label: 'ما ترجع' },
];

/** `days` after `iso`, as YYYY-MM-DD. */
export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 86400000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
}

/** The first and last day of the card's current or next showing. */
export function nextShowing(
  starts: (year: number) => string[],
  card: Pick<HomeCard, 'lead_days' | 'lasts_days'>,
  today: string
): { start: string; from: string; to: string } | null {
  const year = Number(today.slice(0, 4));
  const start = [...new Set([year, year + 1].flatMap(starts))].sort().find((iso) => addDays(iso, card.lasts_days - 1) >= today);
  return start ? { start, from: addDays(start, -card.lead_days), to: addDays(start, card.lasts_days - 1) } : null;
}
