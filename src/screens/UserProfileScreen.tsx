import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Share, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import DesertHero from '../components/DesertHero';
import EmptyState from '../components/EmptyState';
import OptionsSheet, { type Option } from '../components/OptionsSheet';
import PersonAlertsSheet from '../components/PersonAlertsSheet';
import PostViewer from '../components/PostViewer';
import ProfileIdentity from '../components/ProfileIdentity';
import ReportSheet from '../components/ReportSheet';
import { GuideOffer, GuideReviews } from '../components/TourGuideDetails';
import GuestProfile from '../components/profile/GuestProfile';
import PersonCities from '../components/profile/PersonCities';
import PersonFacts from '../components/profile/PersonFacts';
import PlanRows from '../components/profile/PlanRows';
import PostsGrid from '../components/profile/PostsGrid';
import StartSteps from '../components/profile/StartSteps';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useAskPerson } from '../hooks/useAskPerson';
import { useGuestProfileOffer } from '../hooks/useGuestProfileOffer';
import { useProfilePage } from '../hooks/useProfilePage';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { Alert } from '../lib/alert';
import { countOf, DAYS } from '../lib/arabicCount';
import { localExpertCity } from '../lib/localExpert';
import { hasAlerts, loadPersonAlerts, savePersonAlerts, type PersonAlerts } from '../lib/personAlerts';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import { profileLink } from '../lib/shareLinks';
import { toName } from '../lib/toName';
import { buildTravelStats } from '../lib/travelStats';
import { daysUntilTrip, tripPhase } from '../lib/tripDates';
import { findDestinationByName } from '../lib/tripDestination';
import { computeTravelerLevel } from '../utils/travelerStats';
import type { TravelPost } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'UserProfile'>;

const FRIEND_BUTTON = {
  none: { icon: 'person-add-outline', label: 'إضافة صديق' },
  outgoing: { icon: 'time-outline', label: 'بانتظار الموافقة' },
  incoming: { icon: 'checkmark', label: 'قبول الصداقة' },
  friend: { icon: 'chatbubble-outline', label: 'محادثة' },
} as const;

/** Set once someone was told what following and being friends each do. */
const EXPLAINED_KEY = 'yalla-nsafer:follow-explained';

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
  const color = filled ? colors.textOnPrimary : colors.textOnSoft;
  return (
    <TouchableOpacity
      style={[styles.action, filled && styles.actionFilled]}
      activeOpacity={0.85}
      accessibilityRole="button"
      disabled={busy}
      onPress={onPress}
    >
      {busy ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={iconSize.sm} color={color} />}
      <Text style={[styles.actionText, { color }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function UserProfileScreen() {
  const { params } = useRoute<Route>();
  return <UserProfile userId={params.userId} postId={params.postId} />;
}

/** Anyone's profile, a tour guide's too: TourGuideProfileScreen renders it. */
export function UserProfile({ userId, postId }: { userId: string; postId?: string }) {
  const { isGuest } = useRequireAccount();
  return isGuest ? <GuestProfile userId={userId} /> : <MemberProfile userId={userId} postId={postId} />;
}

function MemberProfile({ userId, postId }: { userId: string; postId?: string }) {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    trips,
    tripsLoading,
    friends,
    incomingRequests,
    outgoingRequests,
    blockedUserIds,
    visitedStamps,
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
    loadPost,
  } = useAppState();
  const { allPlaces, allDestinations, cityOf } = useContent();
  const { profile: me } = useAuth();
  const { requireAccount } = useRequireAccount();
  const ask = useAskPerson();
  const offerGuestProfile = useGuestProfileOffer();
  const page = useProfilePage(userId);
  const { head, guide, plans, posts } = page;

  const [busy, setBusy] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [openPost, setOpenPost] = useState<TravelPost | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [alerts, setAlerts] = useState<PersonAlerts | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [explaining, setExplaining] = useState(false);

  const myId = me?.id;
  const isMe = myId === userId;
  const isBlocked = blockedUserIds.includes(userId);
  const isFollowing = followingIds.includes(userId);
  const friendState = friends.some((f) => f.id === userId)
    ? 'friend'
    : incomingRequests.some((f) => f.id === userId)
      ? 'incoming'
      : outgoingRequests.some((f) => f.id === userId)
        ? 'outgoing'
        : 'none';
  const name = head?.name ?? '';

  // Null when they keep their cities private.
  const stats = useMemo(() => (head?.visits ? buildTravelStats(head.visits.stamps, head.visits.manual, cityOf) : null), [head?.visits, cityOf]);
  const expertCity = useMemo(
    () => (stats ? localExpertCity(page.ratedPlaceIds, posts ?? [], allPlaces, cityOf) : null),
    [stats, page.ratedPlaceIds, posts, allPlaces, cityOf]
  );
  const shared = useMemo(() => {
    const mine = new Set(visitedStamps.map((s) => s.destinationId));
    return new Set(isMe ? [] : (stats?.stamps ?? []).flatMap((s) => (s.destinationId && mine.has(s.destinationId) ? [s.destinationId] : [])));
  }, [stats, visitedStamps, isMe]);

  /** My next trip to a city they know. */
  const askAbout = useMemo(() => {
    if (isMe || !stats) return null;
    const ahead = trips
      .filter((t) => tripPhase(t) !== 'ended')
      .sort((a, b) => (daysUntilTrip(a) ?? Infinity) - (daysUntilTrip(b) ?? Infinity));
    for (const trip of ahead) {
      const city = findDestinationByName(allDestinations, trip.destination);
      if (city && stats.stamps.some((s) => s.destinationId === city.id)) return { city: city.name, days: daysUntilTrip(trip) };
    }
    return null;
  }, [isMe, stats, trips, allDestinations]);

  // Without a cover of their own: the last city they went to, or the guide's city.
  const cover = head?.coverUrl
    ? { uri: head.coverUrl }
    : stats?.stamps.find((s) => s.image)?.image ?? (guide ? cityOf(guide.destination_id)?.image : null);
  const topImage = useTopImage(130, cover ? 'photo' : 'desert');

  useEffect(() => {
    setAlerts(null);
    if (!myId || isMe || !isFollowing) return;
    let active = true;
    loadPersonAlerts(myId, userId)
      .then((a) => active && setAlerts(a))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [myId, userId, isMe, isFollowing]);

  const choosing = !!head && !isMe && !isBlocked && !isFollowing && friendState === 'none';
  useEffect(() => {
    if (!choosing) return;
    AsyncStorage.getItem(EXPLAINED_KEY)
      .then((seen) => {
        if (seen) return;
        setExplaining(true);
        return AsyncStorage.setItem(EXPLAINED_KEY, '1');
      })
      .catch(() => {});
  }, [choosing]);

  // A notification about a post opens that post, once.
  const openedPostRef = useRef<string | null>(null);
  useEffect(() => {
    if (!postId || !posts || openedPostRef.current === postId) return;
    openedPostRef.current = postId;
    const post = posts.find((p) => p.id === postId);
    if (post) {
      setOpenPost(post);
      return;
    }
    loadPost(postId)
      .then((older) => (older ? setOpenPost(older) : Alert.alert('الصورة انحذفت', 'ما عادت موجودة في الملف.')))
      .catch(() => Alert.alert('ما قدرنا نفتح الصورة', 'تأكد من النت وحاول مرة ثانية.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, posts]);

  const onRefresh = async () => {
    setRefreshing(true);
    await page.load();
    setRefreshing(false);
  };

  const saveAlerts = async (next: PersonAlerts) => {
    if (!myId) return;
    const saved = await savePersonAlerts(myId, userId, next);
    setAlertsOpen(false);
    if (!saved) {
      Alert.alert('ما انحفظت التنبيهات', 'تأكد من النت وحاول مرة ثانية.');
      return;
    }
    setAlerts(next);
    if (hasAlerts(next)) {
      void maybeRequestPushPermission(myId, `انحفظت التنبيهات. فعّل الإشعارات عشان يوصلك جديد ${name} على جوالك.`);
    }
  };

  const runFriendAction = async (action: () => Promise<{ error: string | null }>) => {
    setFriendBusy(true);
    const { error } = await action();
    setFriendBusy(false);
    if (error) Alert.alert('صار خطأ', error);
    return !error;
  };

  const handleFriendPress = () => {
    if (!head) return;
    if (friendState === 'friend') {
      navigation.navigate('FriendChat', { friendId: head.id });
      return;
    }
    requireAccount('friend', () => {
      if (friendState === 'incoming') {
        void runFriendAction(() => acceptFriendRequest(head.id));
      } else if (friendState === 'none') {
        void runFriendAction(() => addFriend(head.username));
      } else {
        Alert.alert('إلغاء طلب الصداقة؟', `طلبك ${toName(name)} ينتظر الموافقة.`, [
          { text: 'رجوع', style: 'cancel' },
          { text: 'إلغاء الطلب', style: 'destructive', onPress: () => void runFriendAction(() => cancelFriendRequest(head.id)) },
        ]);
      }
    });
  };

  const setFollowing = async (follow: boolean) => {
    setBusy(true);
    const { error } = await (follow ? followUser(userId) : unfollowUser(userId));
    setBusy(false);
    if (error) Alert.alert('صار خطأ', error);
    else page.addFollower(follow ? 1 : -1);
  };

  const handleToggleFollow = () =>
    requireAccount('follow', () => {
      if (!isFollowing) {
        void setFollowing(true);
        return;
      }
      Alert.alert(`إلغاء متابعة ${name}؟`, 'وتقدر ترجع تتابع بأي وقت.', [
        { text: 'رجوع', style: 'cancel' },
        { text: 'إلغاء المتابعة', style: 'destructive', onPress: () => void setFollowing(false) },
      ]);
    });

  const share = () => {
    if (!head) return;
    const send = () =>
      void Share.share({
        message: `${isMe ? 'تابعني' : `شوف ملف ${name}`} على يلا نسافر: @${head.username}\n${profileLink(head.username)}`,
      }).catch(() => {});
    if (isMe) void offerGuestProfile(send);
    else send();
  };

  const block = () =>
    requireAccount('block', () =>
      Alert.alert(
        `حظر ${name}؟`,
        'ما تطلعون لبعض في التطبيق، وما تقدرون تتراسلون أو تتابعون بعض. تقدر تلغي الحظر من الإعدادات.',
        [
          { text: 'إلغاء', style: 'cancel' },
          {
            text: 'حظر',
            style: 'destructive',
            onPress: async () => {
              if (isFollowing) await unfollowUser(userId);
              const { error } = await blockUser(userId);
              if (error) Alert.alert('صار خطأ', error);
              else navigation.goBack();
            },
          },
        ]
      )
    );

  const options: Option[] = [
    ...(friendState === 'friend' ? [{ icon: 'chatbubbles-outline' as const, label: `محادثة ${name}`, onPress: handleFriendPress }] : []),
    ...(alerts && isFollowing && !isBlocked
      ? [
          {
            icon: hasAlerts(alerts) ? ('notifications' as const) : ('notifications-outline' as const),
            label: 'التنبيهات',
            hint: hasAlerts(alerts) ? 'مفعّلة' : 'الصور والرحلات الجديدة',
            onPress: () => setAlertsOpen(true),
          },
        ]
      : []),
    ...(guide && friendState !== 'friend' && !isBlocked ? [{ ...FRIEND_BUTTON[friendState], onPress: handleFriendPress }] : []),
    ...(friendState === 'friend'
      ? [
          {
            icon: 'person-remove-outline' as const,
            label: 'إلغاء الصداقة',
            hint: 'ما يوصل إشعار بها',
            onPress: () =>
              Alert.alert('إلغاء الصداقة؟', `ما عاد تقدرون تتراسلون أنت و${name}.`, [
                { text: 'رجوع', style: 'cancel' },
                { text: 'إلغاء الصداقة', style: 'destructive', onPress: () => void runFriendAction(() => removeFriend(userId)) },
              ]),
          },
        ]
      : []),
    {
      icon: 'flag-outline',
      label: 'إبلاغ',
      hint: 'نراجعه خلال 24 ساعة',
      danger: true,
      onPress: () => requireAccount('report', () => setReportOpen(true)),
    },
    ...(isBlocked ? [] : [{ icon: 'ban-outline' as const, label: 'حظر', hint: 'ما تطلعون لبعض ولا تتراسلون', danger: true, onPress: block }]),
  ];

  const submitReport = async (reason: string) => {
    setReportOpen(false);
    const { error } = await reportUser(userId, reason);
    Alert.alert(error ? 'صار خطأ' : 'تم الإرسال', error ?? 'وصل بلاغك، وبنراجعه خلال 24 ساعة.');
  };

  const back = <BackButton variant="overlay" style={[styles.back, topImage.buttonsStyle]} onPress={() => navigation.goBack()} />;

  if (!head) {
    return (
      <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
        <DesertHero style={topImage.imageStyle}>{back}</DesertHero>
        {page.state === 'loading' ? (
          <ActivityIndicator style={styles.loading} color={colors.primaryInk} />
        ) : page.state === 'failed' ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نفتحه، تأكد من النت"
            subtitle=""
            actionLabel="حاول مرة ثانية"
            onAction={() => void page.load()}
          />
        ) : (
          <EmptyState icon="person-outline" title="هذا الحساب غير متاح" subtitle="ممكن انحذف، أو ما عاد يظهر لك." />
        )}
        {topImage.statusBar}
      </SafeAreaView>
    );
  }

  const openPassport = () => navigation.navigate('UserPassport', { userId, name });
  const section = (title: string) => <Text style={styles.sectionTitle}>{title}</Text>;

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <ScrollView
        {...topImage.scrollProps}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
      >
        <DesertHero style={topImage.imageStyle} image={cover}>
          {back}
          <View style={[styles.heroActions, topImage.buttonsStyle]}>
            <HeaderButton icon="share-outline" label="مشاركة" variant="overlay" onPress={share} />
            {isMe ? null : (
              <HeaderButton icon="ellipsis-horizontal" label="خيارات إضافية" variant="overlay" onPress={() => setOptionsOpen(true)} />
            )}
          </View>
        </DesertHero>

        <ProfileIdentity
          userId={head.id}
          avatarUrl={head.avatarUrl ?? guide?.photo_url}
          name={name}
          username={head.username}
          isGuide={!!head.guideId}
          level={computeTravelerLevel(head.points).label}
          expertCity={expertCity}
          interests={guide ? [] : head.interests}
          bio={guide?.bio || head.bio}
        >
          {isBlocked ? (
            <View style={styles.actions}>
              <ActionButton
                icon="lock-open-outline"
                label="إلغاء الحظر"
                busy={friendBusy}
                onPress={async () => {
                  if (await runFriendAction(() => unblockUser(userId))) void page.load();
                }}
              />
            </View>
          ) : (
            <>
              <PersonFacts
                head={head}
                stats={stats}
                sharedCities={[...shared].flatMap((id) => cityOf(id)?.name ?? [])}
                onPassport={openPassport}
              />
              {guide ? <GuideOffer guide={guide} name={name} mine={isMe} /> : null}
              {isMe ? (
                <View style={styles.actions}>
                  <ActionButton icon="pencil-outline" label="تعديل الملف" filled onPress={() => navigation.navigate('EditProfile')} />
                  {guide ? (
                    <ActionButton icon="chatbubble-ellipses-outline" label="رسائل المسافرين" onPress={() => navigation.navigate('TourGuideInbox')} />
                  ) : null}
                </View>
              ) : (
                <View style={styles.actions}>
                  <ActionButton
                    label={isFollowing ? 'متابَع' : 'متابعة'}
                    icon={isFollowing ? 'checkmark' : 'add'}
                    // One filled button at a time: the next step with this person.
                    filled={!guide && friendState === 'none' && !isFollowing}
                    busy={busy}
                    onPress={handleToggleFollow}
                  />
                  {/* A guide has a button of their own above. Two of them for
                      messages left people guessing which one reaches the guide. */}
                  {guide && friendState !== 'incoming' ? null : (
                    <ActionButton
                      {...FRIEND_BUTTON[friendState]}
                      filled={!guide && (friendState !== 'none' ? friendState !== 'outgoing' : isFollowing)}
                      busy={friendBusy}
                      onPress={handleFriendPress}
                    />
                  )}
                </View>
              )}
              {explaining && choosing && !guide ? (
                <Text style={styles.explain}>المتابعة توريك الصور الجديدة، والصداقة تخليكم تتراسلون وتضيفون بعض للرحلات.</Text>
              ) : null}
            </>
          )}
        </ProfileIdentity>

        {isMe && me && !tripsLoading ? (
          <View style={styles.steps}>
            <StartSteps
              userId={me.id}
              hasCountries={(stats?.countriesCount ?? 0) > 0}
              hasTrip={trips.length > 0}
              hasPhoto={!!me.avatarUrl}
              hasBio={!!me.bio}
            />
          </View>
        ) : null}

        {guide ? <GuideReviews guide={guide} /> : null}

        {!isBlocked && stats && stats.stamps.length > 0 ? (
          <>
            {section(`مدن ${name}`)}
            <PersonCities stamps={stats.stamps} shared={shared} onPassport={openPassport} />
          </>
        ) : null}

        {!isBlocked && !guide && askAbout ? (
          <TouchableOpacity
            style={styles.ask}
            activeOpacity={0.85}
            accessibilityRole="button"
            onPress={() =>
              ask(
                { id: userId, name, username: head.username },
                `عندي رحلة ${toName(askAbout.city)}${
                  askAbout.days && askAbout.days > 0 ? (askAbout.days === 1 ? ' بكرة' : ` بعد ${countOf(askAbout.days, DAYS)}`) : ''
                }، وش أهم شي ما يفوتني؟`
              )
            }
          >
            <Ionicons name="chatbubble-ellipses-outline" size={iconSize.md} color={colors.primaryInk} />
            <Text style={styles.askText}>عندك رحلة {toName(askAbout.city)}؟ اسأل {name} عنها</Text>
            <Ionicons name="chevron-back" size={iconSize.sm} color={colors.primaryInk} />
          </TouchableOpacity>
        ) : null}

        {plans.length > 0 ? (
          <>
            {section(isMe ? 'رحلاتك المنشورة' : 'خطط تقدر تنسخها')}
            <PlanRows plans={plans} action={isMe ? 'شوف' : 'انسخ'} />
          </>
        ) : null}

        {posts && posts.length > 0 ? (
          <>
            {section('الصور')}
            <PostsGrid posts={posts} onOpen={setOpenPost} />
            {page.morePosts === 'none' ? null : (
              <TouchableOpacity
                style={styles.more}
                activeOpacity={0.8}
                accessibilityRole="button"
                disabled={page.morePosts === 'loading'}
                onPress={page.loadMorePosts}
              >
                {page.morePosts === 'loading' ? (
                  <ActivityIndicator color={colors.primaryInk} />
                ) : (
                  <Text style={styles.moreText}>المزيد</Text>
                )}
              </TouchableOpacity>
            )}
          </>
        ) : posts && isMe ? (
          <TouchableOpacity style={styles.more} activeOpacity={0.8} accessibilityRole="button" onPress={() => navigation.navigate('AddTravelPost')}>
            <Text style={styles.moreText}>انشر أول صورة</Text>
          </TouchableOpacity>
        ) : null}
        {page.partFailed ? (
          <TouchableOpacity style={styles.more} activeOpacity={0.8} accessibilityRole="button" onPress={() => void page.load()}>
            <Text style={styles.moreText}>ما قدرنا نحمّل باقي الصفحة. حاول مرة ثانية</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
      {topImage.statusBar}

      <PostViewer
        post={openPost}
        author={isMe ? undefined : { id: head.id, name, username: isBlocked ? undefined : head.username }}
        onClose={() => setOpenPost(null)}
      />
      <OptionsSheet visible={optionsOpen} title={name} options={options} onClose={() => setOptionsOpen(false)} />
      {alerts ? (
        <PersonAlertsSheet
          visible={alertsOpen}
          name={name}
          alerts={alerts}
          visitsHidden={!stats}
          onClose={() => setAlertsOpen(false)}
          onSave={saveAlerts}
        />
      ) : null}
      <ReportSheet visible={reportOpen} title={`إبلاغ عن ${name}`} onClose={() => setReportOpen(false)} onSubmit={submitReport} />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: { paddingBottom: spacing.xxl },
  loading: { marginTop: spacing.xxl },
  back: { position: 'absolute', top: spacing.md, right: spacing.lg },
  heroActions: { position: 'absolute', top: spacing.md, left: spacing.lg, flexDirection: 'row-reverse', gap: spacing.sm },
  actions: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.sm },
  action: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.button,
    backgroundColor: colors.primarySoft,
  },
  actionFilled: { backgroundColor: colors.primary },
  actionText: { flexShrink: 1, fontWeight: '700', fontSize: fontSize.body, textAlign: 'center' },
  explain: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.sm },
  steps: { paddingHorizontal: spacing.lg, marginTop: spacing.lg },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.subtitle,
    fontWeight: '700',
    textAlign: 'right',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  ask: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  askText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  more: { alignSelf: 'center', minHeight: 44, paddingHorizontal: spacing.xl, alignItems: 'center', justifyContent: 'center', marginVertical: spacing.sm },
  moreText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
});
