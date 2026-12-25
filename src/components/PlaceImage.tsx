import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType, type ImageStyle, type StyleProp, type ViewStyle } from 'react-native';
import { destinations as localDestinations } from '../data/destinations';
import { NEUTRAL_COVER } from '../lib/tripDestination';
import type { PlaceType } from '../data/places';
import { Glyph } from './IconTile';
import { fixedColors, iconSize } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { mixColors } from '../theme/glyphs';

type Props = {
  source: ImageSourcePropType;
  /** Picks the bundled city photo to show when a city's own one can't load. */
  destinationId?: string | null;
  /** For a place: without its own photo it shows its type's icon on a pale tile.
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
  const { colors, scheme } = useTheme();
  const key = sourceKey(source);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [key]);

  const noPhoto = failed || isPhotoMissing(source);
  if (noPhoto && placeType) {
    const { width } = StyleSheet.flatten(style) ?? {};
    const small = typeof width === 'number' && width <= 80;
    // The same tile as IconTile, in whatever size the photo would have been.
    const color = fixedColors.category[placeType];
    const dark = scheme === 'dark';
    return (
      <View style={[style as StyleProp<ViewStyle>, styles.tile, { backgroundColor: mixColors(color, colors.surface, dark ? 0.28 : 0.15) }]}>
        <Glyph name={placeType} size={small ? iconSize.lg : iconSize.xl} color={dark ? mixColors(color, '#ffffff', 0.6) : color} />
      </View>
    );
  }

  const fallback = localDestinations.find((d) => d.id === destinationId)?.image ?? NEUTRAL_COVER;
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
