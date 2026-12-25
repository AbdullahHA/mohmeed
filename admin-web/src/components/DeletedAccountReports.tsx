import { useEffect, useState } from 'react';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { fetchAll } from '../lib/fetchAll';
import { contentLabel, messageText } from '../lib/reportedContent';
import DataTable, { type DataTableColumn } from './DataTable';

type Row = {
  id: string;
  source: 'user' | 'community';
  who_left: 'reported' | 'reporter';
  reported_user_id: string | null;
  reason: string;
  content_kind: string | null;
  content_text: string | null;
  status: string;
  reported_at: string;
  archived_at: string;
  name: string;
};

const KEPT_DAYS = 90;

const formatDay = (time: string | number) =>
  new Date(time).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });

async function readArchive(): Promise<Row[]> {
  await supabase.rpc('clear_old_reports');
  const rows = await fetchAll<Omit<Row, 'name'>>((from, to) =>
    supabase
      .from('report_archive')
      .select('id,source,who_left,reported_user_id,reason,content_kind,content_text,status,reported_at,archived_at')
      .order('archived_at', { ascending: false })
      .order('id')
      .range(from, to)
      .setHeader(HANDLED_READ_HEADER, '1')
  );
  const ids = [...new Set(rows.flatMap((r) => r.reported_user_id ?? []))];
  const { data: people } = ids.length ? await supabase.from('profiles').select('id,name').in('id', ids) : { data: [] };
  const names = new Map((people ?? []).map((p) => [p.id as string, p.name as string]));
  return rows.map((r) => ({ ...r, name: r.reported_user_id ? names.get(r.reported_user_id) ?? 'حساب غير معروف' : 'حساب محذوف' }));
}

const COLUMNS: DataTableColumn<Row>[] = [
  {
    key: 'report',
    label: 'البلاغ',
    render: (r) => (
      <div>
        <div className="font-bold">{r.reason}</div>
        {r.content_text ? (
          <div className="mt-0.5 text-xs text-muted-foreground">
            {contentLabel(r.content_kind ?? '')}: «{messageText(r.content_text)}»
          </div>
        ) : r.content_kind ? (
          <div className="mt-0.5 text-xs text-muted-foreground">{contentLabel(r.content_kind)}</div>
        ) : null}
      </div>
    ),
  },
  { key: 'name', label: 'المُبلَّغ عنه', render: (r) => r.name },
  { key: 'left', label: 'اللي حذف حسابه', render: (r) => (r.who_left === 'reported' ? 'المُبلَّغ عنه' : 'المُبلِّغ') },
  {
    key: 'status',
    label: 'الحالة',
    render: (r) =>
      r.status === 'open' ? (
        <span className="badge bg-warning-soft text-warning-ink">ما انراجع</span>
      ) : (
        <span className="badge bg-muted text-muted-foreground">تمت مراجعته</span>
      ),
  },
  { key: 'reported', label: 'وصل', className: 'num text-xs text-muted-foreground', render: (r) => formatDay(r.reported_at) },
  {
    key: 'until',
    label: 'ينحذف',
    className: 'num text-xs text-muted-foreground',
    render: (r) => formatDay(new Date(r.archived_at).getTime() + KEPT_DAYS * 86_400_000),
  },
];

/** Reports whose reporter or reported person deleted their account. Nothing from the profile is kept. */
export default function DeletedAccountReports() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    readArchive().then(
      (loaded) => {
        if (!active) return;
        setFailed(false);
        setRows(loaded);
      },
      () => {
        if (active) setFailed(true);
      }
    );
    return () => {
      active = false;
    };
  }, [version]);

  return (
    <section aria-label="بلاغات حسابات محذوفة" className="mt-8">
      <h2 className="text-sm font-bold text-foreground">بلاغات حسابات محذوفة</h2>
      <p className="mt-1 mb-3 text-xs leading-5 text-muted-foreground">
        المُبلِّغ أو المُبلَّغ عنه حذف حسابه. يبقى البلاغ 90 يوم بدون اسمه ولا بياناته، وبعدها ينحذف لحاله.
      </p>
      {failed ? (
        <div role="alert" className="surface-card flex items-center justify-between gap-3 p-4 text-sm text-destructive">
          <span>ما انحمّلت بلاغات الحسابات المحذوفة.</span>
          <button type="button" onClick={() => setVersion((v) => v + 1)} className="shrink-0 font-bold underline">
            إعادة المحاولة
          </button>
        </div>
      ) : (
        <DataTable columns={COLUMNS} rows={rows} rowKey={(r) => r.id} emptyMessage="ما فيه بلاغات من حسابات محذوفة" />
      )}
    </section>
  );
}
