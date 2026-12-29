import { useEffect, useRef, useState } from 'react';
import { messageTime } from '../lib/messageTime';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { friendlyDbError } from '../lib/friendlyError';
import Drawer from './Drawer';

type Person = { id: string; name: string };
export type ChatPair = { reporter: Person; reported: Person };
type Message = { id: string; sender_type: 'tourist' | 'guide'; body: string; created_at: string };
type Chat = { id: string; guideName: string; tourist: Person; messages: Message[]; hasOlder: boolean };

const PAGE_SIZE = 100;

async function readMessages(chatId: string, before?: string): Promise<{ messages: Message[]; hasOlder: boolean }> {
  let query = supabase.from('tour_guide_messages').select('id,sender_type,body,created_at').eq('conversation_id', chatId);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE + 1)
    .setHeader(HANDLED_READ_HEADER, '1')
    .overrideTypes<Message[], { merge: false }>();
  if (error) throw error;
  return { messages: data.slice(0, PAGE_SIZE).reverse(), hasOlder: data.length > PAGE_SIZE };
}

/** The database opens a chat with a guide to staff only after one of the two reported the other from it. */
async function readChats({ reporter, reported }: ChatPair): Promise<Chat[]> {
  const { data, error } = await supabase
    .from('tour_guide_conversations')
    .select('id,tourist_user_id,tour_guides(full_name,applicant_id)')
    .in('tourist_user_id', [reporter.id, reported.id])
    .setHeader(HANDLED_READ_HEADER, '1')
    .overrideTypes<{ id: string; tourist_user_id: string; tour_guides: { full_name: string; applicant_id: string | null } | null }[], { merge: false }>();
  if (error) throw error;
  const between = data.flatMap((c) => {
    const [tourist, guide] = c.tourist_user_id === reporter.id ? [reporter, reported] : [reported, reporter];
    return c.tour_guides?.applicant_id === guide.id ? [{ id: c.id, guideName: c.tour_guides.full_name, tourist }] : [];
  });
  return Promise.all(between.map(async (c) => ({ ...c, ...(await readMessages(c.id)) })));
}

export default function ReportedGuideChat({ pair, onClose }: { pair: ChatPair | null; onClose: () => void }) {
  return (
    <Drawer open={pair !== null} onClose={onClose} title="المحادثة المُبلَّغ عنها">
      {pair ? <Chats key={`${pair.reporter.id}:${pair.reported.id}`} pair={pair} /> : null}
    </Drawer>
  );
}

function Chats({ pair }: { pair: ChatPair }) {
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    readChats(pair).then(
      (found) => {
        if (!active) return;
        setError(null);
        setChats(found);
      },
      (e) => {
        if (active) setError(friendlyDbError(e));
      }
    );
    return () => {
      active = false;
    };
  }, [pair, version]);

  // Opens at the end: what was reported is usually the latest.
  const endRef = useRef<HTMLDivElement>(null);
  const loaded = chats !== null;
  useEffect(() => {
    if (loaded) endRef.current?.scrollIntoView({ block: 'end' });
  }, [loaded]);

  const loadOlder = async (chat: Chat) => {
    setLoadingOlder(true);
    try {
      const older = await readMessages(chat.id, chat.messages[0].created_at);
      setError(null);
      setChats((prev) => prev?.map((c) => (c.id === chat.id ? { ...c, messages: [...older.messages, ...c.messages], hasOlder: older.hasOlder } : c)) ?? null);
    } catch (e) {
      setError(friendlyDbError(e as Error));
    }
    setLoadingOlder(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <p className="text-xs leading-5 text-muted-foreground">
        للقراءة بس. تنفتح لأن {pair.reporter.name} بلّغ منها.
      </p>
      {error ? (
        <div role="alert" className="flex items-center justify-between gap-3 text-sm text-destructive">
          <span>ما انحمّلت المحادثة. {error}</span>
          {chats === null ? (
            <button type="button" onClick={() => setVersion((v) => v + 1)} className="shrink-0 font-bold underline">
              إعادة المحاولة
            </button>
          ) : null}
        </div>
      ) : null}
      {chats === null && !error ? <p className="text-sm text-muted-foreground">جاري التحميل...</p> : null}
      {chats?.length === 0 ? (
        <p className="text-sm leading-6 text-muted-foreground">
          ما لقينا المحادثة. يمكن انحذفت، أو المرشد مو معتمد الحين وتنفتح لمالك النظام أو مشرف المحتوى بس.
        </p>
      ) : null}
      {chats?.map((chat) => (
        <section key={chat.id} aria-label={`محادثة ${chat.tourist.name} مع المرشد ${chat.guideName}`} className="flex flex-col gap-2">
          <h3 className="text-sm font-bold text-foreground">
            {chat.tourist.name} مع المرشد {chat.guideName}
          </h3>
          {chat.hasOlder ? (
            <button
              type="button"
              onClick={() => loadOlder(chat)}
              disabled={loadingOlder}
              className="self-center rounded-lg whitespace-nowrap border border-border px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              {loadingOlder ? 'جاري التحميل...' : 'رسائل أقدم'}
            </button>
          ) : null}
          {chat.messages.length === 0 ? <p className="text-sm text-muted-foreground">ما فيها رسائل.</p> : null}
          {chat.messages.map((m) => {
            const fromTourist = m.sender_type === 'tourist';
            return (
              <div
                key={m.id}
                className={`max-w-[85%] rounded-lg p-2.5 text-sm text-foreground ${fromTourist ? 'ml-auto bg-secondary' : 'mr-auto bg-muted'}`}
              >
                <div className="text-xs font-bold">{fromTourist ? chat.tourist.name : `${chat.guideName} (المرشد)`}</div>
                <div className="mt-0.5 break-words whitespace-pre-line">{m.body}</div>
                <div className="num mt-1 text-xs text-muted-foreground">{messageTime(m.created_at)}</div>
              </div>
            );
          })}
        </section>
      ))}
      <div ref={endRef} />
    </div>
  );
}
