import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Text from '../components/Text';
import OfflineBar from '../components/OfflineBar';
import PersonAvatar from '../components/PersonAvatar';
import HomeAfter from '../components/home/HomeAfter';
import HomeFeed from '../components/home/HomeFeed';
import HomeInvite from '../components/home/HomeInvite';
import HomeMonth from '../components/home/HomeMonth';
import HomeNotices from '../components/home/HomeNotices';
import HomeQuickActions from '../components/home/HomeQuickActions';
import HomeRow from '../components/home/HomeRow';
import HomeSanad from '../components/home/HomeSanad';
import HomeToday from '../components/home/HomeToday';
import HomeTripActions from '../components/home/HomeTripActions';
import HomeTripCard from '../components/home/HomeTripCard';
import ReadyTripsRow from '../components/ReadyTripsRow';
import HomeWelcome from '../components/home/HomeWelcome';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import useCurrentHour from '../hooks/useCurrentHour';
import useFollowingFeed from '../hooks/useFollowingFeed';
import useHomeCards from '../hooks/useHomeCards';
import { saveForAccount } from '../lib/accountData';
import { countOf, TASKS } from '../lib/arabicCount';
import { HOME_ORDER, homeTrips, type HomeSection } from '../lib/homeSections';
import { hasApprovedGuides } from '../lib/tourGuides';
import type { RootStackParamList } from '../navigation/types';

const ONBOARDING_QUIZ_SEEN_PREFIX = 'yalla-nsafer:onboarding-quiz-seen:';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** Ordered by where the person is with their trips: see src/lib/homeSections.ts. */
export default function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const onTabBarScroll = useTabBarScroll();
  const { trips, tripsLoading, tripsFailed, currentUser, followingIds, notifications, reloadAll } = useAppState();
  const { refresh: refreshContent } = useContent();
  const { session, profile } = useAuth();
  const currentHour = useCurrentHour();
  const now = useMemo(() => new Date(currentHour), [currentHour]);
  const cards = useHomeCards(currentHour);
  const feed = useFollowingFeed();
  const [refreshing, setRefreshing] = useState(false);

  // Waits for Home itself: someone who signed up from an invite sees the trip first.
  const profileId = profile?.id;
  const hasInterests = !!profile && profile.interests.length > 0;
  useFocusEffect(
    useCallback(() => {
      if (!profileId || hasInterests) return;
      const key = `${ONBOARDING_QUIZ_SEEN_PREFIX}${profileId}`;
      AsyncStorage.getItem(key).then((seen) => {
        if (seen || !navigation.isFocused()) return;
        saveForAccount(profileId, key, '1').catch(() => {});
        navigation.navigate('OnboardingQuiz');
      });
    }, [profileId, hasInterests, navigation])
  );

  // The door to the guides shows once there is someone behind it.
  const userId = session?.user.id;
  const [guidesFor, setGuidesFor] = useState<string | null>(null);
  const hasGuides = !!userId && guidesFor === userId;
  const checkGuides = useCallback(async () => {
    if (!userId) return;
    // A failure leaves the row as it was.
    await hasApprovedGuides().then((any) => setGuidesFor(any ? userId : null), () => {});
  }, [userId]);
  useFocusEffect(
    useCallback(() => {
      if (!hasGuides) void checkGuides();
    }, [hasGuides, checkGuides])
  );

  const { phase, trip, alsoOn, next, ended } = homeTrips(
    trips,
    now,
    cards.settings['trip-return'].lastsDays,
    (t) => !cards.isVisible('trip-return', t.id)
  );
  const alone = !!trip && trip.memberIds.length <= 1 && !trip.people?.length;
  const unread = notifications.filter((n) => !n.read).length;

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([reloadAll(), refreshContent(), checkGuides(), followingIds.length > 0 ? feed.reload() : null]).catch(() => {});
    setRefreshing(false);
  };

  const tripSection = () => {
    if (trip) return <HomeTripCard trip={trip} alsoOn={alsoOn} next={next} />;
    if (session && trips.length === 0) {
      if (tripsLoading) return <ActivityIndicator style={styles.tripLoading} color={colors.primary} />;
      if (tripsFailed) {
        return (
          <HomeRow
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّل رحلاتك"
            action="حاول مرة ثانية"
            onPress={() => void reloadAll()}
          />
        );
      }
    }
    return <HomeWelcome isNew={trips.length === 0} />;
  };

  const datesSection = () =>
    trip && (
      <HomeRow
        icon="calendar-outline"
        title={alone ? 'متى نسافر؟ اختر التاريخ' : 'متى نسافر؟ صوّتوا على التاريخ'}
        onPress={() =>
          alone
            ? navigation.navigate('TripDetail', { tripId: trip.id }, { pop: true })
            : navigation.navigate('TripDatesVote', { tripId: trip.id })
        }
      />
    );

  const tasksSection = () => {
    const left = trip?.checklist.filter((c) => !c.done) ?? [];
    if (!trip || left.length === 0) return null;
    return (
      <HomeRow
        icon="checkbox-outline"
        title={`باقي ${countOf(left.length, TASKS)} قبل السفر`}
        subtitle={left.slice(0, 2).map((c) => c.title).join('، ')}
        onPress={() => navigation.navigate('TripDetail', { tripId: trip.id, tab: 'checklist' }, { pop: true })}
      />
    );
  };

  const sections: Record<HomeSection, () => React.ReactNode> = {
    trip: tripSection,
    after: () => ended && <HomeAfter trip={ended} onClose={() => cards.close('trip-return', ended.id)} />,
    today: () => trip && <HomeToday trip={trip} />,
    dates: datesSection,
    tasks: tasksSection,
    invite: () =>
      trip &&
      alone &&
      trip.travelerType !== 'solo' &&
      cards.isVisible('trip-invite', trip.id) && <HomeInvite trip={trip} onClose={() => cards.close('trip-invite', trip.id)} />,
    actions: () => trip && <HomeTripActions trip={trip} during={phase === 'during'} />,
    readyTrips: () => (
      <View style={styles.readyTrips}>
        <ReadyTripsRow title={trips.length === 0 ? 'أو ابدأ من رحلة جاهزة' : 'رحلات جاهزة'} />
      </View>
    ),
    notice: () => <HomeNotices cards={cards} currentHour={currentHour} during={phase === 'during'} />,
    sanad: () => <HomeSanad />,
    quick: () => <HomeQuickActions />,
    month: () => <HomeMonth now={now} />,
    feed: () => followingIds.length > 0 && <HomeFeed feed={feed} />,
    guides: () => hasGuides && (
      <HomeRow icon="person-outline" title="مرشدين نعرفهم، اسألهم قبل ما تروح" onPress={() => navigation.navigate('TourGuides')} />
    ),
  };

  const hour = now.getHours();
  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <OfflineBar />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        onScroll={onTabBarScroll}
        scrollEventThrottle={16}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        <View style={styles.header}>
          <PersonAvatar avatarUrl={currentUser.avatarUrl} name={currentUser.name} size={40} />
          <View style={styles.words}>
            <Text style={styles.greeting}>{hour >= 4 && hour < 12 ? 'صباح الخير' : 'مساء الخير'}</Text>
            <Text style={styles.name}>{currentUser.name}</Text>
          </View>
          {profile ? (
            <TouchableOpacity
              style={styles.bell}
              accessibilityRole="button"
              accessibilityLabel={unread > 0 ? `الإشعارات، ${unread} غير مقروء` : 'الإشعارات'}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('Notifications')}
            >
              <Ionicons name="notifications-outline" size={iconSize.md} color={colors.text} />
              {unread > 0 ? <View style={styles.bellDot} /> : null}
            </TouchableOpacity>
          ) : null}
        </View>

        {HOME_ORDER[phase].map((section) => (
          <React.Fragment key={section}>{sections[section]()}</React.Fragment>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  readyTrips: { marginBottom: spacing.xl },
  scrollContent: { paddingBottom: 140 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  words: { flex: 1 },
  greeting: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  name: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  bell: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 10,
    left: 11,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.red,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  tripLoading: { height: 190 },
});
