import React from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './Text';
import { fontSize, radius, spacing } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

export type StatusTone = 'done' | 'waiting' | 'refused';

/** Where something stands: green is done, gold is waiting, red is refused or over. */
export default function StatusPill({ tone, label }: { tone: StatusTone; label: string }) {
  const { colors } = useTheme();
  const [background, color] = {
    done: [colors.successSoft, colors.successDark],
    waiting: [colors.warningSoft, colors.warningDark],
    refused: [colors.redSoft, colors.redDark],
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: background }]}>
      <Text style={[styles.label, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: spacing.xs },
  label: { fontSize: fontSize.base, fontWeight: '600' },
});
