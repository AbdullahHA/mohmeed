import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import FormFooter from '../components/FormFooter';
import { useAuth } from '../context/AuthContext';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import CountryPickerModal from '../components/CountryPickerModal';
import { parseIsoDate, toIsoDate as formatDate } from '../lib/tripDates';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const GENDER_OPTIONS = ['ذكر', 'أنثى'];
const MARITAL_OPTIONS = ['أعزب', 'متزوج', 'مطلّق', 'أرمل'];

/** Every field says what it is for, so nobody fills one in for nothing. */
function FieldLabel({ label, why, onClear }: { label: string; why: string; onClear?: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label} (اختياري)</Text>
        {onClear ? (
          <TouchableOpacity hitSlop={12} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`امسح ${label}`} onPress={onClear}>
            <Text style={styles.clear}>امسح</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={styles.why}>{why}</Text>
    </>
  );
}

export default function PersonalInfoScreen() {
  const navigation = useNavigation<Nav>();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile, updateProfile } = useAuth();

  const [gender, setGender] = useState(profile?.gender ?? '');
  const [birthDate, setBirthDate] = useState<Date | null>(
    parseIsoDate(profile?.birthDate)
  );
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [nationality, setNationality] = useState(profile?.nationality ?? '');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [maritalStatus, setMaritalStatus] = useState(profile?.maritalStatus ?? '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(false);

  // The save bar is always on screen, so its ✓ has to go once something changes.
  useEffect(() => {
    setSavedTick(false);
  }, [gender, birthDate, nationality, maritalStatus]);

  const birthDay = birthDate ? formatDate(birthDate) : '';
  const dirty =
    !!profile &&
    (gender !== (profile.gender ?? '') ||
      birthDay !== (profile.birthDate ?? '') ||
      nationality !== (profile.nationality ?? '') ||
      maritalStatus !== (profile.maritalStatus ?? ''));
  useUnsavedChanges(dirty);

  const clearBirthDate = () => {
    setBirthDate(null);
    setShowDatePicker(false);
  };

  const handleSaveInfo = async () => {
    if (!profile || saving) return;
    setSaving(true);
    setSaveError(null);
    setSavedTick(false);
    const { error } = await updateProfile({
      gender: gender || null,
      birth_date: birthDay || null,
      nationality: nationality.trim() || null,
      marital_status: maritalStatus || null,
    });
    setSaving(false);
    if (error) {
      setSaveError('ما انحفظ. تأكد من اتصالك وحاول مرة ثانية');
      return;
    }
    setSavedTick(true);
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>بياناتي</Text>
        <HeaderSpacer />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.sectionHint}>كلها اختيارية، وما تظهر لأحد من المستخدمين. ولو وافقت على سند نرسل له جنسك وجنسيتك وعمرك التقريبي.</Text>

        <View style={styles.labelRow}>
          <Text style={styles.label}>البريد الإلكتروني</Text>
        </View>
        <View style={styles.readonlyRow}>
          <Text style={styles.readonlyText}>{profile?.email ?? '—'}</Text>
        </View>

        <FieldLabel label="الجنس" why="عشان يخاطبك سند صح" />
        <View style={styles.chipsRow}>
          {GENDER_OPTIONS.map((option) => (
            <TouchableOpacity
              key={option}
              style={[styles.chip, gender === option && styles.chipActive]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: gender === option }}
              onPress={() => setGender(gender === option ? '' : option)}
            >
              <Text style={[styles.chipText, gender === option && styles.chipTextActive]}>{option}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <FieldLabel label="تاريخ الميلاد" why="نهنيك بيومك، ونقترح لك اللي يناسب عمرك" onClear={birthDate ? clearBirthDate : undefined} />
        <TouchableOpacity style={styles.input} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`تاريخ الميلاد، ${birthDay || 'اختر التاريخ'}`} onPress={() => setShowDatePicker(true)}>
          <Text style={birthDate ? styles.dateValue : styles.datePlaceholder}>
            {birthDay || 'اختر التاريخ'}
          </Text>
        </TouchableOpacity>
        {showDatePicker ? (
          <DateTimePicker
            value={birthDate ?? new Date(2000, 0, 1)}
            mode="date"
            display={Platform.OS === 'ios' ? 'inline' : 'default'}
            locale="ar"
            themeVariant={scheme}
            maximumDate={new Date()}
            onChange={(_event, selected) => {
              if (Platform.OS === 'android') setShowDatePicker(false);
              if (selected) setBirthDate(selected);
            }}
          />
        ) : null}
        {showDatePicker && Platform.OS === 'ios' ? (
          <TouchableOpacity
            style={styles.pickerDoneButton}
            onPress={() => {
              // The wheel reports nothing until it's moved, so keep the day it shows.
              setBirthDate((current) => current ?? new Date(2000, 0, 1));
              setShowDatePicker(false);
            }}
          >
            <Text style={styles.pickerDoneText}>تم</Text>
          </TouchableOpacity>
        ) : null}

        <FieldLabel label="الجنسية" why="عشان يجاوبك سند عن التأشيرات صح" onClear={nationality ? () => setNationality('') : undefined} />
        <TouchableOpacity style={styles.input} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`الجنسية، ${nationality || 'اختر الجنسية'}`} onPress={() => setPickerOpen(true)}>
          <Text style={nationality ? styles.dateValue : styles.datePlaceholder}>
            {nationality || 'اختر الجنسية'}
          </Text>
        </TouchableOpacity>

        <FieldLabel label="الحالة الاجتماعية" why="نقترح وجهات تناسب العايلة أو الشلة" />
        <View style={styles.chipsRow}>
          {MARITAL_OPTIONS.map((option) => (
            <TouchableOpacity
              key={option}
              style={[styles.chip, maritalStatus === option && styles.chipActive]}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: maritalStatus === option }}
              onPress={() => setMaritalStatus(maritalStatus === option ? '' : option)}
            >
              <Text style={[styles.chipText, maritalStatus === option && styles.chipTextActive]}>
                {option}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <FormFooter
        label="حفظ"
        disabled={!dirty}
        loading={saving}
        error={saveError}
        success={savedTick ? 'تم الحفظ ✓' : null}
        onPress={handleSaveInfo}
      />

      <CountryPickerModal
        visible={pickerOpen}
        title="اختر الجنسية"
        onSelect={setNationality}
        onClose={() => setPickerOpen(false)}
      />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  sectionHint: {
    color: colors.textMuted,
    fontSize: fontSize.base,
    lineHeight: 20,
    textAlign: 'right',
    marginBottom: spacing.sm,
  },
  labelRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginBottom: spacing.xs,
    marginTop: spacing.xl,
  },
  label: { flexShrink: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  clear: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  why: { color: colors.textMuted, fontSize: fontSize.base, lineHeight: 20, textAlign: 'right', marginBottom: spacing.sm },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.bodyLg,
    textAlign: 'right',
  },
  readonlyRow: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  readonlyText: { color: colors.textMuted, fontSize: fontSize.bodyLg, textAlign: 'right' },
  dateValue: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right' },
  datePlaceholder: { color: colors.textFaint, fontSize: fontSize.bodyLg, textAlign: 'right' },
  pickerDoneButton: { alignSelf: 'flex-end', paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  pickerDoneText: { color: colors.primaryInk, fontSize: fontSize.bodyLg, fontWeight: '700' },
  chipsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
});
