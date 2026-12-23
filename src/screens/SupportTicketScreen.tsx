import React, { useEffect, useMemo, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import StatusPill from '../components/StatusPill';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { uniqueTopic } from '../lib/realtimeTopic';
import { Alert } from '../lib/alert';
import type { RootStackParamList } from '../navigation/types';
import SendIcon from '../components/SendIcon';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'SupportTicket'>;

type Ticket = { id: string; subject: string; status: 'open' | 'in_progress' | 'closed'; satisfaction: number | null };
type Message = { id: string; from_admin: boolean; text: string; created_at: string };

const STATUS_LABEL: Record<Ticket['status'], string> = { open: 'مفتوحة', in_progress: 'قيد المتابعة', closed: 'مغلقة' };

export default function SupportTicketScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const { data: t, error: ticketError } = await supabase
        .from('support_tickets')
        .select('id,subject,status,satisfaction')
        .eq('id', route.params.ticketId)
        .single();
      if (ticketError || !t) {
        setLoadError(true);
        return;
      }
      setTicket(t);
      const { data: m } = await supabase
        .from('support_messages')
        .select('id,from_admin,text,created_at')
        .eq('ticket_id', route.params.ticketId)
        .order('created_at', { ascending: true });
      setMessages(m ?? []);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();

    // Live-update the thread so a reply from support shows up while the
    // user still has the screen open, instead of only on next visit.
    const channel = supabase
      .channel(uniqueTopic(`support-ticket-${route.params.ticketId}`))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'support_messages', filter: `ticket_id=eq.${route.params.ticketId}` },
        (payload) => {
          const row = payload.new as Message;
          setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'support_tickets', filter: `id=eq.${route.params.ticketId}` },
        (payload) => {
          setTicket(payload.new as Ticket);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [route.params.ticketId]);

  const sendReply = async () => {
    if (!session?.user.id || !reply.trim()) return;
    setSending(true);
    const text = reply.trim();
    const { error } = await supabase
      .from('support_messages')
      .insert({ ticket_id: route.params.ticketId, author_id: session.user.id, from_admin: false, text });
    setSending(false);
    if (error) {
      Alert.alert('تعذّر إرسال الرد', 'حاول مرة ثانية.');
      return;
    }
    setReply('');
    load();
  };

  const submitRating = async (value: number) => {
    const prevRating = rating;
    setRating(value);
    const { error } = await supabase.from('support_tickets').update({ satisfaction: value }).eq('id', route.params.ticketId);
    if (error) {
      setRating(prevRating);
      Alert.alert('تعذّر إرسال التقييم', 'حاول مرة ثانية.');
    }
  };

  if (!ticket) {
    return (
      <SafeAreaView style={styles.container}>
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.primaryInk} />
          </View>
        ) : (
          <View style={styles.centerState}>
            <Text style={styles.loading}>{loadError ? 'تعذّر تحميل التذكرة' : 'ما لقينا هذي التذكرة'}</Text>
            {loadError ? (
              <TouchableOpacity style={styles.retryBtn} activeOpacity={0.85} onPress={load}>
                <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </SafeAreaView>
    );
  }

  const showRating = ticket.status === 'closed' && ticket.satisfaction == null && rating == null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1}>{ticket.subject}</Text>
        <HeaderSpacer />
      </View>
      <View style={styles.statusLine}>
        <StatusPill tone={ticket.status === 'closed' ? 'done' : 'waiting'} label={STATUS_LABEL[ticket.status]} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          {messages.map((m) => (
            <View key={m.id} style={[styles.bubble, m.from_admin ? styles.bubbleAdmin : styles.bubbleUser]}>
              <Text style={[styles.bubbleText, m.from_admin && { color: colors.text }]}>{m.text}</Text>
              <Text style={[styles.bubbleTime, m.from_admin && { color: colors.textMuted }]}>
                {new Date(m.created_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn')}
              </Text>
            </View>
          ))}

          {showRating ? (
            <View style={styles.ratingCard}>
              <Text style={styles.ratingTitle}>قيّم تجربتك مع الدعم</Text>
              <View style={styles.ratingStars}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <TouchableOpacity key={n} onPress={() => submitRating(n)} accessibilityLabel={`تقييم ${n} من 5`} hitSlop={6}>
                    <Ionicons name="star" size={iconSize.lg} color={colors.accentDark} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}
          {ticket.status === 'closed' && (ticket.satisfaction != null || rating != null) ? (
            <Text style={styles.thanksText}>شكرًا لتقييمك!</Text>
          ) : null}
        </ScrollView>

        {ticket.status !== 'closed' ? (
          <View style={styles.replyRow}>
            <TextInput
              value={reply}
              onChangeText={setReply}
              placeholder="اكتب ردّك..."
              placeholderTextColor={colors.textFaint}
              style={styles.replyInput}
              multiline
            />
            <TouchableOpacity
              style={[styles.sendBtn, (!reply.trim() || sending) && { opacity: 0.5 }]}
              activeOpacity={0.85}
              disabled={!reply.trim() || sending}
              onPress={sendReply}
             accessibilityLabel="إرسال"
              hitSlop={8}>
              <SendIcon color={colors.textOnPrimary} />
            </TouchableOpacity>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  loading: { color: colors.textMuted, textAlign: 'center' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl },
  retryBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  retryBtnText: { color: colors.textOnPrimary, fontSize: fontSize.body, fontWeight: '700' },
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
  statusLine: { alignItems: 'center', paddingVertical: spacing.sm },
  body: { padding: spacing.lg, gap: spacing.sm },
  bubble: { maxWidth: '85%', borderRadius: radius.lg, padding: spacing.sm },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  bubbleAdmin: { alignSelf: 'flex-start', backgroundColor: colors.surfaceAlt },
  bubbleText: { color: colors.textOnPrimary, fontSize: fontSize.bodyLg, textAlign: 'right' },
  bubbleTime: { color: 'rgba(255,255,255,0.75)', fontSize: fontSize.tiny, marginTop: spacing.xxs, textAlign: 'right' },
  ratingCard: {
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.card,
    padding: spacing.lg,
    marginTop: spacing.md,
  },
  ratingTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700' },
  ratingStars: { flexDirection: 'row-reverse', gap: spacing.sm },
  thanksText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginTop: spacing.md },
  replyRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  replyInput: {
    flex: 1,
    maxHeight: 100,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.bodyLg,
    color: colors.text,
    textAlign: 'right',
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
