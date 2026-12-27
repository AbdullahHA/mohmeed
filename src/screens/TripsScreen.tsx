import React, { useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  SectionList,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import OfflineBar from '../components/OfflineBar';
import SegmentedTabs from '../components/SegmentedTabs';
import ReadyTripsCard from '../components/ReadyTripsCard';
import ReadyTripsRow from '../components/ReadyTripsRow';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import PersonAvatar from '../components/PersonAvatar';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { tripCurrency } from '../lib/tripExpenses';
import { otherNames, withYou } from '../lib/tripPeople';
import EmptyState from '../components/EmptyState';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import type { Trip } from '../types';
import type { RootStackParamList } from '../navigation/types';
import { formatTripDateRange, sortTrips, tripCountdownLabel, tripPhase } from '../lib/tripDates';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type TripTab = 'upcoming' | 'past';

const SECTIONS = { ongoing: 'الحين', upcoming: 'الجاية', undated: 'بدون تاريخ', ended: 'السابقة' };

export default function TripsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, tripsLoading, tripsFailed, loadTrips } = useAppState();
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const onTabBarScroll = useTabBarScroll();
  const [activeTab, setActiveTab] = useState<TripTab>('upcoming');
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadTrips();
    setRefreshing(false);
  };

  const pastTrips = useMemo(() => sortTrips(trips.filter((t) => tripPhase(t) === 'ended')), [trips]);
  const upcomingTrips = useMemo(() => sortTrips(trips.filter((t) => tripPhase(t) !== 'ended')), [trips]);
  const visibleTrips = activeTab === 'upcoming' ? upcomingTrips : pastTrips;
  const sections = (['ongoing', 'upcoming', 'undated', 'ended'] as const)
    .map((phase) => ({ title: SECTIONS[phase], data: visibleTrips.filter((t) => tripPhase(t) === phase) }))
    .filter((section) => section.data.length > 0);

  const refreshControl = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />;

  const renderCard = (item: Trip) => {
    const spent = item.budgetItems.reduce((sum, b) => sum + b.amount, 0);
    const budgetRatio = item.budgetTotal > 0 ? Math.min(1, spent / item.budgetTotal) : 0;
    const budgetWarn = item.budgetTotal > 0 && spent > item.budgetTotal;
    const countdown = tripCountdownLabel(item);
    const hasDate = countdown !== null;
    const faces = [
      ...item.memberIds.map((id) => item.members?.find((m) => m.id === id) ?? { id, name: '', avatarUrl: null }),
      ...(item.people ?? []).map((p) => ({ id: p.id, name: p.name, avatarUrl: null })),
    ].sort((a, b) => Number(b.id === profile?.id) - Number(a.id === profile?.id));
    const symbol = tripCurrency(item, phoneCurrency).symbol;
    const checklistTotal = item.checklist.length;
    const checklistDone = item.checklist.filter((c) => c.done).length;
    const checklistRatio = checklistTotal > 0 ? checklistDone / checklistTotal : 0;

    return (
      <TouchableOpacity
        key={item.id}
        style={styles.card}
        activeOpacity={0.9}
        onPress={() => navigation.navigate('TripDetail', { tripId: item.id }, { pop: true })}
      >
        <View style={styles.cardImageWrap}>
          <Image source={item.coverImage} style={styles.cardImage} />
          <View style={styles.cardOverlay} />
          <View style={[styles.badge2, !hasDate && styles.badge2Muted]}>
            <Text style={[styles.badge2Text, !hasDate && styles.badge2TextMuted]}>
              {countdown ?? 'بدون تاريخ'}
            </Text>
          </View>
          <View style={styles.cardTextWrap}>
            <Text style={styles.cardTitle}>{item.title}</Text>
            {hasDate ? <Text style={styles.cardSubtitle}>{formatTripDateRange(item.startDate, item.endDate)}</Text> : null}
          </View>
        </View>
        <View style={styles.cardBody}>
          <View style={styles.facesRow}>
            <View style={styles.faces}>
              {faces.slice(0, 4).map((person, i) => (
                <PersonAvatar
                  key={person.id}
                  avatarUrl={person.avatarUrl}
                  name={person.name}
                  size={28}
                  style={[styles.face, i > 0 && styles.faceOver]}
                />
              ))}
            </View>
            <Text style={styles.facesText}>{withYou(otherNames(item, profile?.id))}</Text>
          </View>
          {!hasDate ? (
            <TouchableOpacity
              style={styles.datePrompt}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('TripDetail', { tripId: item.id }, { pop: true })}
            >
              <Text style={styles.datePromptText}>{item.itinerary.length > 0 ? 'حدد التواريخ ويترتب الجدول عليها' : 'حدد التواريخ عشان نقترح لك أماكن وجدول'}</Text>
              <Ionicons name="chevron-back" size={iconSize.xs} color={colors.accentDark} />
            </TouchableOpacity>
          ) : null}
          <View style={styles.statsRow}>
            {checklistTotal > 0 ? (
              <View style={styles.progRow}>
                <View style={styles.progTop}>
                  <Text style={styles.progLabel}>التجهيز</Text>
                  <Text style={styles.progValue}>{checklistDone} من {checklistTotal}</Text>
                </View>
                <View style={styles.progTrack}>
                  <View style={[styles.progFill, { width: `${Math.round(checklistRatio * 100)}%` }]} />
                </View>
              </View>
            ) : null}
            {item.budgetTotal > 0 ? (
              <View style={styles.progRow}>
                <View style={styles.progTop}>
                  <Text style={styles.progLabel}>الميزانية</Text>
                  <Text style={[styles.progValue, budgetWarn && styles.progValueWarn]}>
                    {spent.toLocaleString('en-US')} من {item.budgetTotal.toLocaleString('en-US')} {symbol}
                  </Text>
                </View>
                <View style={styles.progTrack}>
                  <View style={[styles.progFill, styles.progFillGold, budgetWarn && styles.progFillWarn, { width: `${Math.round(budgetRatio * 100)}%` }]} />
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <OfflineBar />
      <Text style={styles.headerTitle}>رحلاتي</Text>
      {/* The page without trips has these two in its own words. */}
      {tripsLoading || tripsFailed || trips.length > 0 ? (
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerButton}
            activeOpacity={0.85}
            accessibilityRole="button"
            onPress={() => navigation.navigate('CreateTrip')}
          >
            <Ionicons name="add" size={iconSize.sm} color={colors.textOnPrimary} />
            <Text style={styles.headerButtonText}>رحلة جديدة</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.headerButton, styles.joinButton]}
            activeOpacity={0.85}
            accessibilityRole="button"
            onPress={() => navigation.navigate('JoinTrip')}
          >
            <Ionicons name="ticket-outline" size={iconSize.sm} color={colors.primaryInk} />
            <Text style={[styles.headerButtonText, styles.joinButtonText]}>انضم برمز</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {tripsLoading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      ) : trips.length === 0 && tripsFailed ? (
        <ScrollView contentContainerStyle={styles.failed} refreshControl={refreshControl}>
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّل رحلاتك"
            subtitle="رحلاتك محفوظة. تأكد من الاتصال وحاول مرة ثانية."
            actionLabel="إعادة المحاولة"
            onAction={() => loadTrips()}
          />
        </ScrollView>
      ) : trips.length === 0 ? (
        // The tab bar floats over the bottom, so this scrolls clear of it.
        <ScrollView contentContainerStyle={styles.emptyBody} showsVerticalScrollIndicator={false} refreshControl={refreshControl}>
          <View style={styles.emptyText}>
            <Text style={styles.emptyTitle}>ما عندك رحلات للحين</Text>
            <Text style={styles.emptySubtitle}>اختر رحلة جاهزة ويوم تبدأ فيه، ويطلع لك جدولها كامل.</Text>
          </View>
          <ReadyTripsRow />
          <View style={styles.emptyActions}>
            <TouchableOpacity style={styles.startButton} activeOpacity={0.85} accessibilityRole="button" onPress={() => navigation.navigate('CreateTrip')}>
              <Text style={styles.startText}>خطط من الصفر</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.startButton, styles.codeButton]} activeOpacity={0.85} accessibilityRole="button" onPress={() => navigation.navigate('JoinTrip')}>
              <Text style={[styles.startText, styles.codeText]}>عندي رمز</Text>
            </TouchableOpacity>
            <ReadyTripsCard />
          </View>
        </ScrollView>
      ) : (
        <>
          <View style={styles.seg}>
            <SegmentedTabs
              tabs={[
                { key: 'upcoming', label: 'القادمة', count: upcomingTrips.length },
                { key: 'past', label: 'السابقة', count: pastTrips.length },
              ]}
              value={activeTab}
              onChange={setActiveTab}
            />
          </View>

          <SectionList
            sections={sections}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            showsVerticalScrollIndicator={false}
            stickySectionHeadersEnabled={false}
            refreshControl={refreshControl}
            onScroll={onTabBarScroll}
            scrollEventThrottle={16}
            renderSectionHeader={({ section }) =>
              sections.length > 1 ? (
                <Text style={styles.sectionTitle} accessibilityRole="header">{section.title}</Text>
              ) : null
            }
            renderItem={({ item }) => renderCard(item)}
            ListEmptyComponent={
              <EmptyState
                icon={activeTab === 'upcoming' ? 'airplane-outline' : 'time-outline'}
                title={activeTab === 'upcoming' ? 'ما عندك رحلة جاية' : 'ما عندك رحلات سابقة'}
                subtitle={activeTab === 'upcoming' ? 'خطط رحلتك الجاية وتطلع لك هنا.' : 'رحلاتك تنتقل هنا بعد ما تخلص.'}
              />
            }
            ListFooterComponent={ReadyTripsCard}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerTitle: {
    color: colors.text,
    fontSize: fontSize.heading,
    fontWeight: '700',
    textAlign: 'right',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    marginBottom: spacing.md,
  },
  // Two halves as tall as the tabs under them, so both rows line up.
  headerActions: { flexDirection: 'row-reverse', gap: spacing.sm, paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  headerButton: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 48,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.primary,
    paddingHorizontal: spacing.sm,
  },
  joinButton: { backgroundColor: colors.surface },
  headerButtonText: { flexShrink: 1, color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  joinButtonText: { color: colors.primaryInk },
  failed: { flexGrow: 1, justifyContent: 'center', paddingBottom: 140 },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginBottom: spacing.sm },
  seg: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  list: { paddingHorizontal: spacing.lg, paddingBottom: 140 },
  emptyBody: { gap: spacing.xl, paddingTop: spacing.sm, paddingBottom: 140 },
  emptyText: { paddingHorizontal: spacing.lg, gap: spacing.xs },
  emptyTitle: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  emptySubtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', lineHeight: 22 },
  emptyActions: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  startButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  startText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  codeButton: { backgroundColor: colors.surface, marginBottom: spacing.md },
  codeText: { color: colors.primaryInk },
  card: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  cardImageWrap: { height: 140, justifyContent: 'flex-end' },
  cardImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
  cardOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  badge2: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: '#fff',
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  badge2Text: { color: '#141a2b', fontSize: fontSize.small, fontWeight: '700' },
  badge2Muted: { backgroundColor: colors.accentSoft },
  badge2TextMuted: { color: colors.accentDark },
  cardTextWrap: { padding: spacing.md },
  cardTitle: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  cardSubtitle: { color: 'rgba(255,255,255,0.85)', fontSize: fontSize.base, textAlign: 'right', marginTop: 2 },
  cardBody: { padding: spacing.md, gap: spacing.sm },
  facesRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  faces: { flexDirection: 'row-reverse' },
  face: { borderWidth: 2, borderColor: colors.surface },
  faceOver: { marginRight: -spacing.xs },
  facesText: { flex: 1, textAlign: 'right', color: colors.textMuted, fontSize: fontSize.base },
  datePrompt: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
  },
  datePromptText: { color: colors.accentDark, fontSize: fontSize.base, fontWeight: '700', flex: 1, textAlign: 'right' },
  statsRow: { flexDirection: 'row-reverse', gap: spacing.md },
  progRow: { flex: 1, gap: 4, justifyContent: 'flex-end' },
  progTop: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.sm },
  progLabel: { color: colors.textMuted, fontSize: fontSize.small },
  progValue: { color: colors.text, fontSize: fontSize.base, fontWeight: '700' },
  progValueWarn: { color: colors.redDark },
  progTrack: { height: 5, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  progFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
  progFillGold: { backgroundColor: colors.accent },
  progFillWarn: { backgroundColor: colors.red },
});
