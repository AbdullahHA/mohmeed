import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import PersonAvatar from './PersonAvatar';
import { cardShadow, fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { westernDigits } from '../lib/parseNumber';
import type { TourGuideRow } from '../lib/tourGuides';

type Props = {
  guide: TourGuideRow;
  onPress: () => void;
  /** Left out where the page is already about that city. */
  destinationName?: string;
  /** For a sideways row; without it the card fills the width. */
  width?: number;
};

export default function TourGuideCard({ guide, onPress, destinationName, width }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={[styles.card, width != null && { width }]} activeOpacity={0.88} onPress={onPress} accessibilityRole="button">
      <View style={styles.cardTop}>
        <View>
          <PersonAvatar avatarUrl={guide.photo_url} name={guide.full_name} size={52} />
          <View style={styles.verifiedBadge}>
            <Ionicons name="checkmark-circle" size={iconSize.sm} color={colors.success} />
          </View>
        </View>
        <View style={styles.cardInfo}>
          <Text style={styles.cardName} numberOfLines={1}>{guide.full_name}</Text>
          {destinationName ? (
            <View style={styles.destRow}>
              <Ionicons name="location-outline" size={iconSize.xs} color={colors.textMuted} />
              <Text style={styles.destText} numberOfLines={1}>{destinationName}</Text>
            </View>
          ) : null}
          {guide.languages.length > 0 ? (
            <Text style={styles.languagesText} numberOfLines={1}>{guide.languages.join(' · ')}</Text>
          ) : null}
        </View>
      </View>
      <View style={styles.cardBottom}>
        <View style={styles.ratingGroup}>
          <Ionicons name="star" size={iconSize.xs} color={colors.accent} />
          <Text style={styles.ratingText}>{guide.rating_count > 0 ? guide.rating_avg.toFixed(1) : 'جديد'}</Text>
          {guide.rating_count > 0 ? <Text style={styles.ratingCount}>({guide.rating_count})</Text> : null}
        </View>
        {guide.price_label ? <Text style={styles.priceText} numberOfLines={1}>{westernDigits(guide.price_label)}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
    ...cardShadow,
  },
  cardTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  verifiedBadge: {
    position: 'absolute',
    bottom: -2,
    left: -2,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
  },
  cardInfo: { flex: 1, gap: 2 },
  cardName: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  destRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  destText: { flexShrink: 1, color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  languagesText: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right' },
  cardBottom: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  ratingGroup: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  ratingText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  ratingCount: { color: colors.textFaint, fontSize: fontSize.small },
  priceText: { flexShrink: 1, color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '600' },
});
