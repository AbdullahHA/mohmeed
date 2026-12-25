import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import BottomSheet from './BottomSheet';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { countDays, dateAfter, formatTripDateRange, parseIsoDate, toIsoDate, weekdayOf } from '../lib/tripDates';

type Props = {
  title: string;
  days: number;
  /** Makes the trip, and closes or leaves this screen when it's done. Null for no dates yet. */
  onStart: (startDate: string | null) => Promise<void>;
  onClose: () => void;
};

/** Which day a ready plan starts on. The rest of its days follow. */
export default function PlanStartSheet({ title, days, onStart, onClose }: Props) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const today = toIsoDate(new Date());
  const [start, setStart] = useState(dateAfter(today, 1));
  // Android's picker is a dialog, so it opens from the date.
  const [picking, setPicking] = useState(Platform.OS !== 'android');
  const [saving, setSaving] = useState<'dated' | 'undated' | null>(null);

  const go = async (how: 'dated' | 'undated') => {
    setSaving(how);
    await onStart(how === 'dated' ? start : null);
    setSaving(null);
  };

  return (
    <BottomSheet title={`متى تبدأ «${title}»؟`} subtitle="اختر أول يوم، والباقي يترتب بعده." onClose={saving ? () => {} : onClose}>
      <TouchableOpacity
        style={styles.dates}
        activeOpacity={0.8}
        accessibilityRole="button"
        disabled={Platform.OS !== 'android'}
        onPress={() => setPicking(true)}
      >
        <Ionicons name="calendar-outline" size={iconSize.md} color={colors.primaryInk} />
        <Text style={styles.datesText}>
          {days > 1 ? formatTripDateRange(start, dateAfter(start, days - 1)) : `${weekdayOf(start)} ${formatTripDateRange(start, start)}`}
        </Text>
        <Text style={styles.daysText}>{countDays(days)}</Text>
      </TouchableOpacity>
      {picking ? (
        <DateTimePicker
          value={parseIsoDate(start) ?? new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          locale="ar"
          themeVariant={scheme}
          minimumDate={parseIsoDate(today) ?? undefined}
          onChange={(_event, next) => {
            if (Platform.OS === 'android') setPicking(false);
            if (next) setStart(toIsoDate(next));
          }}
        />
      ) : null}
      <TouchableOpacity
        style={[styles.button, saving && styles.disabled]}
        activeOpacity={0.85}
        accessibilityRole="button"
        disabled={!!saving}
        onPress={() => go('dated')}
      >
        {saving === 'dated' ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.buttonText}>رتّب الجدول</Text>}
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.later, saving && styles.disabled]}
        activeOpacity={0.8}
        accessibilityRole="button"
        disabled={!!saving}
        onPress={() => go('undated')}
      >
        {saving === 'undated' ? <ActivityIndicator color={colors.primaryInk} /> : <Text style={styles.laterText}>بدون تاريخ الحين</Text>}
      </TouchableOpacity>
    </BottomSheet>
  );
}

/** The same question on a plan's own page: a card whose button opens the days.
 * A plan that doesn't say what is on which day (0 days) is copied as it is. */
export function PlanStartCard({ title, days, onStart }: Omit<Props, 'onClose'>) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { requireAccount } = useRequireAccount();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const copy = async () => {
    setSaving(true);
    await onStart(null);
    setSaving(false);
  };
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{days > 0 ? 'متى تبدأ؟' : 'عجبتك الخطة؟'}</Text>
      <Text style={styles.cardText}>
        {days > 0 ? 'اختر أول يوم، ويصير عندك جدول كامل تعدّل عليه.' : 'تنضاف لرحلاتك، وتحدد أيامها وتواريخها على راحتك.'}
      </Text>
      <TouchableOpacity
        style={[styles.button, styles.withIcon, saving && styles.disabled]}
        activeOpacity={0.85}
        accessibilityRole="button"
        disabled={saving}
        onPress={() => requireAccount('trip', () => (days > 0 ? setOpen(true) : void copy()))}
      >
        <Ionicons name={days > 0 ? 'calendar-outline' : 'add'} size={iconSize.sm} color={colors.textOnPrimary} />
        <Text style={styles.buttonText}>{days > 0 ? 'اختر التاريخ' : saving ? 'ننسخ الخطة...' : 'أضفها لرحلاتي'}</Text>
      </TouchableOpacity>
      {open ? <PlanStartSheet title={title} days={days} onStart={onStart} onClose={() => setOpen(false)} /> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  dates: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.primarySoft,
  },
  datesText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  daysText: { color: colors.textOnSoft, fontSize: fontSize.body },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, backgroundColor: colors.primary },
  buttonText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  later: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  laterText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  cardText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  withIcon: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.xs },
});
