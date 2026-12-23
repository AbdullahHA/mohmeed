import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import TopBar from '../components/TopBar';
import SectionHeader from '../components/SectionHeader';
import IconTile from '../components/IconTile';
import RtlScrollRow from '../components/RtlScrollRow';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import PersonAvatar from '../components/PersonAvatar';
import { chatListTime } from '../lib/chatTime';
import { messagePreview } from '../lib/messagePreview';
import { supabase } from '../lib/supabase';
import { uniqueTopic } from '../lib/realtimeTopic';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';
import { countOf, MEMBERS } from '../lib/arabicCount';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Filter = 'all' | 'trips' | 'communities' | 'direct';
type ConvoRow = {
  key: string;
  kind: 'trip' | 'community' | 'direct';
  title: string;
  subtitle: string;
  at: number | null;
  /** Private chats show the person's photo. */
  avatarUrl?: string | null;
  /** Communities show their icon. */
  tile?: { emoji: string; color: string };
  unread?: boolean;
  onPress: () => void;
};

const GUIDE_SUGGESTIONS = ['أرخص شهر لجورجيا', 'وجهة تناسب العائلة'];

export default function ChatScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = React.useMemo(() => createStyles(colors), [colors]);
  const onTabBarScroll = useTabBarScroll();
  const { profile } = useAuth();
  const { guideMessages, sendGuideMessage, trips, friends, communities, communityRequests, notifications, blockedUserIds } = useAppState();
  const [lastTripMessages, setLastTripMessages] = useState<Record<string, { text: string; at: number }>>({});
  const [lastCommunityMessages, setLastCommunityMessages] = useState<Record<string, { text: string; at: number }>>({});
  const [lastDirectMessages, setLastDirectMessages] = useState<Record<string, { text: string; at: number; fromMe: boolean }>>({});
  const [filter, setFilter] = useState<Filter>('all');
  // Home's المجتمعات button opens this tab on its own filter.
  const route = useRoute<RouteProp<MainTabParamList, 'Chat'>>();
  const wantedFilter = route.params?.filter;
  useEffect(() => {
    if (!wantedFilter) return;
    setFilter(wantedFilter);
    navigation.setParams({ filter: undefined } as never);
  }, [wantedFilter, navigation]);

  const lastGuideMessage = guideMessages[guideMessages.length - 1];
  const joinedCommunities = communities.filter((c) => c.joined);
  const discoverCommunities = communities.filter((c) => !c.joined);
  const pendingRequest = communityRequests.find((r) => r.status === 'pending');
  const { requireAccount } = useRequireAccount();

  const askGuide = (text?: string) => {
    const trimmed = text ?? '';
    if (!trimmed) {
      navigation.navigate('GuideChat');
      return;
    }
    sendGuideMessage(trimmed);
    navigation.navigate('GuideChat');
  };

  useFocusEffect(useCallback(() => {
    if (trips.length === 0) {
      setLastTripMessages({});
      return;
    }
    let cancelled = false;
    supabase
      .from('trip_messages')
      .select('trip_id,text,at')
      .in(
        'trip_id',
        trips.map((t) => t.id)
      )
      .order('at', { ascending: false })
      .then(({ data }) => {
        if (cancelled || !data) return;
        const latest: Record<string, { text: string; at: number }> = {};
        for (const row of data as any[]) {
          if (!latest[row.trip_id]) latest[row.trip_id] = { text: row.text, at: new Date(row.at).getTime() };
        }
        setLastTripMessages(latest);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trips.map((t) => t.id).join(',')]));

  useFocusEffect(useCallback(() => {
    if (joinedCommunities.length === 0) {
      setLastCommunityMessages({});
      return;
    }
    let cancelled = false;
    supabase
      .from('community_messages')
      .select('community_id,text,from_id,at')
      .in(
        'community_id',
        joinedCommunities.map((c) => c.id)
      )
      .order('at', { ascending: false })
      .then(({ data }) => {
        if (cancelled || !data) return;
        const latest: Record<string, { text: string; at: number }> = {};
        for (const row of data as any[]) {
          if (blockedUserIds.includes(row.from_id)) continue;
          if (!latest[row.community_id]) latest[row.community_id] = { text: row.text, at: new Date(row.at).getTime() };
        }
        setLastCommunityMessages(latest);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joinedCommunities.map((c) => c.id).join(','), blockedUserIds.length]));

  useFocusEffect(useCallback(() => {
    if (!profile || friends.length === 0) {
      setLastDirectMessages({});
      return;
    }
    let cancelled = false;
    const load = async () => {
      const { data } = await supabase
        .from('direct_messages')
        .select('sender_id,recipient_id,text,created_at')
        .or(`sender_id.eq.${profile.id},recipient_id.eq.${profile.id}`)
        .order('created_at', { ascending: false });
      if (cancelled || !data) return;
      const latest: Record<string, { text: string; at: number; fromMe: boolean }> = {};
      for (const row of data as any[]) {
        const otherId = row.sender_id === profile.id ? row.recipient_id : row.sender_id;
        if (!latest[otherId]) {
          latest[otherId] = { text: row.text, at: new Date(row.created_at).getTime(), fromMe: row.sender_id === profile.id };
        }
      }
      setLastDirectMessages(latest);
    };
    load();
    // A new name each time: reopening one that is still closing would reuse the
    // old channel, which then stops listening.
    const channel = supabase
      .channel(uniqueTopic(`dm-list-${profile.id}`))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${profile.id}` },
        load
      )
      .subscribe();
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, friends.map((f) => f.id).join(',')]));

  const tripRows: ConvoRow[] = trips.map((trip) => {
    const otherMembers = trip.memberIds.length - 1;
    const last = lastTripMessages[trip.id];
    return {
      key: `trip-${trip.id}`,
      kind: 'trip',
      title: trip.title,
      subtitle: last ? messagePreview(last.text) : otherMembers > 0 ? `مع ${countOf(otherMembers, MEMBERS)}` : 'لسا محد انضم',
      at: last?.at ?? null,
      onPress: () => navigation.navigate('GroupChat', { tripId: trip.id }, { pop: true }),
    };
  });

  const communityRows: ConvoRow[] = joinedCommunities.map((community) => {
    const last = lastCommunityMessages[community.id];
    return {
      key: `community-${community.id}`,
      kind: 'community',
      tile: { emoji: community.emoji, color: community.color },
      title: community.name,
      subtitle: last ? last.text : community.tagline,
      at: last?.at ?? null,
      onPress: () => navigation.navigate('CommunityChat', { communityId: community.id }),
    };
  });

  // 0083 keeps one unread notification per sender until their chat is opened.
  const unreadFrom = new Set(
    notifications.filter((n) => n.type === 'direct_message' && !n.read).map((n) => n.data?.senderId as string)
  );
  const friendRows: ConvoRow[] = friends.map((friend) => {
    const last = lastDirectMessages[friend.id];
    const preview = last ? messagePreview(last.text) : 'ابدأ المحادثة';
    return {
      key: `direct-${friend.id}`,
      kind: 'direct',
      title: friend.name,
      subtitle: last?.fromMe ? `أنت: ${preview}` : preview,
      at: last?.at ?? null,
      avatarUrl: friend.avatarUrl ?? null,
      unread: unreadFrom.has(friend.id),
      onPress: () => navigation.navigate('FriendChat', { friendId: friend.id }),
    };
  });
  const directRows = friendRows.filter((r) => r.at !== null);

  const filteredRows = useMemo(() => {
    const rows =
      filter === 'trips' ? tripRows : filter === 'communities' ? communityRows : filter === 'direct' ? friendRows : [...tripRows, ...communityRows, ...directRows];
    return [...rows].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  }, [filter, tripRows, communityRows, friendRows, directRows]);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <TopBar />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        onScroll={onTabBarScroll}
        scrollEventThrottle={16}
      >
        <View style={styles.guideCard}>
          <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate('GuideChat')}>
            <View style={styles.guideTopRow}>
              <View style={styles.guideIcon}>
                <Ionicons name="compass" size={iconSize.md} color={colors.textOnPrimary} />
              </View>
              <View style={styles.guideTextWrap}>
                <Text style={styles.guideTitle}>سند</Text>
                <Text style={styles.guideSubtitle} numberOfLines={1}>
                  {lastGuideMessage ? lastGuideMessage.text : 'اسألني عن أفضل الوجهات والأوقات والأماكن'}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
          <View style={styles.guideSuggRow}>
            {GUIDE_SUGGESTIONS.map((s) => (
              <TouchableOpacity key={s} style={styles.guideSuggChip} activeOpacity={0.8} onPress={() => askGuide(s)}>
                <Text style={styles.guideSuggChipText}>{s}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.filterRow}>
          {([
            ['all', 'الكل'],
            ['trips', 'الرحلات'],
            ['communities', 'المجتمعات'],
            ['direct', 'خاص'],
          ] as const).map(([key, label]) => {
            const count = key === 'trips' ? tripRows.length : key === 'communities' ? communityRows.length : key === 'direct' ? directRows.length : 0;
            const active = filter === key;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                activeOpacity={0.85}
                onPress={() => setFilter(key)}
              >
                {count > 0 ? (
                  <View style={styles.filterChipN}>
                    <Text style={styles.filterChipNText}>{count}</Text>
                  </View>
                ) : null}
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {filteredRows.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyText}>
              {filter === 'direct' ? 'أضف أصدقاءك وتقدر تراسلهم من هنا' : 'ابدأ رحلة أو انضم لمجتمع عشان تظهر محادثته هنا'}
            </Text>
            {filter === 'direct' ? (
              <TouchableOpacity
                style={styles.emptyButton}
                activeOpacity={0.85}
                onPress={() => requireAccount('friend', () => navigation.navigate('AddFriend'))}
              >
                <Text style={styles.emptyButtonText}>إضافة صديق</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          filteredRows.map((row) => (
            <TouchableOpacity key={row.key} style={styles.rowCard} activeOpacity={0.85} onPress={row.onPress}>
              <View style={styles.rowAvatarWrap}>
                {row.kind === 'direct' ? (
                  <PersonAvatar avatarUrl={row.avatarUrl} size={48} />
                ) : row.tile ? (
                  <IconTile emoji={row.tile.emoji} color={row.tile.color} size={48} />
                ) : (
                  <>
                    <View style={[styles.rowAvatar, styles.rowAvatar_trip]}>
                      <Ionicons name="briefcase" size={iconSize.md} color={colors.textOnPrimary} />
                    </View>
                    <View style={styles.rowKindBadge}>
                      <Ionicons
                        name="briefcase-outline"
                        size={iconSize.xs}
                        color={colors.primaryInk}
                      />
                    </View>
                  </>
                )}
              </View>
              <View style={styles.rowTextWrap}>
                <Text style={styles.rowTitle} numberOfLines={1}>{row.title}</Text>
                <Text style={[styles.rowSubtitle, row.unread && styles.rowSubtitleUnread]} numberOfLines={1}>{row.subtitle}</Text>
              </View>
              <View style={styles.rowEnd}>
                {row.at ? <Text style={styles.rowTime} numberOfLines={1}>{chatListTime(row.at)}</Text> : null}
                {row.unread ? <View style={styles.unreadDot} accessibilityLabel="رسالة جديدة" /> : null}
              </View>
            </TouchableOpacity>
          ))
        )}

        {pendingRequest ? (
          <TouchableOpacity
            style={styles.pendingBanner}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('CommunityRequest')}
          >
            <Ionicons name="time-outline" size={iconSize.md} color={colors.accentDark} />
            <Text style={styles.pendingBannerText}>
              طلبك لإنشاء مجتمع «{pendingRequest.name}» قيد المراجعة من الإدارة
            </Text>
          </TouchableOpacity>
        ) : null}

        <SectionHeader title="استكشف مجتمعات سفر" />
        <RtlScrollRow contentContainerStyle={styles.discoverRow}>
          {discoverCommunities.map((community) => (
            <TouchableOpacity
              key={community.id}
              style={styles.discoverItem}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('CommunityChat', { communityId: community.id })}
            >
              <IconTile emoji={community.emoji} color={community.color} />
              <Text style={styles.discoverLabel} numberOfLines={2}>
                {community.name}
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.discoverItem}
            activeOpacity={0.85}
            onPress={() => requireAccount('chat', () => navigation.navigate('CommunityRequest'))}
          >
            <View style={[styles.discoverAvatar, styles.addAvatar]}>
              <Ionicons name="add" size={iconSize.lg} color={colors.primaryInk} />
            </View>
            <Text style={styles.discoverLabel} numberOfLines={2}>
              اطلب إنشاء مجتمع
            </Text>
          </TouchableOpacity>
        </RtlScrollRow>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  scrollContent: { paddingBottom: 140 },
  guideCard: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  guideTopRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  guideIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  guideTextWrap: { flex: 1 },
  guideTitle: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  guideSubtitle: { color: colors.textOnPrimary, fontSize: fontSize.base, textAlign: 'right', marginTop: 2 },
  guideSuggRow: { flexDirection: 'row-reverse', gap: spacing.sm, flexWrap: 'wrap' },
  guideSuggChip: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: radius.tag,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  guideSuggChipText: { color: colors.textOnPrimary, fontSize: fontSize.base, fontWeight: '600' },
  filterRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  filterChip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border,
  },
  filterChipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  filterChipText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  filterChipTextActive: { color: colors.primaryInk },
  filterChipN: {
    minWidth: 18,
    minHeight: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipNText: { color: colors.textOnPrimary, fontSize: fontSize.tiny, fontWeight: '700' },
  emptyWrap: { alignItems: 'center' },
  emptyButton: { backgroundColor: colors.primary, borderRadius: radius.button, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, marginBottom: spacing.lg },
  emptyButtonText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  emptyText: {
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  rowCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
  },
  rowAvatarWrap: { width: 48, height: 48, position: 'relative' },
  rowAvatar: {
    width: 48,
    height: 48,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowAvatar_trip: { backgroundColor: colors.accentDark },
  rowKindBadge: {
    position: 'absolute',
    bottom: -3,
    left: -3,
    width: 20,
    height: 20,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextWrap: { flex: 1 },
  rowTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  rowSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: 2 },
  rowSubtitleUnread: { color: colors.text, fontWeight: '700' },
  rowTime: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '600', textAlign: 'left' },
  rowEnd: { minWidth: 62, alignItems: 'flex-start', gap: spacing.xs },
  unreadDot: { width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.primary },
  discoverRow: {
    flexDirection: 'row-reverse',
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
    marginBottom: spacing.xl,
  },
  discoverItem: { alignItems: 'center', width: 84, gap: spacing.xs },
  discoverAvatar: {
    width: 62,
    height: 62,
    borderRadius: radius.card,
    borderWidth: 1,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addAvatar: { borderColor: colors.primary, borderStyle: 'dashed' },
  discoverLabel: { color: colors.text, fontSize: fontSize.small, fontWeight: '600', textAlign: 'center' },
  pendingBanner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.md,
    padding: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
  },
  pendingBannerText: { flex: 1, color: colors.accentDark, fontSize: fontSize.base, fontWeight: '600', textAlign: 'right' },
});
