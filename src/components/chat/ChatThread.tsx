import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, TouchableOpacity, View, type TextInput } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useIsFocused } from '@react-navigation/native';
import Text from '../Text';
import EmptyState from '../EmptyState';
import Composer, { type Attach } from './Composer';
import MessageBubble from './MessageBubble';
import MessageMenu, { type MenuAction } from './MessageMenu';
import { fontSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { useAppState, type ReportedContent } from '../../context/AppState';
import { useChats } from '../../context/ChatsContext';
import { useTheme } from '../../context/ThemeContext';
import { useAddToTrip } from '../../hooks/useAddToTrip';
import type { Chat } from '../../hooks/useChat';
import { useContent } from '../../context/ContentContext';
import { useContentReport } from '../../hooks/useContentReport';
import { usePeople } from '../../hooks/usePeople';
import { currentAccount } from '../../lib/accountData';
import { Alert } from '../../lib/alert';
import { photoOf, parsePollMessage } from '../../lib/chatMedia';
import type { Message } from '../../lib/chats';
import { chatDay } from '../../lib/chatTime';
import { parseLocationShareMessage } from '../../lib/locationShare';
import { messagePreview } from '../../lib/messagePreview';
import { hideMessage, useHiddenMessages } from '../../lib/hiddenMessages';
import { parsePlaceShare } from '../../lib/placeShare';

type Props = {
  chat: Chat;
  /** The other person, in a chat with one. Their id is missing when it isn't known. */
  other?: { id: string | null; name: string };
  placeholder: string;
  emptyText: string;
  /** First messages to pick from in an empty chat. They fill the box and wait for the send button. */
  starters?: string[];
  attach?: Attach;
  /** In place of the composer, when this person can only read. */
  readOnly?: React.ReactNode;
  onSent?: () => void;
};

const SAME_RUN_MS = 5 * 60 * 1000;
const REPORT_KIND: Partial<Record<Chat['ref']['kind'], ReportedContent['kind']>> = {
  direct: 'direct_message',
  trip: 'trip_message',
  guide: 'guide_message',
};

const isCode = (m: Message) => !!(photoOf(m) || parsePollMessage(m.text) || parsePlaceShare(m.text) || parseLocationShareMessage(m.text));
/** The server refused its words, so sending it again can't help. */
const needsEdit = (m: Message) => m.status === 'failed' && !!m.problem?.includes('عدّل الكلام') && !isCode(m);

/** The messages, the long press on them and the composer. Every chat has this one. */
export default function ChatThread({ chat, other, placeholder, emptyText, starters, attach, readOnly, onSent }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { kind, id } = chat.ref;
  const group = kind === 'trip' || kind === 'community';
  const { reportCommunityMessage } = useAppState();
  const { markRead, unreadOf } = useChats();
  const report = useContentReport();
  const addToTrip = useAddToTrip();
  const { cityOf } = useContent();
  const isFocused = useIsFocused();
  const hidden = useHiddenMessages();
  const [pressedMessage, setPressed] = useState<Message | null>(null);
  const [answered, setReplyTo] = useState<Message | null>(null);
  const input = useRef<React.ElementRef<typeof TextInput>>(null);
  const list = useRef<FlatList<Message>>(null);

  // Until the phone's own list of them is read, nothing shows.
  const loading = chat.loading || !hidden;
  const isShown = (m: Message | null | undefined): m is Message =>
    !!m && !!hidden && !hidden.has(m.id) && !chat.isGone(m.id) && !(group && report.isBlocked(m.fromId));
  const messages = chat.messages.filter(isShown);
  // One of these can be deleted while its menu is open or it is being answered.
  const pressed = isShown(pressedMessage) ? pressedMessage : null;
  const replyTo = isShown(answered) ? answered : null;
  const quoteOf = (m: Message) => {
    const found = chat.findMessage(m.replyTo);
    return isShown(found) ? found : undefined;
  };
  const people = usePeople(
    group ? messages.flatMap((m) => [m.fromId, quoteOf(m)?.fromId]).filter((p): p is string => !!p && p !== currentAccount()) : []
  );
  const authorOf = (m: Message) => (group ? people[m.fromId] ?? { id: m.fromId, name: 'عضو', avatarUrl: null } : undefined);
  const nameOf = (m: Message) => (m.mine ? 'أنت' : authorOf(m)?.name ?? other?.name ?? '');

  // Having the chat open counts as reading it.
  const unread = unreadOf(kind, id);
  useEffect(() => {
    if (isFocused && !chat.loading && !chat.failed) markRead(kind, id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFocused, chat.loading, chat.failed, chat.newestId, unread > 0, kind, id]);

  // Their own new message shows even if they had scrolled up. An older one
  // becomes the newest when the last is deleted, and that doesn't move them.
  const ownNewest = messages[0]?.mine ? messages[0].id : null;
  useEffect(() => {
    if (ownNewest && messages[0].status) list.current?.scrollToOffset({ offset: 0, animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownNewest]);

  const send = async () => {
    const text = chat.draft.trim();
    if (!text) return;
    chat.setDraft('');
    setReplyTo(null);
    if (await chat.send({ text, replyTo: replyTo?.id })) onSent?.();
  };

  // Once the menu has closed: iOS doesn't open the keyboard behind it.
  const focusSoon = () => setTimeout(() => input.current?.focus(), 350);

  const edit = (m: Message) => {
    chat.edit(m);
    setReplyTo((prev) => chat.findMessage(m.replyTo) ?? prev);
  };

  const reportMessage = (m: Message) => {
    const reported = { name: nameOf(m), label: 'الرسالة، ويوصلنا نصها', onReported: () => hideMessage(m.id) };
    const contentKind = REPORT_KIND[kind];
    if (kind === 'community') {
      report.open({ ...reported, userId: m.fromId, submit: (reason) => reportCommunityMessage(id, m.id, reason) });
    } else if (contentKind) {
      const userId = group ? m.fromId : other?.id;
      if (userId) report.open({ ...reported, userId, content: { kind: contentKind, id: m.id } });
    }
  };

  const confirmRemove = (m: Message) =>
    Alert.alert('حذف رسالتك؟', group ? 'تنحذف عند الجميع.' : 'تنحذف عندك وعند الطرف الثاني.', [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'حذف',
        style: 'destructive',
        onPress: () => {
          if (replyTo?.id === m.id) setReplyTo(null);
          void chat.remove(m);
        },
      },
    ]);

  const actionsFor = (m: Message): MenuAction[] => {
    const actions: MenuAction[] = [];
    if (needsEdit(m) && !readOnly) {
      actions.push({
        icon: 'create-outline',
        label: 'تعديل',
        onPress: () => {
          edit(m);
          focusSoon();
        },
      });
    } else if (m.status === 'failed') actions.push({ icon: 'refresh', label: 'أرسلها مرة ثانية', onPress: () => void chat.retry(m) });
    if (!m.status && kind !== 'guide' && !readOnly) {
      actions.push({
        icon: 'arrow-undo-outline',
        label: 'رد',
        onPress: () => {
          setReplyTo(m);
          focusSoon();
        },
      });
    }
    if (!isCode(m)) {
      actions.push({
        icon: 'copy-outline',
        label: 'نسخ',
        onPress: () => void Clipboard.setStringAsync(m.text).catch(() => Alert.alert('ما قدرنا ننسخها', 'حاول مرة ثانية.')),
      });
    }
    if (m.mine && m.status !== 'sending') {
      actions.push({
        icon: 'trash-outline',
        label: 'حذف رسالتي',
        danger: true,
        onPress: () => (m.status ? void chat.remove(m) : confirmRemove(m)),
      });
    }
    if (!m.mine && (group || other?.id)) actions.push({ icon: 'flag-outline', label: 'إبلاغ', danger: true, onPress: () => reportMessage(m) });
    return actions;
  };

  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    const older = messages[index + 1];
    const newer = messages[index - 1];
    const startsDay = older ? chatDay(older.at) !== chatDay(item.at) : !chat.hasOlder;
    const sameRun = (a: Message | undefined, b: Message) => !!a && a.fromId === b.fromId && Math.abs(a.at - b.at) < SAME_RUN_MS && chatDay(a.at) === chatDay(b.at);
    const quote = quoteOf(item);
    return (
      <View style={sameRun(older, item) ? styles.close : styles.apart}>
        {startsDay ? (
          <View style={styles.day}>
            <Text style={styles.dayText}>{chatDay(item.at)}</Text>
          </View>
        ) : null}
        <MessageBubble
          message={item}
          author={item.mine ? undefined : authorOf(item)}
          showName={!sameRun(older, item)}
          showAvatar={!sameRun(newer, item)}
          quote={quote ? { name: nameOf(quote), text: quote.text } : null}
          reactions={chat.reactions[item.id]}
          friendId={kind === 'direct' ? id : undefined}
          onLongPress={() => setPressed(item)}
          onRetry={() => void chat.retry(item)}
          onEdit={
            needsEdit(item) && !readOnly
              ? () => {
                  edit(item);
                  input.current?.focus();
                }
              : undefined
          }
          onReact={(emoji) => void chat.react(item, emoji)}
          onAddPlace={(place) =>
            addToTrip.open({
              title: place.name,
              placeId: place.id,
              cityName: cityOf(place.destinationId)?.name,
              isRestaurant: place.type === 'food' || place.type === 'cafe',
            })
          }
        />
      </View>
    );
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {loading && messages.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primaryInk} />
        </View>
      ) : messages.length === 0 && chat.failed ? (
        <EmptyState
          icon="cloud-offline-outline"
          title="ما قدرنا نحمّلها"
          subtitle="تأكد من اتصالك بالإنترنت وحاول مرة ثانية"
          actionLabel="إعادة المحاولة"
          onAction={chat.reload}
        />
      ) : messages.length === 0 ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{emptyText}</Text>
          {chat.draft ? null : starters?.map((text) => (
            <TouchableOpacity
              key={text}
              style={styles.starter}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityHint="تنكتب لك في خانة الرسالة، وترسلها أنت"
              onPress={() => {
                chat.setDraft(text);
                input.current?.focus();
              }}
            >
              <Text style={styles.starterText}>{text}</Text>
            </TouchableOpacity>
          ))}
        </View>
      ) : (
        <FlatList
          ref={list}
          keyboardShouldPersistTaps="handled"
          style={styles.flex}
          data={messages}
          keyExtractor={(m) => m.id}
          inverted
          contentContainerStyle={styles.list}
          onEndReached={chat.loadOlder}
          onEndReachedThreshold={0.5}
          ListFooterComponent={chat.loadingOlder ? <ActivityIndicator color={colors.primaryInk} /> : undefined}
          renderItem={renderMessage}
        />
      )}

      {readOnly ?? (
        <Composer
          ref={input}
          value={chat.draft}
          onChange={chat.setDraft}
          onSend={send}
          placeholder={placeholder}
          attach={attach}
          replyingTo={replyTo ? { name: nameOf(replyTo), text: messagePreview(replyTo.text) } : null}
          onCancelReply={() => setReplyTo(null)}
        />
      )}

      {pressed ? (
        <MessageMenu
          preview={messagePreview(pressed.text)}
          myReaction={chat.reactions[pressed.id]?.find((r) => r.personId === currentAccount())?.emoji}
          onReact={kind === 'guide' || pressed.status || readOnly ? undefined : (emoji) => void chat.react(pressed, emoji)}
          actions={actionsFor(pressed)}
          onClose={() => setPressed(null)}
        />
      ) : null}
      {addToTrip.sheet}
      {report.sheet}
    </KeyboardAvoidingView>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl },
  empty: { color: colors.textMuted, fontSize: fontSize.body, textAlign: 'center' },
  starter: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  starterText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '600', textAlign: 'center' },
  list: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  close: { marginTop: spacing.xs },
  apart: { marginTop: spacing.md },
  day: {
    alignSelf: 'center',
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.tag,
    backgroundColor: colors.surfaceAlt,
  },
  dayText: { color: colors.textMuted, fontSize: fontSize.small, fontWeight: '600' },
});
