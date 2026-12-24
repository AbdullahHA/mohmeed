import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AppState as DeviceState,
  Pressable,
  SafeAreaView,
  View,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import { PersonName } from '../components/TeamBadge';
import BackButton, { HeaderButton } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { uniqueTopic } from '../lib/realtimeTopic';
import { Alert } from '../lib/alert';
import PersonAvatar from '../components/PersonAvatar';
import EmptyState from '../components/EmptyState';
import ReportSheet from '../components/ReportSheet';
import AddToTripSheet from '../components/AddToTripSheet';
import AddedToast from '../components/AddedToast';
import { parseLocationShareMessage } from '../lib/locationShare';
import { parsePlaceShareMessage } from '../lib/placeShare';
import { messagePreview } from '../lib/messagePreview';
import { chatDay, clockTime } from '../lib/chatTime';
import { setOpenChat } from '../lib/openChat';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import type { DirectMessage, Trip, ItinerarySlot } from '../types';
import type { RootStackParamList } from '../navigation/types';
import PlaceImage from '../components/PlaceImage';
import SendIcon from '../components/SendIcon';

type Route = RouteProp<RootStackParamList, 'FriendChat'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const PAGE_SIZE = 50;
const REPORTED_TEXT_LIMIT = 200;
// The length user_reports.reason accepts.
const REPORT_LIMIT = 500;
const SAME_TIME_MS = 5 * 60 * 1000;

function mapRow(row: any): DirectMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    recipientId: row.recipient_id,
    text: row.text,
    at: new Date(row.created_at).getTime(),
  };
}

function mergeMessages(current: DirectMessage[], incoming: DirectMessage[]): DirectMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => b.at - a.at);
}

export default function FriendChatScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    friends,
    friendsLoading,
    trips,
    addItineraryItem,
    removeItineraryItem,
    notifications,
    markNotificationRead,
    loadNotifications,
    blockUser,
    reportUser,
  } = useAppState();
  const { profile } = useAuth();
  const { allPlaces } = useContent();
  const { requireAccount } = useRequireAccount();
  // Newest first, the order the inverted list wants.
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [reporting, setReporting] = useState<{ messageText?: string } | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [sharePickerPlaceId, setSharePickerPlaceId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tripId: string; tripTitle: string; itemId: string } | null>(null);
  const meId = profile?.id;
  const friendId = route.params.friendId;
  const isFocused = useIsFocused();

  const friend = friends.find((f) => f.id === friendId);
  const sharePickerPlace = sharePickerPlaceId ? allPlaces.find((p) => p.id === sharePickerPlaceId) ?? null : null;

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleAddSharedPlace = async (
    trip: Trip,
    day: string | null,
    slot: ItinerarySlot | null,
    _notifyGroup: boolean
  ) => {
    if (!sharePickerPlace) return;
    const WEEKDAY = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    const dayLabel = day ? WEEKDAY[new Date(day + 'T00:00:00').getDay()] : 'غير محدد';
    const created = await addItineraryItem(trip.id, {
      day: dayLabel,
      time: slot ?? '—',
      title: sharePickerPlace.name,
      itemDate: day,
      slot,
      placeId: sharePickerPlace.id,
      kind: 'place',
    });
    setSharePickerPlaceId(null);
    if (!created) {
      Alert.alert('تعذّر الإضافة للجدول', 'حاول مرة ثانية.');
      return;
    }
    setToast({ tripId: trip.id, tripTitle: trip.title, itemId: created.id });
  };

  const fetchPage = useCallback(
    (before?: number) => {
      let query = supabase
        .from('direct_messages')
        .select('*')
        .or(
          `and(sender_id.eq.${meId},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${meId})`
        );
      // One millisecond over, because `at` drops the microseconds; the merge
      // removes the message that comes back twice.
      if (before) query = query.lt('created_at', new Date(before + 1).toISOString());
      return query.order('created_at', { ascending: false }).limit(PAGE_SIZE);
    },
    [meId, friendId]
  );

  const loadLatest = useCallback(async () => {
    const { data, error } = await fetchPage();
    setLoading(false);
    if (error || !data) {
      setLoadFailed(true);
      return;
    }
    setLoadFailed(false);
    const latest = data.map(mapRow);
    setMessages((prev) => {
      const connected = prev.length > 0 && latest.some((m) => prev.some((p) => p.id === m.id));
      if (connected) return mergeMessages(prev, latest);
      // First load, or so much arrived meanwhile that keeping the old ones
      // would leave a gap in the middle.
      setHasOlder(latest.length === PAGE_SIZE);
      return latest;
    });
  }, [fetchPage]);

  const loadOlder = async () => {
    const oldest = messages[messages.length - 1];
    if (!hasOlder || loadingOlder || !oldest) return;
    setLoadingOlder(true);
    const { data, error } = await fetchPage(oldest.at);
    setLoadingOlder(false);
    if (error || !data) return;
    setHasOlder(data.length === PAGE_SIZE);
    setMessages((prev) => mergeMessages(prev, data.map(mapRow)));
  };

  // Messages sent while the phone was locked or another screen was open don't
  // reach the live channel, so catch up on every return.
  useFocusEffect(
    useCallback(() => {
      if (!meId) return;
      setOpenChat(friendId);
      loadLatest();
      const sub = DeviceState.addEventListener('change', (state) => {
        setOpenChat(state === 'active' ? friendId : null);
        if (state === 'active') {
          loadLatest();
          loadNotifications();
        }
      });
      return () => {
        setOpenChat(null);
        sub.remove();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [meId, friendId, loadLatest])
  );

  useEffect(() => {
    if (!meId) return;
    // A new name each time: reopening one that is still closing would reuse the
    // old channel, which then stops listening.
    const channel = supabase
      .channel(uniqueTopic(`dm-${meId}-${friendId}`))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: `recipient_id=eq.${meId}` },
        (payload) => {
          const row = mapRow(payload.new);
          if (row.senderId === friendId) setMessages((prev) => mergeMessages(prev, [row]));
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [meId, friendId]);

  // The server sends one notification per sender until it is read, so having
  // the chat open has to count as reading it.
  useEffect(() => {
    if (!isFocused) return;
    notifications.forEach((n) => {
      if (n.type === 'direct_message' && !n.read && n.data?.senderId === friendId) markNotificationRead(n.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications, isFocused, friendId]);

  const send = async () => {
    const text = input.trim();
    if (!text || !meId || sending) return;
    setInput('');
    setSending(true);
    const { data, error } = await supabase
      .from('direct_messages')
      .insert({ sender_id: meId, recipient_id: friendId, text })
      .select()
      .single();
    setSending(false);
    if (!error && data) {
      setMessages((prev) => mergeMessages(prev, [mapRow(data)]));
      maybeRequestPushPermission(meId, `انرسلت رسالتك. فعّل الإشعارات عشان يوصلك رد ${friend?.name ?? 'صديقك'}.`);
    } else {
      setInput(text);
      Alert.alert(
        'تعذّر إرسال الرسالة',
        // 42501: row-level security refused it (no longer friends, or a block).
        error?.code === '42501' ? 'ما تقدر تراسل هذا الحساب حاليًا.' : 'حاول مرة ثانية.'
      );
    }
  };

  const openMessageMenu = (message: DirectMessage) => {
    const isCode = Boolean(parsePlaceShareMessage(message.text) || parseLocationShareMessage(message.text));
    const mine = message.senderId === meId;
    if (isCode && mine) return;
    Alert.alert('الرسالة', undefined, [
      ...(isCode
        ? []
        : [
            {
              text: 'نسخ',
              onPress: () => {
                Clipboard.setStringAsync(message.text).catch(() => Alert.alert('ما قدرنا ننسخ الرسالة', 'حاول مرة ثانية.'));
              },
            },
          ]),
      ...(mine
        ? []
        : [
            {
              text: 'إبلاغ',
              style: 'destructive' as const,
              onPress: () => setReporting({ messageText: messagePreview(message.text) }),
            },
          ]),
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };

  const submitReport = async (reason: string) => {
    const messageText = reporting?.messageText?.slice(0, REPORTED_TEXT_LIMIT);
    setReporting(null);
    const full = messageText ? `رسالة خاصة «${messageText}»: ${reason}` : `محادثة خاصة: ${reason}`;
    const { error } = await reportUser(friendId, full.slice(0, REPORT_LIMIT));
    Alert.alert(error ? 'صار خطأ' : 'تم الإرسال', error ?? 'وصل بلاغك، وبنراجعه خلال 24 ساعة.');
  };

  if (!friend) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={[styles.header, styles.headerBare]}>
          <BackButton onPress={() => navigation.goBack()} />
        </View>
        {friendsLoading ? (
          <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
        ) : (
          <EmptyState
            icon="chatbubble-outline"
            title="المحادثة غير متاحة"
            subtitle="تقدر تراسل أصدقاءك بس. أرسل له طلب صداقة من ملفه."
            actionLabel="افتح ملفه"
            onAction={() => navigation.navigate('UserProfile', { userId: friendId })}
          />
        )}
      </SafeAreaView>
    );
  }

  const openOptions = () => {
    Alert.alert(friend.name, undefined, [
      { text: 'إبلاغ', onPress: () => setReporting({}) },
      {
        text: 'حظر',
        style: 'destructive',
        onPress: () =>
          Alert.alert(`حظر ${friend.name}؟`, 'بينحذف من أصدقائك، وما بيقدر يضيفك أو يراسلك.', [
            { text: 'إلغاء', style: 'cancel' },
            {
              text: 'حظر',
              style: 'destructive',
              onPress: async () => {
                const { error } = await blockUser(friendId);
                if (error) Alert.alert('صار خطأ', error);
                else navigation.goBack();
              },
            },
          ]),
      },
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };

  const renderMessage = (item: DirectMessage) => {
    const mine = item.senderId === meId;
    const placeShare = parsePlaceShareMessage(item.text);
    if (placeShare) {
      const sharedPlace = allPlaces.find((p) => p.id === placeShare.placeId);
      if (!sharedPlace) {
        return (
          <View style={[styles.bubble, mine ? styles.bubbleMe : styles.bubbleOther]}>
            <Text style={[styles.bubbleText, mine && styles.bubbleTextMe]}>
              شارك مكانًا
            </Text>
          </View>
        );
      }
      return (
        <View
          style={[styles.placeCard, mine ? styles.bubbleMe : styles.bubbleOther]}
        >
          <TouchableOpacity
            activeOpacity={0.85}
            style={styles.placeCardTouchable}
            onLongPress={() => openMessageMenu(item)}
            onPress={() => navigation.navigate('PlaceDetail', { placeId: sharedPlace.id })}
          >
            <PlaceImage source={sharedPlace.image} placeType={sharedPlace.type} style={styles.placeCardImage} />
            <View style={styles.placeCardTextWrap}>
              <Text
                style={[styles.placeCardTitle, mine && styles.bubbleTextMe]}
                numberOfLines={1}
              >
                {sharedPlace.name}
              </Text>
              {sharedPlace.rating > 0 ? (
                <View style={styles.placeCardRateRow}>
                  <Ionicons name="star" size={iconSize.xs} color={mine ? '#fff' : colors.accentDark} />
                  <Text style={[styles.placeCardRateText, mine && styles.bubbleTextMe]}>
                    {sharedPlace.rating.toFixed(1)}
                  </Text>
                </View>
              ) : null}
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.placeCardAddButton}
            activeOpacity={0.85}
            onPress={() =>
              requireAccount('trip', () => {
                if (trips.length === 0) {
                  navigation.navigate('CreateTrip');
                  return;
                }
                setSharePickerPlaceId(sharedPlace.id);
              })
            }
          >
            <Ionicons name="add-circle-outline" size={iconSize.sm} color={colors.primaryInk} />
            <Text style={styles.placeCardAddText}>أضف لجدولي</Text>
          </TouchableOpacity>
        </View>
      );
    }
    const share = parseLocationShareMessage(item.text);
    if (share) {
      const expired = Date.now() >= share.expiresAtMs;
      return (
        <TouchableOpacity
          style={[styles.shareBubble, mine ? styles.bubbleMe : styles.bubbleOther]}
          activeOpacity={0.85}
          onLongPress={() => openMessageMenu(item)}
          onPress={() =>
            !expired &&
            navigation.navigate('LocationView', {
              channel: share.channel,
              friendId,
              expiresAtMs: share.expiresAtMs,
            })
          }
        >
          <Ionicons name="location" size={iconSize.sm} color={mine ? colors.textOnPrimary : colors.primaryInk} />
          <Text style={[styles.bubbleText, mine && styles.bubbleTextMe]}>
            {expired ? 'انتهت مشاركة الموقع' : mine ? 'تشارك موقعك' : 'شارك موقعه معك. اضغط للتتبع'}
          </Text>
        </TouchableOpacity>
      );
    }
    return (
      <Pressable
        style={[styles.bubble, mine ? styles.bubbleMe : styles.bubbleOther]}
        accessibilityHint="اضغط مطوّل للخيارات"
        onLongPress={() => openMessageMenu(item)}
      >
        <Text style={[styles.bubbleText, mine && styles.bubbleTextMe]}>{item.text}</Text>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <TouchableOpacity
          style={styles.headerPerson}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`ملف ${friend.name}`}
          onPress={() => navigation.navigate('UserProfile', { userId: friendId })}
        >
          <PersonAvatar avatarUrl={friend.avatarUrl} size={40} />
          <View style={styles.headerTextWrap}>
            <PersonName userId={friendId} style={styles.headerTitle} numberOfLines={1}>{friend.name}</PersonName>
            <Text style={styles.headerSubtitle} numberOfLines={1}>@{friend.username}</Text>
          </View>
        </TouchableOpacity>
        <HeaderButton icon="location-outline" label="مشاركة الموقع" onPress={() => navigation.navigate('LocationShare', { friendId })} />
        <HeaderButton icon="ellipsis-horizontal" label="خيارات المحادثة" onPress={openOptions} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? (
          <View style={styles.flex}>
            <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
          </View>
        ) : loadFailed && messages.length === 0 ? (
          <View style={styles.flex}>
            <EmptyState
              icon="cloud-offline-outline"
              title="ما قدرنا نحمّل المحادثة"
              subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
              actionLabel="إعادة المحاولة"
              onAction={() => {
                setLoading(true);
                loadLatest();
              }}
            />
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.flex}>
            <Text style={styles.emptyText}>ابدأ المحادثة مع {friend.name}</Text>
          </View>
        ) : (
          <FlatList
            keyboardShouldPersistTaps="handled"
            style={styles.flex}
            data={messages}
            keyExtractor={(item) => item.id}
            inverted
            contentContainerStyle={styles.list}
            onEndReached={loadOlder}
            onEndReachedThreshold={0.5}
            ListFooterComponent={loadingOlder ? <ActivityIndicator color={colors.primaryInk} /> : undefined}
            renderItem={({ item, index }) => {
              const mine = item.senderId === meId;
              const older = messages[index + 1];
              const newer = messages[index - 1];
              // One time under a run of messages sent together.
              const showTime = !newer || newer.senderId !== item.senderId || newer.at - item.at > SAME_TIME_MS;
              const startsDay = older ? chatDay(older.at) !== chatDay(item.at) : !hasOlder;
              return (
                <View>
                  {startsDay ? <Text style={styles.dayLabel}>{chatDay(item.at)}</Text> : null}
                  {renderMessage(item)}
                  {showTime ? (
                    <Text style={[styles.time, mine ? styles.timeMe : styles.timeOther]}>{clockTime(item.at)}</Text>
                  ) : null}
                </View>
              );
            }}
          />
        )}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="اكتب رسالتك..."
            placeholderTextColor={colors.textFaint}
            value={input}
            onChangeText={setInput}
            textAlign="right"
            multiline
          />
          <TouchableOpacity
            style={[styles.sendButton, (!input.trim() || sending) && styles.sendButtonOff]}
            onPress={send}
            activeOpacity={0.8}
            disabled={!input.trim() || sending}
            accessibilityLabel="إرسال" hitSlop={8}>
            <SendIcon color={colors.textOnPrimary} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <ReportSheet
        visible={!!reporting}
        title={reporting?.messageText ? 'إبلاغ عن الرسالة (بيوصل نصها للإدارة)' : `إبلاغ عن ${friend.name}`}
        onClose={() => setReporting(null)}
        onSubmit={submitReport}
      />

      <AddToTripSheet
        visible={!!sharePickerPlace}
        placeName={sharePickerPlace?.name ?? ''}
        isRestaurant={sharePickerPlace?.type === 'food' || sharePickerPlace?.type === 'cafe'}
        trips={trips}
        onClose={() => setSharePickerPlaceId(null)}
        onAdd={handleAddSharedPlace}
        onNewTrip={() => {
          setSharePickerPlaceId(null);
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
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  loading: { marginTop: spacing.xxl },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerBare: { justifyContent: 'flex-start' },
  headerPerson: { flex: 1, minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  headerTextWrap: { flex: 1, alignItems: 'flex-end' },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  headerSubtitle: { color: colors.textMuted, fontSize: fontSize.small, marginTop: 2 },
  list: { padding: spacing.lg, gap: spacing.sm },
  dayLabel: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600', textAlign: 'center', marginVertical: spacing.md },
  time: { color: colors.textMuted, fontSize: fontSize.tiny, marginTop: 2, marginHorizontal: spacing.xs },
  timeMe: { textAlign: 'right' },
  timeOther: { textAlign: 'left' },
  emptyText: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xl },
  bubble: { maxWidth: '80%', padding: spacing.md, borderRadius: radius.md },
  shareBubble: {
    maxWidth: '80%',
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  bubbleOther: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start' },
  bubbleMe: { backgroundColor: colors.primary, alignSelf: 'flex-end' },
  bubbleText: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 20 },
  bubbleTextMe: { color: colors.textOnPrimary },
  placeCard: { maxWidth: '75%', borderRadius: radius.md, overflow: 'hidden', padding: spacing.sm, gap: spacing.sm },
  placeCardTouchable: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  placeCardImage: { width: 48, height: 48, borderRadius: radius.sm },
  placeCardTextWrap: { flex: 1 },
  placeCardTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  placeCardRateRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 3, marginTop: 2 },
  placeCardRateText: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
  placeCardAddButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.background,
    borderRadius: radius.tag,
    paddingVertical: spacing.xs,
  },
  placeCardAddText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
  inputRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: fontSize.bodyLg,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonOff: { opacity: 0.5 },
});
