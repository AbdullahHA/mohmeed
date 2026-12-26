import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import PlaceImage from './PlaceImage';
import { useAppState } from '../context/AppState';
import { useTheme } from '../context/ThemeContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { storePendingHeart } from '../lib/pendingDeepLink';
import { friendsRatedLine } from '../hooks/useFriendRatings';
import { ratingText } from '../lib/placeRatings';
import { PLACE_TYPE_LABELS, type Place } from '../data/places';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

type Props = {
  place: Place;
  /** After the kind of place: how far it is, or its city. */
  where?: string | null;
  /** People they know who wrote about it. */
  friends?: string[];
  onPhotoFail?: () => void;
};

/** A place in any list. The other look it has is `PlaceTile`. */
export default function PlaceRow({ place, where, friends, onPhotoFail }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const friendsLine = friendsRatedLine(friends);
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.8}
      accessibilityRole="button"
      onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
    >
      <PlaceImage source={place.image} placeType={place.type} onFail={onPhotoFail} style={styles.photo} />
      <View style={styles.words}>
        <Text style={styles.name} numberOfLines={2}>{place.name}</Text>
        <View style={styles.meta}>
          <PlaceRating place={place} />
          <Text style={styles.metaText} numberOfLines={2}>{[PLACE_TYPE_LABELS[place.type], where].filter(Boolean).join(' · ')}</Text>
        </View>
        {friendsLine ? <Text style={styles.friends} numberOfLines={1}>{friendsLine}</Text> : null}
      </View>
      <SaveButton placeId={place.id} color={colors.textMuted} style={styles.save} />
    </TouchableOpacity>
  );
}

export function PlaceRating({ place, color, starColor }: { place: Place; color?: string; starColor?: string }) {
  const { colors } = useTheme();
  const text = ratingText(place);
  if (!text) return null;
  return (
    <View style={shared.rating}>
      <Ionicons name="star" size={iconSize.xs} color={starColor ?? colors.accent} />
      <Text style={{ color: color ?? colors.accentDark, fontSize: fontSize.base, fontWeight: '700' }}>{text}</Text>
    </View>
  );
}

export function SaveButton({ placeId, color, style }: { placeId: string; color: string; style?: object }) {
  const { colors } = useTheme();
  const { recommendedPlaceIds, toggleRecommended } = useAppState();
  const { requireAccount } = useRequireAccount();
  const saved = recommendedPlaceIds.includes(placeId);
  return (
    <TouchableOpacity
      style={style}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={saved ? 'إزالة من محفوظاتي' : 'احفظ في محفوظاتي'}
      onPress={() => requireAccount('recommend', () => toggleRecommended(placeId), () => storePendingHeart({ kind: 'place', id: placeId }))}
    >
      <Ionicons name={saved ? 'heart' : 'heart-outline'} size={iconSize.md} color={saved ? colors.heart : color} />
    </TouchableOpacity>
  );
}

const shared = StyleSheet.create({
  rating: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
});

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  photo: { width: 56, height: 56, borderRadius: radius.md },
  words: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  meta: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  metaText: { flexShrink: 1, color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  friends: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '600', textAlign: 'right' },
  save: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -spacing.md },
});
