import React, { useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import type { Occasion } from '../lib/occasions';

type Props = {
  occasion: Occasion;
  onPress: () => void;
};

/** Home's banner for the season (see src/lib/occasions.ts). Opens OccasionScreen. */
export default function OccasionBanner({ occasion, onPress }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity
      style={styles.banner}
      activeOpacity={0.85}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${occasion.title}، ${occasion.subtitle}`}
    >
      <View style={styles.emojiWrap}>
        <Text style={styles.emoji}>{occasion.emoji}</Text>
      </View>
      <View style={styles.textWrap}>
        <Text style={styles.title}>{occasion.title}</Text>
        <Text style={styles.subtitle}>{occasion.subtitle}</Text>
      </View>
      <Ionicons name="chevron-back" size={iconSize.sm} color={colors.accentDark} />
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  banner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  emojiWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: fontSize.subtitle },
  textWrap: { flex: 1 },
  title: { color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.accentDark, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
