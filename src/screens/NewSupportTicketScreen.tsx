import React, { useMemo, useState } from 'react';
import { SafeAreaView, View, StyleSheet, ScrollView, TextInput, TouchableOpacity, Platform, KeyboardAvoidingView } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import Constants from 'expo-constants';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { insertOnce } from '../lib/insertOnce';
import { supabase } from '../lib/supabase';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type TicketType = 'bug' | 'account' | 'content' | 'suggestion' | 'other';

const TYPES: { value: TicketType; label: string }[] = [
  { value: 'bug', label: 'خلل تقني' },
  { value: 'account', label: 'حساب' },
  { value: 'content', label: 'محتوى' },
  { value: 'suggestion', label: 'اقتراح' },
  { value: 'other', label: 'غير ذلك' },
];

export default function NewSupportTicketScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const [subject, setSubject] = useState('');
  const [type, setType] = useState<TicketType>('other');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A ticket that opened without its message: sending again goes to it.
  const [openedId, setOpenedId] = useState<string | null>(null);

  const submit = async () => {
    if (!session?.user.id || !subject.trim() || !message.trim()) return;
    setSaving(true);
    setError(null);
    const about = { subject: subject.trim(), type };
    const { data: ticket, error: ticketError } = await (openedId
      ? supabase.from('support_tickets').update(about).eq('id', openedId).select('id').single()
      : insertOnce(
          'support_tickets',
          {
            ...about,
            user_id: session.user.id,
            app_version: Constants.expoConfig?.version ?? null,
            device: Platform.OS,
          },
          'id'
        ));
    if (ticketError || !ticket) {
      setSaving(false);
      setError(ticketError?.code === 'P0001' ? ticketError.message : 'ما انرسلت. تأكد من اتصالك وحاول مرة ثانية.');
      return;
    }
    setOpenedId(ticket.id);
    const { error: messageError } = await insertOnce(
      'support_messages',
      { ticket_id: ticket.id, author_id: session.user.id, from_admin: false, text: message.trim() },
      'id'
    );
    setSaving(false);
    if (messageError) {
      setError(messageError.code === 'P0001' ? messageError.message : 'رسالتك ما وصلت. تأكد من اتصالك واضغط «إرسال» مرة ثانية.');
      return;
    }
    navigation.replace('SupportTicket', { ticketId: ticket.id });
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>تذكرة جديدة</Text>
        <HeaderSpacer />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <Text style={styles.label}>النوع</Text>
        <View style={styles.typeRow}>
          {TYPES.map((t) => (
            <TouchableOpacity
              key={t.value}
              onPress={() => setType(t.value)}
              style={[styles.typeChip, type === t.value && styles.typeChipActive]}
              activeOpacity={0.85}
            >
              <Text style={[styles.typeChipText, type === t.value && styles.typeChipTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>العنوان</Text>
        <TextInput
          value={subject}
          onChangeText={setSubject}
          placeholder="وصف قصير للمشكلة أو الاقتراح"
          placeholderTextColor={colors.textFaint}
          style={styles.input}
        />

        <Text style={styles.label}>التفاصيل</Text>
        <TextInput
          value={message}
          onChangeText={setMessage}
          placeholder="اشرح لنا وش صار بالتفصيل..."
          placeholderTextColor={colors.textFaint}
          multiline
          numberOfLines={6}
          style={[styles.input, styles.textarea]}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TouchableOpacity
          style={[styles.submitBtn, (!subject.trim() || !message.trim() || saving) && styles.submitBtnDisabled]}
          activeOpacity={0.85}
          disabled={!subject.trim() || !message.trim() || saving}
          onPress={submit}
        >
          <Text style={styles.submitBtnText}>{saving ? 'جاري الإرسال...' : 'إرسال'}</Text>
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
  label: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '700', marginBottom: spacing.sm, marginTop: spacing.md, textAlign: 'right' },
  typeRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  typeChip: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.button, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border, },
  typeChipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  typeChipText: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700' },
  typeChipTextActive: { color: colors.primaryInk },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: fontSize.bodyLg,
    color: colors.text,
    textAlign: 'right',
  },
  textarea: { height: 130, textAlignVertical: 'top', paddingTop: spacing.md },
  error: { color: colors.redDark, fontSize: fontSize.body, marginTop: spacing.sm, textAlign: 'right' },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.xl,
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitBtnText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
