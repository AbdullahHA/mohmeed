import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
} from 'react-native';
import Text from './Text';
import { Ionicons } from '@expo/vector-icons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import {
  PRAYER_LABELS,
  formatCountdown,
  formatTime,
  getNextPrayer,
  getPrayerTimesForDay,
  qiblaSide,
  type PrayerName,
  type PrayerPlace,
} from '../lib/prayerTimes';

/** Without a `timezone` the times are by the phone's clock, and the card says so. */
type Props = { coordinate: PrayerPlace; timezone?: string };

const PRAYER_ORDER: PrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

export default function PrayerTimesCard({ coordinate, timezone }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const todayTimes = useMemo(() => getPrayerTimesForDay(coordinate, now), [coordinate, now]);
  const next = useMemo(() => getNextPrayer(coordinate, now), [coordinate, now]);
  const qibla = useMemo(() => qiblaSide(coordinate), [coordinate]);
  const note = [qibla && `القبلة جهة ${qibla}`, timezone ? null : 'المواقيت بتوقيت جوالك'].filter(Boolean).join(' · ');

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Ionicons name="moon-outline" size={iconSize.sm} color={colors.primaryInk} />
        <Text style={styles.headerTitle}>مواقيت الصلاة</Text>
        <Text style={styles.nextLabel}>
          {PRAYER_LABELS[next.name]} {formatCountdown(next.at.getTime() - now.getTime())}
        </Text>
      </View>

      <View style={styles.timesRow}>
        {PRAYER_ORDER.map((p) => (
          <View key={p} style={[styles.timeCell, p === next.name && styles.timeCellActive]}>
            <Text style={[styles.timeLabel, p === next.name && styles.timeLabelActive]}>{PRAYER_LABELS[p]}</Text>
            <Text style={[styles.timeValue, p === next.name && styles.timeLabelActive]}>{formatTime(todayTimes[p], timezone)}</Text>
          </View>
        ))}
      </View>

      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  headerRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, marginBottom: spacing.sm },
  headerTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', flex: 1, textAlign: 'right' },
  nextLabel: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
  timesRow: { flexDirection: 'row-reverse', justifyContent: 'space-between' },
  timeCell: { alignItems: 'center', flex: 1 },
  timeCellActive: { backgroundColor: colors.primarySoft, borderRadius: radius.sm, paddingVertical: 4 },
  timeLabel: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
  timeLabelActive: { color: colors.primaryInk },
  timeValue: { color: colors.text, fontSize: fontSize.base, fontWeight: '700', marginTop: 2 },
  note: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.sm },
});
