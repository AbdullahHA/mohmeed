import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator,
  View,
  StyleSheet,
  ScrollView,
  Image,
  TextInput,
  TouchableOpacity,
  Share,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import RtlScrollRow from '../components/RtlScrollRow';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { tripInviteLink } from '../lib/shareLinks';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useRegion } from '../context/RegionContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { uniqueTopic } from '../lib/realtimeTopic';
import { logEvent } from '../lib/analytics';
import PersonAvatar from '../components/PersonAvatar';
import DayPicker, { tripDateRange } from '../components/DayPicker';
import SlotPicker, { SLOT_LABELS } from '../components/SlotPicker';
import { formatHijriDate } from '../lib/hijri';
import { getHijriDateEnabled } from '../lib/hijriSetting';
import { scheduleTripReminders } from '../lib/smartReminders';
import { documentStartsAt } from '../lib/tripDocuments';
import CountryInfoCard from '../components/CountryInfoCard';
import { useContent } from '../context/ContentContext';
import { formatTripDate, formatTripDateRange, formatTripMonth, tripCountdownLabel } from '../lib/tripDates';
import { BUDGET_CATEGORY_LABELS, type BudgetCategory, type ChecklistGroup, type ItinerarySlot } from '../types';
import type { RootStackParamList } from '../navigation/types';
import DonutChart from '../components/DonutChart';
import TripDatesSheet from '../components/TripDatesSheet';
import { parseNumber } from '../lib/parseNumber';

const BUDGET_CATEGORY_COLORS: Record<BudgetCategory, string> = {
  hotels: '#2a55d8',
  food: '#e07b24',
  activities: '#1f9d63',
  transport: '#2a9bb0',
  other: '#6b55df',
};

const BUDGET_CATEGORY_ICONS: Record<BudgetCategory, keyof typeof Ionicons.glyphMap> = {
  hotels: 'bed-outline',
  food: 'restaurant-outline',
  activities: 'ticket-outline',
  transport: 'car-outline',
  other: 'receipt-outline',
};

type Route = RouteProp<RootStackParamList, 'TripDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;
type MemberProfile = { id: string; name: string; avatarUrl: string | null };
type TripMemberRole = 'organizer' | 'member' | 'viewer';
const ROLE_LABELS: Record<TripMemberRole, string> = { organizer: 'منظّم', member: 'عضو', viewer: 'مشاهد' };
const ROLE_ACTIONS: Record<TripMemberRole, string> = {
  organizer: 'خلّه منظّم (يعدّل ويضيف أعضاء)',
  member: 'خلّه عضو (يعدّل على الرحلة)',
  viewer: 'خلّه مشاهد (يشوف بس)',
};
type Tab = 'schedule' | 'budget' | 'checklist';

const CATEGORIES: BudgetCategory[] = ['hotels', 'food', 'transport', 'activities', 'other'];
const CHECKLIST_GROUPS: ChecklistGroup[] = ['الحجوزات', 'الشنطة', 'الأوراق', 'أخرى'];
const SLOT_ORDER: ItinerarySlot[] = ['breakfast', 'morning', 'lunch', 'afternoon', 'dinner', 'evening'];
const FACE_COLORS = ['#e07b24', '#2a9bb0', '#b2449a', '#2a55d8', '#1f9d63'];

export default function TripDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const { currency } = useRegion();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(190);
  const { profile } = useAuth();
  const { destinations } = useContent();
  const {
    trips,
    tripsOffline,
    pendingTripWritesCount,
    friends,
    addMember,
    addBudgetItem,
    removeBudgetItem,
    addItineraryItem,
    removeItineraryItem,
    addChecklistItem,
    toggleChecklistItem,
    removeChecklistItem,
    applyTripRealtimeChange,
    sendGuideMessage,
    confirmTripDates,
    updateTripBudget,
    deleteTrip,
    leaveTrip,
  } = useAppState();

  const trip = trips.find((t) => t.id === route.params.tripId);

  const [activeTab, setActiveTab] = useState<Tab>('schedule');
  const [showInvite, setShowInvite] = useState(false);
  const [showDates, setShowDates] = useState(false);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [budgetTotalText, setBudgetTotalText] = useState<string | null>(null);
  const [shareCodeCopied, setShareCodeCopied] = useState(false);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [memberRoles, setMemberRoles] = useState<Record<string, TripMemberRole>>({});
  const [hijriEnabled, setHijriEnabled] = useState(false);
  const [livePresence, setLivePresence] = useState<{ userId: string; name: string }[]>([]);

  useEffect(() => {
    getHijriDateEnabled().then(setHijriEnabled);
  }, []);

  const incompleteChecklistCount = trip ? trip.checklist.filter((c) => !c.done).length : 0;

  useEffect(() => {
    if (!trip) return;
    let cancelled = false;
    (async () => {
      const { data: flightDocs } = await supabase
        .from('trip_documents')
        .select('starts_at,data')
        .eq('trip_id', trip.id)
        .eq('kind', 'flight');
      if (cancelled) return;
      const destCoord = destinations.find((d) => d.name === trip.destination);
      const coordinate =
        destCoord && destCoord.latitude != null && destCoord.longitude != null
          ? { latitude: destCoord.latitude, longitude: destCoord.longitude }
          : null;
      scheduleTripReminders(
        trip,
        (flightDocs ?? []).map((d: any) => ({ startsAt: documentStartsAt(d) })),
        coordinate
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [trip?.id, trip?.startDate, trip?.endDate, incompleteChecklistCount]);

  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [itinTitle, setItinTitle] = useState('');
  const [itinSlot, setItinSlot] = useState<ItinerarySlot | null>(null);

  const [budgetCategory, setBudgetCategory] = useState<BudgetCategory>('hotels');
  const [budgetLabel, setBudgetLabel] = useState('');
  const [budgetAmount, setBudgetAmount] = useState('');

  const [checklistGroup, setChecklistGroup] = useState<ChecklistGroup>('أخرى');
  const [checklistTitle, setChecklistTitle] = useState('');

  useEffect(() => {
    if (!trip) return;
    let cancelled = false;
    supabase
      .from('profiles')
      .select('id,name,avatar_url')
      .in('id', trip.memberIds)
      .then(({ data }) => {
        if (cancelled) return;
        setMembers((data ?? []).map((r: any) => ({ id: r.id, name: r.name, avatarUrl: r.avatar_url ?? null })));
      });
    supabase
      .from('trip_members')
      .select('profile_id,role')
      .eq('trip_id', trip.id)
      .then(({ data }) => {
        if (cancelled) return;
        const roles: Record<string, TripMemberRole> = { [trip.ownerId]: 'organizer' };
        for (const r of (data ?? []) as any[]) roles[r.profile_id] = r.role;
        setMemberRoles(roles);
      });
    return () => {
      cancelled = true;
    };
  }, [trip?.memberIds.join(',')]);

  // Live collaborative planning: push every itinerary/budget/checklist
  // change to other members immediately (same postgres_changes pattern as
  // the group chat).
  useEffect(() => {
    if (!trip || !profile) return;
    const channel = supabase
      .channel(uniqueTopic(`trip-schedule-${trip.id}`))
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'itinerary_items', filter: `trip_id=eq.${trip.id}` },
        (payload) => {
          applyTripRealtimeChange(trip.id, 'itinerary_items', payload.eventType as any, payload.eventType === 'DELETE' ? payload.old : payload.new);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'budget_items', filter: `trip_id=eq.${trip.id}` },
        (payload) => {
          applyTripRealtimeChange(trip.id, 'budget_items', payload.eventType as any, payload.eventType === 'DELETE' ? payload.old : payload.new);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trip_checklist', filter: `trip_id=eq.${trip.id}` },
        (payload) => {
          applyTripRealtimeChange(trip.id, 'trip_checklist', payload.eventType as any, payload.eventType === 'DELETE' ? payload.old : payload.new);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip?.id, profile?.id]);

  useEffect(() => {
    if (!trip || !profile) return;
    // Presence only works when every phone joins the same name, so it can't be
    // made unique. If this trip is already open further down the stack, leave
    // the channel to that copy.
    const topic = `trip-presence-${trip.id}`;
    if (supabase.getChannels().some((c) => c.topic === `realtime:${topic}`)) return;
    const channel = supabase.channel(topic);
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<{ userId: string; name: string }>();
        const others = Object.values(state)
          .flat()
          .filter((p) => p.userId !== profile.id);
        const unique = Array.from(new Map(others.map((p) => [p.userId, p])).values());
        setLivePresence(unique);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          channel.track({ userId: profile.id, name: profile.name });
        }
      });
    return () => {
      setLivePresence([]);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip?.id, profile?.id]);

  const isOrganizer = memberRoles[profile?.id ?? ''] === 'organizer' || trip?.ownerId === profile?.id;
  const isViewer = memberRoles[profile?.id ?? ''] === 'viewer';
  // Dates, budget and deleting belong to whoever created the trip.
  const isOwner = !!profile && trip?.ownerId === profile.id;

  const openMemberMenu = (memberId: string, name: string) => {
    const current = memberRoles[memberId] ?? 'member';
    Alert.alert(name, `دوره بالرحلة: ${ROLE_LABELS[current] ?? ROLE_LABELS.member}`, [
      { text: 'عرض الملف الشخصي', onPress: () => navigation.navigate('UserProfile', { userId: memberId }) },
      ...(Object.keys(ROLE_ACTIONS) as TripMemberRole[])
        .filter((role) => role !== current)
        .map((role) => ({ text: ROLE_ACTIONS[role], onPress: () => changeMemberRole(memberId, role) })),
      { text: 'إلغاء', style: 'cancel' as const },
    ]);
  };

  const changeMemberRole = async (memberId: string, next: TripMemberRole) => {
    if (!trip || memberId === trip.ownerId) return;
    const { error } = await supabase
      .from('trip_members')
      .update({ role: next })
      .eq('trip_id', trip.id)
      .eq('profile_id', memberId);
    if (error) {
      Alert.alert('تعذّر تغيير الدور', 'حاول مرة ثانية.');
      return;
    }
    setMemberRoles((prev) => ({ ...prev, [memberId]: next }));
  };

  const handleLeaveTrip = () => {
    if (!trip || !profile) return;
    Alert.alert('تطلع من هذي الرحلة؟', 'بتنحذف من قائمة أعضائها وما تقدر تشوف جدولها إلا لو ضُفت لها مرة ثانية.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'اطلع',
        style: 'destructive',
        onPress: async () => {
          const { error } = await leaveTrip(trip.id);
          if (error) {
            Alert.alert('صار خطأ', error);
            return;
          }
          navigation.goBack();
        },
      },
    ]);
  };

  if (!trip) {
    return (
      <SafeAreaView style={styles.container}>
        <Text style={styles.notFound}>لم يتم العثور على الرحلة</Text>
      </SafeAreaView>
    );
  }

  const tripDays = tripDateRange(trip.startDate, trip.endDate);
  const hasRealDates = tripDays.length > 0;

  const countdownLabel = tripCountdownLabel(trip);

  const invitableFriends = friends.filter((f) => !trip.memberIds.includes(f.id));

  const memberName = (id: string) => (id === profile?.id ? 'أنت' : members.find((m) => m.id === id)?.name ?? 'عضو');

  const spent = trip.budgetItems.reduce((sum, item) => sum + item.amount, 0);
  const perPerson = members.length > 0 ? Math.ceil(spent / members.length) : spent;
  const spentRatio = trip.budgetTotal > 0 ? Math.max(0, Math.min(spent / trip.budgetTotal, 1)) : 0;

  const categoryTotals = trip.budgetItems.reduce((acc, item) => {
    acc[item.category] = (acc[item.category] ?? 0) + item.amount;
    return acc;
  }, {} as Record<BudgetCategory, number>);
  const categoryBreakdown = (Object.keys(categoryTotals) as BudgetCategory[])
    .filter((c) => categoryTotals[c] > 0)
    .sort((a, b) => categoryTotals[b] - categoryTotals[a]);
  const remainingBudget = Math.max(0, trip.budgetTotal - spent);

  const settlements = profile?.id
    ? members
        .filter((m) => m.id !== profile.id)
        .map((m) => {
          let owedToMe = 0;
          let iOwe = 0;
          for (const item of trip.budgetItems) {
            if (item.splitBetween.length === 0) continue;
            const share = item.amount / item.splitBetween.length;
            if (item.paidBy === profile.id && item.splitBetween.includes(m.id)) owedToMe += share;
            if (item.paidBy === m.id && item.splitBetween.includes(profile.id)) iOwe += share;
          }
          return { member: m, net: Math.round(owedToMe - iOwe) };
        })
        .filter((s) => s.net !== 0)
    : [];

  const visibleItinerary = selectedDay
    ? trip.itinerary.filter((i) => i.itemDate === selectedDay)
    : trip.itinerary;
  const undated = trip.itinerary.filter((i) => !i.itemDate);

  const handleRemoveItineraryItem = (itemId: string, title: string) => {
    Alert.alert('حذف هذا العنصر؟', `بيُحذف "${title}" من جدول الرحلة لكل الأعضاء.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => removeItineraryItem(trip.id, itemId) },
    ]);
  };

  const handleRemoveBudgetItem = (itemId: string, label: string) => {
    Alert.alert('حذف هذا المصروف؟', `بيُحذف "${label}" من الميزانية لكل الأعضاء.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => removeBudgetItem(trip.id, itemId) },
    ]);
  };

  const handleRemoveChecklistItem = (itemId: string, title: string) => {
    Alert.alert('حذف هذه المهمة؟', `بيُحذف "${title}" من قائمة التجهيز لكل الأعضاء.`, [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'حذف', style: 'destructive', onPress: () => removeChecklistItem(trip.id, itemId) },
    ]);
  };

  // Runs one add at a time and keeps what was typed when it didn't save.
  const runAdd = async (add: () => Promise<unknown>, clear: () => void) => {
    if (adding) return;
    setAdding(true);
    const saved = await add();
    setAdding(false);
    if (saved) clear();
    else Alert.alert('ما انحفظت الإضافة', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  const handleAddBudgetItem = () => {
    const amount = parseNumber(budgetAmount);
    if (!budgetLabel.trim() || amount === null || amount <= 0) {
      Alert.alert('ناقص', 'اكتب وش المصروف وكم مبلغه.');
      return;
    }
    runAdd(
      () =>
        addBudgetItem(trip.id, {
          category: budgetCategory,
          label: budgetLabel.trim(),
          amount,
          paidBy: profile?.id ?? null,
          splitBetween: trip.memberIds,
        }),
      () => {
        setBudgetLabel('');
        setBudgetAmount('');
      }
    );
  };

  const handleSaveBudgetTotal = async () => {
    const total = budgetTotalText?.trim() ? parseNumber(budgetTotalText) : 0;
    if (total === null) {
      Alert.alert('المبلغ مو واضح', 'اكتب الميزانية بالأرقام.');
      return;
    }
    const { error } = await updateTripBudget(trip.id, total);
    if (error) Alert.alert('صار خطأ', error);
    else setBudgetTotalText(null);
  };

  const handleAddItinerary = () => {
    if (!itinTitle.trim()) return;
    runAdd(
      () =>
        addItineraryItem(trip.id, {
          day: selectedDay ?? 'غير محدد',
          time: itinSlot ? SLOT_LABELS[itinSlot] : '—',
          title: itinTitle.trim(),
          itemDate: selectedDay,
          slot: itinSlot,
          placeId: null,
          kind: 'place',
        }),
      () => {
        setItinTitle('');
        setItinSlot(null);
      }
    );
  };

  const handleAddChecklist = () => {
    if (!checklistTitle.trim()) return;
    runAdd(
      () => addChecklistItem(trip.id, { group: checklistGroup, title: checklistTitle.trim(), assigneeId: null, dueDate: null }),
      () => setChecklistTitle('')
    );
  };

  const handleInvite = async (friendId: string) => {
    if (invitingId) return;
    setInvitingId(friendId);
    const { error } = await addMember(trip.id, friendId);
    setInvitingId(null);
    if (error) Alert.alert('صار خطأ', error);
  };

  const handleDeleteTrip = () => {
    Alert.alert(
      'حذف الرحلة نهائيًا؟',
      `بتنحذف "${trip.title}" بجدولها ومصاريفها ومستنداتها ومحادثتها${trip.memberIds.length > 1 ? ' عندك وعند كل الأعضاء' : ''}. ما تقدر ترجعها.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف الرحلة',
          style: 'destructive',
          onPress: async () => {
            const { error } = await deleteTrip(trip.id);
            if (error) Alert.alert('صار خطأ', error);
            else navigation.goBack();
          },
        },
      ]
    );
  };

  const handleShare = () => {
    logEvent('trip_shared', { tripId: trip.id, code: trip.shareCode });
    const dateLine = hasRealDates ? `\n${formatTripDateRange(trip.startDate, trip.endDate)}` : '';
    Share.share({
      message: `رحلة ${trip.title} إلى ${trip.destination}${dateLine}\n\nرمز دعوة الرحلة: ${trip.shareCode}\nانضم مباشرة: ${tripInviteLink(trip.shareCode)}`,
    });
  };

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView {...topImage.scrollProps} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[styles.imageWrap, topImage.imageStyle]}>
          <Image source={trip.coverImage} style={styles.image} />
          <View style={[styles.headerRow, topImage.buttonsStyle]}>
            <BackButton variant="overlay" onPress={() => navigation.goBack()} />
            <View style={styles.glassGroup}>
              <HeaderButton variant="overlay" icon="document-text-outline" label="المستندات" onPress={() => navigation.navigate('Documents', { tripId: trip.id })} />
              <HeaderButton variant="overlay" icon="person-add-outline" label="دعوة" onPress={() => setShowInvite((v) => !v)} />
              <HeaderButton variant="overlay" icon="share-outline" label="مشاركة" onPress={handleShare} />
            </View>
          </View>
        </View>

        <View style={styles.body}>
          <Text style={styles.title}>{trip.title}</Text>
          {tripsOffline ? (
            <View style={styles.offlineBadge}>
              <Ionicons name="cloud-offline-outline" size={iconSize.xs} color={colors.textMuted} />
              <Text style={styles.offlineBadgeText}>محفوظ بدون نت</Text>
            </View>
          ) : pendingTripWritesCount > 0 ? (
            <View style={styles.offlineBadge}>
              <Ionicons name="sync-outline" size={iconSize.xs} color={colors.textMuted} />
              <Text style={styles.offlineBadgeText}>
                {pendingTripWritesCount} تغيير بانتظار الرفع — بترفع تلقائيًا لما يرجع النت
              </Text>
            </View>
          ) : null}
          <View style={styles.subtitleRow}>
            <Text style={styles.subtitle}>
              {trip.destination}
              {hasRealDates ? ` · ${formatTripDateRange(trip.startDate, trip.endDate)}` : ''}
            </Text>
            {isOwner && hasRealDates ? (
              <TouchableOpacity onPress={() => setShowDates(true)} hitSlop={15} activeOpacity={0.7} accessibilityLabel="تعديل تواريخ الرحلة">
                <Ionicons name="pencil" size={iconSize.xs} color={colors.primaryInk} />
              </TouchableOpacity>
            ) : null}
            {countdownLabel ? (
              <View style={styles.countdownBadge}>
                <Text style={styles.countdownText}>{countdownLabel}</Text>
              </View>
            ) : null}
          </View>

          {hijriEnabled && hasRealDates
            ? (() => {
                const hijriStart = formatHijriDate(tripDays[0]);
                const hijriEnd = formatHijriDate(tripDays[tripDays.length - 1]);
                if (!hijriStart || !hijriEnd) return null;
                return <Text style={styles.hijriSubtitle}>{hijriStart} → {hijriEnd}</Text>;
              })()
            : null}

          {countdownLabel === 'انتهت' ? (
            <TouchableOpacity
              style={styles.summaryBanner}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('TripSummary', { tripId: trip.id })}
            >
              <Ionicons name="sparkles-outline" size={iconSize.sm} color={colors.accentDark} />
              <Text style={styles.summaryBannerText}>شوف ملخص الرحلة</Text>
            </TouchableOpacity>
          ) : null}

          <View style={styles.membersRow}>
            {members.map((member) => {
              const role = memberRoles[member.id] ?? 'member';
              const isSelf = member.id === profile?.id;
              const canChangeRole = isOrganizer && member.id !== trip.ownerId && !isSelf;
              const canLeave = member.id === profile?.id && member.id !== trip.ownerId;
              const onPress = canLeave
                ? handleLeaveTrip
                : canChangeRole
                  ? () => openMemberMenu(member.id, member.name)
                  : isSelf
                    ? undefined
                    : () => navigation.navigate('UserProfile', { userId: member.id });
              return (
                <TouchableOpacity
                  key={member.id}
                  style={styles.memberChip}
                  activeOpacity={0.7}
                  disabled={!onPress}
                  onPress={onPress}
                  accessibilityLabel={isSelf ? undefined : canChangeRole ? `خيارات ${member.name}` : `عرض ملف ${member.name}`}
                >
                  <PersonAvatar avatarUrl={member.avatarUrl} size={36} />
                  <Text style={styles.memberName} numberOfLines={1}>{member.id === profile?.id ? 'أنت' : member.name}</Text>
                  {canLeave ? (
                    <View style={styles.memberLeaveRow}>
                      <Ionicons name="exit-outline" size={iconSize.xs} color={colors.red} />
                      <Text style={[styles.memberRoleText, { color: colors.redDark }]}>اخرج</Text>
                    </View>
                  ) : (
                    <Text style={styles.memberRoleText}>{ROLE_LABELS[role] ?? ROLE_LABELS.member}</Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>

          {showInvite ? (
            <View style={styles.inviteList}>
              {!isOrganizer ? (
                <Text style={styles.emptyMuted}>إضافة الأصدقاء مباشرة للمنظّم. تقدر ترسل لهم رمز الدعوة وينضمون بنفسهم.</Text>
              ) : invitableFriends.length === 0 ? (
                <Text style={styles.emptyMuted}>
                  {friends.length === 0 ? 'ما عندك أصدقاء بالتطبيق بعد. أرسل رمز الدعوة لأي شخص.' : 'كل أصدقائك منضمين للرحلة بالفعل'}
                </Text>
              ) : (
                invitableFriends.map((friend) => (
                  <TouchableOpacity
                    key={friend.id}
                    style={styles.inviteRow}
                    activeOpacity={0.8}
                    disabled={invitingId !== null}
                    onPress={() => handleInvite(friend.id)}
                  >
                    <Text style={styles.inviteRowName}>{friend.name}</Text>
                    <Ionicons name={invitingId === friend.id ? 'hourglass-outline' : 'add-circle-outline'} size={iconSize.md} color={colors.primaryInk} />
                  </TouchableOpacity>
                ))
              )}
              <TouchableOpacity
                style={styles.shareCodeCard}
                activeOpacity={0.7}
                onPress={async () => {
                  await Clipboard.setStringAsync(trip.shareCode);
                  setShareCodeCopied(true);
                  setTimeout(() => setShareCodeCopied(false), 1500);
                }}
              >
                <Ionicons name="ticket-outline" size={iconSize.sm} color={colors.primaryInk} />
                <Text style={styles.shareCodeText}>
                  {shareCodeCopied ? 'تم نسخ رمز الدعوة' : `رمز دعوة الرحلة: ${trip.shareCode}`}
                </Text>
                <Ionicons name={shareCodeCopied ? 'checkmark' : 'copy-outline'} size={iconSize.sm} color={colors.primaryInk} />
              </TouchableOpacity>
            </View>
          ) : null}

          {livePresence.length > 0 ? (
            <View style={styles.presenceRow}>
              <View style={styles.presenceDot} />
              <Text style={styles.presenceText}>
                يشوفون الجدول الحين: {livePresence.map((p) => p.name).join('، ')}
              </Text>
            </View>
          ) : null}

          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={styles.tabButton}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('GroupChat', { tripId: trip.id })}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={iconSize.sm} color={colors.text} />
              <Text style={styles.tabText} maxFontSizeMultiplier={1.4}>الشلة</Text>
            </TouchableOpacity>
            {([
              ['checklist', 'التجهيز'],
              ['budget', 'الميزانية'],
              ['schedule', 'الجدول'],
            ] as const).map(([tab, label]) => (
              <TouchableOpacity
                key={tab}
                style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
                activeOpacity={0.8}
                onPress={() => setActiveTab(tab)}
              >
                <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]} maxFontSizeMultiplier={1.4}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {activeTab === 'schedule' ? (
            <View>
              {hasRealDates ? (
                <View style={styles.scheduleHeaderRow}>
                  <View style={styles.flex1}>
                    <DayPicker days={tripDays} selected={selectedDay} onSelect={setSelectedDay} />
                  </View>
                  <TouchableOpacity
                    style={styles.mapButton}
                    activeOpacity={0.8}
                    onPress={() => navigation.navigate('DayMap', { tripId: trip.id, day: selectedDay ?? undefined })}
                   accessibilityLabel="الخريطة"
                    hitSlop={8}>
                    <Ionicons name="map-outline" size={iconSize.md} color={colors.primaryInk} />
                  </TouchableOpacity>
                </View>
              ) : trip.datesMode === 'vote' ? (
                <TouchableOpacity
                  style={styles.noDatesBanner}
                  activeOpacity={0.8}
                  onPress={() => navigation.navigate('TripDatesVote', { tripId: trip.id })}
                >
                  <Ionicons name="calendar-outline" size={iconSize.sm} color={colors.textOnSoft} />
                  <Text style={styles.noDatesText}>الشلة لسا تصوّت على التواريخ — اضغط هنا للمشاركة</Text>
                </TouchableOpacity>
              ) : isOwner ? (
                <TouchableOpacity style={styles.noDatesBanner} activeOpacity={0.8} onPress={() => setShowDates(true)}>
                  <Ionicons name="calendar-outline" size={iconSize.sm} color={colors.textOnSoft} />
                  <Text style={styles.noDatesText}>حدد تواريخ الرحلة عشان نرتب لك الجدول بالأيام</Text>
                  <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textOnSoft} />
                </TouchableOpacity>
              ) : (
                <View style={styles.noDatesBanner}>
                  <Ionicons name="calendar-outline" size={iconSize.sm} color={colors.textOnSoft} />
                  <Text style={styles.noDatesText}>ما تحددت تواريخ الرحلة بعد، يحددها اللي أنشأها</Text>
                </View>
              )}

              <View style={styles.itineraryCard}>
                {visibleItinerary.length === 0 ? (
                  <Text style={styles.emptyMuted}>ما فيه شي بالجدول لهذا اليوم بعد</Text>
                ) : (
                  SLOT_ORDER.map((slot) => {
                    const items = visibleItinerary.filter((i) => i.slot === slot);
                    if (items.length === 0) return null;
                    return (
                      <View key={slot}>
                        <Text style={styles.slotHeading}>{SLOT_LABELS[slot]}</Text>
                        {items.map((item) => (
                          <View key={item.id} style={styles.itineraryRow}>
                            {!isViewer ? (
                              <TouchableOpacity
                                onPress={() => handleRemoveItineraryItem(item.id, item.title)}
                                activeOpacity={0.7}
                                hitSlop={12}
                              accessibilityLabel="حذف">
                                <Ionicons name="close-circle-outline" size={iconSize.md} color={colors.textFaint} />
                              </TouchableOpacity>
                            ) : null}
                            <View style={styles.itineraryTextWrap}>
                              <Text style={styles.itineraryTitle}>{item.title}</Text>
                              <Text style={styles.itineraryMeta}>
                                {item.addedBy ? `أضافه ${memberName(item.addedBy)}` : ''}
                              </Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    );
                  })
                )}
                {visibleItinerary.filter((i) => !i.slot).map((item) => (
                  <View key={item.id} style={styles.itineraryRow}>
                    {!isViewer ? (
                      <TouchableOpacity
                        onPress={() => handleRemoveItineraryItem(item.id, item.title)}
                        activeOpacity={0.7}
                        hitSlop={12}
                      accessibilityLabel="حذف">
                        <Ionicons name="close-circle-outline" size={iconSize.md} color={colors.textFaint} />
                      </TouchableOpacity>
                    ) : null}
                    <View style={styles.itineraryTextWrap}>
                      <Text style={styles.itineraryTitle}>{item.title}</Text>
                      <Text style={styles.itineraryMeta}>{item.addedBy ? `أضافه ${memberName(item.addedBy)}` : ''}</Text>
                    </View>
                  </View>
                ))}

                {!selectedDay && undated.length > 0 ? (
                  <Text style={styles.emptyMuted}>{undated.length} عنصر بدون يوم محدد (ظاهر أعلاه)</Text>
                ) : null}

                {!isViewer ? (
                  <View style={styles.addItinerarySection}>
                    <SlotPicker value={itinSlot} onChange={setItinSlot} />
                    <View style={styles.addRow}>
                      <TouchableOpacity style={styles.addButton} activeOpacity={0.85} onPress={handleAddItinerary} disabled={adding} accessibilityLabel="إضافة للجدول" hitSlop={8}>
                        {adding ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Ionicons name="add" size={iconSize.md} color={colors.textOnPrimary} />}
                      </TouchableOpacity>
                      <TextInput
                        style={[styles.miniInput, styles.flex1]}
                        placeholder="مثال: غداء بمطعم محلي"
                        placeholderTextColor={colors.textFaint}
                        value={itinTitle}
                        onChangeText={setItinTitle}
                        textAlign="right"
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {activeTab === 'budget' ? (
            <View style={styles.budgetCard}>
              {trip.budgetTotal > 0 && categoryBreakdown.length > 0 ? (
                <View style={styles.donutRow}>
                  <View style={styles.donutLegend}>
                    {categoryBreakdown.map((cat) => (
                      <View key={cat} style={styles.legendRow}>
                        <View style={[styles.legendDot, { backgroundColor: BUDGET_CATEGORY_COLORS[cat] }]} />
                        <Text style={styles.legendLabel}>{BUDGET_CATEGORY_LABELS[cat]}</Text>
                        <Text style={styles.legendValue}>{categoryTotals[cat].toLocaleString('en-US')}</Text>
                      </View>
                    ))}
                    {remainingBudget > 0 ? (
                      <View style={styles.legendRow}>
                        <View style={[styles.legendDot, { backgroundColor: colors.border }]} />
                        <Text style={styles.legendLabel}>باقي</Text>
                        <Text style={styles.legendValue}>{remainingBudget.toLocaleString('en-US')}</Text>
                      </View>
                    ) : null}
                  </View>
                  <DonutChart
                    size={116}
                    strokeWidth={14}
                    trackColor={colors.surfaceAlt}
                    segments={[
                      ...categoryBreakdown.map((cat) => ({ value: categoryTotals[cat], color: BUDGET_CATEGORY_COLORS[cat] })),
                      { value: remainingBudget, color: colors.border },
                    ]}
                  >
                    <Text style={styles.donutCenterValue}>{spent.toLocaleString('en-US')}</Text>
                    <Text style={styles.donutCenterLabel}>من {trip.budgetTotal.toLocaleString('en-US')} {currency.symbol}</Text>
                  </DonutChart>
                </View>
              ) : (
                <>
                  <View style={styles.budgetHeaderRow}>
                    <Text style={styles.budgetSpent}>
                      صرفتوا {spent.toLocaleString('en-US')}
                      {trip.budgetTotal > 0 ? ` من ${trip.budgetTotal.toLocaleString('en-US')}` : ''} {currency.symbol}
                    </Text>
                    <Text style={styles.budgetPerPerson}>نصيب الفرد: {perPerson.toLocaleString('en-US')} {currency.symbol}</Text>
                  </View>
                  {trip.budgetTotal > 0 ? (
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${spentRatio * 100}%` }]} />
                    </View>
                  ) : null}
                </>
              )}

              {!isOwner ? null : budgetTotalText === null ? (
                <TouchableOpacity
                  style={styles.budgetTotalButton}
                  activeOpacity={0.8}
                  onPress={() => setBudgetTotalText(trip.budgetTotal > 0 ? String(trip.budgetTotal) : '')}
                >
                  <Ionicons name="pencil" size={iconSize.xs} color={colors.primaryInk} />
                  <Text style={styles.budgetTotalButtonText}>
                    {trip.budgetTotal > 0 ? 'عدّل ميزانية الرحلة' : 'حدد ميزانية للرحلة'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <View style={[styles.addRow, styles.budgetTotalRow]}>
                  <TouchableOpacity style={styles.addButton} activeOpacity={0.85} onPress={handleSaveBudgetTotal} accessibilityLabel="حفظ الميزانية" hitSlop={8}>
                    <Ionicons name="checkmark" size={iconSize.md} color={colors.textOnPrimary} />
                  </TouchableOpacity>
                  <TextInput
                    style={[styles.miniInput, styles.flex1]}
                    placeholder="ميزانية الرحلة كلها"
                    placeholderTextColor={colors.textFaint}
                    value={budgetTotalText}
                    onChangeText={setBudgetTotalText}
                    keyboardType="numeric"
                    textAlign="right"
                    autoFocus
                  />
                </View>
              )}

              {settlements.length > 0 ? (
                <View style={styles.settleCard}>
                  <Text style={styles.settleTitle}>التسوية</Text>
                  <Text style={styles.settleSub}>نصيب كل واحد {perPerson.toLocaleString('en-US')} {currency.symbol}</Text>
                  {settlements.map(({ member, net }) => (
                    <View key={member.id} style={styles.settleRow}>
                      <PersonAvatar avatarUrl={member.avatarUrl} size={28} />
                      <Text style={styles.settleName}>{memberName(member.id)} {net > 0 ? 'عليه لك' : 'عليك له'}</Text>
                      <Text style={styles.settleAmount}>{Math.abs(net).toLocaleString('en-US')} {currency.symbol}</Text>
                    </View>
                  ))}
                  <TouchableOpacity
                    style={styles.settleReminderButton}
                    activeOpacity={0.85}
                    onPress={() => navigation.navigate('GroupChat', { tripId: trip.id })}
                  >
                    <Text style={styles.settleReminderText}>ذكّرهم في محادثة الشلة</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <Text style={styles.expensesHeading}>المصاريف · {trip.budgetItems.length}</Text>
              {trip.budgetItems.map((item) => (
                <View key={item.id} style={styles.budgetItemRow}>
                  <View style={[styles.budgetItemIcon, { backgroundColor: `${BUDGET_CATEGORY_COLORS[item.category]}22` }]}>
                    <Ionicons name={BUDGET_CATEGORY_ICONS[item.category]} size={iconSize.sm} color={BUDGET_CATEGORY_COLORS[item.category]} />
                  </View>
                  <View style={styles.budgetItemTextWrap}>
                    <Text style={styles.budgetItemLabel}>{item.label}</Text>
                    <Text style={styles.budgetItemCategory}>
                      {BUDGET_CATEGORY_LABELS[item.category]}
                      {item.paidBy ? ` · دفعه ${memberName(item.paidBy)}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.budgetItemAmount}>{item.amount.toLocaleString('en-US')} {currency.symbol}</Text>
                  {!isViewer ? (
                    <TouchableOpacity
                      onPress={() => handleRemoveBudgetItem(item.id, item.label)}
                      activeOpacity={0.7}
                      hitSlop={12}
                    accessibilityLabel="حذف">
                      <Ionicons name="close-circle-outline" size={iconSize.md} color={colors.textFaint} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              ))}

              {!isViewer ? (
                <>
                  <RtlScrollRow contentContainerStyle={styles.chipsRow}>
                    {CATEGORIES.map((cat) => (
                      <TouchableOpacity
                        key={cat}
                        style={[styles.chip, budgetCategory === cat && styles.chipActive]}
                        activeOpacity={0.8}
                        onPress={() => setBudgetCategory(cat)}
                      >
                        <Text style={[styles.chipText, budgetCategory === cat && styles.chipTextActive]}>
                          {BUDGET_CATEGORY_LABELS[cat]}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </RtlScrollRow>
                  <View style={styles.addRow}>
                    <TouchableOpacity style={styles.addButton} activeOpacity={0.85} onPress={handleAddBudgetItem} disabled={adding} accessibilityLabel="إضافة مصروف" hitSlop={8}>
                      {adding ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Ionicons name="add" size={iconSize.md} color={colors.textOnPrimary} />}
                    </TouchableOpacity>
                    <TextInput
                      style={[styles.miniInput, styles.amountInput]}
                      placeholder="المبلغ"
                      placeholderTextColor={colors.textFaint}
                      value={budgetAmount}
                      onChangeText={setBudgetAmount}
                      keyboardType="numeric"
                      textAlign="right"
                    />
                    <TextInput
                      style={[styles.miniInput, styles.flex1]}
                      placeholder="مثال: فندق الليلة الأولى"
                      placeholderTextColor={colors.textFaint}
                      value={budgetLabel}
                      onChangeText={setBudgetLabel}
                      textAlign="right"
                    />
                  </View>
                </>
              ) : null}
            </View>
          ) : null}

          {activeTab === 'checklist' ? (
            <View>
              <CountryInfoCard
                country={destinations.find((d) => d.name === trip.destination)?.country ?? ''}
                onInfoLoaded={(info) => {
                  if (
                    info.visaStatus === 'required' &&
                    !isViewer &&
                    !trip.checklist.some((c) => c.title.includes('تأشيرة'))
                  ) {
                    addChecklistItem(trip.id, { group: 'الأوراق', title: 'تقديم التأشيرة قبل 14 يوم', assigneeId: null, dueDate: null });
                  }
                }}
              />
              <View style={styles.checklistCard}>
              {trip.checklist.length > 0 ? (
                <View style={styles.checklistHeaderWrap}>
                  <View style={styles.checklistHeaderRow}>
                    <Text style={styles.checklistHeaderCount}>
                      {trip.checklist.filter((c) => c.done).length} من {trip.checklist.length}
                      {countdownLabel ? ` · ${countdownLabel}` : ''}
                    </Text>
                  </View>
                  <View style={styles.checklistProgressTrack}>
                    <View
                      style={[
                        styles.checklistProgressFill,
                        {
                          width: `${Math.round(
                            (trip.checklist.filter((c) => c.done).length / trip.checklist.length) * 100
                          )}%`,
                        },
                      ]}
                    />
                  </View>
                </View>
              ) : null}

              <TouchableOpacity
                style={styles.suggestCard}
                activeOpacity={0.85}
                onPress={() => {
                  const month = formatTripMonth(trip.startDate);
                  const prompt = month
                    ? `اقترح لي قائمة تجهيز لرحلة ${trip.destination} في ${month}`
                    : `اقترح لي قائمة تجهيز لرحلة ${trip.destination}`;
                  sendGuideMessage(prompt);
                  navigation.navigate('GuideChat');
                }}
              >
                <View style={styles.suggestIcon}>
                  <Ionicons name="sparkles" size={iconSize.sm} color={colors.textOnPrimary} />
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.suggestTitle}>
                    اقترح لي قائمة لـ{trip.destination}{formatTripMonth(trip.startDate) ? ` في ${formatTripMonth(trip.startDate)}` : ''}
                  </Text>
                  <Text style={styles.suggestSubtitle} numberOfLines={1}>اسأل سند عن أغراض تناسب وجهتك وموسمك</Text>
                </View>
              </TouchableOpacity>

              {CHECKLIST_GROUPS.map((group) => {
                const items = trip.checklist.filter((c) => c.group === group);
                if (items.length === 0) return null;
                const done = items.filter((i) => i.done).length;
                return (
                  <View key={group} style={styles.checklistGroupWrap}>
                    <Text style={styles.slotHeading}>{group} · {done}/{items.length}</Text>
                    {items.map((item) => (
                      <TouchableOpacity
                        key={item.id}
                        style={styles.checklistRow2}
                        activeOpacity={0.7}
                        disabled={isViewer}
                        onPress={() => toggleChecklistItem(trip.id, item.id)}
                      >
                        <Ionicons
                          name={item.done ? 'checkmark-circle' : 'ellipse-outline'}
                          size={iconSize.lg}
                          color={item.done ? colors.success : colors.textFaint}
                        />
                        <View style={styles.checklistTextWrap2}>
                          <Text style={[styles.checklistTitle, item.done && styles.checklistTitleDone]}>{item.title}</Text>
                          {item.dueDate ? (
                            <Text style={styles.checklistDueDate}>قبل {formatTripDate(item.dueDate)}</Text>
                          ) : null}
                        </View>
                        <View style={styles.checklistAssignee}>
                          {item.assigneeId ? (
                            <View
                              style={[
                                styles.checklistAssigneeDot,
                                { backgroundColor: FACE_COLORS[members.findIndex((m) => m.id === item.assigneeId) % FACE_COLORS.length] },
                              ]}
                            />
                          ) : (
                            <Ionicons name="add" size={iconSize.xs} color={colors.textFaint} />
                          )}
                        </View>
                        {!isViewer ? (
                          <TouchableOpacity
                            onPress={() => handleRemoveChecklistItem(item.id, item.title)}
                            activeOpacity={0.7}
                            hitSlop={12}
                          accessibilityLabel="حذف">
                            <Ionicons name="close" size={iconSize.xs} color={colors.textFaint} />
                          </TouchableOpacity>
                        ) : null}
                      </TouchableOpacity>
                    ))}
                  </View>
                );
              })}
              {trip.checklist.length === 0 ? <Text style={styles.emptyMuted}>ما فيه مهام تجهيز بعد</Text> : null}

              {!isViewer ? (
                <>
                  <RtlScrollRow contentContainerStyle={styles.chipsRow}>
                    {CHECKLIST_GROUPS.map((g) => (
                      <TouchableOpacity
                        key={g}
                        style={[styles.chip, checklistGroup === g && styles.chipActive]}
                        activeOpacity={0.8}
                        onPress={() => setChecklistGroup(g)}
                      >
                        <Text style={[styles.chipText, checklistGroup === g && styles.chipTextActive]}>{g}</Text>
                      </TouchableOpacity>
                    ))}
                  </RtlScrollRow>
                  <View style={styles.addRow}>
                    <TouchableOpacity style={styles.addButton} activeOpacity={0.85} onPress={handleAddChecklist} disabled={adding} accessibilityLabel="إضافة للتجهيزات" hitSlop={8}>
                      {adding ? <ActivityIndicator size="small" color={colors.textOnPrimary} /> : <Ionicons name="add" size={iconSize.md} color={colors.textOnPrimary} />}
                    </TouchableOpacity>
                    <TextInput
                      style={[styles.miniInput, styles.flex1]}
                      placeholder="مثال: احجز الفندق"
                      placeholderTextColor={colors.textFaint}
                      value={checklistTitle}
                      onChangeText={setChecklistTitle}
                      textAlign="right"
                    />
                  </View>
                </>
              ) : null}
              </View>
            </View>
          ) : null}

          {isOwner ? (
            <TouchableOpacity style={styles.deleteTrip} activeOpacity={0.8} onPress={handleDeleteTrip}>
              <Ionicons name="trash-outline" size={iconSize.sm} color={colors.red} />
              <Text style={styles.deleteTripText}>حذف الرحلة</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        </ScrollView>
        {topImage.statusBar}
      </KeyboardAvoidingView>
      <TripDatesSheet
        visible={showDates}
        startDate={trip.startDate}
        endDate={trip.endDate}
        onClose={() => setShowDates(false)}
        onSave={(startDate, endDate) => confirmTripDates(trip.id, startDate, endDate)}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  notFound: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
  imageWrap: { width: '100%' },
  image: { width: '100%', height: '100%' },
  headerRow: {
    position: 'absolute',
    top: spacing.xl,
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  glassGroup: { flexDirection: 'row-reverse', gap: spacing.sm },
  body: { padding: spacing.xl },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  offlineBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 4,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    marginTop: spacing.xs,
  },
  offlineBadgeText: { color: colors.textMuted, fontSize: fontSize.tiny, fontWeight: '700' },
  presenceRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  presenceDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  presenceText: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
  subtitleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, marginTop: 4, marginBottom: spacing.md },
  hijriSubtitle: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'right', marginTop: -4, marginBottom: spacing.sm },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body },
  countdownBadge: { backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  summaryBanner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
    alignSelf: 'flex-end',
  },
  summaryBannerText: { color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700' },
  scheduleHeaderRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  mapButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownText: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '700' },
  membersRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center', marginBottom: spacing.md },
  memberChip: { alignItems: 'center', width: 52 },
  memberName: { color: colors.textMuted, fontSize: fontSize.tiny, marginTop: 4, textAlign: 'center' },
  memberRoleText: { color: colors.textFaint, fontSize: fontSize.tiny, textAlign: 'center' },
  memberLeaveRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 2 },
  inviteList: { marginBottom: spacing.md, gap: spacing.xs },
  inviteRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  inviteRowName: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  emptyMuted: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'center', paddingVertical: spacing.sm },
  tabsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginBottom: spacing.md },
  tabButton: {
    flex: 1,
    flexDirection: 'row-reverse',
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  tabButtonActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  tabText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  tabTextActive: { color: colors.primaryInk },
  deleteTrip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 44,
    marginTop: spacing.xl,
  },
  deleteTripText: { color: colors.redDark, fontSize: fontSize.body, fontWeight: '700' },
  budgetTotalButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: spacing.xs,
    minHeight: 40,
  },
  budgetTotalButtonText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
  budgetTotalRow: { marginVertical: spacing.sm },
  noDatesBanner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  noDatesText: { color: colors.textOnSoft, fontSize: fontSize.base, fontWeight: '600', flex: 1, textAlign: 'right' },
  slotHeading: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right', marginTop: spacing.sm, marginBottom: 4 },
  budgetCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  budgetHeaderRow: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginBottom: spacing.xs },
  budgetSpent: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  budgetPerPerson: { color: colors.accentDark, fontSize: fontSize.base, fontWeight: '600' },
  donutRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.md },
  donutLegend: { flex: 1, gap: spacing.sm },
  legendRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendLabel: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  legendValue: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700' },
  donutCenterValue: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  donutCenterLabel: { color: colors.textMuted, fontSize: fontSize.tiny, textAlign: 'center', marginTop: 2 },
  settleCard: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  settleTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  settleSub: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginBottom: spacing.xs },
  settleRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  settleName: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  settleAmount: { color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700' },
  settleReminderButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  settleReminderText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  expensesHeading: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right', marginBottom: spacing.xs },
  budgetItemIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    marginBottom: spacing.md,
  },
  progressFill: { height: '100%', backgroundColor: colors.primary, borderRadius: radius.pill },
  budgetItemRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingVertical: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  budgetItemAmount: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  budgetItemTextWrap: { flex: 1 },
  budgetItemLabel: { color: colors.text, fontSize: fontSize.body, textAlign: 'right' },
  budgetItemCategory: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right' },
  chipsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.small, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
  addRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  addButton: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniInput: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    color: colors.text,
    fontSize: fontSize.base,
  },
  flex1: { flex: 1 },
  amountInput: { width: 90 },
  itineraryCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  itineraryRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingVertical: 4 },
  itineraryTextWrap: { flex: 1 },
  itineraryTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  itineraryMeta: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right' },
  addItinerarySection: { gap: spacing.sm, marginTop: spacing.sm },
  checklistCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  checklistHeaderWrap: { gap: spacing.xs, marginBottom: spacing.md },
  checklistHeaderRow: { flexDirection: 'row-reverse' },
  checklistHeaderCount: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  checklistProgressTrack: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  checklistProgressFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.success },
  suggestCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  suggestIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  suggestSubtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 1 },
  checklistGroupWrap: { marginBottom: spacing.sm },
  checklistRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  checklistRow2: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  checklistTextWrap2: { flex: 1 },
  checklistDueDate: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right', marginTop: 1 },
  checklistAssignee: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checklistAssigneeDot: { width: 22, height: 22, borderRadius: 11 },
  checklistTitle: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', flex: 1 },
  checklistTitleDone: { color: colors.textFaint, textDecorationLine: 'line-through' },
  shareCodeCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  shareCodeText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right' },
});
