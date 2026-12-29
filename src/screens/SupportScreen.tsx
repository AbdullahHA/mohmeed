import React, { useCallback, useMemo, useState } from 'react';
import { SafeAreaView, View, StyleSheet, ScrollView, TouchableOpacity, RefreshControl } from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import StatusPill from '../components/StatusPill';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useRequireAccount } from '../hooks/useRequireAccount';
import EmptyState from '../components/EmptyState';
import RetryRow from '../components/RetryRow';
import { chatDay } from '../lib/chatTime';
import { supabase } from '../lib/supabase';
import { ticketState, type TicketStatus } from '../lib/supportTickets';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Ticket = {
  id: string;
  subject: string;
  status: TicketStatus;
  updated_at: string;
  /** When they wrote and support has not answered yet. */
  waiting_since: string | null;
};

export default function SupportScreen() {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const userId = session?.user.id;

  const load = useCallback(async () => {
    setFailed(false);
    if (!userId) {
      setTickets([]);
      return;
    }
    const { data, error } = await supabase
      .from('support_tickets')
      .select('id,subject,status,updated_at,waiting_since')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });
    if (error) setFailed(true);
    else setTickets(data ?? []);
  }, [userId]);

  // On the way back too: a ticket may have just been opened or answered.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle}>الدعم</Text>
        <HeaderButton icon="add-circle-outline" label="تذكرة جديدة" color={colors.primaryInk} onPress={() => requireAccount('support', () => navigation.navigate('NewSupportTicket'))} />
      </View>

      {tickets === null && failed ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّل تذاكرك"
          subtitle="تأكد من اتصالك بالإنترنت"
          actionLabel="حاول مرة ثانية"
          onAction={load}
        />
      ) : tickets === null ? (
        <Text style={styles.emptyText}>جاري التحميل...</Text>
      ) : tickets.length === 0 && !failed ? (
        <EmptyState
          icon="chatbubbles-outline"
          title="ما عندك تذاكر دعم"
          subtitle="تواجه مشكلة أو عندك اقتراح؟ تواصل معنا وبنرد عليك."
          actionLabel="تواصل مع الدعم"
          onAction={() => requireAccount('support', () => navigation.navigate('NewSupportTicket'))}
        />
      ) : (
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryInk} />}
      >
          {failed ? <RetryRow text="ما قدرنا نحمّل تذاكرك" onRetry={load} /> : null}
          {tickets.map((t) => (
            <TouchableOpacity
              key={t.id}
              style={styles.row}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('SupportTicket', { ticketId: t.id })}
            >
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle} numberOfLines={1}>{t.subject}</Text>
                <Text style={styles.rowSubtitle}>{chatDay(Date.parse(t.updated_at))}</Text>
              </View>
              <StatusPill {...ticketState(t.status, !t.waiting_since)} />
              <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
            </TouchableOpacity>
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
  list: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl, flexGrow: 1 },
  emptyText: { color: colors.textMuted, textAlign: 'center', lineHeight: 20 },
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
  rowBody: { flex: 1, gap: 3 },
  rowTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  rowSubtitle: { color: colors.textMuted, fontSize: fontSize.base, textAlign: 'right' },
});
