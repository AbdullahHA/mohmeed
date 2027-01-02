import { useCallback, useEffect, useRef, useState } from 'react';
import { messageTime } from '../lib/messageTime';
import { diffRows } from '../lib/auditDiff';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import Drawer from '../components/Drawer';
import LoadFailed from '../components/LoadFailed';
import DataTable, { type DataTableColumn } from '../components/DataTable';

type Row = {
  id: string;
  actor_id: string;
  type: string;
  action: string;
  target: string;
  diff: unknown;
  note: string | null;
  device: string | null;
  at: string;
  actor_name?: string;
};

const TYPE_LABELS: Record<string, string> = {
  mod: 'إشراف',
  content: 'محتوى',
  settings: 'إعدادات',
  security: 'أمان',
  data: 'بيانات',
};

const PAGE = 200;
// A note that is only the kind and id of something, kept for the records.
const RAW_ID = /^\w+ [0-9a-f-]{36}$/i;

export default function Audit() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [selected, setSelected] = useState<Row | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const count = useRef(0);
  const changes = diffRows(selected?.diff);

  const loadOlder = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    const from = count.current;
    const { data, error } = await supabase
      .from('admin_audit_log')
      .select('id,actor_id,type,action,target,diff,note,device,at')
      .order('at', { ascending: false })
      .order('id')
      .range(from, from + PAGE - 1)
      .setHeader(HANDLED_READ_HEADER, '1');
    if (error) {
      setFailed(true);
      setLoading(false);
      return;
    }
    const actorIds = Array.from(new Set(data.map((r) => r.actor_id)));
    const { data: profiles } = actorIds.length
      ? await supabase.from('profiles').select('id,name').in('id', actorIds)
      : { data: [] as { id: string; name: string }[] };
    const names = new Map((profiles ?? []).map((p) => [p.id, p.name]));
    count.current = from + data.length;
    setMore(data.length === PAGE);
    // What was logged meanwhile pushes the rest down, so a row can come twice.
    setRows((prev) => {
      const known = new Set(prev?.map((r) => r.id));
      return [...(prev ?? []), ...data.filter((r) => !known.has(r.id)).map((r) => ({ ...r, actor_name: names.get(r.actor_id) }))];
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadOlder();
  }, [loadOlder]);

  const columns: DataTableColumn<Row>[] = [
    {
      key: 'type',
      label: 'النوع',
      sortValue: (r) => TYPE_LABELS[r.type] ?? r.type,
      render: (r) => (
        <span className="badge bg-secondary text-primary-ink">
          {TYPE_LABELS[r.type] ?? r.type}
        </span>
      ),
    },
    { key: 'action', label: 'العملية', sortValue: (r) => r.action, render: (r) => <span className="font-semibold text-foreground">{r.action}</span> },
    { key: 'target', label: 'الهدف', className: 'text-xs text-muted-foreground', render: (r) => r.target },
    {
      key: 'actor',
      label: 'العضو',
      className: 'text-xs text-muted-foreground',
      sortValue: (r) => r.actor_name ?? r.actor_id,
      render: (r) => <span dir="ltr">{r.actor_name ?? r.actor_id.slice(0, 8)}</span>,
    },
    {
      key: 'at',
      label: 'الوقت',
      className: 'num text-xs text-muted-foreground',
      sortValue: (r) => new Date(r.at).getTime(),
      render: (r) => messageTime(r.at),
    },
  ];

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-foreground">سجل العمليات</h1>
      <p className="mb-6 text-sm text-muted-foreground">كل تغيير يتسجّل هنا وما ينحذف. للقراءة فقط، ويشوفه المالك.</p>

      {failed ? <LoadFailed text="ما قدرنا نحمّل السجل." onRetry={() => void loadOlder()} /> : null}
      {failed && rows === null ? null : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={setSelected}
          emptyMessage={rows && rows.length > 0 ? 'ما فيه نتائج مطابقة' : 'ما فيه عمليات مسجّلة بعد'}
          searchPlaceholder="بحث بالعملية أو الهدف أو العضو أو النوع..."
          searchFields={(r) => [r.action, r.target, r.actor_name, TYPE_LABELS[r.type] ?? r.type]}
        />
      )}
      {more && rows ? (
        <button
          onClick={() => void loadOlder()}
          disabled={loading}
          className="mt-4 rounded-lg whitespace-nowrap border border-border bg-card px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
        >
          {loading ? 'جاري التحميل...' : 'عرض الأقدم'}
        </button>
      ) : null}

      <Drawer open={selected != null} onClose={() => setSelected(null)} title="تفاصيل العملية">
        {selected ? (
          <div className="flex flex-col gap-4 text-sm">
            <Field label="الوقت" value={messageTime(selected.at)} />
            <Field label="العضو" value={selected.actor_name ?? selected.actor_id} />
            <Field label="النوع" value={TYPE_LABELS[selected.type] ?? selected.type} />
            <Field label="العملية" value={selected.action} />
            <Field label="الهدف" value={selected.target} />
            {selected.note && !RAW_ID.test(selected.note) ? <Field label="الملاحظة" value={selected.note} /> : null}
            {selected.device ? <Field label="الجهاز" value={selected.device} /> : null}
            {changes.length > 0 ? (
              <div>
                <div className="mb-1 text-xs font-bold text-muted-foreground">التغييرات</div>
                <div className="surface-card divide-y divide-border">
                  {changes.map(({ label, before, after }) => (
                    <div key={label} className="flex items-start justify-between gap-4 p-2 text-xs">
                      <span className="shrink-0 text-muted-foreground">{label}</span>
                      <span className="min-w-0 break-words text-left">
                        {before !== null ? (
                          <>
                            <bdi className="text-destructive">{before}</bdi>
                            {' ← '}
                          </>
                        ) : null}
                        <bdi className={before !== null ? 'text-success-ink' : 'text-foreground'}>{after}</bdi>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="mb-0.5 text-xs font-bold text-muted-foreground">{label}</div>
      <div className="text-foreground">{value}</div>
    </div>
  );
}
