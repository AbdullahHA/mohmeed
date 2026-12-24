import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import LegalConsent from './LegalConsent';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { friendlyAuthError } from '../lib/authErrors';
import { codeDigits, EMAIL_CODE_LENGTH } from '../lib/emailCode';

const RESEND_SECONDS = 60;

/** Signing in without a password: an email, then the code sent to it. It says
 * the same thing whether or not the email has an account. */
export default function EmailCodeSignIn({ initialEmail = '' }: { initialEmail?: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { requestEmailCode, verifyEmailCode } = useAuth();
  const [email, setEmail] = useState(initialEmail);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const address = email.trim().toLowerCase();
  const canSend = /^\S+@\S+\.\S+$/.test(address);

  const send = async () => {
    if (loading || !canSend) return;
    setError(null);
    setLoading(true);
    const result = await requestEmailCode(address);
    setLoading(false);
    if (result.error) {
      setError(friendlyAuthError(result, 'ما قدرنا نرسل الرمز. تأكد من كتابة الإيميل وحاول مرة ثانية.'));
      return;
    }
    setCode('');
    setSentTo(address);
    setWait(RESEND_SECONDS);
  };

  const confirm = async () => {
    if (loading || !sentTo || code.length < EMAIL_CODE_LENGTH) return;
    setError(null);
    setLoading(true);
    const result = await verifyEmailCode(sentTo, code);
    setLoading(false);
    // Once it's right the session opens the app and this page goes away.
    if (result.error) setError(friendlyAuthError(result, 'الرمز غير صحيح أو انتهى وقته. تأكد منه، أو اطلب رمز جديد.'));
  };

  const ready = sentTo ? code.length === EMAIL_CODE_LENGTH : canSend;

  return (
    <View>
      <View style={styles.badge}>
        <Ionicons name="mail-outline" size={iconSize.xl} color={colors.primaryInk} />
      </View>
      <Text style={styles.title}>{sentTo ? 'أرسلنا لك رمز على إيميلك' : 'ادخل برمز على إيميلك'}</Text>
      <Text style={styles.subtitle}>
        {sentTo
          ? `افتح إيميلك ${sentTo} واكتب الرمز هنا. إذا ما لقيته، شوف البريد غير المرغوب فيه.`
          : 'اكتب إيميلك ونرسل لك رمز من 6 أرقام. ما تحتاج كلمة مرور.'}
      </Text>

      {sentTo ? (
        <View style={styles.codeRow}>
          {Array.from({ length: EMAIL_CODE_LENGTH }, (_, i) => (
            <View
              key={i}
              style={[styles.digitBox, i <= code.length && styles.digitBoxOn]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Text style={styles.digit} maxFontSizeMultiplier={1.3}>{code[i] ?? ''}</Text>
            </View>
          ))}
          <TextInput
            style={styles.codeInput}
            accessibilityLabel="الرمز، 6 أرقام"
            value={code}
            onChangeText={(text) => setCode(codeDigits(text))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            autoFocus
            caretHidden
          />
        </View>
      ) : (
        <TextInput
          style={styles.input}
          placeholder="name@example.com"
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="الإيميل"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          returnKeyType="send"
          onSubmitEditing={send}
          textAlign="right"
        />
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity
        style={[styles.button, (!ready || loading) && styles.buttonOff]}
        activeOpacity={0.85}
        accessibilityRole="button"
        disabled={!ready || loading}
        onPress={sentTo ? confirm : send}
      >
        {loading ? (
          <ActivityIndicator color={colors.textOnPrimary} />
        ) : (
          <Text style={styles.buttonText}>{sentTo ? 'تأكيد' : 'أرسل الرمز'}</Text>
        )}
      </TouchableOpacity>

      {sentTo ? (
        <>
          <TouchableOpacity style={styles.link} activeOpacity={0.7} accessibilityRole="button" disabled={wait > 0 || loading} onPress={send}>
            <Text style={[styles.linkText, wait > 0 && styles.linkTextOff]}>
              {wait > 0 ? `أرسل الرمز مرة ثانية بعد ${wait} ثانية` : 'أرسل الرمز مرة ثانية'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.link}
            activeOpacity={0.7}
            accessibilityRole="button"
            onPress={() => {
              setError(null);
              setSentTo(null);
            }}
          >
            <Text style={styles.linkText}>غيّر الإيميل</Text>
          </TouchableOpacity>
        </>
      ) : (
        <LegalConsent style={styles.legal} linkStyle={styles.legalLink} />
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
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
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center' },
  subtitle: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginTop: spacing.xs, marginBottom: spacing.xl },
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
  // Digits read left to right.
  codeRow: { flexDirection: 'row', gap: spacing.sm },
  digitBox: {
    flex: 1,
    minHeight: 56,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitBoxOn: { borderColor: colors.primary },
  digit: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  // One field over the boxes, so the phone can fill the whole code in at once.
  codeInput: { ...StyleSheet.absoluteFill, color: 'transparent', backgroundColor: 'transparent' },
  error: { color: colors.redDark, fontSize: fontSize.body, textAlign: 'right', marginTop: spacing.md },
  button: {
    minHeight: 52,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
  },
  buttonOff: { opacity: 0.5 },
  buttonText: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700' },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  linkText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  linkTextOff: { color: colors.textMuted, fontWeight: '400' },
  legal: { color: colors.textMuted, marginTop: spacing.md },
  legalLink: { color: colors.primaryInk },
});
