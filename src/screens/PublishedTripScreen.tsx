import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../components/Text';
import BackButton, { HeaderButton, HeaderSpacer } from '../components/BackButton';
import { Alert } from '../lib/alert';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContentReport } from '../hooks/useContentReport';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { logEvent } from '../lib/analytics';
import { BUDGET_CATEGORY_LABELS, type BudgetCategory } from '../types';
import type { RootStackParamList } from '../navigation/types';
import NotFound from '../components/NotFound';

type Route = RouteProp<RootStackParamList, 'PublishedTrip'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

type Header = { title: string; destination: string; coverUrl: string | null; ownerName: string; ownerId: string };
type Item = { id: string; day: string; time: string; title: string; note: string | null; slot: string | null };

export default function PublishedTripScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { copyPublishedTrip } = useAppState();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const report = useContentReport();
  const tripId = route.params.tripId;

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [header, setHeader] = useState<Header | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [budgetShares, setBudgetShares] = useState<{ category: BudgetCategory; percent: number }[]>([]);
  const [copying, setCopying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data: trip } = await supabase.rpc('get_published_trip', { _trip_id: tripId });
      if (cancelled) return;
      if (!trip) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setHeader({
        title: trip.title,
        destination: trip.destination,
        coverUrl: trip.cover_image_url,
        ownerName: trip.owner_name ?? 'مسافر',
        ownerId: trip.owner_id,
      });
      setItems(trip.items as Item[]);
      setBudgetShares(trip.budget_shares as { category: BudgetCategory; percent: number }[]);
      logEvent('published_trip_viewed', { tripId });
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [tripId]);

  const handleCopy = () => {
    requireAccount('trip', async () => {
      setCopying(true);
      const { tripId: newTripId, error } = await copyPublishedTrip(tripId);
      setCopying(false);
      if (error || !newTripId) {
        Alert.alert('تعذّر نسخ الخطة', error ?? 'حاول مرة ثانية');
        return;
      }
      navigation.replace('TripDetail', { tripId: newTripId });
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.center}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      </SafeAreaView>
    );
  }

  if (notFound || !header) {
    return <NotFound title="الرحلة مو متوفرة" subtitle="يمكن صاحبها ألغى نشرها" />;
  }

  const days = Array.from(new Set(items.map((i) => i.day)));

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>جدول رحلة منشور</Text>
        {header.ownerId === profile?.id ? (
          <HeaderSpacer />
        ) : (
          <HeaderButton
            icon="ellipsis-horizontal"
            label="إبلاغ أو حظر"
            onPress={() =>
              report.open({
                userId: header.ownerId,
                name: header.ownerName,
                label: 'الرحلة',
                content: { kind: 'published_trip', id: tripId, text: header.title },
              })
            }
          />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {header.coverUrl ? <Image source={{ uri: header.coverUrl }} style={styles.cover} /> : null}
        <Text style={styles.title}>{header.title}</Text>
        <Text style={styles.subtitle}>{header.destination}</Text>
        <TouchableOpacity
          style={styles.owner}
          activeOpacity={0.7}
          accessibilityRole="button"
          onPress={() => navigation.push('UserProfile', { userId: header.ownerId })}
        >
          <Text style={styles.ownerText}>خطة {header.ownerName}</Text>
          <Ionicons name="chevron-back" size={iconSize.xs} color={colors.primaryInk} />
        </TouchableOpacity>

        {days.length === 0 ? (
          <Text style={styles.emptyText}>ما فيه جدول مضاف لهذي الرحلة بعد</Text>
        ) : (
          days.map((day, index) => (
            <View key={day} style={styles.daySection}>
              <Text style={styles.dayLabel}>{day === 'غير محدد' ? 'بدون يوم محدد' : `اليوم ${index + 1}`}</Text>
              {items
                .filter((i) => i.day === day)
                .map((item) => (
                  <View key={item.id} style={styles.itemRow}>
                    <Text style={styles.itemTime}>{item.time || '—'}</Text>
                    <View style={styles.itemTextWrap}>
                      <Text style={styles.itemTitle}>{item.title}</Text>
                      {item.note ? <Text style={styles.itemNote}>{item.note}</Text> : null}
                    </View>
                  </View>
                ))}
            </View>
          ))
        )}

        {budgetShares.length > 0 ? (
          <View style={styles.budgetSection}>
            <Text style={styles.dayLabel}>توزيع الميزانية</Text>
            {budgetShares.map((b) => (
              <View key={b.category} style={styles.budgetRow}>
                <Text style={styles.budgetPercent}>{b.percent}%</Text>
                <Text style={styles.budgetLabel}>{BUDGET_CATEGORY_LABELS[b.category]}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>

      {header.ownerId !== profile?.id ? (
        <View style={styles.footer}>
          <TouchableOpacity style={styles.copyButton} activeOpacity={0.85} onPress={handleCopy} disabled={copying}>
            {copying ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <Text style={styles.copyButtonText}>انسخ الخطة لرحلتي</Text>
            )}
          </TouchableOpacity>
        </View>
      ) : null}
      {report.sheet}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  cover: { width: '100%', height: 160, borderRadius: radius.md, marginBottom: spacing.md },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.xs },
  owner: { flexDirection: 'row-reverse', alignItems: 'center', alignSelf: 'flex-end', gap: spacing.xs, minHeight: 44, marginBottom: spacing.sm },
  ownerText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  emptyText: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xl },
  daySection: { marginBottom: spacing.lg },
  dayLabel: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right', marginBottom: spacing.sm },
  itemRow: {
    flexDirection: 'row-reverse',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  itemTime: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '700', minWidth: 44, textAlign: 'left' },
  itemTextWrap: { flex: 1 },
  itemTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  itemNote: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  budgetSection: { marginTop: spacing.md },
  budgetRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  budgetPercent: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', minWidth: 44 },
  budgetLabel: { color: colors.text, fontSize: fontSize.body },
  footer: { padding: spacing.lg, borderTopWidth: 1, borderTopColor: colors.border },
  copyButton: { backgroundColor: colors.primary, borderRadius: radius.button, paddingVertical: spacing.md, alignItems: 'center' },
  copyButtonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
