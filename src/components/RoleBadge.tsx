import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = { isGuide: boolean; /** سائح، مستكشف… */ level: string | null };

/** What someone is, next to their name: a tour guide, or their traveler level. */
export default function RoleBadge({ isGuide, level }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (!isGuide && !level) return null;
  return (
    <View style={[styles.badge, isGuide && styles.guide]}>
      <Ionicons
        name={isGuide ? 'checkmark-circle' : 'trophy-outline'}
        size={iconSize.xs}
        color={isGuide ? colors.primaryInk : colors.accentDark}
      />
      <Text style={[styles.text, isGuide && styles.guideText]}>{isGuide ? 'مرشد سياحي' : level}</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  badge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
  guide: { backgroundColor: colors.primarySoft },
  text: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '700' },
  guideText: { color: colors.primaryInk },
});
