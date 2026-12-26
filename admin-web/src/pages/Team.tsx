import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { ROLE_LABELS, ALL_ROLES, effectiveRole, type AdminRole } from '../lib/roles';
import { ShieldIcon } from '../components/icons';
import Switch from '../components/Switch';
import TeamBadge from '../components/TeamBadge';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useToast } from '../context/ToastContext';
import { logAction } from '../lib/auditLog';
import { friendlyDbError } from '../lib/friendlyError';

type Row = {
  id: string;
  name: string;
  username: string;
  admin_role: string | null;
  /** Missing until 0095_release_104.sql is run. */
  team_badge?: boolean;
};

// supabase-js throws FunctionsHttpError for a non-2xx edge function
// response, with the raw Response on `.context` — same pattern TourGuides.tsx
// uses to read the specific error code the invite-admin/set-admin-role
// contracts document, falling back to the generic message otherwise.
const FN_ERROR_LABELS: Record<string, string> = {
  missing_auth: 'يجب تسجيل الدخول من جديد',
  invalid_session: 'جلستك منتهية، سجّل الدخول من جديد',
  forbidden: 'ما عندك صلاحية تنفيذ هذا الإجراء',
  invalid_json: 'طلب غير صالح',
  email_and_role_required: 'أدخل بريدًا إلكترونيًا صالحًا واختر دورًا',
  profile_id_and_role_required: 'طلب غير صالح',
  invalid_role: 'دور غير صالح',
  email_already_registered: 'هذا البريد مستخدم لحساب آخر بالفعل — ما ينعمل له دعوة بهذي الطريقة',
  invite_failed: 'تعذّر إرسال الدعوة، جرّب مرة ثانية',
  profile_update_failed: 'تم إنشاء الحساب لكن تعذّر منحه صلاحية إداري — راجع الدعم الفني',
  target_not_found: 'العضو غير موجود',
  cannot_change_own_role: 'ما تقدر تغيّر دورك أنت بنفسك — اطلب من مالك ثاني',
  // The next three come from remove_staff_member (0093_release_103b.sql).
  not_allowed: 'هذا الإجراء لمالك النظام فقط',
  cannot_remove_yourself: 'ما تقدر تزيل نفسك. اطلبها من مالك ثاني',
  not_staff: 'هذا الحساب خارج الفريق من قبل. أعد تحميل الصفحة',
  cannot_remove_last_owner: 'ما ينفع — لازم يبقى مالك نظام واحد على الأقل',
};

async function describeFnError(fnError: unknown): Promise<string> {
  const ctx = (fnError as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const body = await ctx.json();
      if (body?.error) return FN_ERROR_LABELS[body.error] ?? body.error;
    } catch {
      // fall through to the generic message below
    }
  }
  return (fnError as Error | null)?.message ?? 'خطأ غير متوقع';
}

export default function Team() {
  const { profile } = useAuth();
  const confirm = useConfirm();
  const { showToast } = useToast();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<AdminRole>('mod');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);

  const load = async () => {
    // Only the team is asked for: the server stops at 1000 rows, and the rest of them are travelers.
    const { data } = await supabase.rpc('admin_list_profiles').eq('is_admin', true).order('id');
    const admins = ((data ?? []) as any[])
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ id: r.id, name: r.name, username: r.username, admin_role: r.admin_role }));
    const { data: badges } = await supabase
      .from('profiles')
      .select('id,team_badge')
      .in('id', admins.map((r) => r.id))
      .setHeader(HANDLED_READ_HEADER, '1');
    const badgeOf = new Map((badges ?? []).map((b) => [b.id as string, b.team_badge as boolean]));
    setRows(admins.map((r) => ({ ...r, team_badge: badgeOf.get(r.id) })));
  };

  useEffect(() => {
    load();
  }, []);

  const handleInvite = async () => {
    const email = inviteEmail.trim().toLowerCase();
    setInviteError(null);
    setInviteSuccess(null);
    if (!email.includes('@')) {
      setInviteError('أدخل بريدًا إلكترونيًا صالحًا');
      return;
    }
    setInviting(true);
    const { error: fnError } = await supabase.functions.invoke('invite-admin', {
      body: { email, role: inviteRole, redirect_to: window.location.origin + import.meta.env.BASE_URL + 'account' },
    });
    setInviting(false);
    if (fnError) {
      setInviteError(await describeFnError(fnError));
      return;
    }
    logAction({
      type: 'security',
      action: 'دعوة عضو فريق جديد',
      target: email,
      diff: { admin_role: { before: null, after: inviteRole } },
    });
    setInviteEmail('');
    setInviteSuccess(`تم إرسال دعوة إلى ${email} بدور «${ROLE_LABELS[inviteRole]}» — بيوصله بريد لتعيين كلمة مرور.`);
    load();
  };

  const changeRole = async (row: Row, role: AdminRole) => {
    const currentRole = effectiveRole(row.admin_role) as AdminRole;
    if (role === currentRole) return;
    setMemberError(null);
    if (
      !(await confirm({
        title: `تغيير دور "${row.name}" من «${ROLE_LABELS[currentRole]}» إلى «${ROLE_LABELS[role]}»؟`,
        confirmLabel: 'تغيير الدور',
        destructive: true,
      }))
    )
      return;
    setBusyId(row.id);
    const { error: fnError } = await supabase.functions.invoke('set-admin-role', {
      body: { profile_id: row.id, role },
    });
    setBusyId(null);
    if (fnError) {
      setMemberError(await describeFnError(fnError));
      return;
    }
    logAction({
      type: 'security',
      action: 'تغيير دور عضو فريق',
      target: row.name,
      diff: { admin_role: { before: currentRole, after: role } },
    });
    load();
  };

  const setBadge = async (row: Row, on: boolean) => {
    setMemberError(null);
    setBusyId(row.id);
    // The database writes this one to the audit log itself.
    const { error } = await supabase.rpc('set_team_badge', { _user_id: row.id, _on: on });
    setBusyId(null);
    if (error) {
      setMemberError(`ما تغيّرت شارة "${row.name}". ${FN_ERROR_LABELS[error.message] ?? friendlyDbError(error)}`);
      return;
    }
    showToast(on ? `ظهرت شارة الفريق عند "${row.name}"` : `اختفت شارة الفريق من "${row.name}"`);
    load();
  };

  const removeMember = async (row: Row) => {
    setMemberError(null);
    if (
      !(await confirm({
        title: `إزالة "${row.name}" من الفريق؟`,
        description:
          'يتوقف دخول لوحة التحكم مباشرة، ويبقى الحساب والرحلات في التطبيق مثل ما هي.\nلو احتجت ترجّع الحساب للفريق لاحقًا، تلزم دعوة لبريد ثاني.',
        confirmLabel: 'إزالة من الفريق',
        destructive: true,
      }))
    )
      return;
    setBusyId(row.id);
    // The database writes this one to the audit log itself.
    const { error } = await supabase.rpc('remove_staff_member', { _user_id: row.id });
    setBusyId(null);
    if (error) {
      setMemberError(`ما تمت إزالة "${row.name}" من الفريق. ${FN_ERROR_LABELS[error.message] ?? friendlyDbError(error)}`);
      return;
    }
    showToast(`خرج "${row.name}" من الفريق`);
    load();
  };

  const columns: DataTableColumn<Row>[] = [
    {
      key: 'name',
      label: 'العضو',
      sortValue: (r) => r.name,
      render: (r) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-primary-ink">
            {r.name.charAt(0)}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-bold text-foreground">
              {r.name}
              {r.id === profile?.id ? <span className="text-xs font-normal text-muted-foreground">(أنت)</span> : null}
              {r.team_badge ? <TeamBadge /> : null}
            </div>
            <div className="text-xs text-muted-foreground" dir="ltr">@{r.username}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      label: 'الدور',
      render: (r) => {
        const isSelf = r.id === profile?.id;
        const role = effectiveRole(r.admin_role) as AdminRole;
        return (
          <select
            value={role}
            disabled={isSelf || busyId === r.id}
            onChange={(e) => changeRole(r, e.target.value as AdminRole)}
            className="input w-auto py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-60"
          >
            {ALL_ROLES.map((ro) => (
              <option key={ro} value={ro}>
                {ROLE_LABELS[ro]}
              </option>
            ))}
          </select>
        );
      },
    },
    ...(rows?.some((r) => r.team_badge !== undefined)
      ? [
          {
            key: 'badge',
            label: 'شارة الفريق في التطبيق',
            render: (r: Row) => (
              <Switch
                checked={r.team_badge === true}
                onChange={(on) => setBadge(r, on)}
                label={`شارة الفريق عند ${r.name}`}
                disabled={busyId === r.id || r.team_badge === undefined}
              />
            ),
          },
        ]
      : []),
    {
      key: 'remove',
      label: '',
      render: (r) =>
        r.id === profile?.id ? null : (
          <button onClick={() => removeMember(r)} disabled={busyId === r.id} className="btn-danger-sm">
            إزالة من الفريق
          </button>
        ),
    },
  ];

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-foreground">الفريق والصلاحيات</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        كل أعضاء الفريق اللي عندهم دخول للوحة التحكم، ودورهم الحالي.
      </p>

      <div className="surface-card mb-6 flex flex-col gap-3 p-5">
        <h2 className="text-sm font-bold text-foreground">دعوة عضو جديد</h2>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">البريد الإلكتروني</label>
            <input
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              dir="ltr"
              type="email"
              placeholder="name@example.com"
              className="input"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-muted-foreground">الدور</label>
            <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as AdminRole)} className="input">
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={handleInvite}
            disabled={inviting || !inviteEmail.trim()}
            className="shrink-0 rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {inviting ? 'جاري الإرسال...' : 'دعوة'}
          </button>
        </div>
        {inviteError ? <p className="text-sm text-destructive">{inviteError}</p> : null}
        {inviteSuccess ? <p className="text-sm text-success-ink">{inviteSuccess}</p> : null}
      </div>

      {memberError ? <p role="alert" className="mb-4 text-sm text-destructive">{memberError}</p> : null}

      <div className="mb-6 flex items-start gap-2 text-xs leading-5 text-muted-foreground">
        <span aria-hidden className="mt-0.5">ⓘ</span>
        <span>
          الدعوة وتغيير الأدوار مقصورة على صاحب المشروع عمدًا، لمنع تصعيد الصلاحيات لو انخُرق حساب إداري — ويُتحقق من ذلك
          من جهة الخادم أيضًا، مو بس هذي الواجهة. ما تقدر تغيّر دورك أنت، وما ينسمح ببقاء صفر مالكين.
        </span>
      </div>

      <div className="surface-card mb-6 flex items-start gap-3 p-4">
        <span className="mt-0.5 shrink-0 text-primary-ink">
          <ShieldIcon size={24} />
        </span>
        <div>
          <h2 className="text-sm font-bold text-foreground">الدخول بخطوتين</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            رمز من الجوال بعد كلمة المرور. اختياري حاليًا، وكل عضو يفعّله لحسابه من{' '}
            <Link to="/account" className="font-bold text-primary-ink underline underline-offset-2">
              إعدادات الحساب
            </Link>
            . ما تظهر لنا هنا قائمة باللي فعّلوه، فاسألهم مباشرة.
          </p>
        </div>
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        emptyMessage="ما فيه أعضاء فريق بعد"
        searchPlaceholder="بحث بالاسم أو المعرّف..."
        searchFields={(r) => [r.name, r.username]}
      />
    </div>
  );
}
