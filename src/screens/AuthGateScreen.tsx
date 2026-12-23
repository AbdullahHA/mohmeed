import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Image,
} from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import DesertHero from '../components/DesertHero';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import type { AuthResult } from '../context/AuthContext';
import { sanitizeUsernameInput, isValidUsername, USERNAME_RULE_MESSAGE } from '../lib/username';

type Mode = 'landing' | 'signIn' | 'signUp' | 'forgotPassword';
type ResetStep = 'request' | 'confirm';

function isRateLimitError(message: string) {
  return /security purposes|rate limit|after \d+ seconds/i.test(message);
}

function friendlyAuthError(result: AuthResult, fallback: string) {
  const rawMessage = result.error ?? '';
  if (result.errorKind === 'network') {
    // Include the raw browser error so it's visible in a screenshot —
    // Safari's fetch failure wording differs from Chrome's and this is
    // the only way to see it without devtools access.
    return `تعذّر الاتصال بالخادم — تأكد من اتصالك بالإنترنت وحاول مرة ثانية.\n(${rawMessage})`;
  }
  if (isRateLimitError(rawMessage)) {
    return 'طلبات كثيرة بوقت قصير — انتظر دقيقة وحاول مرة ثانية.';
  }
  return fallback;
}

export default function AuthGateScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    signIn,
    signUp,
    signInWithGoogle,
    signInWithApple,
    continueAsGuest,
    requestPasswordReset,
    confirmPasswordReset,
  } = useAuth();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    AppleAuthentication.isAvailableAsync().then(setAppleAvailable);
  }, []);
  const [mode, setMode] = useState<Mode>('landing');
  const [resetStep, setResetStep] = useState<ResetStep>('request');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const canSubmit =
    email.trim().length > 3 &&
    password.length >= 6 &&
    (mode === 'signIn' || (name.trim().length > 0 && isValidUsername(username.trim())));

  const resetFeedback = () => {
    setError(null);
    setInfo(null);
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    resetFeedback();
    setLoading(true);
    const result =
      mode === 'signIn'
        ? await signIn(email.trim(), password)
        : await signUp(email.trim(), password, name.trim(), username.trim());
    setLoading(false);
    if (result.error) {
      setError(
        friendlyAuthError(
          result,
          mode === 'signIn'
            ? 'بيانات الدخول غير صحيحة، أو الحساب غير موجود.'
            : result.error === 'username taken'
              ? 'اسم المستخدم هذا محجوز من قبل، جرّب اسمًا آخر.'
              : result.error.includes('already registered')
                ? 'هذا البريد مسجّل من قبل — جرّب تسجيل الدخول.'
                : `تعذّر إنشاء الحساب، تأكد من البيانات وحاول مرة ثانية.\n(${result.error})`
        )
      );
    }
  };

  const handleRequestReset = async () => {
    if (email.trim().length < 4) return;
    resetFeedback();
    setLoading(true);
    const result = await requestPasswordReset(email.trim());
    setLoading(false);
    if (result.error) {
      setError(friendlyAuthError(result, 'تعذّر إرسال رمز التحقق، تأكد من البريد وحاول مرة ثانية.'));
      return;
    }
    setInfo('أرسلنا رمز تحقق لبريدك — افتح الإيميل واكتب الرمز هنا.');
    setResetStep('confirm');
  };

  const handleConfirmReset = async () => {
    if (resetCode.trim().length < 4 || newPassword.length < 6) return;
    resetFeedback();
    setLoading(true);
    const result = await confirmPasswordReset(email.trim(), resetCode.trim(), newPassword);
    setLoading(false);
    if (result.error) {
      setError(friendlyAuthError(result, 'الرمز غير صحيح أو منتهي، تأكد منه وحاول مرة ثانية.'));
      return;
    }
    // confirmPasswordReset establishes a real session on success — the app
    // gate will pick it up automatically and move past this screen.
  };

  const handleGoogleSignIn = async () => {
    resetFeedback();
    setGoogleLoading(true);
    const result = await signInWithGoogle();
    setGoogleLoading(false);
    if (result.error) {
      setError(friendlyAuthError(result, 'تعذّر تسجيل الدخول بجوجل، حاول مرة ثانية.'));
    }
  };

  const handleAppleSignIn = async () => {
    resetFeedback();
    setAppleLoading(true);
    const result = await signInWithApple();
    setAppleLoading(false);
    if (result.error) {
      setError(friendlyAuthError(result, 'تعذّر تسجيل الدخول بآبل، حاول مرة ثانية.'));
    }
  };

  const goToMode = (next: Mode) => {
    resetFeedback();
    // Only sign-in takes a username; the other forms need a real email.
    if (next !== 'signIn' && !email.includes('@')) setEmail('');
    setResetStep('request');
    setResetCode('');
    setNewPassword('');
    setMode(next);
  };

  if (mode === 'landing') {
    return (
      <DesertHero dark style={styles.heroContainer}>
        <SafeAreaView style={styles.heroSafe}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.heroBody} showsVerticalScrollIndicator={false}>
              <View style={styles.heroTop}>
                <View style={styles.heroLogoBadge}>
                  <Image source={require('../../assets/logo.png')} style={styles.heroLogo} resizeMode="contain" />
                </View>
                <Text style={styles.heroTitle}>رفيقك في كل رحلة</Text>
                <Text style={styles.heroSubtitle}>
                  اكتشف أماكن جديدة، خطط مع شلتك، وشارك تجربتك مع مسافرين يشبهونك.
                </Text>
              </View>

              <View style={styles.heroBottom}>
                {error ? <Text style={styles.heroError}>{error}</Text> : null}

                {Platform.OS === 'ios' && appleAvailable ? (
                  <TouchableOpacity
                    style={[styles.sso, styles.ssoApple]}
                    activeOpacity={0.8}
                    onPress={handleAppleSignIn}
                    disabled={appleLoading}
                  >
                    {appleLoading ? (
                      <ActivityIndicator color="#000" />
                    ) : (
                      <>
                        <Ionicons name="logo-apple" size={20} color="#000" />
                        <Text style={styles.ssoAppleText}>المتابعة بحساب Apple</Text>
                      </>
                    )}
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={[styles.sso, styles.ssoGoogleActive]}
                  activeOpacity={0.8}
                  onPress={handleGoogleSignIn}
                  disabled={googleLoading}
                >
                  {googleLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="logo-google" size={18} color="#fff" />
                      <Text style={styles.ssoGoogleActiveText}>المتابعة بحساب Google</Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.sso, styles.ssoMail]}
                  activeOpacity={0.8}
                  onPress={() => goToMode('signIn')}
                >
                  <Ionicons name="person-outline" size={20} color="#fff" />
                  <Text style={styles.ssoMailText}>المتابعة باسم المستخدم أو البريد</Text>
                </TouchableOpacity>

                <TouchableOpacity activeOpacity={0.7} onPress={continueAsGuest}>
                  <Text style={styles.heroGuest}>
                    أو <Text style={styles.heroGuestUnderline}>تصفح كزائر</Text> بدون تسجيل
                  </Text>
                </TouchableOpacity>
                <Text style={styles.heroLegal}>بالمتابعة توافق على الشروط وسياسة الخصوصية</Text>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </DesertHero>
    );
  }

  if (mode === 'forgotPassword') {
    return (
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <View style={styles.badge}>
              <Ionicons name="key-outline" size={32} color={colors.primary} />
            </View>
            <Text style={styles.title}>استرجاع كلمة المرور</Text>
            <Text style={styles.subtitle}>
              {resetStep === 'request'
                ? 'اكتب بريدك وبنرسل لك رمز تحقق لإعادة تعيين كلمة المرور'
                : 'اكتب الرمز اللي وصلك بالبريد وكلمة المرور الجديدة'}
            </Text>

            <Text style={styles.label}>البريد الإلكتروني</Text>
            <TextInput
              style={styles.input}
              placeholder="name@example.com"
              placeholderTextColor={colors.textFaint}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              editable={resetStep === 'request'}
              textAlign="right"
            />

            {resetStep === 'confirm' ? (
              <>
                <Text style={styles.label}>رمز التحقق</Text>
                <TextInput
                  style={styles.input}
                  placeholder="123456"
                  placeholderTextColor={colors.textFaint}
                  value={resetCode}
                  onChangeText={setResetCode}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textAlign="right"
                />

                <Text style={styles.label}>كلمة المرور الجديدة</Text>
                <View style={styles.passwordRow}>
                  <TextInput
                    style={[styles.input, styles.passwordInput]}
                    placeholder="كلمة المرور"
                    placeholderTextColor={colors.textFaint}
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry={!showNewPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    textAlign="right"
                  />
                  <TouchableOpacity
                    style={styles.eyeButton}
                    activeOpacity={0.7}
                    onPress={() => setShowNewPassword((v) => !v)}
                    accessibilityLabel={showNewPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    <Ionicons
                      name={showNewPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={colors.textFaint}
                    />
                  </TouchableOpacity>
                </View>
              </>
            ) : null}

            {info ? <Text style={styles.info}>{info}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <TouchableOpacity
              style={[
                styles.submitButton,
                (loading ||
                  (resetStep === 'request' ? email.trim().length < 4 : resetCode.trim().length < 4 || newPassword.length < 6)) &&
                  styles.submitDisabled,
              ]}
              activeOpacity={0.85}
              disabled={
                loading ||
                (resetStep === 'request' ? email.trim().length < 4 : resetCode.trim().length < 4 || newPassword.length < 6)
              }
              onPress={resetStep === 'request' ? handleRequestReset : handleConfirmReset}
            >
              {loading ? (
                <ActivityIndicator color={colors.textOnPrimary} />
              ) : (
                <Text style={styles.submitText}>
                  {resetStep === 'request' ? 'إرسال رمز التحقق' : 'تعيين كلمة المرور الجديدة'}
                </Text>
              )}
            </TouchableOpacity>

            {resetStep === 'confirm' ? (
              <TouchableOpacity style={styles.switchModeButton} activeOpacity={0.7} onPress={handleRequestReset}>
                <Text style={styles.switchModeText}>ما وصلني رمز؟ أعد الإرسال</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity style={styles.switchModeButton} activeOpacity={0.7} onPress={() => goToMode('signIn')}>
              <Text style={styles.switchModeText}>رجوع لتسجيل الدخول</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <TouchableOpacity style={styles.backButton} activeOpacity={0.7} onPress={() => goToMode('landing')} hitSlop={8}>
            <Ionicons name="chevron-forward" size={22} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.logoBadge}>
            <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.title}>يلا نسافر</Text>
          <Text style={styles.subtitle}>
            {mode === 'signIn' ? 'سجّل دخولك عشان تكمل من وين وقفت' : 'أنشئ حسابك وابدأ رحلتك'}
          </Text>

          {mode === 'signUp' ? (
            <>
              <Text style={styles.label}>الاسم</Text>
              <TextInput
                style={styles.input}
                placeholder="عبدالله"
                placeholderTextColor={colors.textFaint}
                value={name}
                onChangeText={setName}
                textAlign="right"
              />

              <Text style={styles.label}>اسم المستخدم</Text>
              <TextInput
                style={styles.input}
                placeholder="abdullah_s"
                placeholderTextColor={colors.textFaint}
                value={username}
                onChangeText={(v) => setUsername(sanitizeUsernameInput(v))}
                autoCapitalize="none"
                textAlign="right"
              />
              <Text style={styles.usernameHint}>{USERNAME_RULE_MESSAGE}</Text>
            </>
          ) : null}

          <Text style={styles.label}>{mode === 'signIn' ? 'اسم المستخدم أو البريد' : 'البريد الإلكتروني'}</Text>
          <TextInput
            style={styles.input}
            placeholder={mode === 'signIn' ? 'abdullah_s أو name@example.com' : 'name@example.com'}
            placeholderTextColor={colors.textFaint}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete={mode === 'signIn' ? 'username' : 'email'}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
            textAlign="right"
          />

          <Text style={styles.label}>كلمة المرور</Text>
          <View style={styles.passwordRow}>
            <TextInput
              ref={passwordRef}
              style={[styles.input, styles.passwordInput]}
              placeholder="كلمة المرور"
              placeholderTextColor={colors.textFaint}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
              returnKeyType="go"
              onSubmitEditing={() => {
                if (canSubmit && !loading) handleSubmit();
              }}
              textAlign="right"
            />
            <TouchableOpacity
              style={styles.eyeButton}
              activeOpacity={0.7}
              onPress={() => setShowPassword((v) => !v)}
              accessibilityLabel={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
            >
              <Ionicons
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={20}
                color={colors.textFaint}
              />
            </TouchableOpacity>
          </View>

          {mode === 'signIn' ? (
            <TouchableOpacity
              style={styles.forgotLink}
              activeOpacity={0.7}
              onPress={() => goToMode('forgotPassword')}
            >
              <Text style={styles.forgotLinkText}>نسيت كلمة المرور؟</Text>
            </TouchableOpacity>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.submitButton, (!canSubmit || loading) && styles.submitDisabled]}
            activeOpacity={0.85}
            disabled={!canSubmit || loading}
            onPress={handleSubmit}
          >
            {loading ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <Text style={styles.submitText}>{mode === 'signIn' ? 'دخول' : 'إنشاء حساب'}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.switchModeButton}
            activeOpacity={0.7}
            onPress={() => goToMode(mode === 'signIn' ? 'signUp' : 'signIn')}
          >
            <Text style={styles.switchModeText}>
              {mode === 'signIn' ? 'ما عندك حساب؟ أنشئ واحد' : 'عندك حساب؟ سجّل دخولك'}
            </Text>
          </TouchableOpacity>

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>أو</Text>
            <View style={styles.dividerLine} />
          </View>

          <TouchableOpacity style={styles.guestButton} activeOpacity={0.7} onPress={continueAsGuest}>
            <Ionicons name="eye-outline" size={16} color={colors.textMuted} />
            <Text style={styles.guestButtonText}>المتابعة كضيف بدون تسجيل</Text>
          </TouchableOpacity>
          <Text style={styles.guestHint}>
            تقدر تتصفح الوجهات والأماكن، بس ميزات مثل الأصدقاء والمفضلة تحتاج حساب
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: { padding: spacing.xl, paddingTop: spacing.xxl * 1.5 },
  backButton: {
    position: 'absolute',
    top: spacing.lg,
    right: spacing.lg,
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  heroContainer: { flex: 1 },
  heroSafe: { flex: 1 },
  heroBody: { flexGrow: 1, justifyContent: 'space-between', paddingBottom: spacing.xl },
  heroTop: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, gap: spacing.sm },
  heroLogoBadge: {
    alignSelf: 'flex-end',
    width: 56,
    height: 56,
    borderRadius: radius.card,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: spacing.xs,
  },
  heroLogo: { width: '72%', height: '72%' },
  heroTitle: { color: '#fff', fontSize: fontSize.hero, fontWeight: '700', lineHeight: 38, textAlign: 'right' },
  heroSubtitle: { color: 'rgba(255,255,255,0.85)', fontSize: fontSize.bodyLg, lineHeight: 22, textAlign: 'right' },
  heroBottom: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  heroError: { color: '#fff', backgroundColor: 'rgba(0,0,0,0.3)', borderRadius: radius.sm, padding: spacing.sm, fontSize: fontSize.base, textAlign: 'center', marginBottom: spacing.xs },
  sso: {
    height: 52,
    borderRadius: radius.pill,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  ssoApple: { backgroundColor: '#fff' },
  ssoAppleText: { color: '#000', fontWeight: '600', fontSize: fontSize.subtitle },
  ssoGoogle: { backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  ssoGoogleText: { color: 'rgba(255,255,255,0.65)', fontWeight: '600', fontSize: fontSize.subtitle },
  ssoGoogleActive: { backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  ssoGoogleActiveText: { color: '#fff', fontWeight: '600', fontSize: fontSize.subtitle },
  ssoMail: { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' },
  ssoMailText: { color: '#fff', fontWeight: '600', fontSize: fontSize.subtitle },
  heroGuest: { textAlign: 'center', fontSize: fontSize.body, color: 'rgba(255,255,255,0.8)', paddingTop: spacing.xs },
  heroGuestUnderline: { color: '#fff', textDecorationLine: 'underline' },
  heroLegal: { textAlign: 'center', fontSize: fontSize.small, color: 'rgba(255,255,255,0.55)', marginTop: spacing.xs },
  badge: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  logoBadge: {
    alignSelf: 'center',
    width: 72,
    height: 72,
    borderRadius: radius.card,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  logo: {
    width: '72%',
    height: '72%',
  },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center' },
  subtitle: {
    color: colors.textMuted,
    fontSize: fontSize.body,
    textAlign: 'center',
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
  },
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
  passwordRow: {
    justifyContent: 'center',
  },
  passwordInput: {
    paddingLeft: spacing.xxl,
  },
  eyeButton: {
    position: 'absolute',
    left: spacing.sm,
    padding: spacing.xs,
  },
  usernameHint: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.xs, lineHeight: 16 },
  error: { color: colors.red, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.sm },
  info: { color: colors.success, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.sm },
  forgotLink: { alignItems: 'flex-end', marginTop: spacing.sm },
  forgotLinkText: { color: colors.primary, fontSize: fontSize.base, fontWeight: '600' },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
  switchModeButton: { alignItems: 'center', marginTop: spacing.lg, paddingVertical: spacing.sm },
  switchModeText: { color: colors.primary, fontSize: fontSize.body, fontWeight: '600' },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { color: colors.textFaint, fontSize: fontSize.base },
  guestButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
  },
  guestButtonText: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
  guestHint: {
    color: colors.textFaint,
    fontSize: fontSize.small,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
});
