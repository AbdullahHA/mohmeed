import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { usePreviewRole } from '../context/PreviewRoleContext';
import { logAction } from '../lib/auditLog';
import { fetchAll } from '../lib/fetchAll';
import { countReports, type ReportCounts, type ReportTab } from '../lib/reports';
import { readBans, type Ban } from '../lib/communityBans';
import { friendlyDbError, saveFailure } from '../lib/friendlyError';
import CommunityBans from '../components/CommunityBans';
import ReviewedReports, { ReportTabs } from '../components/ReviewedReports';

type ReportRow = {
  id: string;
  community_id: string;
  reporter_id: string;
  reported_message_id: string | null;
  reported_user_id: string | null;
  reason: string;
  status: 'open' | 'reviewed';
  created_at: string;
  /** Copied from the message when it was reported. */
  message_text: string | null;
  message_image: string | null;
};

type Severity = 'low' | 'medium' | 'high';

type Group = {
  targetKey: string;
  community_id: string;
  community_name: string;
  reported_message_id: string | null;
  reported_user_id: string | null;
  reported_user_name?: string;
  about_message: boolean;
  /** The message was deleted, and only the copy kept with the report is left. */
  message_gone: boolean;
  message_text?: string;
  message_from_name?: string;
  photo_path?: string;
  photo_url?: string;
  /** The reported member, or whoever wrote the reported message. */
  member_id: string | null;
  member_name?: string;
  reportIds: string[];
  reasons: { reporter_name: string; reason: string; created_at: string }[];
  earliestCreatedAt: string;
};

// The terms people accept promise an answer within a day.
const SLA_HOURS = 24;
const SEVERITY_LABEL: Record<Severity, string> = { high: 'عالية', medium: 'متوسطة', low: 'منخفضة' };
const SEVERITY_CLASS: Record<Severity, string> = {
  high: 'bg-destructive-soft text-destructive-ink',
  medium: 'bg-warning-soft text-warning-ink',
  low: 'bg-muted text-muted-foreground',
};

function severityOf(reportCount: number): Severity {
  if (reportCount >= 3) return 'high';
  if (reportCount >= 2) return 'medium';
  return 'low';
}

function slaDeadline(group: Group): Date {
  const created = new Date(group.earliestCreatedAt).getTime();
  return new Date(created + SLA_HOURS * 60 * 60 * 1000);
}

function slaBadge(deadline: Date, now: number): { text: string; className: string } {
  const remainingMs = deadline.getTime() - now;
  const remainingHours = remainingMs / (1000 * 60 * 60);
  if (remainingMs <= 0) {
    const overdueHours = Math.abs(remainingMs) / (1000 * 60 * 60);
    return {
      text: overdueHours < 1 ? 'متأخر' : `متأخر ${Math.round(overdueHours)} س`,
      className: 'bg-destructive-soft text-destructive-ink',
    };
  }
  if (remainingHours < 1) return { text: `متبقي ${Math.round(remainingMs / 60000)} د`, className: 'bg-destructive-soft text-destructive-ink' };
  if (remainingHours < 3) return { text: `متبقي ${Math.round(remainingHours)} س`, className: 'bg-warning-soft text-warning-ink' };
  return { text: `متبقي ${Math.round(remainingHours)} س`, className: 'bg-success-soft text-success-ink' };
}

export default function CommunityReports() {
  const [loaded, setLoaded] = useState(false);
  const [groups, setGroups] = useState<Group[]>([]);
  const [tab, setTab] = useState<ReportTab>('open');
  const [counts, setCounts] = useState<ReportCounts | null>(null);
  const [failed, setFailed] = useState(false);
  // Changes on every load, so an open list of reviewed reports starts again.
  const [version, setVersion] = useState(0);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [bans, setBans] = useState<Ban[] | 'loading' | 'failed'>('loading');
  const { showToast } = useToast();
  const confirm = useConfirm();
  const { displayRole } = usePreviewRole();
  // Same roles as the policy in 0084_release_safety.sql.
  const canRemoveMembers = displayRole === 'owner' || displayRole === 'mod';

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const load = async () => {
    setVersion((v) => v + 1);
    countReports('community_reports').then(setCounts);
    let open: ReportRow[];
    try {
      open = await fetchAll<ReportRow>((from, to) =>
        supabase.from('community_reports').select('id,community_id,reporter_id,reported_message_id,reported_user_id,reason,status,created_at,message_text,message_image').eq('status', 'open').order('created_at').order('id').range(from, to)
      );
    } catch {
      setFailed(true);
      return;
    }
    setFailed(false);

    const profileIds = Array.from(
      new Set(open.flatMap((r) => [r.reporter_id, r.reported_user_id].filter(Boolean) as string[]))
    );
    const communityIds = Array.from(new Set(open.map((r) => r.community_id)));
    const messageIds = Array.from(new Set(open.map((r) => r.reported_message_id).filter(Boolean) as string[]));

    const [{ data: profiles }, { data: communitiesData }, { data: messages, error: messagesError }] = await Promise.all([
      profileIds.length ? supabase.from('profiles').select('id,name').in('id', profileIds) : Promise.resolve({ data: [] }),
      communityIds.length ? supabase.from('communities').select('id,name').in('id', communityIds) : Promise.resolve({ data: [] }),
      messageIds.length ? supabase.from('community_messages').select('*').in('id', messageIds) : Promise.resolve({ data: [], error: null }),
    ]);

    const names: Record<string, string> = {};
    (profiles ?? []).forEach((p: any) => (names[p.id] = p.name));
    const authorIds = Array.from(new Set((messages ?? []).map((m: any) => m.from_id as string))).filter((id) => !names[id]);
    if (authorIds.length) {
      const { data: authors } = await supabase.from('profiles').select('id,name').in('id', authorIds);
      (authors ?? []).forEach((p: any) => (names[p.id] = p.name));
    }
    const communityNames: Record<string, string> = {};
    (communitiesData ?? []).forEach((c: any) => (communityNames[c.id] = c.name));
    const messageById: Record<string, { text: string; from_id: string; image_path?: string | null }> = {};
    (messages ?? []).forEach((m: any) => (messageById[m.id] = m));

    // Group photos are private, so each reported one needs a link of its own.
    const photoUrls: Record<string, string> = {};
    const paths = [...new Set([...Object.values(messageById).map((m) => m.image_path), ...open.map((r) => r.message_image)].flatMap((path) => path ?? []))];
    if (paths.length) {
      const { data: signed } = await supabase.storage.from('community-chat').createSignedUrls(paths, 3600);
      (signed ?? []).forEach((s) => {
        if (s.path && s.signedUrl) photoUrls[s.path] = s.signedUrl;
      });
    }

    const byTarget = new Map<string, Group>();
    for (const r of open) {
      const aboutMessage = !!r.reported_message_id || r.message_text != null || r.message_image != null;
      const key = r.reported_message_id
        ? `msg:${r.reported_message_id}`
        : aboutMessage
          ? `copy:${r.community_id}:${r.reported_user_id}:${r.message_image}:${r.message_text}`
          : r.reported_user_id
            ? `user:${r.reported_user_id}`
            : `report:${r.id}`;
      const existing = byTarget.get(key);
      const reason = { reporter_name: names[r.reporter_id] ?? r.reporter_id, reason: r.reason, created_at: r.created_at };
      if (existing) {
        existing.reportIds.push(r.id);
        existing.reasons.push(reason);
        if (r.created_at < existing.earliestCreatedAt) existing.earliestCreatedAt = r.created_at;
      } else {
        const msg = r.reported_message_id ? messageById[r.reported_message_id] : undefined;
        const memberId = r.reported_user_id ?? msg?.from_id ?? null;
        const writerId = msg?.from_id ?? memberId;
        const photoPath = msg?.image_path ?? r.message_image ?? undefined;
        byTarget.set(key, {
          targetKey: key,
          community_id: r.community_id,
          community_name: communityNames[r.community_id] ?? r.community_id,
          reported_message_id: r.reported_message_id,
          reported_user_id: r.reported_user_id,
          reported_user_name: r.reported_user_id ? names[r.reported_user_id] : undefined,
          about_message: aboutMessage,
          message_gone: aboutMessage && !msg && !messagesError,
          message_text: msg?.text ?? r.message_text ?? undefined,
          photo_path: photoPath,
          photo_url: photoPath && photoUrls[photoPath],
          message_from_name: writerId ? names[writerId] ?? writerId : undefined,
          member_id: memberId,
          member_name: memberId ? names[memberId] : undefined,
          reportIds: [r.id],
          reasons: [reason],
          earliestCreatedAt: r.created_at,
        });
      }
    }
    // Set together with the groups, so the page never says «no reports» while it still loads.
    setLoaded(true);
    setGroups(Array.from(byTarget.values()).sort((a, b) => a.earliestCreatedAt.localeCompare(b.earliestCreatedAt)));
  };

  useEffect(() => {
    load();
  }, []);

  // Each change reads the list again.
  const [bansVersion, setBansVersion] = useState(0);
  const loadBans = () => setBansVersion((v) => v + 1);
  useEffect(() => {
    if (!canRemoveMembers) return;
    let active = true;
    readBans().then((result) => {
      if (active) setBans(result);
    });
    return () => {
      active = false;
    };
  }, [canRemoveMembers, bansVersion]);

  const markGroupReviewed = async (group: Group) => {
    setBusyKey(group.targetKey);
    const failure = saveFailure(await supabase.from('community_reports').update({ status: 'reviewed' }).in('id', group.reportIds).select('id'));
    setBusyKey(null);
    if (failure) {
      showToast(`ما انقفلت البلاغات. ${failure}`);
      return;
    }
    showToast(`تمت مراجعة ${group.reportIds.length} بلاغ`, async () => {
      await supabase.from('community_reports').update({ status: 'open' }).in('id', group.reportIds);
      load();
    });
    logAction({
      type: 'mod',
      action: 'مراجعة بلاغات مجمّعة',
      target: `${group.community_name} — ${group.reportIds.length} بلاغ`,
      diff: { status: { before: 'open', after: 'reviewed' } },
    });
    load();
  };

  const deleteMessage = async (group: Group) => {
    if (!group.reported_message_id) return;
    if (!(await confirm({ title: 'حذف هذي الرسالة نهائيًا؟', description: 'بيُقفل كل البلاغات المرتبطة بها.', confirmLabel: 'حذف', destructive: true }))) return;
    setBusyKey(group.targetKey);
    const { error: deleteError } = await supabase.from('community_messages').delete().eq('id', group.reported_message_id);
    if (deleteError) {
      setBusyKey(null);
      showToast(`تعذّر حذف الرسالة: ${deleteError.message}`);
      return;
    }
    if (group.photo_path) await supabase.storage.from('community-chat').remove([group.photo_path]);
    const { error: statusError } = await supabase
      .from('community_reports')
      .update({ status: 'reviewed' })
      .in('id', group.reportIds);
    setBusyKey(null);
    if (statusError) {
      showToast(`حُذفت الرسالة لكن تعذّر إغلاق البلاغات: ${statusError.message}`);
      return;
    }
    logAction({
      type: 'mod',
      action: 'حذف رسالة مُبلَّغ عنها',
      target: `${group.community_name} — ${group.message_from_name ?? ''}`,
      note: group.message_text,
    });
    load();
  };

  const removeMember = async (group: Group) => {
    if (!group.member_id) return;
    const name = group.member_name ?? 'العضو';
    if (
      !(await confirm({
        title: `إزالة ${name} من مجتمع ${group.community_name}؟`,
        description: 'رسائله السابقة تبقى، وما يقدر ينضم مرة ثانية إلا إذا رفعت المنع عنه من هذي الصفحة.',
        confirmLabel: 'إزالة',
        destructive: true,
      }))
    )
      return;
    setBusyKey(group.targetKey);
    const { data: removed, error } = await supabase
      .from('community_members')
      .delete()
      .eq('community_id', group.community_id)
      .eq('profile_id', group.member_id)
      .select('profile_id');
    // Nothing removed and no error: either they already left, or 0084 hasn't
    // been run and the database ignored the request.
    const { count: stillMember } =
      error || removed?.length
        ? { count: 0 }
        : await supabase
            .from('community_members')
            .select('profile_id', { count: 'exact', head: true })
            .eq('community_id', group.community_id)
            .eq('profile_id', group.member_id);
    setBusyKey(null);
    if (error || stillMember) {
      showToast(`تعذّرت إزالة العضو: ${error?.message ?? 'شغّل ملف 0084 في Supabase أول'}`);
      return;
    }
    if (!removed?.length) {
      showToast(`${name} مو عضو في هذا المجتمع`);
      return;
    }
    showToast(`تمت إزالة ${name} من المجتمع`);
    loadBans();
    logAction({ type: 'mod', action: 'إزالة عضو من مجتمع', target: `${group.community_name} — ${name}` });
  };

  const liftBan = async (ban: Ban) => {
    if (
      !(await confirm({
        title: `رفع المنع عن ${ban.name}؟`,
        description: `يقدر ينضم لمجتمع ${ban.community_name} من التطبيق متى ما بغى. ما يرجع عضو لحاله.`,
        confirmLabel: 'ارفع المنع',
      }))
    )
      return;
    const { data, error } = await supabase
      .from('community_bans')
      .delete()
      .eq('community_id', ban.community_id)
      .eq('profile_id', ban.profile_id)
      .select('profile_id');
    if (error) {
      showToast(`ما قدرنا نرفع المنع: ${friendlyDbError(error)}`);
      return;
    }
    if (data.length) logAction({ type: 'mod', action: 'رفع منع عضو من مجتمع', target: `${ban.community_name} — ${ban.name}` });
    showToast(data.length ? `ارتفع المنع عن ${ban.name}` : 'المنع مرفوع من قبل');
    loadBans();
  };

  const banOf = (g: Group) =>
    canRemoveMembers && Array.isArray(bans) ? bans.find((b) => b.community_id === g.community_id && b.profile_id === g.member_id) : undefined;

  const groupsWithMeta = useMemo(
    () =>
      groups.map((g) => {
        const severity = severityOf(g.reportIds.length);
        const deadline = slaDeadline(g);
        return { group: g, severity, sla: slaBadge(deadline, now) };
      }),
    [groups, now]
  );

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-bold text-foreground">بلاغات المجتمعات</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          البلاغات على نفس الرسالة أو العضو تُجمَّع هنا ببطاقة واحدة. كل بلاغ له 24 ساعة من وقت وصوله. الشدة عالية من 3 بلاغات فأكثر
          على نفس الهدف. لون الموعد: أحمر أقل من ساعة (أو متأخر)، ذهبي أقل من 3 ساعات.
        </p>
      </div>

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
          ) : groupsWithMeta.length === 0 ? (
            failed ? null : <div className="p-4 text-sm text-muted-foreground">ما فيه بلاغات مفتوحة</div>
          ) : (
            groupsWithMeta.map(({ group: g, severity, sla }) => (
              <div key={g.targetKey} className="flex items-start gap-3 p-4">
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground">
                      {g.community_name} — {g.about_message ? 'بلاغ عن رسالة' : 'بلاغ عن عضو'}
                      {g.reported_user_name ? `: ${g.reported_user_name}` : ''}
                    </span>
                    <span className="badge bg-muted text-muted-foreground">
                      {g.reportIds.length} بلاغ
                    </span>
                    <span className={`badge ${SEVERITY_CLASS[severity]}`}>
                      شدة {SEVERITY_LABEL[severity]}
                    </span>
                    <span className={`num badge ${sla.className}`}>{sla.text}</span>
                    {banOf(g) ? <span className="badge bg-destructive-soft text-destructive-ink">ممنوع من المجتمع</span> : null}
                  </div>
                  {g.message_text ? (
                    <div className="mt-1.5 rounded-md bg-secondary p-2 text-xs text-foreground">
                      «{g.message_text}» — {g.message_from_name}
                    </div>
                  ) : null}
                  {g.photo_url ? (
                    <a href={g.photo_url} target="_blank" rel="noreferrer" className="mt-1.5 inline-block">
                      <img src={g.photo_url} alt="الصورة المبلّغ عنها" className="h-32 w-32 rounded-md object-cover" />
                    </a>
                  ) : null}
                  {g.message_gone ? (
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {g.message_text || g.photo_url ? 'الرسالة انحذفت، وهذي نسختها المحفوظة مع البلاغ.' : 'الرسالة انحذفت، وما انحفظت نسخة منها.'}
                    </p>
                  ) : null}
                  <div className="mt-1.5 flex flex-col gap-0.5">
                    {g.reasons.map((r, i) => (
                      <div key={i} className="text-xs text-muted-foreground">
                        {r.reporter_name}: {r.reason} · {new Date(r.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-stretch gap-2">
                  {g.reported_message_id && !g.message_gone ? (
                    <button
                      onClick={() => deleteMessage(g)}
                      disabled={busyKey === g.targetKey}
                      className="btn-danger-sm"
                    >
                      حذف الرسالة
                    </button>
                  ) : null}
                  {banOf(g) ? (
                    <button
                      onClick={() => liftBan(banOf(g)!)}
                      className="rounded-lg whitespace-nowrap border border-border px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-muted"
                    >
                      ارفع المنع
                    </button>
                  ) : canRemoveMembers && g.member_id ? (
                    <button
                      onClick={() => removeMember(g)}
                      disabled={busyKey === g.targetKey}
                      className="btn-danger-sm"
                    >
                      إزالة العضو
                    </button>
                  ) : null}
                  <button
                    onClick={() => markGroupReviewed(g)}
                    disabled={busyKey === g.targetKey}
                    className="rounded-lg whitespace-nowrap bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                  >
                    تمت المراجعة
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <ReviewedReports key={version} table="community_reports" about={{ table: 'communities', column: 'community_id' }} />
      )}

      {canRemoveMembers ? <CommunityBans bans={bans} onRetry={loadBans} onLift={liftBan} /> : null}
    </div>
  );
}
