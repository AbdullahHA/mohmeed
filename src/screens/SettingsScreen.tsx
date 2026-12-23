import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import ListRow, { ROW_MIN_HEIGHT, RowDivider } from '../components/ListRow';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, cardShadow, type ThemeColors } from '../theme/colors';
import { useTheme, type ThemeMode } from '../context/ThemeContext';
import { useRegion } from '../context/RegionContext';
import { useAuth } from '../context/AuthContext';
import { useAppState } from '../context/AppState';
import { INTEREST_TAGS } from '../data/destinations';
import PersonAvatar from '../components/PersonAvatar';
import { PreviewCard } from './AppearanceSettingScreen';
import {
  authenticateWithBiometrics,
  getBiometricLockEnabled,
  isBiometricAvailable,
  setBiometricLockEnabled,
} from '../lib/biometric';
import { getHijriDateEnabled, setHijriDateEnabled } from '../lib/hijriSetting';
import {
  getReminderSettings,
  setReminderEnabled,
  REMINDER_TYPE_LABELS,
  type ReminderType,
} from '../lib/smartReminders';
import {
  getMarketingConsent,
  setMarketingConsent,
  DEFAULT_MARKETING_CONSENT,
  type MarketingConsent,
  type MarketingChannel,
} from '../lib/marketingConsent';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const APPEARANCE_OPTIONS: Array<{ value: ThemeMode; label: string }> = [
  { value: 'system', label: 'تلقائي' },
  { value: 'light', label: 'فاتح' },
  { value: 'dark', label: 'داكن' },
];

type MarketingChannelConfig = {
  key: MarketingChannel;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  hint: string;
};

const MARKETING_CHANNELS: MarketingChannelConfig[] = [
  { key: 'email', icon: 'mail-outline', label: 'نشرات بريدية', hint: 'عروض وأخبار «يلا نسافر» عبر بريدك الإلكتروني' },
  {
    key: 'smsWhatsapp',
    icon: 'chatbubble-ellipses-outline',
    label: 'رسائل SMS / واتساب',
    hint: 'تنبيهات وعروض عبر رسالة نصية أو واتساب',
  },
  {
    key: 'adTargeting',
    icon: 'megaphone-outline',
    label: 'إعلانات مخصصة',
    hint: 'نستخدم اهتماماتك لعرض إعلانات أنسب لك',
  },
];

export default function SettingsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors, mode, setMode } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile, session, deleteAccount, exitGuestMode } = useAuth();
  const canChangePassword = (session?.user?.app_metadata?.provider ?? 'email') === 'email';
  const { country, currency } = useRegion();
  const { recommendedPlaceIds, followersCount } = useAppState();
  const [deleting, setDeleting] = useState(false);

  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(true);
  const [hijriEnabled, setHijriEnabledState] = useState(false);
  const [reminderSettings, setReminderSettingsState] = useState<Record<ReminderType, boolean> | null>(null);
  const [marketingConsent, setMarketingConsentState] = useState<MarketingConsent>(DEFAULT_MARKETING_CONSENT);
  const [marketingLoading, setMarketingLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const [available, enabled] = await Promise.all([isBiometricAvailable(), getBiometricLockEnabled()]);
      setBiometricAvailable(available);
      setBiometricEnabled(available && enabled);
      setBiometricLoading(false);
    })();
    getHijriDateEnabled().then(setHijriEnabledState);
    getReminderSettings().then(setReminderSettingsState);
  }, []);

  useEffect(() => {
    if (!profile) {
      setMarketingLoading(false);
      return;
    }
    setMarketingLoading(true);
    getMarketingConsent(profile.id).then((consent) => {
      setMarketingConsentState(consent);
      setMarketingLoading(false);
    });
  }, [profile?.id]);

  const handleToggleBiometric = async (value: boolean) => {
    setBiometricEnabled(value);
    await setBiometricLockEnabled(value);
  };

  const handleToggleHijri = async (value: boolean) => {
    setHijriEnabledState(value);
    await setHijriDateEnabled(value);
  };

  const handleToggleReminder = async (type: ReminderType, value: boolean) => {
    setReminderSettingsState((prev) => (prev ? { ...prev, [type]: value } : prev));
    await setReminderEnabled(type, value);
  };

  const handleToggleMarketing = async (channel: MarketingChannel, value: boolean) => {
    if (!profile) return;
    setMarketingConsentState((prev) => ({ ...prev, [channel]: value }));
    await setMarketingConsent(profile.id, channel, value);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'حذف الحساب نهائيًا؟',
      'بيُحذف حسابك وكل بياناتك (رحلاتك، تقييماتك، اهتماماتك، صداقاتك، محادثاتك، مستنداتك الشخصية، صورك) بشكل نهائي ولا يمكن التراجع عنه.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حذف الحساب',
          style: 'destructive',
          onPress: async () => {
            // Require a second factor beyond a single system alert tap: if
            // someone else is holding an unlocked phone, confirm it's really
            // the account owner before this irreversible action runs. Only
            // gated when biometrics/passcode are actually set up on the
            // device — otherwise this would lock out users with no way to
            // confirm at all.
            if (await isBiometricAvailable()) {
              const confirmed = await authenticateWithBiometrics('أكّد حذف حسابك نهائيًا');
              if (!confirmed) return;
            }
            setDeleting(true);
            const { error: deleteError } = await deleteAccount();
            setDeleting(false);
            if (deleteError) {
              Alert.alert('صار خطأ', 'تعذّر حذف الحساب، حاول مرة ثانية لاحقًا.');
            }
          },
        },
      ]
    );
  };


  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الإعدادات</Text>
        <HeaderSpacer />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {profile ? (
          <>
            <TouchableOpacity
              style={styles.profileCard}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('EditProfile')}
            >
              <PersonAvatar avatarUrl={profile.avatarUrl} size={52} />
              <View style={styles.profileTextWrap}>
                <Text style={styles.profileName} numberOfLines={1}>{profile.name}</Text>
                <Text style={styles.profileMeta} numberOfLines={1}>تعديل الملف · @{profile.username}</Text>
              </View>
              <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
            </TouchableOpacity>

            <Text style={styles.sectionTitle}>الحساب</Text>
            <View style={styles.tileRow}>
              <TouchableOpacity style={styles.tile} activeOpacity={0.85} onPress={() => navigation.navigate('SavedPlaces')}>
                <View style={[styles.tileIconWrap, { backgroundColor: colors.accentSoft }]}>
                  <Ionicons name="bookmark-outline" size={iconSize.md} color={colors.accentDark} />
                </View>
                <Text style={styles.tileValue}>{recommendedPlaceIds.length}</Text>
                <Text style={styles.tileLabel}>مفضلاتي</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.tile} activeOpacity={0.85} onPress={() => navigation.navigate('TravelPreferences')}>
                <View style={[styles.tileIconWrap, { backgroundColor: colors.primarySoft }]}>
                  <Ionicons name="heart-outline" size={iconSize.md} color={colors.primaryInk} />
                </View>
                <Text style={styles.tileValue}>{profile.interests.length} من {INTEREST_TAGS.length}</Text>
                <Text style={styles.tileLabel}>تفضيلات السفر</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.tile}
                activeOpacity={0.85}
                onPress={() => navigation.navigate('FollowList', { userId: profile.id, mode: 'followers' })}
              >
                <View style={[styles.tileIconWrap, { backgroundColor: colors.successSoft }]}>
                  <Ionicons name="eye-outline" size={iconSize.md} color={colors.successDark} />
                </View>
                <Text style={styles.tileValue}>{followersCount}</Text>
                <Text style={styles.tileLabel}>متابعيني</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionTitle}>المظهر</Text>
            <View style={styles.appearanceRow}>
              {APPEARANCE_OPTIONS.map((option) => {
                const active = mode === option.value;
                return (
                  <TouchableOpacity
                    key={option.value}
                    style={styles.appearanceOption}
                    activeOpacity={0.85}
                    onPress={() => setMode(option.value)}
                  >
                    <View style={[styles.appearanceFrame, active && styles.appearanceFrameActive]}>
                      <PreviewCard style={option.value} />
                    </View>
                    <Text style={[styles.appearanceLabel, active && styles.appearanceLabelActive]}>{option.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.sectionTitle}>إدارة الحساب</Text>
            <View style={styles.card}>
              <ListRow icon="person-outline" label="البيانات الشخصية" onPress={() => navigation.navigate('PersonalInfo')} />
              <RowDivider />
              <ListRow icon="people-outline" label="أصدقائي" onPress={() => navigation.navigate('Friends')} />
              <RowDivider />
              <ListRow icon="ban-outline" label="المحظورين" onPress={() => navigation.navigate('BlockedUsers')} />
              <RowDivider />
              <ListRow icon="wallet-outline" label="محفظتي" onPress={() => navigation.navigate('Wallet')} />
              <RowDivider />
              <ListRow
                icon="document-text-outline"
                label="وثائقي الشخصية"
                onPress={() => navigation.navigate('PersonalDocuments')}
              />
            </View>


            <Text style={styles.sectionTitle}>الأمان</Text>
            <View style={styles.card}>
              {canChangePassword ? (
                <>
                  <ListRow
                    icon="key-outline"
                    label="تغيير كلمة المرور"
                    onPress={() => navigation.navigate('ChangePassword')}
                  />
                  <RowDivider />
                </>
              ) : null}
              <View style={styles.switchRow}>
                <Ionicons name="lock-closed-outline" size={iconSize.lg} color={colors.text} />
                <View style={styles.switchTextWrap}>
                  <Text style={styles.switchLabel}>تفعيل بصمة الوجه / الإصبع</Text>
                  {!biometricLoading && !biometricAvailable ? (
                    <Text style={styles.switchHint}>جهازك ما يدعم بصمة الوجه أو الإصبع، أو ما فيه بصمة مسجّلة</Text>
                  ) : (
                    <Text style={styles.switchHint}>يطلب فتح قفل جهازك كل ما تفتح التطبيق</Text>
                  )}
                </View>
                <Switch
                  value={biometricEnabled}
                  onValueChange={handleToggleBiometric}
                  disabled={biometricLoading || !biometricAvailable}
                  trackColor={{ false: colors.border, true: colors.primary }}
                />
              </View>
            </View>
          </>
        ) : (
          <TouchableOpacity style={styles.guestCard} activeOpacity={0.85} onPress={() => exitGuestMode()}>
            <Ionicons name="log-in-outline" size={iconSize.md} color={colors.primaryInk} />
            <View style={styles.guestCardTextWrap}>
              <Text style={styles.guestCardTitle}>سجّل دخول أو أنشئ حساب</Text>
              <Text style={styles.guestCardSubtitle}>عشان تقدر تعدّل معلومات حسابك وتحفظ بياناتك</Text>
            </View>
            <Ionicons name="chevron-back" size={iconSize.sm} color={colors.primaryInk} />
          </TouchableOpacity>
        )}

        <Text style={styles.sectionTitle}>التفضيلات</Text>
        <View style={styles.card}>
          <ListRow
            icon="earth-outline"
            label="البلد"
            value={country.name}
            onPress={() => navigation.navigate('CountrySetting')}
          />
          <RowDivider />
          <ListRow
            icon="cash-outline"
            label="عرض العملة"
            value={`${currency.flag} ${currency.code}`}
            onPress={() => navigation.navigate('CurrencySetting')}
          />
          <RowDivider />
          <ListRow
            icon="swap-horizontal-outline"
            label="تحويل العملة"
            onPress={() => navigation.navigate('CurrencyConverter')}
          />
          <RowDivider />
          <ListRow
            icon="language-outline"
            label="الترجمة الفورية"
            onPress={() => navigation.navigate('Translate')}
          />
          <RowDivider />
          <View style={styles.switchRow}>
            <Ionicons name="moon-outline" size={iconSize.lg} color={colors.text} />
            <View style={styles.switchTextWrap}>
              <Text style={styles.switchLabel}>التاريخ الهجري</Text>
              <Text style={styles.switchHint}>يظهر جنب التاريخ الميلادي في تفاصيل الرحلة</Text>
            </View>
            <Switch
              value={hijriEnabled}
              onValueChange={handleToggleHijri}
              trackColor={{ false: colors.border, true: colors.primary }}
            />
          </View>
          <RowDivider full />
          <View style={styles.preferenceBlock}>
            <Text style={styles.preferenceLabel}>لغة التطبيق</Text>
            <View style={styles.chipsRow}>
              <View style={[styles.chip, styles.chipActive]}>
                <Text style={[styles.chipText, styles.chipTextActive]}>العربية</Text>
              </View>
              <View style={[styles.chip, styles.chipDisabled]}>
                <Text style={styles.chipTextDisabled}>English — قريبًا</Text>
              </View>
            </View>
          </View>
        </View>

        {profile && reminderSettings ? (
          <>
            <Text style={styles.sectionTitle}>التذكيرات الذكية</Text>
            <View style={styles.card}>
              {(Object.keys(REMINDER_TYPE_LABELS) as ReminderType[]).map((type, index, arr) => (
                <React.Fragment key={type}>
                  <View style={styles.switchRow}>
                    <View style={styles.switchTextWrap}>
                      <Text style={styles.switchLabel}>{REMINDER_TYPE_LABELS[type]}</Text>
                    </View>
                    <Switch
                      value={reminderSettings[type]}
                      onValueChange={(v) => handleToggleReminder(type, v)}
                      trackColor={{ false: colors.border, true: colors.primary }}
                    />
                  </View>
                  {index < arr.length - 1 ? <RowDivider full /> : null}
                </React.Fragment>
              ))}
            </View>
          </>
        ) : null}

        {profile ? (
          <>
            <Text style={styles.sectionTitle}>الإشعارات</Text>
            <View style={styles.card}>
              <ListRow
                icon="checkmark-done-outline"
                label="حالة تسليم الإشعارات"
                onPress={() => navigation.navigate('NotificationDeliveryStatus')}
              />
            </View>
          </>
        ) : null}

        {profile ? (
          <>
            <Text style={styles.sectionTitle}>التسويق والعروض</Text>
            <View style={styles.card}>
              <Text style={styles.marketingIntro}>
                اختر القنوات اللي تحب نتواصل فيها معك بعروض وأخبار «يلا نسافر». كل قناة اختيارية تمامًا ومنفصلة عن غيرها، وتقدر توقفها في أي وقت من هنا.
              </Text>
              <RowDivider full />
              {MARKETING_CHANNELS.map((channel, index, arr) => (
                <React.Fragment key={channel.key}>
                  <View style={styles.switchRow}>
                    <Ionicons name={channel.icon} size={iconSize.lg} color={colors.text} />
                    <View style={styles.switchTextWrap}>
                      <Text style={styles.switchLabel}>{channel.label}</Text>
                      <Text style={styles.switchHint}>{channel.hint}</Text>
                    </View>
                    <Switch
                      value={marketingConsent[channel.key]}
                      onValueChange={(v) => handleToggleMarketing(channel.key, v)}
                      disabled={marketingLoading}
                      trackColor={{ false: colors.border, true: colors.primary }}
                    />
                  </View>
                  {index < arr.length - 1 ? <RowDivider /> : null}
                </React.Fragment>
              ))}
            </View>
          </>
        ) : null}

        <Text style={styles.sectionTitle}>معلومات ومساعدة</Text>
        <View style={styles.card}>
          <ListRow icon="chatbubbles-outline" label="تواصل معنا" onPress={() => navigation.navigate('Contact')} />
          <RowDivider />
          <ListRow icon="information-circle-outline" label="من نحن" onPress={() => navigation.navigate('About')} />
          <RowDivider />
          <ListRow icon="document-text-outline" label="الشروط والأحكام" onPress={() => navigation.navigate('Terms')} />
          <RowDivider />
          <ListRow icon="shield-checkmark-outline" label="سياسة الخصوصية" onPress={() => navigation.navigate('PrivacyPolicy')} />
        </View>

        {profile ? (
          <>
            <Text style={styles.sectionTitle}>الخصوصية والأمور القانونية</Text>
            <View style={styles.card}>
              {deleting ? (
                <View style={styles.deletingRow}>
                  <ActivityIndicator color={colors.red} />
                </View>
              ) : (
                <ListRow icon="trash-outline" label="حذف الحساب نهائيًا" danger onPress={handleDeleteAccount} />
              )}
            </View>
          </>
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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl * 2 },
  profileCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.xl,
    ...cardShadow,
  },
  profileTextWrap: { flex: 1, alignItems: 'flex-end' },
  profileName: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  profileMeta: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: 2 },
  guestCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.xl,
  },
  guestCardTextWrap: { flex: 1, alignItems: 'flex-end' },
  guestCardTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  guestCardSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', marginTop: 2, lineHeight: 16 },
  appearanceRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginBottom: spacing.xl },
  appearanceOption: { flex: 1, alignItems: 'center', gap: spacing.xs },
  appearanceFrame: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: colors.border,
    overflow: 'hidden',
    padding: 3,
  },
  appearanceFrameActive: { borderColor: colors.primary },
  appearanceLabel: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '600' },
  appearanceLabelActive: { color: colors.primaryInk, fontWeight: '700' },
  tileRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginBottom: spacing.xl },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    ...cardShadow,
  },
  tileIconWrap: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tileValue: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  tileLabel: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.subtitle,
    fontWeight: '700',
    textAlign: 'right',
    marginBottom: spacing.md,
    marginTop: spacing.xxl,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    overflow: 'hidden',
    ...cardShadow,
  },
  deletingRow: { minHeight: ROW_MIN_HEIGHT, justifyContent: 'center' },
  switchRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.lg,
    minHeight: ROW_MIN_HEIGHT,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  switchTextWrap: { flex: 1 },
  switchLabel: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '500', textAlign: 'right' },
  switchHint: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: 2, lineHeight: 20 },
  marketingIntro: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    lineHeight: 20,
    textAlign: 'right',
    padding: spacing.lg,
  },
  preferenceBlock: { padding: spacing.lg },
  preferenceLabel: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '600', textAlign: 'right', marginBottom: spacing.sm },
  chipsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
  chipDisabled: { backgroundColor: colors.surfaceAlt, opacity: 0.7 },
  chipTextDisabled: { color: colors.textFaint, fontSize: fontSize.body, fontWeight: '600' },
});
