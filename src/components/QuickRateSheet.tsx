import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  View,
  StyleSheet,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from './Text';
import { Ionicons } from '@expo/vector-icons';
import { fontSize, iconSize, maxWidth, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { QUICK_RATE_TAGS, type QuickRateTag } from '../types';
import { useSheetSides } from '../lib/columns';

type Props = {
  visible: boolean;
  placeName: string;
  /** What they wrote before, to start from. */
  mine?: { stars: number; tags: QuickRateTag[]; note: string | null } | null;
  onClose: () => void;
  onSubmit: (stars: number, tags: QuickRateTag[], note: string) => Promise<void>;
};

export default function QuickRateSheet({ visible, placeName, mine, onClose, onSubmit }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sides = useSheetSides();
  const [stars, setStars] = useState(0);
  const [tags, setTags] = useState<QuickRateTag[]>([]);
  const [note, setNote] = useState('');

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setStars(mine?.stars ?? 0);
    setTags(mine?.tags ?? []);
    setNote(mine?.note ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggleTag = (tag: QuickRateTag) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  const handleSubmit = async () => {
    setSaving(true);
    await onSubmit(stars, tags, note.trim());
    setSaving(false);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={[styles.backdrop, sides]} onPress={onClose}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.title}>كيف كانت تجربتك في {placeName}؟</Text>

          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} onPress={() => setStars(n)} hitSlop={6} accessibilityLabel={`تقييم ${n} من 5 نجوم`}>
                <Ionicons name={n <= stars ? 'star' : 'star-outline'} size={iconSize.xl} color={colors.accent} />
              </Pressable>
            ))}
          </View>

          <View style={styles.tagsRow}>
            {QUICK_RATE_TAGS.map((tag) => {
              const active = tags.includes(tag);
              return (
                <Pressable key={tag} style={[styles.chip, active && styles.chipActive]} onPress={() => toggleTag(tag)}>
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{tag}</Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            style={styles.noteInput}
            placeholder="ملاحظة قصيرة (اختياري)"
            placeholderTextColor={colors.textFaint}
            value={note}
            onChangeText={setNote}
            textAlign="right"
          />

          <Pressable style={[styles.submitButton, (stars === 0 || saving) && styles.submitDisabled]} disabled={stars === 0 || saving} onPress={handleSubmit}>
            <Text style={styles.submitText}>{mine ? 'احفظ التعديل' : 'تم'}</Text>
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
    alignItems: 'center',
  },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center', marginBottom: spacing.lg },
  starsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginBottom: spacing.lg },
  tagsRow: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', marginBottom: spacing.md },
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
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
