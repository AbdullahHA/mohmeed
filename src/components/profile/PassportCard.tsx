import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../Text';
import StampCircle from './StampCircle';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import type { MyTravelStats } from '../../hooks/useTravelStats';

const STAMP = 56;

type Props = {
  stats: MyTravelStats;
  onOpen: () => void;
  onAdd: () => void;
  onDestination: (destinationId: string) => void;
};

/** The passport on your profile: your level, the last stamps and one button to add. */
export default function PassportCard({ stats, onOpen, onAdd, onDestination }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.card}>
      <TouchableOpacity
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`جواز رحلاتي، ${stats.worldPercent}% من العالم. ${stats.caption}`}
        onPress={onOpen}
      >
        <View style={styles.top}>
          <Text style={styles.title}>جواز رحلاتي</Text>
          <View style={styles.world}>
            <Text style={styles.worldText}>{stats.worldPercent}% من العالم</Text>
            <Ionicons name="chevron-back" size={iconSize.sm} color={SOFT} />
          </View>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.round(stats.progress * 100)}%` }]} />
        </View>
        <Text style={styles.caption}>{stats.caption}</Text>
      </TouchableOpacity>

      <View style={styles.stamps}>
        {stats.stamps.slice(0, 3).map((stamp) => (
          <TouchableOpacity
            key={stamp.id}
            style={styles.cell}
            activeOpacity={0.85}
            accessibilityRole="button"
            onPress={() => (stamp.destinationId ? onDestination(stamp.destinationId) : onOpen())}
          >
            <StampCircle stamp={stamp} size={STAMP} />
            <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.5}>{stamp.name}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity style={styles.cell} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="أضف ختم لجوازك" onPress={onAdd}>
          <View style={styles.add}>
            <Ionicons name="add" size={iconSize.lg} color="#fff" />
          </View>
          <Text style={styles.name} numberOfLines={1} maxFontSizeMultiplier={1.5}>أضف</Text>
        </TouchableOpacity>
        {/* Keeps the circles in their places while there are fewer than three. */}
        {Array.from({ length: Math.max(0, 3 - stats.stamps.length) }, (_, i) => (
          <View key={i} style={styles.cell} />
        ))}
      </View>
    </View>
  );
}

// The card is navy in both modes.
const SOFT = '#dbe4ff';

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: { backgroundColor: colors.primaryDark, borderRadius: radius.lg, padding: spacing.lg },
  top: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.sm },
  title: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  world: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  worldText: { color: SOFT, fontSize: fontSize.base, fontWeight: '600' },
  track: {
    height: 6,
    flexDirection: 'row-reverse',
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent },
  caption: { color: SOFT, fontSize: fontSize.small, textAlign: 'right' },
  stamps: { flexDirection: 'row-reverse', justifyContent: 'space-between', marginTop: spacing.lg },
  cell: { flex: 1, alignItems: 'center', gap: spacing.xs },
  name: { color: '#fff', fontSize: fontSize.small, fontWeight: '600', textAlign: 'center' },
  add: {
    width: STAMP,
    height: STAMP,
    borderRadius: STAMP / 2,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
