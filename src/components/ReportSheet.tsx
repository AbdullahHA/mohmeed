import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  View,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from './Text';
import { fontSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useSheetSides } from '../lib/columns';

const REASONS = ['محتوى غير مناسب', 'إزعاج أو سبام', 'تحرش', 'معلومات مضللة', 'أخرى'];

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Answers false when it didn't go out: what was written stays for another try. */
  onSubmit: (reason: string) => Promise<boolean>;
};

export default function ReportSheet({ visible, title, onClose, onSubmit }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sides = useSheetSides();
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);

  const close = () => {
    if (sending) return;
    setReason(null);
    setNote('');
    onClose();
  };

  const submit = async () => {
    if (!reason || sending) return;
    const full = note.trim() ? `${reason}: ${note.trim()}` : reason;
    setSending(true);
    const sent = await onSubmit(full);
    setSending(false);
    if (!sent) return;
    setReason(null);
    setNote('');
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={[styles.backdrop, sides]} onPress={close}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.title}>{title}</Text>
          <View style={styles.reasonsWrap}>
            {REASONS.map((r) => (
              <Pressable key={r} accessibilityRole="button" accessibilityState={{ selected: reason === r }} style={[styles.chip, reason === r && styles.chipActive]} onPress={() => setReason(r)}>
                <Text style={[styles.chipText, reason === r && styles.chipTextActive]}>{r}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={styles.noteInput}
            placeholder="تفاصيل إضافية (اختياري)"
            placeholderTextColor={colors.textFaint}
            value={note}
            onChangeText={setNote}
            textAlign="right"
            multiline
            maxLength={450}
          />
          <Pressable
            style={[styles.submitButton, (!reason || sending) && styles.submitDisabled]}
            accessibilityRole="button"
            disabled={!reason || sending}
            onPress={submit}
          >
            {sending ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitText}>إرسال البلاغ</Text>}
          </Pressable>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: maxWidth.sheet,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: spacing.xl,
  },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center', marginBottom: spacing.lg },
  reasonsWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', marginBottom: spacing.md },
  chip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: fontSize.base, fontWeight: '600' },
  chipTextActive: { color: colors.primaryInk },
  noteInput: {
    width: '100%',
    minHeight: 60,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: fontSize.body,
    textAlign: 'right',
    marginBottom: spacing.lg,
  },
  submitButton: {
    width: '100%',
    backgroundColor: colors.red,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: '#fff', fontSize: fontSize.bodyLg, fontWeight: '700' },
});
