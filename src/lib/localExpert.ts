import type { Destination } from '../data/destinations';

const RATINGS = 10;
const POSTS = 3;

/** «خبير محلي»: the city someone rated ten places in, or posted about three times. */
export function localExpertCity(
  ratedPlaceIds: string[],
  posts: { destinationId: string | null }[],
  places: { id: string; destinationId: string }[],
  cityOf: (id: string) => Destination | undefined
): string | null {
  const score = new Map<string, number>();
  const add = (cityId: string | null | undefined, part: number) => {
    if (cityId) score.set(cityId, (score.get(cityId) ?? 0) + part);
  };
  const rated = new Set(ratedPlaceIds);
  const ratings = new Map<string, number>();
  for (const place of places) if (rated.has(place.id)) ratings.set(place.destinationId, (ratings.get(place.destinationId) ?? 0) + 1);
  for (const [cityId, count] of ratings) if (count >= RATINGS) add(cityId, count / RATINGS);
  const written = new Map<string, number>();
  for (const post of posts) if (post.destinationId) written.set(post.destinationId, (written.get(post.destinationId) ?? 0) + 1);
  for (const [cityId, count] of written) if (count >= POSTS) add(cityId, count / POSTS);
  const best = [...score].sort((a, b) => b[1] - a[1])[0];
  return best ? cityOf(best[0])?.name ?? null : null;
}
