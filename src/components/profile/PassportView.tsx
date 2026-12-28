import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import CircularProgress from '../CircularProgress';
import DestinationsMapView from '../DestinationsMapView';
import RtlScrollRow from '../RtlScrollRow';
import StampCircle from './StampCircle';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useContent } from '../../context/ContentContext';
import { useTheme } from '../../context/ThemeContext';
import { PASSPORT_BADGES } from '../../data/passportBadges';
import { useColumnWidth } from '../../lib/columns';
import { stampPage, type Stamp, type TravelStats } from '../../lib/travelStats';
import type { RootStackParamList } from '../../navigation/types';

type Props = {
  stats: TravelStats;
  /** Your own only: where you are on the way to the next level. */
  level?: { label: string; progress: number; caption: string };
  /** Beside «كل الأختام». */
  action?: React.ReactNode;
  /** Under that title. */
  note?: React.ReactNode;
  emptyText: string;
  /** What a stamp added by hand opens for its owner. A city with a page opens that, and this on a long press. */
  onManualStamp?: (stamp: Stamp) => void;
};

/** A passport's page, yours or someone else's. */
export default function PassportView({ stats, level, action, note, emptyText, onManualStamp }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations: ours } = useContent();
  const cell = useColumnWidth(3, spacing.md, spacing.lg);
  const { countries, countriesCount, citiesCount, worldPercent, stamps } = stats;
  const badgeContext = { stampsCount: stamps.length, countriesVisited: countriesCount, countriesSet: countries, worldPercent };
  const onMap = stats.destinations.filter(
    (d): d is typeof d & { latitude: number; longitude: number } => typeof d.latitude === 'number' && typeof d.longitude === 'number'
  );

  const pages = new Map(stamps.map((stamp) => [stamp.id, stampPage(stamp, ours)]));

  return (
    <>
      <View style={styles.navyCard}>
        <CircularProgress size={84} strokeWidth={7} progress={worldPercent / 100} color={colors.accent} trackColor="rgba(255,255,255,0.18)">
          <Text style={styles.ringPercent} maxFontSizeMultiplier={1.2}>{worldPercent}%</Text>
          <Text style={styles.ringCaption} maxFontSizeMultiplier={1.2}>من العالم</Text>
        </CircularProgress>
        {level ? (
          <>
            <Text style={styles.levelText}>{level.label}</Text>
            <View style={styles.xpTrack}>
              <View style={[styles.xpFill, { width: `${Math.round(level.progress * 100)}%` }]} />
            </View>
            <Text style={styles.caption}>{level.caption}</Text>
          </>
        ) : null}
        <View style={styles.statsRow}>
          <View style={styles.statCell} accessible>
            <Text style={styles.statValue}>{countriesCount}</Text>
            <Text style={styles.statLabel}>دول</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statCell} accessible>
            <Text style={styles.statValue}>{citiesCount}</Text>
            <Text style={styles.statLabel}>مدن</Text>
          </View>
        </View>
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>الشارات</Text>
      </View>
      <RtlScrollRow contentContainerStyle={styles.badgesRow}>
        {PASSPORT_BADGES.map((badge) => {
          const unlocked = badge.isUnlocked(badgeContext);
          return (
            <View key={badge.id} style={styles.badgeCell} accessible accessibilityLabel={`${badge.label}، ${unlocked ? 'مفتوحة' : 'مقفلة'}. ${badge.description}`}>
              <View style={[styles.badgeCircle, unlocked ? styles.badgeCircleUnlocked : styles.badgeCircleLocked]}>
                <Ionicons name={badge.icon} size={iconSize.lg} color={unlocked ? colors.accentDark : colors.textFaint} />
                {!unlocked ? (
                  <View style={styles.badgeLockDot}>
                    <Ionicons name="lock-closed" size={iconSize.xs} color={colors.textFaint} />
                  </View>
                ) : null}
              </View>
              <Text style={[styles.badgeLabel, !unlocked && styles.badgeLabelLocked]} numberOfLines={2} maxFontSizeMultiplier={1.5}>
                {badge.label}
              </Text>
              <Text style={styles.badgeDescription} numberOfLines={2}>{badge.description}</Text>
            </View>
          );
        })}
      </RtlScrollRow>

      {onMap.length > 0 ? (
        <View style={styles.mapWrap}>
          <DestinationsMapView
            destinations={onMap}
            onMarkerPress={(destination) => navigation.navigate('DestinationDetail', { destinationId: destination.id })}
          />
        </View>
      ) : null}

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle}>كل الأختام{stamps.length > 0 ? ` (${stamps.length})` : ''}</Text>
        {action}
      </View>
      {note}
      {stamps.length === 0 ? (
        <Text style={styles.emptyMuted}>{emptyText}</Text>
      ) : (
        <View style={styles.grid}>
          {stamps.map((stamp) => {
            const destinationId = pages.get(stamp.id);
            const details = stamp.manualId && onManualStamp ? () => onManualStamp(stamp) : undefined;
            const press = destinationId ? () => navigation.navigate('DestinationDetail', { destinationId }) : details;
            return (
              <TouchableOpacity
                key={stamp.id}
                style={[styles.gridCell, { width: cell }]}
                activeOpacity={0.85}
                disabled={!press}
                accessibilityRole={press ? 'button' : 'text'}
                onPress={press}
                onLongPress={details}
              >
                <StampCircle stamp={stamp} size={72} />
                <Text style={styles.stampName} numberOfLines={1}>{stamp.name}</Text>
                <Text style={styles.stampDate} numberOfLines={1}>{stamp.detail}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      {onManualStamp && stamps.some((stamp) => stamp.manualId && pages.get(stamp.id)) ? (
        <Text style={styles.emptyMuted}>لحذف ختم أضفته بنفسك، اضغط عليه مطوّل</Text>
      ) : null}
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  navyCard: {
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  ringPercent: { color: colors.textOnPrimary, fontSize: fontSize.title, fontWeight: '700' },
  ringCaption: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.tiny },
  levelText: { color: colors.accent, fontSize: fontSize.subtitle, fontWeight: '700', marginTop: spacing.xs },
  xpTrack: { flexDirection: 'row-reverse', width: '70%', height: 6, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  xpFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent },
  caption: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.small, fontWeight: '600' },
  statsRow: { flexDirection: 'row-reverse', gap: spacing.xxl, marginTop: spacing.md },
  statCell: { alignItems: 'center' },
  statDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.25)' },
  statValue: { color: colors.textOnPrimary, fontSize: fontSize.title, fontWeight: '700' },
  statLabel: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.small },
  badgesRow: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, gap: spacing.md },
  badgeCell: { width: 84, alignItems: 'center' },
  badgeCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  badgeCircleUnlocked: { backgroundColor: colors.primarySoft, borderColor: colors.accentDark },
  badgeCircleLocked: { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
  badgeLockDot: {
    position: 'absolute',
    bottom: -2,
    left: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeLabel: { color: colors.text, fontSize: fontSize.small, fontWeight: '700', textAlign: 'center', marginTop: spacing.xs },
  badgeLabelLocked: { color: colors.textFaint },
  badgeDescription: { color: colors.textFaint, fontSize: fontSize.tiny, textAlign: 'center', marginTop: 2 },
  mapWrap: { height: 180, margin: spacing.lg, borderRadius: radius.md, overflow: 'hidden' },
  sectionHeaderRow: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  emptyMuted: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'center', paddingVertical: spacing.lg },
  grid: { flexDirection: 'row-reverse', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.lg, paddingHorizontal: spacing.lg },
  gridCell: { alignItems: 'center' },
  stampName: { color: colors.text, fontSize: fontSize.small, fontWeight: '700', textAlign: 'center', marginTop: spacing.xs },
  stampDate: { color: colors.textMuted, fontSize: fontSize.tiny, fontWeight: '600', textAlign: 'center' },
});
