import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { parseIsoDate, toIsoDate } from './tripDates';

// Saudi school holidays, kept in the dashboard from the ministry's calendar.

export type SchoolHoliday = {
  id: string;
  name: string;
  startsOn: string;
  /** Null when the end isn't announced, like the summer. */
  endsOn: string | null;
};

const COPY_KEY = 'yalla-nsafer:school-holidays';
/** How long one without an end is taken to be, to tell whether a trip is in it. */
const OPEN_END_DAYS = 60;

/** The last ones this phone got. The same for everyone, so not kept per account. */
export async function savedSchoolHolidays(): Promise<SchoolHoliday[]> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(COPY_KEY)) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/** Null when they didn't arrive. A database without migration 0095 has none. */
export async function loadSchoolHolidays(): Promise<SchoolHoliday[] | null> {
  // Staff would also get the ones turned off.
  const { data, error } = await supabase
    .from('school_holidays')
    .select('id,name,starts_on,ends_on')
    .eq('enabled', true)
    .order('starts_on');
  if (error) return null;
  const holidays = data.map((row): SchoolHoliday => ({ id: row.id, name: row.name, startsOn: row.starts_on, endsOn: row.ends_on }));
  AsyncStorage.setItem(COPY_KEY, JSON.stringify(holidays)).catch(() => {});
  return holidays;
}

/** The next holiday that hasn't started, unless there is a trip in it already. */
export function comingHoliday(
  holidays: SchoolHoliday[],
  trips: { startDate: string; endDate: string }[],
  today: string
): SchoolHoliday | null {
  const next = holidays.filter((h) => h.startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  if (!next) return null;
  const last = next.endsOn ?? lastDay(next.startsOn);
  const hasTrip = trips.some(
    (t) => parseIsoDate(t.startDate) && t.startDate <= last && (parseIsoDate(t.endDate) ? t.endDate : t.startDate) >= next.startsOn
  );
  return hasTrip ? null : next;
}

function lastDay(startsOn: string): string {
  const day = parseIsoDate(startsOn)!;
  day.setDate(day.getDate() + OPEN_END_DAYS);
  return toIsoDate(day);
}
