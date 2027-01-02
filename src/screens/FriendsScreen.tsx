import React, { useCallback, useMemo, useState } from 'react';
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
import EmptyState from '../components/EmptyState';
import InviteRow from '../components/profile/InviteRow';
import { Alert } from '../lib/alert';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContentReport } from '../hooks/useContentReport';
import { countOf, REQUESTS } from '../lib/arabicCount';
import PersonAvatar from '../components/PersonAvatar';
import type { Friend } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** The part of a row that opens the person's profile. */
function Person({ person, note, onPress }: { person: Friend; note?: string; onPress: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.person} activeOpacity={0.8} accessibilityRole="button" onPress={onPress}>
      <PersonAvatar avatarUrl={person.avatarUrl} name={person.name} size={44} />
      <View style={styles.textWrap}>
        <PersonName userId={person.id} style={styles.name}>{person.name}</PersonName>
        <Text style={styles.username} numberOfLines={1}>@{person.username}</Text>
        {note ? <Text style={styles.note}>{note}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

export default function FriendsScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const {
    friends,
    friendsLoading,
    friendsFailed,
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
  const { profile } = useAuth();
  const report = useContentReport();
  const [refreshing, setRefreshing] = useState(false);
  // Whose request is being answered.
  const [busyId, setBusyId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void loadFriends();
      void loadFriendRequests();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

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

  const openProfile = (userId: string) => navigation.navigate('UserProfile', { userId });

  const run = async (id: string, action: () => Promise<{ error: string | null }>) => {
    if (busyId) return;
    setBusyId(id);
    const { error } = await action();
    setBusyId(null);
    if (error) Alert.alert('صار خطأ', error);
  };

  const handleOptions = (friend: Friend) => {
    Alert.alert(friend.name, undefined, [
      { text: 'حذف من الأصدقاء', onPress: () => handleDelete(friend) },
      { text: 'حظر', style: 'destructive', onPress: () => handleBlock(friend) },
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };

  const handleBlock = (friend: Friend) => {
    Alert.alert(
      'حظر هذا الشخص؟',
      `بينحذف ${friend.name} من أصدقائك، وما تقدرون تتراسلون أو تضيفون بعض. تقدر تلغي الحظر من الإعدادات.`,
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'حظر',
          style: 'destructive',
          onPress: async () => {
            const { error } = await blockUser(friend.id);
            if (error) Alert.alert('صار خطأ', error);
            else report.offerReport({ userId: friend.id, name: friend.name, label: friend.name });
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
              <Text style={styles.sectionTitle}>{countOf(incomingRequests.length, REQUESTS)}</Text>
              {incomingRequests.map((req) => (
                <View key={req.id} style={styles.row}>
                  <Person person={req} onPress={() => openProfile(req.id)} />
                  {busyId === req.id ? (
                    <ActivityIndicator color={colors.primaryInk} style={styles.busy} />
                  ) : (
                    <>
                      <TouchableOpacity
                        style={styles.accept}
                        activeOpacity={0.85}
                        disabled={!!busyId}
                        accessibilityRole="button"
                        accessibilityLabel={`قبول طلب ${req.name}`}
                        onPress={() => run(req.id, () => acceptFriendRequest(req.id))}
                      >
                        <Text style={styles.acceptText}>قبول</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.square}
                        activeOpacity={0.7}
                        disabled={!!busyId}
                        accessibilityRole="button"
                        accessibilityLabel={`رفض طلب ${req.name}`}
                        onPress={() => run(req.id, () => declineFriendRequest(req.id))}
                      >
                        <Ionicons name="close" size={iconSize.md} color={colors.textMuted} />
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              ))}
            </>
          ) : null}

          {friends.length === 0 && friendsFailed ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="ما تحمّلوا أصدقاءك"
              subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
              actionLabel="إعادة المحاولة"
              onAction={() => void onRefresh()}
            />
          ) : friends.length === 0 ? (
            <EmptyState
              icon="people-outline"
              title="ابدأ بأول صديق"
              subtitle="ضيفهم وراسلهم، وتشوفون رحلات بعض وتخططون سوا"
              actionLabel="إضافة صديق"
              onAction={() => navigation.navigate('AddFriend')}
            />
          ) : (
            <>
              <Text style={styles.sectionTitle}>أصدقائي ({friends.length})</Text>
              {friends.map((friend) => (
                <View key={friend.id} style={styles.row}>
                  <Person person={friend} onPress={() => openProfile(friend.id)} />
                  <TouchableOpacity
                    style={styles.square}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel={`مراسلة ${friend.name}`}
                    onPress={() => navigation.navigate('FriendChat', { friendId: friend.id })}
                  >
                    <Ionicons name="chatbubble-outline" size={iconSize.md} color={colors.primaryInk} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.more}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                    accessibilityLabel={`خيارات ${friend.name}`}
                    onPress={() => handleOptions(friend)}
                  >
                    <Ionicons name="ellipsis-vertical" size={iconSize.md} color={colors.textMuted} />
                  </TouchableOpacity>
                </View>
              ))}
            </>
          )}

          {outgoingRequests.length > 0 ? (
            <>
              <Text style={styles.sectionTitle}>طلبات أرسلتها</Text>
              {outgoingRequests.map((req) => (
                <View key={req.id} style={styles.row}>
                  <Person person={req} onPress={() => openProfile(req.id)} note="بانتظار الموافقة" />
                  {busyId === req.id ? (
                    <ActivityIndicator color={colors.primaryInk} style={styles.busy} />
                  ) : (
                    <TouchableOpacity
                      style={styles.square}
                      activeOpacity={0.7}
                      disabled={!!busyId}
                      accessibilityRole="button"
                      accessibilityLabel={`إلغاء طلبك إلى ${req.name}`}
                      onPress={() => run(req.id, () => cancelFriendRequest(req.id))}
                    >
                      <Ionicons name="close" size={iconSize.md} color={colors.textMuted} />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </>
          ) : null}

          {profile ? (
            <View style={styles.invite}>
              <InviteRow username={profile.username} from="friends" />
            </View>
          ) : null}
        </ScrollView>
      )}
      {report.sheet}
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
  loading: { marginTop: spacing.xxl },
  list: { padding: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xxl },
  sectionTitle: {
    color: colors.text,
    fontSize: fontSize.bodyLg,
    fontWeight: '700',
    textAlign: 'right',
    marginBottom: spacing.sm,
    marginTop: spacing.md,
  },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
    paddingLeft: spacing.xs,
    minHeight: 64,
    marginBottom: spacing.sm,
  },
  person: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  textWrap: { flex: 1 },
  name: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  username: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right', marginTop: 1 },
  note: { color: colors.accentDark, fontSize: fontSize.small, fontWeight: '600', textAlign: 'right', marginTop: 2 },
  square: {
    width: 44,
    height: 44,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  more: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  accept: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
  busy: { width: 88 },
  invite: { marginTop: spacing.lg },
});
