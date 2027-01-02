import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import BackButton from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { Alert } from '../lib/alert';
import { INTEREST_TAGS } from '../data/destinations';
import { getNotificationPermissionStatus, registerForPushNotifications } from '../lib/pushNotifications';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const TOTAL_STEPS = 3;

export default function OnboardingQuizScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile, updateInterests } = useAuth();
  const { destinations } = useContent();

  const [step, setStep] = useState(1);
  const [selectedInterests, setSelectedInterests] = useState<string[]>(profile?.interests ?? []);
  const [startDestinationId, setStartDestinationId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notifDecided, setNotifDecided] = useState(false);
  const [enablingNotifs, setEnablingNotifs] = useState(false);

  useEffect(() => {
    getNotificationPermissionStatus().then((status) => setNotifDecided(status === 'granted' || status === 'denied'));
  }, []);

  const toggleInterest = (tag: string) => {
    setSelectedInterests((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSkip = () => navigation.goBack();

  const handleNext = () => {
    // Already decided on a previous install/screen (granted or denied) —
    // the OS won't show the dialog again, so asking here would be a dead
    // screen with no effect.
    if (step === TOTAL_STEPS - 1 && notifDecided) {
      handleFinish();
      return;
    }
    if (step < TOTAL_STEPS) {
      setStep(step + 1);
      return;
    }
    handleFinish();
  };

  const handleEnableNotifications = async () => {
    if (!profile) {
      handleFinish();
      return;
    }
    setEnablingNotifs(true);
    await registerForPushNotifications(profile.id);
    setEnablingNotifs(false);
    handleFinish();
  };

  const handleFinish = async () => {
    setSaving(true);
    const failed = selectedInterests.length > 0 && !!(await updateInterests(selectedInterests)).error;
    setSaving(false);
    if (failed) {
      Alert.alert('ما انحفظت اهتماماتك', 'تأكد من اتصالك بالإنترنت وحاول مرة ثانية، أو اخترها بعدين من ملفك الشخصي.', [
        { text: 'حاول مرة ثانية', onPress: () => void handleFinish() },
        { text: 'بعدين', style: 'cancel', onPress: leave },
      ]);
      return;
    }
    leave();
  };

  const leave = () => {
    if (startDestinationId) {
      navigation.replace('DestinationDetail', { destinationId: startDestinationId });
    } else {
      navigation.goBack();
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton icon="close" onPress={handleSkip} />
        <Text style={styles.stepCounter}>{step}/{TOTAL_STEPS}</Text>
        <View style={styles.progressRow}>
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <View key={i} style={[styles.progressBar, i < step && styles.progressBarActive]} />
          ))}
        </View>
      </View>

      <ScrollView key={step} style={styles.flex} contentContainerStyle={styles.body}>
        {step === 1 ? (
          <>
            <Text style={styles.title}>أهلًا {profile?.name ?? ''}، وش يهمّك؟</Text>
            <Text style={styles.subtitle}>اختر ما تحب، ونبني توصياتك عليه.</Text>
            <View style={styles.chipsWrap}>
              {INTEREST_TAGS.map((tag) => {
                const active = selectedInterests.includes(tag);
                return (
                  <TouchableOpacity
                    key={tag}
                    style={[styles.chip, active && styles.chipActive]}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => toggleInterest(tag)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{tag}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : step === 2 ? (
          <>
            <Text style={styles.title}>من أي وجهة نبدأ؟</Text>
            <Text style={styles.subtitle}>نفتح لك صفحتها أول ما نخلص.</Text>
            <View style={styles.chipsWrap}>
              {destinations.map((destination) => {
                const active = startDestinationId === destination.id;
                return (
                  <TouchableOpacity
                    key={destination.id}
                    style={[styles.chip, active && styles.chipActive]}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setStartDestinationId(active ? null : destination.id)}
                  >
                    <Ionicons name="location" size={iconSize.xs} color={active ? colors.primaryInk : colors.red} />
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{destination.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : (
          <View style={styles.notifStep}>
            <View style={styles.notifBadge}>
              <Ionicons name="notifications" size={iconSize.xl} color={colors.accentDark} />
            </View>
            <Text style={[styles.title, styles.notifCenterText]}>خلك على اطلاع</Text>
            <Text style={[styles.subtitle, styles.notifCenterText]}>
              فعّل الإشعارات عشان توصلك تذكيرات رحلتك وطلبات الأصدقاء والردود.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Always in reach, however long the list or large the text. */}
      <View style={styles.actions}>
        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.nextButton, (saving || enablingNotifs) && styles.nextButtonDisabled]}
            activeOpacity={0.85}
            accessibilityRole="button"
            disabled={saving || enablingNotifs}
            onPress={step === TOTAL_STEPS ? handleEnableNotifications : handleNext}
          >
            {saving || enablingNotifs ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <Text style={styles.nextButtonText}>
                {step < TOTAL_STEPS ? 'التالي' : 'تفعيل الإشعارات'}
              </Text>
            )}
          </TouchableOpacity>
          {step > 1 ? (
            <TouchableOpacity style={styles.backButton} activeOpacity={0.85} accessibilityRole="button" onPress={() => setStep(step - 1)}>
              <Text style={styles.backButtonText}>رجوع</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity style={styles.later} activeOpacity={0.7} accessibilityRole="button" onPress={step === TOTAL_STEPS ? handleFinish : handleSkip}>
          <Text style={styles.laterText}>لاحقًا</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  stepCounter: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '600' },
  progressRow: { flex: 1, flexDirection: 'row-reverse', gap: spacing.xs },
  progressBar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: colors.border },
  progressBarActive: { backgroundColor: colors.primary },
  flex: { flex: 1 },
  body: { padding: spacing.lg, paddingTop: spacing.xl },
  actions: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.xs },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: spacing.xs, marginBottom: spacing.xl },
  chipsWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  notifStep: { alignItems: 'center', paddingTop: spacing.xl },
  notifBadge: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  notifCenterText: { textAlign: 'center' },
  chip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
  footer: { flexDirection: 'row-reverse', gap: spacing.sm },
  nextButton: {
    flex: 1,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  nextButtonDisabled: { opacity: 0.6 },
  nextButtonText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
  backButton: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
  },
  backButtonText: { color: colors.text, fontWeight: '700', fontSize: fontSize.bodyLg },
  laterText: { color: colors.textFaint, fontSize: fontSize.base, fontWeight: '600', textAlign: 'center' },
  later: { minHeight: 44, justifyContent: 'center' },
});
