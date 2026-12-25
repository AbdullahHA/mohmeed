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
import type { PlaceQuickRating, QuickRateTag } from '../types';
import { useAddToTrip } from '../hooks/useAddToTrip';
import { distanceFromCity } from '../lib/geo';
import type { RootStackParamList } from '../navigation/types';
import PlaceImage, { isPhotoMissing } from '../components/PlaceImage';
import IconTile from '../components/IconTile';
import { openLink } from '../lib/openLink';
import NotFound from '../components/NotFound';
import ReportButton from '../components/ReportButton';
import { useContentReport } from '../hooks/useContentReport';

type Route = RouteProp<RootStackParamList, 'PlaceDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function PlaceDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(300);
  const { recommendedPlaceIds, toggleRecommended, followingIds, friends } = useAppState();
  const { profile, exitGuestMode } = useAuth();
  const { requireAccount, isGuest } = useRequireAccount();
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
  const addToTrip = useAddToTrip({
    title: place?.name ?? '',
    placeId,
    isRestaurant: place?.type === 'food' || place?.type === 'cafe',
  });
  const [photoFailed, setPhotoFailed] = useState(false);
  const [shareSheetVisible, setShareSheetVisible] = useState(false);
  const [rateSheetVisible, setRateSheetVisible] = useState(false);
  // Null until they arrive.
  const [ratings, setRatings] = useState<PlaceQuickRating[] | null>(null);
  const [ratingsFailed, setRatingsFailed] = useState(false);
  const [myRating, setMyRating] = useState<PlaceQuickRating | null>(null);
  const [statusFlag, setStatusFlag] = useState<PlaceStatusFlag | null>(null);
  const report = useContentReport();
  const shownRatings = (ratings ?? []).filter((r) => !report.isBlocked(r.userId));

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

  const loadRatings = async () => {
    if (!place || isGuest) return;
    setRatingsFailed(false);
    const { data, error } = await supabase
      .from('place_quick_ratings')
      .select('id,place_id,user_id,stars,tags,note,created_at,user:profiles(name,avatar_url)')
      .eq('place_id', place.id)
      .order('created_at', { ascending: false });
    if (error) {
      setRatingsFailed(true);
      return;
    }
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
    void loadRatings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [place?.id, isGuest, profile?.id]);

  const handleSubmitRating = async (stars: number, tags: QuickRateTag[], note: string) => {
    if (!place || !profile) return;
    const { error } = await supabase
      .from('place_quick_ratings')
      .upsert({ place_id: place.id, user_id: profile.id, stars, tags, note: note || null }, { onConflict: 'place_id,user_id' });
    if (error) {
      Alert.alert('ما انحفظ تقييمك', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    setRateSheetVisible(false);
    void loadRatings();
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
  const kind = [PLACE_TYPE_LABELS[place.type], destination ? `في ${destination.name}` : ''].filter(Boolean).join(' ');
  const fromCity = distanceFromCity(place.coordinate, destination);
  const hasPhoto = !photoFailed && !isPhotoMissing(place.image);
  // Its rating came with it.
  const isFromGoogle = place.id.startsWith('g-');
  const headerVariant = hasPhoto ? 'overlay' : 'plain';

  const handleShareToFriend = async (friend: { id: string }) => {
    setShareSheetVisible(false);
    if (!profile) return;
    const { error } = await supabase.from('direct_messages').insert({
      sender_id: profile.id,
      recipient_id: friend.id,
      text: encodePlaceShareMessage(place.id),
    });
    if (error) {
      Alert.alert('ما انرسل المكان', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    navigation.navigate('FriendChat', { friendId: friend.id });
  };

  const headerButtons = (
    <>
      <BackButton variant={headerVariant} onPress={() => navigation.goBack()} />
      <View style={styles.glassGroup}>
        <HeaderButton
          variant={headerVariant}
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
          variant={headerVariant}
          icon="chatbubble-ellipses-outline"
          label="أرسله لصديق"
          onPress={() => requireAccount('chat', () => setShareSheetVisible(true))}
        />
        <HeaderButton
          variant={headerVariant}
          icon={isRecommended ? 'heart' : 'heart-outline'}
          color={isRecommended ? colors.heart : undefined}
          label={isRecommended ? 'إزالة من محفوظاتي' : 'احفظ في محفوظاتي'}
          onPress={() => requireAccount('recommend', () => toggleRecommended(place.id))}
        />
      </View>
    </>
  );

  return (
    <SafeAreaView style={styles.container} edges={hasPhoto ? TOP_IMAGE_EDGES : undefined}>
      {hasPhoto ? null : <View style={styles.header}>{headerButtons}</View>}
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {hasPhoto ? (
          <View style={topImage.imageStyle}>
            <PlaceImage source={place.image} placeType={place.type} onFail={() => setPhotoFailed(true)} style={styles.image} />
            <LinearGradient
              colors={['transparent', `${fixedColors.category[place.type]}59`]}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <View style={[styles.imageHeader, topImage.buttonsStyle]}>{headerButtons}</View>
          </View>
        ) : null}

        <View style={[styles.body, hasPhoto && styles.bodyOverPhoto]}>
          <View style={styles.titleRow}>
            {hasPhoto ? null : <IconTile glyph={place.type} color={fixedColors.category[place.type]} size={56} />}
            <View style={styles.titleWords}>
              <Text style={styles.name}>{place.name}</Text>
              <View style={styles.subRow}>
                <Text style={styles.kind}>{[kind, place.category].filter(Boolean).join(' · ')}</Text>
                {place.rating > 0 ? (
                  <View style={styles.subRate}>
                    <Ionicons name="star" size={iconSize.xs} color={colors.accentDark} />
                    <Text style={styles.subRateText}>{place.rating.toFixed(1)}</Text>
                    {isFromGoogle ? <Text style={styles.kind}>من Google</Text> : null}
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          <PlaceStatusBanner flag={statusFlag} />

          {place.description ? <Text style={styles.description}>{place.description}</Text> : null}

          <TouchableOpacity
            style={styles.locationCard}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={[fromCity, 'افتح الاتجاهات'].filter(Boolean).join('، ')}
            onPress={() => openLink(mapsUrl)}
          >
            <View style={styles.mapWrap} pointerEvents="none">
              <PlaceMiniMap coordinate={place.coordinate} />
            </View>
            <View style={styles.locationWords}>
              {fromCity ? <Text style={styles.locationText}>{fromCity}</Text> : null}
              <Text style={styles.link}>افتح الاتجاهات</Text>
            </View>
          </TouchableOpacity>
          {place.website ? (
            <TouchableOpacity style={styles.website} activeOpacity={0.7} accessibilityRole="button" onPress={() => openLink(place.website!)}>
              <Ionicons name="globe-outline" size={iconSize.sm} color={colors.primaryInk} />
              <Text style={styles.link}>الموقع الرسمي</Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.ratingsSectionHeader}>
            <Text style={styles.sectionTitle}>آراء المسافرين{shownRatings.length > 0 ? ` (${shownRatings.length})` : ''}</Text>
            {isGuest || ratings === null ? null : (
              <TouchableOpacity activeOpacity={0.8} hitSlop={12} accessibilityRole="button" onPress={() => setRateSheetVisible(true)}>
                <Text style={styles.link}>{myRating ? 'عدّل تقييمك' : 'قيّم تجربتك'}</Text>
              </TouchableOpacity>
            )}
          </View>

          {isGuest ? (
            <TouchableOpacity style={styles.notice} activeOpacity={0.8} accessibilityRole="button" onPress={exitGuestMode}>
              <Text style={styles.noticeText}>سجّل عشان تشوف آراء المسافرين</Text>
              <Text style={styles.link}>سجّل الآن</Text>
            </TouchableOpacity>
          ) : ratingsFailed && ratings === null ? (
            <TouchableOpacity style={styles.notice} activeOpacity={0.8} accessibilityRole="button" onPress={loadRatings}>
              <Text style={styles.noticeText}>ما قدرنا نحمّلها</Text>
              <Text style={styles.link}>حاول مرة ثانية</Text>
            </TouchableOpacity>
          ) : ratings === null ? (
            <ActivityIndicator color={colors.primaryInk} style={styles.ratingsLoading} />
          ) : shownRatings.length === 0 ? (
            <Text style={styles.emptyRatings}>ما فيه آراء للحين. اكتب أول رأي</Text>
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
        <TouchableOpacity style={styles.addButton} activeOpacity={0.85} accessibilityRole="button" onPress={addToTrip.open}>
          <Ionicons name="add" size={iconSize.md} color={colors.textOnPrimary} />
          <Text style={styles.addText}>أضف لرحلتي</Text>
        </TouchableOpacity>
      </View>

      {addToTrip.sheet}

      <QuickRateSheet
        visible={rateSheetVisible}
        placeName={place.name}
        mine={myRating}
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
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  body: { paddingTop: spacing.lg, paddingHorizontal: spacing.xl, gap: spacing.md },
  bodyOverPhoto: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    marginTop: -22,
  },
  titleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  titleWords: { flex: 1, gap: spacing.xs },
  name: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  subRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm },
  kind: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  link: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  subRate: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  subRateText: { color: colors.accentDark, fontWeight: '700', fontSize: fontSize.body },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginTop: spacing.sm },
  locationCard: {
    flexDirection: 'row-reverse',
    alignItems: 'stretch',
    minHeight: 72,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  mapWrap: { width: 112 },
  locationWords: { flex: 1, justifyContent: 'center', gap: spacing.xs, padding: spacing.md },
  locationText: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  website: { alignSelf: 'flex-end', flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  description: { color: colors.textMuted, fontSize: fontSize.bodyLg, lineHeight: 22, textAlign: 'right' },
  ratingsSectionHeader: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.lg },
  emptyRatings: { color: colors.textFaint, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.md },
  ratingsLoading: { marginVertical: spacing.md },
  notice: { alignItems: 'center', gap: spacing.xs, padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  noticeText: { color: colors.text, fontSize: fontSize.body, textAlign: 'center' },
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
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
  },
  addButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 48,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  addText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
