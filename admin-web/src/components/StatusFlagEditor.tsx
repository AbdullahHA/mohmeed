import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { useToast } from '../context/ToastContext';
import { friendlyDbError } from '../lib/friendlyError';
import { lastNDays, riyadhDay } from '../lib/riyadhDays';

export type FlagStatus = 'open' | 'closing_soon' | 'booking_ending' | 'closed';
type FlagValue = FlagStatus | 'none';

const STATUS_FLAG_LABELS: Record<FlagValue, string> = {
  none: 'بدون حالة',
  open: 'مفتوح',
  booking_ending: 'تنتهي الحجوزات قريبًا',
  closing_soon: 'يوشك الإغلاق',
  closed: 'مغلق',
};

const STATUS_BADGE_CLASS: Record<FlagStatus, string> = {
  open: 'bg-success-soft text-success-ink',
  booking_ending: 'bg-warning-soft text-warning-ink',
  closing_soon: 'bg-warning-soft text-warning-ink',
  closed: 'bg-muted text-muted-foreground',
};

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', timeZone: 'Asia/Riyadh' });

const isOver = (expiresAt: string | null) => expiresAt !== null && new Date(expiresAt).getTime() <= Date.now();

// The day in Riyadh. Empty when there is none, or when it has passed and a new one is needed.
const dayOf = (expiresAt: string | null) => (expiresAt && !isOver(expiresAt) ? riyadhDay(expiresAt) : '');

/** A status and the day it ends, grey once that day has passed and people no longer see it. */
export function StatusBadge({ status, expiresAt }: { status: FlagStatus; expiresAt: string | null }) {
  const over = isOver(expiresAt);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={`badge ${over ? 'bg-muted text-muted-foreground' : STATUS_BADGE_CLASS[status]}`}>{STATUS_FLAG_LABELS[status]}</span>
      {expiresAt ? <span className="num text-xs text-muted-foreground">{over ? 'انتهى' : `ينتهي ${formatDay(expiresAt)}`}</span> : null}
    </span>
  );
}

const WEEK_MS = 7 * 86_400_000;

type Saved = { status: FlagValue; note: string; expiresAt: string | null };
const NONE: Saved = { status: 'none', note: '', expiresAt: null };

type Props = {
  /** Exactly one of placeId / destinationId must be passed. */
  placeId?: string;
  destinationId?: string;
  /** Human-readable name used in the audit log and toast messages. */
  targetLabel: string;
};

export default function StatusFlagEditor({ placeId, destinationId, targetLabel }: Props) {
  const column = placeId ? 'place_id' : 'destination_id';
  const idValue = placeId ?? destinationId ?? '';
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<FlagValue>('none');
  const [note, setNote] = useState('');
  // YYYY-MM-DD in Riyadh, or empty for a week from now.
  const [endDay, setEndDay] = useState('');
  const [saved, setSaved] = useState<Saved>(NONE);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const show = (next: Saved) => {
    setStatus(next.status);
    setNote(next.note);
    setEndDay(dayOf(next.expiresAt));
    setSaved(next);
  };

  useEffect(() => {
    if (!idValue) return;
    setLoading(true);
    supabase
      .from('place_status_flags')
      .select('status,note,expires_at')
      .eq(column, idValue)
      .maybeSingle()
      .then(({ data }) => {
        show(data ? { status: data.status, note: data.note ?? '', expiresAt: data.expires_at ?? null } : NONE);
        setLoading(false);
      });
  }, [column, idValue]);

  const [today] = lastNDays(1);
  const savedDay = dayOf(saved.expiresAt);
  // A status that ended can be saved again as it is, for another week.
  const dirty = status !== saved.status || note.trim() !== saved.note || (status !== 'none' && endDay !== savedDay) || isOver(saved.expiresAt);

  const applyChange = async (next: Saved) => {
    const { status: nextStatus, note: nextNote, expiresAt } = next;
    const prevSaved = saved;
    setSaving(true);
    setError(null);
    if (nextStatus === 'none') {
      const { error: deleteError } = await supabase.from('place_status_flags').delete().eq(column, idValue);
      setSaving(false);
      if (deleteError) {
        setError(friendlyDbError(deleteError));
        return;
      }
    } else {
      const { error: upsertError } = await supabase
        .from('place_status_flags')
        .upsert({ [column]: idValue, status: nextStatus, note: nextNote || null, expires_at: expiresAt }, { onConflict: column });
      setSaving(false);
      if (upsertError) {
        setError(friendlyDbError(upsertError));
        return;
      }
    }
    show(next);
    logAction({
      type: 'content',
      action: nextStatus === 'none' ? 'إزالة حالة' : 'تحديث حالة',
      target: targetLabel,
      diff: { status: { before: prevSaved.status, after: nextStatus }, expires_at: { before: prevSaved.expiresAt, after: expiresAt } },
    });
    showToast(
      nextStatus === 'none'
        ? `تمت إزالة الحالة عن «${targetLabel}»`
        : `تم تحديث حالة «${targetLabel}» إلى «${STATUS_FLAG_LABELS[nextStatus]}»`,
      () => applyChange(prevSaved)
    );
  };

  const handleSave = () => {
    if (status === 'none') return applyChange(NONE);
    // An unchanged day keeps its exact time. A new one lasts to the end of that day.
    const expiresAt = !endDay
      ? new Date(Date.now() + WEEK_MS).toISOString()
      : endDay === savedDay
        ? saved.expiresAt
        : new Date(`${endDay}T23:59:59+03:00`).toISOString();
    if (isOver(expiresAt)) return setError('هذا اليوم مضى. اختر يوم جاي، أو اتركه فاضي وينتهي بعد أسبوع.');
    return applyChange({ status, note: note.trim(), expiresAt });
  };

  if (loading) return null;

  return (
    <div className="rounded-lg border border-border bg-muted/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-bold text-foreground">الحالة</h2>
        {saved.status !== 'none' ? <StatusBadge status={saved.status} expiresAt={saved.expiresAt} /> : null}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        تظهر هذي الحالة كبانر مباشر للمستخدمين في التطبيق، وتختفي لحالها لما تنتهي. تُحفظ فورًا، بدون علاقة بزر حفظ باقي البيانات بالأعلى.
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">الحالة</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as FlagValue)} className="input">
            {(Object.keys(STATUS_FLAG_LABELS) as FlagValue[]).map((key) => (
              <option key={key} value={key}>
                {STATUS_FLAG_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="flag-end" className="mb-1 block text-xs font-semibold text-muted-foreground">
            آخر يوم (فاضي = بعد أسبوع)
          </label>
          <input
            id="flag-end"
            type="date"
            value={status === 'none' ? '' : endDay}
            min={today}
            onChange={(e) => setEndDay(e.target.value)}
            disabled={status === 'none'}
            className="input disabled:opacity-50"
          />
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">ملاحظة (اختياري، حتى 200 حرف)</label>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 200))}
            disabled={status === 'none'}
            placeholder="مثال: الحجز مقفل لهالأسبوع"
            className="input disabled:opacity-50"
          />
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={!dirty || saving}
          className="shrink-0 rounded-lg whitespace-nowrap bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? 'جاري الحفظ...' : 'حفظ الحالة'}
        </button>
      </div>
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
