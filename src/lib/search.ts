import { PLACE_TYPE_LABELS, type Place } from '../data/places';
import type { Destination } from '../data/destinations';
import { foldArabic } from './arabic';
import { supabase } from './supabase';

/** A text as the words it's compared by. NFD takes the hamza off "ئ" and the
 * accent off "é", so both are dropped like any other mark. */
function searchWords(text: string): string[] {
  return foldArabic(text.normalize('NFD'))
    .replace(/[\u0300-\u036fء]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** "الحجر", "بالحجر" and "للحجر" are all looked up as "حجر". */
const withoutArticle = (word: string) => word.replace(/^(?:ال|بال|لل)(?=..)/, '');

/** Whether every word typed starts a word in one of the texts. Nothing typed matches everything. */
export function matchesSearch(query: string, ...texts: string[]): boolean {
  const words = texts.flatMap(searchWords);
  return searchWords(query).every((typed) =>
    words.some((word) => word.startsWith(typed) || withoutArticle(word).startsWith(withoutArticle(typed)))
  );
}

/** Cities by name or country, and places by name, kind or city. A place whose
 * own name matches comes first, and descriptions are read only when nothing else did. */
export function searchContent(query: string, destinations: Destination[], places: Place[]): { cities: Destination[]; places: Place[] } {
  if (searchWords(query).length === 0) return { cities: [], places: [] };
  const cityName = new Map(destinations.map((d) => [d.id, d.name]));
  const byName: Place[] = [];
  const byAbout: Place[] = [];
  for (const place of places) {
    if (matchesSearch(query, place.name)) byName.push(place);
    else if (matchesSearch(query, place.name, PLACE_TYPE_LABELS[place.type], cityName.get(place.destinationId) ?? '')) byAbout.push(place);
  }
  const cities = destinations.filter((d) => matchesSearch(query, d.name, d.country));
  const found = [...byName, ...byAbout];
  return {
    cities,
    places: found.length + cities.length > 0 ? found : places.filter((p) => matchesSearch(query, p.description)),
  };
}

const logged = new Set<string>();

/** A finished search the app had nothing for. Only the words are sent, once each time the app is open. */
export function logMissedSearch(query: string): void {
  const words = searchWords(query).join(' ');
  if (words.length < 2 || logged.has(words)) return;
  logged.add(words);
  supabase.rpc('log_missed_search', { _words: query.trim() }).then(
    () => {},
    () => {}
  );
}
