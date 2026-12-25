import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import EventRow from './EventRow';
import { useAppState } from '../context/AppState';
import { useTheme } from '../context/ThemeContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import type { Destination } from '../data/destinations';
import type { EventRow as Event } from '../lib/events';
import { findDestinationByName } from '../lib/tripDestination';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** Opens the page for suggesting a place, once there's an account to send it from. */
export function useSuggestPlace() {
  const navigation = useNavigation<Nav>();
  const { requireAccount } = useRequireAccount();
  return (about: RootStackParamList['SuggestPlace']) =>
    requireAccount('suggestPlace', () => navigation.navigate('SuggestPlace', about));
}

export function SuggestPlaceCard({ city, title = 'تعرف مكان مو موجود؟' }: { city?: string; title?: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const suggestPlace = useSuggestPlace();
  return (
    <TouchableOpacity style={styles.suggest} activeOpacity={0.8} accessibilityRole="button" onPress={() => suggestPlace({ city })}>
      <Ionicons name="add-circle" size={iconSize.lg} color={colors.primaryInk} />
      <View style={styles.words}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>اقترحه، ونضيفه بعد ما نراجعه</Text>
      </View>
    </TouchableOpacity>
  );
}

/** What a city offers before it has places: سند, its events, and suggesting the first one. */
export default function EmptyCity({ city, events, children }: { city: Destination; events: Event[]; children?: React.ReactNode }) {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { sendGuideMessage } = useAppState();
  const cityEvents = events.filter((e) => findDestinationByName([city], e.city)).slice(0, 3);
  return (
    <View style={styles.wrap}>
      <View style={styles.ask}>
        <Text style={styles.title}>نجمع أماكن {city.name} الحين</Text>
        <Text style={styles.text}>لين تجهز، سند يقدر يساعدك</Text>
        <TouchableOpacity
          style={styles.askButton}
          activeOpacity={0.85}
          accessibilityRole="button"
          onPress={() => {
            sendGuideMessage(`وش أفضل وقت وأماكن أزورها في ${city.name}؟`);
            navigation.navigate('GuideChat');
          }}
        >
          <Ionicons name="sparkles" size={iconSize.sm} color={colors.textOnPrimary} />
          <Text style={styles.askText}>اسأل سند عن {city.name}</Text>
        </TouchableOpacity>
      </View>
      {cityEvents.length > 0 ? (
        <View>
          <Text style={styles.heading}>فعاليات في {city.name}</Text>
          {cityEvents.map((event) => <EventRow key={event.id} event={event} showCity={false} />)}
        </View>
      ) : null}
      {children}
      <SuggestPlaceCard city={city.name} title={`تعرف مكان حلو في ${city.name}؟`} />
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { gap: spacing.xl },
  ask: { backgroundColor: colors.primarySoft, borderRadius: radius.card, padding: spacing.lg, gap: spacing.xs },
  askButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 44,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  askText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  heading: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  words: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  text: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  suggest: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.card,
    backgroundColor: colors.primarySoft,
  },
});
