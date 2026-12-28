import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Text from '../components/Text';
import BackButton, { HEADER_BUTTON_SIZE } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import BoardingCards from '../components/BoardingCards';
import GoogleMark from '../components/GoogleMark';
import WelcomePhotos from '../components/WelcomePhotos';
import { colors as light, fontSize, iconSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { forgetJoiningTrip, readJoiningTrip, storePendingInvitePage } from '../lib/pendingDeepLink';
import { useAuth } from '../context/AuthContext';
import { countGuest } from '../lib/analytics';
import { MIN_PASSWORD, PASSWORD_HINT, friendlyAuthError, RESERVED_NAME_MESSAGE } from '../lib/authErrors';
import { EMAIL_CODE_SIGN_IN } from '../lib/emailCode';
import LegalConsent from '../components/LegalConsent';
import EmailCodeSignIn from '../components/EmailCodeSignIn';

// 'welcome' is the photo, 'entry' the ways to sign in, the rest are forms.
type Mode = 'welcome' | 'entry' | 'signIn' | 'signUp' | 'forgotPassword' | 'emailCode';
type ResetStep = 'request' | 'confirm';

const NAVY = '#0c1233';

/** `startAtEntry` skips the photo for a guest who just asked to sign up, and
 * puts making an account before signing in. */
export default function AuthGateScreen({ startAtEntry = false }: { startAtEntry?: boolean }) {
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  // The same column as every page. Room on the sides, so the cards behind it stay as wide as the screen.
  const margin = (width - maxWidth.page) / 2;
  const sides = { paddingLeft: Math.max(insets.left, margin) + spacing.xl, paddingRight: Math.max(insets.right, margin) + spacing.xl };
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
  const [mode, setMode] = useState<Mode>(startAtEntry ? 'entry' : 'welcome');
  // The trip a guest pressed «انضم» on before coming here.
  const [joiningTitle, setJoiningTitle] = useState<string | null>(null);
  useEffect(() => {
    if (startAtEntry) readJoiningTrip().then((trip) => setJoiningTitle(trip?.title ?? null));
  }, [startAtEntry]);
  const browseAsGuest = () => {
    forgetJoiningTrip().catch(() => {});
    continueAsGuest();
  };
  const [photo, setPhoto] = useState({ index: 0, count: 0 });
  const onPhotoChange = useCallback((index: number, count: number) => setPhoto({ index, count }), []);
  const [resetStep, setResetStep] = useState<ResetStep>('request');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const passwordRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const formRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [reserved, setReserved] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const canSubmit =
    email.trim().length > 3 &&
    password.length >= (mode === 'signIn' ? 6 : MIN_PASSWORD) &&
    (mode === 'signIn' || (name.trim().length > 0 && email.includes('@')));

  const resetFeedback = () => {
    setError(null);
    setInfo(null);
    setReserved(false);
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    resetFeedback();
    setLoading(true);
    const result =
      mode === 'signIn'
        ? await signIn(email.trim(), password)
        : await signUp(email.trim(), password, name.trim());
    setLoading(false);
    // Said under the field itself, which may be scrolled away.
    if (result.reserved) {
      setReserved(true);
      formRef.current?.scrollTo({ y: 0 });
    } else if (result.error) {
      setError(
        friendlyAuthError(
          result,
          mode === 'signIn'
            ? 'بيانات الدخول غير صحيحة، أو الحساب غير موجود.'
            : result.error.includes('already registered')
              ? 'هذا البريد مسجّل من قبل. جرّب تسجيل الدخول.'
              : 'تعذّر إنشاء الحساب، تأكد من البيانات وحاول مرة ثانية.'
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
    setInfo('أرسلنا رمز تحقق لبريدك. افتح الإيميل واكتب الرمز هنا.');
    setResetStep('confirm');
  };

  const handleConfirmReset = async () => {
    if (resetCode.trim().length < 4 || newPassword.length < MIN_PASSWORD) return;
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

  // Seeing the trip needs no account; joining it asks for one.
  const openInvite = async () => {
    await storePendingInvitePage().catch(() => {});
    continueAsGuest();
  };

  const goToMode = (next: Mode) => {
    resetFeedback();
    // Only sign-in takes a username; the other forms need a real email.
    if ((next === 'signUp' || next === 'forgotPassword' || next === 'emailCode') && !email.includes('@')) setEmail('');
    setResetStep('request');
    setResetCode('');
    setNewPassword('');
    setMode(next);
    if (next === 'signUp') void countGuest('signup_opened');
  };

  const bottom = Math.max(insets.bottom, spacing.md) + spacing.md;

  if (mode === 'welcome') {
    return (
      <View style={styles.navy}>
        <StatusBar style="light" />
        <WelcomePhotos onChange={onPhotoChange} />
        <ScrollView
          bounces={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.welcome, sides, { paddingTop: insets.top + spacing.xl, paddingBottom: bottom }]}
        >
          <View style={styles.heroLogoBadge}>
            <Image source={require('../../assets/logo.png')} style={styles.heroLogo} resizeMode="contain" />
          </View>
          <View style={styles.welcomeBottom}>
            <Text style={styles.heroTitle} maxFontSizeMultiplier={1.3}>وين رحلتك الجاية؟</Text>
            <Text style={styles.heroSubtitle}>خطط مع شلتك، وخل سند يضبط لك السفرة.</Text>
            {photo.count > 1 ? (
              <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {Array.from({ length: photo.count }, (_, i) => (
                  <View key={i} style={[styles.dot, i === photo.index && styles.dotOn]} />
                ))}
              </View>
            ) : null}
            <TouchableOpacity
              style={[styles.wide, styles.wideFilled, styles.firstButton]}
              activeOpacity={0.85}
              accessibilityRole="button"
              onPress={() => goToMode('entry')}
            >
              <Text style={styles.wideTextLight}>ابدأ</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.wide, styles.wideOutline]} activeOpacity={0.85} accessibilityRole="button" onPress={openInvite}>
              <Ionicons name="mail-open-outline" size={iconSize.md} color="#fff" />
              <Text style={styles.wideTextLight}>عندي دعوة لرحلة</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.entryLink} activeOpacity={0.7} accessibilityRole="button" onPress={browseAsGuest}>
              <Text style={styles.entryLinkText}>تصفّح كضيف</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  if (mode === 'entry') {
    const cards = Math.min(height * 0.42, 370);
    return (
      <View style={styles.navy}>
        <StatusBar style="light" />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.entry, sides, { paddingTop: Math.max(cards - 90, insets.top + HEADER_BUTTON_SIZE + spacing.xl), paddingBottom: bottom }]}
          >
            <BoardingCards height={cards} fadeTo={NAVY} />
            <Text style={[styles.heroTitle, styles.entryTitle]} maxFontSizeMultiplier={1.15}>جواز سفرك يبدأ من هنا</Text>
            {joiningTitle ? (
              <View style={styles.joining}>
                <Ionicons name="airplane" size={iconSize.md} color="#fff" />
                <Text style={styles.joiningText}>بتنضم لرحلة «{joiningTitle}» أول ما تسجّل</Text>
              </View>
            ) : null}
            {error ? <Text style={styles.heroError}>{error}</Text> : null}

            {Platform.OS === 'ios' && appleAvailable ? (
              <TouchableOpacity
                style={[styles.wide, styles.wideWhite]}
                activeOpacity={0.8}
                accessibilityRole="button"
                onPress={handleAppleSignIn}
                disabled={appleLoading}
              >
                {appleLoading ? (
                  <ActivityIndicator color="#000" />
                ) : (
                  <>
                    <Ionicons name="logo-apple" size={iconSize.md} color="#000" />
                    <Text style={styles.wideTextDark}>المتابعة بحساب Apple</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.wide, styles.wideWhite]}
              activeOpacity={0.8}
              accessibilityRole="button"
              onPress={handleGoogleSignIn}
              disabled={googleLoading}
            >
              {googleLoading ? (
                <ActivityIndicator color="#000" />
              ) : (
                <>
                  <GoogleMark size={iconSize.md} />
                  <Text style={styles.wideTextDark}>المتابعة بحساب Google</Text>
                </>
              )}
            </TouchableOpacity>

            <View style={styles.entryDivider}>
              <View style={styles.entryLine} />
              <Text style={styles.entryOr}>أو</Text>
              <View style={styles.entryLine} />
            </View>

            {startAtEntry ? (
              <TouchableOpacity
                style={[styles.wide, styles.wideFilled]}
                activeOpacity={0.85}
                accessibilityRole="button"
                onPress={() => goToMode('signUp')}
              >
                <Ionicons name="mail-outline" size={iconSize.md} color="#fff" />
                <Text style={styles.wideTextLight}>أنشئ حساب بإيميلك</Text>
              </TouchableOpacity>
            ) : (
              <>
            <TextInput
              style={styles.entryInput}
              placeholder="اسم المستخدم أو البريد"
              placeholderTextColor="rgba(255,255,255,0.7)"
              accessibilityLabel="اسم المستخدم أو البريد"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="username"
              returnKeyType="next"
              onSubmitEditing={() => goToMode('signIn')}
              textAlign="right"
            />
            <TouchableOpacity
              style={[styles.wide, styles.wideFilled]}
              activeOpacity={0.85}
              accessibilityRole="button"
              onPress={() => goToMode('signIn')}
            >
              <Text style={styles.wideTextLight}>متابعة</Text>
            </TouchableOpacity>
              </>
            )}
            {EMAIL_CODE_SIGN_IN ? (
              <TouchableOpacity
                style={[styles.wide, styles.wideOutline]}
                activeOpacity={0.85}
                accessibilityRole="button"
                onPress={() => goToMode('emailCode')}
              >
                <Ionicons name="mail-outline" size={iconSize.md} color="#fff" />
                <Text style={styles.wideTextLight}>ادخل برمز على إيميلك</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.entryLink} activeOpacity={0.7} accessibilityRole="button" onPress={() => goToMode(startAtEntry ? 'signIn' : 'signUp')}>
              <Text style={styles.entryLinkText}>{startAtEntry ? 'عندك حساب؟ سجّل دخولك' : 'ما عندك حساب؟ أنشئ واحد'}</Text>
            </TouchableOpacity>
            <LegalConsent style={styles.heroLegal} linkStyle={styles.heroLegalLink} />
          </ScrollView>
        </KeyboardAvoidingView>
        <BackButton
          variant="overlay"
          icon="close"
          onPress={() => goToMode('welcome')}
          style={[styles.entryClose, { top: insets.top + spacing.sm, right: insets.right + spacing.lg }]}
        />
      </View>
    );
  }

  if (mode === 'forgotPassword') {
    return (
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <View style={styles.badge}>
              <Ionicons name="key-outline" size={iconSize.xl} color={colors.primaryInk} />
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
                    placeholder={PASSWORD_HINT}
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
                      size={iconSize.md}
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
                  (resetStep === 'request' ? email.trim().length < 4 : resetCode.trim().length < 4 || newPassword.length < MIN_PASSWORD)) &&
                  styles.submitDisabled,
              ]}
              activeOpacity={0.85}
              disabled={
                loading ||
                (resetStep === 'request' ? email.trim().length < 4 : resetCode.trim().length < 4 || newPassword.length < MIN_PASSWORD)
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

  if (mode === 'emailCode') {
    return (
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <BackButton style={styles.backButton} onPress={() => goToMode('entry')} />
            <EmailCodeSignIn initialEmail={email} />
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
        <ScrollView ref={formRef} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <BackButton style={styles.backButton} onPress={() => goToMode('entry')} />
          <View style={styles.logoBadge}>
            <Image source={require('../../assets/logo.png')} style={styles.logo} resizeMode="contain" />
          </View>
          <Text style={styles.title}>يلا نسافر</Text>
          <Text style={styles.subtitle}>
            {joiningTitle
              ? `بتنضم لرحلة «${joiningTitle}» أول ما ${mode === 'signIn' ? 'تدخل' : 'تسجّل'}`
              : mode === 'signIn'
                ? 'سجّل دخولك عشان تكمل من وين وقفت'
                : 'أنشئ حسابك وابدأ رحلتك'}
          </Text>

          {mode === 'signUp' ? (
            <>
              <Text style={styles.label}>الاسم</Text>
              <TextInput
                style={[styles.input, reserved && styles.inputWrong]}
                placeholder="عبدالله"
                placeholderTextColor={colors.textFaint}
                value={name}
                onChangeText={(v) => {
                  setName(v);
                  setReserved(false);
                }}
                autoComplete="name"
                textAlign="right"
              />
              {reserved ? <Text style={styles.fieldError}>{RESERVED_NAME_MESSAGE}</Text> : null}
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
              placeholder={mode === 'signIn' ? 'كلمة المرور' : PASSWORD_HINT}
              // The name was typed on the page before.
              autoFocus={mode === 'signIn' && email.trim().length > 0}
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
                size={iconSize.md}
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
          {mode === 'signUp' ? <LegalConsent style={styles.legal} linkStyle={styles.legalLink} /> : null}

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

          <TouchableOpacity style={styles.guestButton} activeOpacity={0.7} onPress={browseAsGuest}>
            <Ionicons name="eye-outline" size={iconSize.sm} color={colors.textMuted} />
            <Text style={styles.guestButtonText}>المتابعة كضيف بدون تسجيل</Text>
          </TouchableOpacity>
          <Text style={styles.guestHint}>
            تقدر تتصفح الوجهات والأماكن، بس ميزات مثل الأصدقاء والمحفوظات تحتاج حساب
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  body: { width: '100%', maxWidth: maxWidth.page, alignSelf: 'center', padding: spacing.xl, paddingTop: spacing.xxl * 1.5 },
  backButton: { position: 'absolute', top: spacing.lg, right: spacing.lg, zIndex: 1 },
  // The first two pages look the same in both modes.
  navy: { flex: 1, backgroundColor: NAVY },
  welcome: { flexGrow: 1, justifyContent: 'space-between', gap: spacing.xxl },
  welcomeBottom: { gap: spacing.sm },
  heroLogoBadge: {
    alignSelf: 'flex-end',
    width: 56,
    height: 56,
    borderRadius: radius.card,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroLogo: { width: '72%', height: '72%' },
  heroTitle: { color: '#fff', fontSize: 34, fontWeight: '700', lineHeight: 50, textAlign: 'right' },
  heroSubtitle: { color: '#fff', fontSize: fontSize.title, lineHeight: 27, textAlign: 'right' },
  dots: { flexDirection: 'row-reverse', gap: spacing.xs, marginTop: spacing.sm },
  dot: { width: 7, height: 7, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.5)' },
  dotOn: { width: 22, backgroundColor: '#fff' },
  heroError: { color: '#fff', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radius.md, overflow: 'hidden', padding: spacing.md, fontSize: fontSize.body, textAlign: 'right' },
  wide: {
    minHeight: 52,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.button,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  wideFilled: { backgroundColor: light.primary },
  wideOutline: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)' },
  wideWhite: { backgroundColor: '#fff' },
  wideTextLight: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  wideTextDark: { color: '#000', fontSize: fontSize.subtitle, fontWeight: '600', textAlign: 'center' },
  firstButton: { marginTop: spacing.lg },
  entry: { flexGrow: 1, gap: spacing.md },
  entryTitle: { width: 250, alignSelf: 'flex-end', marginBottom: spacing.sm },
  joining: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  joiningText: { flex: 1, color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  entryClose: { position: 'absolute' },
  entryDivider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  entryLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.3)' },
  entryOr: { color: '#fff', fontSize: fontSize.body },
  entryInput: {
    minHeight: 52,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: spacing.lg,
    color: '#fff',
    fontSize: fontSize.subtitle,
    textAlign: 'right',
  },
  entryLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  entryLinkText: { color: '#fff', fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  heroLegal: { color: 'rgba(255,255,255,0.85)' },
  heroLegalLink: { color: '#fff' },
  legal: { color: colors.textMuted, marginTop: spacing.md },
  legalLink: { color: colors.primaryInk },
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
  inputWrong: { borderWidth: 2, borderColor: colors.red },
  fieldError: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.xs },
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
  error: { color: colors.redDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.sm },
  info: { color: colors.successDark, fontSize: fontSize.base, textAlign: 'right', marginTop: spacing.sm },
  forgotLink: { alignItems: 'flex-end', marginTop: spacing.sm },
  forgotLinkText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '600' },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
  switchModeButton: { alignItems: 'center', marginTop: spacing.lg, paddingVertical: spacing.sm },
  switchModeText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '600' },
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
    borderRadius: radius.button,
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
