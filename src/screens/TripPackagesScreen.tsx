import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ImageBackground,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, cardShadow, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import EmptyState from '../components/EmptyState';
import type { RootStackParamList } from '../navigation/types';

// `TripPackages`/`TripPackageDetail` aren't in navigation/types.ts yet — the
// coordinating session wires new routes into RootStackParamList itself (see
// this screen's handoff note). Extending the param list locally keeps full
// type-safety on navigation calls without editing that shared file.
type ExtendedParamList = RootStackParamList & {
  TripPackages: undefined;
  TripPackageDetail: { packageId: string };
};
type Nav = NativeStackNavigationProp<ExtendedParamList>;

// `trip_packages` is being added by another agent in parallel; this is the
// assumed shape (see the mobile agent's handoff report for the exact
// columns once the migration lands). A manually-typed row — rather than a
// generated Supabase type — so this screen doesn't block on that migration.
export type TripPackageStep = {
  title: string;
  description?: string | null;
  time?: string | null;
};

export type TripPackageRow = {
  id: string;
  title: string;
  description: string | null;
  destination_id: string | null;
  image_url: string | null;
  itinerary: TripPackageStep[] | null;
  category: string | null;
  is_active: boolean;
};

export default function TripPackagesScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations } = useContent();
  const [packages, setPackages] = useState<TripPackageRow[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadError(false);
      setPackages(null);
      const { data, error } = await supabase
        .from('trip_packages')
        .select('id,title,description,destination_id,image_url,itinerary,category,is_active')
        .eq('is_active', true);
      if (cancelled) return;
      if (error) {
        setLoadError(true);
        return;
      }
      setPackages((data ?? []) as TripPackageRow[]);
    })();
    return () => {
      cancelled = true;
    };
  }, [retryTick]);

  const destinationName = (id: string | null) => (id ? destinations.find((d) => d.id === id)?.name ?? null : null);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
          <Ionicons name="arrow-forward" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>باقات التجارب</Text>
        <View style={{ width: 20 }} />
      </View>

      {loadError ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyText}>تعذّر تحميل الباقات. تأكد من الاتصال وحاول مرة ثانية.</Text>
          <TouchableOpacity style={styles.retryBtn} activeOpacity={0.8} onPress={() => setRetryTick((t) => t + 1)}>
            <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : packages === null ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : packages.length === 0 ? (
        <EmptyState
          icon="bag-handle-outline"
          title="ما فيه باقات جاهزة حاليًا"
          subtitle="نجهّز لك باقات تجارب متكاملة — فندق، مطاعم، ومواصلات بخطة وحدة. ترقّب أول باقة قريبًا."
        />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
          {packages.map((pkg) => (
            <TouchableOpacity
              key={pkg.id}
              style={styles.card}
              activeOpacity={0.88}
              onPress={() => navigation.navigate('TripPackageDetail', { packageId: pkg.id })}
            >
              {pkg.image_url ? (
                <ImageBackground source={{ uri: pkg.image_url }} style={styles.cardImage}>
                  <View style={styles.cardOverlay} />
                  {pkg.category ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{pkg.category}</Text>
                    </View>
                  ) : null}
                  <View style={styles.cardTextWrap}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{pkg.title}</Text>
                    {pkg.description ? (
                      <Text style={styles.cardSubtitle} numberOfLines={2}>{pkg.description}</Text>
                    ) : null}
                  </View>
                </ImageBackground>
              ) : (
                <View style={[styles.cardImage, styles.cardFallback]}>
                  <View style={styles.cardFallbackTop}>
                    <Ionicons name="map-outline" size={28} color={colors.primary} />
                    {pkg.category ? (
                      <View style={styles.badgeFallback}>
                        <Text style={styles.badgeFallbackText}>{pkg.category}</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.cardTextWrap}>
                    <Text style={[styles.cardTitle, styles.cardTitleFallback]} numberOfLines={1}>{pkg.title}</Text>
                    {pkg.description ? (
                      <Text style={[styles.cardSubtitle, styles.cardSubtitleFallback]} numberOfLines={2}>
                        {pkg.description}
                      </Text>
                    ) : null}
                  </View>
                </View>
              )}
              {destinationName(pkg.destination_id) ? (
                <View style={styles.destRow}>
                  <Ionicons name="location-outline" size={13} color={colors.textMuted} />
                  <Text style={styles.destText}>{destinationName(pkg.destination_id)}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', flex: 1, textAlign: 'center' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  emptyText: { color: colors.textMuted, textAlign: 'center', paddingHorizontal: spacing.xl },
  retryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  retryBtnText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  card: {
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    ...cardShadow,
  },
  cardImage: { height: 170, justifyContent: 'flex-end' },
  cardFallback: { backgroundColor: colors.surfaceAlt, justifyContent: 'space-between', padding: spacing.md },
  cardFallbackTop: { flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'flex-start' },
  cardOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlay,
  },
  badge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  badgeText: { color: colors.text, fontSize: fontSize.small, fontWeight: '700' },
  badgeFallback: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
  },
  badgeFallbackText: { color: colors.primary, fontSize: fontSize.small, fontWeight: '700' },
  cardTextWrap: { padding: spacing.md },
  cardTitle: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  cardSubtitle: { color: 'rgba(255,255,255,0.88)', fontSize: fontSize.small, textAlign: 'right', marginTop: 4 },
  cardTitleFallback: { color: colors.text },
  cardSubtitleFallback: { color: colors.textMuted },
  destRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  destText: { color: colors.textMuted, fontSize: fontSize.small },
});
