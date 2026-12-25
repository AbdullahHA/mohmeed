import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import PlaceImage from './PlaceImage';
import { PlaceRating, SaveButton } from './PlaceRow';
import { useTheme } from '../context/ThemeContext';
import { friendsRatedLine } from '../hooks/useFriendRatings';
import { PLACE_TYPE_LABELS, type Place } from '../data/places';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

type Props = { place: Place; where?: string | null; friends?: string[]; onPhotoFail?: () => void };

/** A place with a large photo. Only for one that has a photo: without it a
 * place is a `PlaceRow`. */
export default function PlaceTile({ place, where, friends, onPhotoFail }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const friendsLine = friendsRatedLine(friends);
  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.88}
      accessibilityRole="button"
      onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
    >
      <PlaceImage source={place.image} placeType={place.type} onFail={onPhotoFail} style={styles.photo} />
      <SaveButton placeId={place.id} color="#fff" style={styles.save} />
      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={2}>{place.name}</Text>
        <View style={styles.meta}>
          <PlaceRating rating={place.rating} />
          <Text style={styles.metaText} numberOfLines={1}>{[PLACE_TYPE_LABELS[place.type], where].filter(Boolean).join(' · ')}</Text>
        </View>
        {friendsLine ? <Text style={styles.friends} numberOfLines={1}>{friendsLine}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  photo: { width: '100%', height: 170 },
  save: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: spacing.md, gap: spacing.xs },
  name: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  meta: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  metaText: { flexShrink: 1, color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  friends: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '600', textAlign: 'right' },
});
