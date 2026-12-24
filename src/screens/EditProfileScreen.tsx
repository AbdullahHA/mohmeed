import React, { useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from '../components/Text';
import DangerButton from '../components/DangerButton';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import FormFooter from '../components/FormFooter';
import { useAuth } from '../context/AuthContext';
import PersonAvatar from '../components/PersonAvatar';
import type { RootStackParamList } from '../navigation/types';
import { sanitizeUsernameInput, isValidUsername, USERNAME_RULE_MESSAGE } from '../lib/username';
import { pickAndUploadAvatar } from '../lib/avatar';
import { RESERVED_NAME_MESSAGE } from '../lib/authErrors';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function EditProfileScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile, updateProfile } = useAuth();

  const scrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const [name, setName] = useState(profile?.name ?? '');
  const [username, setUsername] = useState(profile?.username ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [error, setError] = useState<string | null>(null);
  const [reserved, setReserved] = useState<'name' | 'username' | null>(null);
  const [loading, setLoading] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl ?? null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  // Picking/removing a photo only stages it locally — it isn't written to
  // the profile until "حفظ" is pressed, same as the other fields below.
  const handlePickAvatar = async () => {
    if (!profile || avatarUploading) return;
    setAvatarError(null);
    setAvatarUploading(true);
    try {
      const url = await pickAndUploadAvatar(profile.id);
      if (url) setAvatarUrl(url);
    } catch {
      setAvatarError('تعذّر رفع الصورة، حاول مرة ثانية');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRemoveAvatar = () => {
    setAvatarError(null);
    setAvatarUrl(null);
  };

  const hasChanges =
    name.trim() !== profile?.name ||
    username.trim() !== profile?.username ||
    avatarUrl !== (profile?.avatarUrl ?? null) ||
    bio.trim() !== (profile?.bio ?? '');

  const handleSave = async () => {
    if (!name.trim() || !username.trim() || loading || !hasChanges) return;
    if (!isValidUsername(username.trim())) {
      setError(USERNAME_RULE_MESSAGE);
      return;
    }
    setError(null);
    setReserved(null);
    setLoading(true);
    const { error: saveError, reserved: reservedField } = await updateProfile({
      name: name.trim(),
      username: username.trim(),
      avatar_url: avatarUrl,
      bio: bio.trim() || null,
    });
    setLoading(false);
    // Said under the field itself, which may be scrolled away.
    if (reservedField) {
      setReserved(reservedField);
      scrollRef.current?.scrollTo({ y: 0 });
      return;
    }
    if (saveError) {
      setError(saveError === 'username taken' ? 'اسم المستخدم هذا مستخدم بالفعل' : 'صار خطأ، حاول مرة ثانية');
      return;
    }
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>تعديل الملف الشخصي</Text>
        <HeaderSpacer />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <TouchableOpacity activeOpacity={0.85} onPress={handlePickAvatar} disabled={avatarUploading} accessibilityLabel="تغيير صورة الملف">
          <PersonAvatar avatarUrl={avatarUrl} size={84} style={styles.avatarMargin} />
          <View style={styles.avatarCameraBadge}>
            {avatarUploading ? (
              <ActivityIndicator size="small" color={colors.textOnPrimary} />
            ) : (
              <Ionicons name="camera" size={iconSize.xs} color={colors.textOnPrimary} />
            )}
          </View>
        </TouchableOpacity>
        <Text style={styles.avatarHint}>اضغط على الصورة عشان ترفع صورة من الاستوديو</Text>
        {avatarUrl ? (
          <DangerButton label="إزالة الصورة" icon="trash-outline" compact style={{ marginBottom: spacing.sm }} disabled={avatarUploading} onPress={handleRemoveAvatar} />
        ) : null}
        {avatarError ? <Text style={styles.error}>{avatarError}</Text> : null}

        <Text style={styles.label}>الاسم</Text>
        <TextInput
          style={[styles.input, reserved === 'name' && styles.inputWrong]}
          placeholder="اسمك"
          placeholderTextColor={colors.textFaint}
          value={name}
          onChangeText={(v) => {
            setName(v);
            setReserved(null);
          }}
          textAlign="right"
        />
        {reserved === 'name' ? <Text style={styles.fieldError}>{RESERVED_NAME_MESSAGE}</Text> : null}

        <Text style={styles.label}>اسم المستخدم</Text>
        <TextInput
          style={[styles.input, reserved === 'username' && styles.inputWrong]}
          placeholder="مثال: abdullah_s"
          placeholderTextColor={colors.textFaint}
          value={username}
          onChangeText={(v) => {
            setUsername(sanitizeUsernameInput(v));
            setReserved(null);
          }}
          autoCapitalize="none"
          textAlign="left"
        />
        {reserved === 'username' ? <Text style={styles.fieldError}>{RESERVED_NAME_MESSAGE}</Text> : null}
        <Text style={styles.usernameHint}>{USERNAME_RULE_MESSAGE}</Text>

        <Text style={styles.label}>نبذة عني</Text>
        <TextInput
          style={[styles.input, styles.bioInput]}
          placeholder="اكتب شي قصير عن نفسك..."
          placeholderTextColor={colors.textFaint}
          value={bio}
          onChangeText={setBio}
          textAlign="right"
          multiline
          maxLength={160}
        />
      </ScrollView>

      <FormFooter
        label="حفظ"
        loading={loading}
        disabled={!name.trim() || !username.trim() || !hasChanges}
        error={error}
        onPress={handleSave}
      />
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
  avatarMargin: { alignSelf: 'center', marginBottom: spacing.xl },
  avatarCameraBadge: {
    position: 'absolute',
    bottom: spacing.xl,
    left: '50%',
    marginLeft: 20,
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarHint: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'center', marginTop: -spacing.lg, marginBottom: spacing.sm },
  label: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    fontWeight: '600',
    textAlign: 'right',
    marginBottom: spacing.xs,
    marginTop: spacing.lg,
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
  inputWrong: { borderWidth: 2, borderColor: colors.red },
  fieldError: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.xs },
  usernameHint: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.xs, lineHeight: 16 },
  bioInput: { minHeight: 70, textAlignVertical: 'top', paddingTop: spacing.md },
  error: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.lg },
});
