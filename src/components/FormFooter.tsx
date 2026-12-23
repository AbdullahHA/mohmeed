import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import Text from './Text';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  /** Shown above the button, so it is seen wherever the form is scrolled to. */
  error?: string | null;
  success?: string | null;
  hint?: string | null;
};

/**
 * The main button of a long form, fixed under the ScrollView so nobody has to
 * scroll to find it. Goes inside the KeyboardAvoidingView, after the ScrollView.
 */
export default function FormFooter({ label, onPress, disabled, loading, error, success, hint }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const off = disabled || loading;
  return (
    <View style={styles.footer}>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!error && success ? <Text style={styles.success}>{success}</Text> : null}
      {!error && !success && hint ? <Text style={styles.hint}>{hint}</Text> : null}
      <TouchableOpacity
        style={[styles.button, off && styles.disabled]}
        activeOpacity={0.85}
        disabled={off}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!off, busy: !!loading }}
      >
        {loading ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.label}>{label}</Text>}
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    footer: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      gap: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.background,
    },
    button: {
      minHeight: 48,
      borderRadius: radius.button,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    disabled: { opacity: 0.5 },
    label: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
    error: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right' },
    success: { color: colors.successDark, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right' },
    hint: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  });
