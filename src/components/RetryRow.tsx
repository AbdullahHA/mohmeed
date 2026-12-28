import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Text from './Text';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

/** Above a list that is still on screen but couldn't be loaded again. */
export default function RetryRow({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.row} accessibilityRole="alert">
      <Text style={styles.text}>{text}</Text>
      <TouchableOpacity style={styles.retry} activeOpacity={0.7} accessibilityRole="button" onPress={onRetry}>
        <Text style={styles.retryText}>حاول مرة ثانية</Text>
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  text: { flex: 1, color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
