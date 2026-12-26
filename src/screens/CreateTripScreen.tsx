import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Platform,
  KeyboardAvoidingView,
  type ImageSourcePropType,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Alert } from '../lib/alert';
import RtlScrollRow from '../components/RtlScrollRow';
import { Ionicons } from '@expo/vector-icons';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { consumeTripDraft, storeTripDraft } from '../lib/tripDraft';
import PersonAvatar from '../components/PersonAvatar';
import { countOf, MEMBERS } from '../lib/arabicCount';
import { countDays, formatTripDate, formatTripDateRange, parseIsoDate, toIsoDate as formatDate } from '../lib/tripDates';
import DaysStepper from '../components/DaysStepper';
import { cleanCityName, findDestinationByName, MAX_CITY_LENGTH, NEUTRAL_COVER } from '../lib/tripDestination';
import { missesTrip, scheduleItem, suggestedDay } from '../lib/tripItem';
import { needPreparations, needsPhrase } from '../lib/tripPeople';
import { foldArabic } from '../lib/arabic';
import type { RootStackParamList } from '../navigation/types';
import {
  TRAVELER_TYPE_LABELS,
  TRIP_NEED_LABELS,
  type TravelerType,
  type TripNeed,
  type TripDatesMode,
} from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'CreateTrip'>;
/** A city from our list, or one that was typed: no id then. */
type TripCity = { id: string | null; name: string; image: ImageSourcePropType };

const MONTH_NAMES = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

const TRAVELER_TYPES: TravelerType[] = ['solo', 'couple', 'family', 'group'];
const NEEDS: TripNeed[] = ['kids_under_5', 'elderly', 'wheelchair'];

export default function CreateTripScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors, scheme } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { friends, trips, createTrip, addSameGroup, addChecklistItem, addItineraryItem, sendGuideMessage } = useAppState();
  const { destinations } = useContent();
  const { isGuest, requireAccount } = useRequireAccount();

  const preselectedDestinationId = route.params?.destinationId;
  const { profile } = useAuth();
  // An earlier trip whose people come along.
  const groupTrip = trips.find((t) => t.id === route.params?.sameGroupAs);
  const groupIds = (groupTrip?.memberIds ?? []).filter((id) => id !== profile?.id);

  // From «أضف لرحلتي» on a place or an event.
  const adding = route.params?.adding;

  // Step 1: وين؟
  const [query, setQuery] = useState('');
  const [destination, setDestination] = useState<TripCity | null>(() => {
    const listed = destinations.find((d) => d.id === preselectedDestinationId);
    const name = cleanCityName(adding?.cityName ?? '');
    if (listed || !name) return listed ?? null;
    return findDestinationByName(destinations, name) ?? { id: null, name, image: NEUTRAL_COVER };
  });
  const [step, setStep] = useState(destination ? 2 : 1);

  // Step 2: متى؟
  const [datesMode, setDatesMode] = useState<TripDatesMode | null>(route.params?.startDate ? 'exact' : null);
  const [startDate, setStartDate] = useState<Date | null>(() => parseIsoDate(route.params?.startDate));
  const [endDate, setEndDate] = useState<Date | null>(() => parseIsoDate(route.params?.endDate));
  const [activePicker, setActivePicker] = useState<'start' | 'end' | null>(null);
  const [flexibleMonthIndex, setFlexibleMonthIndex] = useState<number | null>(null);
  const [flexibleDays, setFlexibleDays] = useState(5);

  // Step 3: مين معك؟
  const [travelerType, setTravelerType] = useState<TravelerType | null>(
    groupTrip ? (groupTrip.travelerType && groupTrip.travelerType !== 'solo' ? groupTrip.travelerType : 'group') : null
  );
  const [needs, setNeeds] = useState<TripNeed[]>([]);
  const [showInviteList, setShowInviteList] = useState(false);
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);

  const [suggestItinerary, setSuggestItinerary] = useState(true);
  const [creating, setCreating] = useState(false);

  // Back from signing up: what they picked as a guest. The destination is set
  // apart, since the list may still be loading.
  const [draftDestinationId, setDraftDestinationId] = useState<string | null>(null);
  const resumeDraft = !!route.params?.draft;
  useEffect(() => {
    if (!resumeDraft) return;
    consumeTripDraft().then((draft) => {
      if (!draft) return;
      if (draft.city) setDestination({ id: draft.destinationId, name: draft.city, image: NEUTRAL_COVER });
      setDraftDestinationId(draft.destinationId);
      setDatesMode(draft.datesMode);
      setStartDate(draft.startDate ? new Date(draft.startDate) : null);
      setEndDate(draft.endDate ? new Date(draft.endDate) : null);
      setFlexibleMonthIndex(draft.flexibleMonthIndex);
      setFlexibleDays(draft.flexibleDays);
      setTravelerType(draft.travelerType);
      setNeeds(draft.needs);
      setSuggestItinerary(draft.suggestItinerary);
      setStep(4);
    });
  }, [resumeDraft]);
  useEffect(() => {
    if (!draftDestinationId) return;
    const match = destinations.find((d) => d.id === draftDestinationId);
    if (!match) return;
    setDestination(match);
    setDraftDestinationId(null);
  }, [draftDestinationId, destinations]);

  const currentMonth = new Date().getMonth() + 1;
  const seasonalSuggestions = destinations.filter((d) => d.bestMonths.includes(currentMonth)).slice(0, 6);
  const typedCity = cleanCityName(query);
  const search = foldArabic(typedCity);
  const searchResults = search
    ? destinations.filter((d) => foldArabic(d.name).includes(search) || foldArabic(d.country).includes(search))
    : [];
  // Anything else typed is a city of its own, once there's enough of it to be one.
  const listedCity = findDestinationByName(destinations, typedCity);
  const canUseTyped = typedCity.length >= 2 && /\p{L}/u.test(typedCity) && !listedCity;

  const chooseCity = (city: TripCity) => {
    setDestination(city);
    setQuery('');
    setStep(2);
  };
  const chooseTyped = () => chooseCity({ id: null, name: typedCity, image: NEUTRAL_COVER });

  const toggleNeed = (need: TripNeed) => {
    setNeeds((prev) => (prev.includes(need) ? prev.filter((n) => n !== need) : [...prev, need]));
  };

  const toggleFriend = (id: string) => {
    setSelectedFriendIds((prev) => (prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]));
  };

  const dateSummary = useMemo(() => {
    if (datesMode === 'exact' && startDate && endDate) return formatTripDateRange(formatDate(startDate), formatDate(endDate));
    if (datesMode === 'flexible' && flexibleMonthIndex !== null) return `${MONTH_NAMES[flexibleMonthIndex]} · ${countDays(flexibleDays)}`;
    if (datesMode === 'vote') return `خل الشلة تصوّت · ${countDays(flexibleDays)}`;
    return null;
  }, [datesMode, startDate, endDate, flexibleMonthIndex, flexibleDays]);

  const addingMissed =
    !!adding &&
    datesMode === 'exact' &&
    !!startDate &&
    !!endDate &&
    missesTrip({ startDate: formatDate(startDate), endDate: formatDate(endDate) }, adding);

  const whoSummary = travelerType ? TRAVELER_TYPE_LABELS[travelerType] : null;

  const canSubmit = !!destination && !!datesMode && (datesMode !== 'exact' || (!!startDate && !!endDate)) && !!travelerType && !creating;

  const buildTitle = () => {
    if (!destination) return 'رحلة جديدة';
    const suffix = travelerType === 'group' ? ' مع الشلة' : travelerType === 'couple' ? ' مع شريكي' : travelerType === 'family' ? ' مع العائلة' : '';
    return `رحلة ${destination.name}${suffix}`;
  };

  const handleSubmit = () => {
    if (!canSubmit || !destination || !datesMode || !travelerType) return;
    requireAccount('saveTrip', handleCreate, () =>
      storeTripDraft({
        destinationId: destination.id,
        city: destination.name,
        datesMode,
        startDate: startDate?.toISOString() ?? null,
        endDate: endDate?.toISOString() ?? null,
        flexibleMonthIndex,
        flexibleDays,
        travelerType,
        needs,
        suggestItinerary,
      })
    );
  };

  const handleCreate = async () => {
    if (!canSubmit || !destination) return;
    // Asked only of a family, and the answer stays when the choice changes.
    const familyNeeds = travelerType === 'family' ? needs : [];
    // Friends are picked for a group only, and stay ticked when the choice changes.
    const memberIds = travelerType === 'group' ? selectedFriendIds : [];
    setCreating(true);
    const trip = await createTrip({
      title: buildTitle(),
      destination: destination.name,
      coverImage: destination.image,
      startDate: datesMode === 'exact' && startDate ? formatDate(startDate) : '—',
      endDate: datesMode === 'exact' && endDate ? formatDate(endDate) : '—',
      memberIds,
      budgetTotal: 0,
      travelerType,
      needs: familyNeeds,
      datesMode,
      flexibleMonth: datesMode === 'flexible' && flexibleMonthIndex !== null ? MONTH_NAMES[flexibleMonthIndex] : null,
      flexibleDays: datesMode === 'exact' ? null : flexibleDays,
    });
    if (!trip) {
      setCreating(false);
      Alert.alert('ما قدرنا ننشئ الرحلة', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    if (groupTrip && travelerType !== 'solo') {
      const missing = groupIds.filter((id) => !memberIds.includes(id)).length;
      const added = missing > 0 ? await addSameGroup(groupTrip.id, trip.id) : 0;
      if (missing > 0 && !added) Alert.alert('ما قدرنا نضيف الشلة', 'رحلتك جاهزة. أرسل لهم الدعوة من هذي الصفحة.');
      else if (added !== null && added < missing) Alert.alert('ما انضاف كل الشلة', `انضاف ${added} من ${missing}. أرسل للباقين الدعوة من هذي الصفحة.`);
    }
    if (adding && missesTrip(trip, adding)) {
      Alert.alert('هالفعالية مو بتواريخ رحلتك', `انحفظت الرحلة بدون «${adding.title}».`);
    } else if (adding && !(await addItineraryItem(trip.id, scheduleItem(adding, suggestedDay(trip, adding), null)))) {
      Alert.alert(`ما انضاف «${adding.title}»`, 'رحلتك محفوظة. حاول مرة ثانية من صفحته.');
    }
    // One that doesn't save is still suggested on the checklist.
    await Promise.all(
      needPreparations(trip).map((item) => addChecklistItem(trip.id, { ...item, assigneeId: null, dueDate: null }))
    );
    setCreating(false);

    const guideQuestion = suggestItinerary
      ? `خطط لي جدول مبدئي لرحلة إلى ${destination.name}` +
        (dateSummary ? ` (${dateSummary})` : '') +
        (travelerType ? `، ${TRAVELER_TYPE_LABELS[travelerType]}` : '') +
        needsPhrase(familyNeeds)
      : undefined;

    // Asked when they open سند from there: inviting people comes first.
    if (travelerType !== 'solo') {
      navigation.replace('TripReady', { tripId: trip.id, guideQuestion });
      return;
    }

    if (guideQuestion) {
      sendGuideMessage(guideQuestion);
      navigation.replace('GuideChat');
      return;
    }

    if (datesMode === 'vote') {
      navigation.replace('TripDatesVote', { tripId: trip.id });
      return;
    }

    navigation.replace('TripDetail', { tripId: trip.id });
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>رحلة جديدة</Text>
        <HeaderSpacer />
      </View>

      <View style={styles.progressRow}>
        {[1, 2, 3].map((n) => (
          <View key={n} style={[styles.progressSegment, n <= step && styles.progressSegmentActive]} />
        ))}
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {groupTrip && groupIds.length > 0 ? (
          <View style={styles.groupNote}>
            <Ionicons name="people" size={iconSize.sm} color={colors.textOnSoft} />
            <Text style={styles.groupNoteText}>
              مع نفس شلة «{groupTrip.title}» ({countOf(groupIds.length + 1, MEMBERS)}). بنضيفهم لك أول ما تنشئ الرحلة
            </Text>
          </View>
        ) : null}

        {adding ? (
          <View style={styles.groupNote}>
            <Ionicons name={adding.event ? 'calendar' : 'location'} size={iconSize.sm} color={colors.textOnSoft} />
            <Text style={styles.groupNoteText}>{addingMissed ? 'هالفعالية مو بتواريخ رحلتك' : `بنضيف ${adding.title} لها`}</Text>
          </View>
        ) : null}

        {/* Step 1: وين؟ */}
        <View style={styles.questionCard}>
          <TouchableOpacity
            style={styles.questionHeader}
            activeOpacity={destination ? 0.7 : 1}
            onPress={() => destination && setStep(1)}
          >
            <Text style={styles.questionTitle}>١. وين؟</Text>
            {destination ? <Ionicons name="pencil" size={iconSize.sm} color={colors.textMuted} /> : null}
          </TouchableOpacity>

          {destination && step !== 1 ? (
            <View style={styles.summaryChip}>
              <Ionicons name="location" size={iconSize.xs} color={colors.primaryInk} />
              <Text style={styles.summaryChipText}>{destination.name}</Text>
            </View>
          ) : (
            <>
              <TextInput
                style={styles.input}
                placeholder="ابحث عن مدينة أو دولة"
                placeholderTextColor={colors.textFaint}
                value={query}
                onChangeText={setQuery}
                textAlign="right"
                clearButtonMode="while-editing"
                maxLength={MAX_CITY_LENGTH + 10}
                returnKeyType="done"
                onSubmitEditing={() => {
                  if (listedCity) chooseCity(listedCity);
                  else if (canUseTyped && searchResults.length === 0) chooseTyped();
                }}
              />
              {searchResults.length > 0 || canUseTyped ? (
                <View style={styles.resultsList}>
                  {searchResults.map((d) => (
                    <TouchableOpacity
                      key={d.id}
                      style={styles.resultRow}
                      activeOpacity={0.8}
                      onPress={() => chooseCity(d)}
                    >
                      <Text style={styles.resultRowText}>{d.name} · {d.country}</Text>
                    </TouchableOpacity>
                  ))}
                  {canUseTyped ? (
                    <TouchableOpacity style={styles.typedCity} activeOpacity={0.8} accessibilityRole="button" onPress={chooseTyped}>
                      <Ionicons name="location" size={iconSize.md} color={colors.textOnSoft} />
                      <View style={styles.flex}>
                        <Text style={styles.typedCityName}>رحلة إلى «{typedCity}»</Text>
                        <Text style={styles.typedCityNote}>مو في قائمتنا، وتقدر تخطط لها عادي</Text>
                      </View>
                      <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textOnSoft} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : (
                <>
                  <Text style={styles.subLabel}>اقتراحات حسب الموسم</Text>
                  <View style={styles.chipsWrap}>
                    {seasonalSuggestions.map((d) => (
                      <TouchableOpacity
                        key={d.id}
                        style={styles.chip}
                        activeOpacity={0.8}
                        onPress={() => chooseCity(d)}
                      >
                        <Text style={styles.chipText}>{d.name}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}
              <TouchableOpacity
                style={styles.helpLink}
                hitSlop={12}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('GuideChat')}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={iconSize.xs} color={colors.primaryInk} />
                <Text style={styles.helpLinkText}>مو متأكد، ساعدني</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Step 2: متى؟ */}
        {destination ? (
          <View style={styles.questionCard}>
            <TouchableOpacity
              style={styles.questionHeader}
              activeOpacity={datesMode ? 0.7 : 1}
              onPress={() => datesMode && setStep(2)}
            >
              <Text style={styles.questionTitle}>٢. متى؟</Text>
              {datesMode ? <Ionicons name="pencil" size={iconSize.sm} color={colors.textMuted} /> : null}
            </TouchableOpacity>

            {datesMode && step !== 2 ? (
              <View style={styles.summaryChip}>
                <Ionicons name="calendar" size={iconSize.xs} color={colors.primaryInk} />
                <Text style={styles.summaryChipText}>{dateSummary}</Text>
              </View>
            ) : (
              <>
                <View style={styles.optionsRow}>
                  {([
                    ['exact', 'تواريخ محددة'],
                    ['flexible', 'مرن'],
                    ['vote', 'خل الشلة تصوّت'],
                  ] as const).map(([mode, label]) => (
                    <TouchableOpacity
                      key={mode}
                      style={[styles.optionCard, datesMode === mode && styles.optionCardActive]}
                      activeOpacity={0.8}
                      onPress={() => setDatesMode(mode)}
                    >
                      <Text style={[styles.optionCardText, datesMode === mode && styles.optionCardTextActive]}>{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {datesMode === 'exact' ? (
                  <View style={styles.dateRow}>
                    <View style={styles.dateField}>
                      <TouchableOpacity style={styles.input} activeOpacity={0.8} onPress={() => setActivePicker('start')}>
                        <Text style={startDate ? styles.dateValue : styles.datePlaceholder}>
                          {startDate ? formatTripDate(formatDate(startDate)) : 'تاريخ البداية'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.dateField}>
                      <TouchableOpacity style={styles.input} activeOpacity={0.8} onPress={() => setActivePicker('end')}>
                        <Text style={endDate ? styles.dateValue : styles.datePlaceholder}>
                          {endDate ? formatTripDate(formatDate(endDate)) : 'تاريخ العودة'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}

                {activePicker ? (
                  <DateTimePicker
                    value={(activePicker === 'start' ? startDate : endDate ?? startDate) ?? new Date()}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'inline' : 'default'}
                    locale="ar"
                    themeVariant={scheme}
                    minimumDate={activePicker === 'end' && startDate ? startDate : undefined}
                    onChange={(_e, selected) => {
                      if (Platform.OS === 'android') setActivePicker(null);
                      if (!selected) return;
                      if (activePicker === 'start') {
                        setStartDate(selected);
                        if (endDate && endDate < selected) setEndDate(selected);
                      } else {
                        setEndDate(selected);
                      }
                    }}
                  />
                ) : null}
                {activePicker && Platform.OS === 'ios' ? (
                  <TouchableOpacity
                    style={styles.pickerDoneButton}
                    onPress={() => {
                      // The calendar reports nothing until a day is tapped, so
                      // keep the day it's showing.
                      if (activePicker === 'start') setStartDate((current) => current ?? new Date());
                      else setEndDate((current) => current ?? startDate ?? new Date());
                      setActivePicker(null);
                    }}
                  >
                    <Text style={styles.pickerDoneText}>تم</Text>
                  </TouchableOpacity>
                ) : null}

                {datesMode === 'flexible' ? (
                  <>
                    <Text style={styles.subLabel}>الشهر</Text>
                    <RtlScrollRow contentContainerStyle={styles.chipsRowScroll}>
                      {MONTH_NAMES.map((m, i) => (
                        <TouchableOpacity
                          key={m}
                          style={[styles.chip, flexibleMonthIndex === i && styles.chipActive]}
                          activeOpacity={0.8}
                          onPress={() => setFlexibleMonthIndex(i)}
                        >
                          <Text style={[styles.chipText, flexibleMonthIndex === i && styles.chipTextActive]}>{m}</Text>
                        </TouchableOpacity>
                      ))}
                    </RtlScrollRow>
                  </>
                ) : null}

                {datesMode === 'flexible' || datesMode === 'vote' ? (
                  <>
                    <Text style={styles.subLabel}>عدد الأيام</Text>
                    <View style={styles.stepperRow}>
                      <DaysStepper value={flexibleDays} max={30} onChange={setFlexibleDays} />
                    </View>
                  </>
                ) : null}

                {(datesMode === 'vote' ||
                  (datesMode === 'exact' && startDate && endDate) ||
                  (datesMode === 'flexible' && flexibleMonthIndex !== null)) ? (
                  <TouchableOpacity style={styles.confirmStepButton} activeOpacity={0.85} onPress={() => setStep(3)}>
                    <Text style={styles.confirmStepText}>التالي</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {/* Step 3: مين معك؟ */}
        {destination && datesMode ? (
          <View style={styles.questionCard}>
            <TouchableOpacity
              style={styles.questionHeader}
              activeOpacity={travelerType ? 0.7 : 1}
              onPress={() => travelerType && setStep(3)}
            >
              <Text style={styles.questionTitle}>٣. مين معك؟</Text>
              {travelerType ? <Ionicons name="pencil" size={iconSize.sm} color={colors.textMuted} /> : null}
            </TouchableOpacity>

            {travelerType && step !== 3 ? (
              <View style={styles.summaryChip}>
                <Ionicons name="people" size={iconSize.xs} color={colors.primaryInk} />
                <Text style={styles.summaryChipText}>{whoSummary}</Text>
              </View>
            ) : (
              <>
                <View style={styles.whoGrid}>
                  {TRAVELER_TYPES.map((t) => (
                    <TouchableOpacity
                      key={t}
                      style={[styles.whoCard, travelerType === t && styles.optionCardActive]}
                      activeOpacity={0.8}
                      onPress={() => {
                        setTravelerType(t);
                        setShowInviteList(t === 'group');
                      }}
                    >
                      <Text style={[styles.optionCardText, travelerType === t && styles.optionCardTextActive]}>
                        {TRAVELER_TYPE_LABELS[t]}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {travelerType === 'family' ? (
                  <>
                    <Text style={styles.subLabel}>فيه احتياج خاص؟</Text>
                    <View style={styles.chipsWrap}>
                      {NEEDS.map((n) => (
                        <TouchableOpacity
                          key={n}
                          style={[styles.chip, needs.includes(n) && styles.chipActive]}
                          activeOpacity={0.8}
                          onPress={() => toggleNeed(n)}
                        >
                          <Text style={[styles.chipText, needs.includes(n) && styles.chipTextActive]}>{TRIP_NEED_LABELS[n]}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                ) : null}

                {travelerType === 'group' ? (
                  <>
                    <TouchableOpacity
                      style={styles.helpLink}
                      hitSlop={12}
                      activeOpacity={0.7}
                      onPress={() => setShowInviteList((v) => !v)}
                    >
                      <Ionicons name="person-add-outline" size={iconSize.xs} color={colors.primaryInk} />
                      <Text style={styles.helpLinkText}>ادعُ الشلة الحين</Text>
                    </TouchableOpacity>
                    {showInviteList ? (
                      <View style={styles.friendsList}>
                        {friends.length === 0 ? (
                          <Text style={styles.emptyMuted}>ما عندك أصدقاء في التطبيق للحين. بعد ما تنشئ الرحلة نعطيك دعوة ترسلها لهم بالواتساب.</Text>
                        ) : (
                          friends.map((friend) => {
                            const selected = selectedFriendIds.includes(friend.id);
                            return (
                              <TouchableOpacity
                                key={friend.id}
                                style={[styles.friendRow, selected && styles.friendRowActive]}
                                activeOpacity={0.8}
                                onPress={() => toggleFriend(friend.id)}
                              >
                                <PersonAvatar avatarUrl={friend.avatarUrl} name={friend.name} size={32} />
                                <Text style={styles.friendName}>{friend.name}</Text>
                                <Ionicons
                                  name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                                  size={iconSize.md}
                                  color={selected ? colors.primaryInk : colors.textFaint}
                                />
                              </TouchableOpacity>
                            );
                          })
                        )}
                      </View>
                    ) : null}
                  </>
                ) : null}

                {travelerType ? (
                  <TouchableOpacity style={styles.confirmStepButton} activeOpacity={0.85} onPress={() => setStep(4)}>
                    <Text style={styles.confirmStepText}>تم</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.suggestRow} hitSlop={8} activeOpacity={0.8} onPress={() => setSuggestItinerary((v) => !v)}>
          <Ionicons name={suggestItinerary ? 'checkbox' : 'square-outline'} size={iconSize.md} color={colors.primaryInk} />
          <Text style={styles.suggestText}>خل سند يقترح جدول مبدئي</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.submitButton, !canSubmit && styles.submitDisabled]}
          activeOpacity={0.85}
          disabled={!canSubmit}
          onPress={handleSubmit}
        >
          <Text style={styles.submitText}>{creating ? 'جاري الإنشاء...' : 'سوّ الرحلة'}</Text>
        </TouchableOpacity>
        {isGuest ? <Text style={styles.guestNote}>جهّز رحلتك براحتك، ونحتاج تسجيلك وقت الحفظ بس</Text> : null}
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  progressRow: { flexDirection: 'row-reverse', gap: spacing.xs, paddingHorizontal: spacing.lg, marginBottom: spacing.sm },
  progressSegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  progressSegmentActive: { backgroundColor: colors.primary },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  groupNote: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  groupNoteText: { flex: 1, color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right', lineHeight: 21 },
  questionCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
  },
  questionHeader: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  questionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  summaryChip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.button,
    alignSelf: 'flex-end',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  summaryChipText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.bodyLg,
    textAlign: 'right',
    marginBottom: spacing.sm,
  },
  resultsList: { gap: spacing.xs },
  resultRow: { paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  resultRowText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  typedCity: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  typedCityName: { color: colors.textOnSoft, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  typedCityNote: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  subLabel: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '600', textAlign: 'right', marginTop: spacing.sm, marginBottom: spacing.xs },
  chipsWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  chipsRowScroll: { flexDirection: 'row-reverse', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.base, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
  helpLink: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md, alignSelf: 'flex-end' },
  helpLinkText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  optionsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginBottom: spacing.sm },
  optionCard: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  optionCardActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  optionCardText: { color: colors.text, fontSize: fontSize.base, fontWeight: '700', textAlign: 'center' },
  optionCardTextActive: { color: colors.primaryInk },
  dateRow: { flexDirection: 'row-reverse', gap: spacing.md },
  dateField: { flex: 1 },
  dateValue: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right' },
  datePlaceholder: { color: colors.textFaint, fontSize: fontSize.bodyLg, textAlign: 'right' },
  pickerDoneButton: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  pickerDoneText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  stepperRow: { alignSelf: 'flex-end' },
  confirmStepButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  confirmStepText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  whoGrid: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.sm },
  whoCard: {
    width: '48.5%',
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  friendsList: { gap: spacing.sm, marginTop: spacing.md },
  friendRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  friendRowActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  friendName: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  emptyMuted: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'center', paddingVertical: spacing.sm },
  footer: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  suggestRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  suggestText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  guestNote: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center' },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
