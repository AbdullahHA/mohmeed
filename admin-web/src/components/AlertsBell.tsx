import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { ANSWERS_SUGGESTIONS, canAccess, type AdminRole, type PageKey } from '../lib/roles';
import { BellIcon } from './icons';

type AlertSource = { to: PageKey; label: string; count: number };

type Source = { to: PageKey; label: string; table: string; column: string; value: string | string[]; roles?: AdminRole[] };

const SOURCES: Source[] = [
  { to: '/community-requests', label: 'طلبات إنشاء مجتمعات', table: 'community_requests', column: 'status', value: 'pending' },
  { to: '/community-reports', label: 'بلاغات المجتمعات', table: 'community_reports', column: 'status', value: 'open' },
  { to: '/user-reports', label: 'بلاغات المستخدمين', table: 'user_reports', column: 'status', value: 'open' },
  { to: '/tour-guides', label: 'طلبات مرشدين جديدة', table: 'tour_guides', column: 'status', value: 'pending' },
  { to: '/support', label: 'تذاكر دعم مفتوحة', table: 'support_tickets', column: 'status', value: ['open', 'in_progress'] },
  { to: '/place-suggestions', label: 'اقتراحات أماكن', table: 'place_suggestions', column: 'status', value: 'pending', roles: ANSWERS_SUGGESTIONS },
];

async function countOpen({ table, column, value }: Source): Promise<number | null> {
  const query = supabase.from(table).select('id', { count: 'exact', head: true });
  const { count } = Array.isArray(value) ? await query.in(column, value) : await query.eq(column, value);
  return count;
}

/** What reports hid and nobody decided on yet. Zero until 0094_release_january.sql is run. */
async function countHidden(): Promise<number | null> {
  const { count, error } = await supabase
    .from('hidden_content')
    .select('content_id', { count: 'exact', head: true })
    .is('decision', null)
    .setHeader(HANDLED_READ_HEADER, '1');
  // A table that doesn't exist answers with no count and no error.
  return count ?? (error ? null : 0);
}

/** Tickets where the person wrote last. Null while the column for it is missing. */
async function countWaitingTickets(): Promise<number | null> {
  const { count } = await supabase
    .from('support_tickets')
    .select('id', { count: 'exact', head: true })
    .not('waiting_since', 'is', null)
    .neq('status', 'closed')
    .setHeader(HANDLED_READ_HEADER, '1');
  return count;
}

async function countSource(source: Source): Promise<{ label: string; count: number | null }> {
  if (source.table === 'support_tickets') {
    const waiting = await countWaitingTickets();
    if (waiting !== null) return { label: 'تذاكر تنتظر ردك', count: waiting };
  }
  return { label: source.label, count: await countOpen(source) };
}

export type Alerts = {
  /** What is waiting. Null until the first counts arrive. */
  sources: AlertSource[] | null;
  /** Some counts could not be read, so `sources` may be missing work. */
  incomplete: boolean;
};

const LOADING: Alerts = { sources: null, incomplete: false };

/**
 * Counts what is waiting for staff, for the bell and the home page. Repeats
 * every minute, and whenever `refreshKey` changes.
 */
export function useAlertSources(role: AdminRole, refreshKey: string): Alerts {
  const [loaded, setLoaded] = useState<{ role: AdminRole; alerts: Alerts } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const counted = [
        // Support can see these but not decide on them.
        ...(['owner', 'mod'].includes(role)
          ? [{ to: '/user-reports' as PageKey, count: async () => ({ label: 'محتوى انخفى وينتظر قرارك', count: await countHidden() }) }]
          : []),
        ...SOURCES.filter((s) => !s.roles || s.roles.includes(role)).map((s) => ({ to: s.to, count: () => countSource(s) })),
      ].filter((s) => canAccess(role, s.to));
      const results = await Promise.all(counted.map(async (s) => ({ to: s.to, ...(await s.count()) })));
      if (cancelled) return;
      setLoaded({
        role,
        alerts: {
          sources: results.flatMap((r) => (r.count ? [{ ...r, count: r.count }] : [])),
          // A failed read gives no count, which is not the same as zero.
          incomplete: results.some((r) => r.count === null),
        },
      });
    };
    load();
    const t = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [role, refreshKey]);

  return loaded?.role === role ? loaded.alerts : LOADING;
}

export default function AlertsBell({ alerts }: { alerts: Alerts }) {
  const sources = alerts.sources ?? [];
  const total = sources.reduce((sum, s) => sum + s.count, 0);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="التنبيهات"
        aria-expanded={open}
        className="relative rounded-md border border-border bg-card p-2 text-muted-foreground transition-colors hover:bg-muted"
      >
        <BellIcon />
        {total > 0 ? (
          <span className="absolute -top-1 -left-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-bold text-white">
            {total > 99 ? '99+' : total}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute left-0 z-50 mt-2 w-72 rounded-md border border-border bg-card shadow-lg">
          <div className="border-b border-border px-4 py-2 text-xs font-bold text-foreground">تنبيهات تحتاج إجراء</div>
          {sources.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-muted-foreground">
              {alerts.sources === null ? 'جاري التحميل...' : alerts.incomplete ? 'ما قدرنا نعرف وش ينتظرك' : 'ما فيه شي ينتظرك الحين'}
            </div>
          ) : (
            <div className="divide-y divide-border">
              {sources.map((s) => (
                <Link
                  key={s.label}
                  to={s.to}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between px-4 py-2.5 text-sm text-foreground transition-colors hover:bg-muted"
                >
                  <span>{s.label}</span>
                  <span className="badge bg-destructive-soft text-destructive-ink">{s.count}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
