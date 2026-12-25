import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, fixedColors, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import PlaceMiniMap from '../components/PlaceMiniMap';
import AddToTripSheet from '../components/AddToTripSheet';
import AddedToast from '../components/AddedToast';
import QuickRateSheet from '../components/QuickRateSheet';
import PersonAvatar from '../components/PersonAvatar';
import ShareToFriendSheet from '../components/ShareToFriendSheet';
import PlaceStatusBanner from '../components/PlaceStatusBanner';
import { getMapsUrl } from '../utils/place';
import { encodePlaceShareMessage } from '../lib/placeShare';
import { fetchPlaceStatusFlag, type PlaceStatusFlag } from '../lib/placeStatus';
import { placeShareText } from '../lib/shareLinks';
import { logEvent } from '../lib/analytics';
import { Alert } from '../lib/alert';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { PLACE_TYPE_LABELS } from '../data/places';
import { Glyph } from '../components/IconTile';
import type { Trip, ItinerarySlot, PlaceQuickRating, QuickRateTag } from '../types';
import type { RootStackParamList } from '../navigation/types';
import PlaceImage from '../components/PlaceImage';
import { openLink } from '../lib/openLink';
import NotFound from '../components/NotFound';
import ReportButton from '../components/ReportButton';
import { useContentReport } from '../hooks/useContentReport';

type Route = RouteProp<RootStackParamList, 'PlaceDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

// Honest price-per-person bucket derived from the real 1–3 price level
// (we don't have a real per-place SAR range, so this is a bucket, not a
// made-up number).
export default function PlaceDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(300);
  const { recommendedPlaceIds, toggleRecommended, trips, addItineraryItem, removeItineraryItem, followingIds, friends } = useAppState();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const { places, allPlaces, destinations, openSharedPlace } = useContent();
  const { placeId } = route.params;
  const place = places.find((p) => p.id === placeId);
  // Someone can share a place this phone doesn't have in its list yet.
  const [searching, setSearching] = useState(!place);
  useEffect(() => {
    if (place) return;
    let cancelled = false;
    setSearching(true);
    openSharedPlace(placeId)
      .catch(() => false)
      .then(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [placeId, !place, openSharedPlace]);
  const [pickerVisible, setPickerVisible] = useState(false);
  const [shareSheetVisible, setShareSheetVisible] = useState(false);
  const [toast, setToast] = useState<{ tripId: string; tripTitle: string; itemId: string } | null>(null);
  const [rateSheetVisible, setRateSheetVisible] = useState(false);
  const [ratings, setRatings] = useState<PlaceQuickRating[]>([]);
  const [myRating, setMyRating] = useState<PlaceQuickRating | null>(null);
  const [statusFlag, setStatusFlag] = useState<PlaceStatusFlag | null>(null);
  const report = useContentReport();
  const shownRatings = ratings.filter((r) => !report.isBlocked(r.userId));

  useEffect(() => {
    if (!place) {
      setStatusFlag(null);
      return;
    }
    let cancelled = false;
    fetchPlaceStatusFlag(place.id).then((flag) => {
      if (!cancelled) setStatusFlag(flag);
    });
    return () => {
      cancelled = true;
    };
  }, [place?.id]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const loadRatings = async () => {
    if (!place) return;
    const { data } = await supabase
      .from('place_quick_ratings')
      .select('id,place_id,user_id,stars,tags,note,created_at,user:profiles(name,avatar_url)')
      .eq('place_id', place.id)
      .order('created_at', { ascending: false });
    const mapped: PlaceQuickRating[] = ((data ?? []) as any[]).map((r) => ({
      id: r.id,
      placeId: r.place_id,
      userId: r.user_id,
      stars: r.stars,
      tags: r.tags ?? [],
      note: r.note,
      createdAt: new Date(r.created_at).getTime(),
      user: r.user ? { name: r.user.name, avatarUrl: r.user.avatar_url ?? null } : null,
    }));
    mapped.sort((a, b) => {
      const aFollowed = followingIds.includes(a.userId) ? 1 : 0;
      const bFollowed = followingIds.includes(b.userId) ? 1 : 0;
      if (aFollowed !== bFollowed) return bFollowed - aFollowed;
      return b.createdAt - a.createdAt;
    });
    setRatings(mapped);
    setMyRating(mapped.find((r) => r.userId === profile?.id) ?? null);
  };

  useEffect(() => {
    loadRatings();
  }, [place?.id]);

  const handleSubmitRating = async (stars: number, tags: QuickRateTag[], note: string) => {
    if (!place || !profile) return;
    const { error } = await supabase
      .from('place_quick_ratings')
      .upsert({ place_id: place.id, user_id: profile.id, stars, tags, note: note || null }, { onConflict: 'place_id,user_id' });
    if (error) {
      Alert.alert('تعذّر حفظ تقييمك', 'حاول مرة ثانية.');
      return;
    }
    setRateSheetVisible(false);
    loadRatings();
  };

  if (!place && searching) {
    return (
      <SafeAreaView style={[styles.container, styles.loading]}>
        <ActivityIndicator color={colors.primaryInk} />
      </SafeAreaView>
    );
  }

  if (!place) {
    return <NotFound title={allPlaces.some((p) => p.id === placeId) ? 'المكان غير معروض حاليًا' : 'ما لقينا المكان'} />;
  }

  const mapsUrl = getMapsUrl(place.coordinate);
  const isRecommended = recommendedPlaceIds.includes(place.id);
  const destination = destinations.find((d) => d.id === place.destinationId);
  const locationLabel = [destination?.name, destination?.country].filter(Boolean).join('، ');

  const handleAddToTrip = () => {
    requireAccount('trip', () => {
      if (trips.length === 0) {
        navigation.navigate('CreateTrip');
        return;
      }
      setPickerVisible(true);
    });
  };

  const handleAdd = async (trip: Trip, day: string | null, slot: ItinerarySlot | null, notifyGroup: boolean) => {
    const WEEKDAY = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const dayLabel = day ? WEEKDAY[new Date(day + 'T00:00:00').getDay()] : 'غير محدد';
    const created = await addItineraryItem(trip.id, {
      day: dayLabel,
      time: slot ?? '—',
      title: place.name,
      itemDate: day,
      slot,
      placeId: place.id,
      kind: 'place',
    });
    setPickerVisible(false);
    if (!created) {
      Alert.alert('تعذّر الإضافة للجدول', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    if (notifyGroup && profile) {
      await supabase.from('trip_messages').insert({
        trip_id: trip.id,
        from_id: profile.id,
        text: `أضاف ${place.name} للجدول${day ? `، ${dayLabel}` : ''}`,
      });
    }
    setToast({ tripId: trip.id, tripTitle: trip.title, itemId: created.id });
  };

  const handleShareToFriend = async (friend: { id: string }) => {
    setShareSheetVisible(false);
    if (!profile) return;
    const { error } = await supabase.from('direct_messages').insert({
      sender_id: profile.id,
      recipient_id: friend.id,
      text: encodePlaceShareMessage(place.id),
    });
    if (error) {
      Alert.alert('تعذّر مشاركة المكان', 'حاول مرة ثانية.');
      return;
    }
    navigation.navigate('FriendChat', { friendId: friend.id });
  };

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={[styles.imageWrap, topImage.imageStyle]}>
          <PlaceImage source={place.image} placeType={place.type} style={styles.image} />
          <LinearGradient
            colors={['transparent', `${fixedColors.category[place.type]}59`]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={[styles.imageHeader, topImage.buttonsStyle]}>
            <BackButton variant="overlay" onPress={() => navigation.goBack()} />
            <View style={styles.glassGroup}>
              <HeaderButton
                variant="overlay"
                icon="share-outline"
                label="مشاركة"
                onPress={() => {
                  logEvent('place_shared', { placeId: place.id });
                  Share.share({
                    message: placeShareText(place, [PLACE_TYPE_LABELS[place.type], destination?.name].filter(Boolean).join('، ')),
                  });
                }}
              />
              <HeaderButton
                variant="overlay"
                icon="chatbubble-ellipses-outline"
                label="محادثة"
                onPress={() => requireAccount('chat', () => setShareSheetVisible(true))}
              />
              <HeaderButton
                variant="overlay"
                icon={isRecommended ? 'heart' : 'heart-outline'}
                color={isRecommended ? colors.heart : undefined}
                label={isRecommended ? 'إزالة من محفوظاتي' : 'احفظ في محفوظاتي'}
                onPress={() => requireAccount('recommend', () => toggleRecommended(place.id))}
              />
            </View>
          </View>
        </View>

        <View style={styles.body}>
          <View style={styles.chipsRow}>
            <View style={[styles.chip, styles.chipGold]}>
              <Text style={styles.chipGoldText}>{PLACE_TYPE_LABELS[place.type]}</Text>
            </View>
            {place.category ? (
              <View style={styles.chip}>
                <Text style={styles.chipText}>{place.category}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.name}>{place.name}</Text>

          {place.rating > 0 ? (
            <View style={styles.subRow}>
              <View style={styles.subRate}>
                <Ionicons name="star" size={iconSize.xs} color={colors.accentDark} />
                <Text style={styles.subRateText}>{place.rating.toFixed(1)}</Text>
              </View>
            </View>
          ) : null}

          <PlaceStatusBanner flag={statusFlag} />

          <View style={styles.qaRow}>
            <TouchableOpacity style={styles.qaItem} activeOpacity={0.8} onPress={() => openLink(mapsUrl)}>
              <Ionicons name="navigate-outline" size={iconSize.md} color={colors.primaryInk} />
              <Text style={styles.qaText}>الاتجاهات</Text>
            </TouchableOpacity>
            {place.website ? (
              <TouchableOpacity style={styles.qaItem} activeOpacity={0.8} onPress={() => openLink(place.website!)}>
                <Ionicons name="globe-outline" size={iconSize.md} color={colors.primaryInk} />
                <Text style={styles.qaText}>الموقع</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={styles.qaItem}
              activeOpacity={0.8}
              onPress={() => requireAccount('recommend', () => toggleRecommended(place.id))}
            >
              <Ionicons name={isRecommended ? 'heart' : 'heart-outline'} size={iconSize.md} color={isRecommended ? colors.heart : colors.primaryInk} />
              <Text style={styles.qaText}>{isRecommended ? 'محفوظ' : 'احفظه'}</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.factsRow}>
            <View style={styles.factCard}>
              <Glyph name={place.type} size={iconSize.md} color={colors.textMuted} />
              <Text style={styles.factLabel}>النوع</Text>
              <Text style={styles.factValue}>{PLACE_TYPE_LABELS[place.type]}</Text>
            </View>
            {destination ? (
              <View style={styles.factCard}>
                <Ionicons name="map-outline" size={iconSize.md} color={colors.textMuted} />
                <Text style={styles.factLabel}>المدينة</Text>
                <Text style={styles.factValue}>{destination.name}</Text>
              </View>
            ) : null}
          </View>

          <Text style={styles.sectionTitle}>الموقع</Text>
          <View style={styles.mapWrap}>
            <PlaceMiniMap coordinate={place.coordinate} />
          </View>
          {locationLabel ? (
            <View style={styles.locationCard}>
              <Ionicons name="location-outline" size={iconSize.md} color={colors.primaryInk} />
              <Text style={styles.locationText}>{locationLabel}</Text>
            </View>
          ) : null}

          <Text style={styles.sectionTitle}>لمحة عامة</Text>
          <Text style={styles.description}>{place.description}</Text>

          <View style={styles.ratingsSectionHeader}>
            <Text style={styles.sectionTitle}>آراء المسافرين</Text>
            <TouchableOpacity
              activeOpacity={0.8}
              hitSlop={12}
              onPress={() => requireAccount('recommend', () => setRateSheetVisible(true))}
            >
              <Text style={styles.rateLink}>{myRating ? 'عدّل تقييمك' : 'قيّم تجربتك'}</Text>
            </TouchableOpacity>
          </View>

          {shownRatings.length === 0 ? (
            <Text style={styles.emptyRatings}>ما فيه تقييمات بعد. كن أول من يقيّم</Text>
          ) : (
            <View style={styles.ratingsList}>
              {shownRatings.map((r) => (
                <View key={r.id} style={styles.ratingRow}>
                  <PersonAvatar avatarUrl={r.user?.avatarUrl ?? null} size={32} />
                  <View style={styles.ratingTextWrap}>
                    <View style={styles.ratingTopRow}>
                      <Text
                        style={styles.ratingName}
                        accessibilityRole="link"
                        onPress={() => navigation.navigate('UserProfile', { userId: r.userId })}
                      >
                        {r.userId === profile?.id ? 'أنت' : r.user?.name ?? 'مستخدم'}
                      </Text>
                      <View style={styles.ratingStarsRow}>
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Ionicons key={i} name={i < r.stars ? 'star' : 'star-outline'} size={iconSize.xs} color={colors.accent} />
                        ))}
                      </View>
                      {r.userId !== profile?.id ? (
                        <ReportButton
                          onPress={() =>
                            report.open({
                              userId: r.userId,
                              name: r.user?.name ?? 'مستخدم',
                              label: 'التقييم',
                              content: { kind: 'place_rating', id: r.id, text: r.note ?? undefined },
                            })
                          }
                        />
                      ) : null}
                    </View>
                    {r.tags.length > 0 ? (
                      <View style={styles.ratingTagsRow}>
                        {r.tags.map((t) => (
                          <View key={t} style={styles.ratingTagChip}>
                            <Text style={styles.ratingTagText}>{t}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                    {r.note ? <Text style={styles.ratingNote}>{r.note}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
      {topImage.statusBar}
      {report.sheet}

      <View style={styles.footer}>
        <TouchableOpacity style={[styles.footerBtn, styles.footerGhost]} activeOpacity={0.85} onPress={() => openLink(mapsUrl)}>
          <Ionicons name="navigate" size={iconSize.sm} color={colors.text} />
          <Text style={styles.footerGhostText}>الاتجاهات</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.footerBtn, styles.footerPrimary]} activeOpacity={0.85} onPress={handleAddToTrip}>
          <Ionicons name="add" size={iconSize.md} color={colors.textOnPrimary} />
          <Text style={styles.footerPrimaryText}>أضف لرحلتي</Text>
        </TouchableOpacity>
      </View>

      <AddToTripSheet
        visible={pickerVisible}
        placeName={place.name}
        isRestaurant={place.type === 'food' || place.type === 'cafe'}
        trips={trips}
        onClose={() => setPickerVisible(false)}
        onAdd={handleAdd}
        onNewTrip={() => {
          setPickerVisible(false);
          navigation.navigate('CreateTrip');
        }}
      />

      {toast ? (
        <AddedToast
          tripTitle={toast.tripTitle}
          onUndo={() => {
            removeItineraryItem(toast.tripId, toast.itemId);
            setToast(null);
          }}
          onViewSchedule={() => {
            navigation.navigate('TripDetail', { tripId: toast.tripId }, { pop: true });
            setToast(null);
          }}
        />
      ) : null}

      <QuickRateSheet
        visible={rateSheetVisible}
        placeName={place.name}
        onClose={() => setRateSheetVisible(false)}
        onSubmit={handleSubmitRating}
      />

      <ShareToFriendSheet
        visible={shareSheetVisible}
        friends={friends}
        onClose={() => setShareSheetVisible(false)}
        onPick={handleShareToFriend}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loading: { alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingBottom: 110 },
  imageWrap: { width: '100%' },
  image: { width: '100%', height: '100%' },
  imageHeader: {
    position: 'absolute',
    top: spacing.xl,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  glassGroup: { flexDirection: 'row-reverse', gap: spacing.sm },
  body: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    marginTop: -22,
    paddingTop: spacing.lg,
    paddingHorizontal: spacing.xl,
    gap: spacing.md,
  },
  chipsRow: { flexDirection: 'row-reverse', gap: 6 },
  chip: { backgroundColor: colors.surfaceAlt, borderRadius: radius.tag, paddingHorizontal: spacing.sm, paddingVertical: 4 },
  chipText: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
  chipGold: { backgroundColor: colors.accentSoft },
  chipGoldText: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '700' },
  name: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  subRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  subRate: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  subRateText: { color: colors.accentDark, fontWeight: '700', fontSize: fontSize.body },
  qaRow: { flexDirection: 'row-reverse', gap: spacing.sm },
  qaItem: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
  },
  qaText: { color: colors.text, fontSize: fontSize.small, fontWeight: '600' },
  factsRow: { flexDirection: 'row-reverse', gap: spacing.sm },
  factCard: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
  },
  factLabel: { color: colors.text, fontSize: fontSize.base, fontWeight: '700' },
  factValue: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center' },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginTop: spacing.sm },
  mapWrap: { height: 150, borderRadius: radius.md, overflow: 'hidden' },
  locationCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  locationText: { color: colors.textMuted, fontSize: fontSize.body },
  description: { color: colors.textMuted, fontSize: fontSize.bodyLg, lineHeight: 22, textAlign: 'right' },
  ratingsSectionHeader: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg },
  rateLink: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  emptyRatings: { color: colors.textFaint, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.md },
  ratingsList: { gap: spacing.md, marginTop: spacing.sm },
  ratingRow: { flexDirection: 'row-reverse', gap: spacing.sm, alignItems: 'flex-start' },
  ratingTextWrap: { flex: 1 },
  ratingTopRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between' },
  ratingName: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  ratingStarsRow: { flexDirection: 'row-reverse', gap: 1 },
  ratingTagsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  ratingTagChip: { backgroundColor: colors.surfaceAlt, borderRadius: radius.tag, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  ratingTagText: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
  ratingNote: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: 4, lineHeight: 18 },
  footer: {
    flexDirection: 'row-reverse',
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  footerBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
  },
  footerGhost: { flex: 1, borderWidth: 1, borderColor: colors.border },
  footerGhostText: { color: colors.text, fontWeight: '700', fontSize: fontSize.body },
  footerPrimary: { flex: 1.4, backgroundColor: colors.primary },
  footerPrimaryText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.body },
});
