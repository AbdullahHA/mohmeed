import type { ImageSourcePropType } from 'react-native';
import { canonicalCountry, flagForRegion } from '../data/countryFlags';
import type { Destination } from '../data/destinations';
import { fixedColors } from '../theme/colors';
import { foldArabic } from './arabic';
import type { ManualVisitedPlace, VisitedStamp } from '../types';

// How many countries, cities and stamps someone has. The profile, the passport
// and other people's pages all count here, so they can't disagree.

const WORLD_COUNTRIES = 195;
const MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

export type Stamp = {
  id: string;
  name: string;
  /** Under the name: when, for a city of ours, else the country. */
  detail: string;
  timestamp: number;
  color: string;
  image?: ImageSourcePropType;
  flag?: string | null;
  /** A city that has its page in the app. */
  destinationId?: string;
  /** One added by hand, which its owner can delete. */
  manualId?: string;
  /** What finds a city added by hand among ours. */
  cityKey?: string;
};

export type TravelStats = {
  countries: Set<string>;
  countriesCount: number;
  citiesCount: number;
  worldPercent: number;
  stamps: Stamp[];
  /** Newest last, the way the map joins them. */
  destinations: Destination[];
};

export const countryOfPlace = (place: Pick<ManualVisitedPlace, 'kind' | 'name' | 'country'>) =>
  canonicalCountry(place.kind === 'country' ? place.name : place.country);

const shortName = (name: string) => name.split(/[،,]/)[0].trim();
const cityKey = (name: string, country: string | null) => `${foldArabic(shortName(name))}|${country ?? ''}`;

const stampMonth = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${MONTHS[date.getMonth()]} ${String(date.getFullYear()).slice(2)}`;
};

export function buildTravelStats(
  visited: VisitedStamp[],
  manual: ManualVisitedPlace[],
  cityOf: (id: string) => Destination | undefined
): TravelStats {
  const countries = new Set<string>();
  const cities = new Set<string>();
  const stamps: Omit<Stamp, 'color'>[] = [];
  const destinations: Destination[] = [];

  for (const { destinationId, visitedAt } of [...visited].sort((a, b) => a.visitedAt - b.visitedAt)) {
    const destination = cityOf(destinationId);
    if (!destination) continue;
    const country = canonicalCountry(destination.country);
    if (country) countries.add(country);
    cities.add(cityKey(destination.name, country));
    destinations.push(destination);
    stamps.push({
      id: `d-${destination.id}`,
      name: destination.name,
      detail: stampMonth(visitedAt),
      timestamp: visitedAt,
      image: destination.image,
      destinationId: destination.id,
    });
  }
  for (const place of manual) {
    const country = countryOfPlace(place);
    if (country) countries.add(country);
    if (place.kind === 'city') cities.add(cityKey(place.name, country));
    stamps.push({
      id: `m-${place.id}`,
      name: shortName(place.name),
      // Its date is only the day it was added, so it isn't shown.
      detail: place.kind === 'country' ? 'دولة' : country ?? 'مدينة',
      timestamp: place.visitedAt,
      flag: country ? flagForRegion(country) : null,
      manualId: place.id,
      cityKey: place.kind === 'city' ? cityKey(place.name, country) : undefined,
    });
  }

  return {
    countries,
    countriesCount: countries.size,
    citiesCount: cities.size,
    worldPercent: Math.round((countries.size / WORLD_COUNTRIES) * 100),
    stamps: stamps
      .sort((a, b) => b.timestamp - a.timestamp)
      .map((stamp, i) => ({ ...stamp, color: fixedColors.stamps[i % fixedColors.stamps.length] })),
    destinations,
  };
}

/** The page a stamp opens: its city, when it is one of ours. */
export const stampPage = (stamp: Stamp, ours: Destination[]): string | undefined =>
  stamp.destinationId ?? (stamp.cityKey && ours.find((d) => cityKey(d.name, canonicalCountry(d.country)) === stamp.cityKey)?.id);

/** The stamp someone wrote by hand for one of our cities. */
export const cityByHand = (manual: ManualVisitedPlace[], name: string, region: string | null) =>
  manual.find((p) => p.kind === 'city' && cityKey(p.name, countryOfPlace(p)) === cityKey(name, canonicalCountry(region)));

/** Is it in the passport already, whichever way it was written? */
export function alreadyVisited(stats: TravelStats, manual: ManualVisitedPlace[], kind: 'country' | 'city', name: string, region: string | null): boolean {
  if (kind === 'country') {
    const country = canonicalCountry(name);
    return manual.some((p) => p.kind === 'country' && canonicalCountry(p.name) === country);
  }
  const key = cityKey(name, canonicalCountry(region));
  return (
    cityByHand(manual, name, region) !== undefined ||
    stats.destinations.some((d) => cityKey(d.name, canonicalCountry(d.country)) === key)
  );
}
