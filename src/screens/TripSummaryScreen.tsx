import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import { formatAmount, ownShare, tripCurrency } from '../lib/tripExpenses';
import { findDestinationByName } from '../lib/tripDestination';
import { ACTIVITIES, DAYS, STAMPS, wordFor } from '../lib/arabicCount';
import { getTripStats } from '../lib/tripStats';
import type { RootStackParamList } from '../navigation/types';
import { TripNotFound } from '../components/NotFound';

type Route = RouteProp<RootStackParamList, 'TripSummary'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function TripSummaryScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, publishTrip } = useAppState();
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const { allPlaces, allDestinations } = useContent();

  const trip = trips.find((t) => t.id === route.params.tripId);
  const [newStamps, setNewStamps] = useState<number | null>(null);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    if (!trip || !profile) return;
    const hasRealDates = /^\d{4}-\d{2}-\d{2}$/.test(trip.startDate) && /^\d{4}-\d{2}-\d{2}$/.test(trip.endDate);
    if (!hasRealDates) {
      setNewStamps(null);
      return;
    }
    supabase
      .from('visited_stamps')
      .select('destination_id', { count: 'exact' })
      .eq('profile_id', profile.id)
      .gte('visited_at', `${trip.startDate}T00:00:00`)
      .lte('visited_at', `${trip.endDate}T23:59:59`)
      .then(({ count }) => setNewStamps(count));
  }, [trip?.id, profile?.id]);

  if (!trip) {
    return <TripNotFound />;
  }

  const { dayCount, activityCount, km } = getTripStats(trip, allPlaces);
  const figures = [
    { value: dayCount, label: wordFor(dayCount, DAYS) },
    { value: activityCount, label: `${wordFor(activityCount, ACTIVITIES)} بالجدول` },
    { value: Math.round(km), label: 'كم بين الأماكن' },
    { value: newStamps ?? 0, label: wordFor(newStamps ?? 0, STAMPS) },
  ].filter((f) => f.value > 0);
  const total = trip.budgetItems.reduce((sum, b) => sum + b.amount, 0);
  const currency = tripCurrency(trip, phoneCurrency);
  const myShare = profile ? ownShare(trip, profile.id) : 0;

  const destination = findDestinationByName(allDestinations, trip.destination);

  const isOwner = profile?.id === trip.ownerId;

  const handleTogglePublish = async () => {
    if (!isOwner || publishing) return;
    setPublishing(true);
    const { error } = await publishTrip(trip.id, !trip.isPublished);
    setPublishing(false);
    if (error) Alert.alert(trip.isPublished ? 'ما انلغى النشر' : 'ما انتشر الجدول', error);
  };

  const handleWriteBlog = () => {
    navigation.navigate('AddTravelPost', {
      destinationId: destination?.id,
      caption: `كيف كانت رحلتي إلى ${trip.destination} 🧳`,
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>ملخص الرحلة</Text>
        <HeaderSpacer />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.heroTitle}>كيف كانت {trip.destination}؟</Text>
        <Text style={styles.heroSubtitle}>{trip.title}</Text>

        {figures.length > 0 ? (
          <View style={styles.statsGrid}>
            {figures.map((f) => (
              <View key={f.label} style={styles.statCard}>
                <Text style={styles.statValue}>{f.value.toLocaleString('en-US')}</Text>
                <Text style={styles.statLabel}>{f.label}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {total > 0 ? (
          <View style={styles.budgetCard}>
            <Ionicons name="wallet-outline" size={iconSize.sm} color={colors.textMuted} />
            <Text style={styles.budgetText}>
              نصيبك {formatAmount(myShare)} {currency.symbol}
              {formatAmount(total) !== formatAmount(myShare) ? ` من مصاريف الرحلة (${formatAmount(total)})` : ''}
            </Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={styles.primaryButton}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('TripCard', { tripId: trip.id })}
        >
          <Ionicons name="image-outline" size={iconSize.sm} color={colors.textOnPrimary} />
          <Text style={styles.primaryButtonText}>انشر بطاقة رحلتك</Text>
        </TouchableOpacity>

        {trip.memberIds.length > 1 ? (
          <TouchableOpacity
            style={styles.secondaryButton}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('CreateTrip', { sameGroupAs: trip.id })}
          >
            <Ionicons name="people-outline" size={iconSize.sm} color={colors.text} />
            <Text style={styles.secondaryButtonText}>رحلة ثانية مع نفس الشلة</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity style={styles.secondaryButton} activeOpacity={0.85} onPress={handleWriteBlog}>
          <Ionicons name="create-outline" size={iconSize.sm} color={colors.text} />
          <Text style={styles.secondaryButtonText}>انشر صورة من الرحلة</Text>
        </TouchableOpacity>

        {isOwner ? (
          <TouchableOpacity style={styles.secondaryButton} activeOpacity={0.85} onPress={handleTogglePublish} disabled={publishing}>
            <Ionicons
              name={trip.isPublished ? 'checkmark-circle' : 'megaphone-outline'}
              size={iconSize.sm}
              color={trip.isPublished ? colors.success : colors.text}
            />
            <Text style={[styles.secondaryButtonText, trip.isPublished && { color: colors.successDark }]}>
              {trip.isPublished ? 'الجدول منشور. ألغِ النشر' : 'انشر الجدول عشان الناس تنسخ خطتك'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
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
  body: { padding: spacing.xl, paddingBottom: spacing.xxl },
  heroTitle: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center' },
  heroSubtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginTop: spacing.xs, marginBottom: spacing.xl },
  statsGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  statCard: {
    // Two in a row, and the last one alone takes the whole row.
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  statValue: { color: colors.primaryInk, fontSize: fontSize.heading, fontWeight: '700' },
  statLabel: { color: colors.textMuted, fontSize: fontSize.base, marginTop: 4 },
  budgetCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.lg,
  },
  budgetText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  primaryButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    marginTop: spacing.xl,
  },
  primaryButtonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  secondaryButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  secondaryButtonText: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
