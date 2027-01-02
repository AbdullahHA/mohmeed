import React, { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  PixelRatio,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HEADER_BUTTON_SIZE } from '../components/BackButton';
import { LightStatusBar } from '../components/useTopImage';
import { Alert } from '../lib/alert';
import { logEvent } from '../lib/analytics';
import { countDays, formatTripDateRange } from '../lib/tripDates';
import { getTravelGoalNote, getYearWrappedStats, keepGuestGoal, saveTravelGoalNote } from '../lib/yearWrapped';
import { colors as light, darkColors, fontSize, radius, spacing } from '../theme/colors';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import type { RootStackParamList } from '../navigation/types';

type Page = 'year' | 'places' | 'longest' | 'next';

const BACKGROUND = ['#0c1233', '#1b2a78', '#0151e3'] as const;

/** "سنتك في السفر": the year's trips as a few full-screen pages, tapped through like a story. */
export default function YearWrappedScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const cardWidth = Math.min(width, 360);
  const { trips } = useAppState();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { requireAccount } = useRequireAccount();
  const stats = useMemo(() => getYearWrappedStats(trips), [trips]);
  const { year, destinations, highlightTrip } = stats;

  const pages: Page[] = [
    'year',
    ...(destinations.length > 1 ? (['places'] as const) : []),
    ...(highlightTrip ? (['longest'] as const) : []),
    'next',
  ];
  const [index, setIndex] = useState(0);
  const page = pages[Math.min(index, pages.length - 1)];
  const last = index >= pages.length - 1;

  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);
  const [goal, setGoal] = useState('');
  const [goalLoaded, setGoalLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) {
      setGoalLoaded(true);
      return;
    }
    getTravelGoalNote(userId, year + 1).then((note) => {
      setGoal(note);
      setGoalLoaded(true);
    });
  }, [userId, year]);

  const saveGoal = async () => {
    if (saving) return;
    const note = goal.trim();
    if (!userId) {
      requireAccount('yearGoal', () => {}, async () => keepGuestGoal(year + 1, note));
      return;
    }
    setSaving(true);
    await saveTravelGoalNote(userId, year + 1, note);
    setSaving(false);
    navigation.goBack();
  };

  const share = async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const uri = await captureRef(cardRef, {
        format: 'jpg',
        quality: 0.92,
        result: 'tmpfile',
        width: 1080 / PixelRatio.get(),
        height: 1920 / PixelRatio.get(),
      });
      logEvent('year_wrapped_shared', { year });
      await Sharing.shareAsync(uri, { dialogTitle: 'شارك سنتك' });
    } catch {
      Alert.alert('ما قدرنا نجهز الصورة', 'حاول مرة ثانية.');
    } finally {
      setSharing(false);
    }
  };

  const favorite = destinations.length > 0 && destinations[0].trips > 1 ? destinations[0] : null;
  const traveled = stats.tripsCount > 0;

  const summary = (
    <>
      <View style={styles.center}>
        <Text style={styles.eyebrow}>سنتك في السفر</Text>
        <Text style={styles.year} maxFontSizeMultiplier={1.15} numberOfLines={1} adjustsFontSizeToFit>
          {year}
        </Text>
      </View>
      {traveled ? (
        <View style={styles.stats}>
          <Stat value={stats.tripsCount} label={stats.tripsCount === 1 ? 'رحلة' : 'رحلات'} />
          <Stat value={destinations.length} label={destinations.length === 1 ? 'وجهة' : 'وجهات'} />
          <Stat value={stats.totalDays} label={stats.totalDays >= 3 && stats.totalDays <= 10 ? 'أيام سفر' : 'يوم سفر'} />
        </View>
      ) : (
        <Text style={styles.text}>ما عندك رحلات بتواريخ في هالسنة. خطط أول وحدة، وسنتك الجاية تصير أحلى.</Text>
      )}
      {favorite || highlightTrip ? (
        <View style={styles.center}>
          <Text style={styles.text}>{favorite ? 'أكثر مدينة رجعت لها' : 'أطول رحلة لك'}</Text>
          <Text style={styles.big}>{favorite ? favorite.name : highlightTrip!.destination}</Text>
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.flex}>
      {/* What gets shared: the summary alone, story-sized. It sits on the screen, behind the page, because iOS can return a blank picture for a view that is off the screen. */}
      {traveled ? (
        <View style={styles.behind} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View ref={cardRef} collapsable={false} style={{ width: cardWidth, height: (cardWidth * 16) / 9 }}>
            <LinearGradient colors={BACKGROUND} locations={[0, 0.6, 1]} style={styles.cardIn}>
              {summary}
              <View style={styles.brand}>
                <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
                <Text style={styles.brandText}>يلا نسافر على App Store</Text>
              </View>
            </LinearGradient>
          </View>
        </View>
      ) : null}

      <LinearGradient colors={BACKGROUND} locations={[0, 0.6, 1]} style={StyleSheet.absoluteFill} />

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          bounces={false}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.body,
            {
              paddingTop: insets.top + HEADER_BUTTON_SIZE + spacing.xxl,
              paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.md,
              paddingLeft: insets.left + spacing.xl,
              paddingRight: insets.right + spacing.xl,
            },
          ]}
        >
          {/* Tap the left half for the next page and the right half for the one before, as it reads. */}
          {page !== 'next' ? (
            <View style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <View style={[styles.flex, styles.halves]}>
                <Pressable style={styles.flex} onPress={() => setIndex((i) => Math.min(i + 1, pages.length - 1))} />
                <Pressable style={styles.flex} onPress={() => setIndex((i) => Math.max(i - 1, 0))} />
              </View>
            </View>
          ) : null}

          <View style={[styles.content, { minHeight: Math.min(height * 0.45, 420) }]} pointerEvents={page === 'next' ? 'auto' : 'none'}>
            {page === 'year' ? summary : null}

            {page === 'places' ? (
              <>
                <Text style={styles.title}>وين سافرت؟</Text>
                <View style={styles.list}>
                  {destinations.slice(0, 6).map((d) => (
                    <View key={d.name} style={styles.row}>
                      <Text style={styles.rowName}>{d.name}</Text>
                      <Text style={styles.rowCount}>{countTrips(d.trips)}</Text>
                    </View>
                  ))}
                </View>
                {destinations.length > 6 ? <Text style={styles.text}>و{destinations.length - 6} غيرها</Text> : null}
              </>
            ) : null}

            {page === 'longest' && highlightTrip ? (
              <View style={styles.center}>
                <Text style={styles.eyebrow}>أطول رحلة لك</Text>
                <Text style={styles.hero}>{highlightTrip.destination}</Text>
                <Text style={styles.text}>{formatTripDateRange(highlightTrip.startDate, highlightTrip.endDate)}</Text>
                <Text style={styles.badge}>{countDays(daysOf(highlightTrip.startDate, highlightTrip.endDate))}</Text>
              </View>
            ) : null}

            {page === 'next' ? (
              <>
                <Text style={styles.title}>وش وجهتك في {year + 1}؟</Text>
                <Text style={styles.text}>اكتبها هنا، ونحفظها لك لين تخطط لها.</Text>
                <TextInput
                  style={styles.input}
                  placeholder="مثلًا: أزور 3 وجهات جديدة"
                  placeholderTextColor="rgba(255,255,255,0.7)"
                  value={goal}
                  onChangeText={setGoal}
                  textAlign="right"
                  multiline
                  maxLength={200}
                  editable={goalLoaded}
                  accessibilityLabel={`وجهتك في ${year + 1}`}
                />
              </>
            ) : null}
          </View>

          <View style={styles.buttons}>
            {page === 'next' ? (
              <>
                <Button text="احفظ" busy={saving} disabled={!goalLoaded || (!userId && !goal.trim())} onPress={saveGoal} />
                <Button text="خطط رحلة من الحين" soft onPress={() => navigation.navigate('CreateTrip')} />
              </>
            ) : (
              <>
                {traveled ? <Button text="شارك سنتك" busy={sharing} onPress={share} /> : null}
                <Button
                  text={page === 'year' && pages.length > 2 ? 'التالي' : `وش وجهتك في ${year + 1}؟`}
                  soft={traveled}
                  onPress={() => setIndex((i) => (page === 'year' ? i + 1 : pages.length - 1))}
                />
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <View
        style={[styles.segments, { top: insets.top + spacing.xs, left: insets.left + spacing.lg, right: insets.right + spacing.lg }]}
        accessible
        accessibilityLabel={`صفحة ${index + 1} من ${pages.length}`}
      >
        {pages.map((p, i) => (
          <View key={p} style={[styles.segment, i <= index && styles.segmentOn]} />
        ))}
      </View>
      <BackButton
        variant="overlay"
        icon="close"
        onPress={() => navigation.goBack()}
        style={[styles.close, { top: insets.top + spacing.lg, right: insets.right + spacing.lg }]}
      />
      {last && pages.length > 1 ? (
        <TouchableOpacity
          style={[styles.previous, { top: insets.top + spacing.lg, left: insets.left + spacing.lg }]}
          activeOpacity={0.7}
          accessibilityRole="button"
          onPress={() => setIndex((i) => Math.max(i - 1, 0))}
        >
          <Text style={styles.previousText}>السابق</Text>
        </TouchableOpacity>
      ) : null}
      <LightStatusBar />
    </View>
  );
}

function daysOf(start: string, end: string) {
  return Math.round((new Date(`${end}T00:00:00`).getTime() - new Date(`${start}T00:00:00`).getTime()) / 86400000) + 1;
}

function countTrips(n: number) {
  if (n === 1) return 'رحلة';
  if (n === 2) return 'رحلتين';
  return `${n} ${n <= 10 ? 'رحلات' : 'رحلة'}`;
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} maxFontSizeMultiplier={1.3}>
        {value}
      </Text>
      <Text style={styles.statLabel} maxFontSizeMultiplier={1.3}>
        {label}
      </Text>
    </View>
  );
}

function Button({ text, soft, busy, disabled, onPress }: { text: string; soft?: boolean; busy?: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity
      style={[styles.button, soft && styles.buttonSoft]}
      activeOpacity={0.85}
      accessibilityRole="button"
      disabled={busy || disabled}
      onPress={onPress}
    >
      {busy ? <ActivityIndicator color={light.primary} /> : <Text style={[styles.buttonText, soft && styles.buttonTextSoft]}>{text}</Text>}
    </TouchableOpacity>
  );
}

const GLASS = 'rgba(255,255,255,0.14)';

// Always navy, in both modes.
const styles = StyleSheet.create({
  flex: { flex: 1 },
  behind: { position: 'absolute', left: 0, top: 0 },
  cardIn: { flex: 1, justifyContent: 'space-between', padding: spacing.xl, paddingVertical: 56 },
  brand: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  logo: { width: 18, height: 26, tintColor: '#fff' },
  brandText: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { flexGrow: 1, gap: spacing.xl, justifyContent: 'space-between' },
  halves: { flexDirection: 'row' },
  content: { flexGrow: 1, justifyContent: 'center', gap: spacing.xxl },
  center: { alignItems: 'center', gap: spacing.xs },
  eyebrow: { color: '#fff', fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center' },
  year: { color: darkColors.accent, fontSize: 104, lineHeight: 124, fontWeight: '700', textAlign: 'center', alignSelf: 'stretch' },
  hero: { color: darkColors.accent, fontSize: 44, lineHeight: 64, fontWeight: '700', textAlign: 'center' },
  title: { color: '#fff', fontSize: fontSize.hero, lineHeight: 42, fontWeight: '700', textAlign: 'center' },
  big: { color: '#fff', fontSize: fontSize.hero, lineHeight: 42, fontWeight: '700', textAlign: 'center' },
  text: { color: '#fff', fontSize: fontSize.subtitle, lineHeight: 26, textAlign: 'center' },
  badge: {
    color: light.text,
    backgroundColor: light.surface,
    borderRadius: radius.tag,
    overflow: 'hidden',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    fontSize: fontSize.body,
    fontWeight: '700',
    marginTop: spacing.sm,
  },
  stats: { flexDirection: 'row-reverse', gap: spacing.sm },
  stat: { flex: 1, backgroundColor: GLASS, borderRadius: radius.card, paddingVertical: spacing.lg, alignItems: 'center' },
  statValue: { color: '#fff', fontSize: 34, lineHeight: 46, fontWeight: '700' },
  statLabel: { color: '#fff', fontSize: fontSize.subtitle },
  list: { gap: spacing.sm },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    backgroundColor: GLASS,
    borderRadius: radius.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowName: { flex: 1, color: '#fff', fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  rowCount: { color: '#fff', fontSize: fontSize.body },
  input: {
    minHeight: 110,
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: radius.button,
    padding: spacing.lg,
    color: '#fff',
    fontSize: fontSize.subtitle,
    textAlign: 'right',
    textAlignVertical: 'top',
  },
  buttons: { gap: spacing.sm },
  button: {
    minHeight: 50,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: light.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonSoft: { backgroundColor: GLASS },
  buttonText: { color: light.primaryInk, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  buttonTextSoft: { color: '#fff' },
  segments: { position: 'absolute', flexDirection: 'row-reverse', gap: spacing.xs },
  segment: { flex: 1, height: 3, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.3)' },
  segmentOn: { backgroundColor: '#fff' },
  close: { position: 'absolute' },
  previous: { position: 'absolute', minHeight: HEADER_BUTTON_SIZE, justifyContent: 'center', paddingHorizontal: spacing.sm },
  previousText: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700' },
});
