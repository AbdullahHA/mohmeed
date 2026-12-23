import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton from '../components/BackButton';
import DestinationCard from '../components/DestinationCard';
import OccasionArt, { useOccasionArtHeight } from '../components/OccasionArt';
import { useTopImage } from '../components/useTopImage';
import RtlScrollRow from '../components/RtlScrollRow';
import SectionHeader from '../components/SectionHeader';
import EmptyState from '../components/EmptyState';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { getActiveOccasion } from '../lib/occasions';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** Opened from Home's seasonal banner: a picture for the occasion and a way to plan for it. */
export default function OccasionScreen() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { sendGuideMessage } = useAppState();
  const { destinations } = useContent();
  const topImage = useTopImage(useOccasionArtHeight());
  // Kept for the whole visit, even past midnight.
  const occasion = useMemo(() => getActiveOccasion(), []);

  const suggested = useMemo(() => {
    if (!occasion) return [];
    const pool = occasion.saudiOnly ? destinations.filter((d) => d.country === 'السعودية') : destinations;
    const inSeason = pool.filter((d) => d.bestMonths.includes(occasion.month));
    return inSeason.length > 0 ? inSeason : pool;
  }, [occasion, destinations]);

  const back = (
    <BackButton variant="overlay" onPress={() => navigation.goBack()} style={[styles.back, { top: insets.top + spacing.sm }]} />
  );

  if (!occasion) {
    return (
      <View style={[styles.container, styles.center]}>
        <EmptyState icon="calendar-outline" title="انتهت المناسبة" subtitle="أول ما تقرب مناسبة جديدة تلقاها في الرئيسية." />
        {back}
      </View>
    );
  }

  const askGuide = () => {
    sendGuideMessage(occasion.question);
    navigation.navigate('GuideChat');
  };

  return (
    <View style={styles.container}>
      <ScrollView {...topImage.scrollProps} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}>
        <OccasionArt id={occasion.id} topInset={insets.top} />
        <View style={styles.body}>
          <Text style={styles.countdown}>{occasion.subtitle}</Text>
          <Text style={styles.headline}>{occasion.headline}</Text>
          <Text style={styles.text}>{occasion.body}</Text>
          {occasion.sighting ? (
            <Text style={styles.note}>التاريخ حسب تقويم أم القرى، ويتأكد بعد رؤية الهلال.</Text>
          ) : null}
          <TouchableOpacity
            style={styles.primary}
            activeOpacity={0.85}
            accessibilityRole="button"
            onPress={() => navigation.navigate('CreateTrip')}
          >
            <Text style={styles.primaryText}>خطط رحلتك من الحين</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.secondary} activeOpacity={0.85} accessibilityRole="button" onPress={askGuide}>
            <Ionicons name="compass-outline" size={iconSize.md} color={colors.primaryInk} />
            <Text style={styles.secondaryText}>خل سند يقترح لك</Text>
          </TouchableOpacity>
        </View>
        {suggested.length > 0 ? (
          <>
            <SectionHeader title="وجهات تناسب هالوقت" />
            <RtlScrollRow contentContainerStyle={styles.row}>
              {suggested.map((destination) => (
                <DestinationCard
                  key={destination.id}
                  destination={destination}
                  onPress={() => navigation.navigate('DestinationDetail', { destinationId: destination.id })}
                />
              ))}
            </RtlScrollRow>
          </>
        ) : null}
      </ScrollView>
      {topImage.statusBar}
      {back}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    center: { justifyContent: 'center' },
    back: { position: 'absolute', right: spacing.lg },
    body: { padding: spacing.lg, gap: spacing.sm, marginBottom: spacing.md },
    countdown: {
      alignSelf: 'flex-end',
      backgroundColor: colors.accentSoft,
      color: colors.accentDark,
      borderRadius: radius.tag,
      overflow: 'hidden',
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      fontSize: fontSize.base,
      fontWeight: '700',
    },
    headline: { color: colors.text, fontSize: fontSize.title, fontWeight: '800', textAlign: 'right' },
    text: { color: colors.textMuted, fontSize: fontSize.bodyLg, textAlign: 'right' },
    note: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right' },
    primary: {
      minHeight: 48,
      marginTop: spacing.md,
      borderRadius: radius.button,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
    secondary: {
      minHeight: 48,
      flexDirection: 'row-reverse',
      gap: spacing.sm,
      borderRadius: radius.button,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryText: { color: colors.primaryInk, fontSize: fontSize.bodyLg, fontWeight: '700' },
    row: { flexDirection: 'row-reverse', gap: spacing.md, paddingHorizontal: spacing.lg },
  });
