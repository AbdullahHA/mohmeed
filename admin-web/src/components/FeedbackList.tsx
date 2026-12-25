import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type Row = {
  profile_id: string;
  rating: 'loved' | 'ok' | 'bad';
  submitted_at: string;
  // Missing until 0084_release_safety.sql is run.
  stars?: number | null;
  reasons?: string[] | null;
  note?: string | null;
};

const RATING_LABEL = { loved: 'أعجبه', ok: 'عادي', bad: 'ما أعجبه' } as const;

/** What people sent from the "قيّم تجربتك" card in the app, newest first. */
export default function FeedbackList() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from('feedback')
        .select('*')
        .order('submitted_at', { ascending: false })
        .limit(30);
      if (error) {
        setFailed(true);
        return;
      }
      const list = (data ?? []) as Row[];
      if (list.length) {
        const { data: people } = await supabase.from('profiles').select('id,name').in('id', list.map((r) => r.profile_id));
        setNames(Object.fromEntries((people ?? []).map((p) => [p.id, p.name])));
      }
      setRows(list);
    })();
  }, []);

  return (
    <div className="surface-card divide-y divide-border">
      {failed ? (
        <div className="p-4 text-sm text-destructive">تعذّر تحميل التقييمات. حدّث الصفحة.</div>
      ) : rows === null ? (
        <div className="p-4 text-sm text-muted-foreground">جاري التحميل...</div>
      ) : rows.length === 0 ? (
        <div className="p-4 text-sm text-muted-foreground">ما وصل تقييم بعد</div>
      ) : (
        rows.map((r) => (
          <div key={r.profile_id} className="p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-foreground">{names[r.profile_id] ?? 'مستخدم'}</span>
              <span className="num text-xs text-muted-foreground">
                {r.stars ? `${r.stars} من 5` : RATING_LABEL[r.rating]} ·{' '}
                {new Date(r.submitted_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
              </span>
            </div>
            {r.reasons?.length ? <div className="mt-1 text-xs text-muted-foreground">{r.reasons.join('، ')}</div> : null}
            {r.note ? <div className="mt-1 break-words text-foreground">{r.note}</div> : null}
          </div>
        ))
      )}
    </div>
  );
}
