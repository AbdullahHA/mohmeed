import { daysUntilTrip, parseIsoDate, tripPhase } from './tripDates';
import type { Trip } from '../types';

/** Where someone is with their trips. It decides what Home shows and in which order. */
export type HomePhase = 'none' | 'planning' | 'before' | 'during' | 'after';

export type HomeSection =
  | 'trip'
  | 'after'
  | 'today'
  | 'dates'
  | 'tasks'
  | 'invite'
  | 'actions'
  | 'readyTrips'
  | 'notice'
  | 'sanad'
  | 'quick'
  | 'month'
  | 'feed'
  | 'guides';

/** The whole page, top to bottom. A section with nothing to say shows nothing. */
export const HOME_ORDER: Record<HomePhase, HomeSection[]> = {
  none: ['trip', 'readyTrips', 'notice', 'sanad', 'quick', 'month', 'feed', 'guides'],
  planning: ['trip', 'dates', 'invite', 'notice', 'sanad', 'quick', 'month', 'feed', 'guides'],
  before: ['trip', 'tasks', 'invite', 'actions', 'notice', 'sanad', 'quick', 'feed', 'month', 'guides'],
  during: ['trip', 'today', 'actions', 'notice', 'sanad', 'quick', 'feed', 'month', 'guides'],
  after: ['after', 'notice', 'trip', 'sanad', 'quick', 'feed', 'month', 'guides'],
};

/** This close to the next trip, it comes before the one that just ended. */
const NEXT_TRIP_FIRST_DAYS = 7;

export type HomeTrips = {
  phase: HomePhase;
  /** The one going on, else the next one, else one still without dates. Of two
   * going on, the one that started last. */
  trip: Trip | null;
  /** The others going on at the same time, such as one that ends today. */
  alsoOn: Trip[];
  /** What comes after `trip`. */
  next: Trip | null;
  /** Ended a few days ago. */
  ended: Trip | null;
};

/** `endedDays`: how long a trip that ended still shows. */
export function homeTrips(trips: Trip[], now: Date, endedDays: number, isClosed: (trip: Trip) => boolean): HomeTrips {
  const [ongoing = null, ...alsoOn] = trips
    .filter((t) => tripPhase(t, now) === 'ongoing')
    .sort((a, b) => b.startDate.localeCompare(a.startDate));
  const upcoming = trips.filter((t) => tripPhase(t, now) === 'upcoming').sort((a, b) => a.startDate.localeCompare(b.startDate));
  const undated = trips.find((t) => tripPhase(t, now) === 'undated') ?? null;
  const daysSince = (t: Trip) => (now.getTime() - parseIsoDate(t.endDate)!.getTime()) / 86400000 - 1;
  const ended =
    trips
      .filter((t) => tripPhase(t, now) === 'ended' && daysSince(t) <= endedDays && !isClosed(t))
      .sort((a, b) => b.endDate.localeCompare(a.endDate))[0] ?? null;

  const trip = ongoing ?? upcoming[0] ?? undated;
  const next = (ongoing ? upcoming[0] : upcoming[1]) ?? null;
  const soon = !!upcoming[0] && (daysUntilTrip(upcoming[0], now) ?? 0) <= NEXT_TRIP_FIRST_DAYS;
  const phase = ongoing ? 'during' : ended && !soon ? 'after' : upcoming[0] ? 'before' : undated ? 'planning' : 'none';
  return { phase, trip, alsoOn, next, ended };
}
