import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SafeAreaView,
  View,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import Text from '../components/Text';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { fontSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import { useAppState } from '../context/AppState';
import { Alert } from '../lib/alert';
import ReportSheet from '../components/ReportSheet';
import type { RootStackParamList } from '../navigation/types';
import SendIcon from '../components/SendIcon';

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Route = RouteProp<RootStackParamList, 'TourGuideChat'>;

type GuideMessage = {
  id: string;
  sender_type: 'tourist' | 'guide';
  sender_id: string;
  body: string;
  created_at: string;
};

export default function TourGuideChatScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const myRole = route.params.asGuide ? 'guide' : 'tourist';
  const { notifications, markNotificationRead, blockUser, reportUser } = useAppState();
  const [otherUserId, setOtherUserId] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [messages, setMessages] = useState<GuideMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const listRef = useRef<FlatList<GuideMessage>>(null);

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    const { data, error } = await supabase
      .from('tour_guide_messages')
      .select('id,sender_type,sender_id,body,created_at')
      .eq('conversation_id', route.params.conversationId)
      .order('created_at', { ascending: true });
    if (error) {
      setLoadError(true);
      setLoading(false);
      return;
    }
    setMessages((data ?? []) as GuideMessage[]);
    setLoading(false);
  };

  useEffect(() => {
    load();

    // Live-update the thread so a guide's reply shows up while the tourist
    // still has the screen open, same postgres_changes pattern as
    // SupportTicketScreen.tsx for support_messages/support_tickets.
    const channel = supabase
      .channel(`tour-guide-chat-${route.params.conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'tour_guide_messages',
          filter: `conversation_id=eq.${route.params.conversationId}`,
        },
        (payload) => {
          const row = payload.new as GuideMessage;
          setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [route.params.conversationId]);

  useEffect(() => {
    let active = true;
    supabase
      .from('tour_guide_conversations')
      .select('tourist_user_id,guide:tour_guides(applicant_id)')
      .eq('id', route.params.conversationId)
      .maybeSingle()
      .then(({ data }) => {
        const row = data as unknown as { tourist_user_id: string; guide: { applicant_id: string | null } | null } | null;
        if (active) setOtherUserId((route.params.asGuide ? row?.tourist_user_id : row?.guide?.applicant_id) ?? null);
      });
    return () => {
      active = false;
    };
  }, [route.params.conversationId, route.params.asGuide]);

  const openOptions = () => {
    if (!otherUserId) return;
    Alert.alert(route.params.guideName, undefined, [
      { text: 'إبلاغ', onPress: () => setReportOpen(true) },
      {
        text: 'حظر',
        style: 'destructive',
        onPress: () =>
          Alert.alert(`حظر ${route.params.guideName}؟`, 'ما بيقدر يراسلك ولا تراسله بعد الحظر.', [
            { text: 'إلغاء', style: 'cancel' },
            {
              text: 'حظر',
              style: 'destructive',
              onPress: async () => {
                const { error } = await blockUser(otherUserId);
                if (error) Alert.alert('صار خطأ', error);
                else navigation.goBack();
              },
            },
          ]),
      },
      { text: 'إلغاء', style: 'cancel' },
    ]);
  };

  const submitReport = async (reason: string) => {
    setReportOpen(false);
    if (!otherUserId) return;
    const { error } = await reportUser(otherUserId, `محادثة مرشد: ${reason}`);
    Alert.alert(error ? 'صار خطأ' : 'تم الإرسال', error ?? 'وصل بلاغك، بنراجعه قريبًا.');
  };

  // The server sends one notification per conversation until it is read, so
  // having the chat open has to count as reading it.
  useEffect(() => {
    notifications.forEach((n) => {
      if (n.type === 'guide_message' && !n.read && n.data?.conversationId === route.params.conversationId) {
        markNotificationRead(n.id);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications, route.params.conversationId]);

  const send = async () => {
    const text = input.trim();
    if (!text || !session?.user.id || sending) return;
    setInput('');
    setSending(true);
    const { data, error } = await supabase
      .from('tour_guide_messages')
      .insert({
        conversation_id: route.params.conversationId,
        sender_type: myRole,
        sender_id: route.params.asGuide ? route.params.guideId : session.user.id,
        body: text,
      })
      .select('id,sender_type,sender_id,body,created_at')
      .single();
    setSending(false);
    if (error || !data) {
      setInput(text);
      Alert.alert(
        'تعذّر إرسال الرسالة',
        // 42501: row-level security refused it (a block, or a suspended guide).
        error?.code === '42501' ? 'ما تقدر تراسل هذا الحساب حاليًا.' : 'حاول مرة ثانية.'
      );
      return;
    }
    setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data as GuideMessage]));
    if (!route.params.asGuide) {
      maybeRequestPushPermission(session.user.id, 'انرسلت رسالتك. فعّل الإشعارات عشان يوصلك رد المرشد.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} activeOpacity={0.8} accessibilityLabel="رجوع" hitSlop={12}>
          <Ionicons name="arrow-forward" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle} numberOfLines={1}>{route.params.guideName}</Text>
          <Text style={styles.headerSubtitle}>{route.params.asGuide ? 'مسافر' : 'مرشد سياحي'}</Text>
        </View>
        {otherUserId ? (
          <TouchableOpacity onPress={openOptions} activeOpacity={0.8} hitSlop={12} accessibilityLabel="خيارات المحادثة">
            <Ionicons name="ellipsis-horizontal" size={20} color={colors.text} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 20 }} />
        )}
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : loadError ? (
          <View style={styles.loadingWrap}>
            <Text style={styles.emptyText}>تعذّر تحميل المحادثة</Text>
            <TouchableOpacity style={styles.retryBtn} activeOpacity={0.85} onPress={load}>
              <Text style={styles.retryBtnText}>إعادة المحاولة</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            keyboardShouldPersistTaps="handled"
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <Text style={styles.emptyText}>ابدأ المحادثة مع {route.params.guideName}</Text>
            }
            renderItem={({ item }) => {
              const mine = item.sender_type === myRole;
              return (
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleGuide]}>
                  <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{item.body}</Text>
                  <Text style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}>
                    {new Date(item.created_at).toLocaleTimeString('ar-SA-u-ca-gregory-nu-latn', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </Text>
                </View>
              );
            }}
          />
        )}

        <View style={styles.inputRow}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="اكتب رسالتك..."
            placeholderTextColor={colors.textFaint}
            style={styles.input}
            onSubmitEditing={send}
            textAlign="right"
            multiline
          />
          <TouchableOpacity
            style={[styles.sendBtn, (!input.trim() || sending) && { opacity: 0.5 }]}
            activeOpacity={0.85}
            disabled={!input.trim() || sending}
            onPress={send}
            accessibilityLabel="إرسال"
            hitSlop={8}
          >
            <SendIcon color={colors.textOnPrimary} />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <ReportSheet
        visible={reportOpen}
        title={`إبلاغ عن ${route.params.guideName}`}
        onClose={() => setReportOpen(false)}
        onSubmit={submitReport}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  emptyText: { color: colors.textMuted, textAlign: 'center', paddingHorizontal: spacing.xl },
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
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTextWrap: { flex: 1, alignItems: 'center' },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  headerSubtitle: { color: colors.textMuted, fontSize: fontSize.small, marginTop: 2 },
  list: { padding: spacing.lg, gap: spacing.sm },
  bubble: { maxWidth: '85%', borderRadius: radius.lg, padding: spacing.sm },
  bubbleMine: { alignSelf: 'flex-end', backgroundColor: colors.primary },
  bubbleGuide: { alignSelf: 'flex-start', backgroundColor: colors.surfaceAlt },
  bubbleText: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right' },
  bubbleTextMine: { color: colors.textOnPrimary },
  bubbleTime: { color: colors.textMuted, fontSize: fontSize.tiny, marginTop: spacing.xxs, textAlign: 'right' },
  bubbleTimeMine: { color: 'rgba(255,255,255,0.75)' },
  inputRow: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    minWidth: 0,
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
