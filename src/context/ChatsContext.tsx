import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as DeviceState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { currentAccount, saveForAccount } from '../lib/accountData';
import type { ChatKind } from '../lib/chats';
import { onReturn, uniqueTopic } from '../lib/realtimeTopic';
import { supabase } from '../lib/supabase';
import { useLoadedAppState } from './AppState';
import { useAuth } from './AuthContext';

export type ChatSummary = {
  kind: ChatKind;
  chatId: string;
  title: string;
  photo: string | null;
  /** The other person. In a guide chat the traveler sees the guide's listing id here. */
  personId: string | null;
  asGuide: boolean;
  /** False with someone who isn't a friend anymore: the chat can only be read. */
  canWrite: boolean;
  lastText: string | null;
  lastAt: number | null;
  lastMine: boolean;
  lastName: string | null;
  unread: number;
  /** 0 when it isn't muted. */
  mutedUntil: number;
};

type ChatsState = {
  /** Null until the first answer, or the copy kept from before. */
  chats: ChatSummary[] | null;
  failed: boolean;
  reload: () => Promise<void>;
  find: (kind: ChatKind, chatId: string) => ChatSummary | undefined;
  unreadOf: (kind: ChatKind, chatId: string) => number;
  /** Unread messages in the chats that aren't muted. */
  unreadTotal: number;
  markRead: (kind: ChatKind, chatId: string) => void;
  /** 0 turns it back on, null is for good. False when it wasn't saved. */
  mute: (kind: ChatKind, chatId: string, minutes: number | null) => Promise<boolean>;
};

export const isMuted = (chat: Pick<ChatSummary, 'mutedUntil'> | undefined) => !!chat && chat.mutedUntil > Date.now();

const ChatsContext = createContext<ChatsState | null>(null);
const RELOAD_DELAY_MS = 1500;
// The most ids one live filter takes.
const LIVE_IDS = 100;
const copyKey = (userId: string) => `yalla-nsafer:chats:${userId}`;

// The last date there is. Infinity itself would be lost in the saved copy.
const FOREVER = 8.64e15;
const mutedTime = (value: string | null) => (value === null ? 0 : value === 'infinity' ? FOREVER : new Date(value).getTime());

function mapChat(row: any): ChatSummary {
  return {
    kind: row.kind,
    chatId: row.chat_id,
    title: row.title,
    photo: row.photo ?? null,
    personId: row.person_id ?? null,
    asGuide: !!row.as_guide,
    canWrite: row.can_write !== false,
    lastText: row.last_text ?? null,
    lastAt: row.last_at ? new Date(row.last_at).getTime() : null,
    lastMine: !!row.last_mine,
    lastName: row.last_name ?? null,
    unread: row.unread ?? 0,
    mutedUntil: mutedTime(row.muted_until ?? null),
  };
}

export function ChatsProvider({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const { trips, communities, friends, blockedUserIds, markChatRead } = useLoadedAppState();
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const answered = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Goes up when a chat is read, so a list asked for before that doesn't bring the number back.
  const reads = useRef(0);

  const reload = useCallback(async () => {
    if (!userId) return;
    clearTimeout(timer.current);
    const readsBefore = reads.current;
    const { data, error } = await supabase.rpc('my_chats');
    if (currentAccount() !== userId) return;
    setFailed(!!error);
    if (error) return;
    if (reads.current !== readsBefore) {
      timer.current = setTimeout(() => void reload(), RELOAD_DELAY_MS);
      if (answered.current) return;
    }
    answered.current = true;
    const list = ((data as any[] | null) ?? []).map(mapChat);
    setChats(list);
    saveForAccount(userId, copyKey(userId), JSON.stringify(list)).catch(() => {});
  }, [userId]);

  /** Many messages in a row are one reload. */
  const reloadSoon = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void reload(), RELOAD_DELAY_MS);
  }, [reload]);

  useEffect(() => {
    answered.current = false;
    setChats(null);
    setFailed(false);
    if (!userId) return;
    AsyncStorage.getItem(copyKey(userId))
      .then((raw) => {
        if (raw && !answered.current && currentAccount() === userId) setChats(JSON.parse(raw));
      })
      .catch(() => {});
    void reload();
    const sub = DeviceState.addEventListener('change', (state) => {
      if (state === 'active') void reload();
    });
    return () => {
      sub.remove();
      clearTimeout(timer.current);
    };
  }, [userId, reload]);

  // Joining or leaving something changes the list.
  const tripIds = trips.map((t) => t.id).sort().join(',');
  const joinedIds = communities.filter((c) => c.joined).map((c) => c.id).sort().join(',');
  const communityIds = (chats ?? []).filter((c) => c.kind === 'community').map((c) => c.chatId).sort().join(',');
  const people = `${friends.map((f) => f.id).sort().join(',')}|${[...blockedUserIds].sort().join(',')}`;
  const known = useRef<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    const now = `${tripIds}|${joinedIds}|${people}`;
    if (known.current !== null && known.current !== now) reloadSoon();
    known.current = now;
  }, [userId, tripIds, joinedIds, people, reloadSoon]);

  useEffect(() => {
    if (!userId) return;
    const listen = (table: string, filter?: string) =>
      ({ event: 'INSERT', schema: 'public', table, ...(filter ? { filter } : null) }) as const;
    const inList = (column: string, ids: string) => `${column}=in.(${ids.split(',').slice(0, LIVE_IDS).join(',')})`;
    let channel = supabase
      .channel(uniqueTopic(`chats-${userId}`))
      .on('postgres_changes', listen('direct_messages', `recipient_id=eq.${userId}`), reloadSoon)
      // Only this person's own conversations with guides reach them.
      .on('postgres_changes', listen('tour_guide_messages'), reloadSoon);
    if (tripIds) channel = channel.on('postgres_changes', listen('trip_messages', inList('trip_id', tripIds)), reloadSoon);
    if (communityIds) channel = channel.on('postgres_changes', listen('community_messages', inList('community_id', communityIds)), reloadSoon);
    channel.subscribe(onReturn(reloadSoon));
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, tripIds, communityIds, reloadSoon]);

  const markRead = (kind: ChatKind, chatId: string) => {
    if (!userId) return;
    reads.current += 1;
    setChats((prev) => prev?.map((c) => (c.kind === kind && c.chatId === chatId && c.unread > 0 ? { ...c, unread: 0 } : c)) ?? prev);
    markChatRead(kind, chatId);
    const guideChat = kind === 'guide' ? find(kind, chatId) : undefined;
    if (guideChat) {
      // The other side's messages.
      const side = guideChat.asGuide ? 'tourist' : 'guide';
      supabase
        .from('tour_guide_messages')
        .update({ read_at: new Date().toISOString() })
        .eq('conversation_id', chatId)
        .eq('sender_type', side)
        .is('read_at', null)
        .then(() => {});
    }
  };

  const mute = async (kind: ChatKind, chatId: string, minutes: number | null) => {
    const { data, error } = await supabase.rpc('mute_chat', { _kind: kind, _chat_id: chatId, _minutes: minutes });
    if (error) return false;
    const mutedUntil = minutes === 0 ? 0 : mutedTime((data as string | null) ?? 'infinity');
    setChats((prev) => prev?.map((c) => (c.kind === kind && c.chatId === chatId ? { ...c, mutedUntil } : c)) ?? prev);
    return true;
  };

  const find = (kind: ChatKind, chatId: string) => chats?.find((c) => c.kind === kind && c.chatId === chatId);
  const value: ChatsState = {
    chats,
    failed,
    reload,
    find,
    unreadOf: (kind, chatId) => find(kind, chatId)?.unread ?? 0,
    unreadTotal: useMemo(() => (chats ?? []).reduce((sum, c) => sum + (isMuted(c) ? 0 : c.unread), 0), [chats]),
    markRead,
    mute,
  };
  return <ChatsContext.Provider value={value}>{children}</ChatsContext.Provider>;
}

export function useChats(): ChatsState {
  const value = useContext(ChatsContext);
  if (!value) throw new Error('useChats must be used within ChatsProvider');
  return value;
}
