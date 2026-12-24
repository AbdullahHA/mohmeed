import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { ReportCounts, ReportTab, ReportTable } from '../lib/reports';

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'open', label: 'مفتوحة' },
  { key: 'reviewed', label: 'تمت مراجعتها' },
];

const PAGE_SIZE = 50;

export function ReportTabs({ tab, counts, onChange }: { tab: ReportTab; counts: ReportCounts | null; onChange: (tab: ReportTab) => void }) {
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      {TABS.map((t) => (
        <button
          key={t.key}
          type="button"
          onClick={() => onChange(t.key)}
          aria-pressed={tab === t.key}
          className={`rounded-lg whitespace-nowrap border px-4 py-2 text-xs font-bold transition-colors ${
            tab === t.key ? 'border-primary bg-secondary text-primary-ink' : 'border-border text-foreground hover:bg-muted'
          }`}
        >
          {t.label} {counts?.[t.key] != null ? <span className="num">({counts[t.key]})</span> : null}
        </button>
      ))}
    </div>
  );
}

type NamesTable = 'profiles' | 'communities';
type NameColumn = 'reported_user_id' | 'community_id';
type ReviewedReport = { id: string; reason: string; created_at: string; content_kind?: string | null };
type NamedReport = ReviewedReport & { name: string };
type Page = { rows: NamedReport[]; next: number | null };

/** One page of reviewed reports starting at `from`, or null when it could not be read. */
async function fetchPage(table: ReportTable, namesTable: NamesTable, column: NameColumn, from: number): Promise<Page | null> {
  const { data, count, error } = await supabase
    .from(table)
    .select('*', { count: 'exact' })
    .eq('status', 'reviewed')
    .order('created_at', { ascending: false })
    .order('id')
    .range(from, from + PAGE_SIZE - 1);
  if (error) return null;
  const ids = [...new Set(data.map((r) => r[column] as string))];
  const { data: named } = ids.length ? await supabase.from(namesTable).select('id,name').in('id', ids) : { data: [] };
  const names = new Map((named ?? []).map((n) => [n.id as string, n.name as string]));
  const end = from + data.length;
  return {
    rows: data.map((r) => ({ ...(r as ReviewedReport), name: names.get(r[column]) ?? r[column] })),
    next: data.length > 0 && end < (count ?? 0) ? end : null,
  };
}

/** The reviewed reports, newest first, one page at a time. Loads when it is first shown. */
export default function ReviewedReports({
  table,
  about,
  describe,
}: {
  table: ReportTable;
  /** Where the name of what was reported is kept, and the column pointing to it. */
  about: { table: NamesTable; column: NameColumn };
  /** Extra words after the reason. */
  describe?: (report: ReviewedReport) => string | null;
}) {
  const [rows, setRows] = useState<NamedReport[]>([]);
  // Where the next page starts. Null once everything is loaded.
  const [next, setNext] = useState<number | null>(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const { table: namesTable, column } = about;

  const showPage = (page: Page | null) => {
    setLoading(false);
    setFailed(page === null);
    if (!page) return;
    // A report reviewed meanwhile moves the pages, so one can arrive twice.
    setRows((prev) => [...prev, ...page.rows.filter((r) => !prev.some((p) => p.id === r.id))]);
    setNext(page.next);
  };

  useEffect(() => {
    let active = true;
    fetchPage(table, namesTable, column, 0).then((page) => {
      if (active) showPage(page);
    });
    return () => {
      active = false;
    };
  }, [table, namesTable, column]);

  const loadMore = async () => {
    if (next === null) return;
    setLoading(true);
    setFailed(false);
    showPage(await fetchPage(table, namesTable, column, next));
  };

  return (
    <>
      <div className="surface-card divide-y divide-border">
        {rows.map((r) => {
          const extra = describe?.(r);
          return (
            <div key={r.id} className="p-3 text-xs text-muted-foreground">
              <span className="font-bold text-foreground">{r.name}</span>: {r.reason}
              {extra ? ` · ${extra}` : ''} · {new Date(r.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
            </div>
          );
        })}
        {rows.length === 0 && !failed ? (
          <div className="p-4 text-sm text-muted-foreground">{loading ? 'جاري التحميل...' : 'ما فيه بلاغات تمت مراجعتها'}</div>
        ) : null}
        {failed ? (
          <div role="alert" className="p-4 text-sm text-destructive">ما انحمّلت البلاغات. جرّب مرة ثانية.</div>
        ) : null}
      </div>
      {next !== null && (rows.length > 0 || failed) ? (
        <button
          type="button"
          onClick={loadMore}
          disabled={loading}
          className="mt-4 rounded-lg whitespace-nowrap border border-border bg-card px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
        >
          {loading ? 'جاري التحميل...' : failed ? 'إعادة المحاولة' : 'عرض المزيد'}
        </button>
      ) : null}
    </>
  );
}
