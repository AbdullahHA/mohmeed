import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { countDays } from '../lib/tripDates';

type Props = {
  value: number;
  onChange: (days: number) => void;
  max: number;
  disabled?: boolean;
};

/** A number of days. It grows to the left, the way the text reads. */
export default function DaysStepper({ value, onChange, max, disabled }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const button = (icon: 'add' | 'remove', label: string, next: number) => {
    const off = disabled || next < 1 || next > max;
    return (
      <TouchableOpacity
        style={[styles.button, off && styles.off]}
        activeOpacity={0.7}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={label}
        disabled={off}
        onPress={() => onChange(next)}
      >
        <Ionicons name={icon} size={iconSize.sm} color={colors.text} />
      </TouchableOpacity>
    );
  };
  return (
    <View style={styles.row}>
      {button('remove', 'إنقاص يوم', value - 1)}
      <Text style={styles.value}>{countDays(value)}</Text>
      {button('add', 'زيادة يوم', value + 1)}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  button: {
    width: 40,
    height: 40,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  off: { opacity: 0.4 },
  value: { minWidth: 64, color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
});
