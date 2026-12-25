import React, { useMemo, useRef, useState } from 'react';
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
import DangerButton from '../components/DangerButton';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import type { ImagePickerAsset } from 'expo-image-picker';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import FormFooter from '../components/FormFooter';
import { useAuth } from '../context/AuthContext';
import PersonAvatar from '../components/PersonAvatar';
import type { RootStackParamList } from '../navigation/types';
import { sanitizeUsernameInput, isValidUsername, USERNAME_RULE_MESSAGE } from '../lib/username';
import { deleteAvatarFile, pickAvatar, uploadAvatar } from '../lib/avatar';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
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
  // A new photo stays on the phone until «حفظ», like the other fields.
  // Undefined: the photo wasn't touched. Null: it was taken off.
  const [newAvatar, setNewAvatar] = useState<ImagePickerAsset | null | undefined>(undefined);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const shownAvatar = newAvatar === undefined ? profile?.avatarUrl : newAvatar?.uri;

  const handlePickAvatar = async () => {
    setAvatarError(null);
    try {
      const picked = await pickAvatar();
      if (picked) setNewAvatar(picked);
    } catch {
      setAvatarError('ما قدرنا نفتح صورك، حاول مرة ثانية');
    }
  };

  const handleRemoveAvatar = () => {
    setAvatarError(null);
    setNewAvatar(profile?.avatarUrl ? null : undefined);
  };

  const hasChanges =
    name.trim() !== profile?.name ||
    username.trim() !== profile?.username ||
    newAvatar !== undefined ||
    bio.trim() !== (profile?.bio ?? '');

  const saved = useUnsavedChanges(hasChanges && !!profile);

  const handleSave = async () => {
    if (!profile || !name.trim() || !username.trim() || loading || !hasChanges) return;
    if (!isValidUsername(username.trim())) {
      setError(USERNAME_RULE_MESSAGE);
      return;
    }
    setError(null);
    setReserved(null);
    setLoading(true);
    let avatarUrl = newAvatar === undefined ? profile.avatarUrl : null;
    if (newAvatar) {
      try {
        avatarUrl = await uploadAvatar(profile.id, newAvatar);
      } catch {
        setLoading(false);
        setError('ما ارتفعت الصورة. تأكد من اتصالك وحاول مرة ثانية');
        return;
      }
    }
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
    if (newAvatar === null) void deleteAvatarFile(profile.id);
    saved();
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>تعديل الملف</Text>
        <HeaderSpacer />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        <TouchableOpacity activeOpacity={0.85} onPress={handlePickAvatar} disabled={loading} accessibilityRole="button" accessibilityLabel="تغيير صورة الملف">
          <PersonAvatar avatarUrl={shownAvatar} size={84} style={styles.avatarMargin} />
          <View style={styles.avatarCameraBadge}>
            <Ionicons name="camera" size={iconSize.xs} color={colors.textOnPrimary} />
          </View>
        </TouchableOpacity>
        <Text style={styles.avatarHint}>اضغط على الصورة عشان تغيّرها</Text>
        {shownAvatar ? (
          <DangerButton label="إزالة الصورة" icon="trash-outline" compact style={{ marginBottom: spacing.sm }} disabled={loading} onPress={handleRemoveAvatar} />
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
          placeholder="abdullah_s"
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

        <TouchableOpacity
          style={styles.interests}
          activeOpacity={0.8}
          accessibilityRole="button"
          onPress={() => navigation.navigate('Interests')}
        >
          <View style={styles.flex}>
            <Text style={styles.interestsTitle}>اهتماماتك</Text>
            <Text style={styles.interestsText} numberOfLines={2}>
              {profile?.interests.length ? profile.interests.join('، ') : 'اختر اللي تحبه، ونقترح لك وجهات تناسبك'}
            </Text>
          </View>
          <Ionicons name="chevron-back" size={iconSize.md} color={colors.textFaint} />
        </TouchableOpacity>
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
  avatarHint: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center', marginTop: -spacing.lg, marginBottom: spacing.sm },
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
  usernameHint: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.xs, lineHeight: 16 },
  bioInput: { minHeight: 70, textAlignVertical: 'top', paddingTop: spacing.md },
  interests: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginTop: spacing.xl,
  },
  interestsTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  interestsText: { color: colors.textMuted, fontSize: fontSize.base, lineHeight: 20, textAlign: 'right', marginTop: 2 },
  error: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.lg },
});
