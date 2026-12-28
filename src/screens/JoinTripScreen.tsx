import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  Image,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  type TextInputInstance,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { extractJoinCode, forgetJoiningTrip, readJoiningTrip, storeJoiningTrip, storePendingJoinCode } from '../lib/pendingDeepLink';
import { NEUTRAL_COVER } from '../lib/tripDestination';
import { formatTripDateRange } from '../lib/tripDates';
import { countGuest, logEvent } from '../lib/analytics';
import type { RootStackParamList } from '../navigation/types';
import type { TripPreview } from '../types';
import { shortName } from '../lib/tripPeople';
import { countOf, MEMBERS, PEOPLE, PLACES } from '../lib/arabicCount';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'JoinTrip'>;

const CODE_LENGTH = 8;

/** نورة بانتظارك · نورة وفهد بانتظارك · نورة، فهد، و3 أشخاص بانتظارك */
function waitingFor({ memberNames, memberCount, alreadyMember }: TripPreview): string {
  const names = memberNames.map(shortName);
  const more = Math.max(memberCount, names.length) - 2;
  if (names.length === 0) return '';
  if (alreadyMember) return names.join('، ');
  if (names.length === 1) return `${names[0]} بانتظارك`;
  if (names.length === 2 && more <= 0) return `${names[0]} و${names[1]} بانتظارك`;
  return `${names[0]}، ${names[1]}، و${more === 1 && names[2] ? names[2] : countOf(more, PEOPLE)} بانتظارك`;
}

export default function JoinTripScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { joinTripByCode, previewTripByCode } = useAppState();
  const { session, profile } = useAuth();
  const { requireAccount } = useRequireAccount();

  const initialCode = (route.params?.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
  const [digits, setDigits] = useState<string[]>(() => {
    const padded = Array(CODE_LENGTH).fill('');
    for (let i = 0; i < initialCode.length; i++) padded[i] = initialCode[i];
    return padded;
  });
  const [error, setError] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [preview, setPreview] = useState<TripPreview | null>(null);
  const [looking, setLooking] = useState(false);
  const [joining, setJoining] = useState(false);
  // Pressed «انضم» as a guest, and is back with an account.
  const [resuming, setResuming] = useState(false);
  const boxRefs = useRef<Array<TextInputInstance | null>>([]);

  const code = digits.join('');

  const lookUp = async (fullCode: string) => {
    setLooking(true);
    setError('');
    setCanRetry(false);
    setPreview(null);
    const { preview: found, error: lookupError, canRetry: again } = await previewTripByCode(fullCode);
    setLooking(false);
    if (lookupError || !found) {
      setError(lookupError ?? 'ما لقينا رحلة بهذا الرمز');
      setCanRetry(!!again);
      return;
    }
    setPreview(found);
  };

  useEffect(() => {
    if (initialCode.length === CODE_LENGTH) {
      logEvent('trip_invite_link_opened');
      void countGuest('invite_opened');
      lookUp(initialCode);
    }
    readJoiningTrip().then((pressed) => {
      if (!pressed) return;
      forgetJoiningTrip().catch(() => {});
      if (session && pressed.code === initialCode) setResuming(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!resuming) return;
    if (profile && preview) {
      setResuming(false);
      handleJoin();
      return;
    }
    // The account or the trip didn't load: the button is there to press.
    const timer = setTimeout(() => setResuming(false), 12000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resuming, profile, preview]);

  const handleChangeDigit = (index: number, raw: string) => {
    // Anything longer than the old character plus a new one was pasted: the
    // code alone, or the whole invite message it came in.
    if (raw.trim().length > 2) {
      // The box's own character stays before or after what was pasted.
      const old = digits[index];
      const added =
        old && raw.toUpperCase().startsWith(old) && raw.trim().length !== CODE_LENGTH
          ? raw.slice(1)
          : old && raw.toUpperCase().endsWith(old) && raw.trim().length !== CODE_LENGTH
            ? raw.slice(0, -1)
            : raw;
      const pasted = extractJoinCode(raw) ?? added.match(/[A-Za-z0-9]{8,}/)?.[0] ?? added.replace(/[^A-Za-z0-9]/g, '');
      const chars = pasted.toUpperCase().slice(0, CODE_LENGTH).split('');
      if (chars.length === 0) return;
      setDigits([...chars, ...Array(CODE_LENGTH - chars.length).fill('')]);
      setPreview(null);
      setError('');
      boxRefs.current[Math.min(chars.length, CODE_LENGTH - 1)]?.focus();
      if (chars.length === CODE_LENGTH) lookUp(chars.join(''));
      return;
    }
    const value = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-1);
    const next = [...digits];
    next[index] = value;
    setDigits(next);
    setPreview(null);
    setError('');
    if (value && index < CODE_LENGTH - 1) {
      boxRefs.current[index + 1]?.focus();
    }
    const joined = next.join('');
    if (joined.length === CODE_LENGTH) {
      lookUp(joined);
    }
  };

  const handleKeyPress = (index: number, key: string) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      boxRefs.current[index - 1]?.focus();
    }
  };

  const handleJoin = async () => {
    if (!preview || joining) return;
    if (preview.alreadyMember) {
      navigation.replace('TripDetail', { tripId: preview.tripId });
      return;
    }
    if (!session) {
      // Keep the code, so signing in comes back to this trip.
      void countGuest('join_pressed');
      requireAccount('joinTrip', () => {}, async () => {
        await storePendingJoinCode(code);
        await storeJoiningTrip({ code, title: preview.title });
      });
      return;
    }
    setJoining(true);
    const { tripId, error: joinError } = await joinTripByCode(code);
    setJoining(false);
    if (joinError || !tripId) {
      setError(joinError ?? 'ما قدرنا نضمك للرحلة، جرّب مرة ثانية');
      return;
    }
    navigation.replace('TripDetail', { tripId });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الانضمام لرحلة</Text>
        <HeaderSpacer />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.body}>
          {looking ? (
            <View style={styles.lookingCard}>
              <ActivityIndicator color={colors.primaryInk} />
            </View>
          ) : preview ? (
            <View style={styles.previewCard}>
              <Text style={styles.previewInvite}>
                وصلتك دعوة رحلة من <Text style={styles.previewInviteName}>{preview.ownerName}</Text>
              </Text>
              <Image
                source={preview.coverImageUrl ? { uri: preview.coverImageUrl } : NEUTRAL_COVER}
                style={styles.previewImage}
              />
              <View style={styles.previewInfo}>
                <Text style={styles.previewTitle}>{preview.title}</Text>
                <View style={styles.previewMetaRow}>
                  {preview.startDate !== '—' ? (
                    <View style={styles.previewMetaChip}>
                      <Ionicons name="calendar-outline" size={iconSize.xs} color={colors.textMuted} />
                      <Text style={styles.previewMetaText}>
                        {formatTripDateRange(preview.startDate, preview.endDate)}
                      </Text>
                    </View>
                  ) : null}
                  {preview.memberCount > 0 ? (
                    <View style={styles.previewMetaChip}>
                      <Ionicons name="people-outline" size={iconSize.xs} color={colors.textMuted} />
                      <Text style={styles.previewMetaText}>{countOf(preview.memberCount, MEMBERS)}</Text>
                    </View>
                  ) : null}
                  {preview.itineraryCount > 0 ? (
                    <View style={styles.previewMetaChip}>
                      <Ionicons name="location-outline" size={iconSize.xs} color={colors.textMuted} />
                      <Text style={styles.previewMetaText}>{countOf(preview.itineraryCount, PLACES)} بالجدول</Text>
                    </View>
                  ) : null}
                </View>
                {preview.memberNames.length > 0 ? (
                  <Text style={styles.previewMembers}>{waitingFor(preview)}</Text>
                ) : null}
              </View>
            </View>
          ) : (
            <Text style={styles.label}>اكتب رمز الدعوة، أو الصق الرابط اللي وصلك</Text>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}
          {error && canRetry && code.length === CODE_LENGTH ? (
            <TouchableOpacity style={[styles.submitButton, styles.retry]} activeOpacity={0.85} accessibilityRole="button" onPress={() => lookUp(code)}>
              <Text style={styles.submitText}>حاول مرة ثانية</Text>
            </TouchableOpacity>
          ) : null}

          {!preview ? (
            <>
              <View style={styles.codeRow}>
                {digits.map((d, i) => (
                  <TextInput
                    key={i}
                    ref={(r) => {
                      boxRefs.current[i] = r;
                    }}
                    style={[styles.codeBox, d && styles.codeBoxFilled]}
                    value={d}
                    onChangeText={(t) => handleChangeDigit(i, t)}
                    onKeyPress={(e) => handleKeyPress(i, e.nativeEvent.key)}
                    autoCapitalize="characters"
                    textAlign="center"
                    selectTextOnFocus
                    autoFocus={i === 0}
                  />
                ))}
              </View>
              <Text style={styles.note}>الرمز 8 أحرف وأرقام، وتلقاه في رسالة الدعوة.</Text>
            </>
          ) : null}

          {preview ? (
            <>
              {preview.alreadyMember ? (
                <Text style={styles.note}>أنت عضو في هذي الرحلة بالفعل.</Text>
              ) : null}
              <TouchableOpacity style={styles.submitButton} activeOpacity={0.85} disabled={joining || resuming} onPress={handleJoin}>
                {joining || resuming ? (
                  <ActivityIndicator color={colors.textOnPrimary} />
                ) : (
                  <Text style={styles.submitText}>{preview.alreadyMember ? 'افتح الرحلة' : 'انضم للرحلة'}</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  setPreview(null);
                  setDigits(Array(CODE_LENGTH).fill(''));
                  setError('');
                  setTimeout(() => boxRefs.current[0]?.focus(), 50);
                }}
              >
                <Text style={styles.changeCodeText}>رمز ثاني</Text>
              </TouchableOpacity>
              <Text style={styles.note}>تقدر تطلع من الرحلة بأي وقت.</Text>
            </>
          ) : null}
        </View>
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
  body: { padding: spacing.lg },
  label: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600', textAlign: 'center', marginTop: spacing.lg, marginBottom: spacing.md },
  // The code is English letters and digits, so it fills from the left.
  codeRow: { flexDirection: 'row', gap: spacing.xs, justifyContent: 'center', alignSelf: 'stretch' },
  codeBox: {
    flex: 1,
    minWidth: 0,
    maxWidth: 38,
    padding: 0,
    height: 48,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    color: colors.text,
    fontSize: fontSize.title,
    fontWeight: '700',
  },
  codeBoxFilled: { borderColor: colors.primary },
  error: {
    color: colors.redDark,
    fontSize: fontSize.base,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  retry: { marginTop: spacing.md, marginBottom: spacing.xl },
  note: {
    color: colors.textFaint,
    fontSize: fontSize.base,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  lookingCard: { alignItems: 'center', paddingVertical: spacing.xl },
  previewCard: { marginBottom: spacing.sm },
  previewInvite: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'center', marginBottom: spacing.md },
  previewInviteName: { fontWeight: '700' },
  previewImage: { width: '100%', height: 140, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  previewInfo: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderTopWidth: 0,
    borderBottomLeftRadius: radius.md,
    borderBottomRightRadius: radius.md,
    padding: spacing.md,
    marginTop: -2,
  },
  previewTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  previewMetaRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  previewMetaChip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  previewMetaText: { color: colors.textMuted, fontSize: fontSize.base },
  previewMembers: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right', marginTop: spacing.sm },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  submitText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
  changeCodeText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '600', textAlign: 'center', marginTop: spacing.md },
});
