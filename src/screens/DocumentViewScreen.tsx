import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, SafeAreaView, ScrollView, StyleSheet, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Text from '../components/Text';
import DangerButton from '../components/DangerButton';
import EmptyState from '../components/EmptyState';
import { Ionicons } from '@expo/vector-icons';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useTripMembers } from '../hooks/useTripMembers';
import { Alert } from '../lib/alert';
import { clearLeftoverFiles } from '../lib/leftoverFiles';
import { toIsoDate } from '../lib/tripDates';
import { supabase } from '../lib/supabase';
import { getTripDocumentSignedUrl, mapDocumentRow } from '../lib/tripDocuments';
import { forgetDocument, readSavedDocuments, readSavedPhoto, savePhoto } from '../lib/savedTripDocuments';
import { TRIP_DOCUMENT_KIND_LABELS, type TripDocument } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Route = RouteProp<RootStackParamList, 'DocumentView'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const SLOW_MS = 3000;

export default function DocumentViewScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [doc, setDoc] = useState<TripDocument | null>(null);
  // Null while it's on its way.
  const [image, setImage] = useState<{ uri: string } | 'failed' | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [deleting, setDeleting] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const { width, height } = useWindowDimensions();
  const { trips, removeItineraryItem } = useAppState();
  const { profile } = useAuth();

  const trip = trips.find((t) => t.id === route.params.tripId);
  const { isOrganizer } = useTripMembers(trip);
  const canDelete = !!doc && (doc.ownerId === profile?.id || (isOrganizer && doc.visibility === 'shared'));

  const handleDelete = () => {
    if (!doc) return;
    // What it added to the schedule, still as it was added.
    const day = doc.startsAt && toIsoDate(new Date(doc.startsAt));
    const inSchedule = (trip?.itinerary ?? []).filter(
      (i) => i.kind === doc.kind && i.title === doc.title && i.itemDate === day && i.addedBy === doc.ownerId
    );
    Alert.alert(
      'حذف المستند؟',
      `بيُحذف «${doc.title}»${doc.visibility === 'shared' ? ' عند الكل' : ''}.${inSchedule.length > 0 ? ' وينشال موعده من جدول الرحلة.' : ''}`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            const { data, error } = await supabase.from('trip_documents').delete().eq('id', doc.id).select('id');
            if (error || !data?.length) {
              setDeleting(false);
              Alert.alert('ما قدرنا نحذف المستند', 'تأكد من الاتصال وحاول مرة ثانية.');
              return;
            }
            if (profile) await forgetDocument(profile.id, doc.tripId, doc.id);
            clearLeftoverFiles().catch(() => {});
            for (const item of inSchedule) removeItineraryItem(doc.tripId, item.id);
            navigation.goBack();
          },
        },
      ]
    );
  };

  const { documentId, tripId } = route.params;
  const userId = profile?.id;
  useEffect(() => {
    if (!userId) return;
    let active = true;
    let shown: TripDocument | null = null;
    let photo: string | null = null;
    setStatus('loading');
    setImage(null);
    const noAnswer = () => {
      if (!active) return;
      setStatus(shown ? 'ready' : 'failed');
      if (!photo) setImage('failed');
    };
    // Without a connection a request can take half a minute to give up.
    const slow = setTimeout(noAnswer, SLOW_MS);
    (async () => {
      // The copy on the phone first, then the server's.
      const copy = (await readSavedDocuments(userId, tripId))?.find((d) => d.id === documentId) ?? null;
      photo = copy?.fileUrl ? await readSavedPhoto(userId, tripId, documentId) : null;
      if (!active) return;
      if (copy) {
        shown = copy;
        setDoc(copy);
        setStatus('ready');
        if (photo) setImage({ uri: photo });
      }
      const { data, error } = await supabase.from('trip_documents').select('*').eq('id', documentId).maybeSingle();
      if (!active) return;
      if (error) {
        noAnswer();
        return;
      }
      if (!data) {
        // Deleted since, by its owner or an organizer.
        forgetDocument(userId, tripId, documentId);
        setDoc(null);
        setStatus('missing');
        return;
      }
      const fresh = mapDocumentRow(data);
      shown = fresh;
      setDoc(fresh);
      setStatus('ready');
      if (!fresh.fileUrl || photo) return;
      const url = await getTripDocumentSignedUrl(fresh.fileUrl);
      if (!active) return;
      if (!url) {
        setImage('failed');
        return;
      }
      photo = url;
      setImage({ uri: url });
      savePhoto(userId, fresh, url);
    })().finally(() => clearTimeout(slow));
    return () => {
      active = false;
      clearTimeout(slow);
    };
  }, [documentId, tripId, userId, attempt]);

  const details = doc
    ? ([
        ['من', doc.data.airportFrom],
        ['إلى', doc.data.airportTo],
        ['رقم الرحلة', doc.data.flightNumber],
        ['البوابة', doc.data.gate],
        ['المقعد', doc.data.seat],
        ['العنوان', doc.data.address],
        ['الهاتف', doc.data.phone],
        ['رقم الحجز', doc.data.bookingRef],
        [
          doc.kind === 'flight' ? 'الإقلاع' : 'الدخول',
          doc.startsAt &&
            new Date(doc.startsAt).toLocaleString('ar-SA-u-ca-gregory-nu-latn', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              hour: 'numeric',
              minute: '2-digit',
            }),
        ],
      ].filter(([, value]) => value) as [string, string][])
    : [];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>{doc ? TRIP_DOCUMENT_KIND_LABELS[doc.kind] : ''}</Text>
        <HeaderSpacer />
      </View>

      {status === 'loading' ? (
        <ActivityIndicator color={colors.primaryInk} style={{ marginTop: spacing.xxl }} />
      ) : status === 'failed' ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّل المستند"
          subtitle="تأكد من الاتصال وحاول مرة ثانية."
          actionLabel="إعادة المحاولة"
          onAction={() => setAttempt((n) => n + 1)}
        />
      ) : !doc ? (
        <EmptyState icon="document-text-outline" title="ما لقينا المستند" subtitle="يمكن صاحبه أو منظّم الرحلة حذفه." />
      ) : (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={styles.title}>{doc.title}</Text>

          {details.length > 0 ? (
            <View style={styles.details}>
              {details.map(([label, value], index) => (
                <View key={label} style={[styles.detail, index > 0 && styles.detailBorder]}>
                  <Text style={styles.detailLabel}>{label}</Text>
                  <Text style={styles.detailValue}>{value}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {!doc.fileUrl ? (
            <Text style={styles.hint}>ما فيه صورة مرفقة</Text>
          ) : image === 'failed' ? (
            <View style={styles.photoFailed}>
              <Ionicons name="cloud-offline-outline" size={iconSize.xl} color={colors.textMuted} />
              <Text style={styles.hint}>الصورة تحتاج نت أول مرة، وبعدها تبقى محفوظة في جوالك.</Text>
              <TouchableOpacity style={styles.retry} activeOpacity={0.7} accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)}>
                <Text style={styles.retryText}>إعادة المحاولة</Text>
              </TouchableOpacity>
            </View>
          ) : image ? (
            <TouchableOpacity activeOpacity={0.9} accessibilityRole="button" accessibilityLabel="كبّر الصورة" onPress={() => setEnlarged(true)}>
              <Image source={image} style={styles.photo} resizeMode="contain" />
              <View style={styles.enlarge} pointerEvents="none">
                <Ionicons name="expand-outline" size={iconSize.md} color="#fff" />
              </View>
            </TouchableOpacity>
          ) : (
            <ActivityIndicator color={colors.primaryInk} />
          )}

          {canDelete ? (
            <DangerButton label="حذف المستند" icon="trash-outline" disabled={deleting} style={styles.delete} onPress={handleDelete} />
          ) : null}
        </ScrollView>
      )}

      {enlarged && image && image !== 'failed' ? (
        <Modal visible animationType="fade" onRequestClose={() => setEnlarged(false)}>
          <View style={styles.viewer}>
            <ScrollView maximumZoomScale={4} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false}>
              <Image source={image} style={{ width, height }} resizeMode="contain" />
            </ScrollView>
            <SafeAreaView style={styles.viewerTop} pointerEvents="box-none">
              <BackButton icon="close" variant="overlay" style={styles.viewerClose} onPress={() => setEnlarged(false)} />
            </SafeAreaView>
          </View>
        </Modal>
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
  body: { padding: spacing.gutter, gap: spacing.lg, paddingBottom: spacing.xxl },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  details: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    paddingHorizontal: spacing.md,
  },
  detail: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingVertical: spacing.sm },
  detailBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  detailLabel: { color: colors.textMuted, fontSize: fontSize.body },
  detailValue: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'left' },
  photo: { width: '100%', height: 360, borderRadius: radius.card, backgroundColor: colors.surfaceAlt },
  enlarge: {
    position: 'absolute',
    left: spacing.sm,
    bottom: spacing.sm,
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.overlay,
  },
  photoFailed: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl },
  hint: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 22, textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg },
  retryText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  delete: { alignSelf: 'stretch' },
  // Black only while the picture fills the screen.
  viewer: { flex: 1, backgroundColor: '#000' },
  viewerTop: { position: 'absolute', top: 0, left: 0, right: 0 },
  viewerClose: { alignSelf: 'flex-end', margin: spacing.lg },
});
