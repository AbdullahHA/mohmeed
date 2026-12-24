import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { itemTimeLabel } from '../lib/itineraryTime';
import type { ItineraryItem } from '../types';

type Props = {
  item: ItineraryItem;
  onPress: () => void;
  /** Only for an item whose place is known. */
  onDirections?: () => void;
};

/** During a trip: what comes next today, under the trip on Home. */
export default function TodayNextCard({ item, onPress, onDirections }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const when = itemTimeLabel(item);
  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} accessibilityRole="button" onPress={onPress}>
      <View style={styles.text}>
        <Text style={styles.label}>وش الجاي اليوم؟{when ? ` · ${when}` : ''}</Text>
        <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
      </View>
      {onDirections ? (
        <TouchableOpacity style={styles.directions} activeOpacity={0.8} accessibilityRole="button" onPress={onDirections}>
          <Ionicons name="navigate" size={iconSize.sm} color={colors.textOnPrimary} />
          <Text style={styles.directionsText}>الاتجاهات</Text>
        </TouchableOpacity>
      ) : (
        <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textFaint} />
      )}
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.gutter,
    marginBottom: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  text: { flex: 1, gap: 2 },
  label: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right' },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  directions: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  directionsText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
});
