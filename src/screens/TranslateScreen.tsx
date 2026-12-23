import React, { useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import type { RootStackParamList } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { ensureAiConsent } from '../lib/aiConsent';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// A short fixed list is enough — the common languages Saudi travelers need
// while abroad. `promptName` is the English language name sent to the
// translate-text edge function so the model instruction stays unambiguous
// regardless of the app's own (Arabic) locale.
const LANGUAGES: { code: string; label: string; promptName: string }[] = [
  { code: 'ar', label: 'العربية', promptName: 'Arabic' },
  { code: 'en', label: 'الإنجليزية', promptName: 'English' },
  { code: 'fr', label: 'الفرنسية', promptName: 'French' },
  { code: 'es', label: 'الإسبانية', promptName: 'Spanish' },
  { code: 'tr', label: 'التركية', promptName: 'Turkish' },
  { code: 'ur', label: 'الأردية', promptName: 'Urdu' },
  { code: 'hi', label: 'الهندية', promptName: 'Hindi' },
];

export default function TranslateScreen() {
  const navigation = useNavigation<Nav>();
  const { session } = useAuth();
  const { requireAccount } = useRequireAccount();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [sourceText, setSourceText] = useState('');
  const [targetCode, setTargetCode] = useState('en');
  const [translation, setTranslation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const canTranslate = sourceText.trim().length > 0 && !loading;

  const handleTranslate = async () => {
    if (!canTranslate || !session) return;
    if (!(await ensureAiConsent(session.user.id))) return;
    const targetLanguage = LANGUAGES.find((l) => l.code === targetCode)?.promptName ?? 'English';
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('translate-text', {
        body: { text: sourceText.trim(), targetLanguage },
      });
      if (invokeError) throw invokeError;
      if (typeof data?.translation === 'string' && data.translation.trim()) {
        setTranslation(data.translation.trim());
      } else {
        setError('تعذّرت الترجمة، حاول مرة ثانية');
      }
    } catch {
      setError('تعذّرت الترجمة، تأكد من اتصالك وحاول مرة ثانية');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!translation) return;
    await Clipboard.setStringAsync(translation);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <BackButton onPress={() => navigation.goBack()} />
          <Text style={styles.headerTitle}>الترجمة الفورية</Text>
          <HeaderSpacer />
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionHint}>
            اكتب أو الصق النص وترجمه فورًا بدون ما تطلع من التطبيق.
          </Text>

          <Text style={styles.label}>النص</Text>
          <TextInput
            style={styles.textArea}
            placeholder="اكتب النص هنا..."
            placeholderTextColor={colors.textFaint}
            value={sourceText}
            onChangeText={setSourceText}
            multiline
            textAlign="right"
            textAlignVertical="top"
          />

          <Text style={styles.label}>ترجم إلى</Text>
          <View style={styles.chipsRow}>
            {LANGUAGES.map((lang) => (
              <TouchableOpacity
                key={lang.code}
                style={[styles.chip, targetCode === lang.code && styles.chipActive]}
                activeOpacity={0.8}
                onPress={() => setTargetCode(lang.code)}
              >
                <Text style={[styles.chipText, targetCode === lang.code && styles.chipTextActive]}>
                  {lang.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.translateButton, !canTranslate && styles.translateButtonDisabled]}
            activeOpacity={0.85}
            disabled={!canTranslate}
            onPress={() => requireAccount('translate', handleTranslate)}
          >
            {loading ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <Text style={styles.translateButtonText}>ترجم</Text>
            )}
          </TouchableOpacity>

          {translation ? (
            <View style={styles.resultBox}>
              <View style={styles.resultHeader}>
                <Text style={styles.resultLabel}>الترجمة</Text>
                <TouchableOpacity onPress={handleCopy} hitSlop={12} activeOpacity={0.8} style={styles.copyButton}>
                  <Ionicons
                    name={copied ? 'checkmark' : 'copy-outline'}
                    size={iconSize.sm}
                    color={copied ? colors.success : colors.primaryInk}
                  />
                  <Text style={[styles.copyButtonText, copied && styles.copyButtonTextDone]}>
                    {copied ? 'تم النسخ' : 'نسخ'}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.resultText}>{translation}</Text>
            </View>
          ) : null}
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
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  sectionHint: {
    color: colors.textMuted,
    fontSize: fontSize.base,
    textAlign: 'right',
    marginBottom: spacing.sm,
  },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    fontWeight: '600',
    textAlign: 'right',
    marginBottom: spacing.xs,
    marginTop: spacing.md,
  },
  textArea: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.bodyLg,
    textAlign: 'right',
    minHeight: 110,
  },
  chipsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
  error: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.md },
  translateButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  translateButtonDisabled: { opacity: 0.6 },
  translateButtonText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
  resultBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.xl,
  },
  resultHeader: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  resultLabel: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
  copyButton: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xxs },
  copyButtonText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '600' },
  copyButtonTextDone: { color: colors.successDark },
  resultText: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 22 },
});
