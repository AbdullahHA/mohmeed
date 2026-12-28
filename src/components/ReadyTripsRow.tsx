import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import PlaceImage from './PlaceImage';
import RtlScrollRow from './RtlScrollRow';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { teamPlansFor } from '../data/tripTemplates';
import { countDays } from '../lib/tripDates';
import { NEUTRAL_COVER } from '../lib/tripDestination';
import type { RootStackParamList } from '../navigation/types';

type Props = { title?: string; limit?: number };

/** A few ready trips, each opening its plan. It has its own side margins, so the
 * row can scroll to the screen's edge. */
export default function ReadyTripsRow({ title = 'ابدأ من رحلة جاهزة', limit = 3 }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { cityOf, isHiddenCity } = useContent();

  const plans = teamPlansFor(new Date()).filter((plan) => !isHiddenCity(plan.destinationId)).slice(0, limit);
  if (plans.length === 0) return null;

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
              onPress={() => navigation.navigate('TripTemplateDetail', { templateId: plan.id })}
            >
              <PlaceImage source={city?.image ?? NEUTRAL_COVER} destinationId={plan.destinationId} style={styles.photo} />
              <View style={styles.words}>
                {/* The same shade as the trip card on Home: behind the words only. */}
                <LinearGradient colors={['rgba(10,14,30,0)', 'rgba(10,14,30,0.7)']} locations={[0, 0.6]} style={StyleSheet.absoluteFill} />
                <Text style={styles.city} numberOfLines={2} maxFontSizeMultiplier={1.4}>{city?.name ?? plan.title}</Text>
                <Text style={styles.days} numberOfLines={1} maxFontSizeMultiplier={1.4}>{countDays(plan.days)}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </RtlScrollRow>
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
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
  },
  photo: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  words: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, paddingTop: spacing.xxl },
  city: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  days: { color: '#fff', fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
});
