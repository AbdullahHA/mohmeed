import type { ImageSourcePropType } from 'react-native';
import type { Destination } from '../data/destinations';
import type { Trip } from '../types';
import { foldArabic } from './arabic';
import { tripPhase } from './tripDates';

/** The cover of a trip to a city we have no photo of. */
export const NEUTRAL_COVER = require('../assets/images/trip-cover.jpg') as ImageSourcePropType;

export const MAX_CITY_LENGTH = 40;

/** The city as someone typed it, without stray spaces. */
export function cleanCityName(typed: string): string {
  return typed.replace(/\s+/g, ' ').trim().slice(0, MAX_CITY_LENGTH).trim();
}

const nameKey = (name: string) => foldArabic(name.replace(/\s+/g, ' ').trim());

export const sameCity = (a: string, b: string): boolean => nameKey(a) !== '' && nameKey(a) === nameKey(b);

/** The city in our list a trip goes to. A trip only keeps its city's name, and
 * it can be any city in the world, so none is a normal answer. */
export function findDestinationByName(destinations: Destination[], name: string): Destination | undefined {
  const key = nameKey(name);
  return key ? destinations.find((d) => nameKey(d.name) === key) : undefined;
}

/** The city of the trip going on now, or of the nearest one coming up. */
export function currentTripCity(trips: Trip[], destinations: Destination[]): Destination | undefined {
  const next = trips
    .filter((t) => ['ongoing', 'upcoming'].includes(tripPhase(t)))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  for (const trip of next) {
    const city = findDestinationByName(destinations, trip.destination);
    if (city) return city;
  }
  return undefined;
}
