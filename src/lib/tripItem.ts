import { formatClock, slotForTime } from './itineraryTime';
import { toIsoDate, tripPhase } from './tripDates';
import type { ItinerarySlot, NewItineraryItem, Trip } from '../types';

/** What «أضف لرحلتي» adds. It travels to the new-trip page as it is, so it
 * holds nothing but plain values. */
export type TripItem = {
  title: string;
  placeId: string | null;
  /** Trips to this city are offered first, and a new trip starts with it. */
  cityName?: string;
  isRestaurant?: boolean;
  /** For an event: its first and last day by its own city's clock, and the hour
   * it starts, "16:00", when one was entered. */
  event?: { from: string; to: string; startsAt: string | null };
};

/** The day chosen for it: a date, or a day's number in a trip without dates. */
export type ChosenDay = { itemDate: string | null; dayNumber: number | null };

type Dates = Pick<Trip, 'startDate' | 'endDate'>;

/** Whether the item can go on that day. An event only happens on its own days. */
export const canGoOn = ({ event }: TripItem, isoDay: string): boolean => !event || (event.from <= isoDay && isoDay <= event.to);

/** The first of the event's days inside the trip, today at the earliest while it is on. */
function eventDayIn(trip: Dates, event: NonNullable<TripItem['event']>, now: Date): string | null {
  if (tripPhase(trip, now) === 'undated') return null;
  const first = trip.startDate > event.from ? trip.startDate : event.from;
  const last = trip.endDate < event.to ? trip.endDate : event.to;
  if (first > last) return null;
  const today = toIsoDate(now);
  return first < today && today <= last ? today : first;
}

/** An event with no day in common with the trip. A trip without dates misses nothing yet. */
export const missesTrip = (trip: Dates, { event }: TripItem, now = new Date()): boolean =>
  !!event && tripPhase(trip, now) !== 'undated' && eventDayIn(trip, event, now) === null;

export function suggestedDay(trip: Dates | undefined, item: TripItem, now = new Date()): ChosenDay {
  if (!trip) return { itemDate: null, dayNumber: null };
  if (item.event) return { itemDate: eventDayIn(trip, item.event, now), dayNumber: null };
  return { itemDate: tripPhase(trip, now) === 'ongoing' ? toIsoDate(now) : null, dayNumber: null };
}

/** The event's hour on the chosen day, unless another time was picked for it. */
export function eventTime({ event }: TripItem, day: ChosenDay, slot: ItinerarySlot | null): Date | null {
  return !slot && event?.startsAt && day.itemDate ? new Date(`${day.itemDate}T${event.startsAt}:00`) : null;
}

/** The schedule item it becomes. */
export function scheduleItem(item: TripItem, day: ChosenDay, slot: ItinerarySlot | null): NewItineraryItem {
  const exact = eventTime(item, day, slot);
  return {
    title: item.title,
    ...day,
    time: exact ? formatClock(exact) : null,
    slot: exact ? slotForTime(exact) : slot,
    placeId: item.placeId,
    kind: 'place',
  };
}
