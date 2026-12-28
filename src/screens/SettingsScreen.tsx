import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import DangerButton from '../components/DangerButton';
import ListRow, { RowDivider } from '../components/ListRow';
import SwitchRow from '../components/SwitchRow';
import ProfileUnavailable from '../components/profile/ProfileUnavailable';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { useSignOut } from '../hooks/useSignOut';
import { ensureAiConsent, getAiConsent, setAiConsent } from '../lib/aiConsent';
import { Alert } from '../lib/alert';
import { authenticateWithBiometrics, getBiometricLockEnabled, isBiometricAvailable, setBiometricLockEnabled } from '../lib/biometric';
import { getHijriDateEnabled, setHijriDateEnabled } from '../lib/hijriSetting';
import { getMarketingConsent, type MarketingConsent } from '../lib/marketingConsent';
import { shareMyData } from '../lib/myData';
import { alertNotSaved } from '../lib/notSaved';
import { openLink } from '../lib/openLink';
import { getNotificationPermissionStatus } from '../lib/pushNotifications';
import { STORE_URL } from '../lib/shareLinks';
import { isMinor } from '../hooks/useGuestProfileOffer';
import { visitChoice } from '../lib/visitPrivacy';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const APPEARANCE: Record<ThemeMode, string> = { system: 'تلقائي', light: 'فاتح', dark: 'داكن' };

/** A titled card of rows, with a line between each two. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const rows = React.Children.toArray(children);
  return (
    <>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      <View style={styles.card}>
        {rows.map((row, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <RowDivider /> : null}
            {row}
          </React.Fragment>
        ))}
      </View>
    </>
  );
}

export default function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors, mode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile, session, deleteAccount, updateProfile } = useAuth();
  const { signUp } = useRequireAccount();
  const { country, currency } = useRegion();
  const confirmSignOut = useSignOut();
  const hasPassword = (session?.user?.app_metadata?.provider ?? 'email') === 'email';
  const userId = profile?.id;

  const [deleting, setDeleting] = useState(false);
  const [savingGuest, setSavingGuest] = useState(false);
  const [preparingData, setPreparingData] = useState(false);
  // Null until the phone answers.
  const [lock, setLock] = useState<{ available: boolean; on: boolean } | null>(null);
  const [hijri, setHijri] = useState(false);
  const [aiConsent, setAiConsentShown] = useState(false);
  const [notifications, setNotifications] = useState<string | null>(null);
  const [marketing, setMarketing] = useState<MarketingConsent | null>(null);

  useEffect(() => {
    Promise.all([isBiometricAvailable(), getBiometricLockEnabled()]).then(([available, enabled]) =>
      setLock({ available, on: available && enabled })
    );
    getHijriDateEnabled().then(setHijri);
  }, []);

  // These are changed on their own pages, so they're read again on the way back.
  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      let active = true;
      getNotificationPermissionStatus().then((s) => active && setNotifications(s)).catch(() => {});
      getMarketingConsent(userId).then((c) => active && setMarketing(c));
      getAiConsent(userId).then((c) => active && setAiConsentShown(c));
      return () => {
        active = false;
      };
    }, [userId])
  );

  const toggleLock = async (on: boolean) => {
    // Off too: whoever holds an open phone shouldn't be able to remove the lock.
    if (!(await authenticateWithBiometrics(on ? 'فعّل قفل التطبيق' : 'أكّد إنك صاحب الحساب'))) return;
    try {
      await setBiometricLockEnabled(on);
      setLock((now) => now && { ...now, on });
    } catch {
      alertNotSaved();
    }
  };

  const toggleHijri = async (on: boolean) => {
    setHijri(on);
    try {
      await setHijriDateEnabled(on);
    } catch {
      setHijri(!on);
      alertNotSaved();
    }
  };

  const minor = isMinor(profile?.birthDate ?? null);
  const toggleGuestVisible = async (on: boolean) => {
    setSavingGuest(true);
    const { error } = await updateProfile({ guest_visible: on });
    setSavingGuest(false);
    if (error) alertNotSaved();
  };

  const toggleAi = async (on: boolean) => {
    if (!userId) return;
    if (on) {
      setAiConsentShown(await ensureAiConsent(userId));
      return;
    }
    setAiConsentShown(false);
    await setAiConsent(userId, false);
  };

  const askForMyData = () => {
    if (preparingData) return;
    Alert.alert('نسخة من بياناتي', 'نجهز لك ملف فيه كل اللي حفظته بحسابك: ملفك، رحلاتك، محفوظاتك، أختامك ورسائلك. الملف خاص فيك، فاحفظه بمكان آمن.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'جهّز الملف',
        onPress: async () => {
          setPreparingData(true);
          const error = await shareMyData();
          setPreparingData(false);
          if (error) Alert.alert('ما قدرنا نجهز الملف', error);
        },
      },
    ]);
  };

  const askToDeleteAccount = () => {
    Alert.alert(
      'حذف الحساب نهائيًا؟',
      'ينحذف حسابك وبياناتك وصورك ومحادثاتك، وما نقدر نرجعها. الرحلات اللي فيها ناس غيرك تبقى لهم بدون اسمك.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف الحساب',
          style: 'destructive',
          onPress: async () => {
            // Someone else may be holding an open phone. A phone without a
            // passcode has nothing to ask for, and mustn't trap its owner.
            if ((await isBiometricAvailable()) && !(await authenticateWithBiometrics('أكّد حذف حسابك نهائيًا'))) return;
            setDeleting(true);
            const { error } = await deleteAccount();
            setDeleting(false);
            if (error) Alert.alert('ما انحذف الحساب', 'تأكد من اتصالك بالإنترنت وحاول مرة ثانية.');
          },
        },
      ]
    );
  };

  const header = (
    <View style={styles.header}>
      <BackButton onPress={() => navigation.goBack()} />
      <Text style={styles.headerTitle}>الإعدادات</Text>
      <HeaderSpacer />
    </View>
  );

  if (session && !profile) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
        {header}
        <ProfileUnavailable />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      {header}
      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {profile ? (
          <Group title="حسابي">
            <ListRow icon="person-outline" label="بياناتي" onPress={() => navigation.navigate('PersonalInfo')} />
            {hasPassword ? (
              <ListRow icon="key-outline" label="الإيميل وكلمة المرور" onPress={() => navigation.navigate('ChangePassword')} />
            ) : null}
            <SwitchRow
              icon="lock-closed-outline"
              label="قفل التطبيق ببصمة الوجه"
              hint={lock && !lock.available ? 'جوالك ما فيه بصمة وجه أو إصبع مسجّلة' : undefined}
              value={!!lock?.on}
              disabled={!lock?.available}
              onChange={toggleLock}
            />
          </Group>
        ) : (
          <TouchableOpacity style={styles.guestCard} activeOpacity={0.85} accessibilityRole="button" onPress={() => void signUp()}>
            <Ionicons name="log-in-outline" size={iconSize.lg} color={colors.primaryInk} />
            <View style={styles.guestText}>
              <Text style={styles.guestTitle}>سجّل دخول أو أنشئ حساب</Text>
              <Text style={styles.guestSubtitle}>عشان تنحفظ رحلاتك وتوصلك إشعاراتها</Text>
            </View>
            <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
          </TouchableOpacity>
        )}

        <Group title="التطبيق">
          {profile ? (
            <ListRow
              icon="notifications-outline"
              label="الإشعارات والتذكيرات"
              value={notifications === 'granted' ? 'شغالة' : notifications === 'denied' || notifications === 'undetermined' ? 'مقفلة' : undefined}
              onPress={() => navigation.navigate('Reminders')}
            />
          ) : null}
          <ListRow icon="contrast-outline" label="المظهر" value={APPEARANCE[mode]} onPress={() => navigation.navigate('AppearanceSetting')} />
          <ListRow icon="cash-outline" label="العملة" value={currency.symbol} onPress={() => navigation.navigate('CurrencySetting')} />
          <ListRow icon="earth-outline" label="البلد" value={country.name} onPress={() => navigation.navigate('CountrySetting')} />
          <SwitchRow icon="moon-outline" label="التاريخ الهجري" hint="جنب الميلادي في رحلاتك" value={hijri} onChange={toggleHijri} />
        </Group>

        {profile ? (
          <Group title="الخصوصية">
            {profile.visitedVisibility ? (
              <ListRow
                icon="eye-outline"
                label="مين يشوف المدن اللي زرتها"
                value={visitChoice(profile.visitedVisibility).label}
                onPress={() => navigation.navigate('VisitedPrivacy')}
              />
            ) : null}
            <SwitchRow
              icon="globe-outline"
              label="ملفي يطلع للي ما عنده حساب"
              hint={minor ? 'يشتغل بعد عمر 18' : 'اسمك الأول وصورتك ورحلاتك المنشورة بس'}
              value={profile.guestVisible && !minor}
              disabled={minor}
              busy={savingGuest}
              onChange={toggleGuestVisible}
            />
            <ListRow icon="ban-outline" label="المحظورين" onPress={() => navigation.navigate('BlockedUsers')} />
            <SwitchRow
              icon="sparkles-outline"
              label="موافقة سند"
              hint="نرسل اللي تكتبه له، ومعه جنسك وجنسيتك وعمرك التقريبي لو عبّيتها، إلى شركة Anthropic عشان يجاوبك"
              value={aiConsent}
              onChange={toggleAi}
            />
            <ListRow
              icon="megaphone-outline"
              label="العروض والأخبار"
              value={marketing ? (marketing.email || marketing.smsWhatsapp ? 'مفعّلة' : 'مقفلة') : undefined}
              onPress={() => navigation.navigate('Marketing')}
            />
            <ListRow
              icon="download-outline"
              label="نسخة من بياناتي"
              value={preparingData ? 'نجهزها...' : undefined}
              onPress={askForMyData}
            />
          </Group>
        ) : null}

        <Group title="المساعدة">
          <ListRow icon="chatbubbles-outline" label="تواصل معنا" onPress={() => navigation.navigate('Contact')} />
          <ListRow icon="star-outline" label="قيّم التطبيق" onPress={() => openLink(`${STORE_URL}?action=write-review`)} />
          <ListRow icon="shield-checkmark-outline" label="سياسة الخصوصية" onPress={() => navigation.navigate('PrivacyPolicy')} />
          <ListRow icon="information-circle-outline" label="من نحن والشروط" onPress={() => navigation.navigate('About')} />
        </Group>

        {profile ? (
          <View style={styles.leave}>
            <DangerButton label="تسجيل الخروج" icon="log-out-outline" onPress={confirmSignOut} />
            {deleting ? (
              <ActivityIndicator color={colors.red} style={styles.deleting} />
            ) : (
              <DangerButton label="حذف الحساب نهائيًا" icon="trash-outline" compact onPress={askToDeleteAccount} />
            )}
          </View>
        ) : null}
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
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2 },
  guestCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: spacing.lg,
  },
  guestText: { flex: 1, gap: 2 },
  guestTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  guestSubtitle: { color: colors.textMuted, fontSize: fontSize.base, lineHeight: 20, textAlign: 'right' },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.bodyLg,
    fontWeight: '700',
    textAlign: 'right',
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' },
  leave: { gap: spacing.lg, marginTop: spacing.xxl },
  deleting: { minHeight: 44 },
});
