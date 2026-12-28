import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../components/Text';
import { HeaderButton } from '../components/BackButton';
import ChatHeader from '../components/chat/ChatHeader';
import Composer from '../components/chat/Composer';
import GuideReply from '../components/chat/GuideReply';
import PlanToTripSheet from '../components/chat/PlanToTripSheet';
import RtlScrollRow from '../components/RtlScrollRow';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import type { Destination } from '../data/destinations';
import type { Place } from '../data/places';
import { useChatBox } from '../hooks/useChatBox';
import { useSendToChat } from '../hooks/useSendToChat';
import { Alert } from '../lib/alert';
import { countOf, DAYS, QUESTIONS } from '../lib/arabicCount';
import { setDraft } from '../lib/chatOutbox';
import type { ChatRef } from '../lib/chats';
import { readCatalogQuestion } from '../lib/guideCatalog';
import { cityAskedAbout, guideMessageText, tokenize } from '../lib/guideSearch';
import type { ChatMessage } from '../types';

// Only the draft is kept here; the conversation itself lives in AppState.
const SANAD: ChatRef = { kind: 'guide', id: 'sanad' };

type Suggestion = { text: string; icon: keyof typeof Ionicons.glyphMap };

/** The next questions that make sense after an answer, without the one just asked. */
function followUps(message: ChatMessage, question: string, places: Place[], destinations: Destination[]): string[] {
  const words = (text: string) => tokenize(text).join(' ');
  return nextQuestions(message, question, places, destinations).filter((text) => words(text) !== words(question));
}

function nextQuestions(message: ChatMessage, question: string, places: Place[], destinations: Destination[]): string[] {
  if (message.planDays?.length) return [`خلها ${countOf(message.planDays.length + 1, DAYS)}`, 'وين أسكن؟', 'كم تكلف؟'];
  const shown = places.filter((p) => message.placeIds?.includes(p.id));
  if (shown.length > 0) {
    const city = shown[0].destinationId;
    const hasFood = !shown.some((p) => p.type === 'food') && places.some((p) => p.destinationId === city && p.type === 'food');
    return [...(shown.length > 1 ? ['قارن لي بينها'] : []), 'أماكن للعوائل', ...(hasFood ? ['اقترح مطاعم'] : []), 'رتبها لي في يوم'];
  }
  if (message.cards?.some((c) => c.kind === 'tour_guide')) {
    const asked = readCatalogQuestion(question, [], destinations)?.guideAsk;
    return [
      ...(asked === 'price' ? [] : ['كم سعر المرشد؟']),
      ...(asked === 'booking' ? [] : ['كيف أحجز مرشد؟']),
      'رتب لي يوم كامل هناك',
    ];
  }
  if (message.cards?.length) return ['رتب لي يوم كامل هناك', 'كم تكلف؟'];
  if (message.guideApply) return [];
  const city = cityAskedAbout([question, message.text], destinations);
  const cityId = destinations.find((d) => d.name === city)?.id;
  const hasPlaces = !!message.empty && places.some((p) => p.destinationId === cityId);
  return city ? [...(hasPlaces ? [`أماكن في ${city}`] : []), `رتب لي يومين في ${city}`, 'كم تكلف؟', 'أماكن للعوائل'] : [];
}

export default function GuideChatScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { guideMessages, guideThinking, guideRemaining, sendGuideMessage, resetGuideConversation } = useAppState();
  const { session } = useAuth();
  const { places, destinations } = useContent();
  const box = useChatBox(SANAD);
  const sendToChat = useSendToChat();
  const [plan, setPlan] = useState<ChatMessage | null>(null);
  const pulse = useRef(new Animated.Value(0.4)).current;

  const started = guideMessages.length > 1;
  const last = guideMessages[guideMessages.length - 1];

  // A city is only offered for food once it has places to eat in.
  const foodCity = destinations.find((d) => places.filter((p) => p.destinationId === d.id && p.type === 'food').length > 1);
  const suggestions: Suggestion[] = [
    { text: 'رتب لي خطة ليوم كامل في الرياض', icon: 'location-outline' },
    foodCity
      ? { text: `قارن لي بين أفضل مطاعم ${foodCity.name}`, icon: 'restaurant-outline' }
      : { text: 'وجهة تناسب العائلة', icon: 'people-outline' },
    { text: 'أرخص شهر لجورجيا', icon: 'pricetag-outline' },
    { text: 'وش فيه بالرياض هالأسبوع؟', icon: 'calendar-outline' },
  ];

  useEffect(() => {
    if (!guideThinking) return;
    const fade = (toValue: number) => Animated.timing(pulse, { toValue, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([fade(1), fade(0.4)]));
    loop.start();
    return () => loop.stop();
  }, [guideThinking, pulse]);

  const startOver = () =>
    Alert.alert('محادثة جديدة؟', 'بتنمسح هذي المحادثة وتبدأ من جديد.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'محادثة جديدة', style: 'destructive', onPress: resetGuideConversation },
    ]);

  const sendDraft = () => {
    if (sendGuideMessage(box.draft)) setDraft(box, '');
  };

  const renderMessage = ({ item }: { item: ChatMessage }) =>
    item.fromId === 'me' ? (
      <View style={styles.question}>
        <Text style={styles.questionText} selectable>{item.text}</Text>
      </View>
    ) : (
      <GuideReply
        message={item}
        isWelcome={item === guideMessages[0]}
        isLast={item === last}
        onMakeTrip={session ? () => setPlan(item) : undefined}
        onSend={
          session
            ? () => sendToChat.sendText('أرسلها لمين؟', `من سند:\n${guideMessageText(item, places)}`.slice(0, 4000))
            : undefined
        }
      />
    );

  return (
    <SafeAreaView style={styles.container}>
      <ChatHeader
        title="سند"
        subtitle={
          guideRemaining === null ? 'سندك اللي ما يقول لك لا' : guideRemaining > 0 ? `باقي لك اليوم ${countOf(guideRemaining, QUESTIONS)}` : 'خلصت أسئلتك اليوم'
        }
        avatar={
          <View style={styles.avatar}>
            <Ionicons name="compass" size={iconSize.md} color={colors.textOnPrimary} />
          </View>
        }
      >
        {started ? <HeaderButton icon="create-outline" label="محادثة جديدة" onPress={startOver} /> : null}
      </ChatHeader>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {started ? (
          <FlatList
            style={styles.flex}
            keyboardShouldPersistTaps="handled"
            data={[...guideMessages].reverse()}
            keyExtractor={(item) => item.id}
            inverted
            contentContainerStyle={styles.list}
            ListHeaderComponent={
              guideThinking ? (
                <Animated.View style={[styles.thinking, { opacity: pulse }]} accessibilityLiveRegion="polite">
                  <Ionicons name="compass" size={iconSize.md} color={colors.primaryInk} />
                  <Text style={styles.thinkingText}>لحظة، أدوّر لك</Text>
                </Animated.View>
              ) : last.fromId !== 'me' && !last.needsAccount ? (
                <RtlScrollRow contentContainerStyle={styles.chips}>
                  {followUps(last, guideMessages[guideMessages.length - 2]?.text ?? '', places, destinations).map((text) => (
                    <TouchableOpacity key={text} style={styles.chip} activeOpacity={0.8} accessibilityRole="button" onPress={() => sendGuideMessage(text)}>
                      <Text style={styles.chipText}>{text}</Text>
                    </TouchableOpacity>
                  ))}
                </RtlScrollRow>
              ) : undefined
            }
            renderItem={renderMessage}
          />
        ) : (
          <ScrollView style={styles.flex} contentContainerStyle={styles.start} keyboardShouldPersistTaps="handled">
            <View style={styles.startIcon}>
              <Ionicons name="compass" size={iconSize.xl} color={colors.textOnPrimary} />
            </View>
            <Text style={styles.startTitle}>وين ودك تروح؟</Text>
            <Text style={styles.startText}>اسأل بأسلوبك. أدوّر لك أماكن حقيقية، وأقارن بينها، وأرتب لك الرحلة.</Text>
            <View style={styles.suggestions}>
              {suggestions.map((s) => (
                <TouchableOpacity key={s.text} style={styles.suggestion} activeOpacity={0.8} accessibilityRole="button" onPress={() => sendGuideMessage(s.text)}>
                  <Text style={styles.suggestionText}>{s.text}</Text>
                  <Ionicons name={s.icon} size={iconSize.md} color={colors.primaryInk} />
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>
        )}
        <Composer
          value={box.draft}
          onChange={(text) => setDraft(box, text)}
          onSend={sendDraft}
          placeholder="اسأل سند..."
          waiting={guideThinking}
        />
      </KeyboardAvoidingView>

      {plan ? <PlanToTripSheet message={plan} onClose={() => setPlan(null)} /> : null}
      {sendToChat.sheet}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  avatar: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  list: { padding: spacing.lg, gap: spacing.lg },
  question: { maxWidth: '82%', alignSelf: 'flex-end', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: colors.primary },
  questionText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 22 },
  thinking: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  thinkingText: { color: colors.textMuted, fontSize: fontSize.body },
  chips: { flexDirection: 'row-reverse', gap: spacing.sm },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.button, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt },
  chipText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  start: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.sm },
  startIcon: { width: 60, height: 60, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  startTitle: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'center' },
  startText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', lineHeight: 20, marginBottom: spacing.lg },
  suggestions: { width: '100%', flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  suggestion: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 76,
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  suggestionText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right', lineHeight: 20 },
});
