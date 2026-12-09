import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ImageBackground,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import EmptyState from '../components/EmptyState';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type PublishedTripCard = {
  id: string;
  title: string;
  destination: string;
  coverUrl: string | null;
  ownerName: string;
};

export default function DiscoverTripsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const { profile } = useAuth();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [trips, setTrips] = useState<PublishedTripCard[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadError(false);
      setTrips(null);
      let query = supabase
        .from('trips')
        .select('id,title,destination,cover_image_url,owner_id')
        .eq('is_published', true)
        .order('created_at', { ascending: false })
        .limit(50);
      // "اكتشف رحلات الآخرين" means OTHER travelers' trips — a published
      // trip of your own would otherwise show up in your own feed, with a
      // "copy this trip" button that makes no sense on your own trip.
      if (profile) query = query.neq('owner_id', profile.id);
      const { data, error } = await query;
      if (cancelled) return;
      if (error) {
        setLoadError(true);
        return;
      }
      const rows = data ?? [];
      const ownerIds = Array.from(new Set(rows.map((r) => r.owner_id)));
      const { data: owners } = ownerIds.length
        ? await supabase.from('profiles').select('id,name').in('id', ownerIds)
        : { data: [] as { id: string; name: string }[] };
      const namesById = new Map((owners ?? []).map((o) => [o.id, o.name]));
      if (cancelled) return;
      setTrips(
        rows.map((r) => ({
          id: r.id,
          title: r.title,
          destination: r.destination,
          coverUrl: r.cover_image_url,
          ownerName: namesById.get(r.owner_id) ?? 'مسافر',
        }))
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [retryTick, profile?.id]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع">
          <Ionicons name="arrow-forward" size={20} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>اكتشف رحلات الآخرين</Text>
        <View style={{ width: 20 }} />
      </View>

      {loadError ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyText}>تعذّر تحميل الرحلات. تأكد من الاتصال وحاول مرة ثانية.</Text>
          <TouchableOpacity style={styles.retryBtn} activeOpacity={0.8} onPress={() => setRetryTick((t) => t + 1)}>
            <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
          </TouchableOpacity>
        </View>
      ) : trips === null ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : trips.length === 0 ? (
        <EmptyState
          icon="airplane-outline"
          title="ولا رحلة منشورة بعد"
          subtitle="لما مسافر ينشر رحلته، بتظهر هنا عشان الكل يستفيد منها."
        />
      ) : (
        <FlatList
          data={trips}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('PublishedTrip', { tripId: item.id })}
            >
              {item.coverUrl ? (
                <ImageBackground source={{ uri: item.coverUrl }} style={styles.cardImage}>
                  <View style={styles.cardOverlay} />
                  <View style={styles.cardTextWrap}>
                    <Text style={styles.cardTitle}>{item.title}</Text>
                    <Text style={styles.cardSubtitle}>{item.destination} · بواسطة {item.ownerName}</Text>
                  </View>
                </ImageBackground>
              ) : (
                <View style={[styles.cardImage, styles.cardFallback]}>
                  <Ionicons name="map-outline" size={28} color={colors.primary} />
                  <View style={styles.cardTextWrap}>
                    <Text style={[styles.cardTitle, styles.cardTitleFallback]}>{item.title}</Text>
                    <Text style={[styles.cardSubtitle, styles.cardSubtitleFallback]}>
                      {item.destination} · بواسطة {item.ownerName}
                    </Text>
                  </View>
                </View>
              )}
            </TouchableOpacity>
          )}
        />
      )}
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  emptyText: { color: colors.textMuted, textAlign: 'center', paddingHorizontal: spacing.xl },
  retryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  retryBtnText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  list: { padding: spacing.lg, paddingBottom: spacing.xxl },
  card: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  cardImage: { height: 150, justifyContent: 'flex-end' },
  cardFallback: { backgroundColor: colors.surfaceAlt, alignItems: 'flex-end', justifyContent: 'space-between', padding: spacing.md },
  cardOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlay,
  },
  cardTextWrap: { padding: spacing.md },
  cardTitle: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right' },
  cardSubtitle: { color: 'rgba(255,255,255,0.85)', fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  cardTitleFallback: { color: colors.text },
  cardSubtitleFallback: { color: colors.textMuted },
});
