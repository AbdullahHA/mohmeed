import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import EmptyState from '../components/EmptyState';
import { RowDivider } from '../components/ListRow';
import SwitchRow from '../components/SwitchRow';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { getMarketingConsent, setMarketingConsent, type MarketingChannel, type MarketingConsent } from '../lib/marketingConsent';
import { alertNotSaved } from '../lib/notSaved';

const CHANNELS: { key: MarketingChannel; icon: 'mail-outline' | 'chatbubble-ellipses-outline'; label: string; hint: string }[] = [
  { key: 'email', icon: 'mail-outline', label: 'بالإيميل', hint: 'عروض وأخبار يلا نسافر على بريدك' },
  { key: 'smsWhatsapp', icon: 'chatbubble-ellipses-outline', label: 'برسالة نصية أو واتساب', hint: 'عروض وتنبيهات على جوالك' },
];

/** Which offers and news you agree to get. Each one is off until you turn it on. */
export default function MarketingScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const [consent, setConsent] = useState<MarketingConsent | 'loading' | 'failed'>('loading');
  const [saving, setSaving] = useState<MarketingChannel | null>(null);
  const userId = profile?.id;

  const load = useCallback(async () => {
    if (!userId) return;
    setConsent('loading');
    setConsent((await getMarketingConsent(userId)) ?? 'failed');
  }, [userId]);
  useEffect(() => {
    void load();
  }, [load]);

  // Consent is a record: the switch moves only once the server has it.
  const toggle = async (channel: MarketingChannel, value: boolean) => {
    if (!userId || saving) return;
    setSaving(channel);
    const saved = await setMarketingConsent(userId, channel, value);
    setSaving(null);
    if (saved) setConsent((now) => (typeof now === 'string' ? now : { ...now, [channel]: value }));
    else alertNotSaved();
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>العروض والأخبار</Text>
        <HeaderSpacer />
      </View>
      {consent === 'loading' ? (
        <ActivityIndicator color={colors.primaryInk} style={{ marginTop: spacing.xxl }} />
      ) : consent === 'failed' ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّل اختياراتك"
          subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
          actionLabel="إعادة المحاولة"
          onAction={load}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.intro}>اختر كيف توصلك عروضنا وأخبارنا. كل وحدة لحالها، ومقفلة لين تفتحها أنت، وتوقفها متى ما بغيت.</Text>
          <View style={styles.card}>
            {CHANNELS.map((c, i) => (
              <React.Fragment key={c.key}>
                {i > 0 ? <RowDivider /> : null}
                <SwitchRow
                  icon={c.icon}
                  label={c.label}
                  hint={c.hint}
                  value={consent[c.key]}
                  busy={saving === c.key}
                  onChange={(v) => toggle(c.key, v)}
                />
              </React.Fragment>
            ))}
          </View>
        </ScrollView>
      )}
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
  body: { padding: spacing.lg, gap: spacing.lg },
  intro: { color: colors.textMuted, fontSize: fontSize.body, lineHeight: 22, textAlign: 'right' },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' },
});
