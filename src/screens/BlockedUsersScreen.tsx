import React, { useEffect, useMemo, useState } from 'react';
import { SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { Alert } from '../lib/alert';
import EmptyState from '../components/EmptyState';
import PersonAvatar from '../components/PersonAvatar';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type BlockedUser = { id: string; name: string; username: string; avatarUrl: string | null };

export default function BlockedUsersScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { unblockUser } = useAppState();
  const { profile } = useAuth();
  const [users, setUsers] = useState<BlockedUser[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    if (!profile) {
      setStatus('ready');
      return;
    }
    setStatus('loading');
    const { data: rows, error: listError } = await supabase.from('blocked_users').select('blocked_id').eq('blocker_id', profile.id);
    const { data, error } = listError
      ? { data: null, error: listError }
      : await supabase.from('profiles').select('id,name,username,avatar_url').in('id', (rows ?? []).map((r: any) => r.blocked_id));
    if (error) {
      setStatus('failed');
      return;
    }
    setUsers(
      (data ?? []).map((r: any) => ({ id: r.id, name: r.name, username: r.username, avatarUrl: r.avatar_url ?? null }))
    );
    setStatus('ready');
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUnblock = (user: BlockedUser) => {
    Alert.alert(`إلغاء حظر ${user.name}؟`, 'بترجعون تشوفون ملفات بعض، وتقدرون تضيفون بعض من جديد. الصداقة ما ترجع لحالها.', [
      { text: 'رجوع', style: 'cancel' },
      {
        text: 'إلغاء الحظر',
        onPress: async () => {
          setBusyId(user.id);
          const { error } = await unblockUser(user.id);
          setBusyId(null);
          if (error) Alert.alert('صار خطأ', error);
          else setUsers((prev) => prev.filter((u) => u.id !== user.id));
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>المحظورين</Text>
        <HeaderSpacer />
      </View>

      {status === 'loading' ? (
        <Text style={styles.message}>جاري التحميل...</Text>
      ) : status === 'failed' ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّل القائمة"
          subtitle="تأكد من الاتصال وحاول مرة ثانية."
          actionLabel="إعادة المحاولة"
          onAction={load}
        />
      ) : users.length === 0 ? (
        <EmptyState icon="ban-outline" title="ما حظرت أحد" subtitle="أي شخص تحظره يظهر هنا، وتقدر تلغي حظره متى ما بغيت." />
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
          {users.map((user) => (
            <View key={user.id} style={styles.row}>
              <PersonAvatar avatarUrl={user.avatarUrl} name={user.name} size={40} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle} numberOfLines={1}>{user.name}</Text>
                <Text style={styles.rowSubtitle} numberOfLines={1}>@{user.username}</Text>
              </View>
              <TouchableOpacity
                style={styles.unblock}
                activeOpacity={0.8}
                disabled={busyId === user.id}
                onPress={() => handleUnblock(user)}
              >
                <Text style={styles.unblockText}>{busyId === user.id ? '...' : 'إلغاء الحظر'}</Text>
              </TouchableOpacity>
            </View>
          ))}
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
  message: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
  list: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  row: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    padding: spacing.md,
  },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
  unblock: {
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: radius.button,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md,
  },
  unblockText: { color: colors.primaryInk, fontSize: fontSize.base, fontWeight: '700' },
});
