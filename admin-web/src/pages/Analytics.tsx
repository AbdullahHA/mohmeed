import { useEffect, useMemo, useState } from 'react';
import { HANDLED_READ_HEADER, supabase } from '../lib/supabase';
import { fetchTripStats } from '../lib/tripStats';
import { fetchAll } from '../lib/fetchAll';
import { fetchStaffIds } from '../lib/staff';
import { fetchCheckInActivity } from '../lib/adminActivity';
import { bucketByDay, lastNDays, startOfLastNDays } from '../lib/riyadhDays';
import TrendChart from '../components/TrendChart';
import FeedbackList from '../components/FeedbackList';
import RankedBarList from '../components/RankedBarList';
import KpiTile from '../components/KpiTile';
import DataTable, { type DataTableColumn } from '../components/DataTable';
import { ActivityIcon, UsersIcon, RouteIcon } from '../components/icons';

type FunnelStep = { label: string; count: number };
type Retention = {
  d7Pct: number | null;
  d30Pct: number | null;
  eligibleD7: number;
  eligibleD30: number;
  /** Counted by opening the app. Before 0094_release_january.sql is run: by making a trip or checking in. */
  byOpening: boolean;
};
type RetentionRow = { eligible_d7: number; returned_d7: number; eligible_d30: number; returned_d30: number };

const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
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
  favorite_toggled: 'حفظ مدينة أو إزالتها من المحفوظات',
  loyalty_membership_added: 'إضافة عضوية ولاء',
  loyalty_membership_removed: 'حذف عضوية ولاء',
  wishlist_item_added: 'كتابة وجهة في المحفوظات',
  wishlist_item_removed: 'حذف وجهة مكتوبة من المحفوظات',
  personal_document_added: 'إضافة مستند شخصي',
  personal_document_updated: 'تعديل مستند شخصي',
  personal_document_removed: 'حذف مستند شخصي',
  app_invite: 'إرسال دعوة للتطبيق',
  profile_link_after_sign_in: 'فتح ملف شخص بعد التسجيل من رابطه',
  start_step: 'فتح خطوة من خطوات البداية',
  start_steps_done: 'إكمال خطوات البداية',
  start_steps_closed: 'إخفاء خطوات البداية',
  travels_card_shared: 'مشاركة «بطاقة سفراتي»',
  trip_card_shared: 'مشاركة صورة الرحلة',
  year_wrapped_shared: 'مشاركة «سنتك في السفر»',
  trip_created_from_package: 'إنشاء رحلة من رحلة جاهزة',
  profile_link_copied: 'نسخ رابط الملف الشخصي',
  community_link_copied: 'نسخ رابط مجتمع',
  push_notification_received: 'وصول إشعار والتطبيق مفتوح',
  push_notification_opened: 'فتح إشعار',
  my_data_exported: 'أخذ نسخة من بياناته',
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

// The kinds counted by countGuest(...) in the app's src/lib/analytics.ts, in the order people reach them.
const GUEST_STEPS = [
  { kind: 'opened', label: 'فتحوا التطبيق' },
  { kind: 'invite_opened', label: 'فتحوا دعوة رحلة' },
  { kind: 'join_pressed', label: 'ضغطوا «انضم للرحلة»' },
  { kind: 'signup_opened', label: 'فتحوا صفحة التسجيل بالإيميل' },
];

const RANGE_OPTIONS = [7, 30, 90] as const;

export default function Analytics() {
  const [funnel, setFunnel] = useState<FunnelStep[] | null>(null);
  const [retention, setRetention] = useState<Retention | null>(null);
  const [withoutTeam, setWithoutTeam] = useState(false);

  const [rangeDays, setRangeDays] = useState<(typeof RANGE_OPTIONS)[number]>(30);
  const [rangeEvents, setRangeEvents] = useState<EventRow[] | null>(null);

  // Funnel + retention are intentionally independent of the range picker
  // below (they're lifetime/cohort metrics, not "last N days" counters).
  useEffect(() => {
    (async () => {
      const [staff, { data: returned }, profiles, trips, checkIns] = await Promise.all([
        fetchStaffIds(),
        supabase.rpc('admin_retention').maybeSingle<RetentionRow>(),
        fetchAll<any>((from, to) => supabase.from('profiles').select('id,created_at').order('id').range(from, to)),
        fetchTripStats(),
        fetchCheckInActivity(),
      ]);

      setWithoutTeam(staff !== null);
      const allUsers = profiles.filter((u) => !staff?.has(u.id));
      const tripUsers = new Set(trips.map((t: any) => t.owner_id));
      const checkInUsers = new Set(checkIns.map((c: any) => c.user_id));

      setFunnel([
        { label: 'سجّلوا حساب', count: allUsers.length },
        { label: 'أنشأوا رحلة', count: allUsers.filter((u: any) => tripUsers.has(u.id)).length },
        { label: 'سجّلوا وصولهم', count: allUsers.filter((u: any) => checkInUsers.has(u.id)).length },
      ]);

      if (returned) {
        setRetention({
          d7Pct: percent(returned.returned_d7, returned.eligible_d7),
          d30Pct: percent(returned.returned_d30, returned.eligible_d30),
          eligibleD7: returned.eligible_d7,
          eligibleD30: returned.eligible_d30,
          byOpening: true,
        });
        return;
      }

      // Real retention: does a user have at least one real action (trip or
      // check-in) timestamped at or after signup+7d /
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
      trips.forEach((t: any) => t.owner_id && addAction(t.owner_id, t.created_at));
      checkIns.forEach((c: any) => c.user_id && addAction(c.user_id, c.created_at));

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
        d7Pct: percent(activeD7.length, eligibleD7.length),
        d30Pct: percent(activeD30.length, eligibleD30.length),
        eligibleD7: eligibleD7.length,
        eligibleD30: eligibleD30.length,
        byOpening: false,
      });
    })();
  }, []);

  // Behavior section: reloads whenever the selected range changes.
  useEffect(() => {
    let active = true;
    setRangeEvents(null);
    (async () => {
      const since = startOfLastNDays(rangeDays).toISOString();
      const [staff, events] = await Promise.all([
        fetchStaffIds(),
        fetchAll<EventRow>((from, to) =>
          supabase
            .from('analytics_events')
            .select('name,created_at,profile_id')
            .gte('created_at', since)
            .order('created_at', { ascending: true })
            .order('id')
            .range(from, to)
        ),
      ]);
      if (active) setRangeEvents(events.filter((e) => !e.profile_id || !staff?.has(e.profile_id)));
    })();
    return () => {
      active = false;
    };
  }, [rangeDays]);

  // Null until read, and while 0097_staff_roles_and_guest_counts.sql is not run: the section then stays away.
  const [guests, setGuests] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase
        .from('guest_counts')
        .select('kind,total')
        .gte('day', startOfLastNDays(rangeDays).toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }))
        .setHeader(HANDLED_READ_HEADER, '1');
      if (!active) return;
      const sums = new Map<string, number>();
      for (const row of data ?? []) sums.set(row.kind, (sums.get(row.kind) ?? 0) + row.total);
      setGuests(data ? sums : null);
    })();
    return () => {
      active = false;
    };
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
        وين يوصل الناس بعد التسجيل، ومين يرجع، وأي ميزة يستخدمونها فعليًا.
        {withoutTeam ? ' الأرقام بدون حسابات فريقك.' : ''}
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
          <div className="mt-1 text-sm text-muted-foreground">{retention?.byOpening ? 'فتحوا التطبيق بعد 7 أيام أو أكثر من تسجيلهم' : 'فعّالون بعد 7 أيام من التسجيل'}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {retention ? `من ${retention.eligibleD7} مستخدم عمره أسبوع فأكثر` : ''}
          </div>
        </div>
        <div className="surface-card p-5">
          <div className="num text-2xl font-bold text-foreground">{retention?.d30Pct == null ? '—' : `${retention.d30Pct}%`}</div>
          <div className="mt-1 text-sm text-muted-foreground">{retention?.byOpening ? 'فتحوا التطبيق بعد 30 يوم أو أكثر من تسجيلهم' : 'فعّالون بعد 30 يوم من التسجيل'}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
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
              className={`rounded-lg whitespace-nowrap px-3 py-1.5 text-xs font-bold transition-colors ${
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

      {guests ? (
        <div className="surface-card mb-8 p-5">
          <h3 className="text-sm font-bold text-foreground">زوار بدون حساب</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            كل جوال ينحسب مرة وحدة في اليوم. أعداد بس، بدون أسماء.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {GUEST_STEPS.map((s) => (
              <div key={s.kind}>
                <div className="num text-2xl font-bold text-foreground">{guests.get(s.kind) ?? 0}</div>
                <div className="mt-1 text-xs text-muted-foreground">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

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
          <p className="mt-2 text-xs text-muted-foreground">
            تقريب مبني على أحداث فتح/مشاهدة شاشة محددة فقط — التطبيق حاليًا ما يسجّل حدث "مشاهدة شاشة" عام لكل الشاشات، فهذا
            تقدير جزئي وليس تتبّع كامل للشاشات.
          </p>
        </div>
      </div>

      <h2 className="mb-3 text-sm font-bold text-foreground">تقييمات المستخدمين للتطبيق (آخر 30)</h2>
      <div className="mb-8">
        <FeedbackList />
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
