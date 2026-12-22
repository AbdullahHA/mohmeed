import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { useConfirm } from '../context/ConfirmContext';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import { friendlyDbError } from '../lib/friendlyError';

type Status = 'pending' | 'approved' | 'rejected' | 'suspended';

type Row = {
  id: string;
  full_name: string;
  bio: string;
  destination_id: string;
  languages: string[];
  specialties: string[];
  price_label: string;
  photo_url: string | null;
  status: Status;
  login_email: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  rating_avg: number;
  rating_count: number;
  destination_name?: string;
};

type Tab = 'all' | Status;

const TABS: { key: Tab; label: string }[] = [
  { key: 'pending', label: 'قيد المراجعة' },
  { key: 'approved', label: 'معتمدون' },
  { key: 'suspended', label: 'موقوفون' },
  { key: 'rejected', label: 'مرفوضون' },
  { key: 'all', label: 'الكل' },
];

const STATUS_LABEL: Record<Status, string> = {
  pending: 'قيد المراجعة',
  approved: 'معتمد',
  rejected: 'مرفوض',
  suspended: 'موقوف',
};
const STATUS_CLASS: Record<Status, string> = {
  pending: 'bg-gold-soft text-gold-ink',
  approved: 'bg-success-soft text-success-ink',
  rejected: 'bg-destructive/10 text-destructive',
  suspended: 'bg-destructive/10 text-destructive',
};

// supabase-js throws FunctionsHttpError for a non-2xx edge function
// response, with the raw Response on `.context` — read its JSON body for
// the specific error code the contract documents, falling back to the
// generic message if that fails for any reason.
async function describeApproveError(fnError: unknown): Promise<string> {
  const labels: Record<string, string> = {
    guide_id_and_login_email_required: 'أدخل بريدًا إلكترونيًا صالحًا',
    invalid_json: 'طلب غير صالح',
    missing_auth: 'يجب تسجيل الدخول من جديد',
    invalid_session: 'جلستك منتهية، سجّل الدخول من جديد',
    forbidden: 'ما عندك صلاحية الموافقة على المرشدين',
    guide_not_found: 'المرشد غير موجود',
    not_pending: 'هذا الطلب تمت مراجعته مسبقًا',
    email_already_registered: 'هذا البريد مستخدم لحساب آخر بالفعل',
    invite_failed: 'تعذّر إرسال دعوة الحساب، جرّب مرة ثانية',
  };
  const ctx = (fnError as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (body?.error) return labels[body.error] ?? body.error;
    } catch {
      // fall through to the generic message below
    }
  }
  return (fnError as Error | null)?.message ?? 'خطأ غير متوقع';
}

export default function TourGuides() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tab, setTab] = useState<Tab>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approvingRow, setApprovingRow] = useState<Row | null>(null);
  const [approveEmail, setApproveEmail] = useState('');
  const [approveError, setApproveError] = useState<string | null>(null);
  const confirm = useConfirm();

  const load = async () => {
    const { data } = await supabase
      .from('tour_guides')
      .select(
        'id,full_name,bio,destination_id,languages,specialties,price_label,photo_url,status,login_email,submitted_at,reviewed_at,rating_avg,rating_count'
      )
      .order('submitted_at', { ascending: false });
    const list = data ?? [];
    const destinationIds = Array.from(new Set(list.map((r) => r.destination_id)));
    const { data: destinations } = destinationIds.length
      ? await supabase.from('destinations').select('id,name').in('id', destinationIds)
      : { data: [] as { id: string; name: string }[] };
    const names: Record<string, string> = {};
    (destinations ?? []).forEach((d) => (names[d.id] = d.name));
    setRows(list.map((r) => ({ ...r, destination_name: names[r.destination_id] ?? r.destination_id })));
  };

  useEffect(() => {
    load();
  }, []);

  const openApprove = (row: Row) => {
    setApprovingRow(row);
    setApproveEmail('');
    setApproveError(null);
  };

  const confirmApprove = async () => {
    if (!approvingRow) return;
    const email = approveEmail.trim().toLowerCase();
    if (!email.includes('@')) {
      setApproveError('أدخل بريدًا إلكترونيًا صالحًا');
      return;
    }
    setBusyId(approvingRow.id);
    setApproveError(null);
    const { error: fnError } = await supabase.functions.invoke('approve-tour-guide', {
      body: { guide_id: approvingRow.id, login_email: email },
    });
    if (fnError) {
      setBusyId(null);
      setApproveError(await describeApproveError(fnError));
      return;
    }
    logAction({
      type: 'mod',
      action: 'الموافقة على مرشد سياحي',
      target: approvingRow.full_name,
      diff: { status: { before: 'pending', after: 'approved' }, login_email: { before: null, after: email } },
    });
    setBusyId(null);
    setApprovingRow(null);
    setApproveEmail('');
    load();
  };

  const setStatus = async (row: Row, status: Status, action: string, confirmLabel: string, destructive: boolean, description?: string) => {
    if (!(await confirm({ title: `${confirmLabel} "${row.full_name}"؟`, description, confirmLabel, destructive }))) return;
    setBusyId(row.id);
    setError(null);
    const { data: auth } = await supabase.auth.getUser();
    const { error: updateError } = await supabase
      .from('tour_guides')
      .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: auth.user?.id })
      .eq('id', row.id);
    setBusyId(null);
    if (updateError) {
      setError(friendlyDbError(updateError));
      return;
    }
    logAction({ type: 'mod', action, target: row.full_name, diff: { status: { before: row.status, after: status } } });
    load();
  };

  const reject = (row: Row) => setStatus(row, 'rejected', 'رفض طلب مرشد سياحي', 'رفض', true);
  const suspend = (row: Row) =>
    setStatus(row, 'suspended', 'إيقاف مرشد سياحي', 'إيقاف', true, 'سيفقد الوصول لبوابة المرشدين فورًا، ولن يظهر في دليل المرشدين بالتطبيق.');
  const reinstate = (row: Row) => setStatus(row, 'approved', 'إعادة تفعيل مرشد سياحي', 'تفعيل', false);

  const filtered = useMemo(() => (tab === 'all' ? rows ?? [] : (rows ?? []).filter((r) => r.status === tab)), [rows, tab]);
  const pendingCount = (rows ?? []).filter((r) => r.status === 'pending').length;
  const approvedCount = (rows ?? []).filter((r) => r.status === 'approved').length;

  const columns: DataTableColumn<Row>[] = [
    {
      key: 'guide',
      label: 'المرشد',
      sortValue: (r) => r.full_name,
      render: (r) => (
        <div className="flex items-center gap-3">
          {r.photo_url ? (
            <a href={r.photo_url} target="_blank" rel="noreferrer" className="shrink-0" onClick={(e) => e.stopPropagation()}>
              <img src={r.photo_url} alt="" className="h-10 w-10 rounded-full object-cover" />
            </a>
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-primary-ink">
              {r.full_name.trim().charAt(0) || '؟'}
            </div>
          )}
          <div>
            <div className="font-bold text-foreground">{r.full_name}</div>
            <div className="text-xs text-muted-foreground">{r.destination_name}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'tags',
      label: 'اللغات والتخصصات',
      render: (r) => (
        <div className="flex max-w-xs flex-wrap gap-1">
          {[...r.languages, ...r.specialties].length === 0 ? (
            <span className="text-xs text-muted-foreground">—</span>
          ) : (
            [...r.languages, ...r.specialties].map((tag, i) => (
              <span key={`${tag}-${i}`} className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-bold text-primary-ink">
                {tag}
              </span>
            ))
          )}
        </div>
      ),
    },
    { key: 'price', label: 'السعر', className: 'text-xs text-muted-foreground', render: (r) => r.price_label || '—' },
    {
      key: 'rating',
      label: 'التقييم',
      className: 'num',
      sortValue: (r) => r.rating_avg,
      render: (r) =>
        r.rating_count > 0 ? (
          <span className="text-xs font-bold text-gold-ink">
            {'★'.repeat(Math.round(r.rating_avg))} {r.rating_avg.toFixed(1)} ({r.rating_count})
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">لا تقييمات</span>
        ),
    },
    {
      key: 'status',
      label: 'الحالة',
      sortValue: (r) => r.status === 'pending' ? r.submitted_at : r.reviewed_at ?? r.submitted_at,
      render: (r) => (
        <div>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
          <div className="mt-1 text-[10px] text-muted-foreground">
            {new Date(r.status === 'pending' ? r.submitted_at : r.reviewed_at ?? r.submitted_at).toLocaleDateString('ar-u-ca-gregory')}
          </div>
        </div>
      ),
    },
    {
      key: 'actions',
      label: '',
      render: (r) => (
        <div className="flex flex-wrap gap-2">
          {r.status === 'pending' ? (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  openApprove(r);
                }}
                disabled={busyId === r.id}
                className="rounded-md bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                موافقة
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  reject(r);
                }}
                disabled={busyId === r.id}
                className="rounded-md border border-border px-3 py-1.5 text-xs font-bold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
              >
                رفض
              </button>
            </>
          ) : null}
          {r.status === 'approved' ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                suspend(r);
              }}
              disabled={busyId === r.id}
              className="rounded-md border border-border px-3 py-1.5 text-xs font-bold text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
            >
              إيقاف
            </button>
          ) : null}
          {r.status === 'suspended' ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                reinstate(r);
              }}
              disabled={busyId === r.id}
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              إعادة تفعيل
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-foreground">المرشدون السياحيون</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          الموافقة على طلبات المرشدين تنشئ لهم حساب دخول حقيقي لبوابة المرشدين (دعوة بريد إلكتروني لتعيين كلمة مرور).
        </p>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="قيد المراجعة" value={rows === null ? '—' : String(pendingCount)} />
        <StatTile label="معتمدون" value={rows === null ? '—' : String(approvedCount)} />
        <StatTile label="إجمالي الطلبات" value={rows === null ? '—' : String(rows.length)} />
      </div>

      {error ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}

      {approvingRow ? (
        <div className="surface-card mb-6 flex flex-col gap-4 p-5">
          <h2 className="text-sm font-bold text-foreground">الموافقة على: {approvingRow.full_name}</h2>
          <p className="text-xs text-muted-foreground">
            بيوصل المرشد بريد إلكتروني على هذا العنوان لتعيين كلمة مرور ودخول بوابة المرشدين.
          </p>
          <Field label="البريد الإلكتروني لتسجيل الدخول">
            <input
              value={approveEmail}
              onChange={(e) => setApproveEmail(e.target.value)}
              dir="ltr"
              type="email"
              className="input"
              placeholder="guide@example.com"
            />
          </Field>
          {approveError ? <p className="text-sm text-destructive">{approveError}</p> : null}
          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={confirmApprove}
              disabled={busyId === approvingRow.id}
              className="rounded-md bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {busyId === approvingRow.id ? 'جاري الموافقة...' : 'تأكيد الموافقة'}
            </button>
            <button onClick={() => setApprovingRow(null)} className="text-sm font-semibold text-muted-foreground">
              إلغاء
            </button>
          </div>
        </div>
      ) : null}

      <div className="mb-4 flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
              tab === t.key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-secondary'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={rows === null ? null : filtered}
        rowKey={(r) => r.id}
        emptyMessage="ما فيه طلبات بهذي الحالة."
        searchPlaceholder="بحث بالاسم أو الوجهة أو اللغات..."
        searchFields={(r) => [r.full_name, r.destination_name, ...r.languages, ...r.specialties]}
      />
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface-card p-4">
      <div className="num text-2xl font-bold text-foreground">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}
