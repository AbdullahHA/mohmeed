import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, SafeAreaView, ScrollView, StyleSheet, TextInput, TouchableOpacity, View, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import CopyProfileLink from '../components/CopyProfileLink';
import InviteRow from '../components/profile/InviteRow';
import ProfileQr from '../components/profile/ProfileQr';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../lib/alert';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function AddFriendScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { addFriend, incomingRequests } = useAppState();
  const { profile } = useAuth();
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleAdd = async () => {
    if (!username.trim() || loading) return;
    setError(null);
    setLoading(true);
    // A pasted profile link works as well as the name itself.
    const handle = (username.match(/#u=([a-z0-9_]+)/i)?.[1] ?? username).trim().replace(/^@/, '').toLowerCase();
    const theyAskedFirst = incomingRequests.some((r) => r.username === handle);
    const { error: addError } = await addFriend(handle);
    setLoading(false);
    if (addError) {
      setError(addError);
      return;
    }
    navigation.goBack();
    if (theyAskedFirst) Alert.alert('صرتوا أصدقاء', 'كان فيه طلب صداقة واصلك من نفس الشخص وقبلناه، وتقدرون تتراسلون الحين.');
    else Alert.alert('انرسل طلب الصداقة', 'بيوصلك إشعار إذا انقبل، وبعدها تقدرون تتراسلون.');
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <BackButton onPress={() => navigation.goBack()} />
          <Text style={styles.headerTitle}>إضافة صديق</Text>
          <HeaderSpacer />
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <Text style={styles.label}>اكتب اسم المستخدم، أو الصق رابط الملف</Text>
          <TextInput
            style={[styles.input, !!username && styles.inputFilled]}
            placeholder="abdullah_s"
            placeholderTextColor={colors.textFaint}
            value={username}
            onChangeText={(v) => {
              setUsername(v);
              setError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="send"
            onSubmitEditing={handleAdd}
            accessibilityLabel="اسم المستخدم أو رابط الملف"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <TouchableOpacity
            style={[styles.submitButton, (!username.trim() || loading) && styles.submitDisabled]}
            activeOpacity={0.85}
            accessibilityRole="button"
            disabled={!username.trim() || loading}
            onPress={handleAdd}
          >
            {loading ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.submitText}>أرسل طلب الصداقة</Text>}
          </TouchableOpacity>

          {profile ? (
            <>
              <Text style={styles.sectionTitle}>صديقك جنبك؟ هذا رمزك</Text>
              <View style={styles.qrCard}>
                <ProfileQr username={profile.username} />
                <Text style={styles.qrHint}>يتصوّر بكاميرا الجوال العادية، ويفتح ملفك على طول</Text>
                <CopyProfileLink username={profile.username} style={styles.copy} />
              </View>
              <Text style={styles.sectionTitle}>ما عنده حساب؟</Text>
              <InviteRow username={profile.username} from="friends" />
            </>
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
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', lineHeight: 22, textAlign: 'right', marginBottom: spacing.sm },
  error: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.sm },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    minHeight: 48,
    color: colors.text,
    fontSize: fontSize.bodyLg,
    textAlign: 'right',
  },
  // Names and links are English, so they read from the left.
  inputFilled: { textAlign: 'left' },
  submitButton: {
    minHeight: 48,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
  sectionTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right', marginTop: spacing.xl, marginBottom: spacing.sm },
  qrCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  qrHint: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center' },
  copy: { alignSelf: 'center', minHeight: 32 },
});
