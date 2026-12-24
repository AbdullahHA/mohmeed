import { useMemo } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import type { Destination } from '../data/destinations';
import type { PlaceType } from '../data/places';
import { findDestinationByName } from '../lib/tripDestination';

export type SavedItem = {
  key: string;
  kind: 'city' | 'place';
  title: string;
  /** Null for a city typed by hand, which the app has no page for. */
  image: ImageSourcePropType | null;
  subtitle: string;
  placeType?: PlaceType;
  destinationId?: string;
  placeId?: string;
  remove: () => void;
};

/** The heart of a city. One typed by hand under the same name counts as saved. */
export function useSavedCities() {
  const { favoriteDestinationIds, toggleFavoriteDestination, wishlist, removeWishlistItem } = useAppState();
  const wishesFor = (city: Destination) => wishlist.filter((wish) => findDestinationByName([city], wish.name));
  const isSaved = (city: Destination) => favoriteDestinationIds.includes(city.id) || wishesFor(city).length > 0;
  const toggle = (city: Destination) => {
    const wishes = wishesFor(city);
    if (favoriteDestinationIds.includes(city.id) || wishes.length === 0) toggleFavoriteDestination(city.id);
    wishes.forEach((wish) => removeWishlistItem(wish.id));
  };
  return { isSaved, toggle };
}

/** Everything a heart was put on. Cities and places are saved in different
 * lists, from the days they had different names, and this is one list of them. */
export default function useSavedItems(): SavedItem[] {
  const {
    recommendedPlaceIds,
    toggleRecommended,
    favoriteDestinationIds,
    toggleFavoriteDestination,
    wishlist,
    removeWishlistItem,
  } = useAppState();
  const { allDestinations, allPlaces, cityOf } = useContent();

  const cities = useMemo(() => {
    const byId = new Map<string, { favorite: boolean; wishIds: string[] }>();
    for (const id of favoriteDestinationIds) if (cityOf(id)) byId.set(id, { favorite: true, wishIds: [] });
    const typed: { id: string; name: string }[] = [];
    for (const wish of wishlist) {
      const city = findDestinationByName(allDestinations, wish.name);
      if (!city) {
        typed.push(wish);
        continue;
      }
      const known = byId.get(city.id) ?? { favorite: false, wishIds: [] };
      known.wishIds.push(wish.id);
      byId.set(city.id, known);
    }
    return { known: [...byId], typed };
  }, [favoriteDestinationIds, wishlist, allDestinations, cityOf]);

  const places = useMemo(() => {
    const byId = new Map(allPlaces.map((p) => [p.id, p]));
    return recommendedPlaceIds.flatMap((id) => byId.get(id) ?? []);
  }, [allPlaces, recommendedPlaceIds]);

  return [
    ...cities.known.flatMap(([id, { favorite, wishIds }]): SavedItem[] => {
      const city = cityOf(id);
      if (!city) return [];
      return [
        {
          key: `city-${id}`,
          kind: 'city',
          title: city.name,
          subtitle: 'مدينة',
          image: city.image,
          destinationId: id,
          remove: () => {
            if (favorite) toggleFavoriteDestination(id);
            wishIds.forEach((wishId) => removeWishlistItem(wishId));
          },
        },
      ];
    }),
    ...cities.typed.map((wish): SavedItem => ({
      key: `typed-${wish.id}`,
      kind: 'city',
      title: wish.name,
      subtitle: 'كتبتها بنفسك',
      image: null,
      remove: () => removeWishlistItem(wish.id),
    })),
    ...places.map((place): SavedItem => {
      const city = cityOf(place.destinationId)?.name;
      return {
        key: `place-${place.id}`,
        kind: 'place',
        title: place.name,
        subtitle: city ? `مكان في ${city}` : 'مكان',
        image: place.image,
        placeType: place.type,
        placeId: place.id,
        remove: () => toggleRecommended(place.id),
      };
    }),
  ];
}
