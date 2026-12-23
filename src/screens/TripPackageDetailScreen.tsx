import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  Image,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { heroDestination } from '../data/destinations';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { logEvent } from '../lib/analytics';
import type { TripPackageRow } from './TripPackagesScreen';
import type { RootStackParamList } from '../navigation/types';

// `TripPackageDetail` isn't in navigation/types.ts yet — the coordinating
// session wires new routes into RootStackParamList itself (see this
// screen's handoff note). Extending the param list locally keeps full
// type-safety on navigation calls without editing that shared file.
type ExtendedParamList = RootStackParamList & {
  TripPackages: undefined;
  TripPackageDetail: { packageId: string };
};
type Route = RouteProp<ExtendedParamList, 'TripPackageDetail'>;
type Nav = NativeStackNavigationProp<ExtendedParamList>;

export default function TripPackageDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { createTrip, addItineraryItem } = useAppState();
  const { destinations } = useContent();
  const { requireAccount } = useRequireAccount();
  const [pkg, setPkg] = useState<TripPackageRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(false);
      const { data, error } = await supabase
        .from('trip_packages')
        .select('id,title,description,destination_id,image_url,itinerary,category,is_active')
        .eq('id', route.params.packageId)
        .single();
      if (cancelled) return;
      if (error || !data) {
        setLoadError(true);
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

  const destination = pkg?.destination_id ? destinations.find((d) => d.id === pkg.destination_id) ?? null : null;
  const steps = pkg?.itinerary ?? [];

  const handleSave = () => {
    if (!pkg) return;
    requireAccount('trip', async () => {
      setSaving(true);
      const trip = await createTrip({
        title: pkg.title,
        destination: destination?.name ?? pkg.title,
        coverImage: pkg.image_url ? { uri: pkg.image_url } : destination?.image ?? heroDestination.image,
        startDate: '—',
        endDate: '—',
        memberIds: [],
        budgetTotal: 0,
        travelerType: null,
        needs: [],
        datesMode: 'exact',
        flexibleMonth: null,
        flexibleDays: null,
      });
      if (!trip) {
        setSaving(false);
        Alert.alert('تعذّر حفظ الخطة', 'حاول مرة ثانية.');
        return;
      }
      logEvent('trip_created_from_package', { tripId: trip.id, packageId: pkg.id });
      let failed = 0;
      for (const step of steps) {
        const added = await addItineraryItem(trip.id, {
          day: 'غير محدد',
          time: step.time ?? '—',
          title: step.title,
          note: step.description ?? undefined,
          itemDate: null,
          slot: null,
          placeId: null,
          kind: 'note',
        });
        if (!added) failed++;
      }
      setSaving(false);
      if (failed > 0) {
        Alert.alert('انحفظت الرحلة ناقصة', `${failed} من ${steps.length} خطوات ما انضافت للجدول. تقدر تضيفها من صفحة الرحلة.`);
      }
      navigation.replace('TripDetail', { tripId: trip.id });
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (loadError || !pkg) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
            <Ionicons name="arrow-forward" size={20} color={colors.text} />
          </TouchableOpacity>
          <View style={{ width: 20 }} />
        </View>
        <View style={styles.centerState}>
          <Text style={styles.emptyText}>تعذّر تحميل الباقة. تأكد من الاتصال وحاول مرة ثانية.</Text>
          <TouchableOpacity style={styles.retryBtn} activeOpacity={0.8} onPress={() => setRetryTick((t) => t + 1)}>
            <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.imageWrap}>
          <Image
            source={pkg.image_url ? { uri: pkg.image_url } : destination?.image ?? heroDestination.image}
            style={styles.image}
          />
          <View style={styles.imageOverlay} />
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            activeOpacity={0.85}
            accessibilityLabel="رجوع"
            hitSlop={8}
          >
            <Ionicons name="arrow-forward" size={20} color={colors.textOnPrimary} />
          </TouchableOpacity>
          {pkg.category ? (
            <View style={styles.imageBadge}>
              <Text style={styles.imageBadgeText}>{pkg.category}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.body}>
          <Text style={styles.title}>{pkg.title}</Text>
          {destination ? (
            <View style={styles.destRow}>
              <Ionicons name="location-outline" size={14} color={colors.textMuted} />
              <Text style={styles.subtitle}>{destination.name}</Text>
            </View>
          ) : null}
          {pkg.description ? <Text style={styles.description}>{pkg.description}</Text> : null}

          <Text style={styles.sectionTitle}>خطة الباقة</Text>
          {steps.length === 0 ? (
            <View style={styles.stepsCard}>
              <Text style={styles.emptyStepsText}>ما فيه خطوات مفصّلة لهذي الباقة بعد.</Text>
            </View>
          ) : (
            <View style={styles.stepsCard}>
              {steps.map((step, index) => (
                <View key={`${step.title}-${index}`} style={styles.stepRow}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepBadgeText}>{index + 1}</Text>
                  </View>
                  <View style={styles.stepBody}>
                    <Text style={styles.stepTitle}>{step.title}</Text>
                    {step.time ? <Text style={styles.stepTime}>{step.time}</Text> : null}
                    {step.description ? <Text style={styles.stepDescription}>{step.description}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          )}

          <TouchableOpacity
            style={[styles.saveButton, saving && styles.saveButtonDisabled]}
            activeOpacity={0.85}
            onPress={handleSave}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <>
                <Ionicons name="bookmark-outline" size={16} color={colors.textOnPrimary} />
                <Text style={styles.saveButtonText}>احفظ هالخطة</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  emptyText: { color: colors.textMuted, textAlign: 'center', paddingHorizontal: spacing.xl },
  retryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  retryBtnText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  imageWrap: { width: '100%', height: 220 },
  image: { width: '100%', height: '100%' },
  imageOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  backButton: {
    position: 'absolute',
    top: spacing.xl,
    right: spacing.lg,
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageBadge: {
    position: 'absolute',
    top: spacing.xl,
    left: spacing.lg,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  imageBadgeText: { color: colors.text, fontSize: fontSize.small, fontWeight: '700' },
  body: { padding: spacing.xl },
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
  stepsCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
    marginBottom: spacing.xl,
  },
  emptyStepsText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center' },
  stepRow: { flexDirection: 'row-reverse', gap: spacing.md },
  stepBadge: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { color: colors.primary, fontSize: fontSize.small, fontWeight: '700' },
  stepBody: { flex: 1, gap: 2 },
  stepTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  stepTime: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
  stepDescription: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', lineHeight: 19 },
  saveButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
  },
  saveButtonDisabled: { opacity: 0.7 },
  saveButtonText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
