import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import RtlScrollRow from '../components/RtlScrollRow';
import ReportSheet from '../components/ReportSheet';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { loadApprovedGuideId } from '../lib/tourGuides';
import { profileLink } from '../lib/shareLinks';
import { storePendingProfileId } from '../lib/pendingDeepLink';
import CopyProfileLink from '../components/CopyProfileLink';
import PostViewer from '../components/PostViewer';
import PersonAvatar from '../components/PersonAvatar';
import EmptyState from '../components/EmptyState';
import DesertHero from '../components/DesertHero';
import type { PublicProfile, TravelPost } from '../types';
import type { RootStackParamList } from '../navigation/types';
import { CITIES, COUNTRIES, countOf } from '../lib/arabicCount';
import { useColumnWidth } from '../lib/columns';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'UserProfile'>;

const FRIEND_BUTTON = {
  none: { icon: 'person-add-outline', label: 'إضافة صديق' },
  outgoing: { icon: 'time-outline', label: 'بانتظار الموافقة' },
  incoming: { icon: 'checkmark', label: 'قبول الصداقة' },
  friend: { icon: 'chatbubble-outline', label: 'مراسلة' },
} as const;

type ActionButtonProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  filled?: boolean;
  busy?: boolean;
  onPress: () => void;
};

function ActionButton({ icon, label, filled, busy, onPress }: ActionButtonProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const color = filled ? colors.textOnPrimary : colors.text;
  return (
    <TouchableOpacity
      style={[styles.action, filled && styles.actionFilled]}
      activeOpacity={0.85}
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
    >
      {busy ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={iconSize.sm} color={color} />}
      <Text style={[styles.actionText, { color }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function UserProfileScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(130, 'desert');
  const {
    friends,
    incomingRequests,
    outgoingRequests,
    blockedUserIds,
    addFriend,
    acceptFriendRequest,
    cancelFriendRequest,
    removeFriend,
    unblockUser,
    followingIds,
    followUser,
    unfollowUser,
    blockUser,
    reportUser,
    loadPublicProfile,
    loadUserVisitedPlaces,
    loadFollowers,
    loadFollowing,
    loadUserPosts,
  } = useAppState();
  const { destinations } = useContent();
  const { profile: me, exitGuestMode } = useAuth();
  const { isGuest, requireAccount } = useRequireAccount();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [posts, setPosts] = useState<TravelPost[]>([]);
  const [publishedTrips, setPublishedTrips] = useState<{ id: string; title: string; destination: string }[]>([]);
  const [guideId, setGuideId] = useState<string | null>(null);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [countriesVisited, setCountriesVisited] = useState(0);
  const [citiesVisited, setCitiesVisited] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);
  const [openPost, setOpenPost] = useState<TravelPost | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const tile = useColumnWidth(3, spacing.sm, spacing.lg);
  const isFollowing = followingIds.includes(params.userId);
  const isMe = me?.id === params.userId;
  const isBlocked = blockedUserIds.includes(params.userId);
  const friendState = friends.some((f) => f.id === params.userId)
    ? 'friend'
    : incomingRequests.some((f) => f.id === params.userId)
      ? 'incoming'
      : outgoingRequests.some((f) => f.id === params.userId)
        ? 'outgoing'
        : 'none';

  const requestRef = useRef(0);
  const load = useCallback(() => {
    const request = ++requestRef.current;
    setLoading(true);
    setFailed(false);
    Promise.all([
      loadPublicProfile(params.userId),
      loadUserPosts(params.userId),
      loadFollowers(params.userId),
      loadFollowing(params.userId),
      loadUserVisitedPlaces(params.userId),
      supabase.rpc('list_published_trips', { _owner_id: params.userId }),
      loadApprovedGuideId(params.userId),
    ]).then(([p, userPosts, followers, following, visited, publishedTripsResult, approvedGuideId]) => {
      if (request !== requestRef.current) return;
      setGuideId(approvedGuideId);
      setProfile(p);
      setPosts(userPosts);
      setFollowersCount(followers.length);
      setFollowingCount(following.length);
      const visitedDestinations = visited.stamps
        .map((stamp) => destinations.find((d) => d.id === stamp.destinationId))
        .filter((d): d is (typeof destinations)[number] => Boolean(d));
      const manualCities = visited.manual.filter((p) => p.kind === 'city').length;
      setCitiesVisited(visitedDestinations.length + manualCities);
      const countrySet = new Set<string>(visitedDestinations.map((d) => d.country));
      for (const place of visited.manual) {
        const country = place.kind === 'country' ? place.name : place.country;
        if (country) countrySet.add(country);
      }
      setCountriesVisited(countrySet.size);
      setPublishedTrips((publishedTripsResult.data ?? []) as { id: string; title: string; destination: string }[]);
      setLoading(false);
    }).catch(() => {
      if (request !== requestRef.current) return;
      setFailed(true);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.userId]);

  useEffect(() => {
    // A guest can't read profiles; the screen asks them to sign up instead.
    if (isGuest) setLoading(false);
    else load();
    return () => {
      requestRef.current++;
    };
  }, [isGuest, load]);

  const runFriendAction = async (action: () => Promise<{ error: string | null }>) => {
    setFriendBusy(true);
    const { error } = await action();
    setFriendBusy(false);
    if (error) Alert.alert('صار خطأ', error);
  };

  const handleFriendPress = () => {
    if (!profile) return;
    if (friendState === 'friend') {
      navigation.navigate('FriendChat', { friendId: profile.id });
      return;
    }
    requireAccount('friend', () => {
      if (friendState === 'incoming') {
        runFriendAction(() => acceptFriendRequest(profile.id));
      } else if (friendState === 'none') {
        runFriendAction(() => addFriend(profile.username));
      } else {
        Alert.alert('إلغاء طلب الصداقة؟', `طلبك لـ${profile.name} ينتظر الموافقة.`, [
          { text: 'رجوع', style: 'cancel' },
          { text: 'إلغاء الطلب', style: 'destructive', onPress: () => runFriendAction(() => cancelFriendRequest(profile.id)) },
        ]);
      }
    });
  };

  const handleToggleFollow = () => {
    requireAccount('follow', () => {
      if (!isFollowing) {
        setBusy(true);
        followUser(params.userId).then(({ error }) => {
          if (error) {
            Alert.alert('صار خطأ', error);
          } else {
            setFollowersCount((c) => c + 1);
          }
          setBusy(false);
        });
        return;
      }
      Alert.alert(`إلغاء متابعة ${profile?.name ?? 'المستخدم'}؟`, 'بتقدر تتابعه من جديد بأي وقت.', [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'إلغاء المتابعة',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            const { error } = await unfollowUser(params.userId);
            if (error) {
              Alert.alert('صار خطأ', error);
            } else {
              setFollowersCount((c) => Math.max(0, c - 1));
            }
            setBusy(false);
          },
        },
      ]);
    });
  };

  const handleShare = () => {
    if (!profile) return;
    Share.share({
      message: `شوف ملف ${profile.name} على يلا نسافر: @${profile.username}\n${profileLink(profile.username)}`,
    }).catch(() => {});
  };

  const handleBlock = () => {
    if (!profile) return;
    requireAccount('block', () => {
      Alert.alert(
        `حظر ${profile.name}؟`,
        'ما بيقدر يتابعك أو يراسلك أو يشوف ملفك مرة ثانية.',
        [
          { text: 'إلغاء', style: 'cancel' },
          {
            text: 'حظر',
            style: 'destructive',
            onPress: async () => {
              if (isFollowing) await unfollowUser(params.userId);
              const { error } = await blockUser(params.userId);
              if (error) {
                Alert.alert('صار خطأ', error);
                return;
              }
              navigation.goBack();
            },
          },
        ]
      );
    });
  };

  const handleOptions = () => {
    if (!profile) return;
    Alert.alert(profile.name, undefined, [
      ...(friendState === 'friend'
        ? [
            {
              text: 'حذف من الأصدقاء',
              onPress: () =>
                Alert.alert('حذف الصديق؟', `بتحذف ${profile.name} من قائمة أصدقائك.`, [
                  { text: 'إلغاء', style: 'cancel' as const },
                  { text: 'حذف', style: 'destructive' as const, onPress: () => runFriendAction(() => removeFriend(profile.id)) },
                ]),
            },
          ]
        : []),
      { text: 'إبلاغ عن المستخدم', onPress: () => requireAccount('report', () => setReportOpen(true)) },
      { text: 'حظر المستخدم', style: 'destructive', onPress: handleBlock },
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };

  const handleSubmitReport = async (reason: string) => {
    setReportOpen(false);
    const { error } = await reportUser(params.userId, reason);
    Alert.alert(error ? 'صار خطأ' : 'تم الإرسال', error ?? 'وصل بلاغك، وبنراجعه خلال 24 ساعة.');
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    const signUp = async () => {
      // Opens again by itself once they're signed in.
      await storePendingProfileId(params.userId).catch(() => {});
      exitGuestMode();
    };
    return (
      <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
        <DesertHero style={topImage.imageStyle}>
          <BackButton variant="overlay" style={[styles.backButton, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />
        </DesertHero>
        {isGuest ? (
          <EmptyState
            icon="person-outline"
            title="سجّل عشان تشوف الملف"
            subtitle="ملفات المسافرين تظهر للمسجّلين بس، وبنفتح لك الملف أول ما تدخل"
            actionLabel="سجّل الآن"
            onAction={signUp}
          />
        ) : failed ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّل الملف"
            subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
            actionLabel="إعادة المحاولة"
            onAction={load}
          />
        ) : (
          <EmptyState icon="person-outline" title="ما لقينا هذا الملف" subtitle="ممكن الحساب محذوف أو غير متاح" />
        )}
        {topImage.statusBar}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false}>
        <DesertHero style={topImage.imageStyle}>
          <BackButton variant="overlay" style={[styles.backButton, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />
          <View style={[styles.heroActions, topImage.buttonsStyle]}>
            {isMe ? null : (
              <HeaderButton
                icon="ellipsis-horizontal"
                label="خيارات إضافية"
                variant="overlay"
                onPress={handleOptions}
              />
            )}
            <HeaderButton
              icon="share-outline"
              label="مشاركة"
              variant="overlay"
              onPress={handleShare}
            />
          </View>
        </DesertHero>

        <View style={styles.profileCard}>
          <PersonAvatar avatarUrl={profile.avatarUrl} size={80} style={styles.avatarMargin} />
          <Text style={styles.name}>{profile.name}</Text>
          <Text style={styles.username}>@{profile.username}</Text>
          <CopyProfileLink username={profile.username} style={styles.copyLink} />
          {guideId ? (
            <TouchableOpacity
              style={styles.guideBadge}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('TourGuideProfile', { guideId })}
            >
              <Ionicons name="checkmark-circle" size={iconSize.xs} color={colors.success} />
              <Text style={styles.guideBadgeText}>مرشد سياحي معتمد</Text>
            </TouchableOpacity>
          ) : null}
          {countriesVisited > 0 ? (
            <TouchableOpacity
              style={styles.travelStatsRow}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('UserPassport', { userId: params.userId, name: profile.name })}
            >
              <Ionicons name="earth-outline" size={iconSize.xs} color={colors.textMuted} />
              <Text style={styles.travelStatsText}>{countOf(countriesVisited, COUNTRIES)} · {countOf(citiesVisited, CITIES)}</Text>
              <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
            </TouchableOpacity>
          ) : null}
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

          {profile.interests.length > 0 ? (
            <View style={styles.interestsRow}>
              {profile.interests.map((tag) => (
                <View key={tag} style={styles.interestChip}>
                  <Text style={styles.interestChipText}>{tag}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{posts.length}</Text>
              <Text style={styles.statLabel}>مدونة</Text>
            </View>
            <View style={styles.statDivider} />
            <TouchableOpacity
              style={styles.statItem}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('FollowList', { userId: params.userId, mode: 'followers' })}
            >
              <Text style={styles.statValue}>{followersCount}</Text>
              <Text style={styles.statLabel}>متابعين</Text>
            </TouchableOpacity>
            <View style={styles.statDivider} />
            <TouchableOpacity
              style={styles.statItem}
              activeOpacity={0.7}
              onPress={() => navigation.navigate('FollowList', { userId: params.userId, mode: 'following' })}
            >
              <Text style={styles.statValue}>{followingCount}</Text>
              <Text style={styles.statLabel}>يتابع</Text>
            </TouchableOpacity>
          </View>

          {isMe ? (
            <View style={styles.actionsRow}>
              <ActionButton icon="pencil-outline" label="تعديل الملف" filled onPress={() => navigation.navigate('EditProfile')} />
            </View>
          ) : isBlocked ? (
            <View style={styles.actionsRow}>
              <ActionButton
                icon="lock-open-outline"
                label="إلغاء الحظر"
                busy={friendBusy}
                onPress={() => runFriendAction(() => unblockUser(profile.id))}
              />
            </View>
          ) : (
            <>
              <View style={styles.actionsRow}>
                <ActionButton
                  label={isFollowing ? 'تتابعه' : 'متابعة'}
                  icon={isFollowing ? 'checkmark' : 'add'}
                  // One filled button at a time: the next step with this person.
                  filled={friendState === 'none' && !isFollowing}
                  busy={busy}
                  onPress={handleToggleFollow}
                />
                <ActionButton
                  {...FRIEND_BUTTON[friendState]}
                  filled={friendState === 'friend' || friendState === 'incoming' || (friendState === 'none' && isFollowing)}
                  busy={friendBusy}
                  onPress={handleFriendPress}
                />
              </View>
              {friendState === 'none' ? <Text style={styles.actionsHint}>تقدرون تتراسلون بعد ما يقبل طلب الصداقة</Text> : null}
              {guideId && friendState !== 'friend' ? (
                <View style={styles.actionsRow}>
                  <ActionButton
                    icon="ribbon-outline"
                    label="راسله كمرشد"
                    onPress={() => navigation.navigate('TourGuideProfile', { guideId })}
                  />
                </View>
              ) : null}
            </>
          )}
        </View>

        {publishedTrips.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>رحلات منشورة</Text>
            <RtlScrollRow contentContainerStyle={styles.publishedRow}>
              {publishedTrips.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={styles.publishedCard}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('PublishedTrip', { tripId: t.id })}
                >
                  <Text style={styles.publishedTitle} numberOfLines={1}>{t.title}</Text>
                  <Text style={styles.publishedDestination} numberOfLines={1}>{t.destination}</Text>
                </TouchableOpacity>
              ))}
            </RtlScrollRow>
          </>
        ) : null}

        <Text style={styles.sectionTitle}>المدونات</Text>
        {posts.length === 0 ? (
          <Text style={styles.emptyMuted}>ما نشر أي مدونة سفر بعد</Text>
        ) : (
          <View style={styles.grid}>
            {posts.map((item) => (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.85}
                accessibilityLabel={item.caption || 'مدونة'}
                onPress={() => setOpenPost(item)}
              >
                <Image source={{ uri: item.imageUrl }} style={[styles.gridImage, { width: tile, height: tile }]} />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
      {topImage.statusBar}

      <PostViewer
        post={openPost}
        author={isMe ? undefined : { id: profile.id, name: profile.name }}
        onClose={() => setOpenPost(null)}
      />
      <ReportSheet
        visible={reportOpen}
        title={`إبلاغ عن ${profile.name}`}
        onClose={() => setReportOpen(false)}
        onSubmit={handleSubmitReport}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backButton: { position: 'absolute', top: spacing.md, right: spacing.lg },
  heroActions: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.lg,
    flexDirection: 'row-reverse',
    gap: spacing.sm,
  },
  profileCard: { alignItems: 'center', padding: spacing.xl, marginTop: -46 },
  avatarMargin: { marginBottom: spacing.sm, borderWidth: 3, borderColor: colors.background, borderRadius: 999 },
  name: { color: colors.text, fontSize: fontSize.title, fontWeight: '700' },
  username: { color: colors.textFaint, fontSize: fontSize.body, marginTop: 2 },
  copyLink: { marginTop: spacing.sm },
  travelStatsRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, marginTop: spacing.sm },
  travelStatsText: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '600' },
  bio: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginTop: spacing.sm, lineHeight: 20 },
  interestsRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  interestChip: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
  },
  interestChipText: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700' },
  statsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
    gap: spacing.lg,
  },
  statItem: { alignItems: 'center', minWidth: 56 },
  statValue: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  statLabel: { color: colors.textMuted, fontSize: fontSize.small, marginTop: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: colors.border },
  actionsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.md, width: '100%' },
  actionsHint: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center', marginTop: spacing.sm },
  action: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
  },
  actionFilled: { backgroundColor: colors.primary, borderColor: colors.primary },
  actionText: { flexShrink: 1, fontWeight: '700', fontSize: fontSize.body },
  guideBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginTop: spacing.sm,
  },
  guideBadgeText: { color: colors.text, fontSize: fontSize.small, fontWeight: '700' },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.bodyLg,
    fontWeight: '700',
    textAlign: 'right',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  emptyMuted: {
    color: colors.textFaint,
    fontSize: fontSize.base,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
  publishedRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, gap: spacing.sm, marginBottom: spacing.xl },
  publishedCard: {
    width: 160,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  publishedTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  publishedDestination: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  gridImage: { borderRadius: radius.sm },
});
