import { useEffect, useState } from 'react';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { countOf, REPORTS } from '../lib/arabicCount';
import { friendlyDbError } from '../lib/friendlyError';
import { contentKey, contentLabel, loadStoredContent, type StoredContent } from '../lib/reportedContent';
import { useToast } from '../context/ToastContext';
import { usePreviewRole } from '../context/PreviewRoleContext';

type Decision = 'restored' | 'removed';
type Row = { content_kind: string; content_id: string; reported_user_id: string | null; reports: number; hidden_at: string };
type Item = Row & { name: string; content: StoredContent | undefined; checked: boolean };

const PAGE_SIZE = 50;

const DECISION_ERRORS: Record<string, string> = {
  not_allowed: 'دورك ما يسمح بهذا القرار',
  not_found: 'ما لقيناه. يمكن انحذف حساب صاحبه',
};

/** The oldest undecided ones, or null when they could not be read. */
async function readHidden(): Promise<{ items: Item[]; total: number } | null> {
  const { data, count, error } = await supabase
    .from('hidden_content')
    .select('content_kind,content_id,reported_user_id,reports,hidden_at', { count: 'exact' })
    .is('decision', null)
    .order('hidden_at')
    .order('content_id')
    .limit(PAGE_SIZE)
    .setHeader(HANDLED_READ_HEADER, '1')
    .overrideTypes<Row[], { merge: false }>();
  // The table comes with 0094_release_january.sql.
  if (error) return ['PGRST205', '42P01'].includes(error.code) ? { items: [], total: 0 } : null;
  const authors = [...new Set(data.flatMap((r) => r.reported_user_id ?? []))];
  const [{ data: people }, { found, checked }] = await Promise.all([
    authors.length ? supabase.from('profiles').select('id,name').in('id', authors) : { data: [] },
    loadStoredContent(data),
  ]);
  const names = new Map((people ?? []).map((p) => [p.id as string, p.name as string]));
  return {
    total: count ?? data.length,
    items: data.map((r) => ({
      ...r,
      name: r.reported_user_id === null ? 'حساب محذوف' : names.get(r.reported_user_id) ?? 'حساب غير معروف',
      content: found.get(contentKey(r)),
      // Without a writer to match, "not found" doesn't prove it is gone.
      checked: r.reported_user_id !== null && checked.has(r.content_kind),
    })),
  };
}

/** What several people reported and the database hid on its own. Staff decide if it comes back. */
export default function HiddenContent() {
  const { showToast } = useToast();
  const { displayRole } = usePreviewRole();
  // Same roles as review_hidden_content in the database.
  const canDecide = ['owner', 'mod'].includes(displayRole);
  const [hidden, setHidden] = useState<{ items: Item[]; total: number }>({ items: [], total: 0 });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Each decision reads the list again.
  const [version, setVersion] = useState(0);
  const load = () => setVersion((v) => v + 1);
  const { items, total } = hidden;

  useEffect(() => {
    let active = true;
    readHidden().then((result) => {
      if (!active) return;
      setFailed(result === null);
      if (result) setHidden(result);
    });
    return () => {
      active = false;
    };
  }, [version]);

  const decide = async (item: Row, decision: Decision, canUndo = true) => {
    setBusy(contentKey(item));
    // The database writes this one to the audit log itself.
    const { error } = await supabase.rpc('review_hidden_content', {
      _kind: item.content_kind,
      _id: item.content_id,
      _decision: decision,
    });
    setBusy(null);
    if (error) {
      showToast(DECISION_ERRORS[error.message] ?? friendlyDbError(error));
      load();
      return;
    }
    const other = decision === 'restored' ? 'removed' : 'restored';
    showToast(decision === 'restored' ? 'رجع للناس' : 'يبقى محذوف', canUndo ? () => decide(item, other, false) : undefined);
    load();
  };

  if (failed) {
    return (
      <div role="alert" className="surface-card mb-6 flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-destructive">
        ما انحمّل المحتوى اللي انخفى من البلاغات.
        <button
          onClick={load}
          className="rounded-lg whitespace-nowrap border border-border px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }
  if (items.length === 0) return null;

  return (
    <section aria-label="انخفى من البلاغات" className="surface-card mb-6 overflow-hidden">
      <div className="border-b border-border p-4">
        <h2 className="text-sm font-bold text-foreground">
          {canDecide ? 'انخفى وينتظر قرارك' : 'انخفى وينتظر المراجعة'} <span className="num">({total})</span>
        </h2>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          بلّغ عنه 3 أشخاص مختلفين أو أكثر، فانخفى عن الناس لين تراجعه. صاحبه للحين يشوفه.
          {canDecide ? '' : ' القرار لمالك النظام أو مشرف المحتوى.'}
        </p>
      </div>
      <div className="divide-y divide-border">
        {items.map((item) => {
          const key = contentKey(item);
          return (
            <div key={key} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {item.content?.imageUrl ? (
                  <a href={item.content.imageUrl} target="_blank" rel="noreferrer" className="shrink-0">
                    <img src={item.content.imageUrl} alt="الصورة المُبلَّغ عنها" className="h-14 w-14 rounded-lg object-cover" />
                  </a>
                ) : null}
                <div className="min-w-0">
                  <div className="text-sm font-bold break-words text-foreground">
                    {contentLabel(item.content_kind)}
                    {item.content?.text ? <span className="font-normal">: «{item.content.text}»</span> : null}
                  </div>
                  {item.content ? null : (
                    <div className="text-xs text-muted-foreground">
                      {item.checked ? 'المحتوى نفسه انحذف من قبل.' : 'ما قدرنا نعرض المحتوى نفسه.'}
                    </div>
                  )}
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>{item.name}</span>
                    <span className="num badge bg-destructive-soft text-destructive-ink">
                      {countOf(item.reports, REPORTS)}
                    </span>
                    <span>انخفى {new Date(item.hidden_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long' })}</span>
                  </div>
                </div>
              </div>
              {canDecide ? (
                <div className="flex shrink-0 items-center gap-2">
                  {item.checked && !item.content ? null : (
                    <button
                      onClick={() => decide(item, 'restored')}
                      disabled={busy === key}
                      className="rounded-lg whitespace-nowrap border border-border px-4 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                    >
                      ترجعه
                    </button>
                  )}
                  <button onClick={() => decide(item, 'removed')} disabled={busy === key} className="btn-danger-sm">
                    يبقى محذوف
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {total > items.length ? (
        <p className="border-t border-border p-3 text-xs text-muted-foreground">
          هذي أقدم {items.length} من {total}. الباقي يظهر بعد ما تخلص منها.
        </p>
      ) : null}
    </section>
  );
}
