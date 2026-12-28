import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  TouchableOpacity,
  SectionList,
  FlatList,
  Image,
  ActivityIndicator,
  Platform,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import EmptyState from '../components/EmptyState';
import RtlScrollRow from '../components/RtlScrollRow';
import RetryRow from '../components/RetryRow';
import PersonAvatar from '../components/PersonAvatar';
import CheckInLikeButton from '../components/CheckInLikeButton';
import CheckInCommentButton from '../components/CheckInCommentButton';
import CheckInCommentsSheet from '../components/CheckInCommentsSheet';
import ReportButton from '../components/ReportButton';
import { VENUE_CATEGORY_ICON, VENUE_CATEGORY_LABEL } from '../utils/venueCategory';
import { computeCheckInBadges } from '../utils/checkInBadges';
import { computeLeaderboard, type LeaderboardEntry } from '../utils/checkInLeaderboard';
import { lightMapStyle } from '../theme/mapStyle';
import { MapView, Marker } from '../components/mapModule';
import DangerButton from '../components/DangerButton';
import { Alert } from '../lib/alert';
import { useContentReport } from '../hooks/useContentReport';
import type { CheckInRecord } from '../types';
import type { RootStackParamList } from '../navigation/types';
import { PLACES, countOf, timeAgo } from '../lib/arabicCount';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ViewMode = 'list' | 'map' | 'friends' | 'leaderboard';

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString('ar-SA-u-ca-gregory-nu-latn', { hour: 'numeric', minute: '2-digit' });
}

function dateHeading(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'اليوم';
  if (d.toDateString() === yesterday.toDateString()) return 'أمس';
  return d.toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' });
}

function groupByDay(checkIns: CheckInRecord[]) {
  const groups: { title: string; data: CheckInRecord[] }[] = [];
  for (const item of checkIns) {
    const title = dateHeading(item.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.data.push(item);
    else groups.push({ title, data: [item] });
  }
  return groups;
}

export default function MyCheckInsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { myCheckIns, myCheckInsLoading, removeCheckIn, loadFriendsCheckInFeed, loadWeeklyCheckIns } = useAppState();
  const { profile } = useAuth();
  const report = useContentReport();
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [friendFeed, setFriendFeed] = useState<CheckInRecord[] | null>(null);
  const [friendFeedLoading, setFriendFeedLoading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[] | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [commentsSheetFor, setCommentsSheetFor] = useState<string | null>(null);

  const feed = friendFeed?.filter((c) => !report.isBlocked(c.user?.id));
  const board = leaderboard?.filter((e) => !report.isBlocked(e.userId));
  const openProfile = (userId: string) => navigation.navigate('UserProfile', { userId });

  const badges = useMemo(() => computeCheckInBadges(myCheckIns), [myCheckIns]);
  const sections = useMemo(() => groupByDay(myCheckIns), [myCheckIns]);
  const pins = useMemo(
    () => myCheckIns.filter((c) => c.lat != null && c.lng != null),
    [myCheckIns]
  );

  // Both stay null when they couldn't be loaded, so opening the tab again retries.
  const loadView = () => {
    if (viewMode === 'friends' && friendFeed === null) {
      setFriendFeedLoading(true);
      loadFriendsCheckInFeed().then((list) => {
        setFriendFeed(list);
        setFriendFeedLoading(false);
      });
    }
    if (viewMode === 'leaderboard' && leaderboard === null && profile) {
      setLeaderboardLoading(true);
      loadWeeklyCheckIns().then((list) => {
        setLeaderboard(list && computeLeaderboard(list, profile.id, profile.name));
        setLeaderboardLoading(false);
      });
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(loadView, [viewMode]);

  const confirmRemove = (item: CheckInRecord) =>
    Alert.alert('حذف تسجيل الوصول؟', `بيُحذف «${item.venueName}» وصورته وتعليقاته، وما يشوفه أصدقاؤك.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          const { error } = await removeCheckIn(item.id);
          if (error) Alert.alert('ما انحذف', error);
        },
      },
    ]);

  const mapRegion = useMemo(() => {
    if (pins.length === 0) return null;
    const lats = pins.map((p) => p.lat as number);
    const lngs = pins.map((p) => p.lng as number);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    return {
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: Math.max(maxLat - minLat, 0.05) * 1.6,
      longitudeDelta: Math.max(maxLng - minLng, 0.05) * 1.6,
    };
  }, [pins]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>تسجيلات وصولي</Text>
        <HeaderButton icon="add" label="تسجيل وصول جديد" onPress={() => navigation.navigate('CheckInSearch')} />
      </View>

      {myCheckInsLoading ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      ) : (
        <>
          <RtlScrollRow contentContainerStyle={styles.badgesRow}>
            {badges.map((b) => (
              <View key={b.id} style={[styles.badgeChip, !b.earned && styles.badgeChipLocked]}>
                <View style={[styles.badgeIconWrap, !b.earned && styles.badgeIconWrapLocked]}>
                  <Ionicons name={b.icon} size={iconSize.md} color={b.earned ? colors.textOnPrimary : colors.textFaint} />
                </View>
                <Text style={[styles.badgeLabel, !b.earned && styles.badgeLabelLocked]}>{b.label}</Text>
                <Text style={styles.badgeProgress}>
                  {b.earned ? 'تم' : `${b.progress.current}/${b.progress.target}`}
                </Text>
              </View>
            ))}
          </RtlScrollRow>

          <RtlScrollRow contentContainerStyle={styles.viewToggle}>
            <TouchableOpacity
              style={[styles.toggleBtn, viewMode === 'list' && styles.toggleBtnActive]}
              activeOpacity={0.8}
              onPress={() => setViewMode('list')}
            >
              <Text style={[styles.toggleText, viewMode === 'list' && styles.toggleTextActive]}>قائمة</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, viewMode === 'map' && styles.toggleBtnActive]}
              activeOpacity={0.8}
              onPress={() => setViewMode('map')}
            >
              <Text style={[styles.toggleText, viewMode === 'map' && styles.toggleTextActive]}>خريطة</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, viewMode === 'friends' && styles.toggleBtnActive]}
              activeOpacity={0.8}
              onPress={() => setViewMode('friends')}
            >
              <Text style={[styles.toggleText, viewMode === 'friends' && styles.toggleTextActive]}>الأصدقاء</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.toggleBtn, viewMode === 'leaderboard' && styles.toggleBtnActive]}
              activeOpacity={0.8}
              onPress={() => setViewMode('leaderboard')}
            >
              <Text style={[styles.toggleText, viewMode === 'leaderboard' && styles.toggleTextActive]}>المتصدرين</Text>
            </TouchableOpacity>
          </RtlScrollRow>

          {viewMode === 'friends' ? (
            friendFeedLoading ? (
              <View style={styles.centerState}>
                <ActivityIndicator color={colors.primaryInk} />
              </View>
            ) : !feed ? (
              <View style={styles.failed}>
                <RetryRow text="ما قدرنا نحمّل نشاط أصدقائك" onRetry={loadView} />
              </View>
            ) : feed.length === 0 ? (
              <Text style={styles.emptyMapText}>ما فيه نشاط من أصدقائك لين الحين</Text>
            ) : (
              <FlatList
                data={feed}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.list}
                renderItem={({ item: { user, ...item } }) => (
                  <View style={styles.feedCard}>
                    <View style={styles.feedRow}>
                      <TouchableOpacity
                        activeOpacity={0.7}
                        hitSlop={4}
                        disabled={!user}
                        accessibilityRole="button"
                        accessibilityLabel={`ملف ${user?.name ?? 'صديق'}`}
                        onPress={() => user && openProfile(user.id)}
                      >
                        <PersonAvatar avatarUrl={user?.avatarUrl} name={user?.name} size={40} />
                      </TouchableOpacity>
                      <View style={styles.rowTextWrap}>
                        <Text style={styles.rowName}>
                          <Text style={styles.feedActorName} accessibilityRole="link" onPress={user ? () => openProfile(user.id) : undefined}>
                            {user?.name ?? 'صديق'}
                          </Text>{' '}
                          سجّل وصوله في {item.venueName}
                        </Text>
                        {item.note ? <Text style={styles.feedNote}>{item.note}</Text> : null}
                        <Text style={styles.rowMeta}>
                          {VENUE_CATEGORY_LABEL[item.category]} · {timeAgo(item.createdAt)}
                        </Text>
                      </View>
                      {item.photoUrl ? (
                        <Image source={{ uri: item.photoUrl }} style={styles.feedPhoto} resizeMode="cover" />
                      ) : (
                        <View style={styles.feedIcon}>
                          <Ionicons name={VENUE_CATEGORY_ICON[item.category]} size={iconSize.md} color={colors.primaryInk} />
                        </View>
                      )}
                    </View>
                    {profile ? (
                      <View style={styles.actionsRow}>
                        <CheckInLikeButton checkInId={item.id} meId={profile.id} />
                        <CheckInCommentButton checkInId={item.id} onPress={() => setCommentsSheetFor(item.id)} />
                        {user ? (
                          <View style={styles.end}>
                            <ReportButton
                              onPress={() =>
                                report.open({
                                  userId: user.id,
                                  name: user.name,
                                  label: 'تسجيل الوصول',
                                  content: { kind: 'check_in', id: item.id, text: item.note || item.venueName },
                                })
                              }
                            />
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                )}
              />
            )
          ) : viewMode === 'leaderboard' ? (
            leaderboardLoading ? (
              <View style={styles.centerState}>
                <ActivityIndicator color={colors.primaryInk} />
              </View>
            ) : !board ? (
              <View style={styles.failed}>
                <RetryRow text="ما قدرنا نحمّل المتصدرين" onRetry={loadView} />
              </View>
            ) : board.every((e) => e.count === 0) ? (
              <Text style={styles.emptyMapText}>ما فيه تسجيلات وصول هالأسبوع. ابدأها أنت!</Text>
            ) : (
              <FlatList
                data={board}
                keyExtractor={(item) => item.userId}
                contentContainerStyle={styles.list}
                renderItem={({ item, index }) => (
                  <View style={[styles.rankRow, item.userId === profile?.id && styles.rankRowMine]}>
                    <View style={styles.rankBadge}>
                      <Text style={styles.rankBadgeText}>{index === 0 ? '👑' : `#${index + 1}`}</Text>
                    </View>
                    <PersonAvatar avatarUrl={item.avatarUrl} name={item.name} size={40} />
                    <View style={styles.rowTextWrap}>
                      <Text style={styles.rowName}>{item.userId === profile?.id ? 'أنت' : item.name}</Text>
                      <Text style={styles.rowMeta}>{countOf(item.distinctVenues, PLACES)}</Text>
                    </View>
                    <Text style={styles.rankPoints}>{item.count}</Text>
                  </View>
                )}
              />
            )
          ) : viewMode === 'map' ? (
            pins.length === 0 ? (
              <Text style={styles.emptyMapText}>ما فيه مواقع محفوظة لتسجيلات الوصول عشان تظهر بالخريطة</Text>
            ) : Platform.OS === 'web' || !MapView || !Marker ? (
              <View style={[styles.map, styles.webFallback]}>
                <Text style={styles.webFallbackText}>معاينة الخريطة متاحة على الجوال فقط</Text>
              </View>
            ) : (
              (() => {
                const MapComponent = MapView;
                const MarkerComponent = Marker;
                return (
                  <MapComponent style={styles.map} initialRegion={mapRegion ?? undefined} customMapStyle={lightMapStyle}>
                    {pins.map((p) => (
                      <MarkerComponent
                        key={p.id}
                        coordinate={{ latitude: p.lat as number, longitude: p.lng as number }}
                        title={p.venueName}
                        tracksViewChanges={false}
                      >
                        <View style={styles.mapPin}>
                          <Ionicons name={VENUE_CATEGORY_ICON[p.category]} size={iconSize.xs} color={colors.textOnPrimary} />
                        </View>
                      </MarkerComponent>
                    ))}
                  </MapComponent>
                );
              })()
            )
          ) : (
            <SectionList
              sections={sections}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.list}
              ListEmptyComponent={
                <EmptyState
                  icon="location-outline"
                  title="لا توجد عمليات تسجيل وصول"
                  subtitle="سجّل وصولك لأول مكان عشان يبدأ سجلك يتكوّن هنا"
                  actionLabel="دوّر على مكان"
                  onAction={() => navigation.navigate('CheckInSearch')}
                />
              }
              renderSectionHeader={({ section }) => <Text style={styles.sectionHeader}>{section.title}</Text>}
              renderItem={({ item }) => (
                <View style={styles.rowCard}>
                  <View style={styles.row}>
                    {item.photoUrl ? (
                      <Image source={{ uri: item.photoUrl }} style={styles.rowPhoto} resizeMode="cover" />
                    ) : (
                      <View style={styles.rowIcon}>
                        <Ionicons name={VENUE_CATEGORY_ICON[item.category]} size={iconSize.md} color={colors.primaryInk} />
                      </View>
                    )}
                    <View style={styles.rowTextWrap}>
                      <View style={styles.rowNameWrap}>
                        <Text style={styles.rowName}>{item.venueName}</Text>
                        {item.isPrivate ? (
                          <Ionicons name="lock-closed" size={iconSize.xs} color={colors.textFaint} />
                        ) : null}
                      </View>
                      {item.note ? (
                        <Text style={styles.feedNote} numberOfLines={1}>{item.note}</Text>
                      ) : null}
                      <Text style={styles.rowMeta} numberOfLines={1}>
                        {VENUE_CATEGORY_LABEL[item.category]}
                        {item.venueAddress ? ` · ${item.venueAddress}` : ''}
                      </Text>
                    </View>
                    <Text style={styles.rowDate}>{formatTime(item.createdAt)}</Text>
                  </View>
                  {profile ? (
                    <View style={styles.actionsRow}>
                      <CheckInLikeButton checkInId={item.id} meId={profile.id} />
                      <CheckInCommentButton checkInId={item.id} onPress={() => setCommentsSheetFor(item.id)} />
                      <DangerButton label="حذف" icon="trash-outline" small style={styles.end} onPress={() => confirmRemove(item)} />
                    </View>
                  ) : null}
                </View>
              )}
            />
          )}
        </>
      )}

      {profile ? (
        <CheckInCommentsSheet
          visible={!!commentsSheetFor}
          checkInId={commentsSheetFor}
          meId={profile.id}
          onClose={() => setCommentsSheetFor(null)}
        />
      ) : null}
      {report.sheet}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badgesRow: { flexDirection: 'row-reverse', gap: spacing.sm, padding: spacing.lg, paddingBottom: spacing.sm },
  badgeChip: {
    width: 84,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  badgeChipLocked: { opacity: 0.6 },
  badgeIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeIconWrapLocked: { backgroundColor: colors.surfaceAlt },
  badgeLabel: { color: colors.text, fontSize: fontSize.small, fontWeight: '700', textAlign: 'center' },
  badgeLabelLocked: { color: colors.textFaint },
  badgeProgress: { color: colors.textFaint, fontSize: fontSize.tiny },
  viewToggle: {
    flexDirection: 'row-reverse',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  toggleBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toggleBtnActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  toggleText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  toggleTextActive: { color: colors.primaryInk },
  map: { height: 320, marginHorizontal: spacing.lg, borderRadius: radius.md, overflow: 'hidden' },
  webFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt },
  webFallbackText: { color: colors.textMuted, fontSize: fontSize.body },
  failed: { padding: spacing.lg },
  emptyMapText: { color: colors.textFaint, fontSize: fontSize.body, textAlign: 'center', padding: spacing.xl },
  mapPin: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { padding: spacing.lg, paddingTop: 0, gap: spacing.sm },
  sectionHeader: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    fontWeight: '700',
    textAlign: 'right',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  rowCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: { flex: 1 },
  rowNameWrap: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  rowName: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowMeta: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: 2 },
  rowDate: { color: colors.textFaint, fontSize: fontSize.small, fontWeight: '600' },
  feedCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  feedRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: 2,
  },
  end: { marginRight: 'auto' },
  feedActorName: { color: colors.primaryInk, fontWeight: '700' },
  feedNote: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: 2 },
  feedIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedPhoto: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  rowPhoto: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt },
  rankRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rankRowMine: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  rankBadge: { width: 32, alignItems: 'center' },
  rankBadgeText: { color: colors.textMuted, fontSize: fontSize.subtitle, fontWeight: '700' },
  rankPoints: { color: colors.primaryInk, fontSize: fontSize.title, fontWeight: '700' },
});
