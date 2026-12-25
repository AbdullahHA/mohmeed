import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './Text';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { itemTimeLabel } from '../lib/itineraryTime';
import type { ItinerarySlot } from '../types';

export type PlanItem = {
  key: string;
  title: string;
  note?: string | null;
  time: string;
  slot: ItinerarySlot | null;
  dayNumber?: number | null;
};

/** A ready plan before it's copied: each of its days with what's on it. */
export default function PlanDays({ items }: { items: PlanItem[] }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const days = [...new Set(items.map((item) => item.dayNumber ?? null))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity));
  return (
    <View style={styles.days}>
      {days.map((day) => (
        <View key={day ?? 'none'} style={styles.card}>
          {day ? <Text style={styles.day}>اليوم {day}</Text> : days.length > 1 ? <Text style={styles.day}>بدون يوم محدد</Text> : null}
          {items
            .filter((item) => (item.dayNumber ?? null) === day)
            .map((item) => (
              <View key={item.key} style={styles.item}>
                <Text style={styles.when} maxFontSizeMultiplier={1.4}>{itemTimeLabel(item) ?? '—'}</Text>
                <View style={styles.words}>
                  <Text style={styles.title}>{item.title}</Text>
                  {item.note ? <Text style={styles.note}>{item.note}</Text> : null}
                </View>
              </View>
            ))}
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  days: { gap: spacing.md },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  day: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  item: { flexDirection: 'row-reverse', gap: spacing.md, paddingVertical: spacing.xs },
  when: { minWidth: 58, color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  words: { flex: 1 },
  title: { color: colors.text, fontSize: fontSize.subtitle, textAlign: 'right' },
  note: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
