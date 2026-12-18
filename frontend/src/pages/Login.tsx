import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, Eye, EyeOff, LibraryBig, LockKeyhole } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { LanguageSwitch, ThemeToggle } from '../components/Controls';
import { Spinner, errorMessageFor } from '../components/ui';

export default function LoginPage() {
  const { t } = useTranslation(['auth', 'common', 'profile']);
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const from = (location.state as { from?: string } | null)?.from;

  if (user) {
    if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
    const home = from && from !== '/login' ? from : user.role === 'USER' ? '/books' : '/staff';
    return <Navigate to={home} replace />;
  }

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (!username.trim() || !password) {
      setError(t('errors.INVALID_CREDENTIALS', { ns: 'common' }));
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const loggedIn = await login({ username: username.trim(), password, remember });
      const home = from && from !== '/login' ? from : loggedIn.role === 'USER' ? '/books' : '/staff';
      navigate(loggedIn.mustChangePassword ? '/change-password' : home, { replace: true });
    } catch (caught) {
      setError(errorMessageFor(caught, t));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative isolate grid min-h-screen overflow-hidden lg:grid-cols-[1.05fr_1fr]">
      {/* Full-page background photo (open book in a warm library) */}
      <img
        src="/login-bg.webp"
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-center"
      />
      {/* Theme overlay: soft tint over the form on small screens, dark-to-panel gradient on desktop */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-bg/40 dark:bg-bg/65 lg:bg-gradient-to-r lg:from-black/35 lg:via-black/10 lg:to-bg/35 lg:dark:from-black/50 lg:dark:via-black/10 lg:dark:to-bg/70"
      />

      {/* Editorial brand panel (desktop) */}
      <aside className="relative hidden flex-col px-12 py-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded bg-accent text-accent-ink shadow-sm">
            <BookOpen size={18} aria-hidden />
          </span>
          <span className="font-display text-2xl font-semibold tracking-tight text-white drop-shadow">
            {t('appName', { ns: 'common' })}
          </span>
        </div>

        <div className="relative my-auto max-w-lg">
          <p className="kicker mb-4 text-white/75">{t('login.kicker')}</p>
          <p className="font-display text-5xl font-semibold leading-[1.08] tracking-tight text-white [text-shadow:0_2px_28px_rgba(0,0,0,0.55)]">
            {t('brandTagline', { ns: 'common' })}
          </p>
        </div>
      </aside>

      {/* Form panel */}
      <main className="relative flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 rounded-lg bg-bg/80 px-2 py-1 backdrop-blur-sm lg:hidden">
            <span className="flex h-8 w-8 items-center justify-center rounded bg-accent text-accent-ink">
              <BookOpen size={17} aria-hidden />
            </span>
            <span className="font-display text-xl font-semibold tracking-tight">{t('appName', { ns: 'common' })}</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <LanguageSwitch compact />
            <ThemeToggle />
          </div>
        </div>

        <div className="mx-auto my-auto w-full max-w-sm rounded-2xl border border-line/70 bg-surface/85 p-6 shadow-sheet backdrop-blur-md sm:p-7">
          <h1 className="font-display text-3xl font-semibold leading-tight text-ink">{t('login.title')}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">{t('login.subtitle')}</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
            {error ? (
              <div role="alert" className="rounded border border-err/40 bg-err/10 px-3 py-2.5 text-sm text-err">
                {error}
              </div>
            ) : null}

            <div>
              <label className="label" htmlFor="login-username">
                {t('login.username')}
              </label>
              <input
                id="login-username"
                className="input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('login.usernamePlaceholder')}
                autoComplete="username"
                autoCapitalize="none"
                maxLength={50}
                required
              />
            </div>

            <div>
              <label className="label" htmlFor="login-password">
                {t('login.password')}
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input pr-11"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('login.passwordPlaceholder')}
                  autoComplete="current-password"
                  maxLength={128}
                  required
                />
                <button
                  type="button"
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-ink"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                  title={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                >
                  {showPassword ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
                </button>
              </div>
            </div>

            <div>
              <label className="flex items-start gap-2.5 text-sm text-ink">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-accent"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                />
                <span>{t('login.rememberMe')}</span>
              </label>
              <p className="mt-1 pl-6 text-xs text-muted">{t('login.rememberHint')}</p>
            </div>

            <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : null}
              {submitting ? t('login.submitting') : t('login.submit')}
            </button>
          </form>

          <Link to="/books" className="btn btn-secondary mt-3 w-full">
            <LibraryBig size={16} aria-hidden />
            {t('login.browseAsGuest')}
          </Link>

          <div className="mt-6 flex items-start gap-2 rounded border border-line bg-surface px-3.5 py-3 text-xs leading-relaxed text-muted">
            <LockKeyhole size={15} aria-hidden className="mt-0.5 shrink-0" />
            <span>{t('forgotHint', { ns: 'profile' })}</span>
          </div>
        </div>
      </main>
    </div>
  );
}
