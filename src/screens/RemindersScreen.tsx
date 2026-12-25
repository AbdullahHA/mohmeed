import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { RowDivider } from '../components/ListRow';
import SwitchRow from '../components/SwitchRow';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { alertNotSaved } from '../lib/notSaved';
import { getNotificationPermissionStatus, registerForPushNotifications } from '../lib/pushNotifications';
import { getReminderSettings, REMINDER_TYPE_LABELS, setReminderEnabled, type ReminderType } from '../lib/smartReminders';

const TYPES = Object.keys(REMINDER_TYPE_LABELS) as ReminderType[];

/** What the app reminds you of, and whether the phone lets it. */
export default function RemindersScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { refreshReminders } = useAppState();
  const { profile, updateProfile } = useAuth();
  const [allowed, setAllowed] = useState<Awaited<ReturnType<typeof getNotificationPermissionStatus>> | null>(null);
  // What was chosen just now, until it's saved.
  const [hiding, setHiding] = useState<boolean | null>(null);
  const [settings, setSettings] = useState<Record<ReminderType, boolean> | null>(null);

  const check = useCallback(async () => {
    const status = await getNotificationPermissionStatus().catch(() => null);
    setAllowed((before) => {
      // Allowed just now, here or in the phone's settings: the reminders that
      // couldn't be set before are set.
      if (status === 'granted' && before && before !== 'granted') void refreshReminders();
      return status;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void check();
    getReminderSettings().then(setSettings);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => sub.remove();
  }, [check]);

  const allow = async () => {
    // The phone shows its question once. After a «no» only its settings can change it.
    if (allowed === 'undetermined' && profile) await registerForPushNotifications(profile.id);
    else await Linking.openSettings().catch(() => {});
    await check();
  };

  const toggle = async (type: ReminderType, value: boolean) => {
    const before = settings;
    if (!before) return;
    setSettings({ ...before, [type]: value });
    try {
      await setReminderEnabled(type, value);
    } catch {
      setSettings(before);
      alertNotSaved();
      return;
    }
    if (value) await refreshReminders();
  };

  const hideText = async (value: boolean) => {
    setHiding(value);
    const { error } = await updateProfile({ hide_message_text: value });
    setHiding(null);
    if (error) alertNotSaved();
  };

  const blocked = allowed === 'denied' || allowed === 'undetermined';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الإشعارات والتذكيرات</Text>
        <HeaderSpacer />
      </View>
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {allowed === 'granted' ? (
          <View style={[styles.state, { backgroundColor: colors.successSoft }]}>
            <Ionicons name="checkmark-circle" size={iconSize.lg} color={colors.successDark} />
            <Text style={styles.stateTitle}>الإشعارات شغالة على جوالك</Text>
          </View>
        ) : blocked ? (
          <View style={styles.blocked}>
            <View style={styles.blockedRow}>
              <Ionicons name="notifications-off-outline" size={iconSize.lg} color={colors.accentDark} />
              <View style={styles.blockedText}>
                <Text style={styles.stateTitle}>الإشعارات مقفلة على جوالك</Text>
                <Text style={styles.blockedNote}>
                  {allowed === 'denied'
                    ? 'ما بيوصلك أي تذكير أو رسالة لين تفتحها من إعدادات الجوال.'
                    : 'فعّلها عشان توصلك رسائل ربعك وتذكيرات رحلاتك.'}
                </Text>
              </View>
            </View>
            <TouchableOpacity style={styles.button} activeOpacity={0.85} accessibilityRole="button" onPress={allow}>
              <Text style={styles.buttonText}>{allowed === 'denied' ? 'افتح إعدادات الجوال' : 'فعّل الإشعارات'}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {profile ? (
          <>
            <Text style={styles.sectionTitle}>الرسائل</Text>
            <View style={styles.card}>
              <SwitchRow
                label="أخفِ نص الرسالة"
                hint="الإشعار يقول مين أرسل بس، بدون الكلام"
                value={!!(hiding ?? profile.hideMessageText)}
                busy={hiding !== null}
                onChange={hideText}
              />
            </View>
          </>
        ) : null}

        <Text style={styles.sectionTitle}>ذكّرني بـ</Text>
        {settings ? (
          <View style={styles.card}>
            {TYPES.map((type, i) => (
              <React.Fragment key={type}>
                {i > 0 ? <RowDivider full /> : null}
                <SwitchRow label={REMINDER_TYPE_LABELS[type]} value={settings[type]} onChange={(v) => toggle(type, v)} />
              </React.Fragment>
            ))}
          </View>
        ) : null}
        <Text style={styles.note}>التذكيرات تنحط على جوالك من رحلاتك ووثائقك، وتوصلك حتى بدون نت.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl * 2 },
  state: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, borderRadius: radius.lg, padding: spacing.lg },
  stateTitle: { flexShrink: 1, color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  blocked: { gap: spacing.md, backgroundColor: colors.accentSoft, borderRadius: radius.lg, padding: spacing.lg },
  blockedRow: { flexDirection: 'row-reverse', alignItems: 'flex-start', gap: spacing.md },
  blockedText: { flex: 1, gap: spacing.xs },
  blockedNote: { color: colors.text, fontSize: fontSize.body, lineHeight: 21, textAlign: 'right' },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.button, backgroundColor: colors.primary, paddingHorizontal: spacing.lg },
  buttonText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  sectionTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right', marginTop: spacing.xl, marginBottom: spacing.sm },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' },
  note: { color: colors.textMuted, fontSize: fontSize.base, lineHeight: 20, textAlign: 'right', marginTop: spacing.md },
});
