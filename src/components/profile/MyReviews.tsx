import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import { RowDivider } from '../ListRow';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { useContent } from '../../context/ContentContext';
import type { RootStackParamList } from '../../navigation/types';

export type Rating = { placeId: string; stars: number };

/** The places you rated. `null` is still loading. */
export default function MyReviews({ ratings, onRetry }: { ratings: Rating[] | 'failed' | null; onRetry: () => void }) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { allPlaces } = useContent();
  if (ratings === 'failed') {
    return (
      <TouchableOpacity activeOpacity={0.8} accessibilityRole="button" onPress={onRetry}>
        <Text style={styles.empty}>ما قدرنا نحمّل تقييماتك. اضغط هنا وحاول مرة ثانية</Text>
      </TouchableOpacity>
    );
  }
  if (ratings === null) return <Text style={styles.empty}>جاري التحميل...</Text>;
  if (ratings.length === 0) return <Text style={styles.empty}>ما قيّمت أي مكان بعد. افتح صفحة أي مكان زرته وقيّمه</Text>;
  return (
    <View style={styles.card}>
      {ratings.map((rating, i) => {
        const name = allPlaces.find((p) => p.id === rating.placeId)?.name ?? 'مكان قيّمته';
        return (
          <React.Fragment key={rating.placeId}>
            {i > 0 ? <RowDivider full /> : null}
            <TouchableOpacity
              style={styles.row}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`${name}، ${rating.stars} من 5`}
              onPress={() => navigation.navigate('PlaceDetail', { placeId: rating.placeId })}
            >
              <Text style={styles.name}>{name}</Text>
              <Ionicons name="star" size={iconSize.xs} color={colors.accent} />
              <Text style={styles.stars}>{rating.stars} من 5</Text>
            </TouchableOpacity>
          </React.Fragment>
        );
      })}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  empty: { color: colors.textMuted, fontSize: fontSize.base, lineHeight: 20, textAlign: 'center', paddingVertical: spacing.xl, paddingHorizontal: spacing.xl },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    marginHorizontal: spacing.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  name: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  stars: { color: colors.textMuted, fontSize: fontSize.base },
});
