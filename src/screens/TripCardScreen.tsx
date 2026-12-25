import React, { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, PixelRatio, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import TripCard, { CARD_HEIGHT, CARD_WIDTH } from '../components/TripCard';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { formatTripDateRange } from '../lib/tripDates';
import { findDestinationByName } from '../lib/tripDestination';
import { getTripStats } from '../lib/tripStats';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import type { RootStackParamList } from '../navigation/types';

export default function TripCardScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'TripCard'>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips } = useAppState();
  const { allPlaces, allDestinations } = useContent();

  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [ownPhoto, setOwnPhoto] = useState<string | null>(null);
  const [photoReady, setPhotoReady] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);

  const trip = trips.find((t) => t.id === route.params.tripId);

  const changePhoto = (uri: string | null) => {
    if (uri === ownPhoto) return;
    setPhotoReady(false);
    setOwnPhoto(uri);
  };

  const pickPhoto = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      const uri = result.canceled ? null : result.assets?.[0]?.uri;
      if (uri) changePhoto(uri);
    } catch {
      Alert.alert('ما قدرنا نفتح صورك', 'حاول مرة ثانية.');
    }
  };

  const share = async () => {
    if (!trip || sharing) return;
    setSharing(true);
    try {
      const uri = await captureRef(cardRef, {
        format: 'jpg',
        quality: 0.92,
        result: 'tmpfile',
        width: 1080 / PixelRatio.get(),
        height: 1920 / PixelRatio.get(),
      });
      logEvent('trip_card_shared', { tripId: trip.id, ownPhoto: !!ownPhoto });
      await Sharing.shareAsync(uri, { dialogTitle: 'انشر بطاقة رحلتك' });
    } catch {
      Alert.alert('ما قدرنا نجهز البطاقة', 'حاول مرة ثانية.');
    } finally {
      setSharing(false);
    }
  };

  const scale = room ? Math.min(room.width / CARD_WIDTH, room.height / CARD_HEIGHT, 1) : 0;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>بطاقة رحلتك</Text>
        <HeaderSpacer />
      </View>

      {!trip ? (
        <Text style={styles.notFound}>لم يتم العثور على الرحلة</Text>
      ) : (
        <>
          <View
            style={styles.stage}
            onLayout={(e) => setRoom({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
          >
            {scale > 0 ? (
              <View
                style={[styles.preview, { width: CARD_WIDTH * scale, height: CARD_HEIGHT * scale }]}
                accessible
                accessibilityLabel={`بطاقة رحلتك إلى ${trip.destination}`}
              >
                {/* Only the preview is scaled down; the picture is taken at full size. */}
                <View style={[styles.fullSize, { transform: [{ scale }] }]}>
                  <TripCard
                    ref={cardRef}
                    destination={trip.destination}
                    dates={trip.startDate === '—' ? null : formatTripDateRange(trip.startDate, trip.endDate)}
                    stats={getTripStats(trip, allPlaces)}
                    photo={ownPhoto ? { uri: ownPhoto } : trip.coverImage}
                    destinationId={findDestinationByName(allDestinations, trip.destination)?.id}
                    onPhotoLoad={() => setPhotoReady(true)}
                  />
                </View>
              </View>
            ) : null}
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.shareButton, (!photoReady || sharing) && styles.waiting]}
              activeOpacity={0.85}
              onPress={share}
              disabled={!photoReady || sharing}
            >
              {sharing ? (
                <ActivityIndicator color={colors.textOnPrimary} />
              ) : (
                <>
                  <Ionicons name="share-outline" size={iconSize.md} color={colors.textOnPrimary} />
                  <Text style={styles.shareText}>انشر أو احفظ الصورة</Text>
                </>
              )}
            </TouchableOpacity>
            <View style={styles.photoRow}>
              <TouchableOpacity style={styles.photoButton} activeOpacity={0.85} onPress={pickPhoto} disabled={sharing}>
                <Ionicons name="images-outline" size={iconSize.sm} color={colors.text} />
                <Text style={styles.photoText}>{ownPhoto ? 'غيّر الصورة' : 'حط صورتك'}</Text>
              </TouchableOpacity>
              {ownPhoto ? (
                <TouchableOpacity style={styles.photoButton} activeOpacity={0.85} onPress={() => changePhoto(null)} disabled={sharing}>
                  <Ionicons name="refresh-outline" size={iconSize.sm} color={colors.text} />
                  <Text style={styles.photoText}>صورة الوجهة</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    notFound: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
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
    stage: { flex: 1, margin: spacing.lg, alignItems: 'center', justifyContent: 'center' },
    preview: { borderRadius: radius.lg, overflow: 'hidden' },
    fullSize: { position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT, transformOrigin: 'top left' },
    actions: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.sm },
    shareButton: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      minHeight: 50,
      borderRadius: radius.button,
      backgroundColor: colors.primary,
    },
    waiting: { opacity: 0.6 },
    shareText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
    photoRow: { flexDirection: 'row-reverse', gap: spacing.sm },
    photoButton: {
      flex: 1,
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      minHeight: 44,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceAlt,
    },
    photoText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  });
