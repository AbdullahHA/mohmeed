import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useContent } from '../context/ContentContext';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { supabase } from '../lib/supabase';
import { loadApprovedGuideId } from '../lib/tourGuides';
import PersonAvatar from '../components/PersonAvatar';
import type { TourGuideRow } from './TourGuidesScreen';
import type { RootStackParamList } from '../navigation/types';
import { countOf, REVIEWS } from '../lib/arabicCount';

type Route = RouteProp<RootStackParamList, 'TourGuideProfile'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

type GuideReview = {
  id: string;
  rating: number;
  comment: string;
  created_at: string;
};

export default function TourGuideProfileScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { destinations } = useContent();
  const { session } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [guide, setGuide] = useState<TourGuideRow | null>(null);
  const [reviews, setReviews] = useState<GuideReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [startingChat, setStartingChat] = useState(false);
  const [isMine, setIsMine] = useState(false);
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    loadApprovedGuideId(userId).then((id) => {
      if (active) setIsMine(id === route.params.guideId);
    });
    return () => {
      active = false;
    };
  }, [userId, route.params.guideId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(false);
      const [{ data: guideRow, error: guideError }, { data: reviewRows }] = await Promise.all([
        supabase
          .from('tour_guides')
          .select('id,full_name,bio,destination_id,languages,specialties,price_label,photo_url,rating_avg,rating_count')
          .eq('id', route.params.guideId)
          .single(),
        supabase
          .from('guide_reviews')
          .select('id,rating,comment,created_at')
          .eq('guide_id', route.params.guideId)
          .order('created_at', { ascending: false })
          .limit(3),
      ]);
      if (cancelled) return;
      if (guideError || !guideRow) {
        setLoadError(true);
        setLoading(false);
        return;
      }
      setGuide(guideRow as TourGuideRow);
      setReviews((reviewRows ?? []) as GuideReview[]);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [route.params.guideId, retryTick]);

  const destination = guide ? destinations.find((d) => d.id === guide.destination_id) ?? null : null;

  const startConversation = async () => {
    if (!guide || !session?.user.id) return;
    setStartingChat(true);
    try {
      const { data: existing } = await supabase
        .from('tour_guide_conversations')
        .select('id')
        .eq('tourist_user_id', session.user.id)
        .eq('guide_id', guide.id)
        .maybeSingle();

      let conversationId = existing?.id as string | undefined;

      if (!conversationId) {
        const { data: created, error: insertError } = await supabase
          .from('tour_guide_conversations')
          .insert({ tourist_user_id: session.user.id, guide_id: guide.id })
          .select('id')
          .single();

        if (insertError || !created) {
          // Unique (tourist_user_id, guide_id) constraint means a concurrent
          // call (e.g. a double-tap) could have inserted the row first —
          // re-select rather than treating this as a hard failure.
          const { data: retry } = await supabase
            .from('tour_guide_conversations')
            .select('id')
            .eq('tourist_user_id', session.user.id)
            .eq('guide_id', guide.id)
            .maybeSingle();
          conversationId = retry?.id as string | undefined;
        } else {
          conversationId = created.id as string;
        }
      }

      if (!conversationId) {
        Alert.alert('تعذّر بدء المحادثة', 'حاول مرة ثانية.');
        return;
      }

      navigation.navigate('TourGuideChat', { conversationId, guideId: guide.id, guideName: guide.full_name });
    } finally {
      setStartingChat(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (loadError || !guide) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
            <Ionicons name="arrow-forward" size={20} color={colors.text} />
          </TouchableOpacity>
          <View style={{ width: 20 }} />
        </View>
        <View style={styles.centerState}>
          <Text style={styles.emptyText}>تعذّر تحميل ملف المرشد. تأكد من الاتصال وحاول مرة ثانية.</Text>
          <TouchableOpacity style={styles.retryBtn} activeOpacity={0.8} onPress={() => setRetryTick((t) => t + 1)}>
            <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
          <Ionicons name="arrow-forward" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>ملف المرشد</Text>
        <View style={{ width: 20 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <View style={styles.topRow}>
          <View style={styles.avatarWrap}>
            <PersonAvatar avatarUrl={guide.photo_url} size={72} />
            <View style={styles.verifiedBadge}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
            </View>
          </View>
          <Text style={styles.name}>{guide.full_name}</Text>
          {destination ? (
            <View style={styles.destRow}>
              <Ionicons name="location-outline" size={14} color={colors.textMuted} />
              <Text style={styles.destText}>{destination.name}</Text>
            </View>
          ) : null}
          <View style={styles.ratingRow}>
            {Array.from({ length: 5 }).map((_, i) => (
              <Ionicons
                key={i}
                name={i < Math.round(guide.rating_avg) ? 'star' : 'star-outline'}
                size={16}
                color={colors.accent}
              />
            ))}
            <Text style={styles.ratingSummary}>
              {guide.rating_count > 0 ? `${guide.rating_avg.toFixed(1)} (${countOf(guide.rating_count, REVIEWS)})` : 'لا توجد تقييمات بعد'}
            </Text>
          </View>
        </View>

        {guide.languages.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>اللغات</Text>
            <View style={styles.chipsWrap}>
              {guide.languages.map((lang) => (
                <View key={lang} style={styles.chip}>
                  <Text style={styles.chipText}>{lang}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {guide.specialties.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>التخصصات</Text>
            <View style={styles.chipsWrap}>
              {guide.specialties.map((spec) => (
                <View key={spec} style={styles.chip}>
                  <Text style={styles.chipText}>{spec}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {guide.bio ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>نبذة عن المرشد</Text>
            <Text style={styles.bio}>{guide.bio}</Text>
          </View>
        ) : null}

        {guide.price_label ? (
          <View style={styles.priceCard}>
            <Ionicons name="pricetag-outline" size={18} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.priceLabel}>{guide.price_label}</Text>
              <Text style={styles.priceNote}>سعر استرشادي يحدده المرشد — بدون دفع داخل التطبيق</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>آراء المسافرين</Text>
          {reviews.length === 0 ? (
            <Text style={styles.emptyReviews}>ما فيه تقييمات بعد لهذا المرشد</Text>
          ) : (
            <View style={styles.reviewsList}>
              {reviews.map((r) => (
                <View key={r.id} style={styles.reviewCard}>
                  <View style={styles.reviewStarsRow}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Ionicons key={i} name={i < r.rating ? 'star' : 'star-outline'} size={12} color={colors.accent} />
                    ))}
                  </View>
                  {r.comment ? <Text style={styles.reviewComment}>{r.comment}</Text> : null}
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.chatButton, startingChat && styles.chatButtonDisabled]}
          activeOpacity={0.85}
          disabled={startingChat}
          onPress={() =>
            isMine ? navigation.navigate('TourGuideInbox') : requireAccount('guideChat', startConversation)
          }
        >
          {startingChat ? (
            <ActivityIndicator color={colors.textOnPrimary} />
          ) : (
            <>
              <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.textOnPrimary} />
              <Text style={styles.chatButtonText}>{isMine ? 'رسائل المسافرين' : 'بدء محادثة'}</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  emptyText: { color: colors.textMuted, textAlign: 'center' },
  retryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  retryBtnText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', flex: 1, textAlign: 'center' },
  body: { padding: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.lg },
  topRow: { alignItems: 'center', gap: spacing.xs },
  avatarWrap: { position: 'relative' },
  verifiedBadge: {
    position: 'absolute',
    bottom: -2,
    left: -2,
    backgroundColor: colors.background,
    borderRadius: radius.pill,
  },
  name: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center' },
  destRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  destText: { color: colors.textMuted, fontSize: fontSize.body },
  ratingRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  ratingSummary: { color: colors.textMuted, fontSize: fontSize.small, marginRight: spacing.xs },
  section: { gap: spacing.sm },
  sectionTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  chipsWrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  chipText: { color: colors.primary, fontSize: fontSize.small, fontWeight: '600' },
  bio: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', lineHeight: 21 },
  priceCard: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  priceLabel: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  priceNote: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  emptyReviews: { color: colors.textFaint, fontSize: fontSize.body, textAlign: 'center', paddingVertical: spacing.sm },
  reviewsList: { gap: spacing.sm },
  reviewCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  reviewStarsRow: { flexDirection: 'row-reverse', gap: 1 },
  reviewComment: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', lineHeight: 19 },
  footer: {
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  chatButton: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
  },
  chatButtonDisabled: { opacity: 0.7 },
  chatButtonText: { color: colors.textOnPrimary, fontWeight: '700', fontSize: fontSize.bodyLg },
});
