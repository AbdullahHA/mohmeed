import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import BottomSheet from './BottomSheet';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { countDays, dateAfter, daysBetween, formatTripDate, parseIsoDate, toIsoDate } from '../lib/tripDates';

type Props = {
  visible: boolean;
  startDate: string;
  endDate: string;
  onClose: () => void;
  /** Something in the schedule or the list has a date, which may need to move too. */
  hasSchedule: boolean;
  /** How many days the plan covers, for a trip that has no dates yet. */
  planDays: number;
  onSave: (startDate: string, endDate: string) => Promise<{ error: string | null }>;
  /** Saves the dates and moves the schedule by as many days. */
  onMove: (startDate: string, endDate: string, days: number) => Promise<{ error: string | null }>;
};

/** Sets or changes a trip's start and return dates. */
export default function TripDatesSheet({ visible, ...rest }: Props) {
  return visible ? <Sheet {...rest} /> : null;
}

function Sheet({ startDate, endDate, hasSchedule, planDays, onClose, onSave, onMove }: Omit<Props, 'visible'>) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [start, setStart] = useState(() => parseIsoDate(startDate) ?? new Date());
  const [end, setEnd] = useState(
    () => parseIsoDate(endDate) ?? parseIsoDate(dateAfter(toIsoDate(start), Math.max(planDays, 1) - 1)) ?? start
  );
  // Android's picker is a dialog, so nothing is open there until a field is tapped.
  const [editing, setEditing] = useState<'start' | 'end' | null>(Platform.OS === 'android' ? null : 'start');
  const [saving, setSaving] = useState<'move' | 'keep' | null>(null);
  // Asked after the new dates are picked and before anything is saved.
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const days = parseIsoDate(startDate) ? daysBetween(startDate, toIsoDate(start)) : 0;
  const shift = countDays(Math.abs(days));

  const save = async (how: 'move' | 'keep') => {
    setSaving(how);
    setError(null);
    const [from, to] = [toIsoDate(start), toIsoDate(end)];
    const result = await (how === 'move' ? onMove(from, to, days) : onSave(from, to));
    setSaving(null);
    if (result.error) setError(result.error);
    else onClose();
  };

  return (
    <BottomSheet
      title={asking ? `الرحلة ${days > 0 ? 'تأخرت' : 'تقدمت'} ${shift}` : 'تواريخ الرحلة'}
      subtitle={asking ? `ننقل الجدول معها؟ كل نشاط ومهمة ${days > 0 ? 'تتأخر' : 'تتقدم'} ${shift}، والترتيب يبقى مثل ما هو.` : undefined}
      onClose={onClose}
    >
      {asking ? (
        <>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <TouchableOpacity
            style={[styles.save, styles.withIcon]}
            activeOpacity={0.85}
            accessibilityRole="button"
            disabled={!!saving}
            onPress={() => save('move')}
          >
            <Ionicons name="calendar-outline" size={iconSize.sm} color={colors.textOnPrimary} />
            <Text style={styles.saveText}>{saving === 'move' ? 'ننقل الجدول...' : 'انقل الجدول'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.keep}
            activeOpacity={0.85}
            accessibilityRole="button"
            disabled={!!saving}
            onPress={() => save('keep')}
          >
            <Text style={styles.keepText}>{saving === 'keep' ? 'جاري الحفظ...' : 'خله على تواريخه'}</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <View style={styles.fields}>
            {([
              ['start', 'البداية', start],
              ['end', 'العودة', end],
            ] as const).map(([key, label, value]) => (
              <TouchableOpacity
                key={key}
                style={[styles.field, editing === key && styles.fieldActive]}
                activeOpacity={0.8}
                accessibilityRole="button"
                onPress={() => setEditing(key)}
              >
                <Text style={styles.fieldLabel}>{label}</Text>
                <Text style={styles.fieldValue}>{formatTripDate(toIsoDate(value))} {value.getFullYear()}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {editing ? (
            <DateTimePicker
              key={editing}
              value={editing === 'start' ? start : end}
              mode="date"
              display={Platform.OS === 'ios' ? 'inline' : 'default'}
              locale="ar"
              themeVariant={scheme}
              minimumDate={editing === 'end' ? start : undefined}
              onChange={(_event, selected) => {
                if (Platform.OS === 'android') setEditing(null);
                if (!selected) return;
                if (editing === 'start') {
                  setStart(selected);
                  // The return moves with it, so the trip keeps its length and
                  // what's on its last days still has a day.
                  const length = daysBetween(toIsoDate(start), toIsoDate(end));
                  setEnd(new Date(selected.getFullYear(), selected.getMonth(), selected.getDate() + length));
                } else {
                  setEnd(selected);
                }
              }}
            />
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <TouchableOpacity
            style={styles.save}
            activeOpacity={0.85}
            accessibilityRole="button"
            disabled={!!saving}
            onPress={() => (days !== 0 && hasSchedule ? setAsking(true) : save('keep'))}
          >
            <Text style={styles.saveText}>{saving ? 'جاري الحفظ...' : 'حفظ'}</Text>
          </TouchableOpacity>
        </>
      )}
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  fields: { flexDirection: 'row-reverse', gap: spacing.md },
  field: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    padding: spacing.md,
    gap: 2,
  },
  fieldActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  fieldLabel: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  fieldValue: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  error: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right' },
  save: { backgroundColor: colors.primary, borderRadius: radius.button, paddingVertical: spacing.md, alignItems: 'center' },
  withIcon: { flexDirection: 'row-reverse', justifyContent: 'center', gap: spacing.sm },
  keep: { borderRadius: radius.button, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.md, alignItems: 'center' },
  keepText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  saveText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
});
