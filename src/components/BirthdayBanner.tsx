import React, { useMemo } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import Text from './Text';
import { Ionicons } from '@expo/vector-icons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  onPress: () => void;
};

// Shown on HomeScreen only on the user's actual birthday (month+day match
// on profile.birthDate — see src/lib/yearWrapped.ts's isBirthdayToday).
// Same accentSoft/accentDark visual language as HomeScreen's other inline
// banners (returnBanner/documentBanner) so it doesn't clash with them.
export default function BirthdayBanner({ onPress }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.banner} activeOpacity={0.85} onPress={onPress}>
      <Ionicons name="gift-outline" size={iconSize.md} color={colors.accentDark} />
      <View style={styles.textWrap}>
        <Text style={styles.title}>عيد ميلاد سعيد! 🎂</Text>
        <Text style={styles.subtitle}>شوف ملخص سنتك في يلا نسافر</Text>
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
