import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  disabled?: boolean;
  /** As wide as its text, for use inside a form. */
  compact?: boolean;
  /** Beside a person or a thing in a list. */
  small?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * Every delete, remove, leave and sign-out button. Never red text on its own.
 * The dashboard's `btn-danger` looks the same: change both together.
 */
export default function DangerButton({ label, icon, onPress, disabled, compact, small, style }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity
      style={[styles.button, compact && styles.compact, small && styles.small, disabled && styles.disabled, style]}
      activeOpacity={0.8}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
    >
      <Ionicons name={icon} size={compact || small ? iconSize.sm : iconSize.md} color={colors.redDark} />
      <Text style={styles.label}>{label}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  button: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.redSoft,
  },
  compact: { alignSelf: 'center', minHeight: 44 },
  small: { minHeight: 40, paddingHorizontal: spacing.md, gap: spacing.xs, borderRadius: radius.tag },
  disabled: { opacity: 0.5 },
  label: { color: colors.redDark, fontSize: fontSize.body, fontWeight: '700' },
});
