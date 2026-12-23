import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  Image,
  Linking,
  TouchableOpacity,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { useNavigation } from '@react-navigation/native';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import appConfig from '../../app.json';

type Credit = { title: string; author: string; author_url: string | null; license: string; license_url: string | null; source_url: string };

export default function AboutScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [credits, setCredits] = useState<Credit[]>([]);
  useEffect(() => {
    let active = true;
    supabase.rpc('used_image_credits').then(({ data, error }) => {
      if (active && !error && Array.isArray(data)) setCredits(data as Credit[]);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>من نحن</Text>
        <HeaderSpacer />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <View style={styles.iconWrap}>
          <Image source={require('../../assets/icon.png')} style={styles.icon} />
        </View>
        <Text style={styles.appName}>{appConfig.expo.name}</Text>
        <Text style={styles.version}>الإصدار {appConfig.expo.version}</Text>

        <Text style={styles.paragraph}>
          "يلا نسافر" رفيقك لتخطيط رحلاتك داخل المملكة وخارجها — تكتشف وجهات ومعالم، تخطط رحلة مع أصدقائك
          وتدير ميزانيتها وجدولها، وتسأل "سند" دليلك الذكي للسفر عن أفضل وقت ومكان للزيارة.
        </Text>
        <Text style={styles.paragraph}>
          نضيف ونطوّر مزايا جديدة باستمرار بناءً على ملاحظاتكم.
        </Text>

        {credits.length > 0 ? (
          <View style={styles.credits}>
            <Text style={styles.creditsTitle}>حقوق الصور</Text>
            <Text style={styles.creditsNote}>بعض الصور مقصوصة أو مصغّرة لتناسب التطبيق.</Text>
            {credits.map((credit, i) => (
              <View key={`${credit.source_url}-${i}`} style={styles.creditRow}>
                <TouchableOpacity accessibilityRole="link" onPress={() => Linking.openURL(credit.source_url).catch(() => {})}>
                  <Text style={styles.creditTitle}>{credit.title || 'صورة'}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="link"
                  disabled={!credit.author_url}
                  hitSlop={8}
                  onPress={() => credit.author_url && Linking.openURL(credit.author_url).catch(() => {})}
                >
                  <Text style={[styles.creditAuthor, credit.author_url ? styles.creditLink : null]}>{credit.author}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="link"
                  disabled={!credit.license_url}
                  hitSlop={8}
                  onPress={() => credit.license_url && Linking.openURL(credit.license_url).catch(() => {})}
                >
                  <Text style={[styles.creditAuthor, credit.license_url ? styles.creditLink : null]}>{credit.license}</Text>
                </TouchableOpacity>
              </View>
            ))}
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
  body: { padding: spacing.lg, paddingBottom: spacing.xxl, alignItems: 'center' },
  iconWrap: {
    width: 84,
    height: 84,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
  icon: { width: '100%', height: '100%' },
  appName: { color: colors.text, fontSize: fontSize.title, fontWeight: '700' },
  version: { color: colors.textFaint, fontSize: fontSize.base, marginTop: 2, marginBottom: spacing.xl },
  credits: { alignSelf: 'stretch', marginTop: spacing.lg },
  creditsTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  creditsNote: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  creditRow: { alignItems: 'flex-end', gap: 2, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  creditTitle: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  creditAuthor: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  creditLink: { color: colors.primaryInk },
  paragraph: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    lineHeight: 22,
    textAlign: 'right',
    marginBottom: spacing.md,
    alignSelf: 'stretch',
  },
});
