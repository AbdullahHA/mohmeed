import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HEADER_BUTTON_SIZE } from '../components/BackButton';
import OccasionArt, { OCCASION_COLORS } from '../components/OccasionArt';
import { LightStatusBar } from '../components/useTopImage';
import EmptyState from '../components/EmptyState';
import { colors as light, fontSize, radius, spacing } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { currentHomeCards } from '../lib/homeCards';
import useIsSaudi from '../hooks/useIsSaudi';
import { getActiveOccasion } from '../lib/occasions';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** Opened from Home's seasonal card: one full-screen picture for the occasion and a way to plan for it. */
export default function OccasionScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { colors } = useTheme();
  const { sendGuideMessage } = useAppState();
  // Kept for the whole visit, even past midnight.
  const saudi = useIsSaudi();
  const occasion = useMemo(() => getActiveOccasion(new Date(), currentHomeCards(), saudi), [saudi]);
  const [artHeight, setArtHeight] = useState(0);

  const sides = { paddingLeft: insets.left + spacing.xl, paddingRight: insets.right + spacing.xl };

  const back = (
    <BackButton
      variant="overlay"
      onPress={() => navigation.goBack()}
      style={[styles.back, { top: insets.top + spacing.sm, right: insets.right + spacing.lg }]}
    />
  );

  if (!occasion) {
    return (
      <View style={[styles.flex, styles.center, { backgroundColor: colors.background }]}>
        <EmptyState icon="calendar-outline" title="انتهت المناسبة" subtitle="أول ما تقرب مناسبة جديدة تلقاها في الرئيسية." />
        {back}
      </View>
    );
  }

  const askGuide = () => {
    sendGuideMessage(occasion.question);
    navigation.navigate('GuideChat');
  };
  const { sky, ground } = OCCASION_COLORS[occasion.id];

  return (
    <View style={[styles.flex, { backgroundColor: ground }]}>
      {/* Fits one screen. It only scrolls with very large text or on a sideways phone. */}
      <ScrollView bounces={false} showsVerticalScrollIndicator={false} contentContainerStyle={{ minHeight: height }}>
        <LinearGradient colors={sky} locations={[0.5, 1]} style={styles.grow}>
          <View style={[styles.words, sides, { paddingTop: insets.top + HEADER_BUTTON_SIZE + spacing.xl }]}>
            <Text style={styles.countdown}>{occasion.subtitle}</Text>
            <Text style={styles.headline}>{occasion.headline}</Text>
            <Text style={styles.text}>{occasion.body}</Text>
            {occasion.sighting ? (
              <Text style={styles.note}>التاريخ حسب تقويم أم القرى، ويتأكد بعد رؤية الهلال.</Text>
            ) : null}
          </View>
          <View
            style={[styles.art, { minHeight: Math.min(width * 0.62, 300) }]}
            onLayout={(e) => setArtHeight(e.nativeEvent.layout.height)}
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
          >
            {artHeight > 0 ? (
              <View style={styles.artIn}>
                <OccasionArt id={occasion.id} width={width} height={artHeight} />
              </View>
            ) : null}
          </View>
        </LinearGradient>
        <View style={[styles.buttons, sides, { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.md }]}>
          <TouchableOpacity
            style={styles.primary}
            activeOpacity={0.85}
            accessibilityRole="button"
            onPress={() => navigation.navigate('CreateTrip')}
          >
            <Text style={styles.primaryText}>خطط رحلتك من الحين</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondary} activeOpacity={0.85} accessibilityRole="button" onPress={askGuide}>
            <Text style={styles.secondaryText}>خل سند يقترح لك</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      <LightStatusBar />
      {back}
    </View>
  );
}

// The picture looks the same in both modes, so these are the light colors.
const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { justifyContent: 'center' },
  grow: { flexGrow: 1 },
  back: { position: 'absolute' },
  words: { alignItems: 'center', paddingBottom: spacing.lg, gap: spacing.sm },
  countdown: {
    backgroundColor: light.surface,
    color: light.text,
    borderRadius: radius.tag,
    overflow: 'hidden',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    fontSize: fontSize.body,
    fontWeight: '700',
  },
  headline: { color: '#fff', fontSize: fontSize.hero, fontWeight: '700', textAlign: 'center', lineHeight: 42 },
  text: { color: '#fff', fontSize: fontSize.subtitle, textAlign: 'center', lineHeight: 27 },
  note: { color: '#fff', fontSize: fontSize.small, textAlign: 'center' },
  art: { flexGrow: 1, overflow: 'hidden' },
  // Out of the flow, so the drawing never decides how tall its own box is.
  artIn: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  buttons: { paddingTop: spacing.sm, gap: spacing.sm },
  primary: {
    minHeight: 50,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: light.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  secondary: {
    minHeight: 50,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: light.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: light.primaryInk, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
});
