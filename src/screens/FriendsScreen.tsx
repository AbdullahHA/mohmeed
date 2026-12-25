import React, { useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import Text from '../components/Text';
import { PersonName } from '../components/TeamBadge';
import OfflineBar from '../components/OfflineBar';
import BackButton, { HeaderButton } from '../components/BackButton';
import StatusPill from '../components/StatusPill';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, cardShadow, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import PersonAvatar from '../components/PersonAvatar';
import type { Friend } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function FriendsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    friends,
    friendsLoading,
    incomingRequests,
    outgoingRequests,
    removeFriend,
    blockUser,
    acceptFriendRequest,
    declineFriendRequest,
    cancelFriendRequest,
    loadFriends,
    loadFriendRequests,
  } = useAppState();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadFriends(), loadFriendRequests()]);
    setRefreshing(false);
  };

  const handleDelete = (friend: Friend) => {
    Alert.alert('حذف الصديق؟', `بتحذف ${friend.name} من قائمة أصدقائك.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          const { error } = await removeFriend(friend.id);
          if (error) Alert.alert('صار خطأ', error);
        },
      },
    ]);
  };

  const handleBlock = (friend: Friend) => {
    Alert.alert(
      'حظر هذا الشخص؟',
      `بتحذف ${friend.name} من أصدقائك وما بيقدر يضيفك أو يراسلك مرة ثانية.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حظر',
          style: 'destructive',
          onPress: async () => {
            const { error } = await blockUser(friend.id);
            if (error) Alert.alert('صار خطأ', error);
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>أصدقائي</Text>
        <HeaderButton icon="person-add-outline" label="إضافة صديق" color={colors.primaryInk} onPress={() => navigation.navigate('AddFriend')} />
      </View>
      <OfflineBar />

      <View style={styles.statsRow}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{friends.length}</Text>
          <Text style={styles.statLabel}>أصدقاء</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{incomingRequests.length}</Text>
          <Text style={styles.statLabel}>طلبات واردة</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{outgoingRequests.length}</Text>
          <Text style={styles.statLabel}>طلبات مرسلة</Text>
        </View>
      </View>

      {friendsLoading ? (
        <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
        >
          {incomingRequests.length > 0 ? (
            <>
              <Text style={styles.sectionTitle}>طلبات واردة</Text>
              {incomingRequests.map((req) => (
                <View key={req.id} style={styles.row}>
                  <PersonAvatar avatarUrl={req.avatarUrl} />
                  <View style={styles.textWrap}>
                    <PersonName userId={req.id} style={styles.name}>{req.name}</PersonName>
                    <Text style={styles.username} numberOfLines={1}>@{req.username}</Text>
                  </View>
                  <View style={styles.requestActions}>
                    <TouchableOpacity
                      style={styles.acceptButton}
                      activeOpacity={0.85}
                      onPress={async () => {
                        const { error } = await acceptFriendRequest(req.id);
                        if (error) Alert.alert('صار خطأ', error);
                      }}
                     accessibilityLabel="قبول الطلب"
                      hitSlop={4}>
                      <Ionicons name="checkmark" size={iconSize.sm} color={colors.textOnPrimary} />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.declineButton}
                      activeOpacity={0.85}
                      onPress={async () => {
                        const { error } = await declineFriendRequest(req.id);
                        if (error) Alert.alert('صار خطأ', error);
                      }}
                     accessibilityLabel="رفض الطلب"
                      hitSlop={4}>
                      <Ionicons name="close" size={iconSize.sm} color={colors.textMuted} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </>
          ) : null}

          {outgoingRequests.length > 0 ? (
            <>
              <Text style={styles.sectionTitle}>طلبات مرسلة</Text>
              {outgoingRequests.map((req) => (
                <View key={req.id} style={styles.row}>
                  <PersonAvatar avatarUrl={req.avatarUrl} />
                  <View style={styles.textWrap}>
                    <PersonName userId={req.id} style={styles.name}>{req.name}</PersonName>
                    <Text style={styles.username} numberOfLines={1}>@{req.username}</Text>
                  </View>
                  <StatusPill tone="waiting" label="بانتظار الموافقة" />
                  <TouchableOpacity
                    style={styles.actionButton}
                    activeOpacity={0.7}
                    onPress={async () => {
                      const { error } = await cancelFriendRequest(req.id);
                      if (error) Alert.alert('صار خطأ', error);
                    }}
                   accessibilityLabel="إلغاء الطلب">
                    <Ionicons name="close-circle-outline" size={iconSize.md} color={colors.textFaint} />
                  </TouchableOpacity>
                </View>
              ))}
            </>
          ) : null}

          <Text style={styles.sectionTitle}>الأصدقاء</Text>
          {friends.length === 0 ? (
            <Text style={styles.emptyText}>ما ضفت أصدقاء بعد. اضغط على أيقونة الإضافة فوق</Text>
          ) : (
            friends.map((friend) => (
              <View key={friend.id} style={styles.row}>
                <TouchableOpacity
                  style={styles.rowTapArea}
                  activeOpacity={0.8}
                  onPress={() => navigation.navigate('UserProfile', { userId: friend.id })}
                >
                  <PersonAvatar avatarUrl={friend.avatarUrl} />
                  <View style={styles.textWrap}>
                    <PersonName userId={friend.id} style={styles.name}>{friend.name}</PersonName>
                    <Text style={styles.username} numberOfLines={1}>@{friend.username}</Text>
                  </View>
                </TouchableOpacity>
                <View style={styles.actions}>
                  <TouchableOpacity
                    style={styles.actionButton}
                    activeOpacity={0.7}
                    onPress={() => navigation.navigate('FriendChat', { friendId: friend.id })}
                   accessibilityLabel="محادثة">
                    <Ionicons name="chatbubble-outline" size={iconSize.md} color={colors.primaryInk} />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.actionButton} activeOpacity={0.7} onPress={() => handleBlock(friend)} accessibilityLabel="حظر">
                    <Ionicons name="hand-left-outline" size={iconSize.md} color={colors.textMuted} />
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.actionButton, styles.actionDelete]} activeOpacity={0.7} onPress={() => handleDelete(friend)} accessibilityLabel="حذف">
                    <Ionicons name="trash-outline" size={iconSize.md} color={colors.redDark} />
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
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
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  statsRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  statItem: { alignItems: 'center', paddingHorizontal: spacing.lg },
  statValue: { color: colors.primaryInk, fontSize: fontSize.title, fontWeight: '700' },
  statLabel: { color: colors.textMuted, fontSize: fontSize.small, marginTop: 2 },
  statDivider: { width: 1, height: 28, backgroundColor: colors.border },
  loading: { marginTop: spacing.xxl },
  list: { padding: spacing.lg },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.bodyLg,
    fontWeight: '700',
    textAlign: 'right',
    marginBottom: spacing.sm,
    marginTop: spacing.md,
  },
  emptyText: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xl, lineHeight: 20 },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    ...cardShadow,
  },
  rowTapArea: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  textWrap: { flex: 1 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  username: { color: colors.textFaint, fontSize: fontSize.small, textAlign: 'right', marginTop: 1 },
  actions: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.xs },
  actionButton: { width: 44, height: 44, borderRadius: radius.button, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  actionDelete: { backgroundColor: colors.redSoft },
  requestActions: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.sm },
  acceptButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
