import React, { useMemo } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import ChatHeader from '../components/chat/ChatHeader';
import ChatThread from '../components/chat/ChatThread';
import EmptyState from '../components/EmptyState';
import PersonAvatar from '../components/PersonAvatar';
import { fontSize, spacing, type ThemeColors } from '../theme/colors';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useChats } from '../context/ChatsContext';
import { useTheme } from '../context/ThemeContext';
import { useChat } from '../hooks/useChat';
import { useContentReport } from '../hooks/useContentReport';
import { useMuteChat } from '../hooks/useMuteChat';
import { Alert } from '../lib/alert';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import type { RootStackParamList } from '../navigation/types';

export default function FriendChatScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { friendId, draft } = useRoute<RouteProp<RootStackParamList, 'FriendChat'>>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const { friends, friendsLoading } = useAppState();
  const { chats, failed, find } = useChats();
  const chat = useChat({ kind: 'direct', id: friendId }, draft);
  const mute = useMuteChat('direct', friendId);
  const report = useContentReport();

  const friend = friends.find((f) => f.id === friendId);
  // Someone who isn't a friend anymore still has the messages from before.
  const past = find('direct', friendId);
  const canWrite = !!friend || !!past?.canWrite;
  const name = friend?.name ?? past?.title ?? 'مستخدم';
  const openProfile = () => navigation.navigate('UserProfile', { userId: friendId });

  if (!friend && !past && chat.messages.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.bareHeader}>
          <BackButton onPress={() => navigation.goBack()} />
        </View>
        {friendsLoading || chat.loading || (chats === null && !failed) ? (
          <ActivityIndicator color={colors.primaryInk} style={styles.loading} />
        ) : (
          <EmptyState
            icon="chatbubble-outline"
            title="المحادثة غير متاحة"
            subtitle="تقدر تراسل أصدقاءك بس. أرسل له طلب صداقة من ملفه."
            actionLabel="افتح ملفه"
            onAction={openProfile}
          />
        )}
        {report.sheet}
      </SafeAreaView>
    );
  }

  const who = { userId: friendId, name, label: name };
  const openOptions = () =>
    Alert.alert(name, undefined, [
      ...(canWrite ? [{ text: mute.label, onPress: mute.choose }] : []),
      { text: 'إبلاغ', onPress: () => report.report(who) },
      { text: 'حظر', style: 'destructive', onPress: () => report.block(who, () => navigation.goBack()) },
      { text: 'إلغاء', style: 'cancel' },
    ]);

  return (
    <SafeAreaView style={styles.container}>
      <ChatHeader
        title={name}
        subtitle={friend ? `@${friend.username}` : undefined}
        personId={friendId}
        avatar={<PersonAvatar avatarUrl={friend?.avatarUrl ?? past?.photo} name={name} size={40} />}
        onPress={openProfile}
      >
        {canWrite ? (
          <HeaderButton icon="location-outline" label="مشاركة الموقع" onPress={() => navigation.navigate('LocationShare', { friendId })} />
        ) : null}
        <HeaderButton icon="ellipsis-horizontal" label="خيارات المحادثة" onPress={openOptions} />
      </ChatHeader>
      <ChatThread
        chat={chat}
        other={{ id: friendId, name }}
        placeholder="اكتب رسالتك..."
        emptyText={`ابدأ المحادثة مع ${name}`}
        onSent={() => {
          if (profile) void maybeRequestPushPermission(profile.id, `انرسلت رسالتك. فعّل الإشعارات عشان يوصلك رد ${name}.`);
        }}
        readOnly={
          canWrite ? undefined : (
            <View style={styles.ended}>
              <Text style={styles.endedText}>ما عدتوا أصدقاء، تقدر تقرأ المحادثة بس</Text>
              <TouchableOpacity activeOpacity={0.7} hitSlop={12} accessibilityRole="button" onPress={openProfile}>
                <Text style={styles.endedLink}>افتح ملفه</Text>
              </TouchableOpacity>
            </View>
          )
        }
      />
      {report.sheet}
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  bareHeader: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  loading: { marginTop: spacing.xxl },
  ended: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  endedText: { flex: 1, color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right' },
  endedLink: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
});
