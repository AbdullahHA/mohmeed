import React, { useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import PlaceImage from './PlaceImage';
import PlanStartSheet from './PlanStartSheet';
import RtlScrollRow from './RtlScrollRow';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useContent } from '../context/ContentContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { teamPlansFor } from '../data/tripTemplates';
import { Alert } from '../lib/alert';
import { countDays } from '../lib/tripDates';
import { NEUTRAL_COVER } from '../lib/tripDestination';
import type { TripTemplate } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Props = { title?: string; limit?: number };

/** A few ready trips: pick one, pick its first day, and the whole schedule is
 * there. It has its own side margins, so the row can scroll to the screen's edge. */
export default function ReadyTripsRow({ title = 'ابدأ من رحلة جاهزة', limit = 3 }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { applyTripTemplate } = useAppState();
  const { cityOf, isHiddenCity } = useContent();
  const { requireAccount } = useRequireAccount();
  const [chosen, setChosen] = useState<TripTemplate | null>(null);

  const plans = teamPlansFor(new Date()).filter((plan) => !isHiddenCity(plan.destinationId)).slice(0, limit);
  if (plans.length === 0) return null;

  const start = async (startDate: string | null) => {
    if (!chosen) return;
    const trip = await applyTripTemplate(chosen.id, startDate);
    if (!trip) {
      Alert.alert('ما قدرنا ننشئ الرحلة', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    setChosen(null);
    navigation.navigate('TripDetail', { tripId: trip.id });
  };

  return (
    <View>
      <Text style={styles.heading}>{title}</Text>
      <RtlScrollRow contentContainerStyle={styles.row}>
        {plans.map((plan) => {
          const city = cityOf(plan.destinationId);
          return (
            <TouchableOpacity
              key={plan.id}
              style={styles.card}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`${plan.title}، ${countDays(plan.days)}`}
              onPress={() => requireAccount('trip', () => setChosen(plan))}
            >
              <PlaceImage source={city?.image ?? NEUTRAL_COVER} destinationId={plan.destinationId} style={styles.photo} />
              <View style={styles.shade} />
              <Text style={styles.city} numberOfLines={2} maxFontSizeMultiplier={1.4}>{city?.name ?? plan.title}</Text>
              <Text style={styles.days} numberOfLines={1} maxFontSizeMultiplier={1.4}>{countDays(plan.days)}</Text>
            </TouchableOpacity>
          );
        })}
      </RtlScrollRow>
      {chosen ? <PlanStartSheet title={chosen.title} days={chosen.days} onStart={start} onClose={() => setChosen(null)} /> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  heading: {
    color: colors.text,
    fontSize: fontSize.subtitle,
    fontWeight: '700',
    textAlign: 'right',
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.sm,
  },
  row: { flexDirection: 'row-reverse', gap: spacing.sm, paddingHorizontal: spacing.lg },
  card: {
    width: 132,
    minHeight: 156,
    justifyContent: 'flex-end',
    padding: spacing.md,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
  },
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  city: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  days: { color: '#fff', fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
