import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { ConfirmProvider } from './context/ConfirmContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import TwoStepLogin from './pages/TwoStepLogin';
import Dashboard from './pages/Dashboard';
import Destinations from './pages/Destinations';
import CountryInfo from './pages/CountryInfo';
import DestinationEdit from './pages/DestinationEdit';
import Places from './pages/Places';
import PlaceEdit from './pages/PlaceEdit';
import PlaceSuggestions from './pages/PlaceSuggestions';
import GuideQuestions from './pages/GuideQuestions';
import Communities from './pages/Communities';
import CommunityRequests from './pages/CommunityRequests';
import CommunityReports from './pages/CommunityReports';
import UserReports from './pages/UserReports';
import Users from './pages/Users';
import Notifications from './pages/Notifications';
import TripPackages from './pages/TripPackages';
import TripPackageEdit from './pages/TripPackageEdit';
import Events from './pages/Events';
import EventEdit from './pages/EventEdit';
import Support from './pages/Support';
import TourGuides from './pages/TourGuides';
import GuideRegister from './pages/GuideRegister';
import GuidePortalLogin from './pages/GuidePortalLogin';
import GuidePortal from './pages/GuidePortal';
import { GuidePortalAuthProvider } from './context/GuidePortalAuthContext';
import CuratedLists from './pages/CuratedLists';
import CuratedListEdit from './pages/CuratedListEdit';
import SeasonHighlights from './pages/SeasonHighlights';
import HomeCards from './pages/HomeCards';
import SchoolHolidays from './pages/SchoolHolidays';
import PostsReviews from './pages/PostsReviews';
import Analytics from './pages/Analytics';
import Contact from './pages/Contact';
import FeatureFlags from './pages/FeatureFlags';
import Account from './pages/Account';
import Team from './pages/Team';
import Audit from './pages/Audit';
import SystemHealth from './pages/SystemHealth';
import RequireRole from './components/RequireRole';

function Gate({ children }: { children: React.ReactNode }) {
  const { session, profile, loading, needsCode, profileError, retryProfile, signOut } = useAuth();

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">جاري التحميل...</div>;
  }
  if (!session) return <Navigate to="/login" replace />;
  if (needsCode) return <TwoStepLogin />;
  if (profileError && !profile) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="text-sm font-semibold text-foreground">تعذّر تحميل بيانات حسابك. تأكد من الاتصال وحاول مرة ثانية.</p>
        <button onClick={retryProfile} className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground">
          إعادة المحاولة
        </button>
      </div>
    );
  }
  if (!profile?.isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center">
        <p className="text-sm font-semibold text-foreground">هذا الحساب مو من الفريق</p>
        <button
          onClick={signOut}
          className="rounded-lg whitespace-nowrap bg-primary px-5 py-2 text-sm font-bold text-primary-foreground transition-colors hover:bg-primary/90"
        >
          ادخل بحساب ثاني
        </button>
      </div>
    );
  }
  return <>{children}</>;
}

function LoginRoute() {
  const { session, loading } = useAuth();
  if (loading) return null;
  if (session) return <Navigate to="/" replace />;
  return <Login />;
}

function Router() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />

      {/* Public, unauthenticated tour-guide application form — no Gate,
          no login wall. A prospective guide has no account at all yet. */}
      <Route path="/guide-register" element={<GuideRegister />} />

      {/* Separate guide-login portal — distinct auth state from the admin
          AuthProvider above, since a guide is never an admin-web user. */}
      <Route element={<GuidePortalAuthProvider><Outlet /></GuidePortalAuthProvider>}>
        <Route path="/guide-portal/login" element={<GuidePortalLogin />} />
        <Route path="/guide-portal" element={<GuidePortal />} />
      </Route>

      <Route
        path="/"
        element={
          <Gate>
            <Layout />
          </Gate>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="destinations" element={<RequireRole page="/destinations"><Destinations /></RequireRole>} />
        <Route path="destinations/:id" element={<RequireRole page="/destinations"><DestinationEdit /></RequireRole>} />
        <Route path="country-info" element={<RequireRole page="/country-info"><CountryInfo /></RequireRole>} />
        <Route path="places" element={<RequireRole page="/places"><Places /></RequireRole>} />
        <Route path="places/:id" element={<RequireRole page="/places"><PlaceEdit /></RequireRole>} />
        <Route path="place-suggestions" element={<RequireRole page="/place-suggestions"><PlaceSuggestions /></RequireRole>} />
        <Route path="guide-questions" element={<RequireRole page="/guide-questions"><GuideQuestions /></RequireRole>} />
        <Route path="communities" element={<RequireRole page="/communities"><Communities /></RequireRole>} />
        <Route path="community-requests" element={<RequireRole page="/community-requests"><CommunityRequests /></RequireRole>} />
        <Route path="community-reports" element={<RequireRole page="/community-reports"><CommunityReports /></RequireRole>} />
        <Route path="user-reports" element={<RequireRole page="/user-reports"><UserReports /></RequireRole>} />
        <Route path="users" element={<RequireRole page="/users"><Users /></RequireRole>} />
        <Route path="notifications" element={<RequireRole page="/notifications"><Notifications /></RequireRole>} />
        <Route path="events" element={<RequireRole page="/events"><Events /></RequireRole>} />
        <Route path="events/:id" element={<RequireRole page="/events"><EventEdit /></RequireRole>} />
        <Route path="support" element={<RequireRole page="/support"><Support /></RequireRole>} />
        <Route path="tour-guides" element={<RequireRole page="/tour-guides"><TourGuides /></RequireRole>} />
        <Route path="curated-lists" element={<RequireRole page="/curated-lists"><CuratedLists /></RequireRole>} />
        <Route path="curated-lists/:id" element={<RequireRole page="/curated-lists"><CuratedListEdit /></RequireRole>} />
        <Route path="trip-packages" element={<RequireRole page="/trip-packages"><TripPackages /></RequireRole>} />
        <Route path="trip-packages/:id" element={<RequireRole page="/trip-packages"><TripPackageEdit /></RequireRole>} />
        <Route path="home-cards" element={<RequireRole page="/home-cards"><HomeCards /></RequireRole>} />
        <Route path="school-holidays" element={<RequireRole page="/school-holidays"><SchoolHolidays /></RequireRole>} />
        <Route path="season-highlights" element={<RequireRole page="/season-highlights"><SeasonHighlights /></RequireRole>} />
        <Route path="posts-reviews" element={<RequireRole page="/posts-reviews"><PostsReviews /></RequireRole>} />
        <Route path="analytics" element={<RequireRole page="/analytics"><Analytics /></RequireRole>} />
        <Route path="contact" element={<RequireRole page="/contact"><Contact /></RequireRole>} />
        <Route path="flags" element={<RequireRole page="/flags"><FeatureFlags /></RequireRole>} />
        <Route path="team" element={<RequireRole page="/team"><Team /></RequireRole>} />
        <Route path="audit" element={<RequireRole page="/audit"><Audit /></RequireRole>} />
        <Route path="system-health" element={<RequireRole page="/system-health"><SystemHealth /></RequireRole>} />
        <Route path="account" element={<Account />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
          <ConfirmProvider>
            <BrowserRouter basename={import.meta.env.BASE_URL}>
              <Router />
            </BrowserRouter>
          </ConfirmProvider>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
