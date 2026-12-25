import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Text from './Text';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { countOf, REVIEWS } from '../lib/arabicCount';
import { supabase } from '../lib/supabase';
import { westernDigits } from '../lib/parseNumber';
import type { TourGuideRow } from '../lib/tourGuides';

type GuideReview = { id: string; rating: number; comment: string };

/** What a tour guide offers, shown inside their profile. */
export default function TourGuideDetails({ guide }: { guide: TourGuideRow }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { cityOf } = useContent();
  const [reviews, setReviews] = useState<GuideReview[]>([]);

  useEffect(() => {
    let active = true;
    supabase
      .from('guide_reviews')
      .select('id,rating,comment')
      .eq('guide_id', guide.id)
      .order('created_at', { ascending: false })
      .limit(3)
      .then(({ data }) => {
        if (active) setReviews((data ?? []) as GuideReview[]);
      });
    return () => {
      active = false;
    };
  }, [guide.id]);

  const price = westernDigits(guide.price_label.trim());
  const rows: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }[] = [
    { icon: 'location-outline', label: 'المدينة', value: cityOf(guide.destination_id)?.name ?? '' },
    { icon: 'language-outline', label: 'اللغات', value: guide.languages.join('، ') },
    { icon: 'ribbon-outline', label: 'التخصصات', value: guide.specialties.join('، ') },
    { icon: 'pricetag-outline', label: 'السعر، والدفع خارج التطبيق', value: /^[\d.,]+$/.test(price) ? `${price} ريال` : price },
    {
      icon: 'star-outline',
      label: 'التقييم',
      value: guide.rating_count > 0 ? `${guide.rating_avg.toFixed(1)} من 5 (${countOf(guide.rating_count, REVIEWS)})` : 'ما فيه تقييمات بعد',
    },
  ];

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>معلومات المرشد</Text>
      {guide.bio ? <Text style={styles.bio}>{guide.bio}</Text> : null}
      <View style={styles.card}>
        {rows.filter((r) => r.value).map((r, i) => (
          <View key={r.label} style={[styles.row, i > 0 && styles.rowBorder]}>
            <Ionicons name={r.icon} size={iconSize.md} color={colors.primaryInk} />
            <View style={styles.rowText}>
              <Text style={styles.label}>{r.label}</Text>
              <Text style={styles.value}>{r.value}</Text>
            </View>
          </View>
        ))}
      </View>

      {reviews.length > 0 ? (
        <>
          <Text style={styles.title}>آراء المسافرين</Text>
          {reviews.map((r) => (
            <View key={r.id} style={[styles.card, styles.review]}>
              <View style={styles.stars} accessible accessibilityLabel={`${r.rating} من 5`}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Ionicons key={i} name={i < r.rating ? 'star' : 'star-outline'} size={iconSize.xs} color={colors.accent} />
                ))}
              </View>
              {r.comment ? <Text style={styles.comment}>{r.comment}</Text> : null}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: { paddingHorizontal: spacing.lg, marginTop: spacing.xl, gap: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  bio: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', lineHeight: 21 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
  },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rowText: { flex: 1, gap: 2 },
  label: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  value: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  review: { paddingVertical: spacing.md, gap: spacing.xs },
  stars: { flexDirection: 'row-reverse', gap: 1 },
  comment: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', lineHeight: 19 },
});
