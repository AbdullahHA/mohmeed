import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Text';
import { Ionicons } from '@expo/vector-icons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { PLACE_STATUS_LABELS, type PlaceStatusFlag } from '../lib/placeStatus';

type Props = {
  flag: PlaceStatusFlag | null;
};

type Tone = {
  background: string;
  foreground: string;
  icon: keyof typeof Ionicons.glyphMap;
};

function getTone(colors: ThemeColors, flag: PlaceStatusFlag): Tone {
  switch (flag.status) {
    case 'open':
      return { background: colors.successSoft, foreground: colors.successDark, icon: 'checkmark-circle' };
    case 'closing_soon':
      return { background: colors.warningSoft, foreground: colors.warningDark, icon: 'time-outline' };
    case 'booking_ending':
      return { background: colors.warningSoft, foreground: colors.warningDark, icon: 'alert-circle-outline' };
    case 'closed':
    default:
      return { background: colors.surfaceAlt, foreground: colors.red, icon: 'close-circle' };
  }
}

// Compact status pill/strip for a destination or place whose
// place_status_flags row is set (see src/lib/placeStatus.ts). Renders
// nothing when there's no active flag — the common case — so callers can
// always mount it unconditionally once they have the flag (or null).
export default function PlaceStatusBanner({ flag }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (!flag) return null;

  const tone = getTone(colors, flag);

  return (
    <View style={[styles.banner, { backgroundColor: tone.background }]}>
      <Ionicons name={tone.icon} size={iconSize.sm} color={tone.foreground} />
      <View style={styles.textWrap}>
        <Text style={[styles.statusText, { color: tone.foreground }]}>{PLACE_STATUS_LABELS[flag.status]}</Text>
        {flag.note ? <Text style={[styles.noteText, { color: tone.foreground }]}>{flag.note}</Text> : null}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  banner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.button,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
  },
  textWrap: { flex: 1 },
  statusText: { fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  noteText: { fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
