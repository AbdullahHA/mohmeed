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
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../lib/alert';
import { friendlyAuthError, MIN_PASSWORD, PASSWORD_HINT } from '../lib/authErrors';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function ChangePasswordScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { changePassword, requestPasswordReset, session, profile } = useAuth();
  const email = session?.user?.email ?? profile?.email ?? null;

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(false);

  const canSubmit = currentPassword.length > 0 && newPassword.length >= MIN_PASSWORD && newPassword === confirmPassword;

  const handleSubmit = async () => {
    if (!canSubmit || saving) return;
    setSaving(true);
    setError(null);
    setSavedTick(false);
    const result = await changePassword(currentPassword, newPassword);
    setSaving(false);
    if (result.error) {
      setError(friendlyAuthError(result, 'ما تغيّرت كلمة المرور، حاول مرة ثانية.'));
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setSavedTick(true);
  };

  // The reset itself is on the sign-in page: a code comes by email and is
  // written there.
  const forgot = () => {
    if (!email) return;
    Alert.alert('نسيت كلمة المرور؟', `نرسل لك رمز على ${email}. سجّل خروجك، واضغط «نسيت كلمة المرور» في صفحة الدخول، واكتب الرمز.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'أرسل الرمز',
        onPress: async () => {
          const result = await requestPasswordReset(email);
          if (result.error) Alert.alert('ما انرسل الرمز', friendlyAuthError(result, 'حاول مرة ثانية بعد شوي.'));
          else Alert.alert('انرسل الرمز', `شيّك بريدك ${email}، وشوف البريد غير المرغوب بعد.`);
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <BackButton onPress={() => navigation.goBack()} />
          <Text style={styles.headerTitle}>الإيميل وكلمة المرور</Text>
          <HeaderSpacer />
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={styles.label}>إيميلك</Text>
          <Text style={styles.email}>{email ?? ''}</Text>

          <Text style={styles.sectionTitle}>غيّر كلمة المرور</Text>
          <Text style={styles.label}>كلمة المرور الحالية</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textFaint}
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            textAlign="right"
            autoCapitalize="none"
          />

          <TouchableOpacity style={styles.forgot} activeOpacity={0.7} accessibilityRole="button" onPress={forgot}>
            <Text style={styles.forgotText}>نسيت كلمة المرور؟</Text>
          </TouchableOpacity>

          <Text style={styles.label}>كلمة المرور الجديدة</Text>
          <TextInput
            style={styles.input}
            placeholder={PASSWORD_HINT}
            placeholderTextColor={colors.textFaint}
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            textAlign="right"
            autoCapitalize="none"
          />

          <Text style={styles.label}>تأكيد كلمة المرور الجديدة</Text>
          <TextInput
            style={styles.input}
            placeholderTextColor={colors.textFaint}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            textAlign="right"
            autoCapitalize="none"
          />
          {newPassword.length > 0 && confirmPassword.length > 0 && newPassword !== confirmPassword ? (
            <Text style={styles.error}>الكلمتين مو متطابقة</Text>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {savedTick ? <Text style={styles.savedText}>تم تغيير كلمة المرور ✓</Text> : null}

          <TouchableOpacity
            style={[styles.saveButton, (!canSubmit || saving) && styles.saveButtonDisabled]}
            activeOpacity={0.85}
            disabled={!canSubmit || saving}
            onPress={handleSubmit}
          >
            {saving ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <Text style={styles.saveButtonText}>تغيير كلمة المرور</Text>
            )}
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
    paddingVertical: spacing.sm,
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
  email: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right' },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginTop: spacing.xl },
  forgot: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
  forgotText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  error: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.md },
  savedText: { color: colors.successDark, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right', marginTop: spacing.md },
  saveButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
