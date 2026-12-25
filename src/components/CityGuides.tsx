import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import RtlScrollRow from './RtlScrollRow';
import TourGuideCard from './TourGuideCard';
import { useTheme } from '../context/ThemeContext';
import { loadApprovedGuides, type TourGuideRow } from '../lib/tourGuides';
import type { Destination } from '../data/destinations';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

type Props = {
  city: Destination;
  /** The width of a guide who is the only one. */
  singleWidth: number;
};

/** «مرشدين في العلا»: nothing at all while there are none. */
export default function CityGuides({ city, singleWidth }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [guides, setGuides] = useState<TourGuideRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    setGuides([]);
    loadApprovedGuides(city.id)
      .then((rows) => !cancelled && setGuides(rows))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [city.id]);

  if (guides.length === 0) return null;
  return (
    <View>
      <View style={styles.header}>
        <Text style={styles.title}>مرشدين في {city.name}</Text>
        <TouchableOpacity
          hitSlop={12}
          activeOpacity={0.8}
          accessibilityRole="button"
          onPress={() => navigation.navigate('TourGuides', { destinationId: city.id })}
        >
          <Text style={styles.all}>الكل</Text>
        </TouchableOpacity>
      </View>
      <RtlScrollRow contentContainerStyle={styles.row}>
        {guides.map((guide) => (
          <TourGuideCard
            key={guide.id}
            guide={guide}
            width={guides.length === 1 ? singleWidth : 250}
            onPress={() => navigation.navigate('TourGuideProfile', { guideId: guide.id })}
          />
        ))}
      </RtlScrollRow>
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  header: { flexDirection: 'row-reverse', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.md },
  title: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  all: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
  row: { flexDirection: 'row-reverse', gap: spacing.md, paddingVertical: spacing.md },
});
