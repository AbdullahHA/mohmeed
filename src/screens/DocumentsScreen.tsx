import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TextInput,
  TouchableOpacity,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import {
  fetchTripDocuments,
  mapDocumentRow,
  pickTripDocumentImage,
  toLocalDateTime,
  uploadTripDocumentImage,
} from '../lib/tripDocuments';
import { readSavedDocuments, saveDocuments, savePoint } from '../lib/savedTripDocuments';
import EmptyState from '../components/EmptyState';
import { authenticateWithBiometrics } from '../lib/biometric';
import { TRIP_DOCUMENT_KIND_LABELS, type TripDocument, type TripDocumentKind, type TripDocumentVisibility } from '../types';
import { formatTripDate, parseIsoDate, toIsoDate } from '../lib/tripDates';
import type { ImagePickerAsset } from 'expo-image-picker';
import type { RootStackParamList } from '../navigation/types';
import { TripNotFound } from '../components/NotFound';

type Route = RouteProp<RootStackParamList, 'Documents'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const KINDS: TripDocumentKind[] = ['flight', 'stay', 'ticket', 'personal'];
/** How long the server gets before the copy on the phone is called what it is. */
const SLOW_MS = 3000;
const WEEKDAY = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function formatTime(date: Date): string {
  return date.toLocaleTimeString('ar-SA-u-ca-gregory-nu-latn', { hour: 'numeric', minute: '2-digit' });
}

export default function DocumentsScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, addItineraryItem } = useAppState();
  const { profile } = useAuth();
  const trip = trips.find((t) => t.id === route.params.tripId);

  // Null until some answer arrives, so a list that didn't load never looks empty.
  const [docs, setDocs] = useState<TripDocument[] | null>(null);
  const [source, setSource] = useState<'server' | 'phone' | 'failed' | null>(null);
  const latestLoad = useRef(0);
  const [addingKind, setAddingKind] = useState<TripDocumentKind | null>(null);
  const [title, setTitle] = useState('');
  const [visibility, setVisibility] = useState<TripDocumentVisibility>('shared');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [image, setImage] = useState<ImagePickerAsset | null>(null);
  const [saving, setSaving] = useState(false);
  const [startsAt, setStartsAt] = useState<Date | null>(null);
  const [picker, setPicker] = useState<'date' | 'time' | null>(null);

  const loadDocs = async () => {
    if (!trip || !profile) return;
    const run = ++latestLoad.current;
    const isLatest = () => run === latestLoad.current;
    let answered = false;
    const saved = readSavedDocuments(profile.id, trip.id).then((copy) => {
      if (copy && !answered && isLatest()) setDocs(copy);
      return copy;
    });
    const noAnswer = async () => {
      const copy = await saved;
      if (!answered && isLatest()) setSource(copy ? 'phone' : 'failed');
    };
    // Without a connection the request can take half a minute to give up.
    const slow = setTimeout(noAnswer, SLOW_MS);
    const fresh = await fetchTripDocuments(profile.id, trip.id);
    clearTimeout(slow);
    if (!fresh) {
      await noAnswer();
      return;
    }
    answered = true;
    if (!isLatest()) return;
    setDocs(fresh);
    setSource('server');
  };

  // Again on the way back, since a document can be deleted on its own page.
  useFocusEffect(
    useCallback(() => {
      loadDocs();
      return () => {
        latestLoad.current += 1;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trip?.id, profile?.id])
  );

  if (!trip || !profile) {
    return <TripNotFound />;
  }

  const resetForm = () => {
    setAddingKind(null);
    setTitle('');
    setFields({});
    setImage(null);
    setVisibility('shared');
    setStartsAt(null);
    setPicker(null);
  };

  // Opens on the trip's first day, at noon.
  const defaultBookingStart = () => {
    const date = parseIsoDate(trip.startDate) ?? new Date();
    date.setHours(12, 0, 0, 0);
    return date;
  };

  const handlePickImage = async () => {
    try {
      const picked = await pickTripDocumentImage();
      if (picked) setImage(picked);
    } catch {
      Alert.alert('تعذّر فتح الصورة', 'حاول مرة ثانية');
    }
  };

  const handleSave = async () => {
    if (!addingKind || !title.trim() || saving) return;
    const bookingStart = addingKind === 'flight' || addingKind === 'stay' ? startsAt : null;
    const savedVisibility: TripDocumentVisibility = addingKind === 'personal' ? 'private' : visibility;
    setSaving(true);
    let imagePath: string | null = null;
    if (image) {
      try {
        imagePath = await uploadTripDocumentImage(trip.id, profile.id, savedVisibility, image);
      } catch {
        setSaving(false);
        Alert.alert('تعذّر رفع الصورة', 'المستند ما انحفظ. حاول مرة ثانية.');
        return;
      }
    }
    const { data, error } = await supabase
      .from('trip_documents')
      .insert({
        trip_id: trip.id,
        owner_id: profile.id,
        kind: addingKind,
        visibility: savedVisibility,
        title: title.trim(),
        data: bookingStart ? { ...fields, startsAt: toLocalDateTime(bookingStart) } : fields,
        file_url: imagePath,
        starts_at: bookingStart?.toISOString() ?? null,
      })
      .select()
      .single();
    setSaving(false);
    if (error || !data) {
      if (imagePath) supabase.storage.from('trip-documents').remove([imagePath]);
      Alert.alert('تعذّر الحفظ', 'حاول مرة ثانية');
      return;
    }
    const saved = [mapDocumentRow(data), ...(docs ?? [])];
    setDocs(saved);
    saveDocuments(profile.id, trip.id, saved, savePoint());

    if (bookingStart && (addingKind === 'flight' || addingKind === 'stay')) {
      const added = await addItineraryItem(trip.id, {
        day: WEEKDAY[bookingStart.getDay()],
        time: formatTime(bookingStart),
        title: title.trim(),
        itemDate: toIsoDate(bookingStart),
        slot: null,
        placeId: null,
        kind: addingKind,
      });
      if (!added) Alert.alert('انحفظ المستند', 'بس ما قدرنا نضيفه لجدول الرحلة. أضفه للجدول بنفسك.');
    }
    resetForm();
  };

  const handleOpenDoc = async (doc: TripDocument) => {
    if (doc.visibility === 'private' && doc.ownerId === profile.id) {
      const ok = await authenticateWithBiometrics();
      if (!ok) return;
    }
    navigation.navigate('DocumentView', { documentId: doc.id, tripId: trip.id });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>مستنداتي</Text>
        <HeaderSpacer />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {docs && source === 'phone' ? (
          <View style={styles.offlineNote} accessibilityLiveRegion="polite">
            <Ionicons name="cloud-done-outline" size={iconSize.md} color={colors.textOnSoft} />
            <Text style={styles.offlineText}>بدون نت، ومستنداتك محفوظة في جوالك</Text>
          </View>
        ) : null}
        {!docs && source !== 'failed' ? <ActivityIndicator color={colors.primaryInk} style={styles.loading} /> : null}
        {!docs && source === 'failed' ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّل مستنداتك"
            subtitle="تأكد من الاتصال وحاول مرة ثانية. مستنداتك ما راحت."
            actionLabel="إعادة المحاولة"
            onAction={() => {
              setSource(null);
              loadDocs();
            }}
          />
        ) : null}
        {!docs ? null : KINDS.map((kind) => {
          const kindDocs = docs.filter((d) => d.kind === kind);
          return (
            <View key={kind} style={styles.kindSection}>
              <View style={styles.kindHeaderRow}>
                <Text style={styles.kindTitle}>{TRIP_DOCUMENT_KIND_LABELS[kind]}</Text>
                <TouchableOpacity activeOpacity={0.8} onPress={() => {
                    const next = addingKind === kind ? null : kind;
                    resetForm();
                    setAddingKind(next);
                  }}
                    hitSlop={12}
                    accessibilityLabel={addingKind === kind ? 'إغلاق' : 'إضافة مستند'}>
                  <Ionicons name={addingKind === kind ? 'close-circle' : 'add-circle-outline'} size={iconSize.lg} color={colors.primaryInk} />
                </TouchableOpacity>
              </View>

              {kindDocs.length === 0 ? (
                <Text style={styles.emptyMuted}>ما فيه مستندات بعد</Text>
              ) : (
                kindDocs.map((doc) => (
                  <TouchableOpacity key={doc.id} style={styles.docCard} activeOpacity={0.85} onPress={() => handleOpenDoc(doc)}>
                    <Ionicons
                      name={doc.visibility === 'private' ? 'lock-closed' : 'document-text-outline'}
                      size={iconSize.md}
                      color={colors.textMuted}
                    />
                    <View style={styles.docTextWrap}>
                      <Text style={styles.docTitle}>{doc.title}</Text>
                      {doc.kind === 'flight' && doc.data.airportFrom ? (
                        <Text style={styles.docMeta}>{doc.data.airportFrom} ← {doc.data.airportTo}</Text>
                      ) : null}
                      {doc.kind === 'flight' && (doc.data.gate || doc.data.seat) ? (
                        <Text style={styles.docMeta}>
                          {[doc.data.gate && `بوابة ${doc.data.gate}`, doc.data.seat && `مقعد ${doc.data.seat}`].filter(Boolean).join('، ')}
                        </Text>
                      ) : null}
                      {doc.kind === 'stay' && doc.data.address ? <Text style={styles.docMeta}>{doc.data.address}</Text> : null}
                    </View>
                  </TouchableOpacity>
                ))
              )}

              {addingKind === kind ? (
                <View style={styles.addForm}>
                  <TextInput
                    style={styles.input}
                    placeholder="العنوان"
                    placeholderTextColor={colors.textFaint}
                    value={title}
                    onChangeText={setTitle}
                    textAlign="right"
                  />

                  {kind === 'flight' ? (
                    <>
                      <TextInput
                        style={styles.input}
                        placeholder="من مطار"
                        placeholderTextColor={colors.textFaint}
                        value={fields.airportFrom ?? ''}
                        onChangeText={(v) => setFields((p) => ({ ...p, airportFrom: v }))}
                        textAlign="right"
                      />
                      <TextInput
                        style={styles.input}
                        placeholder="إلى مطار"
                        placeholderTextColor={colors.textFaint}
                        value={fields.airportTo ?? ''}
                        onChangeText={(v) => setFields((p) => ({ ...p, airportTo: v }))}
                        textAlign="right"
                      />
                      <TextInput
                        style={styles.input}
                        placeholder="رقم الرحلة"
                        placeholderTextColor={colors.textFaint}
                        value={fields.flightNumber ?? ''}
                        onChangeText={(v) => setFields((p) => ({ ...p, flightNumber: v }))}
                        textAlign="right"
                      />
                    </>
                  ) : null}

                  {kind === 'stay' ? (
                    <TextInput
                      style={styles.input}
                      placeholder="العنوان"
                      placeholderTextColor={colors.textFaint}
                      value={fields.address ?? ''}
                      onChangeText={(v) => setFields((p) => ({ ...p, address: v }))}
                      textAlign="right"
                    />
                  ) : null}

                  {kind === 'flight' || kind === 'stay' ? (
                    <>
                      <View style={styles.whenRow}>
                        {(['date', 'time'] as const).map((mode) => (
                          <TouchableOpacity
                            key={mode}
                            style={[styles.input, styles.whenField]}
                            activeOpacity={0.8}
                            onPress={() => {
                              setStartsAt((current) => current ?? defaultBookingStart());
                              setPicker(picker === mode ? null : mode);
                            }}
                          >
                            <Text style={startsAt ? styles.whenValue : styles.whenPlaceholder}>
                              {!startsAt
                                ? mode === 'date'
                                  ? kind === 'flight' ? 'تاريخ الإقلاع' : 'تاريخ الدخول'
                                  : 'الوقت'
                                : mode === 'date'
                                  ? formatTripDate(toIsoDate(startsAt))
                                  : formatTime(startsAt)}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      {picker ? (
                        <DateTimePicker
                          key={picker}
                          value={startsAt ?? defaultBookingStart()}
                          mode={picker}
                          display={Platform.OS === 'ios' ? (picker === 'date' ? 'inline' : 'spinner') : 'default'}
                          locale="ar"
                          themeVariant={scheme}
                          onChange={(_event, selected) => {
                            if (Platform.OS === 'android') setPicker(null);
                            if (selected) setStartsAt(selected);
                          }}
                        />
                      ) : null}
                    </>
                  ) : null}

                  {kind !== 'personal' ? (
                    <View style={styles.visibilityRow}>
                      {(['shared', 'private'] as const).map((v) => (
                        <TouchableOpacity
                          key={v}
                          style={[styles.visChip, visibility === v && styles.visChipActive]}
                          onPress={() => setVisibility(v)}
                        >
                          <Text style={[styles.visChipText, visibility === v && styles.visChipTextActive]}>
                            {v === 'shared' ? 'يشوفه الكل' : 'خاص فيني'}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : (
                    <Text style={styles.lockedHint}>هذا القسم مقفل عليك بس تلقائيًا</Text>
                  )}

                  <TouchableOpacity style={styles.imagePickButton} activeOpacity={0.8} onPress={handlePickImage} disabled={saving}>
                    <Ionicons name="image-outline" size={iconSize.sm} color={colors.primaryInk} />
                    <Text style={styles.imagePickText}>{image ? 'تم اختيار صورة' : 'أضف صورة'}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.saveButton, !title.trim() && styles.saveDisabled]}
                    activeOpacity={0.85}
                    disabled={!title.trim() || saving}
                    onPress={handleSave}
                  >
                    <Text style={styles.saveButtonText}>{saving ? 'جاري الحفظ...' : 'حفظ'}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          );
        })}
      </ScrollView>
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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  loading: { paddingVertical: spacing.xxl },
  offlineNote: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  offlineText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  kindSection: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  whenRow: { flexDirection: 'row-reverse', gap: spacing.sm },
  whenField: { flex: 1, justifyContent: 'center' },
  whenValue: { color: colors.text, fontSize: fontSize.base, textAlign: 'right' },
  whenPlaceholder: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'right' },
  kindHeaderRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  kindTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700' },
  emptyMuted: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'center', paddingVertical: spacing.sm },
  docCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginTop: spacing.xs,
  },
  docTextWrap: { flex: 1 },
  docTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  docMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  addForm: { gap: spacing.sm, marginTop: spacing.md },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    fontSize: fontSize.body,
    textAlign: 'right',
  },
  visibilityRow: { flexDirection: 'row-reverse', gap: spacing.sm },
  visChip: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  visChipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  visChipText: { color: colors.text, fontSize: fontSize.base, fontWeight: '700' },
  visChipTextActive: { color: colors.primaryInk },
  lockedHint: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right' },
  imagePickButton: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-end' },
  imagePickText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
  saveButton: { backgroundColor: colors.primary, borderRadius: radius.button, paddingVertical: spacing.sm, alignItems: 'center' },
  saveDisabled: { opacity: 0.5 },
  saveButtonText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
});
