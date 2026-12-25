import React, { useMemo, useState } from 'react';
import { SafeAreaView, StyleSheet, TouchableOpacity } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import { HeaderButton } from '../components/BackButton';
import ChatHeader from '../components/chat/ChatHeader';
import ChatThread from '../components/chat/ChatThread';
import PickPlaceSheet from '../components/chat/PickPlaceSheet';
import CreatePollSheet from '../components/CreatePollSheet';
import { formatIsoDate } from '../components/DayPicker';
import LogExpenseSheet from '../components/LogExpenseSheet';
import { TripNotFound } from '../components/NotFound';
import PlaceImage from '../components/PlaceImage';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { PLACE_TYPE_LABELS, type Place } from '../data/places';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { useTheme } from '../context/ThemeContext';
import { useChat } from '../hooks/useChat';
import { useMuteChat } from '../hooks/useMuteChat';
import { usePeople } from '../hooks/usePeople';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { countOf, DAYS, MEMBERS } from '../lib/arabicCount';
import { encodeImageMessage, encodePollMessage, pickAndUploadChatPhoto } from '../lib/chatMedia';
import { placeShareText } from '../lib/placeShare';
import { supabase } from '../lib/supabase';
import { formatAmount, tripCurrency } from '../lib/tripExpenses';
import { BUDGET_CATEGORY_LABELS, type BudgetCategory, type ItinerarySlot } from '../types';
import type { RootStackParamList } from '../navigation/types';

const WEEKDAY_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const SLOT_ORDER: ItinerarySlot[] = ['breakfast', 'morning', 'lunch', 'afternoon', 'dinner', 'evening'];

function daysUntil(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return Math.ceil((parsed.getTime() - Date.now()) / 86400000);
}

export default function GroupChatScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { tripId } = useRoute<RouteProp<RootStackParamList, 'GroupChat'>>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, addBudgetItem } = useAppState();
  const { profile } = useAuth();
  const { currency: phoneCurrency } = useRegion();
  const chat = useChat({ kind: 'trip', id: tripId });
  const mute = useMuteChat('trip', tripId);
  const meId = profile?.id;
  const trip = trips.find((t) => t.id === tripId);
  const people = usePeople((trip?.memberIds ?? []).filter((id) => id !== meId).slice(0, 2));
  const [sheet, setSheet] = useState<'poll' | 'expense' | 'place' | null>(null);
  const [uploading, setUploading] = useState(false);

  if (!trip || !meId) return <TripNotFound />;

  const currency = tripCurrency(trip, phoneCurrency);
  const openTrip = () => navigation.navigate('TripDetail', { tripId }, { pop: true });

  const countdown = daysUntil(trip.startDate);
  const subtitle = [
    trip.memberIds.length > 1
      ? ['أنت', ...trip.memberIds.map((id) => people[id]?.name).filter(Boolean)].join('، ')
      : countOf(trip.memberIds.length, MEMBERS),
    countdown === null || countdown < 0 ? null : countdown === 0 ? 'تبدأ اليوم' : `بعد ${countOf(countdown, DAYS)}`,
  ]
    .filter(Boolean)
    .join(' · ');

  const today = formatIsoDate(new Date());
  const pinnedDay = trip.itinerary
    .map((i) => i.itemDate)
    .filter((d): d is string => !!d && d >= today)
    .sort()[0];
  const slotOrder = (slot: ItinerarySlot | null) => (slot ? SLOT_ORDER.indexOf(slot) : 99);
  const pinned = trip.itinerary
    .filter((i) => pinnedDay && i.itemDate === pinnedDay)
    .sort((a, b) => slotOrder(a.slot) - slotOrder(b.slot));

  const sendPhoto = async () => {
    setUploading(true);
    try {
      const path = await pickAndUploadChatPhoto('trip-chat', tripId, meId);
      if (path) void chat.send({ text: encodeImageMessage(path) });
    } catch {
      Alert.alert('ما قدرنا نرسل الصورة', 'تأكد من الاتصال وحاول مرة ثانية.');
    } finally {
      setUploading(false);
    }
  };

  const sendPoll = async (question: string, options: string[], allowMultiple: boolean) => {
    const id = Crypto.randomUUID();
    const { error } = await supabase
      .from('trip_message_polls')
      .insert({ id, trip_id: tripId, created_by: meId, question, options, allow_multiple: allowMultiple });
    if (error) {
      Alert.alert('ما انرسل سؤالك', 'تأكد من الاتصال وحاول مرة ثانية.');
      return false;
    }
    void chat.send({ text: encodePollMessage(id) });
    logEvent('trip_poll_created', { tripId });
    return true;
  };

  const logExpense = async (category: BudgetCategory, label: string, amount: number) => {
    setSheet(null);
    const saved = await addBudgetItem(tripId, { category, label, amount, paidBy: meId, splitBetween: trip.memberIds });
    if (!saved) {
      Alert.alert('ما انحفظ المصروف', 'حاول مرة ثانية.');
      return;
    }
    void chat.send({ text: `سجّل مصروف: ${label}، ${formatAmount(amount)} ${currency.symbol} (${BUDGET_CATEGORY_LABELS[category]})` });
  };

  const sendPlace = (place: Place, city: string) => {
    setSheet(null);
    void chat.send({ text: placeShareText(place, [PLACE_TYPE_LABELS[place.type], city].filter(Boolean).join('، ')) });
    logEvent('place_shared', { placeId: place.id });
  };

  const openAttach = () =>
    Alert.alert('أضف للمحادثة', undefined, [
      { text: 'صورة', onPress: () => void sendPhoto() },
      { text: 'تصويت', onPress: () => setSheet('poll') },
      { text: 'مصروف', onPress: () => setSheet('expense') },
      { text: 'مكان', onPress: () => setSheet('place') },
      { text: 'إلغاء', style: 'cancel' },
    ]);

  return (
    <SafeAreaView style={styles.container}>
      <ChatHeader title={trip.title} subtitle={subtitle} avatar={<PlaceImage source={trip.coverImage} style={styles.cover} />} onPress={openTrip}>
        <HeaderButton icon="people-outline" label="الأعضاء" onPress={() => navigation.navigate('TripMembers', { tripId })} />
        <HeaderButton icon={mute.muted ? 'notifications-off' : 'notifications-outline'} label={mute.label} onPress={mute.choose} />
      </ChatHeader>

      {pinned.length > 0 ? (
        <TouchableOpacity style={styles.pinned} activeOpacity={0.85} accessibilityRole="button" onPress={openTrip}>
          <Ionicons name="pin" size={iconSize.xs} color={colors.primaryInk} />
          <Text style={styles.pinnedText} numberOfLines={1}>
            <Text style={styles.pinnedDay}>{WEEKDAY_AR[new Date(`${pinnedDay}T00:00:00`).getDay()]}: </Text>
            {pinned.map((i) => i.title).join('  ←  ')}
          </Text>
          <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
        </TouchableOpacity>
      ) : null}

      <ChatThread
        chat={chat}
        placeholder="اكتب للشلة..."
        emptyText="ابدأ الكلام مع ربعك في الرحلة"
        attach={{ icon: 'add-circle-outline', label: 'صورة أو تصويت أو مصروف أو مكان', busy: uploading, onPress: openAttach }}
      />

      <CreatePollSheet visible={sheet === 'poll'} onClose={() => setSheet(null)} onSubmit={sendPoll} />
      <LogExpenseSheet visible={sheet === 'expense'} currency={currency} onClose={() => setSheet(null)} onSubmit={logExpense} />
      {sheet === 'place' ? <PickPlaceSheet city={trip.destination} onPick={sendPlace} onClose={() => setSheet(null)} /> : null}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  cover: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  pinned: {
    minHeight: 44,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  pinnedDay: { color: colors.text, fontWeight: '700' },
  pinnedText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.body, textAlign: 'right' },
});
