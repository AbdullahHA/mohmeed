import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { uniqueTopic } from '../lib/realtimeTopic';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { formatIsoDate } from '../components/DayPicker';
import { countDays, formatTripDateRange } from '../lib/tripDates';
import type { RootStackParamList } from '../navigation/types';
import { TripNotFound } from '../components/NotFound';

type Route = RouteProp<RootStackParamList, 'TripDatesVote'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;
type MemberProfile = { id: string; name: string };

const WEEKDAY_SHORT = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
const MONTH_NAMES = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

function buildMonthDays(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadBlanks = first.getDay();
  const cells: (Date | null)[] = Array.from({ length: leadBlanks }, () => null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d));
  return cells;
}

/** For a trip made before its length was asked. */
const DEFAULT_DAYS = 3;

type BestWindow = { start: string; end: string; count: number };

/**
 * The stretch of consecutive days, as long as the trip, that the most members
 * can make. Judged by its least popular day, which must still reach `threshold`.
 */
function findBestWindow(votesByDate: Map<string, Set<string>>, tripDays: number, threshold: number): BestWindow | null {
  const dates = Array.from(votesByDate.keys()).sort();
  const length = Math.max(1, tripDays);
  let best: BestWindow | null = null;
  for (let i = 0; i + length <= dates.length; i++) {
    const start = dates[i];
    const end = dates[i + length - 1];
    const span = Math.round((new Date(`${end}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime()) / 86400000);
    if (span !== length - 1) continue;
    const count = Math.min(...dates.slice(i, i + length).map((d) => votesByDate.get(d)!.size));
    if (count >= Math.max(1, threshold) && (!best || count > best.count)) best = { start, end, count };
  }
  return best;
}

export default function TripDatesVoteScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, confirmTripDates, updateTripLength, refreshTripPeople } = useAppState();
  const { profile } = useAuth();

  const trip = trips.find((t) => t.id === route.params.tripId);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [votes, setVotes] = useState<{ userId: string; date: string }[]>([]);
  const [monthOffset, setMonthOffset] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [savingDays, setSavingDays] = useState(false);
  const [remindedIds, setRemindedIds] = useState<string[]>([]);

  useEffect(() => {
    if (!trip) return;
    supabase
      .from('profiles')
      .select('id,name')
      .in('id', trip.memberIds)
      .then(({ data }) => setMembers((data ?? []).map((r: any) => ({ id: r.id, name: r.name }))));
  }, [trip?.memberIds.join(',')]);

  const hasWebPage = trip?.webOpen !== undefined;
  const loadVotes = async () => {
    if (!trip) return;
    const [{ data }, web] = await Promise.all([
      supabase.from('trip_date_votes').select('user_id,date').eq('trip_id', trip.id),
      // Before 0095 there is no page in the browser to vote from.
      hasWebPage ? supabase.from('trip_web_votes').select('person_id,date').eq('trip_id', trip.id) : { data: [] },
    ]);
    setVotes([
      ...(data ?? []).map((r: any) => ({ userId: r.user_id, date: r.date })),
      ...(web.data ?? []).map((r: any) => ({ userId: r.person_id, date: r.date })),
    ]);
  };

  useEffect(() => {
    loadVotes();
    if (!trip) return;
    const channel = supabase
      .channel(uniqueTopic(`trip-dates-${trip.id}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trip_date_votes', filter: `trip_id=eq.${trip.id}` },
        () => loadVotes()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [trip?.id, hasWebPage]);

  // Votes from the browser don't arrive on their own.
  useFocusEffect(
    useCallback(() => {
      if (!trip || !hasWebPage) return;
      refreshTripPeople(trip.id);
      loadVotes();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trip?.id, hasWebPage])
  );

  if (!trip || !profile) {
    return <TripNotFound />;
  }

  const today = new Date();
  const todayIso = formatIsoDate(today);
  const baseMonth = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1);
  const cells = buildMonthDays(baseMonth.getFullYear(), baseMonth.getMonth());

  const votesByDate = new Map<string, Set<string>>();
  for (const v of votes) {
    if (!votesByDate.has(v.date)) votesByDate.set(v.date, new Set());
    votesByDate.get(v.date)!.add(v.userId);
  }

  const myVotedDates = new Set(votes.filter((v) => v.userId === profile.id).map((v) => v.date));

  const toggleDay = async (date: Date) => {
    const iso = formatIsoDate(date);
    const alreadyVoted = myVotedDates.has(iso);
    const { error } = alreadyVoted
      ? await supabase.from('trip_date_votes').delete().eq('trip_id', trip.id).eq('user_id', profile.id).eq('date', iso)
      : await supabase.from('trip_date_votes').insert({ trip_id: trip.id, user_id: profile.id, date: iso });
    // 23505: a quick double tap already saved this day.
    if (error && error.code !== '23505') Alert.alert('ما انحفظ اختيارك', 'تأكد من الاتصال وحاول مرة ثانية.');
    loadVotes();
  };

  const webGuests = (trip.people ?? []).filter((p) => p.source === 'web');
  const memberCount = trip.memberIds.length + webGuests.length;
  // One person agreeing with themselves is not a vote.
  const isAlone = memberCount < 2;
  const threshold = Math.floor(memberCount / 2) + 1;
  const tripDays = trip.flexibleDays ?? DEFAULT_DAYS;
  const upcomingVotes = new Map([...votesByDate].filter(([date]) => date >= todayIso));
  const bestWindow = isAlone ? null : findBestWindow(upcomingVotes, tripDays, threshold);

  const isOrganizer = trip.ownerId === profile.id;

  const handleConfirm = async () => {
    if (!bestWindow) return;
    setConfirming(true);
    const { error } = await confirmTripDates(trip.id, bestWindow.start, bestWindow.end);
    setConfirming(false);
    if (error) {
      Alert.alert('تعذّر اعتماد المواعيد', 'حاول مرة ثانية.');
      return;
    }
    logEvent('trip_dates_confirmed', { tripId: trip.id });
    navigation.popTo('TripDetail', { tripId: trip.id });
  };

  const changeDays = async (days: number) => {
    if (savingDays || days < 1 || days > 30) return;
    setSavingDays(true);
    const { error } = await updateTripLength(trip.id, days);
    setSavingDays(false);
    if (error) Alert.alert('ما انحفظ عدد الأيام', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  const handleRemind = async ({ id, name }: MemberProfile) => {
    const { error } = await supabase.from('trip_messages').insert({
      trip_id: trip.id,
      from_id: profile.id,
      text: `⏰ ${name}، باقي أيامك. حددها من «متى نسافر؟» عشان نعتمد موعد الرحلة`,
    });
    if (error) {
      Alert.alert('تعذّر إرسال التذكير', 'حاول مرة ثانية.');
      return;
    }
    setRemindedIds((prev) => [...prev, id]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>متى نسافر؟</Text>
        <HeaderSpacer />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.hint}>كل عضو يضغط الأيام اللي تناسبه، وكل ما زاد الأخضر يعني اتفق عليه ناس أكثر</Text>

        <View style={styles.lengthRow}>
          <Text style={styles.lengthLabel}>مدة الرحلة</Text>
          {isOrganizer ? (
            <View style={styles.stepper}>
              <TouchableOpacity
                style={styles.stepperButton}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="زيادة يوم"
                disabled={savingDays}
                onPress={() => changeDays(tripDays + 1)}
              >
                <Ionicons name="add" size={iconSize.sm} color={colors.text} />
              </TouchableOpacity>
              <Text style={styles.lengthValue}>{countDays(tripDays)}</Text>
              <TouchableOpacity
                style={styles.stepperButton}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="إنقاص يوم"
                disabled={savingDays}
                onPress={() => changeDays(tripDays - 1)}
              >
                <Ionicons name="remove" size={iconSize.sm} color={colors.text} />
              </TouchableOpacity>
            </View>
          ) : (
            <Text style={styles.lengthValue}>{countDays(tripDays)}</Text>
          )}
        </View>

        <View style={styles.monthRow}>
          <TouchableOpacity
            onPress={() => setMonthOffset((m) => Math.max(0, m - 1))}
            hitSlop={12}
            disabled={monthOffset === 0}
            accessibilityLabel="الشهر السابق"
          >
            <Ionicons name="chevron-forward" size={iconSize.md} color={monthOffset === 0 ? colors.textFaint : colors.text} />
          </TouchableOpacity>
          <Text style={styles.monthLabel}>{MONTH_NAMES[baseMonth.getMonth()]} {baseMonth.getFullYear()}</Text>
          <TouchableOpacity onPress={() => setMonthOffset((m) => m + 1)} hitSlop={12} accessibilityLabel="الشهر التالي">
            <Ionicons name="chevron-back" size={iconSize.md} color={colors.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.weekdayRow}>
          {WEEKDAY_SHORT.map((w) => (
            <Text key={w} style={styles.weekdayText}>{w}</Text>
          ))}
        </View>

        <View style={styles.grid}>
          {cells.map((date, idx) => {
            if (!date) return <View key={idx} style={styles.dayCell} />;
            const iso = formatIsoDate(date);
            const count = votesByDate.get(iso)?.size ?? 0;
            const ratio = members.length > 0 ? Math.min(1, count / (members.length + webGuests.length)) : 0;
            const mine = myVotedDates.has(iso);
            const past = iso < todayIso;
            return (
              <TouchableOpacity
                key={idx}
                style={[
                  styles.dayCell,
                  count > 0 && { backgroundColor: `rgba(31,157,99,${0.15 + ratio * 0.6})` },
                  mine && styles.dayCellMine,
                ]}
                activeOpacity={0.7}
                disabled={past}
                onPress={() => toggleDay(date)}
              >
                <Text style={[styles.dayNumber, past && { color: colors.textFaint }]}>{date.getDate()}</Text>
                {count > 0 ? <Text style={styles.dayCount}>{count}</Text> : null}
              </TouchableOpacity>
            );
          })}
        </View>

        {bestWindow ? (
          <View style={styles.bestCard}>
            <Ionicons name="sparkles" size={iconSize.sm} color={colors.accentDark} />
            <View style={styles.bestTextWrap}>
              <Text style={styles.bestTitle}>أفضل موعد</Text>
              <Text style={styles.bestMeta}>{formatTripDateRange(bestWindow.start, bestWindow.end)} · يتفق عليه {bestWindow.count} من {memberCount}</Text>
            </View>
            {isOrganizer ? (
              <TouchableOpacity style={styles.adoptButton} activeOpacity={0.85} onPress={handleConfirm} disabled={confirming}>
                <Text style={styles.adoptButtonText}>{confirming ? '...' : 'اعتمد التواريخ'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : isAlone ? (
          <TouchableOpacity
            style={styles.note}
            activeOpacity={0.8}
            accessibilityRole="button"
            onPress={() => navigation.navigate('TripMembers', { tripId: trip.id })}
          >
            <Ionicons name="person-add-outline" size={iconSize.sm} color={colors.textOnSoft} />
            <Text style={styles.noteText}>ما فيه أحد معك في الرحلة بعد. نادِ أصدقاءك عشان يصوّتون</Text>
            <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textOnSoft} />
          </TouchableOpacity>
        ) : (
          <View style={styles.note}>
            <Ionicons name="information-circle-outline" size={iconSize.sm} color={colors.textOnSoft} />
            <Text style={styles.noteText}>
              {tripDays === 1 ? 'أول ما يتفق أكثر من نصكم على يوم' : `أول ما يتفق أكثر من نصكم على ${countDays(tripDays)} ورا بعض`}، يطلع لكم الموعد هنا
            </Text>
          </View>
        )}

        <Text style={styles.sectionLabel}>الأعضاء</Text>
        <View style={styles.membersList}>
          {members.map((m) => {
            const count = votes.filter((v) => v.userId === m.id).length;
            return (
              <View key={m.id} style={styles.memberRow}>
                <Text style={styles.memberName}>{m.id === profile.id ? 'أنت' : m.name}</Text>
                {count > 0 ? (
                  <Text style={styles.memberCount}>حدد {countDays(count)}</Text>
                ) : m.id === profile.id ? (
                  <Text style={styles.memberCount}>ما حددت بعد</Text>
                ) : remindedIds.includes(m.id) ? (
                  <Text style={styles.memberCount}>انرسل التذكير</Text>
                ) : (
                  <TouchableOpacity
                    onPress={() => handleRemind(m)}
                    hitSlop={12}
                    accessibilityRole="button"
                    accessibilityLabel={`أرسل تذكير باسم ${m.name}`}
                  >
                    <Text style={styles.remindText}>أرسل تذكير</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
          {webGuests.map((guest) => {
            const count = votes.filter((v) => v.userId === guest.id).length;
            return (
              <View key={guest.id} style={styles.memberRow}>
                <Text style={[styles.memberName, styles.guestName]}>{guest.name}</Text>
                <Text style={styles.memberCount}>من المتصفح · {count > 0 ? `حدد ${countDays(count)}` : 'ما حدد بعد'}</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  hint: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginBottom: spacing.md, lineHeight: 18 },
  monthRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  monthLabel: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700' },
  weekdayRow: { flexDirection: 'row-reverse', marginBottom: spacing.xs },
  weekdayText: { flex: 1, textAlign: 'center', color: colors.textFaint, fontSize: fontSize.tiny, fontWeight: '700' },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap' },
  dayCell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    marginBottom: 2,
  },
  dayCellMine: { borderWidth: 2, borderColor: colors.primary },
  dayNumber: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  dayCount: { color: colors.successDark, fontSize: fontSize.tiny, fontWeight: '700' },
  lengthRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  lengthLabel: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  lengthValue: { minWidth: 56, color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  stepper: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  stepperButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  note: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  noteText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right', lineHeight: 21 },
  bestCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.lg,
  },
  bestTextWrap: { flex: 1 },
  bestTitle: { color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  bestMeta: { color: colors.accentDark, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  adoptButton: { backgroundColor: colors.primary, borderRadius: radius.button, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  adoptButtonText: { color: '#fff', fontSize: fontSize.base, fontWeight: '700' },
  sectionLabel: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right', marginTop: spacing.xl, marginBottom: spacing.sm },
  membersList: { gap: spacing.sm },
  memberRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  memberName: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  guestName: { flexShrink: 1 },
  memberCount: { color: colors.textMuted, fontSize: fontSize.base },
  remindText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
});
