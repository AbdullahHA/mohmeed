import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase, HANDLED_READ_HEADER } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { countOf, DAYS, HOURS } from '../lib/arabicCount';
import Drawer from '../components/Drawer';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import { useToast } from '../context/ToastContext';

type Ticket = {
  id: string;
  user_id: string;
  subject: string;
  type: 'bug' | 'account' | 'content' | 'suggestion' | 'other';
  status: 'open' | 'in_progress' | 'closed';
  app_version: string | null;
  device: string | null;
  satisfaction: number | null;
  created_at: string;
  updated_at: string;
  user_name?: string;
  /** When the person wrote and we have not answered. Missing until the column is added. */
  waiting_since?: string | null;
};

type Message = {
  id: string;
  ticket_id: string;
  author_id: string;
  from_admin: boolean;
  text: string;
  created_at: string;
};

type Tab = 'all' | 'open' | 'in_progress' | 'closed';

const TABS: { key: Tab; label: string }[] = [
  { key: 'all', label: 'الكل' },
  { key: 'open', label: 'مفتوحة' },
  { key: 'in_progress', label: 'قيد المتابعة' },
  { key: 'closed', label: 'مغلقة' },
];

const TYPE_LABEL: Record<Ticket['type'], string> = {
  bug: 'خلل تقني',
  account: 'حساب',
  content: 'محتوى',
  suggestion: 'اقتراح',
  other: 'غير ذلك',
};

const STATUS_LABEL: Record<Ticket['status'], string> = { open: 'مفتوحة', in_progress: 'قيد المتابعة', closed: 'مغلقة' };
const STATUS_CLASS: Record<Ticket['status'], string> = {
  open: 'bg-warning-soft text-warning-ink',
  in_progress: 'bg-warning-soft text-warning-ink',
  closed: 'bg-success-soft text-success-ink',
};

const COLUMNS = 'id,user_id,subject,type,status,app_version,device,satisfaction,created_at,updated_at';

/** The person wrote last and the ticket is still open. */
const isWaiting = (t: Ticket) => t.status !== 'closed' && !!t.waiting_since;

/** Who waits for us first, the longest wait on top. The rest keep their order. */
function waitingFirst(tickets: Ticket[]): Ticket[] {
  const since = (t: Ticket) => (isWaiting(t) ? Date.parse(t.waiting_since!) : Infinity);
  return [...tickets].sort((a, b) => (since(a) === since(b) ? 0 : since(a) - since(b)));
}

// Same severity-by-age idea CommunityReports.tsx uses for reports, applied
// to how long a ticket has sat without being closed: a ticket open for days
// with no resolution is effectively high-priority even with no explicit
// priority field on support_tickets.
function ageBadge(ticket: Ticket, now: number): { text: string; className: string } | null {
  if (ticket.status === 'closed') return null;
  // Once we know who is waiting, only their wait gets a color.
  if (ticket.waiting_since) {
    const waited = (now - Date.parse(ticket.waiting_since)) / 3_600_000;
    const text = waited < 24 ? countOf(Math.max(1, Math.round(waited)), HOURS) : countOf(Math.round(waited / 24), DAYS);
    return { text: `من ${text}`, className: waited < 24 ? 'bg-success-soft text-success-ink' : waited < 72 ? 'bg-warning-soft text-warning-ink' : 'bg-destructive-soft text-destructive-ink' };
  }
  if (ticket.waiting_since === null) return null;
  const openedMs = now - new Date(ticket.created_at).getTime();
  const hours = openedMs / (1000 * 60 * 60);
  if (hours < 24) return { text: `مفتوحة منذ ${Math.max(1, Math.round(hours))} س`, className: 'bg-success-soft text-success-ink' };
  if (hours < 72) return { text: `مفتوحة منذ ${Math.round(hours / 24)} يوم`, className: 'bg-warning-soft text-warning-ink' };
  return { text: `مفتوحة منذ ${Math.round(hours / 24)} يوم`, className: 'bg-destructive-soft text-destructive-ink' };
}

export default function Support() {
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [tab, setTab] = useState<Tab>('all');
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  // One draft per ticket, so text typed for one user is never sent to another.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const openTicketId = useRef<string | null>(null);
  const reply = selected ? drafts[selected.id] ?? '' : '';
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const { showToast } = useToast();

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const load = async () => {
    const read = (columns: string) =>
      supabase.from('support_tickets').select(columns).order('updated_at', { ascending: false }).overrideTypes<Ticket[], { merge: false }>();
    const withWaiting = await read(`${COLUMNS},waiting_since`).setHeader(HANDLED_READ_HEADER, '1');
    const rows = (withWaiting.error ? (await read(COLUMNS)).data : withWaiting.data) ?? [];
    const userIds = Array.from(new Set(rows.map((r) => r.user_id)));
    const { data: profiles } = userIds.length
      ? await supabase.from('profiles').select('id,name').in('id', userIds)
      : { data: [] };
    const names: Record<string, string> = {};
    (profiles ?? []).forEach((p: any) => (names[p.id] = p.name));
    setTickets(waitingFirst(rows.map((r) => ({ ...r, user_name: names[r.user_id] ?? r.user_id }))));
  };

  useEffect(() => {
    load();
  }, []);

  const openTicket = (t: Ticket) => {
    openTicketId.current = t.id;
    setSelected(t);
    setMessages([]);
    loadMessages(t.id);
  };

  const closeTicket = () => {
    openTicketId.current = null;
    setSelected(null);
  };

  const loadMessages = async (ticketId: string) => {
    const { data } = await supabase
      .from('support_messages')
      .select('id,ticket_id,author_id,from_admin,text,created_at')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: true });
    if (openTicketId.current === ticketId) setMessages(data ?? []);
  };

  const sendReply = async () => {
    if (!selected || !reply.trim()) return;
    setSending(true);
    const { data: auth } = await supabase.auth.getUser();
    const actorId = auth.user?.id;
    if (!actorId) {
      setSending(false);
      return;
    }
    const { error: insertError } = await supabase.from('support_messages').insert({
      ticket_id: selected.id,
      author_id: actorId,
      from_admin: true,
      text: reply.trim(),
    });
    if (insertError) {
      setSending(false);
      showToast(`تعذّر إرسال الرد: ${insertError.message}`);
      return;
    }
    // The database writes the notification itself, phone alert included, once
    // 0090_release_102.sql is run. That table came with it.
    const { error: noDatabaseAlert } = await supabase.from('app_update_notice').select('id').limit(1).setHeader(HANDLED_READ_HEADER, '1');
    const { error: pushError } = noDatabaseAlert
      ? await supabase.functions.invoke('smart-api', {
          body: {
            title: 'رد جديد من الدعم',
            body: reply.trim(),
            profileIds: [selected.user_id],
            data: { type: 'support_reply', ticketId: selected.id },
          },
        })
      : { error: null };
    if (pushError) {
      showToast(`أُرسل الرد لكن تعذّر إرسال إشعار الدفع: ${pushError.message}`);
    }
    if (selected.status === 'open') {
      const { error: statusError } = await supabase
        .from('support_tickets')
        .update({ status: 'in_progress' })
        .eq('id', selected.id);
      if (statusError) {
        showToast(`أُرسل الرد لكن تعذّر تحديث حالة التذكرة: ${statusError.message}`);
      }
    }
    logAction({ type: 'mod', action: 'ردّ على تذكرة دعم', target: selected.subject });
    setDrafts((prev) => ({ ...prev, [selected.id]: '' }));
    setSending(false);
    if (selected.status === 'open') {
      setSelected((current) => (current?.id === selected.id ? { ...current, status: 'in_progress' } : current));
    }
    await Promise.all([load(), loadMessages(selected.id)]);
  };

  const setStatus = async (status: Ticket['status']) => {
    if (!selected) return;
    const { error } = await supabase.from('support_tickets').update({ status }).eq('id', selected.id);
    if (error) {
      showToast(`تعذّر تغيير حالة التذكرة: ${error.message}`);
      return;
    }
    logAction({
      type: 'mod',
      action: 'تغيير حالة تذكرة',
      target: selected.subject,
      diff: { status: { before: selected.status, after: status } },
    });
    setSelected((current) => (current?.id === selected.id ? { ...current, status } : current));
    load();
  };

  const filtered = useMemo(
    () => (tab === 'all' ? tickets ?? [] : (tickets ?? []).filter((t) => t.status === tab)),
    [tickets, tab]
  );

  const stats = useMemo(() => {
    const all = tickets ?? [];
    const open = all.filter((t) => t.status !== 'closed').length;
    const rated = all.filter((t) => t.satisfaction != null);
    const satisfiedPct = rated.length ? Math.round((rated.filter((t) => (t.satisfaction ?? 0) >= 4).length / rated.length) * 100) : null;
    return { open, satisfiedPct, ratedCount: rated.length, total: all.length };
  }, [tickets]);

  const columns: DataTableColumn<Ticket>[] = [
    {
      key: 'subject',
      label: 'التذكرة',
      sortValue: (t) => t.subject,
      render: (t) => {
        const age = ageBadge(t, now);
        return (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-foreground">{t.subject}</span>
              {isWaiting(t) ? <span className="shrink-0 badge bg-warning-soft text-warning-ink">ينتظر ردك</span> : null}
              <span className={`shrink-0 badge ${t.waiting_since !== undefined && t.status !== 'closed' ? 'bg-muted text-muted-foreground' : STATUS_CLASS[t.status]}`}>{STATUS_LABEL[t.status]}</span>
              {age ? <span className={`num shrink-0 badge ${age.className}`}>{age.text}</span> : null}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {t.user_name} · {TYPE_LABEL[t.type]} · {new Date(t.updated_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn')}
            </div>
          </div>
        );
      },
    },
    {
      key: 'satisfaction',
      label: 'التقييم',
      className: 'num',
      render: (t) => (t.satisfaction != null ? <span className="font-bold text-gold-ink">{'★'.repeat(t.satisfaction)}</span> : '—'),
    },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-foreground">الدعم والملاحظات</h1>
        <p className="mt-1 text-xs text-muted-foreground">الرد على رسائل المستخدمين مباشرة من التطبيق.</p>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="مفتوحة" value={tickets === null ? '—' : String(stats.open)} />
        <StatTile label="إجمالي التذاكر" value={tickets === null ? '—' : String(stats.total)} />
        <StatTile
          label="رضا المستخدمين"
          value={stats.satisfiedPct == null ? '—' : `${stats.satisfiedPct}%`}
          hint={stats.ratedCount ? `من ${stats.ratedCount} تقييم` : 'ما فيه تقييمات بعد'}
        />
      </div>

      <div className="mb-4 flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`shrink-0 rounded-lg border px-4 py-1.5 text-xs font-bold transition-colors ${
              tab === t.key ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground hover:bg-muted'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={tickets === null ? null : filtered}
        rowKey={(t) => t.id}
        onRowClick={openTicket}
        emptyMessage="ما فيه تذاكر."
        searchPlaceholder="بحث بالموضوع أو المستخدم..."
        searchFields={(t) => [t.subject, t.user_name, TYPE_LABEL[t.type]]}
      />

      <Drawer open={!!selected} onClose={closeTicket} title={selected?.subject ?? ''}>
        {selected ? (
          <div className="flex h-full flex-col">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{selected.user_name}</span>
              <span>· {TYPE_LABEL[selected.type]}</span>
              {selected.app_version ? <span>· إصدار {selected.app_version}</span> : null}
              {selected.device ? <span>· {selected.device}</span> : null}
            </div>
            <div className="mb-3 flex gap-2">
              {(['open', 'in_progress', 'closed'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatus(s)}
                  className={`rounded-sm px-3 py-1 text-xs font-bold ${
                    selected.status === s ? STATUS_CLASS[s] : 'bg-muted text-muted-foreground hover:bg-secondary'
                  }`}
                >
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-lg p-2.5 text-sm ${
                    m.from_admin ? 'mr-auto bg-primary text-primary-foreground' : 'ml-auto bg-secondary text-foreground'
                  }`}
                >
                  <div>{m.text}</div>
                  <div className={`mt-1 text-xs ${m.from_admin ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                    {new Date(m.created_at).toLocaleString('ar-SA-u-ca-gregory-nu-latn')}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-end gap-2">
              <textarea
                value={reply}
                onChange={(e) => setDrafts((prev) => ({ ...prev, [selected.id]: e.target.value }))}
                rows={2}
                placeholder="اكتب ردّك..."
                className="input flex-1"
              />
              <button
                onClick={sendReply}
                disabled={sending || !reply.trim()}
                className="shrink-0 rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                إرسال
              </button>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="surface-card p-4">
      <div className="num text-2xl font-bold text-foreground">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{label}</div>
      {hint ? <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div> : null}
    </div>
  );
}
