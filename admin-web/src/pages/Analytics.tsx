import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import TrendChart from '../components/TrendChart';
import RankedBarList from '../components/RankedBarList';
import KpiTile from '../components/KpiTile';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import { ActivityIcon, UsersIcon, RouteIcon } from '../components/icons';

type FunnelStep = { label: string; count: number };
type Retention = { d7Pct: number | null; d30Pct: number | null; eligibleD7: number; eligibleD30: number };
type EventRow = { name: string; created_at: string; profile_id: string | null };

// Every name currently emitted by logEvent(...) in the mobile app (src/lib/analytics.ts
// callers) — kept in sync by hand since the table has no enum to read labels from.
const EVENT_LABELS: Record<string, string> = {
  app_opened: 'فتح التطبيق',
  sign_up: 'تسجيل حساب جديد',
  trip_created: 'إنشاء رحلة',
  trip_joined: 'الانضمام لرحلة',
  trip_shared: 'مشاركة رحلة',
  trip_invite_link_opened: 'فتح رابط دعوة رحلة',
  day_map_route_opened: 'فتح خريطة اليوم',
  location_share_started: 'بدء مشاركة الموقع',
  trip_poll_created: 'إنشاء استطلاع رحلة',
  place_shared: 'مشاركة مكان',
  published_trip_viewed: 'مشاهدة رحلة منشورة',
  trip_dates_confirmed: 'تأكيد مواعيد رحلة',
  profile_shared: 'مشاركة الملف الشخصي',
  user_followed: 'متابعة مستخدم',
  friend_request_sent: 'إرسال طلب صداقة',
  friend_request_accepted: 'قبول طلب صداقة',
  trip_copied_from_published: 'نسخ رحلة منشورة',
  favorite_toggled: 'تبديل مفضلة',
  loyalty_membership_added: 'إضافة عضوية ولاء',
  loyalty_membership_removed: 'حذف عضوية ولاء',
  wishlist_item_added: 'إضافة لقائمة الأمنيات',
  wishlist_item_removed: 'حذف من قائمة الأمنيات',
  personal_document_added: 'إضافة مستند شخصي',
  personal_document_updated: 'تعديل مستند شخصي',
  personal_document_removed: 'حذف مستند شخصي',
};

// Rough "which screens do people visit" proxy: there's no screen_viewed event
// in the app yet, so this only surfaces the handful of existing event names
// that correspond to actually opening/viewing a specific screen (as opposed
// to an action like "favorite_toggled" that doesn't name a screen at all).
const SCREEN_PROXY_EVENTS: Record<string, string> = {
  app_opened: 'الرئيسية (فتح التطبيق)',
  published_trip_viewed: 'صفحة رحلة منشورة',
  day_map_route_opened: 'خريطة اليوم',
  trip_invite_link_opened: 'صفحة الانضمام برابط دعوة',
};

const RANGE_OPTIONS = [7, 30, 90] as const;

function lastNDays(n: number): string[] {
  const out: string[] = [];
  const today = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function bucketByDay(timestamps: string[], days: string[]): { date: string; value: number }[] {
  const counts: Record<string, number> = {};
  for (const day of days) counts[day] = 0;
  for (const ts of timestamps) {
    const day = ts.slice(0, 10);
    if (day in counts) counts[day] += 1;
  }
  return days.map((date) => ({ date, value: counts[date] }));
}

export default function Analytics() {
  const [funnel, setFunnel] = useState<FunnelStep[] | null>(null);
  const [retention, setRetention] = useState<Retention | null>(null);

  const [rangeDays, setRangeDays] = useState<(typeof RANGE_OPTIONS)[number]>(30);
  const [rangeEvents, setRangeEvents] = useState<EventRow[] | null>(null);

  // Funnel + retention are intentionally independent of the range picker
  // below (they're lifetime/cohort metrics, not "last N days" counters).
  useEffect(() => {
    (async () => {
      const [{ data: profiles }, { data: trips }, { data: checkIns }, { data: guideMsgs }] = await Promise.all([
        supabase.from('profiles').select('id,created_at'),
        supabase.from('trips').select('owner_id,created_at'),
        supabase.from('check_ins').select('user_id,created_at'),
        supabase.from('guide_messages').select('profile_id,at').eq('from_id', 'me'),
      ]);

      const allUsers = profiles ?? [];
      const tripUsers = new Set((trips ?? []).map((t: any) => t.owner_id));
      const checkInUsers = new Set((checkIns ?? []).map((c: any) => c.user_id));
      const guideUsers = new Set((guideMsgs ?? []).map((g: any) => g.profile_id));

      setFunnel([
        { label: 'سجّلوا حساب', count: allUsers.length },
        { label: 'أنشأوا رحلة', count: allUsers.filter((u: any) => tripUsers.has(u.id)).length },
        { label: 'سجّلوا حضور', count: allUsers.filter((u: any) => checkInUsers.has(u.id)).length },
        { label: 'استخدموا سند', count: allUsers.filter((u: any) => guideUsers.has(u.id)).length },
      ]);

      // Real retention: does a user have at least one real action (trip,
      // check-in, or guide message) timestamped at or after signup+7d /
      // signup+30d? Only users old enough for the window to have fully
      // elapsed count in that window's denominator — someone who signed up
      // yesterday can't fail the 30-day check yet, so they're excluded
      // instead of counted as churn.
      const actionTimesByUser = new Map<string, number[]>();
      const addAction = (userId: string, iso: string) => {
        const t = new Date(iso).getTime();
        const list = actionTimesByUser.get(userId) ?? [];
        list.push(t);
        actionTimesByUser.set(userId, list);
      };
      (trips ?? []).forEach((t: any) => t.owner_id && addAction(t.owner_id, t.created_at));
      (checkIns ?? []).forEach((c: any) => c.user_id && addAction(c.user_id, c.created_at));
      (guideMsgs ?? []).forEach((g: any) => g.profile_id && addAction(g.profile_id, g.at));

      const now = Date.now();
      const isActiveAfter = (userId: string, signupMs: number, windowMs: number) => {
        const times = actionTimesByUser.get(userId);
        if (!times) return false;
        return times.some((t) => t >= signupMs + windowMs);
      };

      const DAY = 86400000;
      const eligibleD7 = allUsers.filter((u: any) => now - new Date(u.created_at).getTime() >= 7 * DAY);
      const eligibleD30 = allUsers.filter((u: any) => now - new Date(u.created_at).getTime() >= 30 * DAY);
      const activeD7 = eligibleD7.filter((u: any) => isActiveAfter(u.id, new Date(u.created_at).getTime(), 7 * DAY));
      const activeD30 = eligibleD30.filter((u: any) => isActiveAfter(u.id, new Date(u.created_at).getTime(), 30 * DAY));

      setRetention({
        d7Pct: eligibleD7.length ? Math.round((activeD7.length / eligibleD7.length) * 100) : null,
        d30Pct: eligibleD30.length ? Math.round((activeD30.length / eligibleD30.length) * 100) : null,
        eligibleD7: eligibleD7.length,
        eligibleD30: eligibleD30.length,
      });
    })();
  }, []);

  // Behavior section: reloads whenever the selected range changes.
  useEffect(() => {
    setRangeEvents(null);
    (async () => {
      const since = new Date(Date.now() - rangeDays * 86400000).toISOString();
      const { data } = await supabase
        .from('analytics_events')
        .select('name,created_at,profile_id')
        .gte('created_at', since)
        .order('created_at', { ascending: true });
      setRangeEvents((data as EventRow[] | null) ?? []);
    })();
  }, [rangeDays]);

  const dailySeries = useMemo(() => {
    if (rangeEvents === null) return null;
    const days = lastNDays(rangeDays);
    return bucketByDay(
      rangeEvents.map((e) => e.created_at),
      days
    );
  }, [rangeEvents, rangeDays]);

  const allEventCounts = useMemo(() => {
    if (rangeEvents === null) return null;
    const counts = new Map<string, number>();
    for (const e of rangeEvents) counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
    return Array.from(counts.entries())
      .map(([name, value]) => ({ label: EVENT_LABELS[name] ?? name, value }))
      .sort((a, b) => b.value - a.value);
  }, [rangeEvents]);

  const topEvents = useMemo(() => (allEventCounts === null ? null : allEventCounts.slice(0, 10)), [allEventCounts]);

  const screenProxy = useMemo(() => {
    if (rangeEvents === null) return null;
    const counts = new Map<string, number>();
    for (const e of rangeEvents) {
      if (!(e.name in SCREEN_PROXY_EVENTS)) continue;
      counts.set(e.name, (counts.get(e.name) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, value]) => ({ label: SCREEN_PROXY_EVENTS[name], value }))
      .sort((a, b) => b.value - a.value);
  }, [rangeEvents]);

  const kpis = useMemo(() => {
    if (rangeEvents === null) return null;
    const uniqueUsers = new Set(rangeEvents.map((e) => e.profile_id).filter(Boolean));
    return {
      total: rangeEvents.length,
      avgPerDay: Math.round(rangeEvents.length / rangeDays),
      activeUsers: uniqueUsers.size,
    };
  }, [rangeEvents, rangeDays]);

  const maxCount = funnel ? Math.max(1, funnel[0]?.count ?? 1) : 1;

  const eventColumns: DataTableColumn<{ label: string; value: number }>[] = [
    { key: 'name', label: 'الحدث', render: (r) => <span className="font-semibold text-foreground">{r.label}</span> },
    { key: 'count', label: 'العدد', render: (r) => <span className="num text-muted-foreground">{r.value}</span> },
  ];

  return (
    <div>
      <h1 className="mb-1 text-xl font-bold text-foreground">التحليلات</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        قمع تفعيل حقيقي محسوب من بيانات فعلية (تسجيل، رحلات، تسجيلات حضور، سند)، بالإضافة لتحليل سلوك المستخدمين من
        الأحداث الخفيفة المسجّلة (analytics_events) لمتابعة هل الميزات الجديدة فعليًا تُستخدم.
      </p>

      <h2 className="mb-3 text-sm font-bold text-foreground">قمع التفعيل</h2>
      <div className="surface-card mb-8 flex flex-col gap-4 p-5">
        {funnel === null ? (
          <div className="text-sm text-muted-foreground">جاري التحميل...</div>
        ) : (
          funnel.map((step, i) => {
            const pct = maxCount ? Math.round((step.count / maxCount) * 100) : 0;
            const ofPrevious = i > 0 && funnel[i - 1].count > 0 ? Math.round((step.count / funnel[i - 1].count) * 100) : null;
            return (
              <div key={step.label}>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">{step.label}</span>
                  <span className="num text-muted-foreground">
                    {step.count} {ofPrevious != null ? `· ${ofPrevious}% من الخطوة قبلها` : ''}
                  </span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })
        )}
      </div>

      <h2 className="mb-3 text-sm font-bold text-foreground">الاستمرارية</h2>
      <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="surface-card p-5">
          <div className="num text-2xl font-bold text-foreground">{retention?.d7Pct == null ? '—' : `${retention.d7Pct}%`}</div>
          <div className="mt-1 text-sm text-muted-foreground">فعّالون بعد 7 أيام من التسجيل</div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            {retention ? `من ${retention.eligibleD7} مستخدم عمره أسبوع فأكثر` : ''}
          </div>
        </div>
        <div className="surface-card p-5">
          <div className="num text-2xl font-bold text-foreground">{retention?.d30Pct == null ? '—' : `${retention.d30Pct}%`}</div>
          <div className="mt-1 text-sm text-muted-foreground">فعّالون بعد 30 يوم من التسجيل</div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            {retention ? `من ${retention.eligibleD30} مستخدم عمره شهر فأكثر` : ''}
          </div>
        </div>
      </div>

      <div className="mb-3 mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-foreground">سلوك المستخدمين</h2>
        <div className="flex items-center gap-1 rounded-lg bg-muted p-1">
          {RANGE_OPTIONS.map((d) => (
            <button
              key={d}
              onClick={() => setRangeDays(d)}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition-colors ${
                rangeDays === d ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              آخر {d} يوم
            </button>
          ))}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiTile
          icon={<ActivityIcon />}
          iconBg="var(--color-secondary)"
          iconColor="var(--color-primary-ink)"
          label={`إجمالي الأحداث (آخر ${rangeDays} يوم)`}
          value={kpis?.total ?? null}
          deltaPercent={null}
          deltaLabel=""
        />
        <KpiTile
          icon={<RouteIcon />}
          iconBg="var(--color-gold-soft)"
          iconColor="var(--color-gold-ink)"
          label="متوسط الأحداث اليومية"
          value={kpis?.avgPerDay ?? null}
          deltaPercent={null}
          deltaLabel=""
        />
        <KpiTile
          icon={<UsersIcon />}
          iconBg="var(--color-success-soft)"
          iconColor="var(--color-success-ink)"
          label="مستخدمون فعّالون (سجّلوا حدث واحد على الأقل)"
          value={kpis?.activeUsers ?? null}
          deltaPercent={null}
          deltaLabel=""
        />
      </div>

      <div className="mb-8">
        {dailySeries === null ? (
          <div className="surface-card p-5 text-sm text-muted-foreground">جاري التحميل...</div>
        ) : (
          <TrendChart title="الأحداث اليومية (كل الأنواع)" data={dailySeries} color="var(--color-primary-ink)" />
        )}
      </div>

      <div className="mb-8 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {topEvents === null ? (
          <div className="surface-card p-5 text-sm text-muted-foreground">جاري التحميل...</div>
        ) : (
          <RankedBarList title={`أكثر الأحداث تكرارًا (آخر ${rangeDays} يوم)`} items={topEvents} />
        )}
        <div>
          {screenProxy === null ? (
            <div className="surface-card p-5 text-sm text-muted-foreground">جاري التحميل...</div>
          ) : (
            <RankedBarList title="الشاشات الأكثر زيارة (تقريبي)" items={screenProxy} />
          )}
          <p className="mt-2 text-[11px] text-muted-foreground">
            تقريب مبني على أحداث فتح/مشاهدة شاشة محددة فقط — التطبيق حاليًا ما يسجّل حدث "مشاهدة شاشة" عام لكل الشاشات، فهذا
            تقدير جزئي وليس تتبّع كامل للشاشات.
          </p>
        </div>
      </div>

      <h2 className="mb-3 text-sm font-bold text-foreground">كل أنواع الأحداث (آخر {rangeDays} يوم)</h2>
      <DataTable
        columns={eventColumns}
        rows={allEventCounts}
        rowKey={(r) => r.label}
        emptyMessage="ولا حدث مسجّل خلال المدة المحددة."
      />
    </div>
  );
}
