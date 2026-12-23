import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Text';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import type { Occasion } from '../lib/occasions';

type Props = {
  occasion: Occasion;
};

// A lightweight, themed banner for today's notable occasion (New Year's
// countdown, يوم التأسيس, ...) — see src/lib/occasions.ts for the date
// logic. Uses theme tokens only (colors.accentSoft/accentDark), so it reads
// correctly in both light and dark mode and never clashes with the rest of
// HomeScreen's banner family.
export default function OccasionBanner({ occasion }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.banner}>
      <View style={styles.emojiWrap}>
        <Text style={styles.emoji}>{occasion.emoji}</Text>
      </View>
      <View style={styles.textWrap}>
        <Text style={styles.title}>{occasion.title}</Text>
        <Text style={styles.subtitle}>{occasion.subtitle}</Text>
      </View>
    </View>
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
