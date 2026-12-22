import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Trip } from '../types';

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const GOAL_KEY_PREFIX = 'yalla-nsafer:year-wrapped-goal:';

/** True when today is the same month+day as the given ISO birth date
 * (`profile.birthDate`), regardless of year — a classic "happy birthday"
 * check. Never throws on a malformed/missing date. */
export function isBirthdayToday(birthDate: string | null, today: Date = new Date()): boolean {
  if (!birthDate) return false;
  const birth = new Date(birthDate);
  if (Number.isNaN(birth.getTime())) return false;
  return birth.getMonth() === today.getMonth() && birth.getDate() === today.getDate();
}

export type YearWrappedStats = {
  tripsCount: number;
  destinationNames: string[];
  totalDays: number;
  highlightTrip: Trip | null;
};

/** Trips whose real (non-placeholder) start date falls within the last 12
 * months — same ISO-date guard HomeScreen already uses for
 * `ongoingTrip`/`nextTrip`, so a trip still in flexible/vote mode (no real
 * dates yet, start/endDate === '—') is simply excluded rather than
 * mis-sorted. `highlightTrip` is the longest trip in that window (by real
 * day count); ties keep the first one found. */
export function getYearWrappedStats(trips: Trip[], now: Date = new Date()): YearWrappedStats {
  const yearAgo = new Date(now);
  yearAgo.setFullYear(yearAgo.getFullYear() - 1);

  const recentTrips = trips.filter((t) => {
    if (!ISO_RE.test(t.startDate)) return false;
    const start = new Date(`${t.startDate}T00:00:00`);
    if (Number.isNaN(start.getTime())) return false;
    return start >= yearAgo && start <= now;
  });

  const destinationNames = Array.from(new Set(recentTrips.map((t) => t.destination)));

  let totalDays = 0;
  let highlightTrip: Trip | null = null;
  let longestDays = 0;
  for (const trip of recentTrips) {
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

  return { tripsCount: recentTrips.length, destinationNames, totalDays, highlightTrip };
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
    await AsyncStorage.setItem(goalKey(profileId), note);
  } catch {
    // best-effort — losing this note isn't critical
  }
}
