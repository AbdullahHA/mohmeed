import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../components/Text';
import BackButton, { HeaderButton } from '../components/BackButton';
import BottomSheet from '../components/BottomSheet';
import ChatHeader from '../components/chat/ChatHeader';
import ChatThread from '../components/chat/ChatThread';
import CommunityCity from '../components/CommunityCity';
import CopyCommunityLink from '../components/CopyCommunityLink';
import DangerButton from '../components/DangerButton';
import IconTile from '../components/IconTile';
import NotFound from '../components/NotFound';
import PersonAvatar from '../components/PersonAvatar';
import ReportButton from '../components/ReportButton';
import SegmentedTabs from '../components/SegmentedTabs';
import SwitchRow from '../components/SwitchRow';
import { PersonName } from '../components/TeamBadge';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../theme/colors';
import { useAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { useContent } from '../context/ContentContext';
import { useTheme } from '../context/ThemeContext';
import { useChat } from '../hooks/useChat';
import { useContentReport } from '../hooks/useContentReport';
import { useMuteChat } from '../hooks/useMuteChat';
import type { Person } from '../hooks/usePeople';
import { useRequireAccount } from '../hooks/useRequireAccount';
import { Alert } from '../lib/alert';
import { countOf, MEMBERS, timeAgo } from '../lib/arabicCount';
import { PHOTO_TEXT, pickAndUploadChatPhoto } from '../lib/chatMedia';
import { messagePreview } from '../lib/messagePreview';
import { storePendingCommunityId } from '../lib/pendingDeepLink';
import { maybeRequestPushPermission } from '../lib/pushNotifications';
import { supabase } from '../lib/supabase';
import type { Community } from '../types';
import type { RootStackParamList } from '../navigation/types';

type Nav = NativeStackNavigationProp<RootStackParamList>;

const MEMBERS_PAGE = 100;

export default function CommunityChatScreen() {
  const navigation = useNavigation<Nav>();
  const { communityId } = useRoute<RouteProp<RootStackParamList, 'CommunityChat'>>().params;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { communities, communitiesLoading, communitiesFailed, loadCommunities, joinCommunity } = useAppState();
  const { profile } = useAuth();
  const { requireAccount } = useRequireAccount();
  const [joining, setJoining] = useState(false);

  const community = communities.find((c) => c.id === communityId);

  // A community opened after this list was read (their request was just accepted) isn't in it yet.
  const [lookedAgain, setLookedAgain] = useState(false);
  const missing = !community && !communitiesLoading && !communitiesFailed;
  useEffect(() => {
    if (!missing || lookedAgain) return;
    void loadCommunities().finally(() => setLookedAgain(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, lookedAgain]);

  if (!community) {
    const looking = communitiesLoading || (missing && !lookedAgain);
    return communitiesFailed || looking ? (
      <NotFound title="ما فيه نت" subtitle="تأكد من اتصالك وحاول مرة ثانية" loading={looking} onRetry={loadCommunities} />
    ) : (
      <NotFound title="ما لقينا المجتمع" />
    );
  }

  if (community.joined) return <Conversation key={community.id} community={community} />;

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

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.bareHeader}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Welcome community={community} signedIn={!!profile} joining={joining} onJoin={join} />
    </SafeAreaView>
  );
}

/** What someone sees before joining: what the community is, who's in it and what they talk about. */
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
  const [failed, setFailed] = useState(false);

  const loadPreview = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.rpc('community_preview', { _community_id: community.id });
    if (error) setFailed(true);
    else setPreview((data as any[] | null) ?? []);
  }, [community.id]);
  useEffect(() => {
    if (signedIn) void loadPreview();
  }, [signedIn, loadPreview]);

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

        {!signedIn || preview || failed ? (
          <View style={styles.previewWrap}>
            <Text style={styles.previewTitle}>آخر المحادثات</Text>
            {!signedIn ? (
              <Text style={styles.previewNote}>سجّل حساب مجاني عشان تشوف وش يقولون.</Text>
            ) : !preview ? (
              <TouchableOpacity style={styles.retry} activeOpacity={0.7} accessibilityRole="button" onPress={loadPreview}>
                <Text style={styles.previewNote}>ما قدرنا نحمّلها. </Text>
                <Text style={styles.retryText}>إعادة المحاولة</Text>
              </TouchableOpacity>
            ) : preview.length === 0 ? (
              <Text style={styles.previewNote}>ما بدت المحادثة للحين. انضم واسأل أول سؤال.</Text>
            ) : (
              [...preview].reverse().map((m) => (
                <View key={m.id} style={styles.bubble}>
                  <View style={styles.senderRow}>
                    <Text style={styles.senderName}>{m.first_name}</Text>
                    <Text style={styles.time}>{timeAgo(new Date(m.sent_at).getTime())}</Text>
                  </View>
                  <Text style={styles.bubbleText}>{messagePreview(m.body)}</Text>
                </View>
              ))
            )}
          </View>
        ) : null}

        {community.destinationId ? <CommunityCity destinationId={community.destinationId} /> : null}
      </ScrollView>
      <View style={styles.joinBar}>
        <TouchableOpacity style={styles.joinButton} activeOpacity={0.85} accessibilityRole="button" disabled={joining} onPress={onJoin}>
          {joining ? <ActivityIndicator color={colors.textOnPrimary} /> : <Text style={styles.joinButtonText}>انضم للمجتمع</Text>}
        </TouchableOpacity>
      </View>
    </>
  );
}

function Conversation({ community }: { community: Community }) {
  const navigation = useNavigation<Nav>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { leaveCommunity, reportCommunityMember } = useAppState();
  const { cityOf } = useContent();
  const { profile } = useAuth();
  const chat = useChat({ kind: 'community', id: community.id });
  const report = useContentReport();
  const [tab, setTab] = useState<'chat' | 'city'>('chat');
  const [menuOpen, setMenuOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const meId = profile?.id;
  const city = cityOf(community.destinationId);

  const sendPhoto = async () => {
    if (!meId || !community.mediaKey) return;
    setUploading(true);
    try {
      const path = await pickAndUploadChatPhoto('community-chat', community.mediaKey, meId);
      if (path) void chat.send({ text: PHOTO_TEXT, imagePath: path });
    } catch {
      Alert.alert('ما قدرنا نرسل الصورة', 'تأكد من الاتصال وحاول مرة ثانية.');
    } finally {
      setUploading(false);
    }
  };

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

  return (
    <SafeAreaView style={styles.container}>
      <ChatHeader
        title={community.name}
        subtitle={`${countOf(community.memberCount, MEMBERS)}${community.myRole === 'moderator' ? ' · أنت مشرف' : ''}`}
        avatar={<IconTile emoji={community.emoji} color={community.color} size={40} />}
        onPress={() => setMenuOpen(true)}
      >
        <HeaderButton icon="ellipsis-horizontal" label="خيارات المجتمع" onPress={() => setMenuOpen(true)} />
      </ChatHeader>

      {city ? (
        <View style={styles.tabs}>
          <SegmentedTabs
            tabs={[
              { key: 'chat', label: 'المحادثة' },
              { key: 'city', label: `دليل ${city.name}` },
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>
      ) : null}

      {tab === 'city' && city ? (
        <ScrollView showsVerticalScrollIndicator={false}>
          <CommunityCity destinationId={city.id} />
        </ScrollView>
      ) : (
        <>
          {community.question ? (
            <View style={styles.question}>
              <Ionicons name="pin" size={iconSize.sm} color={colors.accentDark} />
              <Text style={styles.questionText}>
                <Text style={styles.questionLabel}>سؤال الأسبوع: </Text>
                {community.question}
              </Text>
            </View>
          ) : null}
          <ChatThread
            chat={chat}
            placeholder="اكتب سؤالك أو تجربتك..."
            emptyText="ما بدت المحادثة للحين. اسأل أول سؤال"
            attach={community.mediaKey ? { icon: 'image-outline', label: 'إرسال صورة', busy: uploading, onPress: sendPhoto } : undefined}
            onSent={() => {
              if (meId) void maybeRequestPushPermission(meId, 'انرسلت رسالتك. فعّل الإشعارات عشان يوصلك خبر إذا أحد رد عليك.');
            }}
          />
        </>
      )}

      {menuOpen ? (
        <CommunityMenu
          community={community}
          onClose={() => setMenuOpen(false)}
          onLeave={leave}
          onOpenMember={(member) => {
            setMenuOpen(false);
            navigation.navigate('UserProfile', { userId: member.id });
          }}
          onReportMember={(member) => {
            setMenuOpen(false);
            report.open({
              userId: member.id,
              name: member.name,
              label: member.name,
              submit: (reason) => reportCommunityMember(community.id, member.id, reason),
            });
          }}
        />
      ) : null}
      {report.sheet}
    </SafeAreaView>
  );
}

function CommunityMenu({
  community,
  onClose,
  onLeave,
  onOpenMember,
  onReportMember,
}: {
  community: Community;
  onClose: () => void;
  onLeave: () => void;
  onOpenMember: (member: Person) => void;
  onReportMember: (member: Person) => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { profile } = useAuth();
  const { blockedUserIds } = useAppState();
  const mute = useMuteChat('community', community.id);
  const [members, setMembers] = useState<Person[]>([]);
  const [state, setState] = useState<'loading' | 'failed' | 'more' | 'done'>('loading');

  const load = useCallback(
    async (from: number) => {
      setState('loading');
      const { data, error } = await supabase
        .from('community_members')
        .select('profile_id, profiles(name,avatar_url)')
        .eq('community_id', community.id)
        .order('joined_at', { ascending: false })
        .order('profile_id')
        .range(from, from + MEMBERS_PAGE - 1);
      if (error || !data) {
        setState('failed');
        return;
      }
      const page = data.map((m: any) => ({ id: m.profile_id, name: m.profiles?.name ?? 'عضو', avatarUrl: m.profiles?.avatar_url ?? null }));
      setMembers((prev) => [...prev.filter((p) => !page.some((m) => m.id === p.id)), ...page]);
      setState(data.length === MEMBERS_PAGE ? 'more' : 'done');
    },
    [community.id]
  );
  useEffect(() => {
    void load(0);
  }, [load]);

  const others = members.filter((m) => m.id !== profile?.id && !blockedUserIds.includes(m.id));
  return (
    <BottomSheet title={community.name} subtitle={community.tagline} onClose={onClose}>
      <CopyCommunityLink communityId={community.id} />
      <View style={styles.switchRow}>
        <SwitchRow label="نبهني إذا أحد رد علي" value={!mute.muted} onChange={mute.choose} />
      </View>
      <Text style={styles.membersTitle}>الأعضاء</Text>
      <View>
        {others.map((m) => (
          <View key={m.id} style={styles.member}>
            <TouchableOpacity style={styles.memberWho} activeOpacity={0.7} accessibilityRole="button" onPress={() => onOpenMember(m)}>
              <PersonAvatar avatarUrl={m.avatarUrl} name={m.name} size={36} />
              <PersonName userId={m.id} style={styles.memberName} numberOfLines={1}>{m.name}</PersonName>
            </TouchableOpacity>
            <ReportButton onPress={() => onReportMember(m)} />
          </View>
        ))}
      </View>
      {state === 'loading' ? <ActivityIndicator color={colors.primaryInk} /> : null}
      {state === 'done' && others.length === 0 ? <Text style={styles.previewNote}>ما فيه أعضاء غيرك للحين</Text> : null}
      {state === 'failed' ? <Text style={styles.previewNote}>ما قدرنا نجيب الأعضاء، حاول مرة ثانية</Text> : null}
      {state === 'failed' || state === 'more' ? (
        <TouchableOpacity style={styles.retry} activeOpacity={0.7} accessibilityRole="button" onPress={() => load(members.length)}>
          <Text style={styles.retryText}>{state === 'more' ? 'أعضاء أكثر' : 'إعادة المحاولة'}</Text>
        </TouchableOpacity>
      ) : null}
      <DangerButton label="مغادرة المجتمع" icon="exit-outline" onPress={onLeave} />
    </BottomSheet>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  bareHeader: { flexDirection: 'row-reverse', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  tabs: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  question: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.accentSoft,
  },
  questionText: { flex: 1, color: colors.text, fontSize: fontSize.body, lineHeight: 20, textAlign: 'right' },
  questionLabel: { color: colors.accentDark, fontWeight: '700' },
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
  bubble: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.xs },
  senderRow: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: 2 },
  senderName: { color: colors.primaryInk, fontSize: fontSize.small, fontWeight: '700', textAlign: 'right' },
  bubbleText: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 20 },
  time: { color: colors.textFaint, fontSize: fontSize.small },
  joinBar: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  joinButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, borderRadius: radius.button },
  joinButtonText: { color: colors.textOnPrimary, fontSize: fontSize.subtitle, fontWeight: '700' },
  retry: { minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center' },
  retryText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  // The row brings its own side space.
  switchRow: { marginHorizontal: -spacing.lg },
  membersTitle: { color: colors.textMuted, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  member: { flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  memberWho: { flex: 1, minHeight: 56, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  memberName: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'right' },
});
