import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import { TOP_IMAGE_EDGES, useTopImage } from '../components/useTopImage';
import SegmentedTabs from '../components/SegmentedTabs';
import PersonAvatar from '../components/PersonAvatar';
import CountryInfoCard from '../components/CountryInfoCard';
import ChecklistItemSheet from '../components/trip/ChecklistItemSheet';
import TripInviteButtons from '../components/trip/TripInviteButtons';
import TripBudgetTab from '../components/trip/TripBudgetTab';
import TripScheduleTab from '../components/trip/TripScheduleTab';
import VisitRatingCard from '../components/trip/VisitRatingCard';
import TripInfoSheet from '../components/trip/TripInfoSheet';
import TripDatesSheet from '../components/TripDatesSheet';
import MenuSheet, { type MenuItem } from '../components/MenuSheet';
import PlanStartSheet from '../components/PlanStartSheet';
import { TripNotFound } from '../components/NotFound';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useChats } from '../context/ChatsContext';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useTripMembers } from '../hooks/useTripMembers';
import { Alert } from '../lib/alert';
import { countOf, MEMBERS, PEOPLE, TRIP_DOCUMENTS } from '../lib/arabicCount';
import { formatHijriDate } from '../lib/hijri';
import { getHijriDateEnabled } from '../lib/hijriSetting';
import { uniqueTopic } from '../lib/realtimeTopic';
import { scheduleTripReminders } from '../lib/smartReminders';
import { supabase } from '../lib/supabase';
import { findDestinationByName } from '../lib/tripDestination';
import { needPreparations, needsPhrase, otherNames, tripNeeds, withYou } from '../lib/tripPeople';
import { readSavedDocuments } from '../lib/savedTripDocuments';
import { tripDocumentsAnywhere } from '../lib/tripDocuments';
import { daysBetween, formatTripDate, formatTripDateRange, formatTripMonth, parseIsoDate, planLength, tripCountdownLabel, tripPhase } from '../lib/tripDates';
import type { ChecklistGroup, TravelerType } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Route = RouteProp<RootStackParamList, 'TripDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;
type Tab = 'schedule' | 'checklist' | 'budget';

const TABS = [
  { key: 'schedule', label: 'الجدول' },
  { key: 'checklist', label: 'التجهيز' },
  { key: 'budget', label: 'الميزانية' },
] as const;
const CHECKLIST_GROUPS: ChecklistGroup[] = ['الحجوزات', 'الشنطة', 'الأوراق', 'أخرى'];
const FACES_SHOWN = 4;
const INVITE_TITLES: Record<TravelerType, string> = {
  solo: '',
  couple: 'باقي تدعو شريكك',
  family: 'باقي تدعو عائلتك',
  group: 'باقي تدعو الشلة',
};

export default function TripDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const topImage = useTopImage(170);
  const { profile } = useAuth();
  const { allDestinations } = useContent();
  const {
    trips,
    tripsOffline,
    pendingTripWritesCount,
    addChecklistItem,
    toggleChecklistItem,
    applyTripRealtimeChange,
    sendGuideMessage,
    confirmTripDates,
    moveTripDates,
    refreshTrip,
    duplicateTrip,
  } = useAppState();
  const chats = useChats();

  const trip = trips.find((t) => t.id === route.params.tripId);
  const { members, personOf, nameOf, isFormer, isViewer, isOwner } = useTripMembers(trip);

  const [activeTab, setActiveTab] = useState<Tab>(route.params.tab ?? 'schedule');
  const [sheet, setSheet] = useState<'menu' | 'info' | 'dates' | 'copy' | null>(null);
  const [documentCount, setDocumentCount] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [hijriEnabled, setHijriEnabled] = useState(false);
  const [livePresence, setLivePresence] = useState<{ userId: string; name: string }[]>([]);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [needsVisa, setNeedsVisa] = useState(false);

  // A tap on an alert can come while the trip is already open.
  useEffect(() => {
    if (route.params.tab) setActiveTab(route.params.tab);
  }, [route.params]);

  useEffect(() => {
    getHijriDateEnabled().then(setHijriEnabled);
  }, []);

  const incompleteChecklistCount = trip ? trip.checklist.filter((c) => !c.done).length : 0;

  useEffect(() => {
    if (!trip) return;
    let cancelled = false;
    (async () => {
      // Opening a trip also keeps its documents on the phone for when there's no connection.
      const documents = profile ? await tripDocumentsAnywhere(profile.id, trip.id) : null;
      if (cancelled) return;
      if (documents) setDocumentCount(documents.length);
      const destCoord = findDestinationByName(allDestinations, trip.destination);
      const coordinate =
        destCoord && destCoord.latitude != null && destCoord.longitude != null
          ? { latitude: destCoord.latitude, longitude: destCoord.longitude, country: destCoord.country }
          : null;
      scheduleTripReminders(
        trip,
        documents?.filter((d) => d.kind === 'flight') ?? null,
        coordinate
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [trip?.id, trip?.startDate, trip?.endDate, incompleteChecklistCount]);

  // Live collaborative planning: push every itinerary/budget/checklist
  // change to other members immediately (same postgres_changes pattern as
  // the group chat).
  useEffect(() => {
    if (!trip || !profile) return;
    const channel = supabase.channel(uniqueTopic(`trip-schedule-${trip.id}`));
    for (const table of ['itinerary_items', 'budget_items', 'trip_checklist', 'trip_settlements'] as const) {
      const mine = { schema: 'public', table, filter: `trip_id=eq.${trip.id}` };
      channel
        .on('postgres_changes', { event: 'INSERT', ...mine }, ({ new: row }) => applyTripRealtimeChange(trip.id, table, 'INSERT', row))
        .on('postgres_changes', { event: 'UPDATE', ...mine }, ({ new: row }) => applyTripRealtimeChange(trip.id, table, 'UPDATE', row))
        // Supabase can't filter deletions, so they are matched by id.
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table }, ({ old: row }) => applyTripRealtimeChange(trip.id, table, 'DELETE', row));
    }
    channel.subscribe();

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

  // What changed while it was closed. People without an account have no realtime either.
  useFocusEffect(
    useCallback(() => {
      if (!trip || !profile) return;
      refreshTrip(trip.id);
      // The documents page keeps this copy up to date.
      readSavedDocuments(profile.id, trip.id).then((docs) => docs && setDocumentCount(docs.length));
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trip?.id, profile?.id])
  );

  if (!trip) {
    return <TripNotFound />;
  }

  const people = trip.people ?? [];
  const suggested: ReturnType<typeof needPreparations> = isViewer ? [] : needPreparations(trip);
  if (needsVisa && !isViewer && !trip.checklist.some((c) => c.title.includes('تأشيرة'))) {
    suggested.unshift({ group: 'الأوراق', title: 'تقديم التأشيرة قبل 14 يوم' });
  }
  const phase = tripPhase(trip);
  const hasRealDates = phase !== 'undated';
  const countdownLabel = tripCountdownLabel(trip);
  const hijriDates =
    hijriEnabled && hasRealDates
      ? [trip.startDate, trip.endDate].map((d) => formatHijriDate(parseIsoDate(d)!)).filter(Boolean).join(' إلى ')
      : '';
  const unread = chats.unreadOf('trip', trip.id);
  const editingTask = trip.checklist.find((c) => c.id === editingTaskId);

  const handleAddSuggested = async (item: (typeof suggested)[number]) => {
    if (adding) return;
    setAdding(true);
    const saved = await addChecklistItem(trip.id, { ...item, assigneeId: null, dueDate: null });
    setAdding(false);
    if (!saved) Alert.alert('ما انحفظت الإضافة', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  // A trip with others where nobody else came yet: calling them is the first step.
  const isAlone = members.length <= 1 && people.length === 0;
  const awaitsOthers = isAlone && !!trip.travelerType && trip.travelerType !== 'solo' && phase !== 'ended';

  const openMembers = () => navigation.navigate('TripMembers', { tripId: trip.id });
  const openDocuments = () => navigation.navigate('Documents', { tripId: trip.id });
  const documentsText = documentCount ? countOf(documentCount, TRIP_DOCUMENTS) : 'التذاكر والحجوزات';
  const planDays = hasRealDates ? daysBetween(trip.startDate, trip.endDate) + 1 : planLength(trip.itinerary);

  const menu: MenuItem[] = [
    ...(isOwner
      ? [
          {
            icon: 'pencil',
            label: 'غيّر الاسم أو الوجهة أو الصورة',
            detail: 'عند الكل، والجدول يبقى',
            onPress: () => setSheet('info'),
          } as const,
          {
            icon: 'calendar-outline',
            label: 'التواريخ',
            detail: hasRealDates ? formatTripDateRange(trip.startDate, trip.endDate) : 'بدون تاريخ',
            onPress: () => setSheet('dates'),
          } as const,
        ]
      : []),
    { icon: 'document-text-outline', label: 'المستندات', detail: documentsText, onPress: openDocuments },
    {
      icon: 'people-outline',
      label: 'الأعضاء والدعوة',
      detail: people.length > 0 ? countOf(members.length + people.length, PEOPLE) : countOf(members.length, MEMBERS),
      onPress: openMembers,
    },
    { icon: 'copy-outline', label: 'سوّ نسخة منها', detail: 'نفس الجدول والتجهيز بتاريخ جديد', onPress: () => setSheet('copy') },
    { icon: 'exit-outline', label: 'اطلع من الرحلة', danger: true, onPress: () => navigation.navigate('TripMembers', { tripId: trip.id, leave: true }) },
  ];

  const handleCopy = async (startDate: string | null) => {
    const copy = await duplicateTrip(trip.id, startDate);
    if (!copy) {
      Alert.alert('ما قدرنا ننسخ الرحلة', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    setSheet(null);
    navigation.navigate('TripDetail', { tripId: copy.trip.id });
    if (copy.leftOut > 0) {
      Alert.alert(
        'الرحلة الجديدة جاهزة',
        `${copy.leftOut === 1 ? 'واحد من ربعك مو' : `${countOf(copy.leftOut, PEOPLE)} مو`} من أصدقائك في التطبيق، فما انضاف. أرسل له رابط الدعوة.`
      );
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={TOP_IMAGE_EDGES}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView {...topImage.scrollProps} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={topImage.imageStyle}>
          <Image source={trip.coverImage} style={styles.image} />
          <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(8,10,20,0.8)']} style={styles.shade} />
          <View style={styles.heading}>
            <Text style={styles.title} numberOfLines={2} maxFontSizeMultiplier={1.2}>{trip.title}</Text>
            <TouchableOpacity
              style={styles.datesRow}
              activeOpacity={0.7}
              hitSlop={10}
              disabled={!isOwner}
              accessibilityRole={isOwner ? 'button' : 'text'}
              accessibilityLabel={isOwner ? 'تعديل تواريخ الرحلة' : undefined}
              onPress={() => setSheet('dates')}
            >
              <Text style={styles.dates} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                {hasRealDates ? formatTripDateRange(trip.startDate, trip.endDate) : 'بدون تاريخ'}
              </Text>
              {isOwner ? <Ionicons name="pencil" size={iconSize.xs} color="#fff" /> : null}
              {countdownLabel ? (
                <View style={styles.countdownBadge}>
                  <Text style={styles.countdownText} maxFontSizeMultiplier={1.2}>{countdownLabel}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          </View>
          <View style={[styles.headerRow, topImage.buttonsStyle]}>
            <BackButton variant="overlay" onPress={() => navigation.goBack()} />
            <View style={styles.headerButtons}>
              <View>
                <HeaderButton
                  variant="overlay"
                  icon="chatbubble-ellipses-outline"
                  label={unread > 0 ? `محادثة الرحلة، ${unread} جديدة` : 'محادثة الرحلة'}
                  onPress={() => navigation.navigate('GroupChat', { tripId: trip.id }, { pop: true })}
                />
                {unread > 0 ? (
                  <View style={styles.unread} pointerEvents="none">
                    <Text style={styles.unreadText} maxFontSizeMultiplier={1}>{unread > 99 ? '99+' : unread}</Text>
                  </View>
                ) : null}
              </View>
              <HeaderButton variant="overlay" icon="ellipsis-horizontal" label="خيارات الرحلة" onPress={() => setSheet('menu')} />
            </View>
          </View>
        </View>

        <View style={styles.body}>
          <TouchableOpacity style={styles.membersRow} activeOpacity={0.7} accessibilityRole="button" onPress={openMembers}>
            <View style={styles.faces}>
              {members.slice(0, FACES_SHOWN).map((member, index) => (
                <View key={member.id} style={[styles.face, index > 0 && styles.faceOver]}>
                  <PersonAvatar avatarUrl={member.avatarUrl} name={member.name} size={32} />
                </View>
              ))}
            </View>
            <Text style={styles.membersText} numberOfLines={2} maxFontSizeMultiplier={1.4}>{!isAlone ? withYou(otherNames(trip, profile?.id)) : awaitsOthers ? 'أنت بس للحين' : 'رحلتك لحالك'}</Text>
            {awaitsOthers ? (
              <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textMuted} />
            ) : (
              <View style={styles.inviteButton}>
                <Ionicons name="person-add-outline" size={iconSize.sm} color={colors.textOnSoft} />
                <Text style={styles.inviteText}>دعوة</Text>
              </View>
            )}
          </TouchableOpacity>

          {awaitsOthers ? (
            <View style={styles.inviteCard}>
              <Text style={styles.inviteCardTitle}>{INVITE_TITLES[trip.travelerType ?? 'group']}</Text>
              <Text style={styles.inviteCardText}>يشوفون الجدول ويضيفون معك، والرابط يفتح لهم الرحلة على طول.</Text>
              <TripInviteButtons trip={trip} />
            </View>
          ) : null}

          {tripsOffline || pendingTripWritesCount > 0 ? (
            <View style={styles.offlineBadge}>
              <Ionicons name={tripsOffline ? 'cloud-offline-outline' : 'sync-outline'} size={iconSize.sm} color={colors.textMuted} />
              <Text style={styles.offlineText}>
                {tripsOffline ? 'ما فيه نت. هذي آخر نسخة محفوظة' : 'فيه تغييرات ما انرفعت، بترفع لما يرجع النت'}
              </Text>
            </View>
          ) : null}
          {hijriDates ? <Text style={styles.hijri}>{hijriDates}</Text> : null}
          {livePresence.length > 0 ? (
            <View style={styles.presenceRow}>
              <View style={styles.presenceDot} />
              <Text style={styles.presenceText}>يشوفون الرحلة الحين: {livePresence.map((p) => p.name).join('، ')}</Text>
            </View>
          ) : null}
          {phase === 'ended' ? (
            <TouchableOpacity
              style={styles.summaryBanner}
              activeOpacity={0.85}
              accessibilityRole="button"
              onPress={() => navigation.navigate('TripSummary', { tripId: trip.id })}
            >
              <Ionicons name="sparkles-outline" size={iconSize.md} color={colors.accentDark} />
              <Text style={styles.summaryBannerText}>شوف ملخص الرحلة</Text>
              <Ionicons name="chevron-back" size={iconSize.sm} color={colors.accentDark} />
            </TouchableOpacity>
          ) : null}

          {activeTab === 'schedule' ? <VisitRatingCard trip={trip} /> : null}

          <View style={styles.tabs}>
            <SegmentedTabs tabs={TABS} value={activeTab} onChange={setActiveTab} />
          </View>

          {activeTab === 'schedule' ? (
            <TripScheduleTab
              trip={trip}
              openOn={route.params}
              canEdit={!isViewer}
              isOwner={isOwner}
              nameOf={nameOf}
              onSetDates={() => setSheet('dates')}
            />
          ) : null}
          {activeTab === 'budget' ? (
            <TripBudgetTab trip={trip} canEdit={!isViewer} isOwner={isOwner} personOf={personOf} nameOf={nameOf} isFormer={isFormer} />
          ) : null}
          {activeTab === 'checklist' ? (
            <View>
              <CountryInfoCard
                country={findDestinationByName(allDestinations, trip.destination)?.country ?? ''}
                onInfoLoaded={(info) => setNeedsVisa(info.visaStatus === 'required')}
              />
              <TouchableOpacity style={styles.documentsRow} activeOpacity={0.7} accessibilityRole="button" onPress={openDocuments}>
                <Ionicons name="document-text-outline" size={iconSize.md} color={colors.primaryInk} />
                <Text style={styles.documentsLabel}>المستندات</Text>
                <Text style={styles.documentsCount}>{documentsText}</Text>
                <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textFaint} />
              </TouchableOpacity>
              <View style={styles.checklistCard}>
              {trip.checklist.length > 0 ? (
                <View style={styles.checklistHeaderWrap}>
                  <View style={styles.checklistHeaderRow}>
                    <Text style={styles.checklistHeaderCount}>
                      {trip.checklist.filter((c) => c.done).length} من {trip.checklist.length}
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
                  sendGuideMessage(
                    `اقترح لي قائمة تجهيز لرحلة ${trip.destination}${month ? ` في ${month}` : ''}${needsPhrase(tripNeeds(trip))}`
                  );
                  navigation.navigate('GuideChat');
                }}
              >
                <View style={styles.suggestIcon}>
                  <Ionicons name="sparkles" size={iconSize.sm} color={colors.textOnPrimary} />
                </View>
                <View style={styles.flex1}>
                  <Text style={styles.suggestTitle}>
                    اقترح لي قائمة تناسب {trip.destination}{formatTripMonth(trip.startDate) ? ` في ${formatTripMonth(trip.startDate)}` : ''}
                  </Text>
                  <Text style={styles.suggestSubtitle} numberOfLines={1}>اسأل سند عن أغراض تناسب وجهتك وموسمك</Text>
                </View>
              </TouchableOpacity>

              {suggested.length > 0 ? (
                <View style={styles.needs}>
                  <Text style={styles.needsTitle}>يناسب رحلتك، اضغط وينضاف</Text>
                  <View style={styles.needsRow}>
                    {suggested.map((item) => (
                      <TouchableOpacity
                        key={item.title}
                        style={styles.needChip}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={`أضف ${item.title} للتجهيز`}
                        disabled={adding}
                        onPress={() => handleAddSuggested(item)}
                      >
                        <Ionicons name="add" size={iconSize.sm} color={colors.primaryInk} />
                        <Text style={styles.needText}>{item.title}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ) : null}

              {CHECKLIST_GROUPS.map((group) => {
                const items = trip.checklist.filter((c) => c.group === group);
                if (items.length === 0) return null;
                const done = items.filter((i) => i.done).length;
                return (
                  <View key={group} style={styles.checklistGroupWrap}>
                    <Text style={styles.slotHeading}>{group} · {done}/{items.length}</Text>
                    {items.map((item) => {
                      const assignee = members.find((m) => m.id === item.assigneeId);
                      const person = people.find((p) => p.id === item.personId);
                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={styles.checklistRow2}
                          activeOpacity={0.7}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: item.done, disabled: isViewer }}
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
                            {assignee || person || item.dueDate ? (
                              <Text style={styles.checklistMeta}>
                                {[
                                  person ? `يخص ${person.name}` : null,
                                  assignee ? (assignee.id === profile?.id ? 'عليك' : `على ${assignee.name}`) : null,
                                  item.dueDate ? `قبل ${formatTripDate(item.dueDate)}` : null,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </Text>
                            ) : null}
                          </View>
                          {!isViewer ? (
                            <TouchableOpacity
                              style={styles.checklistEdit}
                              onPress={() => setEditingTaskId(item.id)}
                              activeOpacity={0.7}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={`مين عليه ${item.title} ومتى`}
                            >
                              {assignee ? (
                                <PersonAvatar avatarUrl={assignee.avatarUrl} name={assignee.name} size={28} />
                              ) : (
                                <Ionicons name="person-add-outline" size={iconSize.sm} color={colors.textMuted} />
                              )}
                            </TouchableOpacity>
                          ) : assignee ? (
                            <PersonAvatar avatarUrl={assignee.avatarUrl} name={assignee.name} size={28} />
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                );
              })}
              {trip.checklist.length === 0 ? <Text style={styles.emptyMuted}>ما فيه مهام للحين</Text> : null}

              {!isViewer ? (
                  <TouchableOpacity style={styles.addTask} activeOpacity={0.8} accessibilityRole="button" onPress={() => setEditingTaskId('new')}>
                    <Ionicons name="add" size={iconSize.md} color={colors.primaryInk} />
                    <Text style={styles.addTaskText}>أضف مهمة</Text>
                  </TouchableOpacity>
              ) : null}
              </View>
            </View>
          ) : null}
        </View>
        </ScrollView>
        {topImage.statusBar}
      </KeyboardAvoidingView>
      {editingTask || editingTaskId === 'new' ? (
        <ChecklistItemSheet
          key={editingTaskId}
          trip={trip}
          item={editingTask}
          groups={CHECKLIST_GROUPS}
          members={members}
          nameOf={nameOf}
          onClose={() => setEditingTaskId(null)}
        />
      ) : null}
      {sheet === 'menu' ? <MenuSheet title={trip.title} items={menu} onClose={() => setSheet(null)} /> : null}
      {sheet === 'info' ? <TripInfoSheet trip={trip} onClose={() => setSheet(null)} /> : null}
      {sheet === 'copy' ? <PlanStartSheet title={trip.title} days={planDays} onStart={handleCopy} onClose={() => setSheet(null)} /> : null}
      <TripDatesSheet
        visible={sheet === 'dates'}
        startDate={trip.startDate}
        endDate={trip.endDate}
        onClose={() => setSheet(null)}
        planDays={planDays}
        hasSchedule={trip.itinerary.some((i) => i.itemDate) || trip.checklist.some((c) => c.dueDate && !c.done)}
        onSave={(startDate, endDate) => confirmTripDates(trip.id, startDate, endDate)}
        onMove={(startDate, endDate, days) => moveTripDates(trip.id, startDate, endDate, days)}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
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
  shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 120 },
  heading: { position: 'absolute', left: spacing.gutter, right: spacing.gutter, bottom: spacing.md },
  title: { color: '#fff', fontSize: fontSize.heading, fontWeight: '700', textAlign: 'right' },
  datesRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, marginTop: 2 },
  dates: { color: '#fff', fontSize: fontSize.body, fontWeight: '600', flexShrink: 1 },
  countdownBadge: { backgroundColor: colors.accentSoft, borderRadius: radius.tag, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  countdownText: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '700' },
  headerButtons: { flexDirection: 'row-reverse', gap: spacing.sm },
  unread: {
    position: 'absolute',
    top: -4,
    left: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderWidth: 1.5,
    borderColor: '#fff',
  },
  unreadText: { color: '#fff', fontSize: 11, lineHeight: 14, fontWeight: '700' },
  body: { paddingHorizontal: spacing.gutter, paddingTop: spacing.md, paddingBottom: spacing.xxl },
  membersRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  faces: { flexDirection: 'row-reverse' },
  face: { borderRadius: 18, borderWidth: 2, borderColor: colors.background },
  faceOver: { marginRight: -spacing.sm },
  membersText: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  inviteButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.tag,
    backgroundColor: colors.primarySoft,
  },
  inviteCard: {
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  inviteCardTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  inviteCardText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginBottom: spacing.xs },
  inviteText: { color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700' },
  offlineBadge: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.tag,
    backgroundColor: colors.surfaceAlt,
  },
  offlineText: { flex: 1, color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
  hijri: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.xs },
  presenceRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  presenceText: { flex: 1, color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
  summaryBanner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.accentSoft,
  },
  summaryBannerText: { flex: 1, color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  tabs: { marginVertical: spacing.md },
  presenceDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.success },
  emptyMuted: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'center', paddingVertical: spacing.sm },
  slotHeading: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right', marginTop: spacing.sm, marginBottom: 4 },
  flex1: { flex: 1 },
  addTask: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 48,
    marginTop: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.primarySoft,
  },
  addTaskText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  documentsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  documentsLabel: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  documentsCount: { flexShrink: 1, color: colors.textMuted, fontSize: fontSize.small },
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
  needs: { gap: spacing.sm, marginBottom: spacing.md },
  needsTitle: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right' },
  needsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  needChip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    maxWidth: '100%',
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  needText: { flexShrink: 1, color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  checklistGroupWrap: { marginBottom: spacing.sm },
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
  checklistMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 1 },
  checklistEdit: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  checklistTitle: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', flex: 1 },
  checklistTitleDone: { color: colors.textFaint, textDecorationLine: 'line-through' },
});
