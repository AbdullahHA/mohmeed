import { useEffect, useState, type ComponentType } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { LOAD_FAILED_EVENT } from '../lib/supabase';
import CommandPalette from './CommandPalette';
import AlertsBell, { useAlertSources } from './AlertsBell';
import logo from '../assets/logo.png';
import { PreviewRoleProvider, usePreviewRole } from '../context/PreviewRoleContext';
import { canAccess, effectiveRole, ALL_ROLES, ROLE_LABELS, type PageKey } from '../lib/roles';
import {
  HomeIcon,
  MapIcon,
  InfoIcon,
  PinIcon,
  ListIcon,
  ImageIcon,
  ChatIcon,
  InboxIcon,
  FlagIcon,
  AlertIcon,
  GridIcon,
  UsersIcon,
  LifeBuoyIcon,
  RouteIcon,
  BellIcon,
  CalendarIcon,
  ActivityIcon,
  ToggleIcon,
  ShieldIcon,
  RadioIcon,
  ClipboardIcon,
} from './icons';

type NavItem = { to: PageKey; label: string; end?: boolean; icon: ComponentType<{ size?: number }> };

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  { label: 'عام', items: [{ to: '/', label: 'نظرة عامة', end: true, icon: HomeIcon }] },
  {
    label: 'المحتوى',
    items: [
      { to: '/destinations', label: 'الوجهات', icon: MapIcon },
      { to: '/country-info', label: 'معلومات الدول', icon: InfoIcon },
      { to: '/places', label: 'الأماكن', icon: PinIcon },
      { to: '/guide-questions', label: 'أسئلة سند', icon: ChatIcon },
      { to: '/curated-lists', label: 'المختارات والمواسم', icon: ListIcon },
      { to: '/home-cards', label: 'بطاقات الرئيسية', icon: HomeIcon },
      { to: '/school-holidays', label: 'إجازات المدارس', icon: CalendarIcon },
      { to: '/season-highlights', label: 'لفتات الموسم', icon: ImageIcon },
    ],
  },
  {
    label: 'المجتمع',
    items: [
      { to: '/communities', label: 'المجتمعات', icon: ChatIcon },
      { to: '/community-requests', label: 'طلبات إنشاء مجتمعات', icon: InboxIcon },
      { to: '/community-reports', label: 'بلاغات المجتمعات', icon: FlagIcon },
      { to: '/user-reports', label: 'بلاغات المستخدمين', icon: AlertIcon },
      { to: '/posts-reviews', label: 'المنشورات والتقييمات', icon: GridIcon },
      { to: '/users', label: 'المستخدمون', icon: UsersIcon },
      { to: '/support', label: 'الدعم والملاحظات', icon: LifeBuoyIcon },
      { to: '/tour-guides', label: 'المرشدون السياحيون', icon: RouteIcon },
    ],
  },
  {
    label: 'النمو',
    items: [
      { to: '/notifications', label: 'الإشعارات', icon: BellIcon },
      { to: '/events', label: 'الفعاليات', icon: CalendarIcon },
      { to: '/analytics', label: 'التحليلات', icon: ActivityIcon },
    ],
  },
  {
    label: 'النظام',
    items: [
      { to: '/contact', label: 'تواصل معنا', icon: ChatIcon },
      { to: '/flags', label: 'إعدادات التطبيق', icon: ToggleIcon },
      { to: '/team', label: 'الفريق والصلاحيات', icon: ShieldIcon },
      { to: '/system-health', label: 'صحة النظام', icon: RadioIcon },
      { to: '/audit', label: 'سجل العمليات', icon: ClipboardIcon },
    ],
  },
];

export default function Layout() {
  const { profile } = useAuth();
  const realRole = effectiveRole(profile?.adminRole ?? null);
  return (
    <PreviewRoleProvider realRole={realRole}>
      <LayoutInner />
    </PreviewRoleProvider>
  );
}

function LayoutInner() {
  const { profile, signOut } = useAuth();
  const { theme, resolved, setTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const location = useLocation();

  useEffect(() => {
    const onLoadFailed = () => setLoadFailed(true);
    window.addEventListener(LOAD_FAILED_EVENT, onLoadFailed);
    return () => window.removeEventListener(LOAD_FAILED_EVENT, onLoadFailed);
  }, []);
  useEffect(() => setLoadFailed(false), [location.pathname]);

  const { realRole, displayRole: role, isPreviewing, canPreview, previewRole, setPreviewRole } = usePreviewRole();

  // Counted again on the way to the home page, so it never shows work that was just finished.
  const alerts = useAlertSources(role, `${reloadKey}:${location.pathname === '/'}`);

  const visibleGroups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) => canAccess(role, item.to)),
  })).filter((g) => g.items.length > 0);

  const allVisibleItems = visibleGroups.flatMap((g) => g.items);
  const currentLabel = allVisibleItems.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)))?.label;

  const sidebarContent = (
    <>
      <div className="mb-4 flex items-center justify-between px-2">
        <div className="flex items-center gap-2.5">
          <img src={logo} alt="" className="h-9 w-auto dark:brightness-0 dark:invert" />
          <div>
            <div className="text-lg font-bold leading-tight text-foreground">يلا نسافر</div>
            <div className="text-xs text-muted-foreground">لوحة الإدارة</div>
          </div>
        </div>
        <button
          onClick={() => setMobileOpen(false)}
          aria-label="إغلاق القائمة"
          className="rounded-md p-2 text-muted-foreground hover:bg-muted md:hidden"
        >
          <CloseIcon />
        </button>
      </div>

      {visibleGroups.map((group) => (
        <div key={group.label} className="mb-1">
          <div className="px-3 pb-1 pt-2 text-xs font-bold text-muted-foreground">{group.label}</div>
          {group.items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-semibold transition-colors ${
                    isActive ? 'bg-secondary text-primary-ink' : 'text-foreground hover:bg-muted'
                  }`
                }
              >
                <Icon />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      ))}

      <div className="mt-auto flex flex-col gap-2 pt-4">
        {canPreview ? (
          <div className="px-1">
            <label htmlFor="previewRole" className="mb-1 block text-xs font-semibold text-muted-foreground">
              معاينة كدور (صلاحياتك الحقيقية لا تتغير)
            </label>
            <select
              id="previewRole"
              value={previewRole ?? 'owner'}
              onChange={(e) => setPreviewRole(e.target.value === 'owner' ? null : (e.target.value as (typeof ALL_ROLES)[number]))}
              className="w-full rounded-md border border-border bg-card px-2 py-1.5 text-xs font-semibold text-foreground"
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : theme === 'light' ? 'system' : 'dark')}
          className="rounded-md border border-border px-3 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"
        >
          المظهر: {theme === 'system' ? `تلقائي (${resolved === 'dark' ? 'داكن' : 'فاتح'})` : theme === 'dark' ? 'داكن' : 'فاتح'}
        </button>
        <Link
          to="/account"
          onClick={() => setMobileOpen(false)}
          className="flex items-center justify-between rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <span>{profile?.name} · إعدادات الحساب</span>
          <span className="badge bg-secondary text-primary-ink">{ROLE_LABELS[realRole]}</span>
        </Link>
        <button
          onClick={() => signOut()}
          className="btn-danger"
        >
          تسجيل الخروج
        </button>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* شريط علوي بالجوال فقط */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-card px-4 md:hidden">
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="فتح القائمة"
          className="rounded-md p-2 text-foreground hover:bg-muted"
        >
          <MenuIcon />
        </button>
        <div className="text-sm font-bold text-foreground">{currentLabel ?? 'يلا نسافر'}</div>
        <div className="w-9" />
      </div>

      {/* الخلفية المعتمة عند فتح القائمة بالجوال */}
      {mobileOpen ? (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          aria-hidden="true"
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 right-0 z-50 flex w-72 shrink-0 flex-col gap-1 overflow-y-auto border-l border-border bg-card p-4 transition-transform duration-200 md:static md:z-auto md:w-60 md:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {sidebarContent}
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto p-4 pt-20 md:p-6 md:pt-6">
        {isPreviewing ? (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-md bg-gold-soft px-4 py-2.5 text-sm font-semibold text-gold-ink">
            <span>تعاين الآن كـ{ROLE_LABELS[role]} — هذا يغيّر العرض بس، صلاحياتك الحقيقية ({ROLE_LABELS[realRole]}) ما تغيّرت</span>
            <button onClick={() => setPreviewRole(null)} className="rounded-md bg-card px-3 py-1 text-xs font-bold text-foreground">
              رجّعني لحسابي
            </button>
          </div>
        ) : null}
        <div className="mb-6 flex items-center gap-3">
          <div className="max-w-xl flex-1">
            <CommandPalette items={allVisibleItems} />
          </div>
          <AlertsBell alerts={alerts} />
        </div>
        {loadFailed ? (
          <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-md bg-destructive/10 px-4 py-2.5 text-sm font-semibold text-destructive">
            <span>بعض البيانات ما انحمّلت، فاللي تشوفه بالصفحة ناقص.</span>
            <button
              onClick={() => {
                setLoadFailed(false);
                setReloadKey((n) => n + 1);
              }}
              className="shrink-0 rounded-md bg-card px-3 py-1.5 text-xs font-bold text-foreground"
            >
              إعادة التحميل
            </button>
          </div>
        ) : null}
        <Outlet key={reloadKey} context={alerts} />
      </main>
    </div>
  );
}

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="4" y1="7" x2="20" y2="7" />
      <line x1="4" y1="12" x2="20" y2="12" />
      <line x1="4" y1="17" x2="20" y2="17" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <line x1="5" y1="5" x2="19" y2="19" />
      <line x1="19" y1="5" x2="5" y2="19" />
    </svg>
  );
}
