import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  Image,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import Text from '../components/Text';
import DangerButton from '../components/DangerButton';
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
  const { trips } = useAppState();
  const { profile } = useAuth();

  const trip = trips.find((t) => t.id === route.params.tripId);
  const { isOrganizer } = useTripMembers(trip);
  const canDelete = !!doc && (doc.ownerId === profile?.id || (isOrganizer && doc.visibility === 'shared'));

  const handleDelete = () => {
    if (!doc) return;
    const inSchedule = doc.startsAt && (doc.kind === 'flight' || doc.kind === 'stay');
    Alert.alert(
      'حذف المستند؟',
      `بيُحذف "${doc.title}"${doc.visibility === 'shared' ? ' عند كل الأعضاء' : ''}.${inSchedule ? ' موعده يبقى في جدول الرحلة، وتقدر تحذفه من هناك.' : ''}`,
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
              Alert.alert('تعذّر حذف المستند', 'تأكد من الاتصال وحاول مرة ثانية.');
              return;
            }
            if (profile) await forgetDocument(profile.id, doc.tripId, doc.id);
            if (doc.fileUrl) supabase.storage.from('trip-documents').remove([doc.fileUrl]).catch(() => {});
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

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton variant="overlay" onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>{doc ? TRIP_DOCUMENT_KIND_LABELS[doc.kind] : ''}</Text>
        <HeaderSpacer />
      </View>

      {status === 'loading' ? (
        <ActivityIndicator color={colors.primaryInk} style={{ marginTop: spacing.xxl }} />
      ) : status === 'failed' ? (
        <View style={styles.failed}>
          <Ionicons name="cloud-offline-outline" size={iconSize.xl} color="#fff" />
          <Text style={styles.failedText}>ما قدرنا نحمّل المستند. تأكد من الاتصال وحاول مرة ثانية.</Text>
          <TouchableOpacity hitSlop={12} activeOpacity={0.7} accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)}>
            <Text style={styles.retry}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : !doc ? (
        <Text style={styles.notFound}>تعذّر العثور على المستند</Text>
      ) : (
        <View style={styles.body}>
          <Text style={styles.title}>{doc.title}</Text>

          {doc.kind === 'flight' ? (
            <View style={styles.detailsCard}>
              {doc.data.airportFrom ? <Text style={styles.detailText}>من: {doc.data.airportFrom}</Text> : null}
              {doc.data.airportTo ? <Text style={styles.detailText}>إلى: {doc.data.airportTo}</Text> : null}
              {doc.data.flightNumber ? <Text style={styles.detailText}>رقم الرحلة: {doc.data.flightNumber}</Text> : null}
              {doc.data.gate ? <Text style={styles.detailText}>البوابة: {doc.data.gate}</Text> : null}
              {doc.data.seat ? <Text style={styles.detailText}>المقعد: {doc.data.seat}</Text> : null}
            </View>
          ) : null}

          {doc.kind === 'stay' ? (
            <View style={styles.detailsCard}>
              {doc.data.address ? <Text style={styles.detailText}>العنوان: {doc.data.address}</Text> : null}
              {doc.data.phone ? <Text style={styles.detailText}>الهاتف: {doc.data.phone}</Text> : null}
              {doc.data.bookingRef ? <Text style={styles.detailText}>رقم الحجز: {doc.data.bookingRef}</Text> : null}
            </View>
          ) : null}

          {doc.startsAt && (doc.kind === 'flight' || doc.kind === 'stay') ? (
            <Text style={styles.detailText}>
              {doc.kind === 'flight' ? 'الإقلاع: ' : 'الدخول: '}
              {new Date(doc.startsAt).toLocaleString('ar-SA-u-ca-gregory-nu-latn', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </Text>
          ) : null}

          {!doc.fileUrl ? (
            <Text style={styles.noImageHint}>ما فيه صورة مرفقة</Text>
          ) : image === 'failed' ? (
            <View style={styles.failed}>
              <Ionicons name="cloud-offline-outline" size={iconSize.xl} color="#fff" />
              <Text style={styles.failedText}>الصورة تحتاج نت أول مرة، وبعدها تبقى محفوظة في جوالك.</Text>
              <TouchableOpacity hitSlop={12} activeOpacity={0.7} accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)}>
                <Text style={styles.retry}>إعادة المحاولة</Text>
              </TouchableOpacity>
            </View>
          ) : image ? (
            <Image source={image} style={styles.fullImage} resizeMode="contain" />
          ) : (
            <ActivityIndicator color="#fff" />
          )}

          {canDelete ? (
            <DangerButton label="حذف المستند" icon="trash-outline" disabled={deleting} style={styles.delete} onPress={handleDelete} />
          ) : null}
        </View>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  notFound: { color: '#fff', textAlign: 'center', marginTop: spacing.xxl },
  failed: { alignItems: 'center', gap: spacing.md, padding: spacing.xl },
  failedText: { color: '#fff', fontSize: fontSize.body, lineHeight: 22, textAlign: 'center' },
  retry: { color: '#fff', fontSize: fontSize.body, fontWeight: '700', textDecorationLine: 'underline' },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  headerTitle: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { flex: 1, padding: spacing.lg, alignItems: 'center' },
  title: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center', marginBottom: spacing.md },
  detailsCard: {
    width: '100%',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.lg,
  },
  delete: { alignSelf: 'stretch', marginTop: spacing.lg },
  detailText: { color: '#fff', fontSize: fontSize.body, textAlign: 'right' },
  fullImage: { width: '100%', flex: 1, backgroundColor: '#fff', borderRadius: radius.md },
  noImageHint: { color: 'rgba(255,255,255,0.5)', fontSize: fontSize.body, marginTop: spacing.xxl },
});
