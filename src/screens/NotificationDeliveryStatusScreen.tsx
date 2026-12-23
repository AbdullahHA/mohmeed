import React, { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import EmptyState from '../components/EmptyState';
import {
  fetchRecentNotificationDeliveries,
  getDeliveryStatus,
  type NotificationDeliveryRecord,
  type NotificationDeliveryStatus,
} from '../lib/notificationDelivery';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

// Not wired into navigation yet — see the handoff notes in the task report
// for the exact RootStackParamList entry + Settings row this needs.

const STATUS_META: Record<NotificationDeliveryStatus, { label: string; icon: keyof typeof Ionicons.glyphMap; color: (c: ThemeColors) => string }> = {
  opened: { label: 'تم الفتح', icon: 'checkmark-done-outline', color: (c) => c.success },
  delivered: { label: 'تم التسليم', icon: 'checkmark-outline', color: (c) => c.primary },
  sent: { label: 'تم الإرسال', icon: 'paper-plane-outline', color: (c) => c.textFaint },
};

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-SA-u-ca-gregory-nu-latn', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function NotificationDeliveryStatusScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const [items, setItems] = useState<NotificationDeliveryRecord[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    if (!profile?.id) {
      setItems([]);
      return;
    }
    const { data, error } = await fetchRecentNotificationDeliveries(profile.id);
    setUnavailable(!!error);
    setItems(data);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>حالة تسليم الإشعارات</Text>
        <View style={{ width: 24 }} />
      </View>

      {items === null ? (
        <Text style={styles.loadingText}>جاري التحميل...</Text>
      ) : unavailable || items.length === 0 ? (
        <EmptyState
          icon="notifications-outline"
          title={unavailable ? 'ميزة تتبع التسليم قيد التجهيز' : 'ما فيه إشعارات بعد'}
          subtitle={
            unavailable
              ? 'بنفعّل عرض حالة التسليم فور ما تجهز خدمة التتبع من طرف السيرفر.'
              : 'إشعاراتك الأخيرة وحالة وصولها بتظهر هنا.'
          }
        />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
        >
          {items.map((item) => {
            const status = getDeliveryStatus(item);
            const meta = STATUS_META[status];
            return (
              <View key={item.id} style={styles.row}>
                <View style={[styles.statusBadge, { backgroundColor: meta.color(colors) + '1a' }]}>
                  <Ionicons name={meta.icon} size={16} color={meta.color(colors)} />
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
                  {item.body ? (
                    <Text style={styles.rowSubtitle} numberOfLines={2}>{item.body}</Text>
                  ) : null}
                  <View style={styles.metaRow}>
                    <Text style={[styles.statusText, { color: meta.color(colors) }]}>{meta.label}</Text>
                    <Text style={styles.timeText}>{formatTimestamp(item.sentAt)}</Text>
                  </View>
                </View>
              </View>
            );
          })}
        </ScrollView>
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
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  loadingText: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xl, lineHeight: 20 },
  list: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxl, flexGrow: 1 },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    padding: spacing.md,
  },
  statusBadge: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, gap: 3 },
  rowTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  metaRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs },
  statusText: { fontSize: fontSize.base, fontWeight: '700' },
  timeText: { color: colors.textFaint, fontSize: fontSize.tiny },
});
