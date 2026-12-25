import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { currentAccount, saveForAccount, signInCount } from './accountData';
import { chatTable, mapMessage, messageRow, type ChatRef, type Message } from './chats';
import { supabase } from './supabase';

// What was typed in each chat and the messages that haven't reached the server.
// Kept outside the screens, so leaving a chat neither loses nor stops them.

type Box = {
  chat: ChatRef;
  owner: string;
  signIn: number;
  draft: string;
  waiting: Message[];
  /** Messages go one after another, in the order they were written. */
  queue: Promise<void>;
  listeners: Set<() => void>;
  ready: Promise<void>;
  loaded: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

const SEND_TIMEOUT_MS = 20000;
const boxes = new Map<string, Box>();

const keyOf = (owner: string, chat: ChatRef) => `yalla-nsafer:chat-draft:${owner}:${chat.kind}:${chat.id}`;

export function chatBox(chat: ChatRef): Box {
  const owner = currentAccount() ?? '';
  const key = keyOf(owner, chat);
  // Signing out removes what was typed.
  boxes.forEach((old, k) => {
    if (old.signIn !== signInCount()) boxes.delete(k);
  });
  let box = boxes.get(key);
  if (!box) {
    box = { chat, owner, signIn: signInCount(), draft: '', waiting: [], queue: Promise.resolve(), listeners: new Set(), ready: Promise.resolve(), loaded: false };
    boxes.set(key, box);
    const opened = box;
    opened.ready = AsyncStorage.getItem(key)
      .then((raw) => {
        const saved = raw ? JSON.parse(raw) : null;
        if (!saved) return;
        opened.draft = opened.draft || String(saved.draft ?? '');
        // The app closed before these were confirmed.
        opened.waiting = [...(saved.waiting ?? []).map((m: Message) => ({ ...m, status: 'failed' })), ...opened.waiting];
      })
      .catch(() => {})
      .then(() => {
        opened.loaded = true;
        opened.listeners.forEach((l) => l());
      });
  }
  box.chat = chat;
  return box;
}

function save(box: Box) {
  clearTimeout(box.timer);
  void box.ready.then(() => {
    if (box.signIn !== signInCount()) return;
    const key = keyOf(box.owner, box.chat);
    const waiting = box.waiting.filter((m) => m.status);
    if (box.draft || waiting.length > 0) saveForAccount(box.owner, key, JSON.stringify({ draft: box.draft, waiting })).catch(() => {});
    else AsyncStorage.removeItem(key).catch(() => {});
  });
}

function setWaiting(box: Box, change: (waiting: Message[]) => Message[]) {
  box.waiting = change(box.waiting);
  save(box);
  box.listeners.forEach((l) => l());
}

export function setDraft(box: Box, draft: string) {
  box.draft = draft;
  clearTimeout(box.timer);
  box.timer = setTimeout(() => save(box), 500);
  box.listeners.forEach((l) => l());
}

export function sendMessage(box: Box, content: { text: string; imagePath?: string | null; replyTo?: string | null }) {
  const message: Message = {
    id: Crypto.randomUUID(),
    fromId: box.chat.guide?.role ?? box.owner,
    mine: true,
    text: content.text,
    at: Date.now(),
    imagePath: content.imagePath ?? null,
    replyTo: content.replyTo ?? null,
    status: 'sending',
  };
  setWaiting(box, (waiting) => [...waiting, message]);
  return deliver(box, message);
}

export function retryMessage(box: Box, message: Message) {
  const again: Message = { ...message, at: Date.now(), status: 'sending', problem: undefined };
  setWaiting(box, (waiting) => waiting.map((m) => (m.id === message.id ? again : m)));
  return deliver(box, again);
}

/** Forgets messages that were given up on, or that the server's own list has now. */
export function dropWaiting(box: Box, ids: Set<string>) {
  if (box.waiting.some((m) => ids.has(m.id))) setWaiting(box, (waiting) => waiting.filter((m) => !ids.has(m.id)));
}

function deliver(box: Box, message: Message): Promise<boolean> {
  const sent = box.queue.then(async () => {
    const chat = box.chat;
    if (box.signIn !== signInCount()) return false;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), SEND_TIMEOUT_MS);
    const table = chatTable(chat.kind);
    let { data, error } = await supabase.from(table).insert(messageRow(chat, message)).select().abortSignal(stop.signal).single();
    // Already there: the answer to an earlier try got lost on the way.
    const repeated = error?.code === '23505';
    if (repeated) ({ data, error } = await supabase.from(table).select('*').eq('id', message.id).abortSignal(stop.signal).single());
    clearTimeout(timer);
    const row = data ? mapMessage(chat, data) : repeated ? { ...message, status: undefined } : null;
    const problem =
      error?.code === 'P0001' ? error.message : error?.code === '42501' ? 'ما تقدر ترسل هنا حاليًا' : undefined;
    setWaiting(box, (waiting) => waiting.map((m) => (m.id === message.id ? row ?? { ...m, status: 'failed', problem } : m)));
    return !!row;
  });
  box.queue = sent.then(() => {});
  return sent;
}
