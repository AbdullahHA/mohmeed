import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import Text from '../components/Text';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { useContent } from '../context/ContentContext';
import { supabase } from '../lib/supabase';
import { getTripStats } from '../lib/tripStats';
import type { RootStackParamList } from '../navigation/types';

type Route = RouteProp<RootStackParamList, 'TripSummary'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function TripSummaryScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, publishTrip } = useAppState();
  const { profile } = useAuth();
  const { currency } = useRegion();
  const { places, destinations } = useContent();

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
      .then(({ count }) => setNewStamps(count ?? 0));
  }, [trip?.id, profile?.id]);

  if (!trip) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.notFound}>لم يتم العثور على الرحلة</Text>
      </SafeAreaView>
    );
  }

  const { dayCount, placeCount, km: totalKm } = getTripStats(trip, places);
  const spent = trip.budgetItems.reduce((sum, b) => sum + b.amount, 0);

  const destination = destinations.find((d) => d.name === trip.destination);

  const isOwner = profile?.id === trip.ownerId;

  const handleTogglePublish = async () => {
    if (!isOwner || publishing) return;
    setPublishing(true);
    const { error } = await publishTrip(trip.id, !trip.isPublished);
    setPublishing(false);
    if (error) Alert.alert('صار خطأ', error);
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
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="إغلاق" hitSlop={12}>
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>ملخص الرحلة</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.heroTitle}>كيف كانت {trip.destination}؟</Text>
        <Text style={styles.heroSubtitle}>{trip.title}</Text>

        <View style={styles.statsGrid}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{dayCount > 0 ? dayCount : '—'}</Text>
            <Text style={styles.statLabel}>أيام</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{placeCount}</Text>
            <Text style={styles.statLabel}>مكان بالجدول</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{totalKm > 0 ? totalKm.toFixed(0) : '—'}</Text>
            <Text style={styles.statLabel}>كم بين الأماكن</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{newStamps !== null ? newStamps : '—'}</Text>
            <Text style={styles.statLabel}>ختم جديد</Text>
          </View>
        </View>

        {spent > 0 ? (
          <View style={styles.budgetCard}>
            <Ionicons name="wallet-outline" size={16} color={colors.textMuted} />
            <Text style={styles.budgetText}>صرفت {spent.toLocaleString('en-US')} {currency.symbol} على الرحلة</Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={styles.primaryButton}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('TripCard', { tripId: trip.id })}
        >
          <Ionicons name="image-outline" size={16} color={colors.textOnPrimary} />
          <Text style={styles.primaryButtonText}>انشر بطاقة رحلتك</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.secondaryButton} activeOpacity={0.85} onPress={handleWriteBlog}>
          <Ionicons name="create-outline" size={16} color={colors.text} />
          <Text style={styles.secondaryButtonText}>اكتب مدونة عن الرحلة</Text>
        </TouchableOpacity>

        {isOwner ? (
          <TouchableOpacity style={styles.secondaryButton} activeOpacity={0.85} onPress={handleTogglePublish} disabled={publishing}>
            <Ionicons
              name={trip.isPublished ? 'checkmark-circle' : 'megaphone-outline'}
              size={16}
              color={trip.isPublished ? colors.success : colors.text}
            />
            <Text style={[styles.secondaryButtonText, trip.isPublished && { color: colors.success }]}>
              {trip.isPublished ? 'الجدول منشور — غيّر إلى خاص' : 'انشر الجدول عشان الناس تنسخ خطتك'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  notFound: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { padding: spacing.xl, paddingBottom: spacing.xxl },
  heroTitle: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center' },
  heroSubtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginTop: spacing.xs, marginBottom: spacing.xl },
  statsGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
  statCard: {
    width: '48.5%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  statValue: { color: colors.primary, fontSize: fontSize.heading, fontWeight: '700' },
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
    borderRadius: radius.pill,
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
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  secondaryButtonText: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
