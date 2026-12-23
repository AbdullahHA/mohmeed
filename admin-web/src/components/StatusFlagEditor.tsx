import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { logAction } from '../lib/auditLog';
import { useToast } from '../context/ToastContext';
import { friendlyDbError } from '../lib/friendlyError';

export type FlagStatus = 'open' | 'closing_soon' | 'booking_ending' | 'closed';
export type FlagValue = FlagStatus | 'none';

export const STATUS_FLAG_LABELS: Record<FlagValue, string> = {
  none: 'بدون حالة',
  open: 'مفتوح',
  booking_ending: 'تنتهي الحجوزات قريبًا',
  closing_soon: 'يوشك الإغلاق',
  closed: 'مغلق',
};

// Exported so list pages (Places.tsx/Destinations.tsx) can render the same
// badge style for a row's current status flag without duplicating it.
export const STATUS_BADGE_CLASS: Record<FlagStatus, string> = {
  open: 'bg-success-soft text-success-ink',
  booking_ending: 'bg-warning-soft text-warning-ink',
  closing_soon: 'bg-warning-soft text-warning-ink',
  closed: 'bg-muted text-muted-foreground',
};

type Saved = { status: FlagValue; note: string };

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
  const [saved, setSaved] = useState<Saved>({ status: 'none', note: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!idValue) return;
    setLoading(true);
    supabase
      .from('place_status_flags')
      .select('status,note')
      .eq(column, idValue)
      .maybeSingle()
      .then(({ data }) => {
        const nextStatus = ((data as { status?: FlagStatus } | null)?.status ?? 'none') as FlagValue;
        const nextNote = (data as { note?: string | null } | null)?.note ?? '';
        setStatus(nextStatus);
        setNote(nextNote);
        setSaved({ status: nextStatus, note: nextNote });
        setLoading(false);
      });
  }, [column, idValue]);

  const dirty = status !== saved.status || note.trim() !== saved.note;

  const applyChange = async (nextStatus: FlagValue, nextNote: string) => {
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
        .upsert({ [column]: idValue, status: nextStatus, note: nextNote || null }, { onConflict: column });
      setSaving(false);
      if (upsertError) {
        setError(friendlyDbError(upsertError));
        return;
      }
    }
    setStatus(nextStatus);
    setNote(nextNote);
    setSaved({ status: nextStatus, note: nextNote });
    logAction({
      type: 'content',
      action: nextStatus === 'none' ? 'إزالة حالة' : 'تحديث حالة',
      target: targetLabel,
      diff: { status: { before: prevSaved.status, after: nextStatus } },
    });
    showToast(
      nextStatus === 'none'
        ? `تمت إزالة الحالة عن «${targetLabel}»`
        : `تم تحديث حالة «${targetLabel}» إلى «${STATUS_FLAG_LABELS[nextStatus]}»`,
      () => applyChange(prevSaved.status, prevSaved.note)
    );
  };

  const handleSave = () => applyChange(status, note.trim());

  if (loading) return null;

  return (
    <div className="rounded-lg border border-border bg-muted/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-bold text-foreground">الحالة</h2>
        {status !== 'none' ? (
          <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${STATUS_BADGE_CLASS[status]}`}>
            {STATUS_FLAG_LABELS[status]}
          </span>
        ) : null}
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        تظهر هذي الحالة كبانر مباشر للمستخدمين في التطبيق — تُحفظ فورًا، بدون علاقة بزر حفظ باقي البيانات بالأعلى.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="mb-1 block text-xs font-semibold text-muted-foreground">الحالة</label>
          <select value={status} onChange={(e) => setStatus(e.target.value as FlagValue)} className="input">
            {(Object.keys(STATUS_FLAG_LABELS) as FlagValue[]).map((key) => (
              <option key={key} value={key}>
                {STATUS_FLAG_LABELS[key]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-[2]">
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
          className="shrink-0 rounded-full whitespace-nowrap bg-primary px-4 py-2 text-xs font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? 'جاري الحفظ...' : 'حفظ الحالة'}
        </button>
      </div>
      {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
