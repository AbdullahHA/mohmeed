import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import PlaceImage from '../PlaceImage';
import { fontSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useContent } from '../../context/ContentContext';
import { countOf, DAYS } from '../../lib/arabicCount';
import { findDestinationByName, NEUTRAL_COVER } from '../../lib/tripDestination';
import type { RootStackParamList } from '../../navigation/types';

/** As list_published_trips and guest_profile give them. */
export type Plan = { id: string; title: string; destination: string; cover_image_url: string | null; days: number };

/** The trips someone published, each with its city's photo. */
export default function PlanRows({ plans, action }: { plans: Plan[]; action: string }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { allDestinations } = useContent();
  return (
    <View style={styles.list}>
      {plans.map((plan) => {
        const city = findDestinationByName(allDestinations, plan.destination);
        return (
          <TouchableOpacity
            key={plan.id}
            style={styles.row}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`${plan.title}، ${plan.destination}، ${action}`}
            onPress={() => navigation.navigate('PublishedTrip', { tripId: plan.id })}
          >
            <View style={styles.photo}>
              <PlaceImage
                source={plan.cover_image_url ? { uri: plan.cover_image_url } : city?.image ?? NEUTRAL_COVER}
                destinationId={city?.id}
                style={styles.photoFill}
              />
            </View>
            <View style={styles.words}>
              <Text style={styles.title}>{plan.title}</Text>
              <Text style={styles.city}>{plan.days > 0 ? `${plan.destination}، ${countOf(plan.days, DAYS)}` : plan.destination}</Text>
            </View>
            <Text style={styles.action}>{action}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  list: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 80,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  photo: { width: 88, alignSelf: 'stretch' },
  photoFill: { position: 'absolute', width: '100%', height: '100%' },
  words: { flex: 1, gap: 2, paddingVertical: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  city: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  action: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', paddingLeft: spacing.lg },
});
