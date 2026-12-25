const DAY_MS = 86_400_000;
// Riyadh is UTC+3 all year.
const RIYADH_OFFSET_MS = 3 * 3_600_000;

/** The calendar day in Riyadh, as YYYY-MM-DD. */
export function riyadhDay(time: string | number): string {
  return new Date(new Date(time).getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
}

export function lastNDays(n: number): string[] {
  const now = Date.now();
  return Array.from({ length: n }, (_, i) => riyadhDay(now - (n - 1 - i) * DAY_MS));
}

/** The moment the first of the last `n` Riyadh days began. */
export function startOfLastNDays(n: number): Date {
  return new Date(`${lastNDays(n)[0]}T00:00:00+03:00`);
}

export function bucketByDay(timestamps: string[], days: string[]): { date: string; value: number }[] {
  const counts: Record<string, number> = {};
  for (const day of days) counts[day] = 0;
  for (const ts of timestamps) {
    const day = riyadhDay(ts);
    if (day in counts) counts[day] += 1;
  }
  return days.map((date) => ({ date, value: counts[date] }));
}
