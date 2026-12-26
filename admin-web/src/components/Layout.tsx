import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { LOAD_FAILED_EVENT } from '../lib/supabase';
import { foldArabic } from '../lib/foldArabic';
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
  SuitcaseIcon,
  BellIcon,
  CalendarIcon,
  ActivityIcon,
  ToggleIcon,
  ShieldIcon,
  RadioIcon,
  ClipboardIcon,
  CompassIcon,
  CardsIcon,
  SchoolIcon,
  PhoneIcon,
  SearchIcon,
  LogOutIcon,
  SunIcon,
  MoonIcon,
  AutoThemeIcon,
  GrowthIcon,
  SettingsIcon,
} from './icons';

type Icon = ComponentType<{ size?: number }>;
type NavItem = { to: PageKey; label: string; end?: boolean; icon: Icon };

const NAV_GROUPS: { label: string; icon: Icon; items: NavItem[] }[] = [
  { label: 'عام', icon: GridIcon, items: [{ to: '/', label: 'نظرة عامة', end: true, icon: HomeIcon }] },
  {
    label: 'المحتوى',
    icon: ListIcon,
    items: [
      { to: '/destinations', label: 'الوجهات', icon: MapIcon },
      { to: '/country-info', label: 'معلومات الدول', icon: InfoIcon },
      { to: '/places', label: 'الأماكن', icon: PinIcon },
      { to: '/place-suggestions', label: 'اقتراحات الناس', icon: InboxIcon },
      { to: '/guide-questions', label: 'أسئلة سند', icon: CompassIcon },
      { to: '/curated-lists', label: 'المختارات والمواسم', icon: ListIcon },
      { to: '/trip-packages', label: 'الرحلات الجاهزة', icon: SuitcaseIcon },
      { to: '/home-cards', label: 'بطاقات الرئيسية', icon: CardsIcon },
      { to: '/school-holidays', label: 'إجازات المدارس', icon: SchoolIcon },
      { to: '/season-highlights', label: 'لفتات الموسم', icon: SunIcon },
    ],
  },
  {
    label: 'المجتمع',
    icon: UsersIcon,
    items: [
      { to: '/communities', label: 'المجتمعات', icon: ChatIcon },
      { to: '/community-requests', label: 'طلبات إنشاء مجتمعات', icon: InboxIcon },
      { to: '/community-reports', label: 'بلاغات المجتمعات', icon: FlagIcon },
      { to: '/user-reports', label: 'بلاغات المستخدمين', icon: AlertIcon },
      { to: '/posts-reviews', label: 'المنشورات والتقييمات', icon: ImageIcon },
      { to: '/users', label: 'المستخدمون', icon: UsersIcon },
      { to: '/support', label: 'الدعم والملاحظات', icon: LifeBuoyIcon },
      { to: '/tour-guides', label: 'المرشدون السياحيون', icon: RouteIcon },
    ],
  },
  {
    label: 'النمو',
    icon: GrowthIcon,
    items: [
      { to: '/notifications', label: 'الإشعارات', icon: BellIcon },
      { to: '/events', label: 'الفعاليات', icon: CalendarIcon },
      { to: '/analytics', label: 'التحليلات', icon: ActivityIcon },
    ],
  },
  {
    label: 'النظام',
    icon: SettingsIcon,
    items: [
      { to: '/contact', label: 'تواصل معنا', icon: PhoneIcon },
      { to: '/flags', label: 'إعدادات التطبيق', icon: ToggleIcon },
      { to: '/team', label: 'الفريق والصلاحيات', icon: ShieldIcon },
      { to: '/system-health', label: 'صحة النظام', icon: RadioIcon },
      { to: '/audit', label: 'سجل العمليات', icon: ClipboardIcon },
    ],
  },
];

const THEMES = {
  system: { label: 'تلقائي', icon: AutoThemeIcon, next: 'dark' },
  dark: { label: 'داكن', icon: MoonIcon, next: 'light' },
  light: { label: 'فاتح', icon: SunIcon, next: 'system' },
} as const;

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
  const { theme, setTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sectionQuery, setSectionQuery] = useState('');
  const menuRef = useRef<HTMLElement>(null);
  const navigate = useNavigate();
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

  const shownGroups = visibleGroups
    .map((g) => ({ ...g, items: g.items.filter((item) => foldArabic(item.label).includes(foldArabic(sectionQuery))) }))
    .filter((g) => g.items.length > 0);
  const waiting = (to: PageKey) => (alerts.sources ?? []).filter((s) => s.to === to).reduce((sum, s) => sum + s.count, 0);

  const closeMenu = () => {
    setMobileOpen(false);
    setSectionQuery('');
  };

  // The menu is long, so it opens where the person is.
  useEffect(() => {
    menuRef.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [mobileOpen, location.pathname]);

  const allVisibleItems = visibleGroups.flatMap((g) => g.items);
  const currentLabel = allVisibleItems.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)))?.label;

  const ThemeIcon = THEMES[theme].icon;

  const sidebarContent = (
    <>
      <div className="flex items-center gap-3 px-4 pb-4 pt-5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-primary">
          <img src={logo} alt="" className="h-7 w-auto brightness-0 invert" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-lg font-bold leading-tight text-foreground">يلا نسافر</div>
          <div className="text-xs text-muted-foreground">لوحة الإدارة</div>
        </div>
        <button onClick={closeMenu} aria-label="إغلاق القائمة" className="rounded-md p-2.5 text-foreground hover:bg-muted md:hidden">
          <CloseIcon />
        </button>
      </div>

      <form
        className="relative mx-4 mb-2"
        onSubmit={(e) => {
          e.preventDefault();
          const first = shownGroups[0]?.items[0];
          if (!sectionQuery.trim() || !first) return;
          navigate(first.to);
          closeMenu();
        }}
      >
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground">
          <SearchIcon size={18} />
        </span>
        <input
          type="search"
          value={sectionQuery}
          onChange={(e) => setSectionQuery(e.target.value)}
          placeholder="بحث في الأقسام"
          aria-label="بحث في الأقسام"
          className="input h-11 pr-10"
        />
      </form>

      <nav aria-label="الأقسام" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4">
        {shownGroups.map((group) => (
          <div key={group.label} className="pt-3">
            <div className="flex items-center gap-2 px-2 pb-1.5 text-xs font-bold text-muted-foreground">
              <span className="text-primary-ink">
                <group.icon size={16} />
              </span>
              {group.label}
              <span className="h-px flex-1 bg-border" />
            </div>
            <div className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const count = waiting(item.to);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={closeMenu}
                    className={({ isActive }) =>
                      `flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold transition-colors md:min-h-10 ${
                        isActive ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className={isActive ? '' : 'text-muted-foreground'}>
                          <item.icon />
                        </span>
                        <span className="flex-1">{item.label}</span>
                        {count > 0 ? (
                          <span className={`badge num ${isActive ? 'bg-card text-foreground' : 'bg-destructive-soft text-destructive-ink'}`}>
                            {count > 99 ? '99+' : count}
                            <span className="sr-only"> تنتظر</span>
                          </span>
                        ) : null}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
        {shownGroups.length === 0 ? <p className="px-3 py-6 text-center text-sm text-muted-foreground">ما فيه قسم بهذا الاسم</p> : null}
        {canPreview && !sectionQuery ? (
          <div className="mt-4 px-1">
            <label htmlFor="previewRole" className="mb-1.5 block text-xs font-semibold text-muted-foreground">
              معاينة كدور (صلاحياتك الحقيقية لا تتغير)
            </label>
            <select
              id="previewRole"
              value={previewRole ?? 'owner'}
              onChange={(e) => setPreviewRole(e.target.value === 'owner' ? null : (e.target.value as (typeof ALL_ROLES)[number]))}
              className="input h-10 py-0 font-semibold"
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </nav>

      <div className="border-t border-border px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-center gap-2">
          <Link to="/account" onClick={closeMenu} className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-primary-ink">
              {profile?.name.charAt(0)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-foreground">{profile?.name}</span>
              <span className="block text-xs text-muted-foreground">{ROLE_LABELS[realRole]} · الحساب</span>
            </span>
          </Link>
          <button
            onClick={() => setTheme(THEMES[theme].next)}
            aria-label={`المظهر: ${THEMES[theme].label}`}
            title={`المظهر: ${THEMES[theme].label}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <ThemeIcon />
          </button>
        </div>
        <button
          onClick={() => signOut()}
          className="mt-1 flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-sm font-semibold text-destructive-ink hover:bg-destructive-soft md:min-h-10"
        >
          <LogOutIcon />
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
          onClick={closeMenu}
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          aria-hidden="true"
        />
      ) : null}

      {/* Always dark, whichever look the pages use. */}
      <aside
        ref={menuRef}
        className={`dark fixed inset-y-0 right-0 z-50 flex w-[82vw] max-w-80 shrink-0 flex-col border-l border-border bg-background text-foreground transition-[translate,visibility] duration-200 [color-scheme:dark] md:visible md:sticky md:top-0 md:z-auto md:h-dvh md:w-64 md:translate-x-0 ${
          mobileOpen ? 'visible translate-x-0' : 'invisible translate-x-full'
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
