import { currentAccount } from './accountData';
import { supabase } from './supabase';

export type ChatKind = 'direct' | 'trip' | 'community' | 'guide';

/** A conversation. `id` is the other person's id in a direct chat. */
export type ChatRef = {
  kind: ChatKind;
  id: string;
  /** In a guide chat: which side this person is on, and the id they write as. */
  guide?: { role: 'tourist' | 'guide'; senderId: string };
};

export type Message = {
  id: string;
  /** Who wrote it. In a guide chat this is their side: 'tourist' or 'guide'. */
  fromId: string;
  mine: boolean;
  text: string;
  at: number;
  imagePath: string | null;
  replyTo: string | null;
  /** Only on the person's own messages that aren't on the server yet. */
  status?: 'sending' | 'failed';
  /** Why the server refused it, in its own words. */
  problem?: string;
};

const TABLES = {
  direct: { table: 'direct_messages', at: 'created_at' },
  trip: { table: 'trip_messages', at: 'at' },
  community: { table: 'community_messages', at: 'at' },
  guide: { table: 'tour_guide_messages', at: 'created_at' },
} as const;

export const chatTable = (kind: ChatKind) => TABLES[kind].table;

export function mapMessage(chat: ChatRef, row: any): Message {
  const fromId: string = chat.kind === 'guide' ? row.sender_type : chat.kind === 'direct' ? row.sender_id : row.from_id;
  return {
    id: row.id,
    fromId,
    mine: fromId === (chat.guide?.role ?? currentAccount()),
    text: chat.kind === 'guide' ? row.body : row.text,
    at: new Date(row[TABLES[chat.kind].at]).getTime(),
    imagePath: row.image_path ?? null,
    replyTo: row.reply_to ?? null,
  };
}

/** The row a new message is saved as. Its id is made on the phone, so sending it twice can't repeat it. */
export function messageRow(chat: ChatRef, message: Message): Record<string, unknown> {
  const { id, text } = message;
  const reply = message.replyTo ? { reply_to: message.replyTo } : null;
  switch (chat.kind) {
    case 'direct':
      return { id, sender_id: currentAccount(), recipient_id: chat.id, text, ...reply };
    case 'trip':
      return { id, trip_id: chat.id, from_id: currentAccount(), text, ...reply };
    case 'community':
      return { id, community_id: chat.id, from_id: currentAccount(), text, ...reply, ...(message.imagePath ? { image_path: message.imagePath } : null) };
    case 'guide':
      return { id, conversation_id: chat.id, sender_type: chat.guide?.role, sender_id: chat.guide?.senderId, body: text };
  }
}

/** One page, newest first: the latest, or the one before a time. */
export function messagesPage(chat: ChatRef, size: number, before?: number) {
  const { table, at } = TABLES[chat.kind];
  let query = supabase.from(table).select('*');
  if (chat.kind === 'direct') {
    const me = currentAccount();
    query = query.or(`and(sender_id.eq.${me},recipient_id.eq.${chat.id}),and(sender_id.eq.${chat.id},recipient_id.eq.${me})`);
  } else {
    query = query.eq({ trip: 'trip_id', community: 'community_id', guide: 'conversation_id' }[chat.kind], chat.id);
  }
  // One millisecond over, because `at` drops the microseconds; the merge
  // removes the message that comes back twice.
  if (before) query = query.lt(at, new Date(before + 1).toISOString());
  return query.order(at, { ascending: false }).limit(size);
}

/** What the live channel listens to. A direct chat hears everyone who writes to this person. */
export function liveFilter(chat: ChatRef): string {
  if (chat.kind === 'direct') return `recipient_id=eq.${currentAccount()}`;
  return `${{ trip: 'trip_id', community: 'community_id', guide: 'conversation_id' }[chat.kind]}=eq.${chat.id}`;
}
