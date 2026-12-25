import React, { useEffect, useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import PlaceImage from '../PlaceImage';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useContent } from '../../context/ContentContext';
import { useTheme } from '../../context/ThemeContext';
import type { Place } from '../../data/places';
import type { RootStackParamList } from '../../navigation/types';

type Props = {
  placeId: string;
  /** Known from the message itself, until the place loads. */
  name: string | null;
  mine: boolean;
  onAdd: (place: Place) => void;
  onLongPress: () => void;
};

/** A place someone shared, inside their message. */
export default function SharedPlaceCard({ placeId, name, mine, onAdd, onLongPress }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { allPlaces, openSharedPlace } = useContent();
  const place = allPlaces.find((p) => p.id === placeId);

  useEffect(() => {
    if (!place) void openSharedPlace(placeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeId, !place]);

  const ink = mine ? styles.textMine : null;
  if (!place) return <Text style={[styles.name, ink]}>{name ?? 'مشاركة مكان'}</Text>;
  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={styles.place}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`مكان: ${place.name}`}
        onLongPress={onLongPress}
        onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
      >
        <PlaceImage source={place.image} placeType={place.type} style={styles.photo} />
        <View style={styles.text}>
          <Text style={[styles.name, ink]} numberOfLines={2}>{place.name}</Text>
          {place.rating > 0 ? (
            <View style={styles.rating}>
              <Ionicons name="star" size={iconSize.xs} color={mine ? colors.textOnPrimary : colors.accentDark} />
              <Text style={[styles.ratingText, ink]}>{place.rating.toFixed(1)}</Text>
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
      <TouchableOpacity style={styles.add} activeOpacity={0.85} accessibilityRole="button" hitSlop={4} onPress={() => onAdd(place)}>
        <Ionicons name="add-circle-outline" size={iconSize.sm} color={colors.primaryInk} />
        <Text style={styles.addText}>أضف لجدولي</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { width: 200, gap: spacing.sm },
  place: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  photo: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  text: { flex: 1 },
  name: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  textMine: { color: colors.textOnPrimary },
  rating: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
  ratingText: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
  add: {
    minHeight: 36,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.background,
    borderRadius: radius.tag,
  },
  addText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
});
