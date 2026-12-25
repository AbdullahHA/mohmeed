import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, SafeAreaView, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import EmptyState from '../components/EmptyState';
import { useNavigation } from '@react-navigation/native';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';

type Credit = { title: string; author: string; author_url: string | null; license: string; license_url: string | null; source_url: string };

function open(url: string | null) {
  if (url) Linking.openURL(url).catch(() => {});
}

// The licenses of the photos the app uses ask for the photographer's name,
// the license and a link to each. Reached from the terms page.
export default function ImageCreditsScreen() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // null while loading.
  const [credits, setCredits] = useState<Credit[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    setCredits(null);
    const { data, error } = await supabase.rpc('used_image_credits');
    if (error || !Array.isArray(data)) setFailed(true);
    else setCredits(data as Credit[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>حقوق الصور</Text>
        <HeaderSpacer />
      </View>

      {failed ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّل القائمة"
          subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
          actionLabel="إعادة المحاولة"
          onAction={load}
        />
      ) : credits === null ? (
        <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
      ) : credits.length === 0 ? (
        <EmptyState icon="images-outline" title="ما فيه صور تحتاج ذكر المصوّر" subtitle="أول ما نضيف صور من مصوّرين بتظهر أسماؤهم هنا." />
      ) : (
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={styles.note}>شكرًا للمصوّرين اللي صورهم في التطبيق. بعض الصور مقصوصة أو مصغّرة لتناسب الشاشة.</Text>
          {credits.map((credit, i) => (
            <View key={`${credit.source_url}-${i}`} style={styles.row}>
              <TouchableOpacity accessibilityRole="link" hitSlop={4} onPress={() => open(credit.source_url)}>
                <Text style={styles.title} numberOfLines={1}>{credit.title || 'صورة'}</Text>
              </TouchableOpacity>
              <View style={styles.meta}>
                <TouchableOpacity accessibilityRole="link" disabled={!credit.author_url} hitSlop={8} onPress={() => open(credit.author_url)}>
                  <Text style={[styles.metaText, credit.author_url ? styles.link : null]}>{credit.author}</Text>
                </TouchableOpacity>
                <Text style={styles.metaText}>·</Text>
                <TouchableOpacity accessibilityRole="link" disabled={!credit.license_url} hitSlop={8} onPress={() => open(credit.license_url)}>
                  <Text style={[styles.metaText, credit.license_url ? styles.link : null]}>{credit.license}</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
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
  loading: { marginTop: spacing.xxl },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  note: { color: colors.textMuted, fontSize: fontSize.base, lineHeight: 22, textAlign: 'right', marginBottom: spacing.sm },
  row: { gap: spacing.xs, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  meta: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  metaText: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  link: { color: colors.primaryInk },
});
