import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, TouchableOpacity, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { countDays, daysBetween, formatTripDate, parseIsoDate, toIsoDate } from '../lib/tripDates';

type Props = {
  visible: boolean;
  startDate: string;
  endDate: string;
  onClose: () => void;
  /** Something in the schedule has a date, which may need to move too. */
  hasSchedule: boolean;
  onSave: (startDate: string, endDate: string) => Promise<{ error: string | null }>;
  /** Saves the dates and moves the schedule by as many days. */
  onMove: (startDate: string, endDate: string, days: number) => Promise<{ error: string | null }>;
};

/** Sets or changes a trip's start and return dates. */
export default function TripDatesSheet({ visible, startDate, endDate, hasSchedule, onClose, onSave, onMove }: Props) {
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [start, setStart] = useState<Date>(new Date());
  const [end, setEnd] = useState<Date>(new Date());
  // Android's picker is a dialog, so nothing is open there until a field is tapped.
  const [editing, setEditing] = useState<'start' | 'end' | null>(null);
  const [saving, setSaving] = useState<'move' | 'keep' | null>(null);
  // Asked after the new dates are picked and before anything is saved.
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const from = parseIsoDate(startDate) ?? new Date();
    setStart(from);
    setEnd(parseIsoDate(endDate) ?? from);
    setEditing(Platform.OS === 'android' ? null : 'start');
    setError(null);
    setAsking(false);
  }, [visible, startDate, endDate]);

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
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          {asking ? (
            <>
              <Text style={styles.title}>الرحلة {days > 0 ? 'تأخرت' : 'تقدمت'} {shift}</Text>
              <Text style={styles.question}>
                ننقل الجدول معها؟ كل نشاط {days > 0 ? 'يتأخر' : 'يتقدم'} {shift} ويبقى ترتيبه مثل ما هو.
              </Text>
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
              <Text style={styles.title}>تواريخ الرحلة</Text>
              <View style={styles.fields}>
                {([
                  ['start', 'البداية', start],
                  ['end', 'العودة', end],
                ] as const).map(([key, label, value]) => (
                  <TouchableOpacity
                    key={key}
                    style={[styles.field, editing === key && styles.fieldActive]}
                    activeOpacity={0.8}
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
                disabled={!!saving}
                onPress={() => (days !== 0 && hasSchedule ? setAsking(true) : save('keep'))}
              >
                <Text style={styles.saveText}>{saving ? 'جاري الحفظ...' : 'حفظ'}</Text>
              </TouchableOpacity>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: spacing.xl,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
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
  question: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 22, textAlign: 'right' },
  keep: { borderRadius: radius.button, borderWidth: 1, borderColor: colors.border, paddingVertical: spacing.md, alignItems: 'center' },
  keepText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  saveText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
});
