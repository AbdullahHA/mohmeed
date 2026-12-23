import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import DesertHero from '../components/DesertHero';
import { getYearWrappedStats, getTravelGoalNote, saveTravelGoalNote } from '../lib/yearWrapped';
import { formatTripDateRange } from '../lib/tripDates';

// "يلا نسافر — ملخص سنتك": the yearly-wrapped summary opened from
// HomeScreen's birthday banner (see src/lib/yearWrapped.ts's
// isBirthdayToday). Not yet registered in RootStackParamList/
// RootNavigator.tsx — see the handoff note this screen's author reported
// back for the exact registration info.
export default function YearWrappedScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { trips } = useAppState();
  const { profile } = useAuth();

  const stats = useMemo(() => getYearWrappedStats(trips), [trips]);

  const [goal, setGoal] = useState('');
  const [goalLoaded, setGoalLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedTick, setSavedTick] = useState(false);

  useEffect(() => {
    if (!profile) {
      setGoalLoaded(true);
      return;
    }
    getTravelGoalNote(profile.id).then((note) => {
      setGoal(note);
      setGoalLoaded(true);
    });
  }, [profile?.id]);

  const handleSaveGoal = async () => {
    if (!profile || saving) return;
    setSaving(true);
    setSavedTick(false);
    await saveTravelGoalNote(profile.id, goal.trim());
    setSaving(false);
    setSavedTick(true);
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="إغلاق" hitSlop={12}>
            <Ionicons name="close" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>ملخص سنتك</Text>
          <View style={{ width: 22 }} />
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <DesertHero dark style={styles.hero}>
            <View style={styles.heroIn}>
              <Text style={styles.heroEyebrow}>يلا نسافر</Text>
              <Text style={styles.heroTitle}>ملخص سنتك 🎉</Text>
            </View>
          </DesertHero>

          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{stats.tripsCount}</Text>
              <Text style={styles.statLabel}>رحلة هالسنة</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{stats.destinationNames.length}</Text>
              <Text style={styles.statLabel}>وجهة مختلفة</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statValue}>{stats.totalDays > 0 ? stats.totalDays : '—'}</Text>
              <Text style={styles.statLabel}>يوم سفر</Text>
            </View>
          </View>

          {stats.destinationNames.length > 0 ? (
            <View style={styles.destList}>
              <Text style={styles.destListTitle}>وين سافرت:</Text>
              <Text style={styles.destListText}>{stats.destinationNames.join('، ')}</Text>
            </View>
          ) : (
            <Text style={styles.emptyMuted}>ما عندك رحلات بتواريخ محددة بهالسنة بعد — خطط رحلتك الأولى!</Text>
          )}

          {stats.highlightTrip ? (
            <View style={styles.highlightCard}>
              <Ionicons name="sparkles-outline" size={18} color={colors.accentDark} />
              <View style={{ flex: 1 }}>
                <Text style={styles.highlightTitle}>أطول رحلة لك: {stats.highlightTrip.destination}</Text>
                <Text style={styles.highlightSubtitle}>
                  {formatTripDateRange(stats.highlightTrip.startDate, stats.highlightTrip.endDate)}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.goalCard}>
            <Text style={styles.goalTitle}>وش هدفك بالسفر السنة الجاية؟</Text>
            <TextInput
              style={styles.goalInput}
              placeholder="مثلاً: أزور 3 وجهات جديدة..."
              placeholderTextColor={colors.textFaint}
              value={goal}
              onChangeText={setGoal}
              textAlign="right"
              multiline
              maxLength={200}
              editable={goalLoaded}
            />
            {savedTick ? <Text style={styles.savedText}>تم الحفظ ✓</Text> : null}
            <TouchableOpacity
              style={[styles.saveButton, (saving || !goalLoaded) && styles.saveButtonDisabled]}
              activeOpacity={0.85}
              disabled={saving || !goalLoaded}
              onPress={handleSaveGoal}
            >
              {saving ? (
                <ActivityIndicator color={colors.textOnPrimary} />
              ) : (
                <Text style={styles.saveButtonText}>احفظ هدفك</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.lg },
  hero: { height: 150, borderRadius: radius.xl, marginBottom: spacing.sm },
  heroIn: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  heroEyebrow: { color: 'rgba(255,255,255,0.85)', fontSize: fontSize.small, fontWeight: '600' },
  heroTitle: { color: '#fff', fontSize: fontSize.heading, fontWeight: '700' },
  statsGrid: { flexDirection: 'row-reverse', gap: spacing.sm },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
    alignItems: 'center',
  },
  statValue: { color: colors.primary, fontSize: fontSize.heading, fontWeight: '700' },
  statLabel: { color: colors.textMuted, fontSize: fontSize.small, marginTop: spacing.xs, textAlign: 'center' },
  destList: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  destListTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  destListText: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', lineHeight: 18 },
  emptyMuted: { color: colors.textFaint, fontSize: fontSize.base, textAlign: 'right' },
  highlightCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  highlightTitle: { color: colors.accentDark, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  highlightSubtitle: { color: colors.accentDark, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  goalCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  goalTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  goalInput: {
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.body,
    minHeight: 70,
    textAlignVertical: 'top',
  },
  savedText: { color: colors.success, fontSize: fontSize.small, textAlign: 'right' },
  saveButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
