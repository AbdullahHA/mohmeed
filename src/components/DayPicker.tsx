import React, { useMemo } from 'react';
import {
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import Text from './Text';
import RtlScrollRow from './RtlScrollRow';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { daysBetween, toIsoDate } from '../lib/tripDates';

export const WEEKDAY_SHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const MONTH_SHORT = ['ينا', 'فبر', 'مار', 'أبر', 'ماي', 'يون', 'يول', 'أغس', 'سبت', 'أكت', 'نوف', 'ديس'];

export function tripDateRange(startDate: string, endDate: string): Date[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return [];
  const start = new Date(startDate + 'T00:00:00');
  const end = new Date(endDate + 'T00:00:00');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];
  // Counted day by day, not by hours: midnight is skipped where the clock changes.
  const count = Math.min(daysBetween(startDate, endDate) + 1, 366);
  return Array.from({ length: count }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
}

export const formatIsoDate = toIsoDate;

type Props = {
  days: Date[];
  selected: string | null;
  onSelect: (iso: string | null) => void;
  /** The first choice: every day, or none. */
  noneLabel?: string;
  /** Days that can't be picked, shown faded. */
  isOff?: (iso: string) => boolean;
};

export default function DayPicker({ days, selected, onSelect, noneLabel = 'الكل', isOff }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <RtlScrollRow contentContainerStyle={styles.row}>
      <TouchableOpacity
        style={[styles.chip, selected === null && styles.chipActive]}
        activeOpacity={0.8}
        onPress={() => onSelect(null)}
      >
        <Text style={[styles.chipAllText, selected === null && styles.chipTextActive]}>{noneLabel}</Text>
      </TouchableOpacity>
      {days.map((date) => {
        const iso = formatIsoDate(date);
        const active = selected === iso;
        const off = !!isOff?.(iso);
        return (
          <TouchableOpacity
            key={iso}
            style={[styles.dayChip, active && styles.chipActive, off && styles.off]}
            activeOpacity={0.8}
            disabled={off}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled: off }}
            onPress={() => onSelect(iso)}
          >
            <Text style={[styles.dayWeekday, active && styles.chipTextActive]}>{WEEKDAY_SHORT[date.getDay()]}</Text>
            <Text style={[styles.dayNumber, active && styles.chipTextActive]}>{date.getDate()}</Text>
            <Text style={[styles.dayMonth, active && styles.chipTextActive]}>{MONTH_SHORT[date.getMonth()]}</Text>
          </TouchableOpacity>
        );
      })}
    </RtlScrollRow>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: { flexDirection: 'row-reverse', gap: spacing.sm, paddingVertical: spacing.xs },
  chip: {
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipAllText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  dayChip: {
    width: 58,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 2,
  },
  off: { opacity: 0.4 },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipTextActive: { color: colors.primaryInk },
  dayWeekday: { color: colors.textMuted, fontSize: fontSize.tiny, fontWeight: '600' },
  dayNumber: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  dayMonth: { color: colors.textFaint, fontSize: fontSize.tiny },
});
