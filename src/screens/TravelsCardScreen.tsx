import React, { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, PixelRatio, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { useNavigation } from '@react-navigation/native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { CARD_HEIGHT, CARD_WIDTH } from '../components/TripCard';
import TravelsCard from '../components/profile/TravelsCard';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useMyTravelStats } from '../hooks/useTravelStats';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { COUNTRIES, countOf } from '../lib/arabicCount';

/** The picture of your countries, ready to post. */
export default function TravelsCardScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const stats = useMyTravelStats();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  const scale = room ? Math.min(room.width / CARD_WIDTH, room.height / CARD_HEIGHT, 1) : 0;

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const uri = await captureRef(cardRef, {
        format: 'jpg',
        quality: 0.92,
        result: 'tmpfile',
        width: 1080 / PixelRatio.get(),
        height: 1920 / PixelRatio.get(),
      });
      logEvent('travels_card_shared', { countries: stats.countriesCount });
      await Sharing.shareAsync(uri, { dialogTitle: 'انشر بطاقة سفراتك' });
    } catch {
      Alert.alert('ما قدرنا نجهز البطاقة', 'حاول مرة ثانية.');
    } finally {
      setSharing(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>بطاقة سفراتي</Text>
        <HeaderSpacer />
      </View>
      <View
        style={styles.stage}
        onLayout={(e) => setRoom({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
      >
        {scale > 0 ? (
          <View
            style={[styles.preview, { width: CARD_WIDTH * scale, height: CARD_HEIGHT * scale }]}
            accessible
            accessibilityLabel={`بطاقة سفراتك: ${countOf(stats.countriesCount, COUNTRIES)}`}
          >
            {/* Only the preview is scaled down; the picture is taken at full size. */}
            <View style={[styles.fullSize, { transform: [{ scale }] }]}>
              <TravelsCard ref={cardRef} stats={stats} />
            </View>
          </View>
        ) : null}
      </View>
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.shareButton, sharing && styles.waiting]}
          activeOpacity={0.85}
          accessibilityRole="button"
          onPress={share}
          disabled={sharing}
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
      </View>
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
  stage: { flex: 1, margin: spacing.lg, alignItems: 'center', justifyContent: 'center' },
  preview: { borderRadius: radius.lg, overflow: 'hidden' },
  fullSize: { position: 'absolute', top: 0, left: 0, width: CARD_WIDTH, height: CARD_HEIGHT, transformOrigin: 'top left' },
  actions: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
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
});
