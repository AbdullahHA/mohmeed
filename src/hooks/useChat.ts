import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as DeviceState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { currentAccount } from '../lib/accountData';
import { Alert } from '../lib/alert';
import { photoOf, removeChatPhoto } from '../lib/chatMedia';
import { mergeLatest, mergeMessages, missingFrom } from '../lib/chatMessages';
import { dropWaiting, retryMessage, sendMessage, setDraft } from '../lib/chatOutbox';
import { chatTable, liveFilter, mapMessage, messagesPage, type ChatRef, type Message } from '../lib/chats';
import { stopSharingWhen } from '../lib/liveLocation';
import { parseLocationShareMessage } from '../lib/locationShare';
import { setOpenChat } from '../lib/openChat';
import { onReturn, uniqueTopic } from '../lib/realtimeTopic';
import { supabase } from '../lib/supabase';
import { useChatBox } from './useChatBox';

const PAGE_SIZE = 50;

export type Reaction = { personId: string; emoji: string };

/** Everything one conversation needs, the same for all kinds of chats. */
export function useChat(chat: ChatRef, opening?: string) {
  const { kind, id } = chat;
  const role = chat.guide?.role;
  // The same object while it's the same conversation.
  const ref = useMemo(() => chat, [kind, id, role, chat.guide?.senderId]);
  const box = useChatBox(ref, opening);
  // Newest first, the order the inverted list wants.
  const [messages, setMessages] = useState<Message[]>([]);
  // Quoted messages that are older than what's loaded.
  const [quoted, setQuoted] = useState<Record<string, Message>>({});
  const [reactions, setReactions] = useState<Record<string, Reaction[]>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const busyOlder = useRef(false);
  const reacts = kind !== 'guide';
  const shown = useRef(messages);
  shown.current = messages;

  // Deleted while this chat is open. Kept, because a page asked for before that
  // still has them.
  const gone = useRef(new Set<string>());
  const stillThere = (list: Message[]) => list.filter((m) => !gone.current.has(m.id));
  const drop = useCallback((ids: string[]) => {
    ids.forEach((m) => gone.current.add(m));
    setMessages((prev) => (prev.some((m) => ids.includes(m.id)) ? stillThere(prev) : prev));
    setQuoted((prev) => (ids.some((m) => prev[m]) ? Object.fromEntries(Object.entries(prev).filter(([m]) => !ids.includes(m))) : prev));
  }, []);

  const loadReactions = useCallback(
    async (ids: string[]) => {
      if (!reacts || ids.length === 0) return;
      const { data } = await supabase.from('message_reactions').select('message_id,profile_id,emoji').eq('kind', kind).in('message_id', ids);
      if (!data) return;
      const found: Record<string, Reaction[]> = Object.fromEntries(ids.map((m) => [m, []]));
      data.forEach((r) => found[r.message_id]?.push({ personId: r.profile_id, emoji: r.emoji }));
      setReactions((prev) => ({ ...prev, ...found }));
    },
    [kind, reacts]
  );

  const loadLatest = useCallback(async () => {
    const before = shown.current;
    const { data, error } = await messagesPage(ref, PAGE_SIZE);
    setLoading(false);
    setFailed(!!error);
    if (!data) return;
    const page = data.map((row) => mapMessage(ref, row));
    drop(missingFrom(before, page, PAGE_SIZE));
    setMessages((prev) => {
      const next = stillThere(mergeLatest(prev, page, PAGE_SIZE));
      // Whatever is older than this page is only known when some of it is kept.
      const oldest = page[page.length - 1];
      if (!oldest || !next.some((m) => m.at < oldest.at)) setHasOlder(page.length === PAGE_SIZE);
      return next;
    });
    void loadReactions(page.map((m) => m.id));
  }, [ref, loadReactions, drop]);

  const loadOlder = async () => {
    const oldest = messages[messages.length - 1];
    if (!hasOlder || busyOlder.current || !oldest) return;
    busyOlder.current = true;
    setLoadingOlder(true);
    const { data } = await messagesPage(ref, PAGE_SIZE, oldest.at);
    busyOlder.current = false;
    setLoadingOlder(false);
    if (!data) return;
    setHasOlder(data.length === PAGE_SIZE);
    const page = data.map((row) => mapMessage(ref, row));
    setMessages((prev) => stillThere(mergeMessages(prev, page)));
    void loadReactions(page.map((m) => m.id));
  };

  const reload = () => {
    if (messages.length === 0) setLoading(true);
    void loadLatest();
  };

  // Messages sent while the phone was locked never reach the live channel, so
  // catch up on every return.
  useFocusEffect(
    useCallback(() => {
      setOpenChat(id);
      void loadLatest();
      const sub = DeviceState.addEventListener('change', (state) => {
        setOpenChat(state === 'active' ? id : null);
        if (state === 'active') void loadLatest();
      });
      return () => {
        setOpenChat(null);
        sub.remove();
      };
    }, [id, loadLatest])
  );

  useEffect(() => {
    // A new name each time: reopening one that is still closing would reuse the
    // old channel, which then stops listening.
    let channel = supabase
      .channel(uniqueTopic(`chat-${kind}-${id}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: chatTable(kind), filter: liveFilter(ref) }, (payload) => {
        const message = mapMessage(ref, payload.new);
        if (kind === 'direct' && message.fromId !== id) return;
        setMessages((prev) => mergeMessages(prev, [message]));
      })
      // These can't be filtered, and only say the id.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: chatTable(kind) }, ({ old }) => drop([(old as { id: string }).id]));
    if (reacts) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions', filter: `kind=eq.${kind}` }, (payload) => {
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as { message_id: string; profile_id: string; emoji: string };
        setReactions((prev) => {
          // Reactions in other chats arrive here too.
          if (!prev[row.message_id]) return prev;
          const others = prev[row.message_id].filter((r) => r.personId !== row.profile_id);
          return {
            ...prev,
            [row.message_id]: payload.eventType === 'DELETE' ? others : [...others, { personId: row.profile_id, emoji: row.emoji }],
          };
        });
      });
    }
    channel.subscribe(onReturn(() => void loadLatest()));
    return () => {
      supabase.removeChannel(channel);
    };
  }, [ref, kind, id, reacts, drop, loadLatest]);

  // A message that reached the server moves from the waiting ones to the list.
  const arrived = box.waiting.filter((m) => !m.status || messages.some((x) => x.id === m.id));
  useEffect(() => {
    if (arrived.length === 0) return;
    setMessages((prev) => stillThere(mergeMessages(arrived.filter((m) => !m.status), prev)));
    setReactions((prev) => ({ ...Object.fromEntries(arrived.map((m) => [m.id, []])), ...prev }));
    dropWaiting(box, new Set(arrived.map((m) => m.id)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrived.map((m) => m.id).join(',')]);

  // What a reply is about, when it is older than what's loaded.
  const missingQuotes = [...new Set(messages.map((m) => m.replyTo))].filter(
    (q): q is string => !!q && !quoted[q] && !messages.some((m) => m.id === q)
  );
  useEffect(() => {
    if (missingQuotes.length === 0) return;
    let cancelled = false;
    supabase.from(chatTable(kind)).select('*').in('id', missingQuotes).then(({ data }) => {
      if (!cancelled && data?.length) setQuoted((prev) => ({ ...prev, ...Object.fromEntries(data.map((r: any) => [r.id, mapMessage(ref, r)])) }));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingQuotes.join(',')]);

  const remove = async (message: Message) => {
    const photo = photoOf(message);
    if (message.status) {
      dropWaiting(box, new Set([message.id]));
      if (photo) void removeChatPhoto(photo);
      return;
    }
    // Without `select` a refused delete looks the same as a done one.
    const { data } = await supabase.from(chatTable(kind)).delete().eq('id', message.id).select('id');
    if (!data?.length) {
      Alert.alert('ما قدرنا نحذفها', 'تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    if (photo) void removeChatPhoto(photo);
    const location = parseLocationShareMessage(message.text);
    if (location) stopSharingWhen((share) => share.channel === location.channel);
    drop([message.id]);
  };

  /** Back to the box to be changed, before anything typed since. */
  const edit = (message: Message) => {
    setDraft(box, [message.text, box.draft.trim()].filter(Boolean).join('\n'));
    dropWaiting(box, new Set([message.id]));
  };

  /** Choosing the same one again takes it back. */
  const react = async (message: Message, emoji: string) => {
    const me = currentAccount();
    const before = reactions[message.id] ?? [];
    if (!me) return;
    const others = before.filter((r) => r.personId !== me);
    const again = before.some((r) => r.personId === me && r.emoji === emoji);
    setReactions((prev) => ({ ...prev, [message.id]: again ? others : [...others, { personId: me, emoji }] }));
    const table = supabase.from('message_reactions');
    const { error } = again
      ? await table.delete().eq('kind', kind).eq('message_id', message.id).eq('profile_id', me)
      : await table.upsert({ kind, message_id: message.id, profile_id: me, emoji }, { onConflict: 'kind,message_id,profile_id' });
    if (!error) return;
    setReactions((prev) => ({ ...prev, [message.id]: before }));
    Alert.alert('ما وصل تفاعلك', 'تأكد من الاتصال وحاول مرة ثانية.');
  };

  const waiting = box.waiting.filter((m) => !messages.some((x) => x.id === m.id));

  return {
    ref,
    /** With the ones still on their way, which are always the newest. */
    messages: waiting.length > 0 ? [...[...waiting].reverse(), ...messages] : messages,
    newestId: messages[0]?.id,
    loading,
    failed,
    hasOlder,
    loadingOlder,
    loadOlder,
    reload,
    reactions,
    draft: box.draft,
    setDraft: (text: string) => setDraft(box, text),
    /** Resolves to whether it reached the server. */
    send: (content: { text: string; imagePath?: string | null; replyTo?: string | null }) => sendMessage(box, content),
    retry: (message: Message) => retryMessage(box, message),
    edit,
    remove,
    react,
    isGone: (messageId: string) => gone.current.has(messageId),
    findMessage: (messageId: string | null) => (messageId ? messages.find((m) => m.id === messageId) ?? quoted[messageId] : undefined),
  };
}

export type Chat = ReturnType<typeof useChat>;
