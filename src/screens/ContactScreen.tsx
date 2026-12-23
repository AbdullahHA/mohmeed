import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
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
type IconName = keyof typeof Ionicons.glyphMap;

const SOCIALS: { key: Exclude<ContactKey, 'hours'>; label: string; icon: IconName }[] = [
  { key: 'instagram', label: 'إنستغرام', icon: 'logo-instagram' },
  { key: 'x', label: 'إكس', icon: 'logo-x' },
  { key: 'tiktok', label: 'تيك توك', icon: 'logo-tiktok' },
  { key: 'snapchat', label: 'سناب شات', icon: 'logo-snapchat' },
  { key: 'youtube', label: 'يوتيوب', icon: 'logo-youtube' },
  { key: 'linkedin', label: 'لينكدإن', icon: 'logo-linkedin' },
  { key: 'facebook', label: 'فيسبوك', icon: 'logo-facebook' },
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

  const Row = ({ icon, title, subtitle, ltr, onPress }: { icon: IconName; title: string; subtitle: string; ltr?: boolean; onPress: () => void }) => (
    <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={onPress} accessibilityRole="button">
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={[styles.rowSubtitle, ltr && styles.ltr]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-back" size={16} color={colors.textFaint} />
    </TouchableOpacity>
  );

  const socials = SOCIALS.filter((s) => channels?.[s.key]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع">
          <Ionicons name="arrow-forward" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>تواصل معنا</Text>
        <View style={{ width: 20 }} />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>كيف نقدر نساعدك؟</Text>
        <Text style={styles.subtitle}>
          {channels?.hours ? `نرد عليك: ${channels.hours}` : 'اختر الطريقة اللي تناسبك.'}
        </Text>

        <View style={styles.card}>
          <Row
            icon="chatbubbles-outline"
            title="راسلنا من التطبيق"
            subtitle="اكتب مشكلتك أو اقتراحك وتابع ردنا هنا"
            onPress={() => navigation.navigate('Support')}
          />
          {channels?.whatsapp ? (
            <>
              <View style={styles.divider} />
              <Row icon="logo-whatsapp" title="واتساب" subtitle={channels.whatsapp} ltr onPress={() => open('whatsapp', channels.whatsapp!)} />
            </>
          ) : null}
          {channels?.phone ? (
            <>
              <View style={styles.divider} />
              <Row icon="call-outline" title="اتصل بنا" subtitle={channels.phone} ltr onPress={() => open('phone', channels.phone!)} />
            </>
          ) : null}
          {channels?.email ? (
            <>
              <View style={styles.divider} />
              <Row icon="mail-outline" title="البريد" subtitle={channels.email} ltr onPress={() => open('email', channels.email!)} />
            </>
          ) : null}
        </View>

        {channels === null ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : null}

        {socials.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>حساباتنا الرسمية</Text>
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
                  <View style={styles.socialIcon}>
                    <Ionicons name={s.icon} size={24} color={colors.text} />
                  </View>
                  <Text style={styles.socialLabel}>{s.label}</Text>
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', marginTop: 4, marginBottom: spacing.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  ltr: { writingDirection: 'ltr' },
  divider: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.lg },
  loading: { marginTop: spacing.xl },
  sectionTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'center', marginTop: spacing.xl, marginBottom: spacing.md },
  socials: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md },
  social: { alignItems: 'center', gap: 6, width: 72 },
  socialIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialLabel: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'center' },
});
