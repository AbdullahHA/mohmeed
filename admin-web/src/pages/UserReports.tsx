import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { saveFailure } from '../lib/friendlyError';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { usePreviewRole } from '../context/PreviewRoleContext';
import { fetchSuspended, setSuspended, SUSPEND_DESCRIPTION } from '../lib/suspension';
import { logAction } from '../lib/auditLog';
import { fetchAll } from '../lib/fetchAll';
import { countReports, type ReportCounts, type ReportTab } from '../lib/reports';
import HiddenContent from '../components/HiddenContent';
import ReviewedReports, { ReportTabs } from '../components/ReviewedReports';
import DeletedAccountReports from '../components/DeletedAccountReports';
import ReportedGuideChat, { type ChatPair } from '../components/ReportedGuideChat';
import {
  canRemoveMessage,
  contentAction,
  contentKey,
  contentLabel,
  loadStoredContent,
  messageText,
  moderateContent,
  removeReportedMessage,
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
  /** The text was copied from the message by the server, not written by the reporter. */
  verified?: boolean;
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

// How the app starts the reason of a report about a whole chat with a guide.
const GUIDE_CHAT_REASON = 'محادثة مرشد:';

function CopiedMessage({
  kind,
  copy,
  state,
  busy,
  onRemove,
}: {
  kind: string;
  copy: { text: string; isPhoto: boolean; photo: string | null };
  state: 'removed' | 'gone' | null;
  busy: boolean;
  /** Null when the role may only read. */
  onRemove: (() => void) | null;
}) {
  const note = copy.photo
    ? 'الصورة منقولة من الرسالة نفسها'
    : !copy.isPhoto
      ? 'النص منقول من الرسالة نفسها'
      : onRemove
        ? 'ما قدرنا نعرض الصورة. يمكن انحذفت.'
        : 'الصورة تنفتح لمالك النظام أو مشرف المحتوى بس.';
  return (
    <div className="mt-1 flex flex-wrap items-start gap-2 rounded-md bg-secondary p-2 text-xs text-foreground">
      <div className="min-w-0 flex-1 basis-40">
        <span className="font-bold">{contentLabel(kind)}</span>
        {copy.photo ? (
          <a href={copy.photo} target="_blank" rel="noreferrer" className="mt-1.5 block w-fit">
            <img src={copy.photo} alt="الصورة المُبلَّغ عنها" className="h-32 w-32 rounded-md object-cover" />
          </a>
        ) : (
          <div className="mt-0.5 max-h-48 overflow-y-auto text-sm break-words whitespace-pre-line">«{copy.text}»</div>
        )}
        <div className="mt-1 text-muted-foreground">{note}</div>
      </div>
      {state ? (
        <span className="badge bg-muted text-muted-foreground">{state === 'removed' ? 'انحذفت الرسالة' : 'الرسالة منحذفة'}</span>
      ) : onRemove ? (
        <button onClick={onRemove} disabled={busy} className="btn-danger-sm">
          احذف الرسالة
        </button>
      ) : null}
    </div>
  );
}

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
  const text = content ? content.text : messageText(report.content_text ?? '');
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2 rounded-md bg-secondary p-2 text-xs text-foreground">
      {content?.imageUrl ? (
        <a href={content.imageUrl} target="_blank" rel="noreferrer" className="shrink-0">
          <img src={content.imageUrl} alt="الصورة المُبلَّغ عنها" className="h-12 w-12 rounded-md object-cover" />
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
  const [stored, setStored] = useState<Awaited<ReturnType<typeof loadStoredContent>>>({
    found: new Map(),
    checked: new Set(),
    copyOf: () => null,
  });
  // Private messages can't be read again, so what the removal answered is kept.
  const [removed, setRemoved] = useState<Map<string, 'removed' | 'gone'>>(new Map());
  const [chat, setChat] = useState<ChatPair | null>(null);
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

  const closeChat = useCallback(() => setChat(null), []);

  const markGroupReviewed = async (group: Group) => {
    setBusyKey(group.reported_user_id);
    const failure = saveFailure(await supabase.from('user_reports').update({ status: 'reviewed' }).in('id', group.reportIds).select('id'));
    setBusyKey(null);
    if (failure) {
      showToast(`ما انقفلت البلاغات. ${failure}`);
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

  const removeMessage = async (report: ReportRow, userName: string) => {
    const label = contentLabel(report.content_kind ?? '');
    const text = stored.copyOf(report)?.text;
    if (
      !(await confirm({
        title: 'حذف هذي الرسالة نهائيًا؟',
        description: `${label} من ${userName}${text ? `: «${text.length > 200 ? `${text.slice(0, 200)}...` : text}»` : ''}\nتختفي من المحادثة عند الكل، ونسختها تبقى مع البلاغ.`,
        confirmLabel: 'احذف الرسالة',
        destructive: true,
      }))
    )
      return;
    setBusyKey(report.id);
    const { removed: done, error } = await removeReportedMessage(report);
    setBusyKey(null);
    if (error) {
      showToast(`ما قدرنا نحذف الرسالة: ${error}`);
      return;
    }
    // Several people can report the same message.
    const same = groups.flatMap((g) => g.reports).filter(({ row }) => row.verified && contentKey(row) === contentKey(report));
    setRemoved((prev) => new Map([...prev, ...same.map(({ row }) => [row.id, done ? 'removed' : 'gone'] as const)]));
    showToast(done ? 'انحذفت الرسالة' : 'الرسالة منحذفة من قبل');
    // Without its words: the log is kept longer than the report is.
    if (done) logAction({ type: 'mod', action: 'حذف محتوى مُبلَّغ عنه', target: `${label} — ${userName}` });
  };

  const renderContent = (r: ReportRow, userName: string) => {
    if (!r.content_kind) return null;
    const copy = stored.copyOf(r);
    // Only these two roles can read trip messages, so for others "not found" says nothing.
    const checked = stored.checked.has(r.content_kind) && (r.content_kind !== 'trip_message' || ['owner', 'mod'].includes(displayRole));
    const content = stored.found.get(contentKey(r));
    if (copy) {
      return (
        <CopiedMessage
          kind={r.content_kind}
          copy={copy}
          state={removed.get(r.id) ?? (checked && !content ? 'gone' : null)}
          busy={busyKey === r.id}
          onRemove={canRemoveMessage(r, displayRole) ? () => removeMessage(r, userName) : null}
        />
      );
    }
    return (
      <ReportedContent
        report={r}
        content={content}
        checked={checked}
        action={contentAction(r.content_kind, displayRole)}
        busy={busyKey === r.id}
        onChange={(change) => changeContent(r, userName, change)}
      />
    );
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
          البلاغات على الأشخاص ورسائلهم ومنشوراتهم ورحلاتهم المنشورة، مجموعة حسب الشخص. راجعها خلال 24 ساعة من وصولها، والشدة عالية من 3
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
                        {r.reason.startsWith(GUIDE_CHAT_REASON) ? (
                          <button
                            onClick={() =>
                              setChat({
                                reporter: { id: r.reporter_id, name: reporter_name },
                                reported: { id: r.reported_user_id, name: g.reported_user_name },
                              })
                            }
                            className="tap font-bold whitespace-nowrap text-primary-ink"
                          >
                            افتح المحادثة
                          </button>
                        ) : null}
                        {renderContent(r, g.reported_user_name)}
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

      <DeletedAccountReports />
      <ReportedGuideChat pair={chat} onClose={closeChat} />
    </div>
  );
}
