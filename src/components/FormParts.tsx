import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, TextInput, TouchableOpacity, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { formatTripDate, parseIsoDate, toIsoDate } from '../lib/tripDates';

// What the forms in a BottomSheet are made of.

function useStyles() {
  const { colors } = useTheme();
  return useMemo(() => createStyles(colors), [colors]);
}

export function FieldLabel({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.label}>{children}</Text>;
}

export function FormInput({ style, ...props }: TextInputProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  return <TextInput style={[styles.field, styles.input, style]} placeholderTextColor={colors.textFaint} textAlign="right" {...props} />;
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  return <View style={styles.chips}>{children}</View>;
}

type ChipProps = { label: string; active: boolean; checkable?: boolean; disabled?: boolean; onPress: () => void };

/** One choice of several, or with `checkable` any number of them. */
export function FormChip({ label, active, checkable, disabled, onPress }: ChipProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <TouchableOpacity
      style={[styles.chip, active && styles.active]}
      activeOpacity={0.8}
      accessibilityRole={checkable ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: active, disabled }}
      disabled={disabled}
      onPress={onPress}
    >
      {checkable && active ? <Ionicons name="checkmark" size={iconSize.xs} color={colors.primaryInk} /> : null}
      <Text style={[styles.chipText, active && styles.activeText]}>{label}</Text>
    </TouchableOpacity>
  );
}

type PickerFieldProps = {
  icon: keyof typeof Ionicons.glyphMap;
  /** What is chosen, or null for `placeholder`. */
  value: string | null;
  placeholder: string;
  label?: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
};

/** Looks like a text field and opens a picker. */
export function PickerField({ icon, value, placeholder, label, onPress, style }: PickerFieldProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <TouchableOpacity
      style={[styles.field, styles.picker, value !== null && styles.active, style]}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={label ? `${label} ${value ?? placeholder}` : undefined}
      onPress={onPress}
    >
      <Ionicons name={icon} size={iconSize.sm} color={value !== null ? colors.primaryInk : colors.textMuted} />
      <Text style={[styles.pickerText, value !== null && styles.activeText]}>{value ?? placeholder}</Text>
    </TouchableOpacity>
  );
}

type DateFieldProps = {
  label: string;
  /** An ISO day. */
  value: string | null;
  /** Where the calendar opens when nothing is chosen. */
  opensOn?: string;
  onChange: (iso: string) => void;
};

/** A day, with the calendar under it. */
export function DateField({ label, value, opensOn, onChange }: DateFieldProps) {
  const { scheme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <PickerField icon="calendar-outline" label={label} value={value && formatTripDate(value)} placeholder="حدد اليوم" onPress={() => setOpen((o) => !o)} />
      {open ? (
        <DateTimePicker
          value={parseIsoDate(value ?? opensOn) ?? new Date()}
          mode="date"
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          locale="ar"
          themeVariant={scheme}
          onChange={(_event, next) => {
            if (Platform.OS === 'android') setOpen(false);
            if (next) onChange(toIsoDate(next));
          }}
        />
      ) : null}
    </>
  );
}

type SaveProps = { label: string; saving?: boolean; disabled?: boolean; onPress: () => void };

export function SaveButton({ label, saving, disabled, onPress }: SaveProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const off = disabled || saving;
  return (
    <TouchableOpacity
      style={[styles.save, off && styles.disabled]}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy: saving }}
      disabled={off}
      onPress={onPress}
    >
      {saving ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Text style={styles.saveText}>{label}</Text>}
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  label: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  field: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  input: { color: colors.text, fontSize: fontSize.subtitle, minWidth: 0 },
  picker: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  pickerText: { flex: 1, color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    maxWidth: '100%',
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipText: { flexShrink: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  active: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  activeText: { color: colors.primaryInk, fontWeight: '700' },
  save: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  saveText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  disabled: { opacity: 0.5 },
});
