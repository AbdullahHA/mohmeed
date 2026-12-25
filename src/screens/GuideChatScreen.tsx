import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import RtlScrollRow from '../components/RtlScrollRow';
import PlaceImage from '../components/PlaceImage';
import PersonAvatar from '../components/PersonAvatar';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { PLACE_TYPE_LABELS } from '../data/places';
import { guideMessageText, placesForMessage } from '../lib/guideSearch';
import { supabase } from '../lib/supabase';
import { tripDateRange, formatIsoDate } from '../components/DayPicker';
import type { RootStackParamList } from '../navigation/types';
import type { ChatMessage, GuideCard, ItineraryItem, NewItineraryItem, Trip } from '../types';
import SendIcon from '../components/SendIcon';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const SUGGESTIONS: Array<{ text: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { text: 'رتب لي خطة ليوم كامل في الرياض', icon: 'location-outline' },
  { text: 'قارن لي بين أفضل مطاعم جدة', icon: 'restaurant-outline' },
  { text: 'خطط لي رحلة عائلية', icon: 'airplane-outline' },
  { text: 'وش فيه بالرياض هالأسبوع؟', icon: 'calendar-outline' },
];

const FOLLOWUP_SUGGESTIONS = ['أرخص؟', 'أماكن للعوائل', 'قارن لي بينها', 'اقترح مطاعم بس'];

export default function GuideChatScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { guideMessages, guideThinking, sendGuideMessage, resetGuideConversation, trips, addItineraryItem } = useAppState();
  const { profile, session, exitGuestMode } = useAuth();
  const { places, destinations } = useContent();
  const [input, setInput] = useState('');
  const [shareMessage, setShareMessage] = useState<ChatMessage | null>(null);
  const [convertMessage, setConvertMessage] = useState<ChatMessage | null>(null);
  const pulse = useRef(new Animated.Value(0.4)).current;

  const hasConversation = guideMessages.length > 1;
  const lastGuideMessage = useMemo(() => {
    for (let i = guideMessages.length - 1; i >= 0; i -= 1) {
      if (guideMessages[i].fromId !== 'me') return guideMessages[i];
    }
    return null;
  }, [guideMessages]);

  const handleResetConversation = () => {
    if (!hasConversation) return;
    Alert.alert('محادثة جديدة؟', 'بيُمسح سجل هذه المحادثة وتبدأ من جديد.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'محادثة جديدة', style: 'destructive', onPress: resetGuideConversation },
    ]);
  };

  useEffect(() => {
    if (!guideThinking) {
      pulse.setValue(0.4);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [guideThinking, pulse]);

  const send = (text?: string) => {
    const value = (text ?? input).trim();
    if (!value) return;
    sendGuideMessage(value);
    setInput('');
  };

  const openCard = (card: GuideCard) => {
    if (card.kind === 'event') navigation.navigate('EventDetail', { eventId: card.id });
    else if (card.kind === 'package') navigation.navigate('TripPackageDetail', { packageId: card.id });
    else if (card.kind === 'destination') navigation.navigate('DestinationDetail', { destinationId: card.id });
    else navigation.navigate('TourGuideProfile', { guideId: card.id });
  };

  return (
    <View style={styles.flex}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <BackButton onPress={() => navigation.goBack()} />
          <View style={styles.headerAvatar}>
            <Ionicons name="compass" size={iconSize.md} color="#FFFFFF" />
          </View>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>سند</Text>
            <Text style={styles.headerSubtitle}>سندك اللي ما يقول لك لا</Text>
          </View>
          <HeaderButton icon="create-outline" label="محادثة جديدة" onPress={handleResetConversation} />
        </View>

        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {guideThinking && !hasConversation ? (
          <View style={styles.emptyState}>
            <Animated.View style={[styles.orb, { opacity: pulse }]}>
              <Ionicons name="compass" size={iconSize.xl} color="#FFFFFF" />
            </Animated.View>
            <Text style={styles.emptyTitle}>جار البحث عن أفضل الاقتراحات...</Text>
          </View>
        ) : hasConversation ? (
          <FlatList
            keyboardShouldPersistTaps="handled"
            data={[...guideMessages].reverse()}
            keyExtractor={(item) => item.id}
            inverted
            contentContainerStyle={styles.list}
            ListHeaderComponent={
              guideThinking ? (
                <View style={styles.typingRow}>
                  <Animated.View style={{ opacity: pulse }}>
                    <Ionicons name="ellipsis-horizontal" size={iconSize.md} color={colors.textMuted} />
                  </Animated.View>
                </View>
              ) : undefined
            }
            renderItem={({ item }) =>
              item.fromId === 'me' ? (
                <View style={[styles.bubble, styles.bubbleMe]}>
                  <Text style={styles.bubbleTextMe}>{item.text}</Text>
                </View>
              ) : (
                <View style={styles.guideRow}>
                  <View style={styles.guideContentWrap}>
                    <Text style={styles.guideText}>{item.planDays?.length ? item.text.split('\n\n')[0] : item.text}</Text>
                    {item.planDays?.length ? (
                      <View style={styles.dayCardsWrap}>
                        {item.planDays.map((day, i) => (
                          <View key={i} style={styles.dayCard}>
                            <Text style={styles.dayCardLabel}>{day.label}</Text>
                            {day.activities.map((act, j) => (
                              <View key={j} style={styles.dayCardActivityRow}>
                                <Text style={styles.dayCardBullet}>•</Text>
                                <Text style={styles.dayCardActivity}>{act}</Text>
                              </View>
                            ))}
                          </View>
                        ))}
                      </View>
                    ) : null}
                    {item.placeIds?.length ? (
                      <View style={styles.placeCardsWrap}>
                        {placesForMessage(item, places).map((place) => {
                          const city = destinations.find((d) => d.id === place.destinationId)?.name;
                          return (
                            <TouchableOpacity
                              key={place.id}
                              style={styles.placeCard}
                              activeOpacity={0.8}
                              accessibilityRole="button"
                              accessibilityLabel={place.name}
                              onPress={() => navigation.navigate('PlaceDetail', { placeId: place.id })}
                            >
                              <PlaceImage source={place.image} placeType={place.type} style={styles.placeCardImage} />
                              <View style={styles.placeCardText}>
                                <Text style={styles.placeCardName} numberOfLines={2}>{place.name}</Text>
                                <Text style={styles.placeCardMeta} numberOfLines={1}>
                                  {[PLACE_TYPE_LABELS[place.type], city].filter(Boolean).join(' · ')}
                                </Text>
                              </View>
                              <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ) : null}
                    {item.cards?.length ? (
                      <View style={styles.placeCardsWrap}>
                        {item.cards.map((card) => (
                          <TouchableOpacity
                            key={card.id}
                            style={styles.placeCard}
                            activeOpacity={0.8}
                            accessibilityRole="button"
                            accessibilityLabel={`${card.title}، ${card.subtitle}`}
                            onPress={() => openCard(card)}
                          >
                            {card.kind === 'tour_guide' ? (
                              <PersonAvatar avatarUrl={card.imageUrl} size={56} />
                            ) : (
                              <PlaceImage
                                source={destinations.find((d) => card.kind === 'destination' && d.id === card.id)?.image ?? { uri: card.imageUrl ?? '' }}
                                placeType={card.kind === 'event' ? 'events' : undefined}
                                destinationId={card.destinationId}
                                style={styles.placeCardImage}
                              />
                            )}
                            <View style={styles.placeCardText}>
                              <Text style={styles.placeCardName} numberOfLines={2}>{card.title}</Text>
                              <Text style={styles.placeCardMeta} numberOfLines={2}>{card.subtitle}</Text>
                            </View>
                            <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}
                    {item.needsAccount && !session && item === lastGuideMessage ? (
                      <TouchableOpacity style={styles.signUp} activeOpacity={0.85} accessibilityRole="button" onPress={exitGuestMode}>
                        <Text style={styles.signUpText}>أنشئ حساب مجاني</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                  <View style={styles.guideAvatar}>
                    <Ionicons name="compass" size={iconSize.xs} color="#FFFFFF" />
                  </View>
                </View>
              )
            }
          />
        ) : (
          <View style={styles.emptyState}>
            <View style={styles.orb}>
              <Ionicons name="compass" size={iconSize.xl} color="#FFFFFF" />
            </View>
            <Text style={styles.emptyTitle}>عن ماذا تبحث؟</Text>
            <Text style={styles.emptySubtitle}>
              اسأل بأسلوبك الخاص. أبحث لك عن أماكن حقيقية، أقارن بينها، أخطط لرحلاتك، وأجاوبك على أي سؤال سفر حتى لو ما كان بقائمة وجهات التطبيق
            </Text>
            <View style={styles.suggestionsGrid}>
              {SUGGESTIONS.map((s) => (
                <TouchableOpacity
                  key={s.text}
                  style={styles.suggestionCard}
                  activeOpacity={0.8}
                  onPress={() => send(s.text)}
                >
                  <Text style={styles.suggestionText}>{s.text}</Text>
                  <Ionicons name={s.icon} size={iconSize.md} color={colors.primaryInk} />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {hasConversation && !guideThinking ? (
          <View style={styles.actionsStrip}>
            {lastGuideMessage && profile?.id ? (
              <View style={styles.chipRow}>
                {lastGuideMessage.planDays?.length ? (
                  <TouchableOpacity
                    style={styles.convertChip}
                    activeOpacity={0.8}
                    onPress={() => setConvertMessage(lastGuideMessage)}
                  >
                    <Ionicons name="briefcase-outline" size={iconSize.xs} color="#FFFFFF" />
                    <Text style={styles.convertChipText}>حوّلها لرحلة</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={styles.shareChip}
                  activeOpacity={0.8}
                  onPress={() => setShareMessage(lastGuideMessage)}
                >
                  <Ionicons name="people-outline" size={iconSize.xs} color={colors.primaryInk} />
                  <Text style={styles.shareChipText}>شاركها مع الشلة</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            <RtlScrollRow contentContainerStyle={styles.followupRow}>
              {FOLLOWUP_SUGGESTIONS.map((s) => (
                <TouchableOpacity key={s} style={styles.followupChip} activeOpacity={0.8} onPress={() => send(s)}>
                  <Text style={styles.followupText}>{s}</Text>
                </TouchableOpacity>
              ))}
            </RtlScrollRow>
          </View>
        ) : null}

        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            placeholder="اسأل سند..."
            placeholderTextColor={colors.textFaint}
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => send()}
            textAlign="right"
          />
          <TouchableOpacity style={styles.sendButton} onPress={() => send()} activeOpacity={0.8} accessibilityLabel="إرسال" hitSlop={8}>
            <SendIcon color="#FFFFFF" />
          </TouchableOpacity>
        </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <ShareReplySheet
        visible={!!shareMessage}
        trips={trips}
        onClose={() => setShareMessage(null)}
        onShared={(tripId) => {
          setShareMessage(null);
          navigation.navigate('GroupChat', { tripId }, { pop: true });
        }}
        message={shareMessage}
        meId={profile?.id ?? ''}
      />

      <ConvertToTripSheet
        visible={!!convertMessage}
        trips={trips}
        message={convertMessage}
        onClose={() => setConvertMessage(null)}
        onConverted={(tripId) => {
          setConvertMessage(null);
          navigation.navigate('TripDetail', { tripId }, { pop: true });
        }}
        addItineraryItem={addItineraryItem}
      />
    </View>
  );
}

function ShareReplySheet({
  visible,
  trips,
  message,
  meId,
  onClose,
  onShared,
}: {
  visible: boolean;
  trips: Trip[];
  message: ChatMessage | null;
  meId: string;
  onClose: () => void;
  onShared: (tripId: string) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { places } = useContent();
  const [sending, setSending] = useState(false);

  const handlePick = async (tripId: string) => {
    if (!message || !meId || sending) return;
    setSending(true);
    const { error } = await supabase.from('trip_messages').insert({
      trip_id: tripId,
      from_id: meId,
      text: `💬 من سند:\n${guideMessageText(message, places)}`,
    });
    setSending(false);
    if (error) {
      Alert.alert('ما قدرنا نشارك الرد', 'جرّب مرة ثانية.');
      return;
    }
    onShared(tripId);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.sheetTitle}>شارك الرد مع أي رحلة؟</Text>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 320 }}>
            {trips.length === 0 ? (
              <Text style={styles.sheetEmpty}>ما عندك رحلات بعد</Text>
            ) : (
              trips.map((trip) => (
                <Pressable
                  key={trip.id}
                  style={styles.sheetRow}
                  disabled={sending}
                  onPress={() => handlePick(trip.id)}
                >
                  <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
                  <View style={styles.sheetRowTextWrap}>
                    <Text style={styles.sheetRowTitle}>{trip.title}</Text>
                    <Text style={styles.sheetRowMeta}>{trip.destination}</Text>
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ConvertToTripSheet({
  visible,
  trips,
  message,
  onClose,
  onConverted,
  addItineraryItem,
}: {
  visible: boolean;
  trips: Trip[];
  message: ChatMessage | null;
  onClose: () => void;
  onConverted: (tripId: string) => void;
  addItineraryItem: (tripId: string, item: NewItineraryItem) => Promise<ItineraryItem | null>;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [converting, setConverting] = useState(false);

  const handlePick = async (trip: Trip) => {
    if (!message?.planDays?.length || converting) return;
    setConverting(true);
    const days = tripDateRange(trip.startDate, trip.endDate);
    let total = 0;
    let failed = 0;
    for (let i = 0; i < message.planDays.length; i += 1) {
      const day = message.planDays[i];
      const itemDate = days[i] ? formatIsoDate(days[i]) : null;
      for (const activity of day.activities) {
        total += 1;
        const created = await addItineraryItem(trip.id, {
          title: activity,
          itemDate,
          // A trip without dates keeps the plan's own days.
          dayNumber: days.length === 0 ? i + 1 : null,
          slot: null,
          placeId: null,
          kind: 'place',
        });
        if (!created) failed += 1;
      }
    }
    setConverting(false);
    if (failed > 0) {
      Alert.alert(
        failed === total ? 'ما قدرنا نضيف الجدول' : 'إضافة جزئية',
        failed === total
          ? 'حاول مرة ثانية.'
          : `انضافت ${total - failed} من ${total} نشاط فقط. حاول مرة ثانية للباقي.`
      );
    }
    onConverted(trip.id);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <Text style={styles.sheetTitle}>حوّل الخطة لأي رحلة؟</Text>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 320 }}>
            {trips.length === 0 ? (
              <Text style={styles.sheetEmpty}>ما عندك رحلات بعد</Text>
            ) : (
              trips.map((trip) => (
                <Pressable
                  key={trip.id}
                  style={styles.sheetRow}
                  disabled={converting}
                  onPress={() => handlePick(trip)}
                >
                  <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
                  <View style={styles.sheetRowTextWrap}>
                    <Text style={styles.sheetRowTitle}>{trip.title}</Text>
                    <Text style={styles.sheetRowMeta}>{trip.destination}</Text>
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
          {converting ? <Text style={styles.sheetEmpty}>جاري الإضافة...</Text> : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1 },
    flex: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerTitleWrap: { flex: 1, alignItems: 'flex-end' },
    headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
    headerSubtitle: { color: colors.textMuted, fontSize: fontSize.small, marginTop: 2 },
    headerAvatar: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    list: { padding: spacing.lg, gap: spacing.md },
    bubble: { maxWidth: '82%', padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.sm },
    bubbleMe: { backgroundColor: colors.primary, alignSelf: 'flex-end' },
    bubbleTextMe: { color: '#FFFFFF', fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 20 },
    guideRow: {
      flexDirection: 'row-reverse',
      alignItems: 'flex-start',
      gap: spacing.sm,
      marginBottom: spacing.sm,
    },
    guideContentWrap: { flex: 1 },
    guideText: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 21 },
    dayCardsWrap: { gap: spacing.sm, marginTop: spacing.sm },
    dayCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    dayCardLabel: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right', marginBottom: spacing.xs },
    dayCardActivityRow: { flexDirection: 'row-reverse', gap: 6, marginTop: 3 },
    dayCardBullet: { color: colors.textFaint, fontSize: fontSize.body },
    dayCardActivity: { flex: 1, color: colors.text, fontSize: fontSize.body, textAlign: 'right', lineHeight: 19 },
    signUp: {
    minHeight: 48,
    marginTop: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signUpText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  placeCardsWrap: { gap: spacing.sm, marginTop: spacing.sm },
    placeCard: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.sm,
      paddingLeft: spacing.md,
    },
    placeCardImage: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
    placeCardText: { flex: 1 },
    placeCardName: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
    placeCardMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
    guideAvatar: {
      width: 26,
      height: 26,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 2,
    },
    typingRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.sm, marginBottom: spacing.sm },
    emptyState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xl,
    },
    orb: {
      width: 60,
      height: 60,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.lg,
    },
    emptyTitle: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'center' },
    emptySubtitle: {
      color: colors.textMuted,
      fontSize: fontSize.body,
      textAlign: 'center',
      lineHeight: 20,
      marginTop: spacing.sm,
      marginBottom: spacing.xl,
    },
    suggestionsGrid: {
      flexDirection: 'row-reverse',
      flexWrap: 'wrap',
      gap: spacing.sm,
      width: '100%',
    },
    suggestionCard: {
      flexBasis: '47%',
      flexGrow: 1,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      minHeight: 76,
      justifyContent: 'space-between',
    },
    suggestionText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right', lineHeight: 18 },
    actionsStrip: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.sm },
    chipRow: { flexDirection: 'row-reverse', alignSelf: 'flex-end', gap: spacing.sm },
    shareChip: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.tag,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    shareChipText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
    convertChip: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.xs,
      backgroundColor: colors.primary,
      borderRadius: radius.tag,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
    },
    convertChipText: { color: colors.textOnPrimary, fontSize: fontSize.base, fontWeight: '700' },
    followupRow: { flexDirection: 'row-reverse', gap: spacing.sm },
    followupChip: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.button,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    followupText: { color: colors.text, fontSize: fontSize.base, fontWeight: '600' },
    inputRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.lg,
    },
    input: {
      flex: 1,
      minWidth: 0,
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.button,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      color: colors.text,
      fontSize: fontSize.bodyLg,
    },
    sendButton: {
      width: 40,
      height: 40,
      borderRadius: radius.button,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sheetBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
    sheet: {
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.sheet,
      borderTopRightRadius: radius.sheet,
      padding: spacing.lg,
      maxHeight: '70%',
    },
    sheetTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginBottom: spacing.md },
    sheetEmpty: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.lg },
    sheetRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    sheetRowTextWrap: { flex: 1 },
    sheetRowTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
    sheetRowMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  });
