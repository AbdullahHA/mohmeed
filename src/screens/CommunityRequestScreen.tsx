import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import StatusPill from '../components/StatusPill';
import IconTile from '../components/IconTile';
import RtlScrollRow from '../components/RtlScrollRow';
import { EMOJI_ICONS } from '../theme/glyphs';
import { Alert } from '../lib/alert';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const STATUS_LABEL = { pending: 'قيد المراجعة', approved: 'تم القبول', rejected: 'مرفوض' } as const;
const STATUS_TONE = { pending: 'waiting', approved: 'done', rejected: 'refused' } as const;

export default function CommunityRequestScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { communityRequests, loadCommunityRequests, submitCommunityRequest } = useAppState();
  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [emoji, setEmoji] = useState('🧭');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Someone may have answered it since the app opened.
  useEffect(() => {
    void loadCommunityRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ready = name.trim().length >= 2 && !!tagline.trim() && !!reason.trim();
  const hasPending = communityRequests.some((r) => r.status === 'pending');
  useUnsavedChanges(!hasPending && !!(name.trim() || tagline.trim() || reason.trim()), 'طلبك ما انرسل للحين، ولو طلعت بيروح اللي كتبته.');

  const handleSubmit = async () => {
    if (!ready || submitting) return;
    setSubmitting(true);
    const { error } = await submitCommunityRequest({ name, tagline, emoji, reason });
    setSubmitting(false);
    if (error) {
      Alert.alert('ما انرسل طلبك', error);
      return;
    }
    setName('');
    setTagline('');
    setEmoji('🧭');
    setReason('');
    Alert.alert('تم إرسال الطلب', 'راح نراجع طلبك ونرد عليك قريبًا');
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>اطلب إنشاء مجتمع</Text>
        <HeaderSpacer />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <Text style={styles.intro}>
          يراجع فريق «يلا نسافر» طلبك. إذا تمت الموافقة، راح تصير مشرف المجتمع الجديد.
        </Text>

        {communityRequests.length > 0 ? (
          <View style={styles.requestsList}>
            {communityRequests.map((r) => {
              const opensAs = r.status === 'approved' ? r.communityId : null;
              return (
                <TouchableOpacity
                  key={r.id}
                  style={styles.requestRow}
                  activeOpacity={0.8}
                  disabled={!opensAs}
                  accessibilityRole={opensAs ? 'button' : undefined}
                  onPress={() => opensAs && navigation.navigate('CommunityChat', { communityId: opensAs })}
                >
                  <IconTile emoji={r.emoji} size={40} />
                  <Text style={styles.requestName} numberOfLines={1}>{r.name}</Text>
                  <StatusPill tone={STATUS_TONE[r.status]} label={STATUS_LABEL[r.status]} />
                  {opensAs ? <Ionicons name="chevron-back" size={iconSize.sm} color={colors.textMuted} /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        {hasPending ? (
          <View style={styles.pendingNotice}>
            <Text style={styles.pendingNoticeText}>طلبك وصلنا ونراجعه الحين. بعد ما نرد عليك تقدر ترسل طلب ثاني.</Text>
          </View>
        ) : (
          <>
            <Field label="اسم المجتمع">
              <TextInput style={styles.input} accessibilityLabel="اسم المجتمع" placeholder="مثل: محبين الدرعية" placeholderTextColor={colors.textFaint} value={name} onChangeText={setName} textAlign="right" maxLength={60} />
            </Field>
            <Field label="وصف قصير">
              <TextInput style={styles.input} accessibilityLabel="وصف قصير" placeholder="مثل: جلسات ومطاعم وفعاليات الدرعية" placeholderTextColor={colors.textFaint} value={tagline} onChangeText={setTagline} textAlign="right" maxLength={120} />
            </Field>
            <Field label="الأيقونة">
              <RtlScrollRow contentContainerStyle={styles.iconRow} keyboardShouldPersistTaps="handled">
                {EMOJI_ICONS.map((icon) => (
                  <TouchableOpacity
                    key={icon.emoji}
                    activeOpacity={0.8}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: emoji === icon.emoji }}
                    accessibilityLabel={icon.label}
                    onPress={() => setEmoji(icon.emoji)}
                  >
                    <IconTile emoji={icon.emoji} size={48} active={emoji === icon.emoji} />
                  </TouchableOpacity>
                ))}
              </RtlScrollRow>
            </Field>
            <Field label="ليش تبي تنشئ هذا المجتمع؟">
              <TextInput
                style={[styles.input, styles.multiline]}
                accessibilityLabel="ليش تبي تنشئ هذا المجتمع؟"
                value={reason}
                onChangeText={setReason}
                textAlign="right"
                multiline
                maxLength={500}
              />
            </Field>

            {ready ? null : <Text style={styles.needed}>اكتب الاسم والوصف والسبب عشان ترسل الطلب.</Text>}
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.submitButton, !ready && styles.submitDisabled]}
              disabled={!ready || submitting}
              onPress={handleSubmit}
              activeOpacity={0.85}
            >
              {submitting ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.submitText}>إرسال الطلب</Text>}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: spacing.lg }}>
      <Text style={{ color: colors.text, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right', marginBottom: spacing.xs }}>{label}</Text>
      {children}
    </View>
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
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  body: { padding: spacing.lg, paddingBottom: spacing.xxl },
  intro: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', lineHeight: 18, marginBottom: spacing.lg },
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
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  submitButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  needed: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', lineHeight: 20 },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  iconRow: { flexDirection: 'row-reverse', gap: spacing.sm },
  requestsList: { marginBottom: spacing.lg, gap: spacing.sm },
  requestRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  requestName: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  pendingNotice: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  pendingNoticeText: { color: colors.accentDark, fontSize: fontSize.base, textAlign: 'right', lineHeight: 18 },
});
