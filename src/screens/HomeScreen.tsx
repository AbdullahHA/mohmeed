import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import { PersonName } from '../components/TeamBadge';
import OfflineBar from '../components/OfflineBar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import DesertHero from '../components/DesertHero';
import SectionHeader from '../components/SectionHeader';
import DestinationCard from '../components/DestinationCard';
import FilterChip from '../components/FilterChip';
import PersonAvatar from '../components/PersonAvatar';
import RtlScrollRow from '../components/RtlScrollRow';
import HomeCard from '../components/HomeCard';
import TodayNextCard from '../components/TodayNextCard';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useColumnWidth } from '../lib/columns';
import { INTEREST_TAGS } from '../data/destinations';
import useSeasonalHighlights from '../hooks/useSeasonalHighlights';
import PlaceImage from '../components/PlaceImage';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import { daysBetween, daysUntilTrip, formatTripDate, formatTripDateRange, toIsoDate, tripPhase } from '../lib/tripDates';
import { nextOfDay } from '../lib/itineraryTime';
import { openLink } from '../lib/openLink';
import { formatAmount, ownShare, tripCurrency } from '../lib/tripExpenses';
import { getMapsUrl } from '../utils/place';
import { getUrgentPersonalDocuments } from '../lib/personalDocuments';
import { getYearWrappedStats, isBirthdayToday, isWrappedSeason } from '../lib/yearWrapped';
import { getActiveOccasion } from '../lib/occasions';
import type { HomeCardKey } from '../lib/homeCards';
import { saveForAccount } from '../lib/accountData';
import useHomeCards from '../hooks/useHomeCards';
import useSchoolHolidays from '../hooks/useSchoolHolidays';
import { comingHoliday } from '../lib/schoolHolidays';
import { countOf, DAYS } from '../lib/arabicCount';
import useCurrentHour from '../hooks/useCurrentHour';
import { getRecommendedDestinations, ageApproxFromBirthDate } from '../lib/recommendations';
import { countApprovedGuides } from '../lib/tourGuides';
import type { FeedPost } from '../types';
import type { RootStackParamList } from '../navigation/types';
import SendIcon from '../components/SendIcon';

const ONBOARDING_QUIZ_SEEN_PREFIX = 'yalla-nsafer:onboarding-quiz-seen:';

const MIN_GUIDES_FOR_BUTTON = 3;

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MONTH_NAMES = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

const GUIDE_SUGGESTIONS = ['ويكند قريب من الرياض', 'رحلة بميزانية محدودة', 'وجهة تناسب العائلة'];

function greeting(hour: number) {
  return hour >= 4 && hour < 12 ? 'صباح الخير' : 'مساء الخير';
}

export default function HomeScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const fullCard = useColumnWidth(1, spacing.md, spacing.lg);
  const halfCard = useColumnWidth(2, spacing.md, spacing.lg);
  const shortRowWidth = (count: number) => (count === 1 ? fullCard : count === 2 ? halfCard : undefined);
  const onTabBarScroll = useTabBarScroll();
  const { trips, tripsLoading, sendGuideMessage, currentUser, loadFollowingFeed, followingIds, notifications, personalDocuments } =
    useAppState();
  const { country, currency } = useRegion();
  const { destinations, allPlaces, isHiddenCity } = useContent();
  const { profile } = useAuth();
  const currentHour = useCurrentHour();
  const cards = useHomeCards(currentHour);
  const schoolHolidays = useSchoolHolidays(currentHour);
  const [query, setQuery] = useState('');
  const [activeInterest, setActiveInterest] = useState<string | null>(null);
  const [feed, setFeed] = useState<FeedPost[]>([]);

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

  useEffect(() => {
    if (!profile || followingIds.length === 0) {
      setFeed([]);
      return;
    }
    loadFollowingFeed(4).then(setFeed);
  }, [profile?.id, followingIds.length]);

  // Replaces "رمز دعوة" once there are enough guides to choose from; the code
  // stays in "رحلاتي". Until then guides are only the card at the bottom.
  const [showGuidesButton, setShowGuidesButton] = useState(false);
  useEffect(() => {
    if (!profile) {
      setShowGuidesButton(false);
      return;
    }
    let cancelled = false;
    countApprovedGuides()
      .then((count) => {
        if (!cancelled) setShowGuidesButton(count >= MIN_GUIDES_FOR_BUTTON);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [profile?.id]);

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  const currentMonth = new Date().getMonth() + 1;
  const highlights = useSeasonalHighlights(currentMonth).filter((h) => !isHiddenCity(h.destinationId));
  const monthlyDestinations = useMemo(() => {
    const matches = destinations.filter((d) => d.bestMonths.includes(currentMonth));
    return matches.length > 0 ? matches : destinations;
  }, [currentMonth, destinations]);

  const ongoingTrip = useMemo(() => trips.find((t) => tripPhase(t) === 'ongoing') ?? null, [trips]);

  const nextTrip = useMemo(() => {
    if (ongoingTrip) return ongoingTrip;
    const upcoming = trips
      .filter((t) => tripPhase(t) === 'upcoming')
      .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
    // A trip still without dates is being planned, so it shows too. One that
    // already ended doesn't.
    return upcoming ?? trips.find((t) => tripPhase(t) === 'undated') ?? null;
  }, [trips, ongoingTrip]);
  const nextTripPhase = nextTrip ? tripPhase(nextTrip) : null;
  const daysToNextTrip = nextTrip ? daysUntilTrip(nextTrip) : null;
  const myTripShare = nextTrip && profile ? ownShare(nextTrip, profile.id) : 0;
  const nextItem = useMemo(() => {
    if (!ongoingTrip) return null;
    const now = new Date();
    const today = toIsoDate(now);
    return nextOfDay(ongoingTrip.itinerary.filter((i) => i.itemDate === today), now);
    // The hour moves it to the next one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ongoingTrip, currentHour]);
  const nextPlace = nextItem?.placeId ? allPlaces.find((p) => p.id === nextItem.placeId) : undefined;
  const checklistTotal = nextTrip?.checklist.length ?? 0;
  const checklistDone = nextTrip?.checklist.filter((c) => c.done).length ?? 0;

  const recentlyEndedTrip = useMemo(() => {
    const now = Date.now();
    return trips.find((t) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.endDate)) return false;
      const endMs = new Date(t.endDate + 'T23:59:59').getTime();
      const daysSinceEnd = (now - endMs) / 86400000;
      return daysSinceEnd >= 0 && daysSinceEnd <= cards.settings['trip-return'].lastsDays;
    });
  }, [trips, cards.settings]);

  // Most urgent personal document (expired, or expiring within 90 days) —
  // same 90-day threshold PersonalDocumentsScreen's status badge uses
  // (lib/personalDocuments.ts), so a document never shows "سارية" there
  // while this banner still warns about it.
  const urgentDocument = useMemo(() => getUrgentPersonalDocuments(personalDocuments)[0] ?? null, [personalDocuments]);

  const filteredAllDestinations = useMemo(() => {
    if (!activeInterest) return destinations;
    return destinations.filter((d) => d.interests.includes(activeInterest));
  }, [activeInterest, destinations]);

  // Today's occasion theming (New Year's countdown, يوم التأسيس, ...) — see
  // src/lib/occasions.ts.
  const occasion = useMemo(() => getActiveOccasion(new Date(currentHour), cards.settings), [currentHour, cards.settings]);

  // Birthday and New Year cards → "سنتك في السفر" (see src/lib/yearWrapped.ts).
  const isBirthday = useMemo(() => isBirthdayToday(profile?.birthDate ?? null), [profile?.birthDate]);

  const thisYear = String(new Date(currentHour).getFullYear());

  const travelYear = useMemo(() => {
    const now = new Date(currentHour);
    if (isBirthday || !isWrappedSeason(now, cards.settings['year-wrapped'])) return null;
    const stats = getYearWrappedStats(trips, now);
    return stats.tripsCount > 0 ? stats.year : null;
  }, [isBirthday, currentHour, trips, cards.settings]);

  const navigateToYearWrapped = () => {
    navigation.navigate('YearWrapped');
  };

  const holiday = useMemo(() => {
    // They are Saudi schools' holidays. Until the trips are here, there may be one in it.
    if (country.code !== 'SA' || (profile && tripsLoading)) return null;
    const today = toIsoDate(new Date(currentHour));
    const next = comingHoliday(schoolHolidays, trips, today);
    const daysUntil = next ? daysBetween(today, next.startsOn) : 0;
    return next && daysUntil <= cards.settings['school-holiday'].leadDays ? { ...next, daysUntil } : null;
  }, [country.code, profile, tripsLoading, currentHour, schoolHolidays, trips, cards.settings]);

  // One card at most: what is on today first, then what comes soonest.
  type SeasonCard = {
    key: HomeCardKey;
    instance: string;
    daysUntil: number;
    icon: React.ComponentProps<typeof HomeCard>['icon'];
    title: string;
    subtitle: string;
    action?: string;
    onPress: () => void;
  };
  const seasonCards: (SeasonCard | null)[] = [
    isBirthday
      ? {
          key: 'birthday',
          instance: thisYear,
          daysUntil: 0,
          icon: 'gift',
          title: 'عيد ميلاد سعيد!',
          subtitle: 'شوف سنتك في السفر',
          onPress: navigateToYearWrapped,
        }
      : null,
    recentlyEndedTrip
      ? {
          key: 'trip-return',
          instance: recentlyEndedTrip.id,
          daysUntil: 0,
          icon: 'location',
          title: `كيف كانت ${recentlyEndedTrip.destination}؟`,
          subtitle: 'شوف ملخص رحلتك',
          onPress: () => navigation.navigate('TripSummary', { tripId: recentlyEndedTrip.id }),
        }
      : null,
    occasion
      ? {
          key: occasion.id,
          instance: occasion.start,
          daysUntil: occasion.daysUntil,
          icon: occasion.icon,
          title: occasion.title,
          subtitle: occasion.subtitle,
          onPress: () => navigation.navigate('Occasion'),
        }
      : null,
    travelYear
      ? {
          key: 'year-wrapped',
          instance: String(travelYear),
          // About the year that ends with December.
          daysUntil: Math.max(0, daysBetween(toIsoDate(new Date(currentHour)), `${travelYear + 1}-01-01`)),
          icon: 'airplane',
          title: `سنتك في السفر ${travelYear}`,
          subtitle: 'شوف وين رحت وشاركها ربعك',
          onPress: navigateToYearWrapped,
        }
      : null,
    holiday
      ? {
          key: 'school-holiday',
          instance: holiday.startsOn,
          daysUntil: holiday.daysUntil,
          icon: 'calendar',
          title: `إجازتك الجاية: ${holiday.name.replace(/^إجازة\s+/, '')}`,
          subtitle: `باقي ${countOf(holiday.daysUntil, DAYS)} · ${
            holiday.endsOn ? formatTripDateRange(holiday.startsOn, holiday.endsOn) : `تبدأ ${formatTripDate(holiday.startsOn)}`
          }`,
          action: 'خطط رحلة بهالتواريخ',
          onPress: () =>
            navigation.navigate('CreateTrip', { startDate: holiday.startsOn, endDate: holiday.endsOn ?? undefined }),
        }
      : null,
  ];
  const seasonCard = seasonCards
    .filter((card): card is SeasonCard => !!card && cards.isVisible(card.key, card.instance))
    .sort((a, b) => a.daysUntil - b.daysUntil)[0];

  // Rule-based "traveler type" recommendations (family / honeymoon-stage /
  // young solo / ...) from existing profile fields — see
  // src/lib/recommendations.ts. Empty for a guest or a profile with no
  // interests/marital status/birth date at all.
  const recommendedDestinations = useMemo(() => {
    if (!profile) return [];
    return getRecommendedDestinations(destinations, {
      interests: profile.interests,
      maritalStatus: profile.maritalStatus,
      ageApprox: ageApproxFromBirthDate(profile.birthDate),
    });
  }, [profile, destinations]);

  const askGuide = (text?: string) => {
    const trimmed = (text ?? query).trim();
    if (trimmed) {
      sendGuideMessage(trimmed);
      setQuery('');
    }
    navigation.navigate('GuideChat');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <OfflineBar />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        onScroll={onTabBarScroll}
        scrollEventThrottle={16}
      >
        <View style={styles.apphead}>
          <View style={styles.hi}>
            <View>
              <Text style={styles.hiGreeting}>{greeting(new Date(currentHour).getHours())}</Text>
              <Text style={styles.hiName}>{currentUser.name}</Text>
            </View>
            <PersonAvatar avatarUrl={currentUser.avatarUrl} size={40} />
          </View>
          {profile ? (
            <TouchableOpacity
              style={styles.bellButton}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={unreadNotifications > 0 ? `الإشعارات، ${unreadNotifications} غير مقروء` : 'الإشعارات'}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('Notifications')}
            >
              <Ionicons name="notifications-outline" size={iconSize.md} color={colors.text} />
              {unreadNotifications > 0 ? <View style={styles.bellDot} /> : null}
            </TouchableOpacity>
          ) : null}
        </View>

        {nextTrip ? (
          <TouchableOpacity
            style={styles.nextTripWrap}
            activeOpacity={0.9}
            onPress={() => navigation.navigate('TripDetail', { tripId: nextTrip.id }, { pop: true })}
          >
            <DesertHero dark style={styles.nextTripBg}>
              {nextTripPhase === 'upcoming' && daysToNextTrip !== null ? (
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeNum}>{daysToNextTrip}</Text>
                  <Text style={styles.countBadgeLabel}>{daysToNextTrip >= 3 && daysToNextTrip <= 10 ? 'أيام' : 'يوم'}</Text>
                </View>
              ) : null}
              <View style={[styles.nextTripIn, nextTripPhase === 'upcoming' && styles.nextTripInBelowBadge]}>
                <Text style={styles.nextTripLbl}>
                  {nextTripPhase === 'ongoing' ? 'رحلتك الحين' : nextTripPhase === 'undated' ? 'رحلة تخطط لها' : 'رحلتك الجاية'}
                </Text>
                <Text style={styles.nextTripTitle}>{nextTrip.title}</Text>
                <View style={styles.glassRow}>
                  <View style={styles.glassChip}>
                    <Ionicons name="calendar-outline" size={iconSize.xs} color="#fff" />
                    <Text style={styles.glassChipText}>
                      {nextTripPhase === 'undated' ? 'بدون تاريخ' : formatTripDateRange(nextTrip.startDate, nextTrip.endDate)}
                    </Text>
                  </View>
                  {checklistTotal > 0 ? (
                    <View style={styles.glassChip}>
                      <Ionicons name="checkbox-outline" size={iconSize.xs} color="#fff" />
                      <Text style={styles.glassChipText}>التجهيز {checklistDone} من {checklistTotal}</Text>
                    </View>
                  ) : null}
                  {myTripShare > 0 ? (
                    <View style={styles.glassChip}>
                      <Ionicons name="wallet-outline" size={iconSize.xs} color="#fff" />
                      <Text style={styles.glassChipText}>
                        حصتك {formatAmount(myTripShare)} {tripCurrency(nextTrip, currency).symbol}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </DesertHero>
          </TouchableOpacity>
        ) : (
          <View style={styles.nextTripWrap}>
            <DesertHero dark style={styles.nextTripBg}>
              <View style={styles.nextTripIn}>
                <Text style={styles.nextTripTitle}>رفيقك في كل رحلة</Text>
                <TouchableOpacity
                  style={styles.planTripBtn}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('CreateTrip')}
                >
                  <Ionicons name="add" size={iconSize.xs} color="#141a2b" />
                  <Text style={styles.planTripBtnText}>{trips.length > 0 ? 'خطط رحلتك الجاية' : 'خطط رحلتك الأولى'}</Text>
                </TouchableOpacity>
              </View>
            </DesertHero>
          </View>
        )}

        {nextItem && ongoingTrip ? (
          <TodayNextCard
            item={nextItem}
            onPress={() => navigation.navigate('TripDetail', { tripId: ongoingTrip.id }, { pop: true })}
            onDirections={nextPlace ? () => openLink(getMapsUrl(nextPlace.coordinate)) : undefined}
          />
        ) : null}

        {urgentDocument ? (
          <TouchableOpacity
            style={styles.documentBanner}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('PersonalDocuments')}
          >
            <Ionicons name="alert-circle-outline" size={iconSize.md} color={colors.red} />
            <Text style={styles.documentBannerText}>
              {new Date(`${urgentDocument.expiryDate}T00:00:00`).getTime() < Date.now()
                ? `${urgentDocument.title} منتهية الصلاحية`
                : `${urgentDocument.title} تنتهي صلاحيتها قريبًا`}
            </Text>
            <Ionicons name="chevron-back" size={iconSize.sm} color={colors.red} />
          </TouchableOpacity>
        ) : null}

        {seasonCard ? (
          <HomeCard
            icon={seasonCard.icon}
            title={seasonCard.title}
            subtitle={seasonCard.subtitle}
            action={seasonCard.action}
            onPress={seasonCard.onPress}
            onClose={() => cards.close(seasonCard.key, seasonCard.instance)}
          />
        ) : null}

        <View style={styles.askCard}>
          <View style={styles.askTop}>
            <View style={styles.askIcon}>
              <Ionicons name="compass-outline" size={iconSize.md} color={colors.textOnPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.askTitle}>سند</Text>
              <Text style={styles.askSubtitle}>سندك اللي ما يقول لك لا، ويضبط لك السفرة</Text>
            </View>
          </View>
          <View style={styles.askIn}>
            <TextInput
              style={styles.askInput}
              placeholder="وين تحب تسافر؟ أو أي شهر يناسبك؟"
              placeholderTextColor={colors.textFaint}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => askGuide()}
              textAlign="right"
            />
            <TouchableOpacity style={styles.askGo} activeOpacity={0.8} onPress={() => askGuide()} accessibilityLabel="إرسال" hitSlop={8}>
              <SendIcon size={14} color="#fff" />
            </TouchableOpacity>
          </View>
          <RtlScrollRow contentContainerStyle={styles.suggRow}>
            {GUIDE_SUGGESTIONS.map((s) => (
              <TouchableOpacity key={s} style={styles.suggChip} activeOpacity={0.8} onPress={() => askGuide(s)}>
                <Text style={styles.suggChipText}>{s}</Text>
              </TouchableOpacity>
            ))}
          </RtlScrollRow>
        </View>

        <View style={styles.qact}>
          <TouchableOpacity
            style={styles.qactItem}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('CreateTrip')}
          >
            <View style={[styles.qactIcon, styles.qactIconMain]}><Ionicons name="airplane" size={iconSize.xl} color={colors.textOnPrimary} /></View>
            <Text style={styles.qactText}>خطط رحلة</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.qactItem}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('Trending')}
          >
            <View style={styles.qactIcon}><Ionicons name="flame" size={iconSize.xl} color={colors.primaryInk} /></View>
            <Text style={styles.qactText}>الأكثر طلبًا</Text>
          </TouchableOpacity>
          {showGuidesButton ? (
            <TouchableOpacity
              style={styles.qactItem}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('TourGuides')}
            >
              <View style={styles.qactIcon}>
                <Ionicons name="person" size={iconSize.xl} color={colors.primaryInk} />
                <View style={styles.qactIconBadge}>
                  <Ionicons name="checkmark-circle" size={iconSize.sm} color={colors.success} />
                </View>
              </View>
              <Text style={styles.qactText}>مرشد سياحي</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.qactItem}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('JoinTrip')}
            >
              <View style={styles.qactIcon}><Ionicons name="ticket" size={iconSize.xl} color={colors.primaryInk} /></View>
              <Text style={styles.qactText}>رمز دعوة</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.qactItem}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('MainTabs', { screen: 'Chat', params: { filter: 'communities' } })}
          >
            <View style={styles.qactIcon}><Ionicons name="people" size={iconSize.xl} color={colors.primaryInk} /></View>
            <Text style={styles.qactText}>المجتمعات</Text>
          </TouchableOpacity>
        </View>

        {highlights.length > 0 ? (
          <>
            <SectionHeader title="لفتات الموسم" />
            <RtlScrollRow contentContainerStyle={styles.storiesRow}>
              {highlights.map((highlight) => (
                <TouchableOpacity
                  key={highlight.id}
                  style={styles.storyItem}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('DestinationDetail', { destinationId: highlight.destinationId })}
                >
                  <LinearGradient
                    colors={[colors.accent, colors.primary]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.storyRing}
                  >
                    <PlaceImage
                      source={
                        highlight.imageUrl
                          ? { uri: highlight.imageUrl }
                          : destinations.find((d) => d.id === highlight.destinationId)?.image ?? { uri: '' }
                      }
                      destinationId={highlight.destinationId}
                      style={styles.storyImage}
                    />
                  </LinearGradient>
                  <Text style={styles.storyLabel} numberOfLines={2}>{highlight.label}</Text>
                </TouchableOpacity>
              ))}
            </RtlScrollRow>
          </>
        ) : null}

        <SectionHeader
          title={`أفضل الوجهات في ${MONTH_NAMES[currentMonth - 1]}`}
          actionLabel="اسأل سند"
          onActionPress={() => navigation.navigate('GuideChat')}
        />
        <RtlScrollRow contentContainerStyle={styles.destinationsRow}>
          {monthlyDestinations.map((destination) => (
            <DestinationCard
              key={destination.id}
              destination={destination}
              width={shortRowWidth(monthlyDestinations.length)}
              onPress={() => navigation.navigate('DestinationDetail', { destinationId: destination.id })}
            />
          ))}
        </RtlScrollRow>

        {recommendedDestinations.length > 0 ? (
          <>
            <SectionHeader title="نرشّح لك" />
            <RtlScrollRow contentContainerStyle={styles.destinationsRow}>
              {recommendedDestinations.map((destination) => (
                <DestinationCard
                  key={destination.id}
                  destination={destination}
                  width={shortRowWidth(recommendedDestinations.length)}
                  onPress={() => navigation.navigate('DestinationDetail', { destinationId: destination.id })}
                />
              ))}
            </RtlScrollRow>
          </>
        ) : null}

        {profile && followingIds.length > 0 ? (
          <>
            <SectionHeader title="من مجتمعك" />
            {feed.length === 0 ? (
              <Text style={styles.emptyMuted}>ما فيه مدونات جديدة من اللي تتابعهم حالياً</Text>
            ) : (
              feed.map(({ post, author }) => (
                <TouchableOpacity
                  key={post.id}
                  style={styles.feedCard}
                  activeOpacity={0.9}
                  onPress={() => navigation.navigate('UserProfile', { userId: author.id })}
                >
                  <View style={styles.feedWho}>
                    <PersonAvatar avatarUrl={author.avatarUrl} size={28} />
                    <View>
                      <PersonName userId={author.id} style={styles.feedAuthor}>{author.name}</PersonName>
                      <Text style={styles.feedWhen}>كتب مدونة</Text>
                    </View>
                  </View>
                  <Image source={{ uri: post.imageUrl }} style={styles.feedImage} />
                  {post.caption ? <Text style={styles.feedCaption} numberOfLines={2}>{post.caption}</Text> : null}
                </TouchableOpacity>
              ))
            )}
          </>
        ) : null}

        <SectionHeader title="كل الوجهات" />
        <RtlScrollRow contentContainerStyle={styles.interestChipsRow}>
          <FilterChip label="الكل" active={!activeInterest} onPress={() => setActiveInterest(null)} />
          {INTEREST_TAGS.map((tag) => (
            <FilterChip key={tag} label={tag} active={activeInterest === tag} onPress={() => setActiveInterest(tag)} />
          ))}
        </RtlScrollRow>
        <RtlScrollRow contentContainerStyle={styles.destinationsRow}>
          {filteredAllDestinations.length === 0 ? (
            <Text style={[styles.emptyMuted, { paddingHorizontal: 0 }]}>ما فيه وجهات بهذا التصنيف حاليًا</Text>
          ) : (
            filteredAllDestinations.map((destination) => (
              <DestinationCard
                key={destination.id}
                destination={destination}
                width={shortRowWidth(filteredAllDestinations.length)}
                onPress={() => navigation.navigate('DestinationDetail', { destinationId: destination.id })}
              />
            ))
          )}
        </RtlScrollRow>

        {showGuidesButton ? null : (
          <TouchableOpacity
            style={styles.banner}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('TourGuides')}
          >
            <View style={styles.bannerIcon}>
              <Ionicons name="person-outline" size={iconSize.md} color={colors.primaryInk} />
              <View style={styles.bannerIconBadge}>
                <Ionicons name="checkmark-circle" size={iconSize.xs} color={colors.success} />
              </View>
            </View>
            <View style={styles.bannerTextWrap}>
              <Text style={styles.bannerTitle}>المرشدون السياحيون</Text>
              <Text style={styles.bannerSubtitle}>تصفّح دليل مرشدين معتمدين وابدأ محادثة معهم</Text>
            </View>
            <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
          </TouchableOpacity>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scrollContent: { paddingBottom: 140 },
  documentBanner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.red,
    borderRadius: radius.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.md,
  },
  documentBannerText: { flex: 1, color: colors.redDark, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  apphead: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  hi: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  bellButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    left: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.red,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  hiGreeting: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  hiName: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  nextTripWrap: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  nextTripBg: { minHeight: 190, justifyContent: 'flex-end', borderRadius: radius.xl },
  countBadge: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    backgroundColor: '#fff',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    alignItems: 'center',
  },
  countBadgeNum: { color: '#141a2b', fontSize: fontSize.title, fontWeight: '700' },
  countBadgeLabel: { color: '#5b6378', fontSize: fontSize.tiny },
  nextTripIn: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, paddingTop: spacing.xl, gap: spacing.xs },
  // Clear of the days-left badge in the corner.
  nextTripInBelowBadge: { paddingTop: spacing.xxl * 2 },
  nextTripLbl: { color: 'rgba(255,255,255,0.9)', fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
  nextTripTitle: { color: '#fff', fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  glassRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.xs },
  glassChip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  glassChipText: { color: '#fff', fontSize: fontSize.small, fontWeight: '600' },
  planTripBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: spacing.xs,
    backgroundColor: '#fff',
    borderRadius: radius.button,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.xs,
  },
  planTripBtnText: { color: '#141a2b', fontSize: fontSize.base, fontWeight: '700' },
  askCard: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.lg,
    gap: spacing.sm,
  },
  askTop: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  askIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  askSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  askIn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    minHeight: 44,
  },
  askInput: { flex: 1, color: colors.text, fontSize: fontSize.body },
  askGo: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggRow: { flexDirection: 'row-reverse', gap: spacing.xs },
  suggChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  suggChipText: { color: colors.text, fontSize: fontSize.small },
  qact: {
    flexDirection: 'row-reverse',
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  qactItem: { flex: 1, alignItems: 'center', gap: spacing.xs },
  // Same tile and icon size as IconTile on the Discover page.
  qactIcon: {
    width: 62,
    height: 62,
    borderRadius: radius.card,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qactIconMain: { backgroundColor: colors.primary },
  qactIconBadge: { position: 'absolute', bottom: spacing.sm, left: spacing.sm, backgroundColor: colors.primarySoft, borderRadius: radius.pill },
  qactText: { color: colors.text, fontSize: fontSize.small, fontWeight: '600', textAlign: 'center' },
  storiesRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, gap: spacing.md, marginBottom: spacing.xl },
  storyItem: { alignItems: 'center', width: 84, gap: spacing.xs },
  storyRing: { width: 80, height: 80, borderRadius: radius.pill, padding: 2.5 },
  storyImage: {
    width: '100%',
    height: '100%',
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.background,
    backgroundColor: colors.surfaceAlt,
  },
  storyLabel: { color: colors.text, fontSize: fontSize.small, fontWeight: '600', textAlign: 'center' },
  destinationsRow: { flexDirection: 'row-reverse', gap: spacing.md, paddingHorizontal: spacing.lg, marginBottom: spacing.xl },
  interestChipsRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, marginBottom: spacing.md },
  emptyMuted: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'right', paddingHorizontal: spacing.lg, marginBottom: spacing.lg },
  feedCard: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  feedWho: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  feedAuthor: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  feedWhen: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  feedImage: { width: '100%', height: 160, borderRadius: radius.md },
  feedCaption: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  banner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  bannerIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bannerIconBadge: {
    position: 'absolute',
    bottom: -2,
    left: -2,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
  },
  bannerTextWrap: { flex: 1 },
  bannerTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  bannerSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: 2 },
});
