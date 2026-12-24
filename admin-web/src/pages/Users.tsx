import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fetchAll } from '../lib/fetchAll';
import { fetchTripStats } from '../lib/tripStats';
import { fetchCheckInActivity } from '../lib/adminActivity';
import { fetchSuspended, setSuspended, SUSPEND_DESCRIPTION } from '../lib/suspension';
import { logAction } from '../lib/auditLog';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { usePreviewRole } from '../context/PreviewRoleContext';
import { downloadCsv } from '../lib/csv';
import Drawer from '../components/Drawer';
import DataTable, { type DataTableColumn } from '../components/DataTable';

type Row = { id: string; name: string; username: string; emoji: string; is_admin: boolean; created_at: string };

/** A number is null when it could not be loaded. */
type UserStats = { userId: string; trips: number | null; checkIns: number | null };

export default function Users() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Row | null>(null);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [suspended, setSuspendedIds] = useState<Map<string, string>>(new Map());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { displayRole } = usePreviewRole();
  const location = useLocation();
  const openUserId = (location.state as { openUserId?: string } | null)?.openUserId;

  const openUser = async (u: Row) => {
    setSelected(u);
    setReason('');
    setStats(null);
    const [trips, checkIns] = await Promise.all([
      fetchTripStats().catch(() => null),
      fetchCheckInActivity().catch(() => null),
    ]);
    setStats({
      userId: u.id,
      trips: trips && trips.filter((t) => t.owner_id === u.id).length,
      checkIns: checkIns && checkIns.filter((c) => c.user_id === u.id).length,
    });
  };

  const changeSuspension = async (u: Row, suspend: boolean) => {
    if (
      suspend &&
      !(await confirm({ title: `إيقاف حساب ${u.name}؟`, description: SUSPEND_DESCRIPTION, confirmLabel: 'إيقاف الحساب', destructive: true }))
    )
      return;
    setBusy(true);
    const { error, warning } = await setSuspended(u.id, suspend, reason.trim());
    setBusy(false);
    if (error) {
      showToast(error);
      return;
    }
    showToast(warning ?? (suspend ? `توقف حساب ${u.name}` : `رجع حساب ${u.name}`));
    logAction({ type: 'security', action: suspend ? 'إيقاف حساب' : 'إرجاع حساب', target: `${u.name} @${u.username}`, note: reason.trim() || undefined });
    setReason('');
    setSuspendedIds(await fetchSuspended());
  };

  useEffect(() => {
    fetchSuspended().then(setSuspendedIds);
    (async () => {
      const data = await fetchAll<any>((from, to) =>
        supabase.rpc('admin_list_profiles').order('created_at', { ascending: false }).order('id').range(from, to)
      );
      setRows(data);
      if (openUserId) {
        const match = data.find((r) => r.id === openUserId);
        if (match) openUser(match);
      }
    })();
  }, []);

  // Not the numbers of whoever was opened before.
  const shownStats = stats?.userId === selected?.id ? stats : null;

  const filtered = (rows ?? []).filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return r.name.toLowerCase().includes(q) || r.username.toLowerCase().includes(q);
  });

  const columns: DataTableColumn<Row>[] = [
    {
      key: 'name',
      label: 'المستخدم',
      render: (u) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-base">{u.emoji}</div>
          <div>
            <div className="font-bold text-foreground">
              {u.name}
              {u.is_admin ? <span className="mr-1 badge bg-gold-soft text-gold-ink">مدير</span> : null}
              {suspended.has(u.id) ? <span className="mr-1 badge bg-destructive-soft text-destructive-ink">موقوف</span> : null}
            </div>
            <div className="text-xs text-muted-foreground" dir="ltr">@{u.username}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'created_at',
      label: 'تاريخ الانضمام',
      className: 'num text-xs text-muted-foreground',
      render: (u) => new Date(u.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn'),
    },
  ];

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-bold text-foreground">المستخدمون</h1>
        <span className="text-sm text-muted-foreground">{rows ? `${rows.length} مستخدم` : ''}</span>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="بحث بالاسم أو المعرّف..."
          className="input min-w-0 flex-1 sm:max-w-sm"
        />
        <button
          onClick={() =>
            downloadCsv(
              'users',
              filtered,
              [
                { key: 'name', label: 'الاسم' },
                { key: 'username', label: 'المعرّف' },
                { key: 'is_admin', label: 'مدير' },
                { key: 'created_at', label: 'تاريخ الانضمام' },
              ]
            )
          }
          disabled={filtered.length === 0}
          className="shrink-0 rounded-lg whitespace-nowrap border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
        >
          تصدير CSV
        </button>
      </div>

      <div className="mb-4 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
        <span aria-hidden className="mt-0.5">ⓘ</span>
        <span>اضغط على أي شخص تشوف نشاطه، أو توقف حسابه. ترقية «مدير» من صفحة الفريق.</span>
      </div>

      <DataTable
        columns={columns}
        rows={rows === null ? null : filtered}
        rowKey={(u) => u.id}
        onRowClick={openUser}
        emptyMessage="ما فيه نتائج"
      />

      <Drawer open={selected != null} onClose={() => setSelected(null)} title={selected?.name ?? ''}>
        {selected ? (
          <div>
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-secondary text-2xl">{selected.emoji}</div>
              <div>
                <div className="text-base font-bold text-foreground">
                  {selected.name}
                  {selected.is_admin ? (
                    <span className="mr-1 badge bg-gold-soft text-gold-ink">مدير</span>
                  ) : null}
                </div>
                <div className="text-xs text-muted-foreground" dir="ltr">@{selected.username}</div>
              </div>
            </div>

            <div className="mb-5 text-xs text-muted-foreground">
              انضم بتاريخ {new Date(selected.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
            </div>

            <h3 className="mb-2 text-xs font-bold text-muted-foreground">النشاط</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="surface-card p-3 text-center">
                <div className="num text-lg font-bold text-foreground">{shownStats?.trips ?? '—'}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">رحلة أنشأها</div>
              </div>
              <div className="surface-card p-3 text-center">
                <div className="num text-lg font-bold text-foreground">{shownStats?.checkIns ?? '—'}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">تسجيل حضور، مع الخاص</div>
              </div>
            </div>

            {['owner', 'mod'].includes(displayRole) && !selected.is_admin ? (
              <div className="mt-6 border-t border-border pt-4">
                <h3 className="mb-2 text-xs font-bold text-muted-foreground">الحساب</h3>
                {suspended.has(selected.id) ? (
                  <>
                    <p className="mb-3 text-sm text-foreground">
                      <span className="badge bg-destructive-soft text-destructive-ink">موقوف</span>
                      {suspended.get(selected.id) ? <span className="mr-2">{suspended.get(selected.id)}</span> : null}
                    </p>
                    <button
                      onClick={() => changeSuspension(selected, false)}
                      disabled={busy}
                      className="rounded-lg whitespace-nowrap border border-border px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                    >
                      إرجاع الحساب
                    </button>
                  </>
                ) : (
                  <>
                    <label className="mb-3 block text-xs text-muted-foreground">
                      <span className="mb-1 block">السبب (يظهر لفريقك)</span>
                      <input className="input" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
                    </label>
                    <button onClick={() => changeSuspension(selected, true)} disabled={busy} className="btn-danger w-full disabled:opacity-50">
                      إيقاف الحساب
                    </button>
                  </>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
