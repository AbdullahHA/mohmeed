import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Image,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import BackButton from '../components/BackButton';
import NotFound from '../components/NotFound';
import PlanDays from '../components/PlanDays';
import { PlanStartCard } from '../components/PlanStartSheet';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { planLength } from '../lib/tripDates';
import { NEUTRAL_COVER } from '../lib/tripDestination';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import { logEvent } from '../lib/analytics';
import type { TripPackageRow } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Route = RouteProp<RootStackParamList, 'TripPackageDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function TripPackageDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(220);
  const { createPlannedTrip } = useAppState();
  const { cityOf } = useContent();
  const [pkg, setPkg] = useState<TripPackageRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from('trip_packages')
        .select('id,title,description,destination_id,image_url,itinerary,category,is_active')
        .eq('id', route.params.packageId)
        .single();
      if (cancelled) return;
      if (error || !data) {
        setLoading(false);
        return;
      }
      setPkg(data as TripPackageRow);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [route.params.packageId, retryTick]);

  const destination = cityOf(pkg?.destination_id) ?? null;
  const steps = pkg?.itinerary ?? [];
  const days = planLength(steps.map((step) => ({ dayNumber: step.day })));

  const handleSave = async (startDate: string | null) => {
    if (!pkg) return;
    const trip = await createPlannedTrip(
      {
        title: pkg.title,
        destination: destination?.name ?? pkg.title,
        coverImage: pkg.image_url ? { uri: pkg.image_url } : destination?.image ?? NEUTRAL_COVER,
        days,
        items: steps.map((step) => ({ title: step.title, time: step.time ?? '', slot: null, placeId: null, kind: 'note', dayNumber: step.day ?? null })),
      },
      startDate
    );
    if (!trip) {
      Alert.alert('ما قدرنا ننشئ الرحلة', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    logEvent('trip_created_from_package', { tripId: trip.id, packageId: pkg.id });
    navigation.replace('TripDetail', { tripId: trip.id });
  };

  if (!pkg) {
    return (
      <NotFound
        icon="cloud-offline-outline"
        title="ما قدرنا نحمّل الخطة"
        subtitle="تأكد من الاتصال وحاول مرة ثانية."
        loading={loading}
        onRetry={() => setRetryTick((t) => t + 1)}
      />
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false}>
        <View style={[styles.imageWrap, topImage.imageStyle]}>
          <Image
            source={pkg.image_url ? { uri: pkg.image_url } : destination?.image ?? NEUTRAL_COVER}
            style={styles.image}
          />
          <View style={styles.imageOverlay} />
          <BackButton variant="overlay" style={[styles.backButton, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />
          {pkg.category ? (
            <View style={[styles.imageBadge, topImage.buttonsStyle]}>
              <Text style={styles.imageBadgeText}>{pkg.category}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.body}>
          <Text style={styles.title}>{pkg.title}</Text>
          {destination ? (
            <View style={styles.destRow}>
              <Ionicons name="location-outline" size={iconSize.xs} color={colors.textMuted} />
              <Text style={styles.subtitle}>{destination.name}</Text>
            </View>
          ) : null}
          {pkg.description ? <Text style={styles.description}>{pkg.description}</Text> : null}

          <View style={styles.start}>
            <PlanStartCard title={pkg.title} days={days} onStart={handleSave} />
          </View>

          <Text style={styles.sectionTitle}>الخطة</Text>
          {steps.length === 0 ? (
            <Text style={styles.emptyStepsText}>ما فيه خطوات مفصّلة لهذي الخطة للحين.</Text>
          ) : (
            <PlanDays
              items={steps.map((step, index) => ({ key: String(index), title: step.title, note: step.description, time: step.time ?? '', slot: null, dayNumber: step.day }))}
            />
          )}
        </View>
      </ScrollView>
      {topImage.statusBar}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  imageWrap: { width: '100%' },
  image: { width: '100%', height: '100%' },
  imageOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  backButton: { position: 'absolute', top: spacing.xl, right: spacing.lg },
  imageBadge: {
    position: 'absolute',
    top: spacing.xl,
    left: spacing.lg,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  imageBadgeText: { color: '#141a2b', fontSize: fontSize.small, fontWeight: '700' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  destRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, marginTop: spacing.xs },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  description: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', marginTop: spacing.md, lineHeight: 21 },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.subtitle,
    fontWeight: '700',
    textAlign: 'right',
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  start: { marginTop: spacing.lg },
  emptyStepsText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center' },
});
