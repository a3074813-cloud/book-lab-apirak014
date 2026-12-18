import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BookOpen, Eye, EyeOff } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { LanguageSwitch, ThemeToggle } from '../components/Controls';
import { Spinner, errorMessageFor } from '../components/ui';
import { useToast } from '../components/Toast';

export default function ChangePasswordPage() {
  const { t } = useTranslation(['auth', 'profile', 'common']);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const forced = Boolean(user?.mustChangePassword);

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!currentPassword) next.current = t('errors.INVALID_CURRENT_PASSWORD', { ns: 'common' });
    if (newPassword.length < 8) next.newPassword = t('changePassword.tooShort');
    else if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) next.newPassword = t('changePassword.needsLetterNumber');
    if (confirmPassword !== newPassword) next.confirm = t('changePassword.mismatch');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || !validate()) return;
    setServerError(null);
    setSubmitting(true);
    try {
      await api<void>('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      toast.success(t('changePassword.success'));
      await refresh();
      await queryClient.invalidateQueries();
      navigate('/', { replace: true });
    } catch (caught) {
      const message = errorMessageFor(caught, t);
      setServerError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const inputType = show ? 'text' : 'password';

  return (
    <div className="flex min-h-screen flex-col px-5 py-6 sm:px-10">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded bg-accent text-accent-ink">
            <BookOpen size={17} aria-hidden />
          </span>
          <span className="font-display text-xl font-semibold tracking-tight">{t('appName', { ns: 'common' })}</span>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitch compact />
          <ThemeToggle />
        </div>
      </div>

      <div className="mx-auto my-auto w-full max-w-md py-10">
        <div className="card p-6 sm:p-8">
          <h1 className="font-display text-2xl font-semibold">{forced ? t('changePassword.forcedTitle') : t('changePassword.title')}</h1>
          <p className="mt-2 text-sm text-muted">{forced ? t('changePassword.forcedText') : t('changePassword.subtitle')}</p>

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            {serverError ? (
              <div role="alert" className="rounded border border-err/40 bg-err/10 px-3 py-2.5 text-sm text-err">
                {serverError}
              </div>
            ) : null}

            <div>
              <label className="label" htmlFor="cp-current">{t('changePassword.currentPassword')}</label>
              <input id="cp-current" type={inputType} className="input" value={currentPassword} onChange={(e) => { setCurrentPassword(e.target.value); setErrors((previous) => ({ ...previous, current: '' })); }} autoComplete="current-password" maxLength={128} />
              {errors.current ? <p className="field-error">{errors.current}</p> : null}
            </div>

            <div>
              <label className="label" htmlFor="cp-new">{t('changePassword.newPassword')}</label>
              <div className="relative">
                <input id="cp-new" type={inputType} className="input pr-11" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" maxLength={128} />
                <button type="button" className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-ink" onClick={() => setShow((v) => !v)} aria-label={show ? t('login.hidePassword') : t('login.showPassword')}>
                  {show ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
                </button>
              </div>
              {errors.newPassword ? <p className="field-error">{errors.newPassword}</p> : <p className="hint mt-1">{t('changePassword.subtitle')}</p>}
            </div>

            <div>
              <label className="label" htmlFor="cp-confirm">{t('changePassword.confirmPassword')}</label>
              <input id="cp-confirm" type={inputType} className="input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" maxLength={128} />
              {errors.confirm ? <p className="field-error">{errors.confirm}</p> : null}
            </div>

            <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : null}
              {submitting ? t('changePassword.submitting') : t('changePassword.submit')}
            </button>
          </form>

          <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-muted">{t('forgotHint', { ns: 'profile' })}</p>
        </div>
      </div>
    </div>
  );
}
