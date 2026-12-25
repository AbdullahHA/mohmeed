import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import TripInviteButtons from '../components/trip/TripInviteButtons';
import { TripNotFound } from '../components/NotFound';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { countOf, MEMBERS } from '../lib/arabicCount';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'TripReady'>;

/** Right after making a trip with others: the moment to call them to it. */
export default function TripReadyScreen() {
  const navigation = useNavigation<Nav>();
  const { tripId, guideQuestion } = useRoute<Route>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips, sendGuideMessage } = useAppState();
  const trip = trips.find((t) => t.id === tripId);
  if (!trip) return <TripNotFound />;

  // The trip stays underneath, so going back from the next page lands on it.
  const next = (route: 'GuideChat' | 'TripDatesVote' | 'TripMembers') => {
    navigation.replace('TripDetail', { tripId });
    if (route === 'GuideChat') {
      if (guideQuestion) sendGuideMessage(guideQuestion);
      navigation.navigate('GuideChat');
    } else navigation.navigate(route, { tripId });
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.check}>
          <Ionicons name="checkmark" size={iconSize.xl} color="#fff" />
        </View>
        <Text style={styles.title}>رحلتك جاهزة</Text>
        <Text style={styles.subtitle}>
          {trip.memberIds.length > 1 ? `فيها ${countOf(trip.memberIds.length, MEMBERS)}، وتقدر تدعو غيرهم` : 'باقي تنادي أصدقاءك'}
        </Text>

        <View style={styles.buttons}>
          <TripInviteButtons trip={trip} />
        </View>

        {trip.travelerType === 'family' && trip.webOpen !== undefined ? (
          <NextStep icon="person-add-outline" title="أضف عائلتك" text="الأطفال والوالدين بأسمائهم، بدون حسابات" onPress={() => next('TripMembers')} />
        ) : null}
        {trip.datesMode === 'vote' ? (
          <NextStep icon="calendar-outline" title="صوّتوا على التواريخ" text="اختر الأيام اللي تناسبك، وأصدقاؤك يختارون" onPress={() => next('TripDatesVote')} />
        ) : null}
        {guideQuestion ? (
          <NextStep icon="sparkles-outline" title="سند يرتب لك جدول" text="تاخذ اقتراحه وتعدّل عليه" onPress={() => next('GuideChat')} />
        ) : null}

        <TouchableOpacity style={styles.later} activeOpacity={0.7} accessibilityRole="button" onPress={() => navigation.replace('TripDetail', { tripId })}>
          <Text style={styles.laterText}>بعدين، افتح الرحلة</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function NextStep({ icon, title, text, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; text: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.step} activeOpacity={0.8} accessibilityRole="button" onPress={onPress}>
      <Ionicons name={icon} size={iconSize.lg} color={colors.primaryInk} />
      <View style={styles.stepText}>
        <Text style={styles.stepTitle}>{title}</Text>
        <Text style={styles.stepSubtitle}>{text}</Text>
      </View>
      <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textFaint} />
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: { flexGrow: 1, justifyContent: 'center', padding: spacing.gutter, paddingVertical: spacing.xl },
  check: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#13744a',
  },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center', marginTop: spacing.lg },
  subtitle: { color: colors.textMuted, fontSize: fontSize.subtitle, textAlign: 'center', marginTop: spacing.xs },
  buttons: { marginTop: spacing.xl },
  step: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  stepText: { flex: 1 },
  stepTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  stepSubtitle: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  later: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md },
  laterText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
