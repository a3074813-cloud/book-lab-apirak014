import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Bookmark,
  CalendarClock,
  ClipboardList,
  Heart,
  History,
  LayoutDashboard,
  LibraryBig,
  LogOut,
  MessageSquare,
  Menu,
  ShieldCheck,
  UserCog,
  X,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { LanguageSwitch, ThemeToggle } from './Controls';

interface NavItem {
  to: string;
  labelKey: string;
  icon: typeof BookOpen;
  end?: boolean;
}

function useNavItems() {
  const { user } = useAuth();
  const role = user?.role ?? 'USER';

  const account: NavItem = { to: '/profile', labelKey: 'nav.profile', icon: UserCog };
  const libraryItems: NavItem[] = [
    { to: '/books', labelKey: 'nav.books', icon: LibraryBig, end: true },
    { to: '/borrows', labelKey: 'nav.myBorrows', icon: BookOpen },
    { to: '/favorites', labelKey: 'nav.favorites', icon: Heart },
    { to: '/history', labelKey: 'nav.history', icon: History },
    // Administrators answer member chats from the staff chat page instead.
    ...(role === 'ADMIN' ? [] : [{ to: '/chat', labelKey: 'nav.chat', icon: MessageSquare }]),
  ];

  if (role === 'USER') {
    return { primary: libraryItems, staff: [] as NavItem[], admin: [] as NavItem[], account, mobile: libraryItems.slice(0, 5) };
  }

  const staffItems: NavItem[] = [
    { to: '/staff', labelKey: 'nav.dashboard', icon: LayoutDashboard, end: true },
    { to: '/staff/books', labelKey: 'nav.manageBooks', icon: Bookmark },
    { to: '/staff/transactions', labelKey: 'nav.actions', icon: ClipboardList },
    { to: '/staff/history', labelKey: 'nav.staffHistory', icon: CalendarClock },
    { to: '/staff/chat', labelKey: 'nav.staffChat', icon: MessageSquare },
  ];
  const adminItems: NavItem[] =
    role === 'ADMIN'
      ? [
          { to: '/admin/users', labelKey: 'nav.adminUsers', icon: ShieldCheck },
          { to: '/admin/audit', labelKey: 'nav.auditLogs', icon: ClipboardList },
        ]
      : [];

  return {
    primary: libraryItems,
    staff: staffItems,
    admin: adminItems,
    account,
    mobile: staffItems.slice(0, 5),
  };
}

function Brand() {
  const { t } = useTranslation('common');
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label={t('appName')}>
      <span className="flex h-8 w-8 items-center justify-center rounded bg-accent text-accent-ink">
        <BookOpen size={17} aria-hidden />
      </span>
      <span className="font-display text-xl font-semibold tracking-tight text-ink">{t('appName')}</span>
    </Link>
  );
}

function NavSection({ title, items }: { title?: string; items: NavItem[] }) {
  const { t } = useTranslation('common');
  if (items.length === 0) return null;
  return (
    <div className="space-y-1">
      {title ? <p className="kicker px-3 pb-1.5 pt-4">{title}</p> : null}
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded px-3 py-2 text-sm transition-colors ${
                isActive ? 'bg-surface-2 font-medium text-ink' : 'text-muted hover:bg-surface-2/60 hover:text-ink'
              }`
            }
          >
            <Icon size={17} aria-hidden />
            <span>{t(item.labelKey)}</span>
          </NavLink>
        );
      })}
    </div>
  );
}

export function UserBadge({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const { user } = useAuth();
  const [imageFailed, setImageFailed] = useState(false);
  if (!user) return null;
  const dims = size === 'sm' ? 'h-8 w-8 text-xs' : 'h-9 w-9 text-sm';
  const initials = user.displayName.trim().slice(0, 2).toUpperCase() || user.username.slice(0, 2).toUpperCase();
  if (user.avatarUrl && !imageFailed) {
    return (
      <img
        src={user.avatarUrl}
        alt={user.displayName}
        onError={() => setImageFailed(true)}
        className={`${dims} shrink-0 rounded-full border border-line object-cover`}
      />
    );
  }
  return (
    <span
      className={`${dims} flex shrink-0 items-center justify-center rounded-full bg-surface-2 font-medium text-ink`}
      aria-hidden
    >
      {initials}
    </span>
  );
}

export function AppShell({ children }: { children?: ReactNode }) {
  const { t } = useTranslation('common');
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const nav = useNavItems();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const onLogout = async () => {
    setDrawerOpen(false);
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-surface lg:flex">
        <div className="px-5 pb-2 pt-6">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto px-2 pb-4">
          <NavSection title={t('nav.library')} items={nav.primary} />
          <NavSection title={t('nav.staffSection')} items={nav.staff} />
          <NavSection title={t('nav.adminSection')} items={nav.admin} />
        </div>
        <div className="space-y-3 border-t border-line px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <LanguageSwitch compact />
            <ThemeToggle />
          </div>
          {user ? (
            <div className="flex items-center justify-between gap-2.5">
              <Link to="/profile" aria-label={user.displayName} title={user.displayName}>
                <UserBadge />
              </Link>
              <button type="button" className="btn-icon" onClick={() => void onLogout()} aria-label={t('actions.logout')} title={t('actions.logout')}>
                <LogOut size={17} aria-hidden />
              </button>
            </div>
          ) : null}
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-line bg-bg/95 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="btn-icon"
              onClick={() => setDrawerOpen(true)}
              aria-label={t('nav.openMenu')}
            >
              <Menu size={20} aria-hidden />
            </button>
            <Brand />
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            {user ? (
              <Link to="/profile" aria-label={t('nav.profile')} className="ml-1">
                <UserBadge size="sm" />
              </Link>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-14 lg:pt-9">
          {children ?? <Outlet />}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid border-t border-line bg-surface/95 backdrop-blur lg:hidden"
        style={{ gridTemplateColumns: `repeat(${Math.max(nav.mobile.length, 1)}, minmax(0, 1fr))` }}
        aria-label="Primary"
      >
        {nav.mobile.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 px-1 py-2.5 text-[10px] font-medium transition-colors ${
                  isActive ? 'text-accent' : 'text-muted'
                }`
              }
            >
              <Icon size={19} aria-hidden />
              <span className="w-full truncate text-center">{t(item.labelKey)}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Mobile drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t('nav.openMenu')}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[290px] max-w-[86vw] flex-col border-r border-line bg-surface">
            <div className="flex items-center justify-between px-5 py-4">
              <Brand />
              <button type="button" className="btn-icon" onClick={() => setDrawerOpen(false)} aria-label={t('nav.closeMenu')}>
                <X size={20} aria-hidden />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-4">
              <NavSection title={t('nav.library')} items={nav.primary} />
              <NavSection title={t('nav.staffSection')} items={nav.staff} />
              <NavSection title={t('nav.adminSection')} items={nav.admin} />
              <NavSection items={[nav.account]} />
            </div>
            <div className="space-y-3 border-t border-line px-4 py-4">
              <div className="flex items-center justify-between gap-2">
                <LanguageSwitch />
                <ThemeToggle />
              </div>
              {user ? (
                <div className="flex items-center justify-between gap-2.5">
                  <Link to="/profile" aria-label={user.displayName}>
                    <UserBadge />
                  </Link>
                  <button type="button" className="btn-icon" onClick={() => void onLogout()} aria-label={t('actions.logout')}>
                    <LogOut size={17} aria-hidden />
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
