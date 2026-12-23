import React, { useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import Text from './Text';
import { Ionicons } from '@expo/vector-icons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  /** Set around New Year, when the banner is about the year and not a birthday. */
  year?: number;
  onPress: () => void;
};

// Shown on HomeScreen on the user's birthday (month+day match on
// profile.birthDate) and around New Year for people who travelled that year —
// see src/lib/yearWrapped.ts. Both open the year's summary.
// Same accentSoft/accentDark visual language as HomeScreen's other inline
// banners (returnBanner/documentBanner) so it doesn't clash with them.
export default function BirthdayBanner({ year, onPress }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.banner} activeOpacity={0.85} onPress={onPress} accessibilityRole="button">
      <Ionicons name={year ? 'sparkles-outline' : 'gift-outline'} size={iconSize.md} color={colors.accentDark} />
      <View style={styles.textWrap}>
        <Text style={styles.title}>{year ? `سنتك في السفر ${year}` : 'عيد ميلاد سعيد! 🎂'}</Text>
        <Text style={styles.subtitle}>{year ? 'شوف وين رحت وشاركها ربعك' : 'شوف سنتك في السفر'}</Text>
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
  textWrap: { flex: 1 },
  title: { color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.accentDark, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
