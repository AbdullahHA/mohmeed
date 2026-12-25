import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import ListRow, { RowDivider } from '../components/ListRow';
import BrandIcon, { type Brand } from '../components/BrandIcon';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { Alert } from '../lib/alert';
import {
  contactLink,
  loadContactChannels,
  readSavedContactChannels,
  type ContactChannels,
  type ContactKey,
} from '../lib/contactChannels';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const SOCIALS: { key: Brand; label: string }[] = [
  { key: 'instagram', label: 'إنستغرام' },
  { key: 'x', label: 'إكس' },
  { key: 'tiktok', label: 'تيك توك' },
  { key: 'snapchat', label: 'سناب شات' },
  { key: 'youtube', label: 'يوتيوب' },
  { key: 'linkedin', label: 'لينكدإن' },
  { key: 'facebook', label: 'فيسبوك' },
];

export default function ContactScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [channels, setChannels] = useState<ContactChannels | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await readSavedContactChannels();
      if (active && saved) setChannels(saved);
      const fresh = await loadContactChannels();
      // Writing to us from the app works even when the list didn't load.
      if (active) setChannels((current) => fresh ?? current ?? {});
    })();
    return () => {
      active = false;
    };
  }, []);

  const open = async (key: Exclude<ContactKey, 'hours'>, value: string) => {
    try {
      await Linking.openURL(contactLink(key, value));
    } catch {
      Alert.alert('ما قدرنا نفتحه من جوالك', `تقدر تتواصل معنا على: ${value}`);
    }
  };

  const socials = SOCIALS.filter((s) => channels?.[s.key]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>تواصل معنا</Text>
        <HeaderSpacer />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>كيف نقدر نساعدك؟</Text>
        <Text style={styles.subtitle}>
          {channels?.hours ? `نرد عليك: ${channels.hours}` : 'اختر الطريقة اللي تناسبك.'}
        </Text>

        <View style={styles.card}>
          <ListRow
            icon="chatbubbles-outline"
            label="راسلنا من التطبيق"
            subtitle="اكتب مشكلتك أو اقتراحك وتابع ردنا هنا"
            onPress={() => navigation.navigate('Support')}
          />
          {channels?.whatsapp ? (
            <>
              <RowDivider />
              <ListRow icon="logo-whatsapp" label="واتساب" subtitle={channels.whatsapp} ltrSubtitle onPress={() => open('whatsapp', channels.whatsapp!)} />
            </>
          ) : null}
          {channels?.phone ? (
            <>
              <RowDivider />
              <ListRow icon="call-outline" label="اتصل بنا" subtitle={channels.phone} ltrSubtitle onPress={() => open('phone', channels.phone!)} />
            </>
          ) : null}
          {channels?.email ? (
            <>
              <RowDivider />
              <ListRow icon="mail-outline" label="البريد" subtitle={channels.email} ltrSubtitle onPress={() => open('email', channels.email!)} />
            </>
          ) : null}
        </View>

        {channels === null ? <ActivityIndicator color={colors.primaryInk} style={styles.loading} /> : null}

        {socials.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>تابعنا</Text>
            <View style={styles.socials}>
              {socials.map((s) => (
                <TouchableOpacity
                  key={s.key}
                  style={styles.social}
                  activeOpacity={0.7}
                  onPress={() => open(s.key, channels![s.key]!)}
                  accessibilityRole="link"
                  accessibilityLabel={s.label}
                >
                  <BrandIcon brand={s.key} />
                </TouchableOpacity>
              ))}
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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: 4, marginBottom: spacing.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border },
  loading: { marginTop: spacing.xl },
  sectionTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'center', marginTop: spacing.xl, marginBottom: spacing.md },
  // Always one line: the logos move closer when all seven accounts are filled in.
  socials: { flexDirection: 'row-reverse', justifyContent: 'center' },
  social: { flex: 1, maxWidth: 64, height: 48, alignItems: 'center', justifyContent: 'center' },
});
