import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import RtlScrollRow from '../components/RtlScrollRow';
import ReportSheet from '../components/ReportSheet';
import PersonAlertsSheet from '../components/PersonAlertsSheet';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { toName } from '../lib/toName';
import { POSTS_PAGE, useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import PostsGrid from '../components/profile/PostsGrid';
import { localExpertCity } from '../lib/localExpert';
import { buildTravelStats } from '../lib/travelStats';
import { canSeeVisits } from '../lib/visitPrivacy';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { loadApprovedGuideOf, type TourGuideRow } from '../lib/tourGuides';
import { computeTravelerLevel } from '../utils/travelerStats';
import { useGuideChat } from '../hooks/useGuideChat';
import { hasAlerts, loadPersonAlerts, savePersonAlerts, type PersonAlerts } from '../lib/personAlerts';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import { profileLink } from '../lib/shareLinks';
import { storePendingProfileId } from '../lib/pendingDeepLink';
import ProfileIdentity from '../components/ProfileIdentity';
import TourGuideDetails from '../components/TourGuideDetails';
import PostViewer from '../components/PostViewer';
import EmptyState from '../components/EmptyState';
import DesertHero from '../components/DesertHero';
import type { PublicProfile, TravelPost } from '../types';
import type { RootStackParamList } from '../navigation/types';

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
  const { params } = useRoute<Route>();
  return <UserProfile userId={params.userId} postId={params.postId} />;
}

/** Anyone's profile, a tour guide's too: TourGuideProfileScreen renders it. */
export function UserProfile({ userId, postId }: { userId: string; postId?: string }) {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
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
    loadFollowCountsOf,
    loadUserPosts,
  } = useAppState();
  const { allPlaces, cityOf } = useContent();
  const { profile: me, exitGuestMode } = useAuth();
  const { isGuest, requireAccount } = useRequireAccount();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const topImage = useTopImage(130, profile?.coverUrl ? 'photo' : 'desert');
  const [posts, setPosts] = useState<TravelPost[]>([]);
  const [publishedTrips, setPublishedTrips] = useState<{ id: string; title: string; destination: string }[]>([]);
  const [guide, setGuide] = useState<TourGuideRow | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const { starting: startingChat, openGuideChat } = useGuideChat();
  // Posts come thirty at a time.
  const [morePosts, setMorePosts] = useState<'none' | 'some' | 'loading'>('none');
  const [ratedPlaceIds, setRatedPlaceIds] = useState<string[]>([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  // Null when they keep it private.
  const [countriesVisited, setCountriesVisited] = useState<number | null>(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);
  const [openPost, setOpenPost] = useState<TravelPost | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [alerts, setAlerts] = useState<PersonAlerts | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const expertCity = useMemo(
    () => localExpertCity(ratedPlaceIds, posts, allPlaces, cityOf),
    [ratedPlaceIds, posts, allPlaces, cityOf]
  );
  const isFollowing = followingIds.includes(userId);
  const isMe = me?.id === userId;
  const isBlocked = blockedUserIds.includes(userId);
  const friendState = friends.some((f) => f.id === userId)
    ? 'friend'
    : incomingRequests.some((f) => f.id === userId)
      ? 'incoming'
      : outgoingRequests.some((f) => f.id === userId)
        ? 'outgoing'
        : 'none';

  const blockedIdsRef = useRef(blockedUserIds);
  blockedIdsRef.current = blockedUserIds;
  const requestRef = useRef(0);
  const load = useCallback(() => {
    const request = ++requestRef.current;
    setLoading(true);
    setFailed(false);
    Promise.all([
      loadPublicProfile(userId),
      loadUserPosts(userId),
      loadFollowCountsOf(userId),
      loadUserVisitedPlaces(userId),
      supabase.rpc('list_published_trips', { _owner_id: userId }),
      loadApprovedGuideOf(userId),
      supabase.rpc('traveler_points', { _user_id: userId }),
      // True as well when I blocked them, and then their page stays, to unblock.
      supabase.rpc('blocked_with_me', { _other: userId }),
      canSeeVisits(userId),
      supabase.from('place_quick_ratings').select('place_id').eq('user_id', userId),
    ]).then(([p, userPosts, follows, visited, publishedTripsResult, approvedGuide, points, blocked, visitsShown, ratings]) => {
      if (request !== requestRef.current) return;
      setGuide(approvedGuide);
      setLevel(typeof points.data === 'number' ? computeTravelerLevel(points.data).label : null);
      setProfile(blocked.data === true && !blockedIdsRef.current.includes(userId) ? null : p);
      setPosts(userPosts);
      setMorePosts(userPosts.length === POSTS_PAGE ? 'some' : 'none');
      setRatedPlaceIds((ratings.data ?? []).map((r: { place_id: string }) => r.place_id));
      setFollowersCount(follows.followers);
      setFollowingCount(follows.following);
      setCountriesVisited(visitsShown ? buildTravelStats(visited.stamps, visited.manual, cityOf).countriesCount : null);
      setPublishedTrips((publishedTripsResult.data ?? []) as { id: string; title: string; destination: string }[]);
      setLoading(false);
    }).catch(() => {
      if (request !== requestRef.current) return;
      setFailed(true);
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    // A guest can't read profiles; the screen asks them to sign up instead.
    if (isGuest) setLoading(false);
    else load();
    return () => {
      requestRef.current++;
    };
  }, [isGuest, load]);

  const myId = me?.id;
  useEffect(() => {
    setAlerts(null);
    if (!myId || myId === userId) return;
    let cancelled = false;
    loadPersonAlerts(myId, userId)
      .then((a) => {
        if (!cancelled) setAlerts(a);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [myId, userId]);

  // A notification about a post opens that post, once.
  const openedPostRef = useRef<string | null>(null);
  useEffect(() => {
    if (!postId || openedPostRef.current === postId) return;
    const post = posts.find((x) => x.id === postId);
    if (!post) return;
    openedPostRef.current = postId;
    setOpenPost(post);
  }, [postId, posts]);

  const loadMorePosts = async () => {
    const last = posts[posts.length - 1];
    if (!last || morePosts !== 'some') return;
    const request = requestRef.current;
    setMorePosts('loading');
    try {
      const older = await loadUserPosts(userId, last.createdAt);
      if (request !== requestRef.current) return;
      setPosts((shown) => [...shown, ...older.filter((p) => !shown.some((s) => s.id === p.id))]);
      setMorePosts(older.length === POSTS_PAGE ? 'some' : 'none');
    } catch {
      if (request === requestRef.current) setMorePosts('some');
      Alert.alert('ما قدرنا نحمّل الباقي', 'تأكد من اتصالك بالإنترنت وحاول مرة ثانية.');
    }
  };

  const saveAlerts = async (next: PersonAlerts) => {
    if (!myId) return;
    const saved = await savePersonAlerts(myId, userId, next);
    setAlertsOpen(false);
    if (!saved) {
      Alert.alert('ما انحفظت التنبيهات', 'تأكد من اتصالك بالإنترنت وحاول مرة ثانية.');
      return;
    }
    setAlerts(next);
    if (hasAlerts(next)) {
      void maybeRequestPushPermission(myId, `انحفظت التنبيهات. فعّل الإشعارات عشان يوصلك جديد ${profile?.name ?? 'المستخدم'} على جوالك.`);
    }
  };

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
        Alert.alert('إلغاء طلب الصداقة؟', `طلبك ${toName(profile.name)} ينتظر الموافقة.`, [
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
        followUser(userId).then(({ error }) => {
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
            const { error } = await unfollowUser(userId);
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
        'ما تطلعون لبعض في التطبيق، وما تقدرون تتراسلون أو تتابعون بعض. تقدر تلغي الحظر من الإعدادات.',
        [
          { text: 'إلغاء', style: 'cancel' },
          {
            text: 'حظر',
            style: 'destructive',
            onPress: async () => {
              if (isFollowing) await unfollowUser(userId);
              const { error } = await blockUser(userId);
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
      ...(guide && friendState !== 'incoming'
        ? [{ text: friendState === 'friend' ? 'محادثة الأصدقاء' : FRIEND_BUTTON[friendState].label, onPress: handleFriendPress }]
        : []),
      { text: 'إبلاغ عن المستخدم', onPress: () => requireAccount('report', () => setReportOpen(true)) },
      { text: 'حظر المستخدم', style: 'destructive', onPress: handleBlock },
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };

  const handleSubmitReport = async (reason: string) => {
    setReportOpen(false);
    const { error } = await reportUser(userId, reason);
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
      await storePendingProfileId(userId).catch(() => {});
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
        <DesertHero style={topImage.imageStyle} imageUri={profile.coverUrl} dark={!!profile.coverUrl}>
          <BackButton variant="overlay" style={[styles.backButton, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />
          <View style={[styles.heroActions, topImage.buttonsStyle]}>
            {alerts && !isMe && !isBlocked ? (
              <HeaderButton
                icon={hasAlerts(alerts) ? 'notifications' : 'notifications-outline'}
                label={hasAlerts(alerts) ? `تنبيهات ${profile.name}، مفعّلة` : `نبهني عن ${profile.name}`}
                variant="overlay"
                style={hasAlerts(alerts) ? { backgroundColor: colors.primary } : undefined}
                onPress={() => setAlertsOpen(true)}
              />
            ) : null}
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

        <ProfileIdentity
          userId={profile.id}
          avatarUrl={profile.avatarUrl ?? guide?.photo_url}
          name={profile.name}
          username={profile.username}
          isGuide={!!guide}
          level={level}
          expertCity={expertCity}
          interests={profile.interests}
          bio={profile.bio}
          stats={[
            {
              value: countriesVisited,
              label: 'دول',
              onPress:
                countriesVisited !== 0 ? () => navigation.navigate('UserPassport', { userId, name: profile.name }) : undefined,
            },
            { value: followersCount, label: 'متابعين', onPress: () => navigation.navigate('FollowList', { userId, mode: 'followers' }) },
            { value: followingCount, label: 'يتابعهم', onPress: () => navigation.navigate('FollowList', { userId, mode: 'following' }) },
          ]}
        >
          {isMe ? (
            <View style={styles.actionsRow}>
              <ActionButton icon="pencil-outline" label="تعديل الملف" filled onPress={() => navigation.navigate('EditProfile')} />
              {guide ? (
                <ActionButton icon="chatbubble-ellipses-outline" label="رسائل المسافرين" onPress={() => navigation.navigate('TourGuideInbox')} />
              ) : null}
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
                  filled={!guide && friendState === 'none' && !isFollowing}
                  busy={busy}
                  onPress={handleToggleFollow}
                />
                {guide ? (
                  // Adding a guide as a friend is in the menu: two message buttons
                  // side by side left people guessing which one reaches the guide.
                  <ActionButton
                    icon="chatbubble-ellipses-outline"
                    label="راسل المرشد"
                    filled
                    busy={startingChat}
                    onPress={() => openGuideChat(guide)}
                  />
                ) : (
                  <ActionButton
                    {...FRIEND_BUTTON[friendState]}
                    filled={friendState === 'friend' || friendState === 'incoming' || (friendState === 'none' && isFollowing)}
                    busy={friendBusy}
                    onPress={handleFriendPress}
                  />
                )}
              </View>
              {guide && friendState === 'incoming' ? (
                <View style={styles.actionsRow}>
                  <ActionButton {...FRIEND_BUTTON.incoming} busy={friendBusy} onPress={handleFriendPress} />
                </View>
              ) : null}
              {friendState === 'none' && !guide ? <Text style={styles.actionsHint}>تقدرون تتراسلون بعد ما يقبل طلب الصداقة</Text> : null}
            </>
          )}
        </ProfileIdentity>

        {guide ? <TourGuideDetails guide={guide} /> : null}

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

        <Text style={styles.sectionTitle}>المنشورات</Text>
        {posts.length === 0 ? (
          <Text style={styles.emptyMuted}>ما فيه منشورات للحين</Text>
        ) : (
          <>
            <PostsGrid posts={posts} onOpen={setOpenPost} />
            {morePosts === 'none' ? null : (
              <TouchableOpacity
                style={styles.more}
                activeOpacity={0.8}
                accessibilityRole="button"
                disabled={morePosts === 'loading'}
                onPress={loadMorePosts}
              >
                {morePosts === 'loading' ? (
                  <ActivityIndicator color={colors.primaryInk} />
                ) : (
                  <Text style={styles.moreText}>المزيد</Text>
                )}
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
      {topImage.statusBar}

      <PostViewer
        post={openPost}
        author={isMe ? undefined : { id: profile.id, name: profile.name }}
        onClose={() => setOpenPost(null)}
      />
      {alerts ? (
        <PersonAlertsSheet
          visible={alertsOpen}
          name={profile.name}
          alerts={alerts}
          visitsHidden={countriesVisited === null}
          onClose={() => setAlertsOpen(false)}
          onSave={saveAlerts}
        />
      ) : null}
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
    borderRadius: radius.button,
  },
  actionFilled: { backgroundColor: colors.primary, borderColor: colors.primary },
  actionText: { flexShrink: 1, fontWeight: '700', fontSize: fontSize.body },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.bodyLg,
    fontWeight: '700',
    textAlign: 'right',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  more: { alignSelf: 'center', minHeight: 44, paddingHorizontal: spacing.xl, alignItems: 'center', justifyContent: 'center', marginVertical: spacing.sm },
  moreText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  emptyMuted: {
    color: colors.textMuted,
    fontSize: fontSize.base,
    textAlign: 'center',
    paddingVertical: spacing.xl,
  },
  publishedRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, gap: spacing.sm },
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
});
