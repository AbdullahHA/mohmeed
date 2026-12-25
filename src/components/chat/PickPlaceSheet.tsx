import React, { useMemo, useState } from 'react';
import { StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import Text from '../Text';
import BottomSheet from '../BottomSheet';
import PlaceImage from '../PlaceImage';
import { fontSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useContent } from '../../context/ContentContext';
import { useTheme } from '../../context/ThemeContext';
import type { Place } from '../../data/places';
import { foldArabic } from '../../lib/arabic';
import { findDestinationByName } from '../../lib/tripDestination';

const SHOWN = 20;

type Props = {
  /** The trip's city: its places come first. */
  city: string;
  onPick: (place: Place, cityName: string) => void;
  onClose: () => void;
};

/** Picks one of our places to put in a trip's chat. */
export default function PickPlaceSheet({ city, onPick, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { places, destinations } = useContent();
  const [query, setQuery] = useState('');
  const here = findDestinationByName(destinations, city)?.id;
  const typed = foldArabic(query.trim());
  const found = places
    .filter((p) => (typed ? foldArabic(p.name).includes(typed) : !here || p.destinationId === here))
    .sort((a, b) => Number(b.destinationId === here) - Number(a.destinationId === here) || b.rating - a.rating)
    .slice(0, SHOWN);
  const cityOf = (place: Place) => destinations.find((d) => d.id === place.destinationId)?.name ?? '';

  return (
    <BottomSheet title="أرسل مكان" onClose={onClose}>
      <TextInput
        style={styles.search}
        placeholder="اكتب اسم المكان"
        placeholderTextColor={colors.textFaint}
        value={query}
        onChangeText={setQuery}
        textAlign="right"
      />
      {found.length === 0 ? <Text style={styles.empty}>ما لقينا مكان بهالاسم</Text> : null}
      <View>
        {found.map((place) => (
          <TouchableOpacity key={place.id} style={styles.row} activeOpacity={0.7} accessibilityRole="button" onPress={() => onPick(place, cityOf(place))}>
            <PlaceImage source={place.image} placeType={place.type} style={styles.photo} />
            <View style={styles.text}>
              <Text style={styles.name} numberOfLines={1}>{place.name}</Text>
              <Text style={styles.city}>{cityOf(place)}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  search: {
    minHeight: 48,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    color: colors.text,
    fontSize: fontSize.bodyLg,
  },
  empty: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.lg },
  row: { minHeight: 64, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  photo: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  text: { flex: 1 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  city: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
});
