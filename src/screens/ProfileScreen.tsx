import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import DesertHero from '../components/DesertHero';
import FeedbackCard from '../components/FeedbackCard';
import OfflineBar from '../components/OfflineBar';
import PostViewer from '../components/PostViewer';
import ProfileIdentity from '../components/ProfileIdentity';
import SegmentedTabs from '../components/SegmentedTabs';
import InviteRow from '../components/profile/InviteRow';
import MeetupCard from '../components/profile/MeetupCard';
import MyReviews, { type Rating } from '../components/profile/MyReviews';
import PassportCard from '../components/profile/PassportCard';
import PostsGrid from '../components/profile/PostsGrid';
import ProfileTiles from '../components/profile/ProfileTiles';
import ProfileUnavailable from '../components/profile/ProfileUnavailable';
import StartSteps from '../components/profile/StartSteps';
import { useTopImage } from '../components/useTopImage';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import { useGuestProfileOffer } from '../hooks/useGuestProfileOffer';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useMyTravelStats } from '../hooks/useTravelStats';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { pickAndUploadCoverPhoto } from '../lib/coverPhoto';
import { COUNTRIES, FOLLOWERS, FRIENDS, unitOf } from '../lib/arabicCount';
import { localExpertCity } from '../lib/localExpert';
import { profileLink } from '../lib/shareLinks';
import { supabase } from '../lib/supabase';
import { loadApprovedGuideId } from '../lib/tourGuides';
import type { TravelPost } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const TABS = [
  { key: 'posts', label: 'منشوراتي' },
  { key: 'reviews', label: 'تقييماتي' },
] as const;
type Tab = (typeof TABS)[number]['key'];

export default function ProfileScreen() {
  const { session, profile, loading } = useAuth();
  const { colors } = useTheme();
  if (session && !profile && !loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <ProfileUnavailable />
      </SafeAreaView>
    );
  }
  return <Profile />;
}

function Profile() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const onTabBarScroll = useTabBarScroll();
  const {
    currentUser,
    friends,
    trips,
    tripsLoading,
    feedback,
    sendFeedback,
    followersCount,
    followingCount,
    myPosts,
    myPostsLoading,
    removeTravelPost,
    reloadAll,
  } = useAppState();
  const { allPlaces, cityOf, refresh } = useContent();
  const { profile, exitGuestMode, updateProfile, refreshProfile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const offerGuestProfile = useGuestProfileOffer();
  const stats = useMyTravelStats();
  const cover = profile?.coverUrl ? { uri: profile.coverUrl } : stats.stamps.find((s) => s.image)?.image;
  const topImage = useTopImage(130, cover ? 'photo' : 'desert', onTabBarScroll);

  const [tab, setTab] = useState<Tab>('posts');
  const [openPost, setOpenPost] = useState<TravelPost | null>(null);
  // null while loading.
  const [ratings, setRatings] = useState<Rating[] | 'failed' | null>(null);
  const [isGuide, setIsGuide] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const profileId = profile?.id;

  const loadRatings = useCallback(async () => {
    if (!profileId) return;
    const { data, error } = await supabase
      .from('place_quick_ratings')
      .select('place_id,stars')
      .eq('user_id', profileId)
      .order('created_at', { ascending: false });
    // Keep what's already showing if a refresh fails.
    if (error) setRatings((current) => (Array.isArray(current) ? current : 'failed'));
    else setRatings((data ?? []).map((r: { place_id: string; stars: number }) => ({ placeId: r.place_id, stars: r.stars })));
  }, [profileId]);

  useEffect(() => {
    setRatings(null);
    setIsGuide(false);
    if (!profileId) return;
    let active = true;
    loadApprovedGuideId(profileId).then((id) => {
      if (active) setIsGuide(!!id);
    });
    return () => {
      active = false;
    };
  }, [profileId]);

  useFocusEffect(
    useCallback(() => {
      void loadRatings();
    }, [loadRatings])
  );

  const expertCity = useMemo(
    () => localExpertCity(Array.isArray(ratings) ? ratings.map((r) => r.placeId) : [], myPosts, allPlaces, cityOf),
    [ratings, myPosts, allPlaces, cityOf]
  );

  const onRefresh = async () => {
    setRefreshing(true);
    reloadAll();
    refresh();
    await Promise.all([refreshProfile(), loadRatings()]);
    setRefreshing(false);
  };

  const handlePickCover = async () => {
    if (!profile || coverUploading) return;
    setCoverUploading(true);
    try {
      const url = await pickAndUploadCoverPhoto(profile.id);
      if (url && (await updateProfile({ cover_url: url })).error) throw new Error('not saved');
    } catch {
      Alert.alert('ما تغيّرت صورة الغلاف', 'تأكد من اتصالك بالإنترنت وحاول مرة ثانية.');
    } finally {
      setCoverUploading(false);
    }
  };

  const handleShare = () => {
    logEvent('profile_shared');
    void offerGuestProfile(() =>
      void Share.share({
        message: `تابعني على يلا نسافر: @${currentUser.username}\n${profileLink(currentUser.username)}`,
      }).catch(() => {})
    );
  };

  const addStamp = () => requireAccount('visitedPlace', () => navigation.navigate('AddVisitedPlace'));

  const deletePost = async (post: TravelPost) => {
    const { error } = await removeTravelPost(post.id);
    if (error) Alert.alert('ما انحذف المنشور', error);
    else setOpenPost(null);
  };

  // Someone who just joined: a page of zeros tells them nothing, so only what
  // to start with shows. The lists have to arrive first.
  const listsHere = !tripsLoading && !myPostsLoading;
  const isNew = !!profile && listsHere && stats.stamps.length === 0 && trips.length === 0;
  const isEmpty = isNew && myPosts.length === 0 && !(Array.isArray(ratings) && ratings.length > 0);

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            profile ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} /> : undefined
          }
          {...topImage.scrollProps}
        >
          <DesertHero style={topImage.imageStyle} image={cover}>
            {profile ? (
              <TouchableOpacity
                style={[styles.heroButton, { left: spacing.lg }, topImage.buttonsStyle]}
                activeOpacity={0.8}
                onPress={handlePickCover}
                disabled={coverUploading}
                accessibilityRole="button"
                accessibilityState={{ busy: coverUploading }}
                accessibilityLabel="تغيير صورة الغلاف"
              >
                <Ionicons name={coverUploading ? 'hourglass-outline' : 'camera-outline'} size={iconSize.md} color="#fff" />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.heroButton, { right: spacing.lg }, topImage.buttonsStyle]}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('Settings')}
              accessibilityRole="button"
              accessibilityLabel="الإعدادات"
            >
              <Ionicons name="settings-outline" size={iconSize.md} color="#fff" />
            </TouchableOpacity>
          </DesertHero>

          <ProfileIdentity
            userId={profile?.id}
            avatarUrl={currentUser.avatarUrl}
            name={currentUser.name}
            username={profile?.username}
            isGuide={isGuide}
            level={profile ? stats.level.label : null}
            expertCity={expertCity}
            bio={profile?.bio}
            stats={
              profile && !isEmpty
                ? [
                    { value: stats.countriesCount, label: unitOf(stats.countriesCount, COUNTRIES), onPress: () => navigation.navigate('Passport') },
                    { value: followersCount, label: unitOf(followersCount, FOLLOWERS), onPress: () => navigation.navigate('FollowList', { userId: profile.id, mode: 'followers' }) },
                    { value: followingCount, label: 'أتابعهم', onPress: () => navigation.navigate('FollowList', { userId: profile.id, mode: 'following' }) },
                    { value: friends.length, label: unitOf(friends.length, FRIENDS), onPress: () => navigation.navigate('Friends') },
                  ]
                : []
            }
          >
            {profile ? (
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={[styles.btn, styles.btnPrimary]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  onPress={() => navigation.navigate('EditProfile')}
                >
                  <Ionicons name="pencil-outline" size={iconSize.xs} color={colors.textOnPrimary} />
                  <Text style={styles.btnPrimaryText}>تعديل الملف</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.btnGhost]} activeOpacity={0.85} accessibilityRole="button" onPress={handleShare}>
                  <Ionicons name="share-outline" size={iconSize.xs} color={colors.text} />
                  <Text style={styles.btnGhostText}>مشاركة</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.guestBanner}>
                <Text style={styles.guestBannerTitle}>أنت تتصفح كضيف</Text>
                <Text style={styles.guestBannerText}>بحساب مجاني تخطط رحلاتك مع ربعك وتبقى محفوظة لك.</Text>
                <TouchableOpacity style={styles.guestButton} activeOpacity={0.85} accessibilityRole="button" onPress={() => exitGuestMode()}>
                  <Text style={styles.btnPrimaryText}>أنشئ حساب أو سجّل دخولك</Text>
                </TouchableOpacity>
              </View>
            )}
          </ProfileIdentity>

          <OfflineBar style={{ marginTop: spacing.lg }} />
          <View style={styles.blocks}>
            {profile && listsHere ? (
              <StartSteps
                userId={profile.id}
                hasCountries={stats.countriesCount > 0}
                hasTrip={trips.length > 0}
                hasPhoto={!!profile.avatarUrl}
                hasBio={!!profile.bio}
              />
            ) : null}
            {isNew ? null : (
              <PassportCard
                stats={stats}
                onOpen={() => navigation.navigate('Passport')}
                onAdd={addStamp}
                onDestination={(destinationId) => navigation.navigate('DestinationDetail', { destinationId })}
              />
            )}
            {profile ? (
              <>
                <ProfileTiles />
                <MeetupCard />
                <InviteRow username={profile.username} from="profile" />
              </>
            ) : null}
          </View>

          {profile && !isEmpty ? (
            <>
              <View style={styles.tabs}>
                <SegmentedTabs tabs={TABS} value={tab} onChange={setTab} />
              </View>
              {tab === 'posts' ? (
                <>
                  <TouchableOpacity
                    style={styles.addPost}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    onPress={() => navigation.navigate('AddTravelPost')}
                  >
                    <Ionicons name="add" size={iconSize.sm} color={colors.primaryInk} />
                    <Text style={styles.addPostText}>{listsHere && myPosts.length === 0 ? 'انشر أول صورة' : 'انشر صورة'}</Text>
                  </TouchableOpacity>
                  {myPosts.length > 0 ? (
                    <PostsGrid posts={myPosts} onOpen={setOpenPost} />
                  ) : null}
                </>
              ) : (
                <MyReviews ratings={ratings} onRetry={loadRatings} />
              )}
              <View style={styles.feedbackWrap}>
                <FeedbackCard feedback={feedback} onSubmit={sendFeedback} />
              </View>
            </>
          ) : null}
        </ScrollView>
        {topImage.statusBar}
      </KeyboardAvoidingView>
      <PostViewer post={openPost} onDelete={deletePost} onClose={() => setOpenPost(null)} />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  scrollContent: { paddingBottom: 140 },
  heroButton: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(8,10,20,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.md },
  btn: {
    flex: 1,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radius.button,
    minHeight: 46,
    paddingHorizontal: spacing.sm,
  },
  btnPrimary: { backgroundColor: colors.primary },
  btnPrimaryText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  btnGhost: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  btnGhostText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  guestBanner: {
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: spacing.lg,
  },
  guestBannerTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  guestBannerText: { color: colors.textMuted, fontSize: fontSize.base, lineHeight: 20, textAlign: 'right' },
  guestButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    marginTop: spacing.md,
  },
  blocks: { gap: spacing.md, paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  tabs: { marginTop: spacing.xl, marginBottom: spacing.md, paddingHorizontal: spacing.lg },
  addPost: {
    alignSelf: 'flex-end',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
  },
  addPostText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  feedbackWrap: { paddingHorizontal: spacing.lg },
});
