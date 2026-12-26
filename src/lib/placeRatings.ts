import type { Place } from '../data/places';
import { supabase } from './supabase';

// `places.rating` holds three kinds of numbers: Google's, on the places a
// Google search added (their id starts with "g-"), ones the team typed, and
// 4.5 as a filler. Only Google's is somebody's rating. What people here gave is
// in `place_quick_ratings`, one row each.

export type PeopleRating = { average: number; count: number };

/** Versions before 1.0.2 saved 4.5 for a Google place without a rating, and the
 * row doesn't say which ones those are. */
const FILLER = 4.5;

/** The Google rating in a row of `places`, or 0 when the number isn't Google's. */
export function googleRating(id: string, stored: unknown): number {
  const rating = Number(stored);
  return id.startsWith('g-') && rating > 0 && rating <= 5 && rating !== FILLER ? rating : 0;
}

export function averageOf(stars: number[]): PeopleRating | undefined {
  return stars.length > 0 ? { average: stars.reduce((sum, n) => sum + n, 0) / stars.length, count: stars.length } : undefined;
}

/** The place with what people here gave it. Google's stays when nobody did. */
export function withPeopleRating(place: Place, people: PeopleRating | undefined): Place {
  return people ? { ...place, rating: people.average, ratingCount: people.count } : place;
}

/** "4.5 (2)", or "4.6 من Google". Null when there is no rating to show. */
export function ratingText(place: Pick<Place, 'rating' | 'ratingCount'>): string | null {
  if (!(place.rating > 0)) return null;
  const stars = place.rating.toFixed(1);
  return place.ratingCount ? `${stars} (${place.ratingCount.toLocaleString('en-US')})` : `${stars} من Google`;
}

const PAGE = 1000;
const MAX_PAGES = 20;

/** By place id. Visitors without an account can't read them and get none. Null when it didn't load. */
export async function loadPeopleRatings(): Promise<Map<string, PeopleRating> | null> {
  const stars = new Map<string, number[]>();
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await supabase
      .from('place_quick_ratings')
      .select('place_id,stars')
      .eq('hidden', false)
      .order('id')
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) return null;
    for (const row of data) stars.set(row.place_id, [...(stars.get(row.place_id) ?? []), row.stars]);
    if (data.length < PAGE) break;
  }
  return new Map([...stars].map(([id, list]) => [id, averageOf(list)!]));
}
