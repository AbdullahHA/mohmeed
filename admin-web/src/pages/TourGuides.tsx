import { useEffect, useMemo, useState } from 'react';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { useConfirm } from '../context/ConfirmContext';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import { friendlyDbError } from '../lib/friendlyError';
import { guidePrice } from '../lib/guidePrice';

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
  /** Null for an old application from the website form, which has no app account behind it. */
  applicant?: { username: string } | null;
  contact?: { phone: string; license_number: string | null } | null;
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
  pending: 'bg-warning-soft text-warning-ink',
  approved: 'bg-success-soft text-success-ink',
  rejected: 'bg-destructive-soft text-destructive-ink',
  suspended: 'bg-destructive-soft text-destructive-ink',
};

const BASE_COLUMNS =
  'id,full_name,bio,destination_id,languages,specialties,price_label,photo_url,status,submitted_at,reviewed_at,rating_avg,rating_count';

const REVIEW_ERRORS: Record<string, string> = {
  forbidden: 'ما عندك صلاحية مراجعة المرشدين',
  not_pending: 'هذا الطلب تمت مراجعته مسبقًا',
  application_changed: 'صاحب الطلب عدّل بياناته وأنت تراجعه. البيانات الجديدة ظاهرة الحين، راجعها ثم قرر.',
  no_account: 'هذا طلب قديم من نموذج الموقع وما له حساب بالتطبيق. اطلب من صاحبه يقدّم من داخل التطبيق.',
};

export default function TourGuides() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [tab, setTab] = useState<Tab>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

  const load = async () => {
    // Falls back to the older columns until migration 0076 has been run.
    const withAccount = await supabase
      .from('tour_guides')
      .select(`${BASE_COLUMNS},applicant:profiles!applicant_id(username),contact:tour_guide_contacts(phone,license_number)`)
      .setHeader(HANDLED_READ_HEADER, '1')
      .order('submitted_at', { ascending: false });
    const result = withAccount.error
      ? await supabase.from('tour_guides').select(BASE_COLUMNS).order('submitted_at', { ascending: false })
      : withAccount;
    if (result.error) {
      setError(friendlyDbError(result.error));
      setRows([]);
      return;
    }
    const list = (result.data ?? []) as unknown as Row[];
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

  const review = async (row: Row, approve: boolean) => {
    const confirmLabel = approve ? 'قبول' : 'رفض';
    const ok = await confirm({
      title: `${confirmLabel} "${row.full_name}"؟`,
      description: approve
        ? `${row.contact?.license_number ? 'تأكدت من رقم رخصته؟' : 'تنبيه: ما كتب رقم رخصة إرشاد سياحي.'} بيظهر في دليل المرشدين، ويقدر أي مستخدم يراسله من التطبيق، وبيوصله إشعار بالقبول.`
        : 'بيوصله إشعار داخل التطبيق، ويقدر يعدّل بياناته ويقدّم مرة ثانية.',
      confirmLabel,
      destructive: !approve,
    });
    if (!ok) return;
    setBusyId(row.id);
    setError(null);
    const { error: reviewError } = await supabase.rpc('review_tour_guide_application', {
      _guide_id: row.id,
      _approve: approve,
      _submitted_at: row.submitted_at,
    });
    setBusyId(null);
    if (reviewError) {
      if (reviewError.message === 'application_changed') await load();
      setError(REVIEW_ERRORS[reviewError.message] ?? friendlyDbError(reviewError));
      return;
    }
    logAction({
      type: 'mod',
      action: approve ? 'قبول مرشد سياحي' : 'رفض طلب مرشد سياحي',
      target: row.full_name,
      diff: { status: { before: 'pending', after: approve ? 'approved' : 'rejected' } },
    });
    load();
  };

  const setStatus = async (row: Row, status: Status, action: string, confirmLabel: string, destructive: boolean, description?: string) => {
    if (!(await confirm({ title: `${confirmLabel} "${row.full_name}"؟`, description, confirmLabel, destructive }))) return;
    setBusyId(row.id);
    setError(null);
    const { data: auth } = await supabase.auth.getUser();
    const { data: changed, error: updateError } = await supabase
      .from('tour_guides')
      .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: auth.user?.id })
      .eq('id', row.id)
      .eq('status', row.status)
      .select('id');
    setBusyId(null);
    if (updateError) {
      setError(friendlyDbError(updateError));
      return;
    }
    if (changed.length === 0) {
      setError('حالة المرشد تغيّرت وأنت تراجعه. الحالة الجديدة ظاهرة الحين.');
      load();
      return;
    }
    logAction({ type: 'mod', action, target: row.full_name, diff: { status: { before: row.status, after: status } } });
    load();
  };

  const suspend = (row: Row) =>
    setStatus(row, 'suspended', 'إيقاف مرشد سياحي', 'إيقاف', true, 'ما راح يظهر في دليل المرشدين، وما يقدر يرسل للمسافرين كمرشد.');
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
            <div className="text-xs text-muted-foreground">
              {r.destination_name}
              {r.applicant ? (
                <>
                  {' · '}
                  <bdi>@{r.applicant.username}</bdi>
                </>
              ) : r.applicant === null ? (
                ' · طلب قديم بدون حساب'
              ) : null}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'phone',
      label: 'الجوال',
      className: 'text-xs',
      render: (r) =>
        r.contact ? (
          <a href={`tel:${r.contact.phone}`} dir="ltr" className="font-bold text-primary-ink" onClick={(e) => e.stopPropagation()}>
            {r.contact.phone}
          </a>
        ) : (
          <span className="text-muted-foreground">—</span>
        ),
    },
    {
      key: 'license',
      label: 'رقم الرخصة',
      className: 'text-xs',
      render: (r) =>
        r.contact?.license_number ? (
          <bdi className="font-bold text-foreground">{r.contact.license_number}</bdi>
        ) : (
          <span className="text-destructive">بدون رخصة</span>
        ),
    },
    {
      key: 'bio',
      label: 'النبذة',
      render: (r) => <p className="max-w-xs whitespace-pre-line text-xs text-muted-foreground">{r.bio || '—'}</p>,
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
              <span key={`${tag}-${i}`} className="badge bg-secondary text-primary-ink">
                {tag}
              </span>
            ))
          )}
        </div>
      ),
    },
    { key: 'price', label: 'السعر', className: 'text-xs text-muted-foreground', render: (r) => guidePrice(r.price_label ?? '') || '—' },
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
          <span className={`badge ${STATUS_CLASS[r.status]}`}>{STATUS_LABEL[r.status]}</span>
          <div className="mt-1 text-xs text-muted-foreground">
            {new Date(r.status === 'pending' ? r.submitted_at : r.reviewed_at ?? r.submitted_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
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
                  if (r.applicant === null) setError(REVIEW_ERRORS.no_account);
                  else review(r, true);
                }}
                disabled={busyId === r.id}
                className="rounded-lg whitespace-nowrap bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                قبول
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  review(r, false);
                }}
                disabled={busyId === r.id}
                className="btn-danger-sm"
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
              className="btn-danger-sm"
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
              className="rounded-lg whitespace-nowrap bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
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
          الطلبات تجي من داخل التطبيق. لما تقبل الطلب يصير حساب المستخدم مرشد معتمد ويقدر المسافرون يراسلونه.
        </p>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="قيد المراجعة" value={rows === null ? '—' : String(pendingCount)} />
        <StatTile label="معتمدون" value={rows === null ? '—' : String(approvedCount)} />
        <StatTile label="إجمالي الطلبات" value={rows === null ? '—' : String(rows.length)} />
      </div>

      {error ? <p className="mb-4 text-sm text-destructive">{error}</p> : null}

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
        rows={rows === null ? null : filtered}
        rowKey={(r) => r.id}
        emptyMessage="ما فيه طلبات بهذي الحالة."
        searchPlaceholder="بحث بالاسم أو الجوال أو رقم الرخصة..."
        searchFields={(r) => [r.full_name, r.destination_name, r.applicant?.username, r.contact?.phone, r.contact?.license_number, ...r.languages, ...r.specialties]}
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
