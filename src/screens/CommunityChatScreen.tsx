import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState as DeviceState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import CommunityCity from '../components/CommunityCity';
import CopyCommunityLink from '../components/CopyCommunityLink';
import IconTile from '../components/IconTile';
import NotFound from '../components/NotFound';
import ReportButton from '../components/ReportButton';
import SendIcon from '../components/SendIcon';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { useContentReport } from '../hooks/useContentReport';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { Alert } from '../lib/alert';
import { countOf, MEMBERS, timeAgo } from '../lib/arabicCount';
import { clockTime } from '../lib/chatTime';
import { PHOTO_TEXT, pickAndUploadCommunityPhoto, removeCommunityPhoto, signCommunityPhotos } from '../lib/communityMedia';
import { setOpenChat } from '../lib/openChat';
import { storePendingCommunityId } from '../lib/pendingDeepLink';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import { uniqueTopic } from '../lib/realtimeTopic';
import { supabase } from '../lib/supabase';
import type { Community, CommunityMessage } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Route = RouteProp<RootStackParamList, 'CommunityChat'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const PAGE_SIZE = 50;

function mapRow(row: any): CommunityMessage {
  return {
    id: row.id,
    communityId: row.community_id,
    fromId: row.from_id,
    text: row.text,
    at: new Date(row.at).getTime(),
    imagePath: row.image_path ?? null,
    replyTo: row.reply_to ?? null,
  };
}

/** Newest first, without repeats: a message can arrive live and from a reload. */
function merge(a: CommunityMessage[], b: CommunityMessage[]): CommunityMessage[] {
  const byId = new Map([...a, ...b].map((m) => [m.id, m]));
  return Array.from(byId.values()).sort((x, y) => y.at - x.at);
}

export default function CommunityChatScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<Route>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { communities, communitiesLoading, joinCommunity, leaveCommunity, reportCommunityMember } = useAppState();
  const report = useContentReport();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [menuOpen, setMenuOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  const [members, setMembers] = useState<{ id: string; name: string }[] | null>(null);

  const community = communities.find((c) => c.id === route.params.communityId);

  if (!community) {
    if (communitiesLoading) {
      return (
        <SafeAreaView style={[styles.container, styles.center]}>
          <ActivityIndicator color={colors.primaryInk} />
        </SafeAreaView>
      );
    }
    return <NotFound title="ما لقينا المجتمع" />;
  }

  const join = () =>
    requireAccount(
      'community',
      async () => {
        if (joining) return;
        setJoining(true);
        const { error } = await joinCommunity(community.id);
        setJoining(false);
        if (error) Alert.alert('صار خطأ', error);
      },
      () => storePendingCommunityId(community.id)
    );

  const leave = () => {
    setMenuOpen(false);
    Alert.alert(`مغادرة ${community.name}؟`, 'رسائلك السابقة تبقى، وتقدر ترجع تنضم في أي وقت.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'مغادرة',
        style: 'destructive',
        onPress: async () => {
          const { error } = await leaveCommunity(community.id);
          if (error) Alert.alert('صار خطأ', error);
        },
      },
    ]);
  };

  const openMenu = async () => {
    setMenuOpen(true);
    const { data } = await supabase
      .from('community_members')
      .select('profile_id, profiles(name)')
      .eq('community_id', community.id)
      .order('joined_at', { ascending: false })
      .limit(200);
    setMembers((data ?? []).map((m: any) => ({ id: m.profile_id, name: m.profiles?.name ?? 'عضو' })));
  };

  const reportMember = (member: { id: string; name: string }) => {
    setMenuOpen(false);
    report.open({
      userId: member.id,
      name: member.name,
      label: member.name,
      submit: (reason) => reportCommunityMember(community.id, member.id, reason),
    });
  };

  const others = (members ?? []).filter((m) => m.id !== profile?.id);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <BackButton onPress={() => navigation.goBack()} />
        {community.joined ? (
          <>
            <IconTile emoji={community.emoji} color={community.color} size={40} />
            <View style={styles.headerTextWrap}>
              <Text style={styles.headerTitle} numberOfLines={1}>{community.name}</Text>
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {countOf(community.memberCount, MEMBERS)}
                {community.myRole === 'moderator' ? ' · أنت مشرف' : ''}
              </Text>
            </View>
            <HeaderButton icon="ellipsis-horizontal" label="خيارات المجموعة" onPress={openMenu} />
          </>
        ) : null}
      </View>

      {community.joined ? (
        <Conversation key={community.id} community={community} />
      ) : (
        <Welcome community={community} signedIn={!!profile} joining={joining} onJoin={join} />
      )}

      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
          <Pressable style={styles.menuSheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.menuTitle}>{community.name}</Text>
            {community.tagline ? <Text style={styles.menuTagline}>{community.tagline}</Text> : null}
            <CopyCommunityLink communityId={community.id} style={{ marginTop: spacing.md }} />
            <Text style={styles.menuSection}>الأعضاء</Text>
            <ScrollView style={styles.memberList}>
              {members === null ? (
                <ActivityIndicator color={colors.primaryInk} style={styles.menuLoading} />
              ) : others.length === 0 ? (
                <Text style={styles.emptyText}>ما فيه أعضاء غيرك للحين</Text>
              ) : (
                others.map((m) => (
                  <View key={m.id} style={styles.memberRow}>
                    <TouchableOpacity
                      style={styles.memberNameWrap}
                      activeOpacity={0.7}
                      onPress={() => {
                        setMenuOpen(false);
                        navigation.navigate('UserProfile', { userId: m.id });
                      }}
                    >
                      <Text style={styles.memberName} numberOfLines={1}>{m.name}</Text>
                    </TouchableOpacity>
                    <ReportButton onPress={() => reportMember(m)} />
                  </View>
                ))
              )}
            </ScrollView>
            <TouchableOpacity style={styles.leaveButton} activeOpacity={0.8} accessibilityRole="button" onPress={leave}>
              <Text style={styles.leaveText}>مغادرة المجموعة</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {report.sheet}
    </SafeAreaView>
  );
}

/** What someone sees before joining: what the group is, who's in it and what they talk about. */
function Welcome({
  community,
  signedIn,
  joining,
  onJoin,
}: {
  community: Community;
  signedIn: boolean;
  joining: boolean;
  onJoin: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [preview, setPreview] = useState<{ id: string; first_name: string; body: string; sent_at: string }[] | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    supabase.rpc('community_preview', { _community_id: community.id }).then(({ data, error }) => {
      // Before 0086 there is no preview: the section stays hidden.
      if (!cancelled && !error) setPreview((data as any[]) ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [community.id, signedIn]);

  return (
    <>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.welcome}>
        <View style={styles.intro}>
          <IconTile emoji={community.emoji} color={community.color} size={88} />
          <Text style={styles.introName}>{community.name}</Text>
          {community.tagline ? <Text style={styles.introTagline}>{community.tagline}</Text> : null}
          {community.memberCount > 0 ? <Text style={styles.introCount}>{countOf(community.memberCount, MEMBERS)}</Text> : null}
          <CopyCommunityLink communityId={community.id} />
        </View>

        {!signedIn || preview ? (
          <View style={styles.previewWrap}>
            <Text style={styles.previewTitle}>آخر السوالف</Text>
            {!signedIn ? (
              <Text style={styles.previewNote}>سجّل حساب مجاني عشان تشوف وش يقولون.</Text>
            ) : preview!.length === 0 ? (
              <Text style={styles.previewNote}>للحين ما بدت السوالف. انضم وابدأ أول سؤال.</Text>
            ) : (
              [...preview!].reverse().map((m) => (
                <View key={m.id} style={[styles.bubble, styles.bubbleOther]}>
                  <View style={styles.senderRow}>
                    <Text style={styles.senderName}>{m.first_name}</Text>
                    <Text style={styles.time}>{timeAgo(new Date(m.sent_at).getTime())}</Text>
                  </View>
                  <Text style={styles.bubbleText}>{m.body}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {community.destinationId ? <CommunityCity destinationId={community.destinationId} /> : null}
      </ScrollView>
      <View style={styles.joinBar}>
        <TouchableOpacity style={styles.joinButton} activeOpacity={0.85} accessibilityRole="button" disabled={joining} onPress={onJoin}>
          {joining ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.joinButtonText}>انضم للمجموعة</Text>}
        </TouchableOpacity>
      </View>
    </>
  );
}

function Conversation({ community }: { community: Community }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { notifications, markNotificationRead, loadNotifications, reportCommunityMessage } = useAppState();
  const { destinations } = useContent();
  const { profile } = useAuth();
  const report = useContentReport();
  const isFocused = useIsFocused();
  const meId = profile?.id;
  const [tab, setTab] = useState<'chat' | 'city'>('chat');
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  // Quoted messages that are older than what's loaded.
  const [quoted, setQuoted] = useState<Record<string, CommunityMessage>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const loadingOlder = useRef(false);
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState<CommunityMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);

  const city = destinations.find((d) => d.id === community.destinationId);

  const page = useCallback(
    (before?: number) => {
      let query = supabase.from('community_messages').select('*').eq('community_id', community.id);
      if (before) query = query.lt('at', new Date(before).toISOString());
      return query.order('at', { ascending: false }).limit(PAGE_SIZE);
    },
    [community.id]
  );

  const loadLatest = useCallback(async () => {
    const { data, error } = await page();
    setLoading(false);
    setFailed(!!error);
    if (!data) return;
    setMessages((prev) => merge(prev, data.map(mapRow)));
    setHasOlder((prev) => prev || data.length === PAGE_SIZE);
  }, [page]);

  const loadOlder = async () => {
    if (!hasOlder || loadingOlder.current || messages.length === 0) return;
    loadingOlder.current = true;
    const { data } = await page(messages[messages.length - 1].at);
    loadingOlder.current = false;
    if (!data) return;
    setHasOlder(data.length === PAGE_SIZE);
    setMessages((prev) => merge(prev, data.map(mapRow)));
  };

  // Messages sent while the phone was locked never reach the live channel, so
  // catch up on every return.
  useFocusEffect(
    useCallback(() => {
      setOpenChat(community.id);
      loadLatest();
      const sub = DeviceState.addEventListener('change', (state) => {
        setOpenChat(state === 'active' ? community.id : null);
        if (state === 'active') {
          loadLatest();
          loadNotifications();
        }
      });
      return () => {
        setOpenChat(null);
        sub.remove();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [community.id, loadLatest])
  );

  useEffect(() => {
    const channel = supabase
      .channel(uniqueTopic(`community-chat-${community.id}`))
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'community_messages', filter: `community_id=eq.${community.id}` },
        (payload) => setMessages((prev) => merge(prev, [mapRow(payload.new)]))
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [community.id]);

  // Names, photo links and quoted messages the list needs and doesn't have yet.
  useEffect(() => {
    let cancelled = false;
    const byId = new Set(messages.map((m) => m.id));
    const shown = [...messages, ...Object.values(quoted)];
    const nameIds = [...new Set(shown.map((m) => m.fromId))].filter((id) => !(id in names));
    const paths = messages.map((m) => m.imagePath).filter((p): p is string => !!p && !photos[p]);
    const quotes = [...new Set(messages.map((m) => m.replyTo))].filter((id): id is string => !!id && !byId.has(id) && !quoted[id]);
    if (nameIds.length > 0) {
      supabase.from('profiles').select('id,name').in('id', nameIds).then(({ data }) => {
        if (cancelled || !data) return;
        setNames((prev) => ({ ...prev, ...Object.fromEntries(nameIds.map((id) => [id, 'عضو'])), ...Object.fromEntries(data.map((p: any) => [p.id, p.name])) }));
      });
    }
    if (paths.length > 0) {
      signCommunityPhotos(paths).then((urls) => {
        if (!cancelled && Object.keys(urls).length > 0) setPhotos((prev) => ({ ...prev, ...urls }));
      });
    }
    if (quotes.length > 0) {
      supabase.from('community_messages').select('*').in('id', quotes).then(({ data }) => {
        if (!cancelled && data?.length) setQuoted((prev) => ({ ...prev, ...Object.fromEntries(data.map((r) => [r.id, mapRow(r)])) }));
      });
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, quoted]);

  // The server sends one reply alert per person until it is read, so having the
  // group open has to count as reading it.
  useEffect(() => {
    if (!isFocused) return;
    notifications.forEach((n) => {
      if (n.type === 'community_reply' && !n.read && n.data?.communityId === community.id) markNotificationRead(n.id);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications, isFocused, community.id]);

  const post = async (row: { text: string; image_path?: string }) => {
    const { data, error } = await supabase
      .from('community_messages')
      .insert({ community_id: community.id, from_id: meId, ...row, ...(replyTo ? { reply_to: replyTo.id } : {}) })
      .select()
      .single();
    if (error || !data) return false;
    setMessages((prev) => merge(prev, [mapRow(data)]));
    setReplyTo(null);
    if (meId) void maybeRequestPushPermission(meId, 'انرسلت رسالتك. فعّل الإشعارات عشان يوصلك خبر إذا أحد رد عليك.');
    return true;
  };

  const send = async () => {
    const text = input.trim();
    if (!text || !meId || sending) return;
    setInput('');
    setSending(true);
    const sent = await post({ text });
    setSending(false);
    if (!sent) {
      setInput(text);
      Alert.alert('تعذّر إرسال الرسالة', 'حاول مرة ثانية.');
    }
  };

  const sendPhoto = async () => {
    if (!meId || !community.mediaKey || uploading) return;
    setUploading(true);
    try {
      const path = await pickAndUploadCommunityPhoto(community.mediaKey, meId);
      if (path && !(await post({ text: PHOTO_TEXT, image_path: path }))) {
        void removeCommunityPhoto(path);
        throw new Error('not sent');
      }
    } catch {
      Alert.alert('تعذّر إرسال الصورة', 'تأكد من الاتصال وحاول مرة ثانية.');
    } finally {
      setUploading(false);
    }
  };

  const nameOf = (message: CommunityMessage) => (message.fromId === meId ? 'أنت' : names[message.fromId] ?? 'عضو');

  const startReply = (message: CommunityMessage) => {
    setReplyTo(message);
    inputRef.current?.focus();
  };

  const confirmDelete = (message: CommunityMessage) =>
    Alert.alert('حذف رسالتك؟', 'تنحذف من المجموعة عند الجميع.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: async () => {
          // Without `select` a refused delete looks the same as a done one.
          const { data } = await supabase.from('community_messages').delete().eq('id', message.id).select('id');
          if (!data?.length) {
            Alert.alert('تعذّر حذف الرسالة', 'حاول مرة ثانية.');
            return;
          }
          if (message.imagePath) void removeCommunityPhoto(message.imagePath);
          setMessages((prev) => prev.filter((m) => m.id !== message.id));
          setReplyTo((prev) => (prev?.id === message.id ? null : prev));
        },
      },
    ]);

  const reportMessage = (message: CommunityMessage) =>
    report.open({
      userId: message.fromId,
      name: nameOf(message),
      label: 'الرسالة',
      submit: (reason) => reportCommunityMessage(community.id, message.id, reason),
    });

  const shown = messages.filter((m) => !report.isBlocked(m.fromId));
  const findQuoted = (id: string | null) => (id ? messages.find((m) => m.id === id) ?? quoted[id] : undefined);

  const renderMessage = (item: CommunityMessage) => {
    const mine = item.fromId === meId;
    const quote = findQuoted(item.replyTo);
    const url = item.imagePath ? photos[item.imagePath] : undefined;
    return (
      <View style={[styles.message, mine && styles.messageMine]}>
        <Pressable
          style={[styles.bubble, mine ? styles.bubbleMe : styles.bubbleOther]}
          onLongPress={mine ? (community.mediaKey ? () => confirmDelete(item) : undefined) : () => reportMessage(item)}
        >
          {!mine ? (
            <View style={styles.senderRow}>
              <Text style={styles.senderName}>{nameOf(item)}</Text>
              <ReportButton onPress={() => reportMessage(item)} />
            </View>
          ) : null}
          {quote && !report.isBlocked(quote.fromId) ? (
            <View style={[styles.quote, mine && styles.quoteMine]}>
              <Text style={[styles.quoteName, mine && styles.bubbleTextMe]} numberOfLines={1}>{nameOf(quote)}</Text>
              <Text style={[styles.quoteText, mine && styles.bubbleTextMe]} numberOfLines={2}>{quote.text}</Text>
            </View>
          ) : null}
          {item.imagePath ? (
            url ? (
              <TouchableOpacity activeOpacity={0.9} accessibilityLabel="فتح الصورة" onPress={() => setOpenPhoto(url)}>
                <Image source={{ uri: url }} style={styles.photo} resizeMode="cover" />
              </TouchableOpacity>
            ) : (
              <View style={[styles.photo, styles.center]}>
                <Ionicons name="image-outline" size={iconSize.lg} color={colors.textFaint} />
              </View>
            )
          ) : (
            <Text style={[styles.bubbleText, mine && styles.bubbleTextMe]}>{item.text}</Text>
          )}
        </Pressable>
        <View style={[styles.under, mine && styles.underMine]}>
          <Text style={styles.time}>{clockTime(item.at)}</Text>
          {!mine && community.mediaKey ? (
            <TouchableOpacity hitSlop={12} activeOpacity={0.7} accessibilityRole="button" onPress={() => startReply(item)}>
              <Text style={styles.replyLink}>رد</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <>
      {city ? (
        <View style={styles.tabs}>
          {([['chat', 'السوالف'], ['city', `دليل ${city.name}`]] as const).map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={[styles.tab, tab === key && styles.tabActive]}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === key }}
              onPress={() => setTab(key)}
            >
              <Text style={[styles.tabText, tab === key && styles.tabTextActive]} numberOfLines={1}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}

      {tab === 'city' && city ? (
        <ScrollView showsVerticalScrollIndicator={false}>
          <CommunityCity destinationId={city.id} />
        </ScrollView>
      ) : (
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {loading && messages.length === 0 ? (
            <View style={[styles.flex, styles.center]}>
              <ActivityIndicator color={colors.primaryInk} />
            </View>
          ) : shown.length === 0 ? (
            <View style={[styles.flex, styles.center]}>
              <Text style={styles.emptyText}>{failed ? 'تعذّر تحميل السوالف. تأكد من الاتصال.' : 'ابدأ أول سالفة في المجموعة'}</Text>
              {failed ? (
                <TouchableOpacity hitSlop={12} onPress={loadLatest}>
                  <Text style={styles.replyLink}>إعادة المحاولة</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            <FlatList
              keyboardShouldPersistTaps="handled"
              data={shown}
              keyExtractor={(item) => item.id}
              inverted
              onEndReached={loadOlder}
              onEndReachedThreshold={0.5}
              contentContainerStyle={styles.list}
              renderItem={({ item }) => renderMessage(item)}
            />
          )}

          {replyTo ? (
            <View style={styles.replyBar}>
              <View style={styles.replyBarText}>
                <Text style={styles.quoteName} numberOfLines={1}>رد على {nameOf(replyTo)}</Text>
                <Text style={styles.quoteText} numberOfLines={1}>{replyTo.text}</Text>
              </View>
              <TouchableOpacity hitSlop={12} accessibilityRole="button" accessibilityLabel="إلغاء الرد" onPress={() => setReplyTo(null)}>
                <Ionicons name="close" size={iconSize.md} color={colors.textMuted} />
              </TouchableOpacity>
            </View>
          ) : null}
          <View style={styles.inputRow}>
            <TextInput
              ref={inputRef}
              style={styles.input}
              placeholder="اكتب سؤالك أو تجربتك..."
              placeholderTextColor={colors.textFaint}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={send}
              maxLength={2000}
              textAlign="right"
            />
            {community.mediaKey ? (
              <TouchableOpacity style={styles.attachButton} onPress={sendPhoto} activeOpacity={0.8} disabled={uploading} hitSlop={6} accessibilityLabel="إرسال صورة">
                {uploading ? (
                  <ActivityIndicator size="small" color={colors.primaryInk} />
                ) : (
                  <Ionicons name="image-outline" size={iconSize.lg} color={colors.textMuted} />
                )}
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.sendButton} onPress={send} activeOpacity={0.8} disabled={sending} accessibilityLabel="إرسال" hitSlop={8}>
              <SendIcon color={colors.textOnPrimary} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}

      <Modal visible={!!openPhoto} transparent animationType="fade" onRequestClose={() => setOpenPhoto(null)}>
        <Pressable style={styles.photoBackdrop} accessibilityLabel="إغلاق الصورة" onPress={() => setOpenPhoto(null)}>
          {openPhoto ? <Image source={{ uri: openPhoto }} style={styles.photoFull} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
      {report.sheet}
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  headerTextWrap: { flex: 1, alignItems: 'flex-end' },
  headerTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700' },
  headerSubtitle: { color: colors.textMuted, fontSize: fontSize.small, marginTop: 2 },
  tabs: {
    flexDirection: 'row-reverse',
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: spacing.xs,
    gap: spacing.xs,
    borderRadius: radius.button,
    backgroundColor: colors.surfaceAlt,
  },
  tab: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.tag, paddingHorizontal: spacing.sm },
  tabActive: { backgroundColor: colors.surface },
  tabText: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600' },
  tabTextActive: { color: colors.primaryInk, fontWeight: '700' },
  welcome: { paddingBottom: spacing.xl },
  intro: { alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  introName: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', textAlign: 'center' },
  introTagline: { color: colors.textMuted, fontSize: fontSize.bodyLg, textAlign: 'center', lineHeight: 22 },
  introCount: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '600', marginBottom: spacing.xs },
  previewWrap: {
    marginHorizontal: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.card,
    backgroundColor: colors.surfaceAlt,
  },
  previewTitle: { color: colors.text, fontSize: fontSize.subtitle, fontWeight: '700', textAlign: 'right', marginBottom: spacing.sm },
  previewNote: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'right', lineHeight: 20 },
  joinBar: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  joinButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderRadius: radius.button },
  joinButtonText: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700' },
  list: { padding: spacing.lg },
  emptyText: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', padding: spacing.md },
  message: { maxWidth: '82%', alignSelf: 'flex-start', marginBottom: spacing.sm },
  messageMine: { alignSelf: 'flex-end' },
  bubble: { padding: spacing.md, borderRadius: radius.md },
  bubbleOther: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xs },
  bubbleMe: { backgroundColor: colors.primary, marginBottom: spacing.xs },
  senderRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: 2 },
  senderName: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right' },
  bubbleText: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 20 },
  bubbleTextMe: { color: colors.textOnPrimary },
  quote: {
    borderRightWidth: 3,
    borderRightColor: colors.primaryInk,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginBottom: spacing.xs,
  },
  quoteMine: { borderRightColor: colors.textOnPrimary, backgroundColor: 'rgba(255,255,255,0.16)' },
  quoteName: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right' },
  quoteText: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  photo: { width: 200, height: 200, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  photoBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' },
  photoFull: { width: '100%', height: '80%' },
  under: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.xs },
  underMine: { justifyContent: 'flex-end' },
  time: { color: colors.textFaint, fontSize: fontSize.small },
  replyLink: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  replyBar: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  replyBarText: { flex: 1 },
  inputRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.surface,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
  },
  attachButton: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuBackdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  menuSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    padding: spacing.xl,
    maxHeight: '75%',
  },
  menuTitle: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', textAlign: 'center' },
  menuTagline: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center', marginTop: spacing.xs },
  menuSection: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right', marginTop: spacing.lg },
  menuLoading: { padding: spacing.lg },
  memberList: { flexGrow: 0, flexShrink: 1 },
  memberRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  memberNameWrap: { flex: 1, minHeight: 44, justifyContent: 'center' },
  memberName: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
  leaveButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.md },
  leaveText: { color: colors.redDark, fontSize: fontSize.body, fontWeight: '700' },
});
