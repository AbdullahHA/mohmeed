import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import Text from '../components/Text';
import OfflineBar from '../components/OfflineBar';
import SegmentedTabs from '../components/SegmentedTabs';
import BackButton from '../components/BackButton';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import EmptyState from '../components/EmptyState';
import { openNotification } from '../navigation/openNotification';
import type { AppNotification, NotificationType } from '../types';
import type { RootStackParamList } from '../navigation/types';
import { timeAgo } from '../lib/arabicCount';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Filter = 'all' | 'trips' | 'friends';

const NOTIFICATION_ICONS: Record<NotificationType, keyof typeof Ionicons.glyphMap> = {
  friend_request: 'person-add-outline',
  friend_request_accepted: 'checkmark-circle-outline',
  trip_joined: 'people-outline',
  trip_added: 'briefcase-outline',
  new_follower: 'person-outline',
  guide_application: 'ribbon-outline',
  guide_message: 'chatbubble-outline',
  direct_message: 'chatbubble-outline',
  community_reply: 'chatbubbles-outline',
  person_post: 'image-outline',
  person_trip: 'map-outline',
  person_visit: 'location-outline',
  trip_message: 'chatbubbles-outline',
  support_reply: 'help-buoy-outline',
  staff_alert: 'shield-checkmark-outline',
};

const NOTIFICATION_COLORS: Record<NotificationType, string> = {
  friend_request: '#6b55df',
  friend_request_accepted: '#1f9d63',
  trip_joined: '#2a9bb0',
  trip_added: '#e07b24',
  new_follower: '#2a55d8',
  guide_application: '#1f9d63',
  guide_message: '#2a9bb0',
  direct_message: '#2a55d8',
  community_reply: '#6b55df',
  person_post: '#e07b24',
  person_trip: '#2a9bb0',
  person_visit: '#1f9d63',
  trip_message: '#e07b24',
  support_reply: '#2a55d8',
  staff_alert: '#2a55d8',
};

const FRIEND_TYPES: NotificationType[] = ['friend_request', 'friend_request_accepted', 'direct_message'];
const TRIP_TYPES: NotificationType[] = ['trip_joined', 'trip_added', 'trip_message'];

function iconOf({ type, data }: AppNotification): keyof typeof Ionicons.glyphMap {
  // These come as `trip_added`, which older versions know too.
  const kind = (data as { kind?: string } | null)?.kind;
  if (kind === 'dates') return 'calendar-outline';
  if (kind === 'settled') return 'wallet-outline';
  return NOTIFICATION_ICONS[type] ?? 'notifications-outline';
}

function dayGroup(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((startOfToday.getTime() - startOfDay.getTime()) / 86400000);
  if (diff === 0) return 'اليوم';
  if (diff === 1) return 'أمس';
  if (diff > 1 && diff < 7) return 'هالأسبوع';
  return 'أقدم';
}

export default function NotificationsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    notifications,
    notificationsState,
    markNotificationRead,
    markAllNotificationsRead,
    acceptFriendRequest,
    declineFriendRequest,
    incomingRequests,
    loadNotifications,
    loadFriendRequests,
  } = useAppState();
  const [filter, setFilter] = useState<Filter>('all');
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // An alert goes with its message when that is deleted, and nothing announces it.
  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
      // The buttons under «أرسل لك طلب صداقة» come from here.
      void loadFriendRequests();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadNotifications(), loadFriendRequests()]).catch(() => {});
    setRefreshing(false);
  };
  const [handledIds, setHandledIds] = useState<Set<string>>(new Set());

  const tripNotifications = notifications.filter((n) => TRIP_TYPES.includes(n.type));
  const friendNotifications = notifications.filter((n) => FRIEND_TYPES.includes(n.type));
  const visible =
    filter === 'trips' ? tripNotifications : filter === 'friends' ? friendNotifications : notifications;

  const groups = useMemo(() => {
    const order = ['اليوم', 'أمس', 'هالأسبوع', 'أقدم'];
    const map = new Map<string, AppNotification[]>();
    for (const n of visible) {
      const g = dayGroup(n.createdAt);
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(n);
    }
    return order.filter((g) => map.has(g)).map((g) => ({ label: g, items: map.get(g)! }));
  }, [visible]);

  const handlePress = (item: AppNotification) => {
    if (!item.read) markNotificationRead(item.id);
    openNotification((name, params) => (navigation.navigate as any)(name, params, { pop: true }), item.type, item.data);
  };

  const handleRespond = async (item: AppNotification, accept: boolean) => {
    const senderId = (item.data as { senderId?: string } | null)?.senderId;
    if (!senderId) return;
    setRespondingId(item.id);
    if (!item.read) markNotificationRead(item.id);
    const { error } = accept ? await acceptFriendRequest(senderId) : await declineFriendRequest(senderId);
    setRespondingId(null);
    if (error) {
      Alert.alert('صار خطأ', error);
      return;
    }
    setHandledIds((prev) => new Set(prev).add(item.id));
  };

  const unread = notifications.filter((n) => !n.read);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الإشعارات</Text>
        {unread.length > 0 ? (
          <TouchableOpacity onPress={() => markAllNotificationsRead()} hitSlop={12} activeOpacity={0.8}>
            <Text style={styles.markAllText}>قراءة الكل</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>
      <OfflineBar />

      <View style={styles.filterRow}>
        <SegmentedTabs
          tabs={[
            { key: 'all', label: 'الكل', count: unread.length },
            { key: 'trips', label: 'رحلاتي', count: unread.filter((n) => TRIP_TYPES.includes(n.type)).length },
            { key: 'friends', label: 'الأصدقاء', count: unread.filter((n) => FRIEND_TYPES.includes(n.type)).length },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
      >
        {notificationsState === 'failed' ? (
          <View style={styles.failed} accessibilityRole="alert">
            <Text style={styles.failedText}>ما قدرنا نحمّل إشعاراتك</Text>
            <TouchableOpacity style={styles.retry} activeOpacity={0.7} accessibilityRole="button" onPress={onRefresh}>
              <Text style={styles.retryText}>حاول مرة ثانية</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {visible.length === 0 && notificationsState === 'loading' ? (
          <ActivityIndicator style={styles.loading} color={colors.primary} />
        ) : null}
        {visible.length === 0 && notificationsState === 'ready' ? (
          <EmptyState
            icon="notifications-outline"
            title={filter === 'trips' ? 'ما فيه إشعارات عن رحلاتك' : filter === 'friends' ? 'ما فيه إشعارات من أصدقائك' : 'ما فيه إشعارات للحين'}
            subtitle={
              filter === 'trips'
                ? 'إذا أحد انضم لرحلتك أو أضافك لرحلة، يطلع لك هنا.'
                : filter === 'friends'
                  ? 'طلبات الصداقة ورسائل أصدقائك تطلع لك هنا.'
                  : 'طلبات الأصدقاء وأخبار رحلاتك تطلع لك هنا أول ما تصير.'
            }
          />
        ) : null}
        {groups.map((group) => (
          <View key={group.label}>
            <Text style={styles.groupHeading}>{group.label}</Text>
            {group.items.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[styles.row, !item.read && styles.rowUnread]}
                activeOpacity={0.8}
                onPress={() => handlePress(item)}
              >
                <View style={styles.iconColWrap}>
                  <View style={[styles.iconCircle, { backgroundColor: NOTIFICATION_COLORS[item.type] ?? '#2a55d8' }]}>
                    <Ionicons name={iconOf(item)} size={iconSize.md} color="#fff" />
                  </View>
                  {!item.read ? <View style={styles.unreadDot} /> : null}
                </View>
                <View style={styles.textWrap}>
                  <Text style={styles.title}>{item.title}</Text>
                  {item.body ? <Text style={styles.body}>{item.body}</Text> : null}
                  <Text style={styles.time}>{timeAgo(item.createdAt)}</Text>
                  {item.type === 'friend_request' &&
                  !handledIds.has(item.id) &&
                  incomingRequests.some((f) => f.id === (item.data as { senderId?: string } | null)?.senderId) ? (
                    <View style={styles.actionsRow}>
                      <TouchableOpacity
                        style={styles.acceptButton}
                        activeOpacity={0.85}
                        disabled={respondingId === item.id}
                        accessibilityRole="button"
                        onPress={(e) => {
                          e.stopPropagation();
                          handleRespond(item, true);
                        }}
                      >
                        <Text style={styles.acceptButtonText}>قبول</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.declineButton}
                        activeOpacity={0.85}
                        disabled={respondingId === item.id}
                        accessibilityRole="button"
                        onPress={(e) => {
                          e.stopPropagation();
                          handleRespond(item, false);
                        }}
                      >
                        <Text style={styles.declineButtonText}>حذف</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              </TouchableOpacity>
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { flex: 1, color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'center' },
  markAllText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  filterRow: { padding: spacing.lg },
  list: { padding: spacing.lg, paddingTop: 0, paddingBottom: spacing.xxl },
  loading: { marginTop: spacing.xxl },
  failed: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  failedText: { flex: 1, color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  retry: { minHeight: 44, justifyContent: 'center' },
  retryText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  groupHeading: { color: colors.textMuted, fontSize: fontSize.base, fontWeight: '700', textAlign: 'right', marginTop: spacing.md, marginBottom: spacing.sm },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  rowUnread: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  iconColWrap: { position: 'relative' },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: -2,
    left: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.surface,
  },
  textWrap: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  body: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right', lineHeight: 18 },
  time: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 2 },
  actionsRow: { flexDirection: 'row-reverse', gap: spacing.sm, marginTop: spacing.sm },
  acceptButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderRadius: radius.button, paddingHorizontal: spacing.sm },
  acceptButtonText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  declineButton: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.button, paddingHorizontal: spacing.sm },
  declineButtonText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
});
