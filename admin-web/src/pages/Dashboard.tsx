import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { fetchTripStats } from '../lib/tripStats';
import { fetchAll } from '../lib/fetchAll';
import { fetchStaffIds } from '../lib/staff';
import { fetchCheckInActivity, fetchPushDevices } from '../lib/adminActivity';
import { bucketByDay, lastNDays, startOfLastNDays } from '../lib/riyadhDays';
import TrendChart from '../components/TrendChart';
import WeekdayBarChart from '../components/WeekdayBarChart';
import KpiTile from '../components/KpiTile';
import RankedBarList from '../components/RankedBarList';
import SystemStatusStrip from '../components/SystemStatusStrip';
import GrowthCard from '../components/GrowthCard';
import type { Alerts } from '../components/AlertsBell';
import { UsersIcon, RouteIcon, PinIcon, BellIcon } from '../components/icons';

const TREND_DAYS = 30;
const WEEKDAY_LABELS = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];

async function usersSince(since: Date, isStaff: (id: string) => boolean): Promise<string[]> {
  const rows = await fetchAll<{ id: string; created_at: string }>((from, to) =>
    supabase.from('profiles').select('id,created_at').gte('created_at', since.toISOString()).order('created_at').order('id').range(from, to)
  );
  return rows.filter((r) => !isStaff(r.id)).map((r) => r.created_at);
}

function bucketByWeekday(timestamps: string[]): { label: string; value: number }[] {
  const counts = new Array(7).fill(0);
  for (const ts of timestamps) counts[new Date(ts).getDay()] += 1;
  return WEEKDAY_LABELS.map((label, i) => ({ label, value: counts[i] }));
}

function countInWindow(timestamps: string[], start: Date, end: Date): number {
  return timestamps.filter((ts) => {
    const t = new Date(ts).getTime();
    return t >= start.getTime() && t < end.getTime();
  }).length;
}

function percentDelta(curr: number, prev: number): number | null {
  if (prev === 0) return null;
  return ((curr - prev) / prev) * 100;
}

type Counts = {
  destinations: number;
  places: number;
  users: number;
  trips: number;
  communities: number;
  pushTokens: number;
};

type Kpis = {
  users: { curr: number; prev: number; trend: number[] };
  trips: { curr: number; prev: number; trend: number[] };
  checkIns: { curr: number; prev: number; trend: number[] };
  pushTokens: { curr: number; prev: number; trend: number[] };
};

export default function Dashboard() {
  const alerts = useOutletContext<Alerts>();
  const [withoutTeam, setWithoutTeam] = useState(false);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [userTrend, setUserTrend] = useState<{ date: string; value: number }[] | null>(null);
  const [tripTrend, setTripTrend] = useState<{ date: string; value: number }[] | null>(null);
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [weekdayActivity, setWeekdayActivity] = useState<{ label: string; value: number }[] | null>(null);
  const [topDestinations, setTopDestinations] = useState<{ label: string; value: number }[] | null>(null);

  useEffect(() => {
    const staff = fetchStaffIds();
    staff.then((ids) => setWithoutTeam(ids !== null));
    // Everything but the totals at the bottom is about travelers, not the team.
    const staffCheck = async () => {
      const ids = await staff;
      return (id: string) => ids?.has(id) ?? false;
    };
    // One request serves every number about trips on this page.
    const allTrips = fetchTripStats();
    const travelerTrips = async () => {
      const isStaff = await staffCheck();
      return (await allTrips).filter((t) => !isStaff(t.owner_id));
    };
    const tripsSince = async (since: Date) =>
      (await travelerTrips()).map((t) => t.created_at).filter((at) => new Date(at).getTime() >= since.getTime());

    (async () => {
      const days = lastNDays(TREND_DAYS);
      const since = startOfLastNDays(TREND_DAYS);
      const [userTimes, tripTimes] = await Promise.all([usersSince(since, await staffCheck()), tripsSince(since)]);
      setUserTrend(bucketByDay(userTimes, days));
      setTripTrend(bucketByDay(tripTimes, days));
    })();

    (async () => {
      const [destinations, places, users, trips, communities, pushTokens] = await Promise.all([
        supabase.from('destinations').select('id', { count: 'exact', head: true }),
        supabase.from('places').select('id', { count: 'exact', head: true }),
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        allTrips,
        supabase.from('communities').select('id', { count: 'exact', head: true }),
        fetchPushDevices(),
      ]);
      setCounts({
        destinations: destinations.count ?? 0,
        places: places.count ?? 0,
        users: users.count ?? 0,
        trips: trips.length,
        communities: communities.count ?? 0,
        pushTokens: pushTokens.length,
      });
    })();

    (async () => {
      const now = new Date();
      const start14 = new Date(now);
      start14.setDate(start14.getDate() - 14);
      const start7 = new Date(now);
      start7.setDate(start7.getDate() - 7);

      const isStaff = await staffCheck();
      const [userTimes, tripTimes, checkIns, devices] = await Promise.all([
        usersSince(start14, isStaff),
        tripsSince(start14),
        fetchCheckInActivity(),
        fetchPushDevices(),
      ]);

      const days14 = lastNDays(14);
      const makeWindowCounts = (ts: string[]) => {
        return {
          curr: countInWindow(ts, start7, now),
          prev: countInWindow(ts, start14, start7),
          trend: bucketByDay(ts, days14).map((d) => d.value),
        };
      };

      setKpis({
        users: makeWindowCounts(userTimes),
        trips: makeWindowCounts(tripTimes),
        checkIns: makeWindowCounts(checkIns.filter((c) => !isStaff(c.user_id)).map((c) => c.created_at)),
        pushTokens: makeWindowCounts(devices.filter((d) => !isStaff(d.profile_id)).map((d) => d.created_at)),
      });
    })();

    (async () => {
      const since90 = new Date();
      since90.setDate(since90.getDate() - 90);
      setWeekdayActivity(bucketByWeekday(await tripsSince(since90)));
    })();

    (async () => {
      const data = await travelerTrips();
      const tally: Record<string, number> = {};
      for (const r of data) tally[r.destination] = (tally[r.destination] ?? 0) + 1;
      setTopDestinations(
        Object.entries(tally)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6)
          .map(([label, value]) => ({ label, value }))
      );
    })();
  }, []);

  const cards = [
    { label: 'المستخدمون', value: counts?.users, to: '/users' },
    { label: 'الوجهات', value: counts?.destinations, to: '/destinations' },
    { label: 'الأماكن', value: counts?.places, to: '/places' },
    { label: 'الرحلات', value: counts?.trips, to: null },
    { label: 'المجتمعات', value: counts?.communities, to: '/communities' },
    { label: 'أجهزة مسجّلة للإشعارات', value: counts?.pushTokens, to: '/notifications' },
  ];

  return (
    <div>
      <h1 className="mb-6 text-xl font-bold text-foreground">نظرة عامة</h1>
      <WaitingForStaff alerts={alerts} />
      <GrowthCard withoutTeam={withoutTeam} />

      {/* مؤشرات سلوك المستخدم — آخر 7 أيام مقابل الأسبوع اللي قبله */}
      {withoutTeam ? (
        <p className="mb-3 text-xs text-muted-foreground">الأرقام والرسوم التالية بدون حسابات فريقك، إلا إجمالي المحتوى.</p>
      ) : null}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiTile
          icon={<UsersIcon />}
          iconBg="var(--color-secondary)"
          iconColor="var(--color-primary-ink)"
          label="مستخدمون جدد (آخر 7 أيام)"
          value={kpis?.users.curr ?? null}
          deltaPercent={kpis ? percentDelta(kpis.users.curr, kpis.users.prev) : null}
          deltaLabel="مقابل الأسبوع اللي قبله"
          trend={kpis?.users.trend}
        />
        <KpiTile
          icon={<RouteIcon />}
          iconBg="var(--color-gold-soft)"
          iconColor="var(--color-gold-ink)"
          label="رحلات جديدة (آخر 7 أيام)"
          value={kpis?.trips.curr ?? null}
          deltaPercent={kpis ? percentDelta(kpis.trips.curr, kpis.trips.prev) : null}
          deltaLabel="مقابل الأسبوع اللي قبله"
          trend={kpis?.trips.trend}
        />
        <KpiTile
          icon={<PinIcon />}
          iconBg="var(--color-success-soft)"
          iconColor="var(--color-success-ink)"
          label="تسجيلات حضور (آخر 7 أيام)"
          value={kpis?.checkIns.curr ?? null}
          deltaPercent={kpis ? percentDelta(kpis.checkIns.curr, kpis.checkIns.prev) : null}
          deltaLabel="مقابل الأسبوع اللي قبله"
          trend={kpis?.checkIns.trend}
        />
        <KpiTile
          icon={<BellIcon />}
          iconBg="var(--color-secondary)"
          iconColor="var(--color-primary-ink)"
          label="تفعيلات إشعارات (آخر 7 أيام)"
          value={kpis?.pushTokens.curr ?? null}
          deltaPercent={kpis ? percentDelta(kpis.pushTokens.curr, kpis.pushTokens.prev) : null}
          deltaLabel="مقابل الأسبوع اللي قبله"
          trend={kpis?.pushTokens.trend}
        />
      </div>

      {userTrend && tripTrend ? (
        <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          <TrendChart title="مستخدمون جدد (آخر 30 يوم)" data={userTrend} />
          <TrendChart title="رحلات جديدة (آخر 30 يوم)" data={tripTrend} />
        </div>
      ) : null}

      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {weekdayActivity ? <WeekdayBarChart title="أكثر أيام الأسبوع نشاطًا (رحلات آخر 90 يوم)" data={weekdayActivity} /> : null}
        {topDestinations ? <RankedBarList title="أكثر الوجهات تخطيطًا" items={topDestinations} /> : null}
        <SystemStatusStrip />
      </div>

      <h2 className="mb-3 text-sm font-bold text-foreground">إجمالي المحتوى</h2>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {cards.map((card) => {
          const inner = (
            <div className="surface-card p-5">
              <div className="num text-2xl font-bold text-foreground">{card.value ?? '—'}</div>
              <div className="mt-1 text-sm text-muted-foreground">{card.label}</div>
            </div>
          );
          return card.to ? (
            <Link key={card.label} to={card.to} className="block transition-opacity hover:opacity-85">
              {inner}
            </Link>
          ) : (
            <div key={card.label}>{inner}</div>
          );
        })}
      </div>

      <h2 className="mb-3 mt-8 text-sm font-bold text-foreground">تحميلات التطبيق</h2>
      <div className="surface-card p-4 text-sm text-muted-foreground">
        أرقام التحميل ما تنقرأ هنا. تلقاها في{' '}
        <a href="https://appstoreconnect.apple.com/analytics" target="_blank" rel="noreferrer" className="font-bold text-primary-ink">
          App Store Connect
        </a>
        .
      </div>
    </div>
  );
}

function WaitingForStaff({ alerts: { sources, incomplete } }: { alerts: Alerts }) {
  if (sources?.length === 0 && !incomplete) {
    return <p className="surface-card mb-6 px-4 py-3 text-sm text-muted-foreground">ما فيه شي ينتظرك الحين</p>;
  }
  return (
    <section aria-label="ينتظرك الحين" className="surface-card mb-6 overflow-hidden">
      <h2 className="border-b border-border px-4 py-3 text-sm font-bold text-foreground">ينتظرك الحين</h2>
      <div className="divide-y divide-border">
        {sources === null ? <p className="px-4 py-3 text-sm text-muted-foreground">جاري التحميل...</p> : null}
        {sources?.map((s) => (
          <Link
            key={s.label}
            to={s.to}
            className="flex items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <span>{s.label}</span>
            <span className="num badge bg-warning-soft text-warning-ink">{s.count}</span>
          </Link>
        ))}
        {incomplete ? (
          <p role="alert" className="px-4 py-3 text-sm text-destructive">
            {sources?.length ? 'فيه أعداد ثانية ما انحمّلت، فالقائمة ناقصة.' : 'ما قدرنا نعرف وش ينتظرك. جرّب إعادة التحميل.'}
          </p>
        ) : null}
      </div>
    </section>
  );
}
