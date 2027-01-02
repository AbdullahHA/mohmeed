import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { messageTime } from '../lib/messageTime';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { fetchTripStats } from '../lib/tripStats';
import { fetchAll } from '../lib/fetchAll';
import { fetchPushDevices } from '../lib/adminActivity';
import { countOf, DEVICES, PEOPLE } from '../lib/arabicCount';
import { useConfirm } from '../context/ConfirmContext';

type LogEntry = { id: string; title: string; body: string; recipient_count: number; sent_at: string };
/** Travelers it was sent to, and who opened it. The team is left out. */
type Reach = { log_id: string; people: number; opened: number };
type Segment = 'all' | 'new_7d' | 'has_trip';

const SEGMENT_OPTIONS: { value: Segment; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'new_7d', label: 'سجّلوا آخر 7 أيام' },
  { value: 'has_trip', label: 'أنشأوا رحلة واحدة على الأقل' },
];

function sentTo(item: LogEntry, reach: Reach | undefined): string {
  // Nobody outside the team, or sent before people were counted.
  if (!reach?.people) return `وصل إلى ${item.recipient_count} جهاز`;
  const opened = reach.opened ? `وفتحه ${countOf(reach.opened, PEOPLE)}` : 'وما فتحه أحد للحين';
  return `انرسل إلى ${countOf(reach.people, PEOPLE)} غير فريقك، ${opened}`;
}

export default function Notifications() {
  const { profile } = useAuth();
  const confirm = useConfirm();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [segment, setSegment] = useState<Segment>('all');
  const [tokenCount, setTokenCount] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentNote, setSentNote] = useState<string | null>(null);
  /** The text of a broadcast that was cut off, so sending it again asks first. */
  const [maybeSent, setMaybeSent] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  // Empty until 0094_release_january.sql is run.
  const [reach, setReach] = useState<Map<string, Reach>>(new Map());
  const [audienceCount, setAudienceCount] = useState<number | null>(null);

  const load = async () => {
    const [devices, { data: logRows }, { data: reachRows }] = await Promise.all([
      fetchPushDevices().catch(() => null),
      supabase.from('notifications_log').select('id,title,body,recipient_count,sent_at').order('sent_at', { ascending: false }).limit(20),
      supabase.rpc('admin_notification_reach'),
    ]);
    setTokenCount(devices?.length ?? null);
    setLog(logRows ?? []);
    setReach(new Map(((reachRows ?? []) as Reach[]).map((r) => [r.log_id, r])));
  };

  useEffect(() => {
    load();
  }, []);

  // Users in the segment who have a registered phone. Null means everyone.
  // Throws when it can't be worked out, so a failed lookup never turns into
  // a broadcast.
  const loadAudience = async (): Promise<{ profileIds: string[] | null; devices: number }> => {
    const tokens = await fetchPushDevices();
    if (segment === 'all') return { profileIds: null, devices: tokens.length };
    let members: Set<string>;
    if (segment === 'new_7d') {
      const since = new Date(Date.now() - 7 * 86400000).toISOString();
      const rows = await fetchAll<{ id: string }>((from, to) =>
        supabase.from('profiles').select('id').gte('created_at', since).order('id').range(from, to)
      );
      members = new Set(rows.map((r) => r.id));
    } else {
      const rows = await fetchTripStats();
      members = new Set(rows.map((r) => r.owner_id));
    }
    const reachable = tokens.filter((t) => members.has(t.profile_id));
    return { profileIds: Array.from(new Set(reachable.map((t) => t.profile_id))), devices: reachable.length };
  };

  useEffect(() => {
    let active = true;
    setAudienceCount(null);
    loadAudience().then(
      ({ devices }) => active && setAudienceCount(devices),
      () => {}
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment]);

  const canSubmit = title.trim().length > 0 && body.trim().length > 0 && !sending;

  const handleSend = async () => {
    if (!canSubmit || !profile) return;
    setSending(true);
    setError(null);
    setSentNote(null);

    let audience: Awaited<ReturnType<typeof loadAudience>>;
    try {
      audience = await loadAudience();
    } catch {
      setSending(false);
      setError('ما قدرنا نحسب الجمهور، فما انرسل شي. تأكد من الاتصال وحاول مرة ثانية.');
      return;
    }
    if (audience.devices === 0) {
      setSending(false);
      setError('ما فيه ولا جهاز ضمن هذا الجمهور، فما انرسل شي.');
      return;
    }
    const segmentLabel = SEGMENT_OPTIONS.find((o) => o.value === segment)?.label;
    const confirmed = await confirm({
      title: `إرسال الإشعار إلى ${audience.devices} جهاز؟`,
      description: `الجمهور: ${segmentLabel}. الإشعار يوصل فورًا وما ينسحب.${
        maybeSent === title.trim() + body.trim() ? '\nنفس الإشعار انقطع إرساله قبل شوي، ويمكن وصل لبعض الناس. إذا أرسلته بيتكرر عليهم.' : ''
      }`,
      confirmLabel: 'إرسال',
      destructive: maybeSent === title.trim() + body.trim(),
    });
    if (!confirmed) {
      setSending(false);
      return;
    }

    // Long id lists don't fit in one request.
    const batches: (string[] | null)[] = [];
    if (audience.profileIds === null) batches.push(null);
    else for (let i = 0; i < audience.profileIds.length; i += 100) batches.push(audience.profileIds.slice(i, i + 100));

    let delivered = 0;
    let failure: string | null = null;
    let anySent = false;
    let refused = false;
    for (const profileIds of batches) {
      const { data, error: pushError } = await supabase.functions.invoke('smart-api', {
        body: { title: title.trim(), body: body.trim(), ...(profileIds ? { profileIds } : {}) },
      });
      if (pushError) {
        // It sends in groups, so only a refusal means that nobody got it.
        const status = pushError instanceof FunctionsHttpError ? (pushError.context as Response).status : 0;
        refused = status >= 400 && status < 500;
        failure = refused ? 'السيرفر رفض الطلب، ويمكن تحتاج تسجل دخولك من جديد أو ما عندك صلاحية' : 'انقطع الاتصال أو تعطل السيرفر';
        break;
      }
      anySent = true;
      delivered += data?.delivered ?? 0;
    }
    if (!anySent) {
      setSending(false);
      if (refused) {
        setError(`ما انرسل الإشعار: ${failure}.`);
        return;
      }
      setMaybeSent(title.trim() + body.trim());
      setError(`${failure} أثناء الإرسال، ويمكن الإشعار وصل لبعض الناس. تأكد من جوال مسجّل قبل ما تعيد، عشان ما يتكرر عليهم.`);
      logAction({ type: 'data', action: 'إشعار جماعي انقطع إرساله', target: title.trim(), diff: { segment } });
      return;
    }

    const { error: logError } = await supabase.from('notifications_log').insert({
      sent_by: profile.id,
      title: title.trim(),
      body: body.trim(),
      recipient_count: delivered,
    });
    setSending(false);
    if (failure) setError(`وصل الإشعار إلى ${delivered} جهاز ثم توقف: ${failure}. لا تعيد الإرسال للكل، بيتكرر عليهم.`);
    else if (logError) setError('انرسل الإشعار، لكن ما انحفظ في السجل تحت. لا تعيد إرساله.');
    else if (delivered === 0) setError('راح الإشعار، لكن ما وصل لأي جهاز.');
    else setSentNote(`انرسل ${delivered > 2 ? 'لـ ' : 'ل'}${countOf(delivered, DEVICES)}`);
    logAction({
      type: 'data',
      action: 'إرسال إشعار جماعي',
      target: title.trim(),
      diff: { recipient_count: delivered, segment },
    });
    setMaybeSent(null);
    setTitle('');
    setBody('');
    load();
  };

  return (
    <div className="max-w-xl">
      <h1 className="mb-6 text-xl font-bold text-foreground">الإشعارات</h1>

      <p className="mb-4 rounded-md bg-secondary p-3 text-xs leading-5 text-foreground">
        الإشعار يوصل فورًا لجوالات الجمهور اللي تختاره. الأجهزة المسجّلة كلها:{' '}
        <span className="font-bold text-primary-ink">{tokenCount ?? '...'}</span>
      </p>

      <div className="surface-card flex flex-col gap-4 p-5">
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">الجمهور</label>
          <select value={segment} onChange={(e) => setSegment(e.target.value as Segment)} className="input">
            {SEGMENT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            {audienceCount == null ? 'جاري الحساب...' : `بيوصل فعليًا لـ ${audienceCount} جهاز مسجَّل ضمن هذا الجمهور`}
          </p>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">العنوان</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="input" placeholder="مثال: خدمة سند ترجع اليوم الساعة 9 مساءً" />
          <p className="mt-1 text-xs text-muted-foreground">
            إشعارات خدمة فقط، بدون عروض أو إعلانات. العروض ما تروح إلا للي وافق عليها، وهذي الصفحة ترسل للكل.
          </p>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">نص الإشعار</label>
          <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} className="input" placeholder="اكتب محتوى الإشعار هنا..." />
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {sentNote ? <p role="status" className="text-sm font-semibold text-success-ink">{sentNote}</p> : null}
        <button
          onClick={handleSend}
          disabled={!canSubmit}
          className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50"
        >
          {sending ? 'جاري الإرسال...' : 'إرسال الإشعار'}
        </button>
      </div>

      <h2 className="mb-3 mt-8 text-sm font-bold text-foreground">آخر الإشعارات</h2>
      <div className="surface-card divide-y divide-border">
        {log.length === 0 ? (
          <div className="p-4 text-sm text-muted-foreground">ما فيه إشعارات بعد</div>
        ) : (
          log.map((item) => (
            <div key={item.id} className="p-3">
              <div className="text-sm font-bold text-foreground">{item.title}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{item.body}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {messageTime(item.sent_at)} · {sentTo(item, reach.get(item.id))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
