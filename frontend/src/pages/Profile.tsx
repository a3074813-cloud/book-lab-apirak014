import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Camera, LogOut } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime } from '../lib/format';
import type { Profile } from '../lib/types';
import { ErrorState, Field, PageHeader, SkeletonList, Spinner, errorMessageFor } from '../components/ui';
import { useToast } from '../components/Toast';

interface ProfileForm {
  displayName: string;
  fullName: string;
  phone: string;
  email: string;
  birthDate: string;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
}

const EMPTY_FORM: ProfileForm = {
  displayName: '',
  fullName: '',
  phone: '',
  email: '',
  birthDate: '',
  subdistrict: '',
  district: '',
  province: '',
  postalCode: '',
};

export default function ProfilePage() {
  const { t, i18n } = useTranslation(['profile', 'auth', 'common']);
  const { refresh, logout } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [form, setForm] = useState<ProfileForm>(EMPTY_FORM);
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const lang = i18n.language;

  const profileQuery = useQuery({
    queryKey: ['profile'],
    queryFn: () => api<Profile>('/profile'),
  });

  useEffect(() => {
    if (profileQuery.data && !loaded) {
      const p = profileQuery.data;
      setForm({
        displayName: p.displayName,
        fullName: p.fullName ?? '',
        phone: p.phone ?? '',
        email: p.email ?? '',
        birthDate: p.birthDate ?? '',
        subdistrict: p.address.subdistrict ?? '',
        district: p.address.district ?? '',
        province: p.address.province ?? '',
        postalCode: p.address.postalCode ?? '',
      });
      setLoaded(true);
    }
  }, [profileQuery.data, loaded]);

  const setField = (key: keyof ProfileForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: '' }));
  };

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api<Profile>('/profile', { method: 'PUT', body: payload }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['profile'], updated);
      toast.success(t('saved'));
      void refresh();
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const avatarMutation = useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append('avatar', file);
      return api<Profile>('/profile/avatar', { method: 'POST', formData });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['profile'], updated);
      toast.success(t('photoUpdated'));
      void refresh();
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
    onSettled: () => {
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () => api<void>('/auth/change-password', { method: 'POST', body: { currentPassword: pw.current, newPassword: pw.next } }),
    onSuccess: () => {
      setPw({ current: '', next: '', confirm: '' });
      setPwErrors({});
      toast.success(t('changed'));
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const onSaveProfile = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!form.displayName.trim()) next.displayName = t('errors.VALIDATION_ERROR', { ns: 'common' });
    if (form.phone.trim() && !/^[0-9+\-\s()]{6,20}$/.test(form.phone.trim())) next.phone = t('errors.VALIDATION_ERROR', { ns: 'common' });
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = t('errors.VALIDATION_ERROR', { ns: 'common' });
    if (form.postalCode.trim() && !/^\d{5}$/.test(form.postalCode.trim())) next.postalCode = t('errors.VALIDATION_ERROR', { ns: 'common' });
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    saveMutation.mutate({
      displayName: form.displayName.trim(),
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      birthDate: form.birthDate || null,
      address: {
        subdistrict: form.subdistrict.trim(),
        district: form.district.trim(),
        province: form.province.trim(),
        postalCode: form.postalCode.trim(),
      },
    });
  };

  const onChangePassword = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!pw.current) next.current = t('errors.INVALID_CURRENT_PASSWORD', { ns: 'common' });
    if (pw.next.length < 8) next.next = t('changePassword.tooShort', { ns: 'auth' });
    else if (!/[A-Za-z]/.test(pw.next) || !/\d/.test(pw.next)) next.next = t('changePassword.needsLetterNumber', { ns: 'auth' });
    if (pw.confirm !== pw.next) next.confirm = t('changePassword.mismatch', { ns: 'auth' });
    setPwErrors(next);
    if (Object.keys(next).length > 0) return;
    passwordMutation.mutate();
  };

  if (profileQuery.isPending || !loaded) {
    return (
      <div>
        <PageHeader title={t('title')} subtitle={t('subtitle')} />
        <SkeletonList rows={4} />
      </div>
    );
  }
  if (profileQuery.isError) {
    return <ErrorState message={errorMessageFor(profileQuery.error, t)} onRetry={() => void profileQuery.refetch()} />;
  }
  const profile = profileQuery.data;

  return (
    <div>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-6">
          {/* Account */}
          <section className="card p-5 sm:p-6">
            <h2 className="font-display text-xl font-semibold">{t('accountSection')}</h2>
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border border-line bg-surface-2">
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt={profile.displayName} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center font-display text-2xl font-semibold text-ink" aria-hidden>
                    {profile.displayName.trim().slice(0, 2).toUpperCase()}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t('avatar')}</p>
                <p className="mt-0.5 text-xs text-muted">{t('avatarHint')}</p>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) avatarMutation.mutate(file);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm mt-2"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={avatarMutation.isPending}
                >
                  {avatarMutation.isPending ? <Spinner className="h-4 w-4" /> : <Camera size={15} aria-hidden />}
                  {avatarMutation.isPending ? t('uploading') : t('changeAvatar')}
                </button>
              </div>
            </div>

            <dl className="mt-5 grid gap-3 border-t border-line pt-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted">{t('username')}</dt>
                <dd className="mt-0.5 font-medium">{profile.username}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t('memberSince')}</dt>
                <dd className="mt-0.5">{formatDateTime(profile.createdAt, lang)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">{t('lastLogin')}</dt>
                <dd className="mt-0.5">{profile.lastLoginAt ? formatDateTime(profile.lastLoginAt, lang) : '—'}</dd>
              </div>
            </dl>
          </section>

          {/* Personal information */}
          <form className="card p-5 sm:p-6" onSubmit={onSaveProfile} noValidate>
            <h2 className="font-display text-xl font-semibold">{t('personalSection')}</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label={t('displayName')} htmlFor="profile-display" error={errors.displayName}>
                <input id="profile-display" className="input" value={form.displayName} onChange={(e) => setField('displayName', e.target.value)} maxLength={100} required />
              </Field>
              <Field label={t('fullName')} htmlFor="profile-fullname">
                <input id="profile-fullname" className="input" value={form.fullName} onChange={(e) => setField('fullName', e.target.value)} maxLength={150} autoComplete="name" />
              </Field>
              <Field label={t('phone')} htmlFor="profile-phone" error={errors.phone}>
                <input id="profile-phone" className="input" value={form.phone} onChange={(e) => setField('phone', e.target.value)} maxLength={20} autoComplete="tel" inputMode="tel" />
              </Field>
              <Field label={t('email')} htmlFor="profile-email" error={errors.email}>
                <input id="profile-email" type="email" className="input" value={form.email} onChange={(e) => setField('email', e.target.value)} maxLength={255} autoComplete="email" />
              </Field>
              <Field label={t('birthDate')} htmlFor="profile-birth">
                <input id="profile-birth" type="date" className="input" value={form.birthDate} onChange={(e) => setField('birthDate', e.target.value)} />
              </Field>
            </div>

            <h3 className="mt-6 border-t border-line pt-5 font-display text-lg font-semibold">{t('addressSection')}</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field label={t('subdistrict')} htmlFor="profile-subdistrict">
                <input id="profile-subdistrict" className="input" value={form.subdistrict} onChange={(e) => setField('subdistrict', e.target.value)} maxLength={100} />
              </Field>
              <Field label={t('district')} htmlFor="profile-district">
                <input id="profile-district" className="input" value={form.district} onChange={(e) => setField('district', e.target.value)} maxLength={100} />
              </Field>
              <Field label={t('province')} htmlFor="profile-province">
                <input id="profile-province" className="input" value={form.province} onChange={(e) => setField('province', e.target.value)} maxLength={100} />
              </Field>
              <Field label={t('postalCode')} htmlFor="profile-postal" error={errors.postalCode}>
                <input id="profile-postal" className="input" value={form.postalCode} onChange={(e) => setField('postalCode', e.target.value.replace(/\D/g, '').slice(0, 5))} inputMode="numeric" maxLength={5} />
              </Field>
            </div>

            <div className="mt-5 flex justify-end">
              <button type="submit" className="btn btn-primary" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? <Spinner className="h-4 w-4" /> : null}
                {saveMutation.isPending ? t('actions.saving', { ns: 'common' }) : t('save')}
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-6">
          {/* Password */}
          <form className="card p-5 sm:p-6" onSubmit={onChangePassword} noValidate>
            <h2 className="font-display text-xl font-semibold">{t('passwordSection')}</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">{t('auth:changePassword.subtitle')}</p>
            <div className="mt-4 space-y-4">
              <Field label={t('currentPassword')} htmlFor="pw-current" error={pwErrors.current}>
                <input id="pw-current" type="password" className="input" value={pw.current} onChange={(e) => setPw((p) => ({ ...p, current: e.target.value }))} autoComplete="current-password" maxLength={128} />
              </Field>
              <Field label={t('newPassword')} htmlFor="pw-new" error={pwErrors.next}>
                <input id="pw-new" type="password" className="input" value={pw.next} onChange={(e) => setPw((p) => ({ ...p, next: e.target.value }))} autoComplete="new-password" maxLength={128} />
              </Field>
              <Field label={t('confirmPassword')} htmlFor="pw-confirm" error={pwErrors.confirm}>
                <input id="pw-confirm" type="password" className="input" value={pw.confirm} onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))} autoComplete="new-password" maxLength={128} />
              </Field>
              <button type="submit" className="btn btn-primary w-full" disabled={passwordMutation.isPending}>
                {passwordMutation.isPending ? <Spinner className="h-4 w-4" /> : null}
                {t('changePassword')}
              </button>
            </div>
            <p className="mt-4 border-t border-line pt-4 text-xs leading-relaxed text-muted">{t('forgotHint')}</p>
          </form>

          <section className="card p-5 sm:p-6">
            <button
              type="button"
              className="btn btn-secondary w-full"
              onClick={() => {
                void logout().then(() => navigate('/login', { replace: true }));
              }}
            >
              <LogOut size={16} aria-hidden />
              {t('logout')}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
