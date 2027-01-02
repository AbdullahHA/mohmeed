import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Image,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Share,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import { PersonName } from '../components/TeamBadge';
import BackButton, { HeaderButton } from '../components/BackButton';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { storePendingHeart } from '../lib/pendingDeepLink';
import { toName } from '../lib/toName';
import { useColumnWidth } from '../lib/columns';
import { Alert } from '../lib/alert';
import { PLACE_TYPE_LABELS, type PlaceType } from '../data/places';
import CityGuides from '../components/CityGuides';
import EmptyCity, { SuggestPlaceCard } from '../components/EmptyCity';
import EmptyState from '../components/EmptyState';
import NothingFound from '../components/NothingFound';
import PlaceList from '../components/PlaceList';
import { countOf, MEMBERS } from '../lib/arabicCount';
import IconTile from '../components/IconTile';
import PostThumb from '../components/PostThumb';
import PersonAvatar from '../components/PersonAvatar';
import PrayerTimesCard from '../components/PrayerTimesCard';
import RtlScrollRow from '../components/RtlScrollRow';
import PlaceStatusBanner from '../components/PlaceStatusBanner';
import { useAppState } from '../context/AppState';
import { cityByHand } from '../lib/travelStats';
import { useContent } from '../context/ContentContext';
import { useSavedCities } from '../hooks/useSavedItems';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { searchGooglePlaces, cacheGooglePlace, getPlacePhotoUrl, type GooglePlaceResult } from '../lib/googlePlaces';
import { fetchDestinationStatusFlag, type PlaceStatusFlag } from '../lib/placeStatus';
import { loadUpcomingEvents, type EventRow } from '../lib/events';
import { logMissedSearch, searchContent } from '../lib/search';
import { fetchWeatherNow, type WeatherNow } from '../lib/weather';
import { STORE_URL } from '../lib/shareLinks';
import { distanceFromCity, estimateFlightMinutes, formatFlightDuration } from '../lib/geo';
import { timeZoneOf } from '../data/destinations';
import { useAuth } from '../context/AuthContext';
import type { RootStackParamList } from '../navigation/types';
import type { TravelPost } from '../types';
import PlaceImage from '../components/PlaceImage';
import NotFound from '../components/NotFound';
import PostViewer from '../components/PostViewer';

type Route = RouteProp<RootStackParamList, 'DestinationDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;
type TypeFilter = 'all' | PlaceType;
type CityTab = 'places' | 'posts';

const TYPES: PlaceType[] = ['food', 'cafe', 'hotels', 'experiences', 'events', 'nature', 'landmarks', 'shopping'];

const MONTH_NAMES = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];
const MONTH_SHORT = ['ينا', 'فبر', 'مار', 'أبر', 'ماي', 'يون', 'يول', 'أغس', 'سبت', 'أكت', 'نوف', 'ديس'];
const RIYADH_COORDINATE = { latitude: 24.7136, longitude: 46.6753 };

type CityPost = TravelPost & {
  authorName: string;
  authorAvatarUrl: string | null;
};

export default function DestinationDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(260);
  const singleGuideWidth = useColumnWidth(1, 0, spacing.xl);
  const postWidth = useColumnWidth(3, 2, spacing.xl);
  const {
    visitedStamps,
    toggleVisited,
    manualVisitedPlaces,
    removeManualVisitedPlace,
    sendGuideMessage,
    blockedUserIds,
    communities,
    removeTravelPost,
  } = useAppState();
  const { session } = useAuth();
  const myId = session?.user.id;
  const { destinations, places, refresh, isHiddenCity } = useContent();
  const savedCities = useSavedCities();
  const { requireAccount, signUp } = useRequireAccount();
  const destination = destinations.find((d) => d.id === route.params.destinationId);
  const community = communities.find((c) => c.destinationId === route.params.destinationId);
  const [activeType, setActiveType] = useState<TypeFilter>('all');
  const [activeTab, setActiveTab] = useState<CityTab>('places');
  const [posts, setPosts] = useState<CityPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsFailed, setPostsFailed] = useState(false);
  const [postsAttempt, setPostsAttempt] = useState(0);
  const [openPost, setOpenPost] = useState<CityPost | null>(null);
  const shownPosts = posts.filter((p) => !blockedUserIds.includes(p.userId));
  const [placeQuery, setPlaceQuery] = useState('');
  /** What Google found for the words in the box. Null until it's asked. */
  const [googleResults, setGoogleResults] = useState<GooglePlaceResult[] | null>(null);
  const [googleSearching, setGoogleSearching] = useState(false);
  const [openingResultId, setOpeningResultId] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherNow | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [statusFlag, setStatusFlag] = useState<PlaceStatusFlag | null>(null);

  useEffect(() => {
    if (!destination) {
      setStatusFlag(null);
      return;
    }
    let cancelled = false;
    fetchDestinationStatusFlag(destination.id).then((flag) => {
      if (!cancelled) setStatusFlag(flag);
    });
    return () => {
      cancelled = true;
    };
  }, [destination?.id]);

  useEffect(() => {
    if (!destination?.latitude || !destination?.longitude) return;
    let cancelled = false;
    fetchWeatherNow({ latitude: destination.latitude, longitude: destination.longitude }).then((w) => {
      if (!cancelled) setWeather(w);
    });
    return () => {
      cancelled = true;
    };
  }, [destination?.id]);

  useEffect(() => {
    if (!destination || activeTab !== 'posts' || !myId) return;
    let cancelled = false;
    setPostsLoading(true);
    setPostsFailed(false);
    supabase
      .from('travel_posts')
      .select('id,user_id,image_url,caption,destination_id,created_at,profiles(name,avatar_url)')
      .eq('destination_id', destination.id)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (cancelled) return;
        setPostsLoading(false);
        if (error) {
          setPostsFailed(true);
          return;
        }
        setPosts(
          (data ?? []).map((row: any) => ({
            id: row.id,
            userId: row.user_id,
            imageUrl: row.image_url,
            caption: row.caption ?? '',
            destinationId: row.destination_id,
            createdAt: new Date(row.created_at).getTime(),
            authorName: row.profiles?.name ?? '',
            authorAvatarUrl: row.profiles?.avatar_url ?? null,
          }))
        );
      });
    return () => {
      cancelled = true;
    };
  }, [destination?.id, activeTab, myId, postsAttempt]);

  const destinationPlaces = useMemo(
    () => places.filter((p) => p.destinationId === route.params.destinationId),
    [places, route.params.destinationId]
  );
  const types = useMemo(() => TYPES.filter((type) => destinationPlaces.some((p) => p.type === type)), [destinationPlaces]);
  const search = placeQuery.trim();
  const latestSearch = useRef(search);
  latestSearch.current = search;
  const shownPlaces = useMemo(
    () =>
      search
        ? searchContent(search, destination ? [destination] : [], destinationPlaces).places
        : destinationPlaces.filter((p) => activeType === 'all' || p.type === activeType),
    [search, destination, destinationPlaces, activeType]
  );

  const isEmptyCity = destinationPlaces.length === 0;
  useEffect(() => {
    if (!isEmptyCity) return;
    let cancelled = false;
    loadUpcomingEvents()
      .then((rows) => !cancelled && setEvents(rows))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isEmptyCity]);

  if (!destination) {
    return <NotFound title={isHiddenCity(route.params.destinationId) ? 'المدينة غير معروضة حاليًا' : 'ما لقينا الوجهة'} />;
  }

  const stamped = visitedStamps.some((s) => s.destinationId === destination.id);
  const byHand = stamped ? undefined : cityByHand(manualVisitedPlaces, destination.name, destination.country);
  const isVisited = stamped || byHand !== undefined;
  const isSaved = savedCities.isSaved(destination);

  const flightMinutes =
    destination.id !== 'riyadh' && destination.latitude != null && destination.longitude != null
      ? estimateFlightMinutes(RIYADH_COORDINATE, { latitude: destination.latitude, longitude: destination.longitude })
      : null;

  const askGuide = () => {
    sendGuideMessage(`وش أفضل وقت وأماكن أزورها في ${destination.name}؟`);
    navigation.navigate('GuideChat');
  };

  const hasCoordinate = destination.latitude != null && destination.longitude != null;

  const handleSearch = async () => {
    if (!search || googleSearching) return;
    setGoogleSearching(true);
    try {
      const results = hasCoordinate
        ? await searchGooglePlaces(search, { latitude: destination.latitude!, longitude: destination.longitude! })
        : [];
      if (latestSearch.current !== search) return;
      setGoogleResults(results);
      if (results.length + shownPlaces.length === 0) logMissedSearch(search);
    } catch {
      Alert.alert('ما قدرنا نبحث', 'تأكد من الاتصال وحاول مرة ثانية.');
    } finally {
      setGoogleSearching(false);
    }
  };

  const deletePost = async (post: TravelPost) => {
    const { error } = await removeTravelPost(post.id);
    if (error) {
      Alert.alert('ما انحذفت الصورة', error);
      return;
    }
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
    setOpenPost(null);
  };

  const handleOpenGoogleResult = (result: GooglePlaceResult) => {
    requireAccount('trip', async () => {
      setOpeningResultId(result.id);
      try {
        const placeId = await cacheGooglePlace(result, destination.id);
        if (!placeId) throw new Error('not saved');
        await refresh();
        navigation.navigate('PlaceDetail', { placeId });
      } catch {
        Alert.alert('ما قدرنا نفتح المكان', 'تأكد من الاتصال وحاول مرة ثانية.');
      } finally {
        setOpeningResultId(null);
      }
    });
  };

  const currentMonth = new Date().getMonth() + 1;

  /** One they added themselves is deleted for good, as in the passport, so it asks first. */
  const askToRemove = (id: string) =>
    Alert.alert('حذف الختم؟', `بيُحذف «${destination.name}» من جوازك.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => void removeManualVisitedPlace(id) },
    ]);

  const handleShare = () => {
    Share.share({ message: `${destination.name}: ${destination.tagline}\nشوفها في يلا نسافر: ${STORE_URL}` });
  };

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView {...topImage.scrollProps} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={[styles.imageWrap, topImage.imageStyle]}>
          <PlaceImage source={destination.image} destinationId={destination.id} style={styles.image} />
          <View style={[styles.headerRow, topImage.buttonsStyle]}>
            <BackButton variant="overlay" onPress={() => navigation.goBack()} />
            <View style={styles.glassGroup}>
              <HeaderButton variant="overlay" icon="share-outline" label="مشاركة" onPress={handleShare} />
              <HeaderButton
                variant="overlay"
                icon={isSaved ? 'heart' : 'heart-outline'}
                color={isSaved ? colors.heart : undefined}
                label={isSaved ? 'إزالة من محفوظاتي' : 'احفظ في محفوظاتي'}
                onPress={() =>
                  requireAccount('favoriteDestination', () => savedCities.toggle(destination), () =>
                    storePendingHeart({ kind: 'city', id: destination.id })
                  )
                }
              />
            </View>
          </View>
          {destination.country ? (
            <View style={styles.countryBadge}>
              <Text style={styles.countryBadgeText}>{destination.country}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.body}>
          <Text style={styles.name}>{destination.name}</Text>
          <Text style={styles.tagline}>{destination.tagline}</Text>
          <PlaceStatusBanner flag={statusFlag} />

          <TouchableOpacity
            style={[styles.stampButton, isVisited && styles.stampButtonActive]}
            onPress={() => requireAccount('visited', () => (byHand ? askToRemove(byHand.id) : toggleVisited(destination.id)))}
            activeOpacity={0.85}
          >
            <Ionicons
              name={isVisited ? 'checkmark-circle' : 'ribbon-outline'}
              size={iconSize.sm}
              color={isVisited ? colors.textOnPrimary : colors.textOnSoft}
            />
            <Text style={[styles.stampButtonText, isVisited && styles.stampButtonTextActive]}>
              {isVisited ? 'زرتها' : 'أضفها لأماكن زرتها'}
            </Text>
          </TouchableOpacity>

          {flightMinutes != null || weather ? (
            <View style={styles.statsRow}>
              {flightMinutes != null ? (
                <View style={styles.statCard}>
                  <Text style={styles.statLabel}>من الرياض</Text>
                  <View style={styles.statValueRow}>
                    <Ionicons name="airplane" size={iconSize.xs} color={colors.text} style={styles.statIcon} />
                    <Text style={styles.statValue}>~{formatFlightDuration(flightMinutes)}</Text>
                  </View>
                </View>
              ) : null}
              {weather ? (
                <View style={styles.statCard}>
                  <Text style={styles.statLabel}>الطقس الحين</Text>
                  <Text style={styles.statValue}>{weather.tempC}° {weather.condition}</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          <Text style={styles.whyVisit}>{destination.whyVisit}</Text>

          <Text style={styles.sectionTitle}>أفضل وقت للزيارة</Text>
          <View style={styles.monthsChart}>
            {MONTH_SHORT.map((label, i) => {
              const month = i + 1;
              const isBest = destination.bestMonths.includes(month);
              const isCurrent = month === currentMonth;
              return (
                <View key={month} style={styles.monthColumn}>
                  <View
                    style={[
                      styles.monthBar,
                      isBest ? styles.monthBarGood : styles.monthBarMuted,
                      isCurrent && styles.monthBarCurrent,
                    ]}
                  />
                  <Text style={[styles.monthLabel, isCurrent && styles.monthLabelCurrent]}>{label}</Text>
                </View>
              );
            })}
          </View>
          {destination.bestMonths.includes(currentMonth) ? (
            <Text style={styles.monthsVerdict}>{MONTH_NAMES[currentMonth - 1]} وقت ممتاز للزيارة</Text>
          ) : null}

          {destination.latitude && destination.longitude ? (
            <PrayerTimesCard
              coordinate={{ latitude: destination.latitude, longitude: destination.longitude, country: destination.country }}
              timezone={timeZoneOf(destination)}
            />
          ) : null}

          <View style={styles.guides}>
            <CityGuides city={destination} singleWidth={singleGuideWidth} />
          </View>

          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'places' && styles.tabButtonActive]}
              activeOpacity={0.8}
              onPress={() => setActiveTab('places')}
            >
              <Text style={[styles.tabText, activeTab === 'places' && styles.tabTextActive]}>الأماكن</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'posts' && styles.tabButtonActive]}
              activeOpacity={0.8}
              onPress={() => setActiveTab('posts')}
            >
              <Text style={[styles.tabText, activeTab === 'posts' && styles.tabTextActive]}>صور المسافرين</Text>
            </TouchableOpacity>
          </View>

          {activeTab === 'places' ? (
            <>
              {types.length > 1 && !search ? (
                <RtlScrollRow style={styles.typeFiltersScroll} contentContainerStyle={styles.typeFiltersRow}>
                  {(['all', ...types] as TypeFilter[]).map((item) => {
                    const active = activeType === item;
                    return (
                      <TouchableOpacity
                        key={item}
                        style={[styles.typeFilterChip, active && styles.typeFilterChipActive]}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => setActiveType(item)}
                      >
                        <Text style={[styles.typeFilterText, active && styles.typeFilterTextActive]}>
                          {item === 'all' ? 'الكل' : PLACE_TYPE_LABELS[item]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </RtlScrollRow>
              ) : null}

              <View style={styles.googleSearchBar}>
                <TouchableOpacity activeOpacity={0.8} onPress={handleSearch} disabled={googleSearching} accessibilityRole="button" accessibilityLabel="بحث" hitSlop={14}>
                  {googleSearching ? (
                    <ActivityIndicator size="small" color={colors.primaryInk} />
                  ) : (
                    <Ionicons name="search" size={iconSize.sm} color={colors.textMuted} />
                  )}
                </TouchableOpacity>
                <TextInput
                  style={styles.googleSearchInput}
                  placeholder={`دور على أي مكان في ${destination.name}`}
                  placeholderTextColor={colors.textFaint}
                  value={placeQuery}
                  onChangeText={(text) => {
                    setPlaceQuery(text);
                    setGoogleResults(null);
                  }}
                  onSubmitEditing={handleSearch}
                  returnKeyType="search"
                  textAlign="right"
                  clearButtonMode="while-editing"
                />
              </View>

              {isEmptyCity && !search ? (
                <EmptyCity city={destination} events={events} />
              ) : (
                <PlaceList
                  places={shownPlaces}
                  largeFirst={!search}
                  keepOrder={!!search}
                  whereOf={(place) => distanceFromCity(place.coordinate, destination)}
                />
              )}

              {search && googleResults === null && !googleSearching ? (
                <TouchableOpacity style={styles.searchMore} activeOpacity={0.7} accessibilityRole="button" onPress={handleSearch}>
                  <Text style={styles.searchMoreText}>دور على «{search}» في Google</Text>
                </TouchableOpacity>
              ) : null}
              {search && googleResults !== null && googleResults.length > 0 ? (
                <>
                  <Text style={[styles.sectionTitle, styles.fromGoogle]}>من Google</Text>
                  <View style={styles.googleResultsList}>
                    {googleResults.map((result) => (
                      <TouchableOpacity
                        key={result.id}
                        style={styles.googleResultCard}
                        activeOpacity={0.85}
                        disabled={openingResultId === result.id}
                        onPress={() => handleOpenGoogleResult(result)}
                      >
                        {result.photoName ? (
                          <Image
                            source={{ uri: getPlacePhotoUrl(result.photoName, 200) ?? undefined }}
                            style={styles.googleResultImage}
                          />
                        ) : (
                          <View style={[styles.googleResultImage, styles.googleResultImagePlaceholder]}>
                            <Ionicons name="location-outline" size={iconSize.md} color={colors.textFaint} />
                          </View>
                        )}
                        <View style={styles.googleResultTextWrap}>
                          <Text style={styles.googleResultName} numberOfLines={1}>{result.name}</Text>
                          <Text style={styles.googleResultAddress} numberOfLines={1}>{result.address}</Text>
                          {result.rating ? (
                            <View style={styles.googleResultRatingRow}>
                              <Ionicons name="star" size={iconSize.xs} color={colors.accentDark} />
                              <Text style={styles.googleResultRatingText}>{result.rating.toFixed(1)}</Text>
                              {result.ratingCount ? (
                                <Text style={styles.googleResultRatingCount}>({result.ratingCount})</Text>
                              ) : null}
                            </View>
                          ) : null}
                        </View>
                        {openingResultId === result.id ? (
                          <ActivityIndicator size="small" color={colors.primaryInk} />
                        ) : (
                          <Ionicons name="add-circle-outline" size={iconSize.lg} color={colors.primaryInk} />
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              ) : null}
              {search && googleResults?.length === 0 && shownPlaces.length === 0 ? (
                <NothingFound
                  title={`ما لقينا «${search}»`}
                  subtitle="جرّب اسم أقصر، أو اسأل سند، أو اقترحه علينا."
                  question={`${search} في ${destination.name}`}
                  suggest={{ name: search, city: destination.name }}
                />
              ) : null}
              {isEmptyCity || search ? null : (
                <View style={styles.suggest}>
                  <SuggestPlaceCard city={destination.name} />
                </View>
              )}
            </>
          ) : !myId ? (
            <EmptyState
              icon="images-outline"
              title="سجّل عشان تشوف صور المسافرين"
              subtitle="الصور والآراء للي عندهم حساب، والتسجيل مجاني."
              actionLabel="سجّل الآن"
              onAction={() => void signUp()}
            />
          ) : postsLoading && shownPosts.length === 0 ? (
            <ActivityIndicator color={colors.primaryInk} style={styles.postsLoading} />
          ) : postsFailed && shownPosts.length === 0 ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="ما قدرنا نحمّلها"
              subtitle="تأكد من الاتصال وحاول مرة ثانية."
              actionLabel="حاول مرة ثانية"
              onAction={() => setPostsAttempt((n) => n + 1)}
            />
          ) : shownPosts.length === 0 ? (
            <Text style={styles.emptyPlacesText}>ما فيه صور من {destination.name} للحين</Text>
          ) : (
            <View style={styles.postsGrid}>
              {shownPosts.map((post) => (
                <TouchableOpacity
                  key={post.id}
                  style={[styles.postTile, { width: postWidth }]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`صورة ${post.authorName}`}
                  onPress={() => setOpenPost(post)}
                >
                  <PostThumb uri={post.imageUrl} style={styles.postImage} />
                  <View style={styles.postAuthorRow}>
                    <PersonAvatar avatarUrl={post.authorAvatarUrl ?? undefined} name={post.authorName} size={18} />
                    <PersonName userId={post.userId} style={styles.postAuthorName} numberOfLines={1}>{post.authorName}</PersonName>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {community ? (
            <TouchableOpacity
              style={styles.communityCard}
              activeOpacity={0.85}
              accessibilityRole="button"
              onPress={() => navigation.navigate('CommunityChat', { communityId: community.id })}
            >
              <IconTile emoji={community.emoji} color={community.color} size={48} />
              <View style={styles.communityBody}>
                <Text style={styles.communityName} numberOfLines={1}>{community.name}</Text>
                <Text style={styles.communityText} numberOfLines={1}>
                  {community.memberCount > 0 ? `${countOf(community.memberCount, MEMBERS)} · ` : ''}
                  {community.joined ? 'ادخل المحادثة' : 'اسأل ناس زارتها'}
                </Text>
              </View>
              <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
            </TouchableOpacity>
          ) : null}

          {isEmptyCity ? null : (
            <TouchableOpacity style={styles.guideLink} hitSlop={12} activeOpacity={0.8} accessibilityRole="button" onPress={askGuide}>
              <Ionicons name="sparkles" size={iconSize.sm} color={colors.textOnSoft} />
              <Text style={styles.guideLinkText}>اسأل سند عن {destination.name}</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
      {topImage.statusBar}
      <PostViewer
        post={openPost}
        author={openPost && openPost.userId !== myId ? { id: openPost.userId, name: openPost.authorName } : undefined}
        onDelete={openPost && openPost.userId === myId ? deletePost : undefined}
        onAuthorPress={() => {
          if (!openPost) return;
          setOpenPost(null);
          navigation.navigate('UserProfile', { userId: openPost.userId });
        }}
        onClose={() => setOpenPost(null)}
      />

      <View style={styles.stickyBar}>
        <TouchableOpacity
          style={styles.planTripButton}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('CreateTrip', { destinationId: destination.id })}
        >
          <Text style={styles.planTripButtonText}>خطط رحلة {toName(destination.name)}</Text>
        </TouchableOpacity>
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scrollContent: { paddingBottom: 100 },
  imageWrap: { width: '100%' },
  image: { width: '100%', height: '100%' },
  headerRow: {
    position: 'absolute',
    top: spacing.xl,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  glassGroup: { flexDirection: 'row-reverse', gap: spacing.sm },
  countryBadge: {
    position: 'absolute',
    bottom: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.overlay,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  countryBadgeText: { color: colors.textOnPrimary, fontSize: fontSize.small, fontWeight: '700' },
  guides: { marginBottom: spacing.lg },
  stampButton: {
    alignSelf: 'flex-end',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.button,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.sm,
  },
  stampButtonActive: {
    backgroundColor: colors.primary,
  },
  stampButtonText: { color: colors.textOnSoft, fontSize: fontSize.small, fontWeight: '700' },
  stampButtonTextActive: { color: colors.textOnPrimary },
  body: { padding: spacing.xl },
  name: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  tagline: { color: colors.textMuted, fontSize: fontSize.bodyLg, textAlign: 'right', marginTop: 4 },
  whyVisit: { color: colors.text, fontSize: fontSize.bodyLg, lineHeight: 22, textAlign: 'right', marginTop: spacing.lg, marginBottom: spacing.xl },
  statsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.lg },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    alignItems: 'flex-end',
  },
  statLabel: { color: colors.textMuted, fontSize: fontSize.small, marginBottom: 4 },
  statValueRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  statIcon: { transform: [{ scaleX: -1 }] },
  statValue: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginBottom: spacing.sm },
  monthsChart: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 56,
    marginBottom: spacing.xs,
  },
  monthColumn: { alignItems: 'center', gap: 4, flex: 1 },
  monthBar: { width: 10, height: 28, borderRadius: 4 },
  monthBarGood: { backgroundColor: colors.success },
  monthBarMuted: { backgroundColor: colors.surfaceAlt },
  monthBarCurrent: { borderWidth: 1.5, borderColor: colors.primary },
  monthLabel: { color: colors.textFaint, fontSize: fontSize.tiny },
  monthLabelCurrent: { color: colors.textOnSoft, fontWeight: '700' },
  monthsVerdict: { color: colors.successDark, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right', marginBottom: spacing.xl },
  tabsRow: {
    flexDirection: 'row-reverse',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  tabButton: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border,
  },
  tabButtonActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  tabText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  tabTextActive: { color: colors.primaryInk },
  typeFiltersScroll: {
    flexGrow: 0,
    flexShrink: 0,
    marginBottom: spacing.md,
  },
  typeFiltersRow: {
    flexDirection: 'row-reverse',
    gap: spacing.sm,
  },
  typeFilterChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  typeFilterChipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  typeFilterText: {
    color: colors.text,
    fontSize: fontSize.base,
    fontWeight: '600',
  },
  typeFilterTextActive: { color: colors.primaryInk },
  emptyPlacesText: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    textAlign: 'center',
    marginBottom: spacing.lg,
    paddingVertical: spacing.md,
  },
  searchMore: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  searchMoreText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  fromGoogle: { marginTop: spacing.lg },
  suggest: { marginTop: spacing.lg },
  postsLoading: { marginVertical: spacing.xl },
  googleSearchBar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  googleSearchInput: { flex: 1, color: colors.text, fontSize: fontSize.body },
  googleResultsList: { gap: spacing.sm },
  googleResultCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  googleResultImage: { width: 48, height: 48, borderRadius: radius.sm },
  googleResultImagePlaceholder: { backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  googleResultTextWrap: { flex: 1 },
  googleResultName: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  googleResultAddress: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 1 },
  googleResultRatingRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 3, marginTop: 2 },
  googleResultRatingText: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '700' },
  googleResultRatingCount: { color: colors.textFaint, fontSize: fontSize.tiny },
  postsGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 2, marginBottom: spacing.lg },
  postTile: { aspectRatio: 4 / 5 },
  postImage: { width: '100%', height: '100%', borderRadius: radius.sm },
  postAuthorRow: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    left: 4,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.overlay,
    borderRadius: radius.tag,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  postAuthorName: { color: colors.textOnPrimary, fontSize: fontSize.tiny, fontWeight: '600', flexShrink: 1 },
  guideLink: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  guideLinkText: { color: colors.textOnSoft, fontWeight: '600', fontSize: fontSize.body },
  stickyBar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  planTripButton: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planTripButtonText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
  communityCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  communityBody: { flex: 1, gap: 2 },
  communityName: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  communityText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
});
