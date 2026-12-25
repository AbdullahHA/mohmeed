import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  /** Under the label. */
  subtitle?: string;
  /** Reads left to right: a phone number or an email address. */
  ltrSubtitle?: boolean;
  /** Current choice, shown before the arrow. */
  value?: string;
  danger?: boolean;
};

/** A row that opens something: icon in the text color, label, blue arrow. */
export default function ListRow({ icon, label, onPress, subtitle, ltrSubtitle, value, danger }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={onPress} accessibilityRole="button">
      <Ionicons name={icon} size={iconSize.lg} color={danger ? colors.red : colors.text} />
      <View style={styles.body}>
        <Text style={[styles.label, danger && { color: colors.redDark }]}>{label}</Text>
        {subtitle ? <Text style={[styles.subtitle, ltrSubtitle && styles.ltr]}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={styles.value}>{value}</Text> : null}
      <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
    </TouchableOpacity>
  );
}

/** The line between two rows. It starts under the text, not under the icon. */
export function RowDivider({ full }: { full?: boolean }) {
  const { colors } = useTheme();
  return <View style={{ height: 1, backgroundColor: colors.border, marginRight: full ? 0 : ROW_TEXT_START }} />;
}

export const ROW_MIN_HEIGHT = 60;
const ROW_TEXT_START = spacing.lg + iconSize.lg + spacing.lg;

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
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  ltr: { writingDirection: 'ltr' },
  // Large text wraps here before it squeezes the label.
  value: { flexShrink: 1, maxWidth: '40%', color: colors.textMuted, fontSize: fontSize.bodyLg, textAlign: 'left' },
});
