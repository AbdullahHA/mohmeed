import React, { useMemo, useState } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import Text from './Text';
import * as StoreReview from 'expo-store-review';
import { Ionicons } from '@expo/vector-icons';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { Alert } from '../lib/alert';
import type { Feedback } from '../types';

type Props = {
  feedback: Feedback | null;
  onSubmit: (feedback: Feedback) => Promise<{ error: string | null }>;
};

const POSITIVE_REASONS = ['سرعة تجاوب التطبيق', 'الأداء العام', 'تجربة المستخدم', 'المحتوى', 'التنقل بين الصفحات', 'أخرى'];
const NEGATIVE_REASONS = ['واجهت أخطاء', 'ينقصه ميزات أحتاجها', 'مربك للاستخدام', 'تعطّل عندي', 'غير جذاب بصريًا', 'أخرى'];

export default function FeedbackCard({ feedback, onSubmit }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [rating, setRating] = useState(feedback?.rating ?? 0);
  const [reasons, setReasons] = useState<string[]>(feedback?.reasons ?? []);
  const [note, setNote] = useState(feedback?.note ?? '');
  const [sending, setSending] = useState(false);
  const [submitted, setSubmitted] = useState(Boolean(feedback));

  const isPositive = rating >= 3;
  const reasonOptions = isPositive ? POSITIVE_REASONS : NEGATIVE_REASONS;

  const selectRating = (value: number) => {
    setRating(value);
    setReasons([]);
    setNote('');
    setSubmitted(false);
  };

  const toggleReason = (reason: string) => {
    setReasons((prev) => (prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]));
  };

  const handleSubmit = async () => {
    if (rating < 1 || sending) return;
    setSending(true);
    const { error } = await onSubmit({ rating: rating as Feedback['rating'], reasons, note: note.trim() });
    setSending(false);
    if (error) {
      Alert.alert('ما وصل تقييمك', error);
      return;
    }
    Alert.alert('شكرًا لك', 'وصل تقييمك لفريقنا.');
    setSubmitted(true);
    // A happy user telling us so, in the app, is exactly the moment Apple's
    // own guidance recommends asking for an App Store rating — the native
    // prompt throttles its own frequency, so no extra cooldown logic needed.
    if (rating >= 4) {
      StoreReview.isAvailableAsync().then((available) => {
        if (available) StoreReview.requestReview();
      });
    }
  };

  if (submitted) return null;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>قيّم تجربتك مع يلا نسافر</Text>

      <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map((value) => {
          const filled = value <= rating;
          return (
            <TouchableOpacity
              key={value}
              activeOpacity={0.7}
              onPress={() => selectRating(value)}
              hitSlop={6}
              accessibilityLabel={`تقييم ${value} من 5 نجوم`}
            >
              <Ionicons
                name={filled ? 'star' : 'star-outline'}
                size={iconSize.xl}
                color={filled ? colors.accent : colors.border}
              />
            </TouchableOpacity>
          );
        })}
      </View>

      {rating === 0 ? (
        <Text style={styles.subtitle}>يوصل لفريقنا ونحسّن التطبيق على أساسه</Text>
      ) : (
        <>
          {rating >= 4 ? <Text style={styles.subtitle}>أنت رائع! 🎉</Text> : null}
          <Text style={styles.question}>{isPositive ? 'ما الذي أعجبك أكثر؟' : 'ما الذي يمكن تحسينه؟'}</Text>
          <View style={styles.reasonsWrap}>
            {reasonOptions.map((reason) => {
              const selected = reasons.includes(reason);
              return (
                <TouchableOpacity
                  key={reason}
                  style={[styles.reasonChip, selected && styles.reasonChipSelected]}
                  activeOpacity={0.7}
                  onPress={() => toggleReason(reason)}
                >
                  <Text style={[styles.reasonText, selected && styles.reasonTextSelected]}>{reason}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            style={styles.noteInput}
            placeholder="اوصف أكثر (اختياري)..."
            placeholderTextColor={colors.textFaint}
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={1000}
            textAlign="right"
          />
          <TouchableOpacity style={styles.submitButton} activeOpacity={0.85} disabled={sending} onPress={handleSubmit}>
            <Text style={styles.submitText}>{sending ? 'جاري الإرسال...' : 'إرسال'}</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: spacing.lg,
  },
  title: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'center' },
  starsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.sm },
  subtitle: {
    color: colors.textFaint,
    fontSize: fontSize.base,
    textAlign: 'center',
  },
  question: {
    color: colors.text,
    fontSize: fontSize.body,
    fontWeight: '700',
    textAlign: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.md,
  },
  reasonsWrap: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: spacing.sm,
    width: '100%',
  },
  reasonChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  reasonChipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  reasonText: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '600' },
  reasonTextSelected: { color: colors.primaryInk },
  noteInput: {
    width: '100%',
    minHeight: 44,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    fontSize: fontSize.body,
    marginTop: spacing.lg,
  },
  submitButton: {
    width: '100%',
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  submitText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
