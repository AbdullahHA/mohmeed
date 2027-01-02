import React, { useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Pressable,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import Text from '../components/Text';
import OfflineBar from '../components/OfflineBar';
import BackButton, { HeaderButton, HeaderSpacer } from '../components/BackButton';
import StatusPill, { type StatusTone } from '../components/StatusPill';
import { useSheetSides } from '../lib/columns';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import { useRequireAccount } from '../hooks/useRequireAccount';
import EmptyState from '../components/EmptyState';
import {
  DOCUMENT_KIND_META,
  documentTripNote,
  getDocumentExpiryStatus,
  tripsAbroad,
  type DocumentExpiryStatus,
} from '../lib/personalDocuments';
import type { PersonalDocument, PersonalDocumentKind } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const KIND_ORDER: PersonalDocumentKind[] = ['passport', 'national_id', 'visa', 'insurance', 'other'];

function formatDate(date: Date) {
  // Build the YYYY-MM-DD string from local date parts, not toISOString()
  // (which converts to UTC first) — for anyone east of UTC (e.g. Saudi
  // Arabia, UTC+3) that silently shifts the picked date back by a day.
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return date.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' });
}

const STATUS_META: Record<DocumentExpiryStatus, { label: string }> = {
  valid: { label: 'سارية' },
  expiring_soon: { label: 'ينتهي قريبًا' },
  expired: { label: 'منتهي' },
};

const STATUS_TONE: Record<DocumentExpiryStatus, StatusTone> = {
  valid: 'done',
  expiring_soon: 'waiting',
  expired: 'refused',
};

export default function PersonalDocumentsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sides = useSheetSides();
  const { trips, personalDocuments, addPersonalDocument, updatePersonalDocument, removePersonalDocument, refreshReminders } = useAppState();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const { allDestinations } = useContent();
  const abroad = useMemo(() => tripsAbroad(trips, allDestinations), [trips, allDestinations]);

  const [formVisible, setFormVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [kind, setKind] = useState<PersonalDocumentKind>('passport');
  const [title, setTitle] = useState('');
  const [expiryDate, setExpiryDate] = useState<Date | null>(null);
  const [notes, setNotes] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const openAddForm = () => {
    setEditingId(null);
    setKind('passport');
    setTitle('');
    setExpiryDate(null);
    setNotes('');
    setFormVisible(true);
  };

  const openEditForm = (doc: PersonalDocument) => {
    setEditingId(doc.id);
    setKind(doc.kind);
    setTitle(doc.title);
    setExpiryDate(new Date(`${doc.expiryDate}T00:00:00`));
    setNotes(doc.notes ?? '');
    setFormVisible(true);
  };

  const original = personalDocuments.find((d) => d.id === editingId);
  const changed = original
    ? kind !== original.kind ||
      title.trim() !== original.title ||
      notes.trim() !== (original.notes ?? '') ||
      (!!expiryDate && formatDate(expiryDate) !== original.expiryDate)
    : !!(title.trim() || notes.trim() || expiryDate);

  const closeForm = () => {
    if (submitting) return;
    if (!changed) {
      setFormVisible(false);
      return;
    }
    Alert.alert('تطلع بدون حفظ؟', 'اللي كتبته ما انحفظ.', [
      { text: 'كمّل التعديل', style: 'cancel' },
      { text: 'اطلع بدون حفظ', style: 'destructive', onPress: () => setFormVisible(false) },
    ]);
  };

  const canSubmit = !!(title.trim() && expiryDate) && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit || !expiryDate) return;
    setSubmitting(true);
    const input = {
      kind,
      title: title.trim(),
      expiryDate: formatDate(expiryDate),
      notes: notes.trim() || null,
    };
    const ok = editingId ? await updatePersonalDocument(editingId, input) : await addPersonalDocument(input);
    setSubmitting(false);
    if (!ok) {
      Alert.alert('ما انحفظت الوثيقة', 'حاول مرة ثانية.');
      return;
    }
    setFormVisible(false);
    if (!editingId && profile) {
      void maybeRequestPushPermission(profile.id, 'انحفظت الوثيقة. فعّل الإشعارات عشان نذكّرك قبل ما تنتهي.', refreshReminders);
    }
  };

  const handleDelete = (doc: PersonalDocument) => {
    Alert.alert('حذف الوثيقة؟', `بتُحذف "${doc.title}" نهائيًا.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => removePersonalDocument(doc.id) },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>وثائقي الشخصية</Text>
        <HeaderButton icon="add" label="إضافة وثيقة" onPress={() => requireAccount('personalDocument', openAddForm)} />
      </View>
      <OfflineBar />

      {personalDocuments.length === 0 ? (
        <EmptyState
          icon="document-text-outline"
          title="ما أضفت أي وثيقة بعد"
          subtitle="أضف جواز سفرك أو تأشيرتك عشان نذكّرك قبل ما تنتهي صلاحيتها"
          actionLabel="أضف وثيقة"
          onAction={() => requireAccount('personalDocument', openAddForm)}
        />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
          <Text style={styles.privacyNote}>وثائقك ما تظهر لأحد من المستخدمين</Text>
          {personalDocuments.map((doc) => {
            const status = getDocumentExpiryStatus(doc.expiryDate);
            const meta = DOCUMENT_KIND_META[doc.kind];
            const forTrip = documentTripNote(doc, abroad);
            return (
              <TouchableOpacity
                key={doc.id}
                style={styles.row}
                activeOpacity={0.8}
                onPress={() => openEditForm(doc)}
              >
                <View style={styles.rowIcon}>
                  <Ionicons name={meta.icon} size={iconSize.md} color={colors.primaryInk} />
                </View>
                <View style={styles.textWrap}>
                  <Text style={styles.title}>{doc.title}</Text>
                  <Text style={styles.subtitle}>{formatDisplayDate(doc.expiryDate)}</Text>
                  {forTrip ? (
                    <View style={styles.forTrip}>
                      <StatusPill tone="waiting" label={forTrip.label} />
                      <Text style={styles.subtitle}>{forTrip.note}</Text>
                    </View>
                  ) : null}
                </View>
                {forTrip ? null : <StatusPill tone={STATUS_TONE[status]} label={STATUS_META[status].label} />}
                <TouchableOpacity
                  onPress={() => handleDelete(doc)}
                  activeOpacity={0.7}
                  hitSlop={14}
                  accessibilityLabel="حذف"
                >
                  <Ionicons name="trash-outline" size={iconSize.sm} color={colors.textFaint} />
                </TouchableOpacity>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <Modal visible={formVisible} transparent animationType="slide" onRequestClose={closeForm}>
        <Pressable style={[styles.backdrop, sides]} onPress={closeForm}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={styles.sheetHeader}>
                  <BackButton icon="close" onPress={closeForm} />
                  <Text style={styles.sheetTitle}>{editingId ? 'تعديل الوثيقة' : 'وثيقة جديدة'}</Text>
                  <HeaderSpacer />
                </View>

                <Text style={styles.label}>نوع الوثيقة</Text>
                <View style={styles.chipsRow}>
                  {KIND_ORDER.map((option) => {
                    const active = kind === option;
                    const optionMeta = DOCUMENT_KIND_META[option];
                    return (
                      <TouchableOpacity
                        key={option}
                        style={[styles.chip, active && styles.chipActive]}
                        activeOpacity={0.8}
                        onPress={() => setKind(option)}
                      >
                        <Ionicons
                          name={optionMeta.icon}
                          size={iconSize.xs}
                          color={active ? colors.primaryInk : colors.textMuted}
                        />
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{optionMeta.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.label}>العنوان</Text>
                <TextInput
                  style={styles.input}
                  placeholder="مثال: جواز السفر السعودي"
                  placeholderTextColor={colors.textFaint}
                  value={title}
                  onChangeText={setTitle}
                  textAlign="right"
                />

                <Text style={styles.label}>تاريخ الانتهاء</Text>
                <TouchableOpacity style={styles.input} activeOpacity={0.8} onPress={() => setShowDatePicker(true)}>
                  <Text style={expiryDate ? styles.dateValue : styles.datePlaceholder}>
                    {expiryDate ? formatDate(expiryDate) : 'اختر التاريخ'}
                  </Text>
                </TouchableOpacity>
                {showDatePicker ? (
                  <DateTimePicker
                    value={expiryDate ?? new Date()}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    locale="ar"
                    themeVariant={scheme}
                    onChange={(_event, selected) => {
                      if (Platform.OS === 'android') setShowDatePicker(false);
                      if (selected) setExpiryDate(selected);
                    }}
                  />
                ) : null}
                {showDatePicker && Platform.OS === 'ios' ? (
                  <TouchableOpacity
                    style={styles.pickerDoneButton}
                    onPress={() => {
                      setExpiryDate((current) => current ?? new Date());
                      setShowDatePicker(false);
                    }}
                  >
                    <Text style={styles.pickerDoneText}>تم</Text>
                  </TouchableOpacity>
                ) : null}

                <Text style={styles.label}>ملاحظات (اختياري)</Text>
                <TextInput
                  style={[styles.input, styles.notesInput]}
                  placeholder="أي تفاصيل إضافية"
                  placeholderTextColor={colors.textFaint}
                  value={notes}
                  onChangeText={setNotes}
                  textAlign="right"
                  multiline
                />

                <TouchableOpacity
                  style={[styles.submitButton, !canSubmit && styles.submitDisabled]}
                  activeOpacity={0.85}
                  disabled={!canSubmit}
                  onPress={handleSubmit}
                >
                  <Text style={styles.submitText}>حفظ</Text>
                </TouchableOpacity>
              </ScrollView>
            </KeyboardAvoidingView>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
  privacyNote: {
    color: colors.textFaint,
    fontSize: fontSize.small,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textWrap: { flex: 1 },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: 1 },
  forTrip: { alignItems: 'flex-end', gap: spacing.xs, marginTop: spacing.sm },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: maxWidth.sheet,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
    maxHeight: '88%',
  },
  sheetHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  sheetTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    fontWeight: '600',
    textAlign: 'right',
    marginBottom: spacing.xs,
    marginTop: spacing.md,
  },
  chipsRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  chip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.base, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.bodyLg,
    textAlign: 'right',
  },
  notesInput: { minHeight: 70, textAlignVertical: 'top' },
  dateValue: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right' },
  datePlaceholder: { color: colors.textFaint, fontSize: fontSize.bodyLg, textAlign: 'right' },
  pickerDoneButton: { alignSelf: 'flex-end', paddingVertical: spacing.sm, paddingHorizontal: spacing.md },
  pickerDoneText: { color: colors.primaryInk, fontWeight: '700', fontSize: fontSize.body },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
