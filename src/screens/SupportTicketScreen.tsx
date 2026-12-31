import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  SafeAreaView,
  View,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import Text from '../components/Text';
import BackButton, { HeaderSpacer } from '../components/BackButton';
import StatusPill from '../components/StatusPill';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { messageTime } from '../lib/chatTime';
import { supabase } from '../lib/supabase';
import { ticketState, type TicketStatus } from '../lib/supportTickets';
import { insertOnce } from '../lib/insertOnce';
import { onReturn, uniqueTopic } from '../lib/realtimeTopic';
import { Alert } from '../lib/alert';
import type { RootStackParamList } from '../navigation/types';
import SendIcon from '../components/SendIcon';
import EmptyState from '../components/EmptyState';
import NotFound from '../components/NotFound';
import RetryRow from '../components/RetryRow';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'SupportTicket'>;

type Ticket = { id: string; subject: string; status: TicketStatus; satisfaction: number | null };
type Message = { id: string; from_admin: boolean; text: string; created_at: string };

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
  const threadRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [ticketRes, messagesRes] = await Promise.all([
        supabase.from('support_tickets').select('id,subject,status,satisfaction').eq('id', route.params.ticketId).single(),
        supabase
          .from('support_messages')
          .select('id,from_admin,text,created_at')
          .eq('ticket_id', route.params.ticketId)
          .order('created_at', { ascending: true }),
      ]);
      if (ticketRes.data) setTicket(ticketRes.data);
      if (messagesRes.data) setMessages(messagesRes.data);
      setLoadError(!!ticketRes.error || !!messagesRes.error);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  // A reply that came while the phone was locked never reaches the live channel.
  useFocusEffect(
    useCallback(() => {
      void load();
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => sub.remove();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [route.params.ticketId])
  );

  useEffect(() => {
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
      .subscribe(onReturn(() => void load()));

    return () => {
      supabase.removeChannel(channel);
    };
  }, [route.params.ticketId]);

  const sendReply = async () => {
    if (!session?.user.id || !reply.trim()) return;
    setSending(true);
    const text = reply.trim();
    const { error } = await insertOnce(
      'support_messages',
      { ticket_id: route.params.ticketId, author_id: session.user.id, from_admin: false, text },
      'id'
    );
    setSending(false);
    if (error) {
      // The server says why itself: too long, or too many today.
      Alert.alert('ما انرسل ردك', error.code === 'P0001' ? error.message : 'تأكد من اتصالك وحاول مرة ثانية.');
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
      Alert.alert('ما انرسل تقييمك', 'تأكد من اتصالك وحاول مرة ثانية.');
    }
  };

  if (!ticket) {
    return (
      <NotFound
        title={loadError ? 'ما قدرنا نحمّل التذكرة' : 'ما لقينا التذكرة'}
        subtitle={loadError ? 'تأكد من اتصالك بالإنترنت وحاول مرة ثانية' : undefined}
        loading={loading}
        onRetry={loadError ? load : undefined}
      />
    );
  }

  const answered = messages.length > 0 && messages[messages.length - 1].from_admin;
  const showRating = ticket.status === 'closed' && ticket.satisfaction == null && rating == null;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1}>{ticket.subject}</Text>
        <HeaderSpacer />
      </View>
      <View style={styles.statusLine}>
        <StatusPill {...ticketState(ticket.status, answered)} />
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={threadRef}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => threadRef.current?.scrollToEnd({ animated: false })}
        >
          {messages.length === 0 && loading ? <ActivityIndicator color={colors.primaryInk} /> : null}
          {loadError && messages.length === 0 ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="ما قدرنا نحمّل الرسائل"
              subtitle="تأكد من اتصالك بالإنترنت"
              actionLabel="حاول مرة ثانية"
              onAction={load}
            />
          ) : loadError ? (
            <RetryRow text="ما قدرنا نحمّل الرسائل" onRetry={load} />
          ) : null}
          {messages.map((m) => (
            <View key={m.id} style={[styles.bubble, m.from_admin ? styles.bubbleAdmin : styles.bubbleUser]}>
              <Text style={[styles.bubbleText, m.from_admin && { color: colors.text }]}>{m.text}</Text>
              <Text style={[styles.bubbleTime, m.from_admin && { color: colors.textMuted }]}>
                {messageTime(m.created_at)}
              </Text>
            </View>
          ))}

          {showRating ? (
            <View style={styles.ratingCard}>
              <Text style={styles.ratingTitle}>قيّم تجربتك مع الدعم</Text>
              <View style={styles.ratingStars}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <TouchableOpacity key={n} onPress={() => submitRating(n)} accessibilityLabel={`تقييم ${n} من 5`} hitSlop={6}>
                    <Ionicons name="star-outline" size={iconSize.xl} color={colors.accentDark} />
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
        ) : (
          <View style={styles.closedRow}>
            <Text style={styles.closedText}>هذي التذكرة مغلقة. باقي عندك شي؟</Text>
            <TouchableOpacity style={styles.newBtn} activeOpacity={0.85} onPress={() => navigation.navigate('NewSupportTicket')}>
              <Text style={styles.newBtnText}>افتح تذكرة جديدة</Text>
            </TouchableOpacity>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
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
  body: { flexGrow: 1, padding: spacing.lg, gap: spacing.sm },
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
  closedRow: {
    flexDirection: 'row-reverse',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  closedText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', flexShrink: 1 },
  newBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.button, backgroundColor: colors.primarySoft },
  newBtnText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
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
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
