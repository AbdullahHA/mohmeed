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
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function ChangePasswordScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { changePassword } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(false);

  const canSubmit = currentPassword.length > 0 && newPassword.length >= 6 && newPassword === confirmPassword;

  const handleSubmit = async () => {
    if (!canSubmit || saving) return;
    setSaving(true);
    setError(null);
    setSavedTick(false);
    const { error: changeError } = await changePassword(currentPassword, newPassword);
    setSaving(false);
    if (changeError) {
      setError(changeError === 'كلمة المرور الحالية غير صحيحة.' ? changeError : 'تعذّر تغيير كلمة المرور، حاول مرة ثانية');
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setSavedTick(true);
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
            <Ionicons name="arrow-forward" size={20} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>تغيير كلمة المرور</Text>
          <View style={{ width: 20 }} />
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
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

          <Text style={styles.label}>كلمة المرور الجديدة</Text>
          <TextInput
            style={styles.input}
            placeholder="٦ أحرف على الأقل"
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
            <Text style={styles.error}>كلمتا المرور غير متطابقتين</Text>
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
  error: { color: colors.red, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.md },
  savedText: { color: colors.success, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right', marginTop: spacing.md },
  saveButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  saveButtonDisabled: { opacity: 0.6 },
  saveButtonText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
