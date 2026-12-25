import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { useGuideChat } from '../hooks/useGuideChat';
import { duration } from '../lib/arabicCount';
import { supabase } from '../lib/supabase';
import { formatTripMonth } from '../lib/tripDates';
import { westernDigits } from '../lib/parseNumber';
import type { TourGuideRow } from '../lib/tourGuides';

/** What a guide offers, at the top of their profile: the city, the price and how
 * fast they answer, with the button right under it. */
export function GuideOffer({ guide, name, mine }: { guide: TourGuideRow; name: string; mine?: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { cityOf } = useContent();
  const { starting, openGuideChat } = useGuideChat();
  const [replyMinutes, setReplyMinutes] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setReplyMinutes(null);
    supabase.rpc('guide_facts', { _guide_id: guide.id }).then(({ data }) => {
      if (active) setReplyMinutes(data?.[0]?.reply_minutes ?? null);
    });
    return () => {
      active = false;
    };
  }, [guide.id]);

  const price = westernDigits(guide.price_label.trim());
  const facts = [
    { value: cityOf(guide.destination_id)?.name, label: 'المدينة' },
    { value: /^[\d.,]+$/.test(price) ? `${price} ريال` : price, label: 'السعر' },
    replyMinutes !== null
      ? { value: `خلال ${duration(replyMinutes)}`, label: 'يرد غالبًا' }
      : { value: guide.rating_count > 0 ? `${guide.rating_avg.toFixed(1)} من 5` : '', label: 'التقييم' },
  ].filter((fact) => fact.value);
  const chips = [...guide.languages, ...guide.specialties];

  return (
    <View style={styles.offer}>
      <View style={styles.facts}>
        {facts.map((fact, i) => (
          <View key={fact.label} style={[styles.fact, i > 0 && styles.factLine]}>
            <Text style={styles.value}>{fact.value}</Text>
            <Text style={styles.label}>{fact.label}</Text>
          </View>
        ))}
      </View>
      {mine ? null : (
        <>
          <TouchableOpacity
            style={styles.chat}
            activeOpacity={0.85}
            accessibilityRole="button"
            disabled={starting}
            onPress={() => openGuideChat(guide)}
          >
            {starting ? (
              <ActivityIndicator color={colors.textOnPrimary} />
            ) : (
              <>
                <Ionicons name="chatbubble-ellipses-outline" size={iconSize.md} color={colors.textOnPrimary} />
                <Text style={styles.chatText}>راسل {name}</Text>
              </>
            )}
          </TouchableOpacity>
          <Text style={styles.note}>الاتفاق والدفع بينكم، خارج التطبيق</Text>
        </>
      )}
      {chips.length > 0 ? (
        <View style={styles.chips}>
          {chips.map((chip) => (
            <View key={chip} style={styles.chip}>
              <Text style={styles.chipText}>{chip}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

type Review = { id: string; rating: number; comment: string; created_at: string; first_name: string };

/** What the people who went with a guide said, with who and when. */
export function GuideReviews({ guide }: { guide: TourGuideRow }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [failed, setFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    supabase.rpc('guide_review_list', { _guide_id: guide.id }).then(({ data, error }) => {
      if (!active) return;
      if (error) setFailed(true);
      else setReviews((data ?? []) as Review[]);
    });
    return () => {
      active = false;
    };
  }, [guide.id, retryTick]);

  if (reviews.length === 0 && !failed) return null;
  const monthOf = (iso: string) => {
    const year = iso.slice(0, 4);
    return `${formatTripMonth(iso.slice(0, 10))}${year === String(new Date().getFullYear()) ? '' : ` ${year}`}`;
  };
  return (
    <View style={styles.reviews}>
      <Text style={styles.title}>
        رأي اللي جربوا{guide.rating_count > 0 ? ` (${guide.rating_count.toLocaleString('en-US')})` : ''}
      </Text>
      {failed ? (
        <TouchableOpacity style={styles.more} activeOpacity={0.7} accessibilityRole="button" onPress={() => setRetryTick((t) => t + 1)}>
          <Text style={styles.moreText}>ما قدرنا نحمّلها. حاول مرة ثانية</Text>
        </TouchableOpacity>
      ) : null}
      {(all ? reviews : reviews.slice(0, 3)).map((review) => (
        <View key={review.id} style={styles.review}>
          <View style={styles.reviewTop}>
            <Text style={styles.reviewer}>{review.first_name}</Text>
            <View style={styles.stars} accessible accessibilityLabel={`${review.rating} من 5`}>
              {Array.from({ length: review.rating }, (_, i) => (
                <Ionicons key={i} name="star" size={iconSize.xs} color={colors.accent} />
              ))}
            </View>
            <Text style={styles.month}>{monthOf(review.created_at)}</Text>
          </View>
          {review.comment ? <Text style={styles.comment}>{review.comment}</Text> : null}
        </View>
      ))}
      {!all && reviews.length > 3 ? (
        <TouchableOpacity style={styles.more} activeOpacity={0.7} accessibilityRole="button" onPress={() => setAll(true)}>
          <Text style={styles.moreText}>شوف الباقي</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  offer: { marginTop: spacing.md, gap: spacing.sm },
  facts: {
    flexDirection: 'row-reverse',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
  },
  fact: { flex: 1, alignItems: 'center', gap: 2, paddingHorizontal: spacing.xs },
  factLine: { borderRightWidth: 1, borderRightColor: colors.border },
  value: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  label: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center' },
  chat: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 50,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
  },
  chatText: { flexShrink: 1, color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  note: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'center' },
  chips: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm },
  chip: { backgroundColor: colors.surfaceAlt, borderRadius: radius.tag, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  chipText: { color: colors.text, fontSize: fontSize.small, fontWeight: '600' },
  reviews: { paddingHorizontal: spacing.lg, marginTop: spacing.xl, gap: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  review: {
    gap: spacing.xs,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  reviewTop: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  reviewer: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  stars: { flexDirection: 'row-reverse', gap: 1 },
  month: { color: colors.textMuted, fontSize: fontSize.small },
  comment: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  more: { minHeight: 44, justifyContent: 'center' },
  moreText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
});
