import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { usePreviewRole } from '../context/PreviewRoleContext';
import { fetchSuspended, setSuspended, SUSPEND_DESCRIPTION } from '../lib/suspension';
import { logAction } from '../lib/auditLog';
import { fetchAll } from '../lib/fetchAll';
import { countReports, type ReportCounts, type ReportTab } from '../lib/reports';
import HiddenContent from '../components/HiddenContent';
import ReviewedReports, { ReportTabs } from '../components/ReviewedReports';
import {
  contentAction,
  contentKey,
  contentLabel,
  loadStoredContent,
  moderateContent,
  type ContentAction,
  type StoredContent,
} from '../lib/reportedContent';

type ReportRow = {
  id: string;
  reporter_id: string;
  reported_user_id: string;
  reason: string;
  status: 'open' | 'reviewed';
  created_at: string;
  // Missing until 0084_release_safety.sql is run, and empty on older reports.
  content_kind?: string | null;
  content_id?: string | null;
  content_text?: string | null;
};

type Group = {
  reported_user_id: string;
  reported_user_name: string;
  reportIds: string[];
  reports: { row: ReportRow; reporter_name: string }[];
  earliestCreatedAt: string;
};

function severityOf(reportCount: number): 'low' | 'medium' | 'high' {
  if (reportCount >= 3) return 'high';
  if (reportCount >= 2) return 'medium';
  return 'low';
}

const SEVERITY_LABEL = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة' } as const;
const SEVERITY_CLASS = {
  high: 'bg-destructive-soft text-destructive-ink',
  medium: 'bg-warning-soft text-warning-ink',
  low: 'bg-muted text-muted-foreground',
} as const;

function ReportedContent({
  report,
  content,
  checked,
  action,
  busy,
  onChange,
}: {
  report: ReportRow;
  content: StoredContent | undefined;
  checked: boolean;
  action: ContentAction | null;
  busy: boolean;
  onChange: (change: ContentAction | 'show') => void;
}) {
  // The report's own text comes from the reporter's phone and can be edited
  // there, so it is shown only when the stored content isn't available.
  const text = content ? content.text : report.content_text;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 rounded-md bg-secondary p-2 text-xs text-foreground">
      {content?.imageUrl ? (
        <a href={content.imageUrl} target="_blank" rel="noreferrer" className="shrink-0">
          <img src={content.imageUrl} alt="صورة المنشور" className="h-12 w-12 rounded-md object-cover" />
        </a>
      ) : null}
      <div className="min-w-0 flex-1">
        <span className="font-bold">{contentLabel(report.content_kind ?? '')}</span>
        {text ? <span className="break-words">: «{text}»</span> : null}
        {content ? null : (
          <div className="mt-0.5 text-muted-foreground">
            {checked ? 'ما لقينا هذا المحتوى عند المُبلَّغ عنه، يمكن انحذف أو انخفى. ' : ''}
            {text ? 'النص مثل ما وصل من المُبلِّغ.' : ''}
          </div>
        )}
      </div>
      {content?.hidden ? <span className="badge bg-destructive-soft text-destructive-ink">مخفي</span> : null}
      {content && action === 'hide' ? (
        <button
          onClick={() => onChange(content.hidden ? 'show' : 'hide')}
          disabled={busy}
          className="rounded-sm whitespace-nowrap border border-border bg-card px-2.5 py-1 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:opacity-50"
        >
          {content.hidden ? 'إظهار' : 'إخفاء'}
        </button>
      ) : null}
      {content && (action === 'delete' || action === 'unpublish') ? (
        <button
          onClick={() => onChange(action)}
          disabled={busy}
          className="btn-danger-sm"
        >
          {action === 'delete' ? 'حذف' : 'إلغاء النشر'}
        </button>
      ) : null}
    </div>
  );
}

export default function UserReports() {
  const [loaded, setLoaded] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [tab, setTab] = useState<ReportTab>('open');
  const [counts, setCounts] = useState<ReportCounts | null>(null);
  const [failed, setFailed] = useState(false);
  // Changes on every load, so an open list of reviewed reports starts again.
  const [version, setVersion] = useState(0);
  const [suspended, setSuspendedIds] = useState<Map<string, string>>(new Map());
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [stored, setStored] = useState<{ found: Map<string, StoredContent>; checked: Set<string> }>({
    found: new Map(),
    checked: new Set(),
  });
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { displayRole } = usePreviewRole();

  const load = async () => {
    setVersion((v) => v + 1);
    countReports('user_reports').then(setCounts);
    let open: ReportRow[];
    try {
      open = await fetchAll<ReportRow>((from, to) =>
        supabase.from('user_reports').select('*').eq('status', 'open').order('created_at').order('id').range(from, to)
      );
    } catch {
      setFailed(true);
      return;
    }
    setFailed(false);

    const profileIds = Array.from(new Set(open.flatMap((r) => [r.reporter_id, r.reported_user_id])));
    const [{ data: profiles }, storedContent, suspendedNow] = await Promise.all([
      profileIds.length ? supabase.from('profiles').select('id,name').in('id', profileIds) : Promise.resolve({ data: [] }),
      loadStoredContent(open),
      fetchSuspended(),
    ]);
    setSuspendedIds(suspendedNow);
    setStored(storedContent);
    const names: Record<string, string> = {};
    (profiles ?? []).forEach((p: any) => (names[p.id] = p.name));

    const byUser = new Map<string, Group>();
    for (const r of open) {
      const report = { row: r, reporter_name: names[r.reporter_id] ?? r.reporter_id };
      const existing = byUser.get(r.reported_user_id);
      if (existing) {
        existing.reportIds.push(r.id);
        existing.reports.push(report);
        if (r.created_at < existing.earliestCreatedAt) existing.earliestCreatedAt = r.created_at;
      } else {
        byUser.set(r.reported_user_id, {
          reported_user_id: r.reported_user_id,
          reported_user_name: names[r.reported_user_id] ?? r.reported_user_id,
          reportIds: [r.id],
          reports: [report],
          earliestCreatedAt: r.created_at,
        });
      }
    }
    setGroups(Array.from(byUser.values()).sort((a, b) => a.earliestCreatedAt.localeCompare(b.earliestCreatedAt)));
    // Last, so the page never says «no open reports» while it still loads.
    setLoaded(true);
  };

  useEffect(() => {
    load();
  }, []);

  const markGroupReviewed = async (group: Group) => {
    setBusyKey(group.reported_user_id);
    const { error } = await supabase.from('user_reports').update({ status: 'reviewed' }).in('id', group.reportIds);
    setBusyKey(null);
    if (error) {
      showToast(`تعذّرت مراجعة البلاغات: ${error.message}`);
      return;
    }
    showToast(`تمت مراجعة ${group.reportIds.length} بلاغ`, async () => {
      await supabase.from('user_reports').update({ status: 'open' }).in('id', group.reportIds);
      load();
    });
    logAction({
      type: 'mod',
      action: 'مراجعة بلاغات مستخدم',
      target: `${group.reported_user_name} — ${group.reportIds.length} بلاغ`,
      diff: { status: { before: 'open', after: 'reviewed' } },
    });
    load();
  };

  const suspend = async (group: Group) => {
    const ok = await confirm({
      title: `إيقاف حساب ${group.reported_user_name}؟`,
      description: SUSPEND_DESCRIPTION,
      confirmLabel: 'إيقاف الحساب',
      destructive: true,
    });
    if (!ok) return;
    const reason = `بلاغ: ${group.reports[0].row.reason}`;
    setBusyKey(group.reported_user_id);
    const { error, warning } = await setSuspended(group.reported_user_id, true, reason);
    setBusyKey(null);
    if (error) {
      showToast(error);
      return;
    }
    showToast(warning ?? `توقف حساب ${group.reported_user_name}`);
    logAction({ type: 'security', action: 'إيقاف حساب', target: group.reported_user_name, note: reason });
    load();
  };

  const changeContent = async (report: ReportRow, userName: string, change: ContentAction | 'show') => {
    const label = contentLabel(report.content_kind ?? '');
    const text = stored.found.get(contentKey(report))?.text;
    if (
      change === 'delete' &&
      !(await confirm({
        title: 'حذف هذا المحتوى نهائيًا؟',
        description: `${label} من ${userName}${text ? `: «${text}»` : ''}`,
        confirmLabel: 'حذف',
        destructive: true,
      }))
    )
      return;
    setBusyKey(report.id);
    const error = await moderateContent(report, change);
    setBusyKey(null);
    if (error) {
      showToast(`تعذّر تنفيذ الإجراء: ${error}`);
      return;
    }
    const done = { hide: 'إخفاء', show: 'إظهار', delete: 'حذف', unpublish: 'إلغاء نشر' }[change];
    showToast(change === 'unpublish' ? 'انشالت الرحلة من المنشورات' : `تم ${done} المحتوى`);
    logAction({ type: 'mod', action: `${done} محتوى مُبلَّغ عنه`, target: `${label} — ${userName}`, note: text });
    load();
  };

  const groupsWithSeverity = useMemo(
    () => groups.map((g) => ({ group: g, severity: severityOf(g.reportIds.length) })),
    [groups]
  );

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-foreground">بلاغات المستخدمين</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          البلاغات على الأشخاص ومنشوراتهم ورحلاتهم المنشورة، مجموعة حسب الشخص. راجعها خلال 24 ساعة من وصولها، والشدة عالية من 3
          بلاغات فأكثر على نفس الشخص.
        </p>
      </div>

      <HiddenContent />

      <ReportTabs tab={tab} counts={counts} onChange={setTab} />

      {tab === 'open' ? (
        <div className="surface-card divide-y divide-border">
          {failed ? (
            <div role="alert" className="flex items-center justify-between gap-3 p-4 text-sm text-destructive">
              <span>ما انحمّلت البلاغات المفتوحة.</span>
              <button type="button" onClick={load} className="shrink-0 font-bold underline">إعادة التحميل</button>
            </div>
          ) : null}
          {!loaded ? (
            failed ? null : <div className="p-4 text-sm text-muted-foreground">جاري التحميل...</div>
          ) : groupsWithSeverity.length === 0 ? (
            failed ? null : <div className="p-4 text-sm text-muted-foreground">ما فيه بلاغات مفتوحة</div>
          ) : (
            groupsWithSeverity.map(({ group: g, severity }) => (
              <div key={g.reported_user_id} className="flex items-start gap-3 p-4">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground">{g.reported_user_name}</span>
                    <span className="badge bg-muted text-muted-foreground">
                      {g.reportIds.length} بلاغ
                    </span>
                    <span className={`badge ${SEVERITY_CLASS[severity]}`}>
                      شدة {SEVERITY_LABEL[severity]}
                    </span>
                    {suspended.has(g.reported_user_id) ? <span className="badge bg-destructive-soft text-destructive-ink">موقوف</span> : null}
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1.5">
                    {g.reports.map(({ row: r, reporter_name }) => (
                      <div key={r.id} className="text-xs text-muted-foreground">
                        {reporter_name}: {r.reason} · {new Date(r.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                        {r.content_kind ? (
                          <ReportedContent
                            report={r}
                            content={stored.found.get(contentKey(r))}
                            checked={stored.checked.has(r.content_kind)}
                            action={contentAction(r.content_kind, displayRole)}
                            busy={busyKey === r.id}
                            onChange={(change) => changeContent(r, g.reported_user_name, change)}
                          />
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-stretch gap-2">
                  <button
                    onClick={() => markGroupReviewed(g)}
                    disabled={busyKey === g.reported_user_id}
                    className="rounded-lg whitespace-nowrap bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                  >
                    تمت المراجعة
                  </button>
                  {['owner', 'mod'].includes(displayRole) && !suspended.has(g.reported_user_id) ? (
                    <button onClick={() => suspend(g)} disabled={busyKey === g.reported_user_id} className="btn-danger-sm">
                      إيقاف الحساب
                    </button>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <ReviewedReports
          key={version}
          table="user_reports"
          about={{ table: 'profiles', column: 'reported_user_id' }}
          describe={(r) => (r.content_kind ? contentLabel(r.content_kind) : null)}
        />
      )}
    </div>
  );
}
