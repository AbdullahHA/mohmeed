import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { fetchTripDocuments } from '../lib/tripDocuments';
import { readSavedDocuments, saveDocuments, savePoint } from '../lib/savedTripDocuments';
import DocumentSheet from '../components/trip/DocumentSheet';
import EmptyState from '../components/EmptyState';
import { useTripMembers } from '../hooks/useTripMembers';
import { formatClock } from '../lib/itineraryTime';
import { authenticateWithBiometrics } from '../lib/biometric';
import { TRIP_DOCUMENT_KIND_LABELS, type TripDocument, type TripDocumentKind } from '../types';
import { formatTripDate, toIsoDate } from '../lib/tripDates';
import type { RootStackParamList } from '../navigation/types';
import { TripNotFound } from '../components/NotFound';

type Route = RouteProp<RootStackParamList, 'Documents'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const KINDS: TripDocumentKind[] = ['flight', 'stay', 'ticket', 'personal'];
/** How long the server gets before the copy on the phone is called what it is. */
const SLOW_MS = 3000;

export default function DocumentsScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, addItineraryItem } = useAppState();
  const { profile } = useAuth();
  const trip = trips.find((t) => t.id === route.params.tripId);
  const { isViewer } = useTripMembers(trip);

  // Null until some answer arrives, so a list that didn't load never looks empty.
  const [docs, setDocs] = useState<TripDocument[] | null>(null);
  const [source, setSource] = useState<'server' | 'phone' | 'failed' | null>(null);
  const latestLoad = useRef(0);
  const [addingKind, setAddingKind] = useState<TripDocumentKind | null>(null);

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

  const handleSaved = (doc: TripDocument) => {
    const saved = [doc, ...(docs ?? []).filter((d) => d.id !== doc.id)];
    setDocs(saved);
    saveDocuments(profile.id, trip.id, saved, savePoint());
    // A private booking stays out of the schedule everyone sees.
    const { startsAt, kind } = doc;
    if (!startsAt || doc.visibility === 'private' || (kind !== 'flight' && kind !== 'stay')) return;
    const start = new Date(startsAt);
    Alert.alert('نضيفه لجدول الرحلة؟', `يطلع «${doc.title}» عند الكل يوم ${formatTripDate(toIsoDate(start))} الساعة ${formatClock(start)}.`, [
      { text: 'لا، خله هنا', style: 'cancel' },
      {
        text: 'أضفه للجدول',
        onPress: async () => {
          const added = await addItineraryItem(trip.id, {
            title: doc.title,
            itemDate: toIsoDate(start),
            time: formatClock(start),
            slot: null,
            placeId: null,
            kind,
          });
          if (!added) Alert.alert('ما قدرنا نضيفه للجدول', 'المستند محفوظ. تقدر تضيفه من صفحة الجدول.');
        },
      },
    ]);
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
        <Text style={styles.headerTitle}>مستندات الرحلة</Text>
        <HeaderSpacer />
      </View>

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
                <TouchableOpacity
                  style={styles.addButton}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`إضافة ${TRIP_DOCUMENT_KIND_LABELS[kind]}`}
                  onPress={() => setAddingKind(kind)}
                >
                  <Ionicons name="add" size={iconSize.md} color={colors.primaryInk} />
                  <Text style={styles.addText}>أضف</Text>
                </TouchableOpacity>
              </View>

              {kindDocs.length === 0 ? (
                <Text style={styles.emptyMuted}>ما فيه شي للحين</Text>
              ) : (
                kindDocs.map((doc) => (
                  <TouchableOpacity key={doc.id} style={styles.docCard} activeOpacity={0.85} accessibilityRole="button" onPress={() => handleOpenDoc(doc)}>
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

            </View>
          );
        })}
      </ScrollView>
      {addingKind ? (
        <DocumentSheet
          trip={trip}
          userId={profile.id}
          kind={addingKind}
          isViewer={isViewer}
          onClose={() => setAddingKind(null)}
          onSaved={handleSaved}
        />
      ) : null}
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
  kindHeaderRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  addButton: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.xs },
  addText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  kindTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700' },
  emptyMuted: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'center', paddingVertical: spacing.sm },
  docCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    minHeight: 48,
    padding: spacing.sm,
    marginTop: spacing.xs,
  },
  docTextWrap: { flex: 1 },
  docTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  docMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
