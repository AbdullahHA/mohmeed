import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { destinations as localDestinations, heroDestination } from '../data/destinations';
import { PLACE_TYPE_ICONS, type PlaceType } from '../data/places';
import { fixedColors, iconSize } from '../theme/colors';

type Props = {
  source: ImageSourcePropType;
  /** Picks the bundled city photo to show when a city's own one can't load. */
  destinationId?: string | null;
  /** For a place: without its own photo it shows its type's color and icon.
   *  The same city photo on ten places in a row told people nothing. */
  placeType?: PlaceType;
  style?: StyleProp<ImageStyle>;
  onLoad?: () => void;
  /** The real photo didn't load. */
  onFail?: () => void;
};

export function isPhotoMissing(source: ImageSourcePropType): boolean {
  return !source || (typeof source === 'object' && 'uri' in source && !source.uri);
}

function sourceKey(source: ImageSourcePropType): string {
  return typeof source === 'number' ? String(source) : JSON.stringify(source);
}

// Photos saved from Google expire, so a place can end up with a dead link.
// Without this it shows as an empty box.
export default function PlaceImage({ source, destinationId, placeType, style, onLoad, onFail }: Props) {
  const key = sourceKey(source);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [key]);

  const noPhoto = failed || isPhotoMissing(source);
  if (noPhoto && placeType) {
    const { width } = StyleSheet.flatten(style) ?? {};
    const small = typeof width === 'number' && width <= 80;
    return (
      <View style={[style as StyleProp<ViewStyle>, styles.tile, { backgroundColor: fixedColors.category[placeType] }]}>
        <Ionicons name={PLACE_TYPE_ICONS[placeType]} size={small ? iconSize.lg : iconSize.xl} color="#fff" />
      </View>
    );
  }

  const fallback = localDestinations.find((d) => d.id === destinationId)?.image ?? heroDestination.image;
  return (
    <Image
      source={noPhoto ? fallback : source}
      onError={() => {
        setFailed(true);
        onFail?.();
      }}
      onLoad={onLoad}
      style={style}
    />
  );
}

const styles = StyleSheet.create({ tile: { alignItems: 'center', justifyContent: 'center' } });
