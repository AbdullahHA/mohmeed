import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from './Text';
import PlaceImage from './PlaceImage';
import { useTheme } from '../context/ThemeContext';
import type { Destination } from '../data/destinations';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

/** A city among search results, in the shape of a `PlaceRow`. */
export default function CityRow({ city }: { city: Destination }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.8}
      accessibilityRole="button"
      onPress={() => navigation.navigate('DestinationDetail', { destinationId: city.id })}
    >
      <PlaceImage source={city.image} destinationId={city.id} style={styles.photo} />
      <View style={styles.words}>
        <Text style={styles.name} numberOfLines={1}>{city.name}</Text>
        <Text style={styles.about} numberOfLines={1}>{city.country ? `مدينة، ${city.country}` : 'مدينة'}</Text>
      </View>
    </TouchableOpacity>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  photo: { width: 56, height: 56, borderRadius: radius.md },
  words: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  about: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
});
