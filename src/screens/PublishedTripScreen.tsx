import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import NotFound from '../components/NotFound';
import PlaceImage from '../components/PlaceImage';
import PlanDays, { type PlanItem } from '../components/PlanDays';
import { PlanStartCard } from '../components/PlanStartSheet';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { Alert } from '../lib/alert';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useContentReport } from '../hooks/useContentReport';
import { supabase } from '../lib/supabase';
import { logEvent } from '../lib/analytics';
import { planLength } from '../lib/tripDates';
import { findDestinationByName, NEUTRAL_COVER } from '../lib/tripDestination';
import { BUDGET_CATEGORY_LABELS, type BudgetCategory } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Route = RouteProp<RootStackParamList, 'PublishedTrip'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

type Shares = { category: BudgetCategory; percent: number }[];
type Plan = {
  title: string;
  destination: string;
  coverUrl: string | null;
  ownerName: string;
  ownerId: string;
  items: PlanItem[];
  shares: Shares;
};

export default function PublishedTripScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(220);
  const { copyPublishedTrip } = useAppState();
  const { allDestinations } = useContent();
  const { profile } = useAuth();
  const report = useContentReport();
  const tripId = route.params.tripId;

  const [state, setState] = useState<'loading' | 'failed' | 'gone' | 'here'>('loading');
  const [plan, setPlan] = useState<Plan | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    const { data: trip, error } = await supabase.rpc('get_published_trip', { _trip_id: tripId });
    if (error || !trip) {
      setState(error ? 'failed' : 'gone');
      return;
    }
    setPlan({
      title: trip.title,
      destination: trip.destination,
      coverUrl: trip.cover_image_url,
      ownerName: trip.owner_name ?? 'مسافر',
      ownerId: trip.owner_id,
      items: (trip.items as any[]).map((row) => ({
        key: row.id,
        title: row.title,
        note: row.note,
        time: row.time ?? '',
        slot: row.slot,
        dayNumber: row.day_number,
        placeId: row.place_id,
      })),
      shares: trip.budget_shares as Shares,
    });
    logEvent('published_trip_viewed', { tripId });
    setState('here');
  }, [tripId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCopy = async (startDate: string | null) => {
    const { tripId: newTripId, error } = await copyPublishedTrip(tripId, startDate);
    if (error || !newTripId) {
      Alert.alert('ما قدرنا ننسخ الخطة', error ?? 'حاول مرة ثانية.');
      return;
    }
    navigation.replace('TripDetail', { tripId: newTripId });
  };

  if (state !== 'here' || !plan) {
    return state === 'gone' ? (
      <NotFound title="الرحلة مو متوفرة" subtitle="يمكن صاحبها ألغى نشرها" />
    ) : (
      <NotFound
        icon="cloud-offline-outline"
        title="ما قدرنا نفتح الرحلة"
        subtitle="تأكد من الاتصال وحاول مرة ثانية."
        loading={state === 'loading'}
        onRetry={load}
      />
    );
  }

  const mine = plan.ownerId === profile?.id;
  const cover = plan.coverUrl ? { uri: plan.coverUrl } : findDestinationByName(allDestinations, plan.destination)?.image ?? NEUTRAL_COVER;

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false}>
        <View style={[styles.cover, topImage.imageStyle]}>
          <PlaceImage source={cover} style={styles.photo} />
          <View style={styles.shade} />
          <BackButton variant="overlay" style={[styles.back, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />
          {mine ? null : (
            <HeaderButton
              variant="overlay"
              style={[styles.more, topImage.buttonsStyle]}
              icon="ellipsis-horizontal"
              label="إبلاغ أو حظر"
              onPress={() =>
                report.open({
                  userId: plan.ownerId,
                  name: plan.ownerName,
                  label: 'الرحلة',
                  content: { kind: 'published_trip', id: tripId, text: plan.title },
                })
              }
            />
          )}
          <View style={styles.coverText}>
            <Text style={styles.title}>{plan.title}</Text>
            <Text
              style={styles.subtitle}
              accessibilityRole="link"
              onPress={() => navigation.push('UserProfile', { userId: plan.ownerId })}
            >
              خطة <Text style={styles.owner}>{plan.ownerName}</Text> في {plan.destination}
            </Text>
          </View>
        </View>

        <View style={styles.body}>
          {mine ? null : <PlanStartCard title={plan.title} days={planLength(plan.items)} onStart={handleCopy} />}
          {plan.items.length === 0 ? (
            <Text style={styles.emptyText}>ما فيه جدول لهذي الرحلة للحين</Text>
          ) : (
            <PlanDays items={plan.items} />
          )}

          {plan.shares.length > 0 ? (
            <View style={styles.budget}>
              <Text style={styles.budgetTitle}>وين راحت الميزانية</Text>
              {plan.shares.map((b) => (
                <View key={b.category} style={styles.budgetRow}>
                  <Text style={styles.budgetLabel}>{BUDGET_CATEGORY_LABELS[b.category]}</Text>
                  <Text style={styles.budgetPercent}>{b.percent}%</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
      {topImage.statusBar}
      {report.sheet}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  cover: { width: '100%', justifyContent: 'flex-end' },
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  back: { position: 'absolute', right: spacing.lg },
  more: { position: 'absolute', left: spacing.lg },
  coverText: { padding: spacing.lg },
  title: { color: '#fff', fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: '#fff', fontSize: fontSize.body, textAlign: 'right', marginTop: spacing.xs, paddingVertical: spacing.sm },
  owner: { fontWeight: '700', textDecorationLine: 'underline' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  emptyText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.xl },
  budget: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  budgetTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  budgetRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: spacing.sm },
  budgetLabel: { color: colors.text, fontSize: fontSize.body },
  budgetPercent: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
