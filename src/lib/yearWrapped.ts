import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveForAccount } from './accountData';
import type { HomeCardSetting } from './homeCards';
import { daysBetween } from './occasions';
import { parseIsoDate } from './tripDates';
import type { Trip } from '../types';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const GOAL_KEY_PREFIX = 'yalla-nsafer:year-wrapped-goal:';

/** True when today is the same month+day as the given ISO birth date
 * (`profile.birthDate`), regardless of year — a classic "happy birthday"
 * check. Never throws on a malformed/missing date. */
export function isBirthdayToday(birthDate: string | null, today: Date = new Date()): boolean {
  const birth = parseIsoDate(birthDate);
  if (!birth) return false;
  return birth.getMonth() === today.getMonth() && birth.getDate() === today.getDate();
}

export type YearWrappedStats = {
  /** The calendar year the summary is about. */
  year: number;
  tripsCount: number;
  /** Where the trips went, the most visited first. */
  destinations: { name: string; trips: number }[];
  totalDays: number;
  highlightTrip: Trip | null;
};

/** January still looks back at the year that just ended. */
export function wrappedYear(now: Date = new Date()): number {
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

/** Around New Year, when Home invites people to see their year. */
export function isWrappedSeason(now: Date, { leadDays, lastsDays }: HomeCardSetting): boolean {
  const newYear = new Date(now.getMonth() === 0 ? now.getFullYear() : now.getFullYear() + 1, 0, 1);
  const days = daysBetween(now, newYear);
  return days <= leadDays && days > -lastsDays;
}

/** Trips that started in the year and aren't still ahead. One without dates
 * yet (start/endDate === '—') isn't counted. `highlightTrip` is the longest;
 * ties keep the first one found. */
export function getYearWrappedStats(trips: Trip[], now: Date = new Date()): YearWrappedStats {
  const year = wrappedYear(now);
  const yearTrips = trips.filter((t) => {
    if (!ISO_RE.test(t.startDate) || !t.startDate.startsWith(`${year}-`)) return false;
    const start = new Date(`${t.startDate}T00:00:00`);
    return !Number.isNaN(start.getTime()) && start <= now;
  });

  const visits = new Map<string, number>();
  for (const trip of yearTrips) visits.set(trip.destination, (visits.get(trip.destination) ?? 0) + 1);
  const destinations = [...visits].map(([name, count]) => ({ name, trips: count })).sort((a, b) => b.trips - a.trips);

  let totalDays = 0;
  let highlightTrip: Trip | null = null;
  let longestDays = 0;
  for (const trip of yearTrips) {
    if (!ISO_RE.test(trip.endDate)) continue;
    const start = new Date(`${trip.startDate}T00:00:00`);
    const end = new Date(`${trip.endDate}T00:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) continue;
    const days = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    totalDays += days;
    if (days > longestDays) {
      longestDays = days;
      highlightTrip = trip;
    }
  }

  return { year, tripsCount: yearTrips.length, destinations, totalDays, highlightTrip };
}

function goalKey(profileId: string) {
  return `${GOAL_KEY_PREFIX}${profileId}`;
}

/** Free-text "next year's travel goal" note — AsyncStorage-only (no backend
 * migration tonight, per tonight's scope), same lightweight per-device-note
 * pattern used elsewhere in the app. Best-effort: a storage failure just
 * means the note doesn't persist, never a thrown error the screen has to
 * handle. */
export async function getTravelGoalNote(profileId: string): Promise<string> {
  try {
    const raw = await AsyncStorage.getItem(goalKey(profileId));
    return raw ?? '';
  } catch {
    return '';
  }
}

export async function saveTravelGoalNote(profileId: string, note: string): Promise<void> {
  try {
    await saveForAccount(profileId, goalKey(profileId), note);
  } catch {
    // best-effort — losing this note isn't critical
  }
}
