import React, { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity, Linking, ActivityIndicator } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import PlaceImage from '../components/PlaceImage';
import { eventPrice, type EventRow } from '../lib/events';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'EventDetail'>;

const AUDIENCE_LABEL: Record<EventRow['audience'], string> = {
  public: 'عام',
  internal: 'داخلي',
  kids: 'للأطفال',
  women_only: 'نساء فقط',
};

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function EventDetailScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const [event, setEvent] = useState<EventRow | null>(null);
  const [interested, setInterested] = useState(false);
  const [togglingInterest, setTogglingInterest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const { data, error } = await supabase
          .from('events')
          .select('*')
          .eq('id', route.params.eventId)
          .single();
        if (cancelled) return;
        if (error || !data) {
          setLoadError(true);
          return;
        }
        setEvent(data);

        if (session?.user.id) {
          const { data: interestRow } = await supabase
            .from('event_interests')
            .select('event_id')
            .eq('event_id', route.params.eventId)
            .eq('user_id', session.user.id)
            .maybeSingle();
          if (!cancelled) setInterested(!!interestRow);
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [route.params.eventId, session?.user.id, retryTick]);

  const toggleInterest = async () => {
    if (!session?.user.id || !event) return;
    setTogglingInterest(true);
    const { error } = interested
      ? await supabase.from('event_interests').delete().eq('event_id', event.id).eq('user_id', session.user.id)
      : await supabase.from('event_interests').insert({ event_id: event.id, user_id: session.user.id });
    if (error) Alert.alert('ما انحفظ اختيارك', 'تأكد من الاتصال وحاول مرة ثانية.');
    else setInterested(!interested);
    setTogglingInterest(false);
  };

  if (!event) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <BackButton onPress={() => navigation.goBack()} />
          <Text style={styles.headerTitle}>الفعالية</Text>
          <HeaderSpacer />
        </View>
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primaryInk} />
          </View>
        ) : (
          <View style={styles.centerState}>
            <Text style={styles.emptyText}>{loadError ? 'تعذّر تحميل الفعالية' : 'ما لقينا هذي الفعالية'}</Text>
            {loadError ? (
              <TouchableOpacity style={styles.retryBtn} activeOpacity={0.85} onPress={() => setRetryTick((t) => t + 1)}>
                <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </SafeAreaView>
    );
  }

  const price = eventPrice(event.price_from);
  const now = Date.now();
  const startMs = new Date(event.starts_at).getTime();
  const endMs = new Date(event.ends_at).getTime();
  const showSoonBanner = now >= startMs - FIVE_DAYS_MS && now <= endMs;
  const ended = now > endMs;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1}>{event.name}</Text>
        <HeaderSpacer />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        {showSoonBanner ? (
          <View style={styles.soonBanner}>
            <Ionicons name="flash" size={iconSize.xs} color={colors.accentDark} />
            <Text style={styles.soonBannerText}>{now >= startMs ? 'جارية الآن' : 'قريبًا'}</Text>
          </View>
        ) : null}

        {event.image_url ? (
          <PlaceImage source={{ uri: event.image_url }} placeType="events" style={styles.photo} />
        ) : null}
        <Text style={styles.title}>{event.name}</Text>
        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={iconSize.xs} color={colors.textMuted} />
          <Text style={styles.metaText}>{event.city} · {event.category}</Text>
        </View>
        <View style={styles.metaRow}>
          <Ionicons name="calendar-outline" size={iconSize.xs} color={colors.textMuted} />
          <Text style={styles.metaText}>
            {fmtDate(event.starts_at)}
            {event.starts_at !== event.ends_at ? ` إلى ${fmtDate(event.ends_at)}` : ''}
          </Text>
        </View>
        {price ? (
          <View style={styles.metaRow}>
            <Ionicons name="pricetag-outline" size={iconSize.xs} color={colors.textMuted} />
            <Text style={styles.metaText}>{price}</Text>
          </View>
        ) : null}
        {event.audience !== 'public' ? (
          <View style={styles.audienceBadge}>
            <Text style={styles.audienceBadgeText}>{AUDIENCE_LABEL[event.audience]}</Text>
          </View>
        ) : null}

        {ended ? (
          <View style={styles.endedNotice}>
            <Text style={styles.endedNoticeText}>هذي الفعالية خلصت</Text>
          </View>
        ) : null}

        <View style={styles.disclosure}>
          <Text style={styles.disclosureText}>
            {price
              ? 'السعر للاطلاع وممكن يتغير. الحجز والدفع على الموقع الرسمي، مو داخل التطبيق.'
              : 'الحجز والأسعار على الموقع الرسمي، مو داخل التطبيق.'}
          </Text>
        </View>

        {event.official_url ? (
          <TouchableOpacity
            style={styles.officialBtn}
            activeOpacity={0.85}
            onPress={() =>
              Linking.openURL(event.official_url!).catch(() => Alert.alert('ما قدرنا نفتح الموقع', 'جرّب مرة ثانية بعد شوي.'))
            }
          >
            <Ionicons name="open-outline" size={iconSize.sm} color={colors.textOnPrimary} />
            <Text style={styles.officialBtnText}>زيارة الموقع الرسمي</Text>
          </TouchableOpacity>
        ) : null}

        {event.notify_interested && session?.user.id ? (
          <TouchableOpacity
            style={[styles.interestBtn, interested && styles.interestBtnActive]}
            activeOpacity={0.85}
            disabled={togglingInterest}
            onPress={toggleInterest}
          >
            <Ionicons name={interested ? 'heart' : 'heart-outline'} size={iconSize.sm} color={interested ? colors.heart : colors.text} />
            <Text style={[styles.interestBtnText, interested && { color: colors.heart }]}>
              {interested ? 'أنت مهتم بهذي الفعالية' : 'أنا مهتم'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', flex: 1, textAlign: 'center' },
  body: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl },
  photo: { width: '100%', height: 180, borderRadius: radius.card, backgroundColor: colors.surfaceAlt },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  emptyText: { color: colors.textMuted, textAlign: 'center' },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  retryBtnText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  soonBanner: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'flex-end',
    backgroundColor: colors.accentSoft,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
  },
  soonBannerText: { color: colors.accentDark, fontSize: fontSize.base, fontWeight: '700' },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'right' },
  metaRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  metaText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  audienceBadge: {
    alignSelf: 'flex-end',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.tag,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    marginTop: 2,
  },
  audienceBadgeText: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '700' },
  endedNotice: { backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.sm, marginTop: spacing.sm },
  endedNoticeText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', fontWeight: '600' },
  disclosure: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  disclosureText: { color: colors.textMuted, fontSize: fontSize.base, lineHeight: 18, textAlign: 'right' },
  officialBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    marginTop: spacing.md,
  },
  officialBtnText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, fontWeight: '700' },
  interestBtn: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.button,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  interestBtnActive: { borderColor: colors.heart },
  interestBtnText: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700' },
});
