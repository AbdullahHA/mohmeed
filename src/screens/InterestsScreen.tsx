import React, { useMemo, useState } from 'react';
import { SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import FormFooter from '../components/FormFooter';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { INTEREST_TAGS } from '../data/destinations';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function InterestsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile, updateInterests } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? []);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const changed = JSON.stringify([...interests].sort()) !== JSON.stringify([...(profile?.interests ?? [])].sort());

  const toggleInterest = (tag: string) => {
    requireAccount('interests', () => {
      setInterests((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
    });
  };

  const handleSave = async () => {
    if (!changed || saving) return;
    setSaving(true);
    setFailed(false);
    const { error } = await updateInterests(interests);
    setSaving(false);
    if (error) setFailed(true);
    else navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الاهتمامات</Text>
        <HeaderSpacer />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <Text style={styles.subtitle}>اختر اللي يهمّك، ونستخدمها نرشّح لك وجهات وأماكن تناسبك.</Text>
        <View style={styles.chipsWrap}>
          {INTEREST_TAGS.map((tag) => {
            const active = interests.includes(tag);
            return (
              <TouchableOpacity
                key={tag}
                style={[styles.chip, active && styles.chipActive]}
                activeOpacity={0.85}
                onPress={() => toggleInterest(tag)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{tag}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      <FormFooter
        error={failed ? 'ما انحفظت اختياراتك. تأكد من الاتصال وحاول مرة ثانية.' : null}
        label="حفظ" loading={saving} disabled={!changed} onPress={handleSave} />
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
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', lineHeight: 20, marginBottom: spacing.xl },
  chipsWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: 44,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
});
