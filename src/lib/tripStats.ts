import { haversineDistanceKm } from './geo';
import { tripDateRange } from '../components/DayPicker';
import type { Place } from '../data/places';
import type { ItineraryItem, Trip } from '../types';

export type TripStats = {
  /** 0 when the trip has no dates. */
  dayCount: number;
  /** Everything on the schedule but flights and stays, written by hand or not. */
  activityCount: number;
  /** In itinerary order, no repeats. */
  placeNames: string[];
  /** Straight-line distance between each day's places, in itinerary order. */
  km: number;
};

export function getTripStats(trip: Trip, places: Place[]): TripStats {
  const items = trip.itinerary.filter((i) => i.kind === 'place' && i.placeId);
  const placeOf = new Map(places.map((p) => [p.id, p]));

  const nameById = new Map<string, string>();
  const byDay = new Map<string, ItineraryItem[]>();
  for (const item of items) {
    if (!nameById.has(item.placeId!)) nameById.set(item.placeId!, placeOf.get(item.placeId!)?.name ?? item.title);
    const day = item.itemDate ?? 'undated';
    byDay.set(day, [...(byDay.get(day) ?? []), item]);
  }

  let km = 0;
  for (const dayItems of byDay.values()) {
    for (let i = 1; i < dayItems.length; i++) {
      const from = placeOf.get(dayItems[i - 1].placeId!);
      const to = placeOf.get(dayItems[i].placeId!);
      if (from && to) km += haversineDistanceKm(from.coordinate, to.coordinate);
    }
  }

  return {
    dayCount: tripDateRange(trip.startDate, trip.endDate).length,
    activityCount: trip.itinerary.filter((i) => i.kind !== 'flight' && i.kind !== 'stay').length,
    placeNames: [...nameById.values()],
    km,
  };
}
