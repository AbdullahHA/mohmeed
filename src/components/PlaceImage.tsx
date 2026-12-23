import React, { useEffect, useState } from 'react';
import { Image, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native';
import { destinations as localDestinations, heroDestination } from '../data/destinations';

type Props = {
  source: ImageSourcePropType;
  /** Picks the bundled city photo to show when the real one can't load. */
  destinationId?: string | null;
  style?: StyleProp<ImageStyle>;
  onLoad?: () => void;
  /** The place's own photo didn't load, so the city photo is showing. */
  onFail?: () => void;
};

function sourceKey(source: ImageSourcePropType): string {
  return typeof source === 'number' ? String(source) : JSON.stringify(source);
}

// Photos saved from Google expire, so a place can end up with a dead link.
// Without this it shows as an empty box.
export default function PlaceImage({ source, destinationId, style, onLoad, onFail }: Props) {
  const key = sourceKey(source);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [key]);

  const missing = typeof source === 'object' && 'uri' in source && !source.uri;
  const fallback = localDestinations.find((d) => d.id === destinationId)?.image ?? heroDestination.image;
  return (
    <Image
      source={failed || missing ? fallback : source}
      onError={() => {
        setFailed(true);
        onFail?.();
      }}
      onLoad={onLoad}
      style={style}
    />
  );
}
