import React, { useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from '../components/Text';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const KNOWN_PROGRAMS = ['الفرسان', 'مكافأة', 'قطاف', 'شكرًا', 'حصاد'];

// No official program logos — using a plain plane glyph in a distinct tint
// per program instead, since the real logos are trademarked and we don't
// have a license to bundle them.
const getProgramColor = (colors: ThemeColors, index: number) =>
  [colors.primary, colors.accent, colors.success, colors.warning, colors.red][index % 5];

export default function AddLoyaltyMembershipScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { addLoyaltyMembership } = useAppState();

  const [airline, setAirline] = useState('');
  const [memberNumber, setMemberNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = !!(airline.trim() && memberNumber.trim()) && !submitting;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    const ok = await addLoyaltyMembership({ airline: airline.trim(), memberNumber: memberNumber.trim() });
    setSubmitting(false);
    if (!ok) {
      Alert.alert('تعذّر حفظ برنامج الولاء', 'حاول مرة ثانية.');
      return;
    }
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="إغلاق" hitSlop={12}>
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>برنامج ولاء</Text>
        <View style={{ width: 22 }} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <Text style={styles.label}>اسم البرنامج</Text>
        <View style={styles.chipsRow}>
          {KNOWN_PROGRAMS.map((program, index) => {
            const active = airline === program;
            return (
              <TouchableOpacity
                key={program}
                style={[styles.chip, active && styles.chipActive]}
                activeOpacity={0.8}
                onPress={() => setAirline(program)}
              >
                <View style={[styles.chipIcon, { backgroundColor: getProgramColor(colors, index) }]}>
                  <Ionicons name="airplane" size={11} color={colors.textOnPrimary} />
                </View>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{program}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <TextInput
          style={styles.input}
          placeholder="أو اكتب اسم البرنامج"
          placeholderTextColor={colors.textFaint}
          value={airline}
          onChangeText={setAirline}
          textAlign="right"
        />

        <Text style={styles.label}>رقم العضوية</Text>
        <TextInput
          style={styles.input}
          placeholder="رقم عضويتك بالبرنامج"
          placeholderTextColor={colors.textFaint}
          value={memberNumber}
          onChangeText={setMemberNumber}
          textAlign="right"
        />
        <Text style={styles.hint}>يُحفظ عندك كمرجع شخصي فقط — بدون أي ربط أو تحقق فعلي مع شركة الطيران</Text>

        <TouchableOpacity
          style={[styles.submitButton, !canSubmit && styles.submitDisabled]}
          activeOpacity={0.85}
          disabled={!canSubmit}
          onPress={handleSubmit}
        >
          <Text style={styles.submitText}>حفظ</Text>
        </TouchableOpacity>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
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
  label: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    fontWeight: '600',
    textAlign: 'right',
    marginBottom: spacing.xs,
    marginTop: spacing.md,
  },
  chipsRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  chip: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipIcon: {
    width: 18,
    height: 18,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { color: colors.text, fontSize: fontSize.base, fontWeight: '600' },
  chipTextActive: { color: colors.textOnPrimary },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.bodyLg,
    textAlign: 'right',
  },
  hint: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.xs },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
