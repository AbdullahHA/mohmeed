import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type GrowthStats = {
  trips_invited: number;
  trips_invited_joined: number;
  trips_total: number;
  trips_with_group: number;
  people_past_week: number;
  people_returned: number;
};

/** Under this many, one more person moves the percentage too much to trust it. */
const ENOUGH = 20;

/** Three signs that people bring others and come back. */
export default function GrowthCard({ withoutTeam }: { withoutTeam: boolean }) {
  const [stats, setStats] = useState<GrowthStats | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    supabase
      .rpc('admin_growth_stats')
      .maybeSingle<GrowthStats>()
      .then(({ data, error }) => {
        if (!active) return;
        setStats(data);
        // Before the database update the function doesn't exist, and the card stays hidden.
        setFailed(error !== null && !['PGRST202', '42883'].includes(error.code));
      });
    return () => {
      active = false;
    };
  }, []);

  if (!stats && !failed) return null;
  return (
    <section aria-label="هل التطبيق ينتشر؟" className="surface-card mb-6 p-4">
      <h2 className="text-sm font-bold text-foreground">هل التطبيق ينتشر؟</h2>
      {withoutTeam ? <p className="mt-0.5 text-xs text-muted-foreground">بدون حسابات فريقك</p> : null}
      {stats ? (
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <Share part={stats.trips_invited_joined} whole={stats.trips_invited} label="رحلات انرسلت دعوتها وانضم لها أحد" />
          <Share part={stats.trips_with_group} whole={stats.trips_total} label="رحلات فيها شخصين أو أكثر" />
          <Share part={stats.people_returned} whole={stats.people_past_week} label={withoutTeam ? 'فتحوا التطبيق بعد أسبوع من تسجيلهم' : 'رجعوا للتطبيق بعد أسبوع من تسجيلهم'} />
        </div>
      ) : (
        <p role="alert" className="mt-2 text-sm text-destructive">ما انحمّلت الأرقام. أعد تحميل الصفحة.</p>
      )}
    </section>
  );
}

function Share({ part, whole, label }: { part: number; whole: number; label: string }) {
  const counts = `${part} من ${whole}`;
  return (
    <div>
      {whole === 0 ? (
        <div className="text-sm font-semibold leading-10 text-muted-foreground">ما فيه بيانات كافية بعد</div>
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="num text-2xl font-bold text-foreground">
            {whole < ENOUGH ? counts : `${Math.round((part / whole) * 100)}%`}
          </span>
          <span className="num text-xs text-muted-foreground">{whole < ENOUGH ? 'العدد للحين قليل' : counts}</span>
        </div>
      )}
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
