import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import { HeaderButton } from '../components/BackButton';
import CommunitySuggestion from '../components/chat/CommunitySuggestion';
import PickChatSheet from '../components/chat/PickChatSheet';
import EmptyState from '../components/EmptyState';
import IconTile from '../components/IconTile';
import ListRow from '../components/ListRow';
import OfflineBar from '../components/OfflineBar';
import PersonAvatar from '../components/PersonAvatar';
import PlaceImage from '../components/PlaceImage';
import SectionHeader from '../components/SectionHeader';
import SegmentedTabs from '../components/SegmentedTabs';
import { PersonName } from '../components/TeamBadge';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { isMuted, useChats, type ChatSummary } from '../context/ChatsContext';
import { useContent } from '../context/ContentContext';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import { useTheme } from '../context/ThemeContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useOpenChat } from '../hooks/useSendToChat';
import { Alert } from '../lib/alert';
import { sendAppInvite } from '../lib/appInvite';
import { foldArabic } from '../lib/arabic';
import { countOf, MEMBERS } from '../lib/arabicCount';
import { chatListTime } from '../lib/chatTime';
import type { ChatKind } from '../lib/chats';
import { firstName } from '../lib/firstName';
import { messagePreview } from '../lib/messagePreview';
import { loadMyGuideApplication } from '../lib/tourGuides';
import { findDestinationByName } from '../lib/tripDestination';
import type { MainTabParamList, RootStackParamList } from '../navigation/types';

type Filter = 'all' | 'trips' | 'communities' | 'direct';

const FILTER_KIND: Record<Exclude<Filter, 'all'>, ChatKind> = { trips: 'trip', communities: 'community', direct: 'direct' };
const SUGGESTED = 3;

export default function ChatScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const onTabBarScroll = useTabBarScroll();
  const { profile, session } = useAuth();
  const { trips, friends, communities, communityRequests } = useAppState();
  const { destinations } = useContent();
  const { chats, failed, reload } = useChats();
  const { requireAccount } = useRequireAccount();
  const openChat = useOpenChat();
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Home's المجتمعات button opens this tab on its own filter.
  const wantedFilter = useRoute<RouteProp<MainTabParamList, 'Chat'>>().params?.filter;
  useEffect(() => {
    if (!wantedFilter) return;
    setFilter(wantedFilter);
    navigation.setParams({ filter: undefined } as never);
  }, [wantedFilter, navigation]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  const refresh = async () => {
    setRefreshing(true);
    await reload();
    setRefreshing(false);
  };

  const all = chats ?? [];
  // Friends there was no talk with yet are only in their own list.
  const quiet: ChatSummary[] = friends
    .filter((f) => !all.some((c) => c.kind === 'direct' && c.chatId === f.id))
    .map((f) => ({
      kind: 'direct', chatId: f.id, title: f.name, photo: f.avatarUrl ?? null, personId: f.id, asGuide: false, canWrite: true,
      lastText: null, lastAt: null, lastMine: false, lastName: null, unread: 0, mutedUntil: 0,
    }));
  const typed = foldArabic((query ?? '').trim());
  const rows = (typed || filter === 'direct' ? [...all, ...quiet] : all)
    .filter((c) => (typed ? foldArabic(`${c.title} ${messagePreview(c.lastText ?? '')}`).includes(typed) : filter === 'all' || c.kind === FILTER_KIND[filter]))
    .sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
  // Four names and four numbers don't fit on the narrowest phone.
  const { width } = useWindowDimensions();
  const unreadChats = (kind?: ChatKind) => width < 360 ? undefined : all.filter((c) => c.unread > 0 && !isMuted(c) && (!kind || c.kind === kind)).length;

  const tripCities = trips.map((t) => findDestinationByName(destinations, t.destination)?.id);
  const suggested = communities
    .filter((c) => !c.joined)
    .sort((a, b) => Number(tripCities.includes(b.destinationId ?? '')) - Number(tripCities.includes(a.destinationId ?? '')) || b.memberCount - a.memberCount);
  const pendingRequest = communityRequests.find((r) => r.status === 'pending');

  const waiting = !!session && chats === null;
  const isNew = !waiting && all.length === 0;

  const openRow = async (chat: ChatSummary) => {
    if (chat.kind !== 'guide') {
      openChat({ kind: chat.kind, id: chat.chatId });
      return;
    }
    try {
      // A guide writes under their listing, which the list doesn't carry for them.
      const guideId = chat.asGuide ? (await loadMyGuideApplication(profile?.id ?? ''))?.id : chat.personId;
      if (!guideId) throw new Error('no guide');
      navigation.navigate('TourGuideChat', { conversationId: chat.chatId, guideId, guideName: chat.title, asGuide: chat.asGuide });
    } catch {
      Alert.alert('ما قدرنا نفتحها', 'تأكد من الاتصال وحاول مرة ثانية.');
    }
  };

  const lastLine = (chat: ChatSummary): string => {
    if (chat.lastText === null) {
      if (chat.kind === 'direct') return 'ابدأ المحادثة';
      if (chat.kind === 'community') return communities.find((c) => c.id === chat.chatId)?.tagline ?? '';
      const others = (trips.find((t) => t.id === chat.chatId)?.memberIds.length ?? 1) - 1;
      return others > 0 ? `مع ${countOf(others, MEMBERS)}` : 'محد انضم للحين. أرسل رابطها';
    }
    const text = messagePreview(chat.lastText);
    if (chat.lastMine) return `أنت: ${text}`;
    return chat.lastName && (chat.kind === 'trip' || chat.kind === 'community') ? `${firstName(chat.lastName)}: ${text}` : text;
  };

  const picture = (chat: ChatSummary) => {
    if (chat.kind === 'trip') {
      const trip = trips.find((t) => t.id === chat.chatId);
      return <PlaceImage source={trip?.coverImage ?? { uri: chat.photo ?? '' }} style={styles.cover} />;
    }
    if (chat.kind === 'community') {
      const community = communities.find((c) => c.id === chat.chatId);
      return <IconTile emoji={community?.emoji ?? '💬'} color={community?.color} size={48} />;
    }
    return <PersonAvatar avatarUrl={chat.photo} name={chat.title} size={48} />;
  };

  const tagOf = (chat: ChatSummary) =>
    chat.kind === 'trip' ? 'رحلة' : chat.kind === 'community' ? 'مجتمع' : chat.kind === 'guide' ? (chat.asGuide ? 'مسافر' : 'مرشد') : null;

  const renderRow = (chat: ChatSummary) => {
    const tag = filter === 'all' || typed || chat.kind === 'guide' ? tagOf(chat) : null;
    const line = lastLine(chat);
    return (
      <TouchableOpacity
        key={`${chat.kind}-${chat.chatId}`}
        style={styles.row}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={[chat.title, tag, line, chat.unread > 0 ? `غير مقروء ${chat.unread}` : null, isMuted(chat) ? 'مكتومة' : null].filter(Boolean).join('، ')}
        onPress={() => openRow(chat)}
      >
        {picture(chat)}
        <View style={styles.rowText}>
          <View style={styles.titleLine}>
            <PersonName userId={chat.kind === 'direct' ? chat.chatId : undefined} style={styles.title} numberOfLines={1}>{chat.title}</PersonName>
            {tag ? (
              <View style={styles.tag}>
                <Text style={styles.tagText} maxFontSizeMultiplier={1.3}>{tag}</Text>
              </View>
            ) : null}
            {isMuted(chat) ? <Ionicons name="notifications-off-outline" size={iconSize.xs} color={colors.textMuted} /> : null}
          </View>
          <Text style={[styles.last, chat.unread > 0 && styles.lastUnread]} numberOfLines={1}>{line}</Text>
        </View>
        <View style={styles.rowEnd}>
          {chat.lastAt ? <Text style={[styles.time, chat.unread > 0 && !isMuted(chat) && styles.timeUnread]} numberOfLines={1}>{chatListTime(chat.lastAt)}</Text> : null}
          {chat.unread > 0 ? (
            <View style={[styles.count, isMuted(chat) && styles.countMuted]}>
              <Text style={[styles.countText, isMuted(chat) && styles.countTextMuted]} maxFontSizeMultiplier={1.3}>{chat.unread > 99 ? '99+' : chat.unread}</Text>
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
    );
  };

  const suggestions = (list: typeof suggested) =>
    list.map((community, i) => <CommunitySuggestion key={community.id} community={community} showLast={i < 5} />);

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header">المحادثة</Text>
        {all.length > 0 ? (
          <HeaderButton
            icon={query === null ? 'search' : 'close'}
            label={query === null ? 'بحث في المحادثات' : 'إغلاق البحث'}
            onPress={() => setQuery(query === null ? '' : null)}
          />
        ) : null}
        <HeaderButton
          icon="create-outline"
          label="محادثة جديدة"
          color={colors.textOnPrimary}
          style={styles.newChat}
          onPress={() => requireAccount('chat', () => setPicking(true))}
        />
      </View>
      <OfflineBar />
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scrollContent}
        onScroll={onTabBarScroll}
        scrollEventThrottle={16}
        refreshControl={profile ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primaryInk} /> : undefined}
      >
        {query !== null ? (
          <TextInput
            style={styles.search}
            autoFocus
            placeholder="اسم أو كلمة من آخر رسالة"
            placeholderTextColor={colors.textFaint}
            value={query}
            onChangeText={setQuery}
            textAlign="right"
          />
        ) : (
          <TouchableOpacity style={styles.guide} activeOpacity={0.85} accessibilityRole="button" onPress={() => navigation.navigate('GuideChat')}>
            <View style={styles.guideIcon}>
              <Ionicons name="compass" size={iconSize.md} color={colors.textOnPrimary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.guideTitle}>سند</Text>
              <Text style={styles.guideText} numberOfLines={1}>وين ودك تروح؟ أضبطها لك</Text>
            </View>
            <Ionicons name="chevron-back" size={iconSize.md} color={colors.textOnPrimary} />
          </TouchableOpacity>
        )}

        {!typed && !isNew ? (
          <View style={styles.tabs}>
            <SegmentedTabs
              tabs={[
                { key: 'all', label: 'الكل', count: unreadChats() },
                { key: 'trips', label: 'رحلات', count: unreadChats('trip') },
                { key: 'communities', label: 'مجتمعات', count: unreadChats('community') },
                { key: 'direct', label: 'أصدقاء', count: unreadChats('direct') },
              ]}
              value={filter}
              onChange={setFilter}
            />
          </View>
        ) : null}

        {waiting && failed ? (
          <EmptyState
            icon="cloud-offline-outline"
            title="ما قدرنا نحمّلها"
            subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
            actionLabel="إعادة المحاولة"
            onAction={reload}
          />
        ) : waiting ? (
          <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
        ) : isNew ? (
          <>
            <SectionHeader title="ابدأ أول محادثة" />
            <View style={styles.starts}>
              <ListRow
                icon="logo-whatsapp"
                label="ادعُ ربعك"
                subtitle="أرسل رابطك بالواتساب، ويطلعون لك هنا"
                onPress={() => requireAccount('friend', () => void sendAppInvite(profile?.username ?? '', 'friends'))}
              />
              <View style={styles.startsLine} />
              <ListRow
                icon="briefcase-outline"
                label="سوّ رحلة"
                subtitle="ولها محادثة لحالها فيها الجدول والتصويت"
                onPress={() => navigation.navigate('CreateTrip')}
              />
            </View>
          </>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>
              {typed
                ? 'ما لقينا محادثة بهالاسم'
                : filter === 'direct'
                  ? 'أضف أصدقاءك وتقدر تراسلهم من هنا'
                  : filter === 'trips'
                    ? 'سوّ رحلة وتطلع محادثتها هنا'
                    : 'انضم لمجتمع وتطلع محادثته هنا'}
            </Text>
            {!typed && filter !== 'communities' ? (
              <TouchableOpacity
                style={styles.emptyButton}
                activeOpacity={0.85}
                accessibilityRole="button"
                onPress={() => navigation.navigate(filter === 'direct' ? 'AddFriend' : 'CreateTrip')}
              >
                <Text style={styles.emptyButtonText}>{filter === 'direct' ? 'إضافة صديق' : 'سوّ رحلة'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          rows.map(renderRow)
        )}

        {!typed && (isNew || filter === 'all' || filter === 'communities') && !(waiting && !failed) ? (
          <View style={styles.suggested}>
            {pendingRequest ? (
              <TouchableOpacity style={styles.pending} activeOpacity={0.85} accessibilityRole="button" onPress={() => navigation.navigate('CommunityRequest')}>
                <Ionicons name="time-outline" size={iconSize.md} color={colors.accentDark} />
                <Text style={styles.pendingText}>طلبك لمجتمع «{pendingRequest.name}» قيد المراجعة</Text>
              </TouchableOpacity>
            ) : null}
            {suggested.length > 0 ? (
              <SectionHeader
                title="مجتمعات تناسبك"
                actionLabel={filter !== 'communities' && !isNew && suggested.length > SUGGESTED ? 'عرض الكل' : undefined}
                onActionPress={() => setFilter('communities')}
              />
            ) : null}
            {suggestions(filter === 'communities' || isNew ? suggested : suggested.slice(0, SUGGESTED))}
            {filter === 'communities' || isNew ? (
              <ListRow icon="add-circle-outline" label="اطلب مجتمع جديد" onPress={() => requireAccount('chat', () => navigation.navigate('CommunityRequest'))} />
            ) : null}
          </View>
        ) : null}
      </ScrollView>
      {picking ? (
        <PickChatSheet
          title="محادثة جديدة"
          onClose={() => setPicking(false)}
          onPick={(chat) => {
            setPicking(false);
            openChat(chat);
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  headerTitle: { flex: 1, color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  newChat: { backgroundColor: colors.primary, borderColor: colors.primary },
  scrollContent: { paddingBottom: 140 },
  search: {
    minHeight: 48,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: fontSize.bodyLg,
  },
  guide: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  guideIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  guideTitle: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  guideText: { color: colors.textOnPrimary, fontSize: fontSize.base, textAlign: 'right' },
  tabs: { paddingHorizontal: spacing.lg, marginBottom: spacing.sm },
  loading: { marginTop: spacing.xxl },
  row: {
    minHeight: 72,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cover: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  rowText: { flex: 1, gap: 2 },
  titleLine: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  title: { flexShrink: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  tag: { borderRadius: radius.sm, paddingHorizontal: spacing.sm, backgroundColor: colors.surfaceAlt },
  tagText: { color: colors.textMuted, fontSize: fontSize.tiny, fontWeight: '600' },
  last: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  lastUnread: { color: colors.text, fontWeight: '600' },
  rowEnd: { alignSelf: 'flex-start', alignItems: 'flex-start', gap: spacing.xs },
  time: { color: colors.textMuted, fontSize: fontSize.small },
  timeUnread: { color: colors.primaryInk, fontWeight: '700' },
  count: { minWidth: 22, minHeight: 22, paddingHorizontal: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  countMuted: { backgroundColor: colors.border },
  countTextMuted: { color: colors.text },
  countText: { color: colors.textOnPrimary, fontSize: fontSize.small, fontWeight: '700' },
  starts: { marginHorizontal: spacing.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  startsLine: { height: 1, backgroundColor: colors.border },
  empty: { alignItems: 'center', gap: spacing.md, padding: spacing.xl },
  emptyText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center' },
  emptyButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xl, borderRadius: radius.button, backgroundColor: colors.primary },
  emptyButtonText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  suggested: { marginTop: spacing.xl },
  pending: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
  },
  pendingText: { flex: 1, color: colors.accentDark, fontSize: fontSize.base, fontWeight: '600', textAlign: 'right' },
});
