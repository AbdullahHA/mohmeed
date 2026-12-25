import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState as DeviceState,
  SafeAreaView,
  View,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
} from 'react-native';
import Text from '../components/Text';
import { PersonName } from '../components/TeamBadge';
import BackButton, { HeaderButton } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { mergeLatest, mergeMessages } from '../lib/chatMessages';
import { supabase } from '../lib/supabase';
import { uniqueTopic } from '../lib/realtimeTopic';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import LogExpenseSheet from '../components/LogExpenseSheet';
import CreatePollSheet from '../components/CreatePollSheet';
import PollMessageCard from '../components/PollMessageCard';
import { BUDGET_CATEGORY_LABELS, type BudgetCategory, type ItinerarySlot, type TripMessage } from '../types';
import type { RootStackParamList } from '../navigation/types';
import { formatIsoDate } from '../components/DayPicker';
import { formatAmount, tripCurrency } from '../lib/tripExpenses';
import {
  encodeImageMessage,
  encodePollMessage,
  parseImageMessage,
  parsePollMessage,
  pickAndUploadChatImage,
  signChatImagePaths,
} from '../lib/tripChatMedia';
import { countOf, DAYS, MEMBERS } from '../lib/arabicCount';
import SendIcon from '../components/SendIcon';
import { TripNotFound } from '../components/NotFound';
import ReportButton from '../components/ReportButton';
import { useContentReport } from '../hooks/useContentReport';
import { messagePreview } from '../lib/messagePreview';
import { chatDay, clockTime } from '../lib/chatTime';
import { setOpenChat } from '../lib/openChat';

type Route = RouteProp<RootStackParamList, 'GroupChat'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const WEEKDAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function daysUntil(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.ceil((parsed.getTime() - Date.now()) / 86400000);
}

const PAGE_SIZE = 50;

function mapRow(row: any): TripMessage {
  return {
    id: row.id,
    tripId: row.trip_id,
    fromId: row.from_id,
    text: row.text,
    at: new Date(row.at).getTime(),
  };
}

export default function GroupChatScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, addBudgetItem, markTripRead, loadNotifications, notifications, tripUnread } = useAppState();
  const isFocused = useIsFocused();
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const meId = profile?.id;
  const tripId = route.params.tripId;

  const trip = trips.find((t) => t.id === tripId);
  const currency = tripCurrency(trip, phoneCurrency);
  const [messages, setMessages] = useState<TripMessage[]>([]);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [expenseSheetVisible, setExpenseSheetVisible] = useState(false);
  const [pollSheetVisible, setPollSheetVisible] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const report = useContentReport();
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const loadingOlder = useRef(false);

  const page = useCallback(
    (before?: number) => {
      let query = supabase.from('trip_messages').select('*').eq('trip_id', tripId);
      if (before) query = query.lt('at', new Date(before).toISOString());
      return query.order('at', { ascending: false }).limit(PAGE_SIZE);
    },
    [tripId]
  );

  const loadLatest = useCallback(async () => {
    const { data, error } = await page();
    setLoading(false);
    setFailed(!!error);
    if (!data) return;
    setMessages((prev) => mergeLatest(prev, data.map(mapRow), PAGE_SIZE));
    setHasOlder((prev) => prev || data.length === PAGE_SIZE);
  }, [page]);

  const loadOlder = async () => {
    if (!hasOlder || loadingOlder.current || messages.length === 0) return;
    loadingOlder.current = true;
    const { data } = await page(messages[messages.length - 1].at);
    loadingOlder.current = false;
    if (!data) return;
    setHasOlder(data.length === PAGE_SIZE);
    setMessages((prev) => mergeMessages(prev, data.map(mapRow)));
  };

  // Messages sent while the phone was locked never reach the live channel, so
  // catch up on every return.
  useFocusEffect(
    useCallback(() => {
      setOpenChat(tripId);
      loadLatest();
      const sub = DeviceState.addEventListener('change', (state) => {
        setOpenChat(state === 'active' ? tripId : null);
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
    }, [tripId, loadLatest])
  );

  // Having the chat open counts as reading it. The alert for a message can
  // arrive after the message itself, so an unread one counts again.
  const newestId = messages[0]?.id;
  const stillUnread =
    (tripUnread[tripId] ?? 0) > 0 ||
    notifications.some((n) => n.type === 'trip_message' && !n.read && n.data?.tripId === tripId);
  useEffect(() => {
    if (isFocused && !loading) markTripRead(tripId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, loading, newestId, tripId, stillUnread]);

  useEffect(() => {
    const channel = supabase
      .channel(uniqueTopic(`trip-chat-${tripId}`))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'trip_messages', filter: `trip_id=eq.${tripId}` },
        (payload) => setMessages((prev) => mergeMessages(prev, [mapRow(payload.new)]))
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [tripId]);

  // Someone who left the trip still has messages here, so go by who wrote them.
  const nameIds = [...new Set([...(trip?.memberIds ?? []), ...messages.map((m) => m.fromId)])].filter((id) => !(id in memberNames));
  useEffect(() => {
    if (nameIds.length === 0) return;
    let cancelled = false;
    supabase.from('profiles').select('id,name').in('id', nameIds).then(({ data }) => {
      if (cancelled || !data) return;
      setMemberNames((prev) => ({ ...prev, ...Object.fromEntries(data.map((p: any) => [p.id, p.name])) }));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nameIds.join(',')]);

  useEffect(() => {
    const paths = messages
      .map((m) => parseImageMessage(m.text)?.path)
      .filter((p): p is string => !!p && !imageUrls[p]);
    if (paths.length === 0) return;
    let cancelled = false;
    signChatImagePaths(paths).then((map) => {
      if (!cancelled) setImageUrls((prev) => ({ ...prev, ...map }));
    });
    return () => {
      cancelled = true;
    };
  }, [messages]);

  if (!trip) {
    return <TripNotFound />;
  }

  const senderName = (fromId: string) => (fromId === meId ? 'أنت' : memberNames[fromId] ?? 'عضو');

  const otherMemberNames = trip.memberIds
    .filter((id) => id !== meId)
    .map((id) => memberNames[id])
    .filter((name): name is string => !!name)
    .slice(0, 2);
  const countdown = daysUntil(trip.startDate);
  const headerSubtitle = [
    ['أنت', ...otherMemberNames].join('، '),
    countdown !== null ? (countdown > 0 ? `بعد ${countOf(countdown, DAYS)}` : countdown === 0 ? 'تبدأ اليوم' : null) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const SLOT_ORDER: ItinerarySlot[] = ['breakfast', 'morning', 'lunch', 'afternoon', 'dinner', 'evening'];
  const todayIso = formatIsoDate(new Date());
  const pinnedDayIso =
    trip.itinerary.some((i) => i.itemDate === todayIso)
      ? todayIso
      : trip.itinerary
          .map((i) => i.itemDate)
          .filter((d): d is string => !!d && d >= todayIso)
          .sort()[0] ?? null;
  const pinnedDayItems = pinnedDayIso
    ? trip.itinerary
        .filter((i) => i.itemDate === pinnedDayIso)
        .sort((a, b) => {
          const sa = a.slot ? SLOT_ORDER.indexOf(a.slot) : 99;
          const sb = b.slot ? SLOT_ORDER.indexOf(b.slot) : 99;
          return sa - sb;
        })
    : [];
  const pinnedDayLabel = pinnedDayIso ? WEEKDAY_AR[new Date(`${pinnedDayIso}T00:00:00`).getDay()] : null;

  const send = async () => {
    const text = input.trim();
    if (!text || !meId || sending) return;
    setInput('');
    setSending(true);
    const { data, error } = await supabase
      .from('trip_messages')
      .insert({ trip_id: tripId, from_id: meId, text })
      .select()
      .single();
    setSending(false);
    if (!error && data) {
      setMessages((prev) => mergeMessages(prev, [mapRow(data)]));
    } else {
      setInput(text);
      Alert.alert('تعذّر إرسال الرسالة', 'حاول مرة ثانية.');
    }
  };

  const sendImage = async () => {
    if (!meId || uploadingImage) return;
    setUploadingImage(true);
    try {
      const path = await pickAndUploadChatImage(tripId, meId);
      if (!path) return;
      const { data, error } = await supabase
        .from('trip_messages')
        .insert({ trip_id: tripId, from_id: meId, text: encodeImageMessage(path) })
        .select()
        .single();
      if (error || !data) throw new Error('not sent');
      setMessages((prev) => mergeMessages(prev, [mapRow(data)]));
    } catch {
      Alert.alert('تعذّر إرسال الصورة', 'تأكد من الاتصال وحاول مرة ثانية.');
    } finally {
      setUploadingImage(false);
    }
  };

  const sendPoll = async (question: string, options: string[], allowMultiple: boolean) => {
    if (!meId) return;
    setPollSheetVisible(false);
    const { data: pollRow, error: pollError } = await supabase
      .from('trip_message_polls')
      .insert({ trip_id: tripId, created_by: meId, question, options, allow_multiple: allowMultiple })
      .select()
      .single();
    if (pollError || !pollRow) {
      Alert.alert('تعذّر إنشاء الاستطلاع', 'حاول مرة ثانية.');
      return;
    }
    const { data, error } = await supabase
      .from('trip_messages')
      .insert({ trip_id: tripId, from_id: meId, text: encodePollMessage(pollRow.id) })
      .select()
      .single();
    if (!error && data) {
      setMessages((prev) => mergeMessages(prev, [mapRow(data)]));
      logEvent('trip_poll_created', { tripId });
    } else {
      Alert.alert('تعذّر إرسال الاستطلاع', 'حاول مرة ثانية.');
    }
  };

  const handleLogExpense = async (category: BudgetCategory, label: string, amount: number) => {
    if (!meId || !trip) return;
    setExpenseSheetVisible(false);
    const saved = await addBudgetItem(trip.id, {
      category,
      label,
      amount,
      paidBy: meId,
      splitBetween: trip.memberIds,
    });
    if (!saved) {
      Alert.alert('ما انحفظ المصروف', 'حاول مرة ثانية.');
      return;
    }
    await supabase.from('trip_messages').insert({
      trip_id: tripId,
      from_id: meId,
      text: `سجّل مصروف: ${label}، ${formatAmount(amount)} ${currency.symbol} (${BUDGET_CATEGORY_LABELS[category]})`,
    });
  };

  const renderMessage = (item: TripMessage) => {
    const mine = item.fromId === meId;
    if (report.isBlocked(item.fromId)) {
      return <Text style={styles.blockedNote}>رسالة من شخص حظرته</Text>;
    }
    const time = <Text style={[styles.time, mine && styles.timeMine]}>{clockTime(item.at)}</Text>;
    const sender = mine ? null : (
      <View style={styles.senderRow}>
        <PersonName userId={item.fromId} style={styles.senderName}>{senderName(item.fromId)}</PersonName>
        <ReportButton
          onPress={() =>
            report.open({
              userId: item.fromId,
              name: senderName(item.fromId),
              label: 'الرسالة',
              content: { kind: 'trip_message', id: item.id, text: messagePreview(item.text) },
            })
          }
        />
      </View>
    );
    const pollRef = parsePollMessage(item.text);
    if (pollRef) {
      return (
        <View style={[styles.pollWrap, mine && styles.pollWrapMine]}>
          {sender ?? <PersonName userId={item.fromId} style={styles.senderName}>{senderName(item.fromId)}</PersonName>}
          <PollMessageCard pollId={pollRef.pollId} meId={meId ?? ''} />
          {time}
        </View>
      );
    }
    const imageRef = parseImageMessage(item.text);
    if (imageRef) {
      const url = imageUrls[imageRef.path];
      return (
        <View style={[styles.imageBubbleWrap, mine && styles.imageBubbleWrapMine]}>
          {sender}
          {url ? (
            <Image source={{ uri: url }} style={styles.chatImage} resizeMode="cover" />
          ) : (
            <View style={styles.chatImagePlaceholder}>
              <ActivityIndicator color={colors.primaryInk} />
            </View>
          )}
          {time}
        </View>
      );
    }
    return (
      <View style={[styles.bubble, mine ? styles.bubbleMe : styles.bubbleOther]}>
        {sender}
        <Text style={[styles.bubbleText, mine && styles.bubbleTextMe]}>{item.text}</Text>
        <Text style={[styles.time, mine && styles.timeOnBlue]}>{clockTime(item.at)}</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <TouchableOpacity
          style={styles.headerTextWrap}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('TripDetail', { tripId: trip.id }, { pop: true })}
        >
          <Text style={styles.headerTitle} numberOfLines={1}>{trip.title}</Text>
          <Text style={styles.headerSubtitle} numberOfLines={1}>{headerSubtitle || countOf(trip.memberIds.length, MEMBERS)}</Text>
        </TouchableOpacity>
        <HeaderButton icon="wallet-outline" label="المحفظة" color={colors.primaryInk} onPress={() => setExpenseSheetVisible(true)} />
      </View>

      {pinnedDayIso && pinnedDayItems.length > 0 ? (
        <TouchableOpacity
          style={styles.pinnedBar}
          activeOpacity={0.85}
          onPress={() => navigation.navigate('TripDetail', { tripId: trip.id }, { pop: true })}
        >
          <Ionicons name="pin" size={iconSize.xs} color={colors.primaryInk} />
          <Text style={styles.pinnedBarText} numberOfLines={1}>
            <Text style={styles.pinnedBarDay}>{pinnedDayLabel}: </Text>
            {pinnedDayItems.map((i) => i.title).join('  ←  ')}
          </Text>
          <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
        </TouchableOpacity>
      ) : null}

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading && messages.length === 0 ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={colors.primaryInk} />
          </View>
        ) : messages.length === 0 ? (
          <View style={styles.loadingWrap}>
            <Text style={styles.emptyText}>
              {failed ? 'تعذّر تحميل الرسائل. تأكد من الاتصال.' : `ابدأ الكلام مع أعضاء رحلتكم`}
            </Text>
            {failed ? (
              <TouchableOpacity hitSlop={12} onPress={loadLatest} accessibilityRole="button">
                <Text style={styles.retry}>إعادة المحاولة</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          <FlatList
            keyboardShouldPersistTaps="handled"
            inverted
            onEndReached={loadOlder}
            onEndReachedThreshold={0.5}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            renderItem={({ item, index }) => {
              const older = messages[index + 1];
              const startsDay = older ? chatDay(older.at) !== chatDay(item.at) : !hasOlder;
              return (
                <>
                  {startsDay ? <Text style={styles.dayLabel}>{chatDay(item.at)}</Text> : null}
                  {renderMessage(item)}
                </>
              );
            }}
          />
        )}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="اكتب اقتراحك للمجموعة..."
            placeholderTextColor={colors.textFaint}
            value={input}
            onChangeText={setInput}
            multiline
            maxLength={2000}
            textAlign="right"
          />
          <TouchableOpacity
            style={styles.attachButton}
            onPress={() => setPollSheetVisible(true)}
            activeOpacity={0.8}
            hitSlop={6}
            accessibilityLabel="إنشاء استطلاع"
          >
            <Ionicons name="bar-chart-outline" size={iconSize.md} color={colors.textMuted} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.attachButton}
            onPress={sendImage}
            activeOpacity={0.8}
            disabled={uploadingImage}
            hitSlop={6}
            accessibilityLabel="إرسال صورة"
          >
            {uploadingImage ? (
              <ActivityIndicator size="small" color={colors.primaryInk} />
            ) : (
              <Ionicons name="image-outline" size={iconSize.md} color={colors.textMuted} />
            )}
          </TouchableOpacity>
          <TouchableOpacity style={[styles.sendButton, (!input.trim() || sending) && styles.sendButtonOff]} onPress={send} activeOpacity={0.8} disabled={!input.trim() || sending} accessibilityLabel="إرسال" hitSlop={8}>
            <SendIcon color={colors.textOnPrimary} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <LogExpenseSheet
        visible={expenseSheetVisible}
        currency={currency}
        onClose={() => setExpenseSheetVisible(false)}
        onSubmit={handleLogExpense}
      />
      <CreatePollSheet
        visible={pollSheetVisible}
        onClose={() => setPollSheetVisible(false)}
        onSubmit={sendPoll}
      />
      {report.sheet}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  retry: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  dayLabel: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center', marginVertical: spacing.sm },
  time: { color: colors.textFaint, fontSize: fontSize.small, marginTop: 2, textAlign: 'left' },
  timeMine: { textAlign: 'right' },
  timeOnBlue: { color: colors.textOnPrimary, opacity: 0.8 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTextWrap: { flex: 1, marginHorizontal: spacing.md, alignItems: 'flex-end' },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  headerSubtitle: { color: colors.textMuted, fontSize: fontSize.small, marginTop: 2 },
  pinnedBar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  pinnedBarDay: { color: colors.text, fontWeight: '700' },
  pinnedBarText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.body, textAlign: 'right' },
  list: { padding: spacing.lg, gap: spacing.md },
  emptyText: { color: colors.textMuted, textAlign: 'center' },
  bubble: { maxWidth: '80%', padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.sm },
  bubbleOther: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignSelf: 'flex-start' },
  bubbleMe: { backgroundColor: colors.primary, alignSelf: 'flex-end' },
  senderRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  blockedNote: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'center', marginBottom: spacing.sm },
  senderName: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right', marginBottom: 2 },
  bubbleText: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 20 },
  bubbleTextMe: { color: colors.textOnPrimary },
  pollWrap: { alignItems: 'flex-start', marginBottom: spacing.sm },
  pollWrapMine: { alignItems: 'flex-end' },
  imageBubbleWrap: { alignSelf: 'flex-start', marginBottom: spacing.sm, maxWidth: '70%' },
  imageBubbleWrapMine: { alignSelf: 'flex-end' },
  chatImage: { width: 200, height: 200, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  chatImagePlaceholder: {
    width: 200,
    height: 200,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachButton: {
    width: 36,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: radius.button,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: fontSize.bodyLg,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sendButtonOff: { opacity: 0.45 },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
