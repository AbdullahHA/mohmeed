import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { supabase, HANDLED_READ_HEADER } from '../lib/supabase';
import { DEFAULT_ZONE, wallTime } from '../lib/timeZones';
import { fetchAll } from '../lib/fetchAll';
import { fetchTripStats } from '../lib/tripStats';
import { fetchCheckInActivity } from '../lib/adminActivity';
import { fetchSuspended, setSuspended, SUSPEND_DESCRIPTION } from '../lib/suspension';
import { logAction } from '../lib/auditLog';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { usePreviewRole } from '../context/PreviewRoleContext';
import { matchesSearch } from '../lib/foldArabic';
import { friendlyDbError } from '../lib/friendlyError';
import { downloadCsv } from '../lib/csv';
import { deleteAccount, downloadAccountData, findAccountByEmail } from '../lib/accountData';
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
  const isOwner = displayRole === 'owner';
  const location = useLocation();
  // An email is looked up on the server: this page never loads anyone's.
  const email = isOwner && /^\S+@\S+\.\S+$/.test(query.trim()) ? query.trim().toLowerCase() : null;
  const [byEmail, setByEmail] = useState<{ email: string; people: Row[]; error: string | null } | null>(null);
  const [dataBusy, setDataBusy] = useState<'copy' | 'delete' | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const openUserId = (location.state as { openUserId?: string } | null)?.openUserId;

  const openUser = async (u: Row) => {
    setSelected(u);
    setReason('');
    setDataError(null);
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
    if (!email) return;
    let active = true;
    // After the typing stops.
    const timer = setTimeout(async () => {
      const { ids, error } = await findAccountByEmail(email);
      const found = ids.length ? await supabase.rpc('admin_list_profiles').in('id', ids).setHeader(HANDLED_READ_HEADER, '1') : null;
      if (active) setByEmail({ email, people: (found?.data ?? []) as Row[], error: error ?? (found?.error ? friendlyDbError(found.error) : null) });
    }, 600);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [email]);

  const downloadData = async (u: Row) => {
    setDataError(null);
    setDataBusy('copy');
    const error = await downloadAccountData(u.id, u.username);
    setDataBusy(null);
    if (error) return setDataError(error);
    showToast('نزلت النسخة على جهازك');
    logAction({ type: 'data', action: 'تنزيل نسخة من بيانات شخص', target: `@${u.username}` });
  };

  const removeAccount = async (u: Row) => {
    setDataError(null);
    const sure = await confirm({
      title: `حذف حساب ${u.name} نهائيًا؟`,
      description: 'ينحذف الحساب وكل اللي فيه: الرحلات والصور والرسائل والوثائق. وما يرجع أبدًا.\nإذا انطلبت نسخة من البيانات، نزّلها قبل الحذف.',
      confirmLabel: 'حذف نهائي',
      destructive: true,
      typeToConfirm: u.username,
    });
    if (!sure) return;
    setDataBusy('delete');
    const error = await deleteAccount(u.id);
    setDataBusy(null);
    if (error) return setDataError(error);
    showToast('انحذف الحساب');
    logAction({ type: 'data', action: 'حذف حساب شخص', target: `@${u.username}` });
    setSelected(null);
    setRows((prev) => prev && prev.filter((r) => r.id !== u.id));
    setByEmail((prev) => prev && { ...prev, people: prev.people.filter((r) => r.id !== u.id) });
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

  const emailResult = email && byEmail?.email === email ? byEmail : null;
  const filtered = email
    ? emailResult?.people ?? []
    : (rows ?? []).filter((r) => matchesSearch(r.name, query) || matchesSearch(r.username, query));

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
          placeholder={isOwner ? 'بحث بالاسم أو المعرّف أو الإيميل...' : 'بحث بالاسم أو المعرّف...'}
          className="input min-w-0 flex-1 sm:max-w-sm"
        />
        <button
          onClick={() =>
            downloadCsv(
              'users',
              filtered.map((u) => ({ ...u, manager: u.is_admin ? 'نعم' : 'لا', joined: wallTime(u.created_at, DEFAULT_ZONE).replace('T', ' ') })),
              [
                { key: 'name', label: 'الاسم' },
                { key: 'username', label: 'المعرّف' },
                { key: 'manager', label: 'مدير' },
                { key: 'joined', label: 'تاريخ الانضمام' },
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
        rows={rows === null || (email && !emailResult) ? null : filtered}
        rowKey={(u) => u.id}
        onRowClick={openUser}
        emptyMessage={emailResult ? emailResult.error ?? 'ما فيه حساب بهذا الإيميل. لازم يكون الإيميل كامل.' : 'ما فيه نتائج'}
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
                <div className="mt-0.5 text-xs text-muted-foreground">تسجيل وصول، مع الخاص</div>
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

            {isOwner ? (
              <div className="mt-6 border-t border-border pt-4">
                <h3 className="mb-1 text-xs font-bold text-muted-foreground">بيانات الشخص</h3>
                <p className="mb-3 text-xs leading-5 text-muted-foreground">
                  إذا وصلك طلب بالإيميل، تأكد إنه من إيميل الحساب نفسه.
                </p>
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => downloadData(selected)}
                    disabled={dataBusy !== null}
                    className="min-h-11 rounded-lg whitespace-nowrap border border-border px-4 py-2 text-sm font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                  >
                    {dataBusy === 'copy' ? 'جاري التجهيز...' : 'تنزيل نسخة من البيانات'}
                  </button>
                  {selected.is_admin ? (
                    <p className="text-xs leading-5 text-muted-foreground">هذا الحساب من الفريق. لحذفه أزله من صفحة الفريق أول.</p>
                  ) : (
                    <button onClick={() => removeAccount(selected)} disabled={dataBusy !== null} className="btn-danger">
                      {dataBusy === 'delete' ? 'جاري الحذف...' : 'حذف الحساب نهائيًا'}
                    </button>
                  )}
                </div>
                {dataError ? <p role="alert" className="mt-3 text-sm text-destructive">{dataError}</p> : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
