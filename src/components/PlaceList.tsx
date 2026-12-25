import React, { useState } from 'react';
import { View } from 'react-native';
import PlaceRow from './PlaceRow';
import PlaceTile from './PlaceTile';
import { isPhotoMissing } from './PlaceImage';
import { useFriendRatings } from '../hooks/useFriendRatings';
import type { Place } from '../data/places';

type Props = {
  places: Place[];
  /** After the kind of place: how far it is, or its city. */
  whereOf?: (place: Place) => string | null | undefined;
  /** The first one gets a large photo, when it has one. */
  largeFirst?: boolean;
  /** For a list someone put in order by hand. Otherwise the best rated come
   * first, and those with a photo before those without. */
  keepOrder?: boolean;
  limit?: number;
};

export default function PlaceList({ places, whereOf, largeFirst, keepOrder, limit }: Props) {
  const friends = useFriendRatings();
  const [brokenPhotos, setBrokenPhotos] = useState<string[]>([]);
  const hasPhoto = (place: Place) => !brokenPhotos.includes(place.id) && !isPhotoMissing(place.image);
  const ordered = keepOrder
    ? places
    : [...places].sort((a, b) => Number(hasPhoto(b)) - Number(hasPhoto(a)) || b.rating - a.rating);

  return (
    <View>
      {ordered.slice(0, limit).map((place, index) => {
        const Look = largeFirst && index === 0 && hasPhoto(place) ? PlaceTile : PlaceRow;
        return (
          <Look
            key={place.id}
            place={place}
            where={whereOf?.(place)}
            friends={friends[place.id]}
            onPhotoFail={() => setBrokenPhotos((ids) => (ids.includes(place.id) ? ids : [...ids, place.id]))}
          />
        );
      })}
    </View>
  );
}
