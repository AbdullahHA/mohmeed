import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Switch, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { ROW_MIN_HEIGHT } from './ListRow';
import { fontSize, iconSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  busy?: boolean;
};

/** A row that turns something on or off, the same height as a ListRow. */
export default function SwitchRow({ icon, label, hint, value, onChange, disabled, busy }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.row}>
      {icon ? <Ionicons name={icon} size={iconSize.lg} color={colors.text} /> : null}
      <View style={styles.body}>
        <Text style={styles.label}>{label}</Text>
        {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      </View>
      {busy ? <ActivityIndicator color={colors.primaryInk} /> : null}
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled || busy}
        accessibilityLabel={label}
        accessibilityHint={hint}
        trackColor={{ false: colors.border, true: colors.primary }}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: ROW_MIN_HEIGHT,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  body: { flex: 1, gap: 2 },
  label: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '500', textAlign: 'right' },
  hint: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 20, textAlign: 'right' },
});
