import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen } from 'lucide-react';
import { useAuth } from './lib/auth';
import type { Role } from './lib/types';
import { AppShell } from './components/AppShell';
import { LanguageSwitch, ThemeToggle } from './components/Controls';
import { PageLoading } from './components/ui';
import LoginPage from './pages/Login';
import ChangePasswordPage from './pages/ChangePassword';
import CatalogPage from './pages/Catalog';
import BookDetailPage from './pages/BookDetail';
import MyBorrowsPage from './pages/MyBorrows';
import FavoritesPage from './pages/Favorites';
import HistoryPage from './pages/History';
import ChatPage from './pages/Chat';
import ProfilePage from './pages/Profile';
import StaffDashboardPage from './pages/staff/Dashboard';
import StaffManageBooksPage from './pages/staff/ManageBooks';
import StaffTransactionsPage from './pages/staff/Transactions';
import StaffHistoryPage from './pages/staff/History';
import StaffChatPage from './pages/staff/Chat';
import AdminUsersPage from './pages/admin/Users';
import AdminAuditPage from './pages/admin/Audit';
import { ForbiddenPage, NotFoundPage } from './pages/NotFound';

function RequireAuth({ children, allowPasswordChange = false }: { children: ReactNode; allowPasswordChange?: boolean }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <PageLoading />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (user.mustChangePassword && !allowPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }
  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <ForbiddenPage />;
  return <>{children}</>;
}

function MemberChatRoute() {
  const { user } = useAuth();
  if (user?.role === 'ADMIN') return <Navigate to="/staff" replace />;
  return <ChatPage />;
}

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'USER' ? '/books' : '/staff'} replace />;
}

/** Public catalog shell for visitors who are not signed in. */
function PublicShell() {
  const { t } = useTranslation('common');
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[1180px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/books" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded bg-accent text-accent-ink">
              <BookOpen size={17} aria-hidden />
            </span>
            <span className="font-display text-xl font-semibold tracking-tight">{t('appName')}</span>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitch compact />
            <ThemeToggle />
            <Link to="/login" className="btn btn-primary btn-sm">
              {t('actions.login')}
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-10 lg:py-9">
        <Outlet />
      </main>
    </div>
  );
}

function BooksLayout() {
  const { user, isLoading } = useAuth();
  if (isLoading) return <PageLoading />;
  if (user?.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (!user) return <PublicShell />;
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/change-password"
        element={
          <RequireAuth allowPasswordChange>
            <ChangePasswordPage />
          </RequireAuth>
        }
      />

      <Route path="/books" element={<BooksLayout />}>
        <Route index element={<CatalogPage />} />
        <Route path=":id" element={<BookDetailPage />} />
      </Route>

      <Route
        element={
          <RequireAuth>
            <AppShell>
              <Outlet />
            </AppShell>
          </RequireAuth>
        }
      >
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/borrows" element={<MyBorrowsPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/chat" element={<MemberChatRoute />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route
          path="/staff"
          element={
            <RequireRole roles={['STAFF', 'ADMIN']}>
              <StaffDashboardPage />
            </RequireRole>
          }
        />
        <Route
          path="/staff/books"
          element={
            <RequireRole roles={['STAFF', 'ADMIN']}>
              <StaffManageBooksPage />
            </RequireRole>
          }
        />
        <Route
          path="/staff/transactions"
          element={
            <RequireRole roles={['STAFF', 'ADMIN']}>
              <StaffTransactionsPage />
            </RequireRole>
          }
        />
        <Route
          path="/staff/history"
          element={
            <RequireRole roles={['STAFF', 'ADMIN']}>
              <StaffHistoryPage />
            </RequireRole>
          }
        />
        <Route
          path="/staff/chat"
          element={
            <RequireRole roles={['STAFF', 'ADMIN']}>
              <StaffChatPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/users"
          element={
            <RequireRole roles={['ADMIN']}>
              <AdminUsersPage />
            </RequireRole>
          }
        />
        <Route
          path="/admin/audit"
          element={
            <RequireRole roles={['ADMIN']}>
              <AdminAuditPage />
            </RequireRole>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
