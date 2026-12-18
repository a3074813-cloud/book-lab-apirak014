import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Check, Copy, KeyRound, Pencil, Search, UserPlus } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import type { AdminUser, Paged, Role } from '../../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PageHeader,
  PaginationBar,
  SkeletonList,
  Spinner,
  errorMessageFor,
} from '../../components/ui';
import { useToast } from '../../components/Toast';

interface UserForm {
  username: string;
  displayName: string;
  fullName: string;
  email: string;
  role: Role;
  status: 'ACTIVE' | 'DISABLED';
  password: string;
}

const EMPTY_USER_FORM: UserForm = {
  username: '',
  displayName: '',
  fullName: '',
  email: '',
  role: 'USER',
  status: 'ACTIVE',
  password: '',
};

const ROLES: Role[] = ['USER', 'STAFF', 'ADMIN'];

export default function AdminUsersPage() {
  const { t, i18n } = useTranslation(['admin', 'common']);
  const { user: currentUser, refresh } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [form, setForm] = useState<UserForm>(EMPTY_USER_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null);
  const [resetResult, setResetResult] = useState<{ username: string; temporaryPassword: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const usersQuery = useQuery({
    queryKey: ['admin', 'users', { search, roleFilter, statusFilter, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: '15' });
      if (search) params.set('search', search);
      if (roleFilter) params.set('role', roleFilter);
      if (statusFilter) params.set('status', statusFilter);
      return api<Paged<AdminUser>>(`/admin/users?${params.toString()}`);
    },
  });

  const invalidateUsers = () => void queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });

  const setField = <K extends keyof UserForm>(key: K, value: UserForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormErrors((current) => ({ ...current, [key]: '' }));
  };

  const openCreate = () => {
    setEditingUser(null);
    setForm(EMPTY_USER_FORM);
    setFormErrors({});
    setFormOpen(true);
  };

  const openEdit = (user: AdminUser) => {
    setEditingUser(user);
    setForm({
      username: user.username,
      displayName: user.displayName,
      fullName: user.fullName ?? '',
      email: user.email ?? '',
      role: user.role,
      status: user.status,
      password: '',
    });
    setFormErrors({});
    setFormOpen(true);
  };

  const createMutation = useMutation({
    mutationFn: () =>
      api<AdminUser>('/admin/users', {
        method: 'POST',
        body: {
          username: form.username.trim(),
          password: form.password,
          displayName: form.displayName.trim(),
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          role: form.role,
        },
      }),
    onSuccess: () => {
      toast.success(t('users.created'));
      invalidateUsers();
      setFormOpen(false);
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editingUser) throw new Error('no target');
      const payload: Record<string, unknown> = {
        displayName: form.displayName.trim(),
        fullName: form.fullName.trim(),
        email: form.email.trim(),
      };
      if (editingUser.id !== currentUser?.id) {
        payload.role = form.role;
        payload.status = form.status;
      }
      return api<AdminUser>(`/admin/users/${editingUser.id}`, { method: 'PATCH', body: payload });
    },
    onSuccess: () => {
      toast.success(t('users.updated'));
      invalidateUsers();
      setFormOpen(false);
      if (editingUser?.id === currentUser?.id) void refresh();
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const resetMutation = useMutation({
    mutationFn: (id: number) =>
      api<{ userId: number; username: string; temporaryPassword: string }>(`/admin/users/${id}/reset-password`, { method: 'POST' }),
    onSuccess: (result) => {
      setResetTarget(null);
      setCopied(false);
      setResetResult({ username: result.username, temporaryPassword: result.temporaryPassword });
      invalidateUsers();
    },
    onError: (error) => {
      toast.error(errorMessageFor(error, t));
      setResetTarget(null);
    },
  });

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!editingUser) {
      if (!/^[a-zA-Z0-9._-]{3,30}$/.test(form.username.trim())) next.username = t('errors.VALIDATION_ERROR', { ns: 'common' });
      if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
        next.password = t('users.form.passwordHint');
      }
    }
    if (!form.displayName.trim()) next.displayName = t('errors.VALIDATION_ERROR', { ns: 'common' });
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = t('errors.VALIDATION_ERROR', { ns: 'common' });
    setFormErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    if (editingUser) updateMutation.mutate();
    else createMutation.mutate();
  };

  const copyPassword = async () => {
    if (!resetResult) return;
    try {
      await navigator.clipboard.writeText(resetResult.temporaryPassword);
      setCopied(true);
    } catch {
      toast.error(t('errors.HTTP_ERROR', { ns: 'common' }));
    }
  };

  const lang = i18n.language;
  const roleTone = (role: Role) =>
    role === 'ADMIN' ? 'border-accent/40 bg-accent/10 text-accent' : role === 'STAFF' ? 'border-info/40 bg-info/10 text-info' : 'border-line bg-surface-2 text-muted';

  return (
    <div>
      <PageHeader
        title={t('users.title')}
        subtitle={t('users.subtitle')}
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <UserPlus size={16} aria-hidden />
            {t('users.addUser')}
          </button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_170px_170px]">
        <div className="relative">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="admin-user-search" className="sr-only">
            {t('users.searchPlaceholder')}
          </label>
          <input
            id="admin-user-search"
            type="search"
            className="input pl-10"
            placeholder={t('users.searchPlaceholder')}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            maxLength={100}
          />
        </div>
        <select
          className="input"
          value={roleFilter}
          onChange={(event) => {
            setRoleFilter(event.target.value);
            setPage(1);
          }}
          aria-label={t('users.roleAll')}
        >
          <option value="">{t('users.roleAll')}</option>
          {ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`roles.${role}`, { ns: 'common' })}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value);
            setPage(1);
          }}
          aria-label={t('users.statusAll')}
        >
          <option value="">{t('users.statusAll')}</option>
          <option value="ACTIVE">{t('accountStatus.ACTIVE', { ns: 'common' })}</option>
          <option value="DISABLED">{t('accountStatus.DISABLED', { ns: 'common' })}</option>
        </select>
      </div>

      {usersQuery.isPending ? (
        <SkeletonList rows={5} />
      ) : usersQuery.isError ? (
        <ErrorState message={errorMessageFor(usersQuery.error, t)} onRetry={() => void usersQuery.refetch()} />
      ) : (usersQuery.data?.items.length ?? 0) === 0 ? (
        <EmptyState title={t('users.emptyTitle')} text={t('users.emptyText')} />
      ) : (
        <>
          {/* Desktop table */}
          <div className="table-wrap hidden lg:block">
            <table className="table-base min-w-[940px]">
              <thead>
                <tr>
                  <th>{t('users.colUsername')}</th>
                  <th>{t('users.colDisplayName')}</th>
                  <th>{t('users.colFullName')}</th>
                  <th>{t('users.colRole')}</th>
                  <th>{t('users.colEmail')}</th>
                  <th>{t('users.colStatus')}</th>
                  <th>{t('users.colCreated')}</th>
                  <th>{t('users.colLastLogin')}</th>
                  <th>{t('users.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {usersQuery.data?.items.map((user) => {
                  const isSelf = user.id === currentUser?.id;
                  return (
                    <tr key={user.id}>
                      <td className="whitespace-nowrap font-mono text-xs">{user.username}</td>
                      <td className="font-medium">{user.displayName}</td>
                      <td>{user.fullName || '—'}</td>
                      <td>
                        <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${roleTone(user.role)}`}>
                          {t(`roles.${user.role}`, { ns: 'common' })}
                        </span>
                      </td>
                      <td className="text-xs">{user.email || '—'}</td>
                      <td>
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            user.status === 'ACTIVE' ? 'border-ok/40 bg-ok/10 text-ok' : 'border-err/40 bg-err/10 text-err'
                          }`}
                        >
                          {t(`accountStatus.${user.status}`, { ns: 'common' })}
                        </span>
                      </td>
                      <td className="whitespace-nowrap text-xs">{formatDateTime(user.createdAt, lang)}</td>
                      <td className="whitespace-nowrap text-xs">{user.lastLoginAt ? formatDateTime(user.lastLoginAt, lang) : t('users.never')}</td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(user)}>
                            <Pencil size={13} aria-hidden />
                            {t('users.edit')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setResetTarget(user)}
                            disabled={isSelf}
                            title={isSelf ? t('users.resetPasswordSelfHint') : undefined}
                          >
                            <KeyRound size={13} aria-hidden />
                            {t('users.resetPassword')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 lg:hidden">
            {usersQuery.data?.items.map((user) => {
              const isSelf = user.id === currentUser?.id;
              return (
                <article key={user.id} className="card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-display font-semibold leading-snug">{user.displayName}</p>
                      <p className="font-mono text-xs text-muted">{user.username}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${roleTone(user.role)}`}>
                        {t(`roles.${user.role}`, { ns: 'common' })}
                      </span>
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          user.status === 'ACTIVE' ? 'border-ok/40 bg-ok/10 text-ok' : 'border-err/40 bg-err/10 text-err'
                        }`}
                      >
                        {t(`accountStatus.${user.status}`, { ns: 'common' })}
                      </span>
                    </div>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                    <div>
                      <dt className="text-muted">{t('users.colFullName')}</dt>
                      <dd>{user.fullName || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t('users.colEmail')}</dt>
                      <dd className="break-all">{user.email || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t('users.colCreated')}</dt>
                      <dd>{formatDateTime(user.createdAt, lang)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t('users.colLastLogin')}</dt>
                      <dd>{user.lastLoginAt ? formatDateTime(user.lastLoginAt, lang) : t('users.never')}</dd>
                    </div>
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(user)}>
                      <Pencil size={13} aria-hidden />
                      {t('users.edit')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setResetTarget(user)}
                      disabled={isSelf}
                      title={isSelf ? t('users.resetPasswordSelfHint') : undefined}
                    >
                      <KeyRound size={13} aria-hidden />
                      {t('users.resetPassword')}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {usersQuery.data ? <PaginationBar pagination={usersQuery.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}

      {/* Create / edit user modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingUser ? t('users.editUser') : t('users.addUser')}
        size="md"
        dismissable={!createMutation.isPending && !updateMutation.isPending}
      >
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {!editingUser ? (
            <>
              <Field label={t('users.form.username')} htmlFor="user-username" error={formErrors.username}>
                <input id="user-username" className="input" value={form.username} onChange={(e) => setField('username', e.target.value)} autoCapitalize="none" maxLength={30} autoComplete="off" />
              </Field>
              <Field label={t('users.form.password')} htmlFor="user-password" error={formErrors.password} hint={t('users.form.passwordHint')}>
                <input id="user-password" type="text" className="input font-mono" value={form.password} onChange={(e) => setField('password', e.target.value)} maxLength={128} autoComplete="new-password" />
              </Field>
            </>
          ) : (
            <div>
              <p className="kicker">{t('users.colUsername')}</p>
              <p className="mt-1 font-mono text-sm">{editingUser.username}</p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('users.form.displayName')} htmlFor="user-display" error={formErrors.displayName}>
              <input id="user-display" className="input" value={form.displayName} onChange={(e) => setField('displayName', e.target.value)} maxLength={100} />
            </Field>
            <Field label={t('users.form.fullName')} htmlFor="user-fullname">
              <input id="user-fullname" className="input" value={form.fullName} onChange={(e) => setField('fullName', e.target.value)} maxLength={150} />
            </Field>
            <Field label={t('users.form.email')} htmlFor="user-email" error={formErrors.email}>
              <input id="user-email" type="email" className="input" value={form.email} onChange={(e) => setField('email', e.target.value)} maxLength={255} />
            </Field>
            <Field label={t('users.form.role')} htmlFor="user-role">
              <select
                id="user-role"
                className="input"
                value={form.role}
                onChange={(e) => setField('role', e.target.value as Role)}
                disabled={editingUser?.id === currentUser?.id}
              >
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {t(`roles.${role}`, { ns: 'common' })}
                  </option>
                ))}
              </select>
            </Field>
            {editingUser ? (
              <Field label={t('users.colStatus')} htmlFor="user-status">
                <select
                  id="user-status"
                  className="input"
                  value={form.status}
                  onChange={(e) => setField('status', e.target.value as 'ACTIVE' | 'DISABLED')}
                  disabled={editingUser.id === currentUser?.id}
                >
                  <option value="ACTIVE">{t('accountStatus.ACTIVE', { ns: 'common' })}</option>
                  <option value="DISABLED">{t('accountStatus.DISABLED', { ns: 'common' })}</option>
                </select>
              </Field>
            ) : null}
          </div>
          {editingUser?.id === currentUser?.id ? (
            <p className="text-xs text-muted">{t('errors.CANNOT_MODIFY_SELF', { ns: 'common' })}</p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setFormOpen(false)} disabled={createMutation.isPending || updateMutation.isPending}>
              {t('actions.cancel', { ns: 'common' })}
            </button>
            <button type="submit" className="btn btn-primary" disabled={createMutation.isPending || updateMutation.isPending}>
              {createMutation.isPending || updateMutation.isPending ? <Spinner className="h-4 w-4" /> : null}
              {createMutation.isPending || updateMutation.isPending ? t('actions.saving', { ns: 'common' }) : t('actions.save', { ns: 'common' })}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset password confirm */}
      <ConfirmDialog
        open={resetTarget !== null}
        title={t('users.resetTitle')}
        confirmLabel={resetMutation.isPending ? t('users.resetting') : t('users.resetSubmit')}
        onCancel={() => setResetTarget(null)}
        onConfirm={() => {
          if (resetTarget) resetMutation.mutate(resetTarget.id);
        }}
        loading={resetMutation.isPending}
        danger
      >
        {resetTarget ? (
          <>
            <p className="font-medium">
              {resetTarget.displayName} <span className="font-mono text-xs text-muted">({resetTarget.username})</span>
            </p>
            <p>{t('users.resetText')}</p>
          </>
        ) : null}
      </ConfirmDialog>

      {/* Temporary password result (shown once) */}
      <Modal
        open={resetResult !== null}
        onClose={() => {
          setResetResult(null);
          setCopied(false);
        }}
        title={t('users.resetDoneTitle')}
      >
        {resetResult ? (
          <div className="space-y-4">
            <p className="text-sm text-muted">{t('users.resetDoneText')}</p>
            <div>
              <p className="label">{t('users.form.username')}</p>
              <p className="font-mono text-sm">{resetResult.username}</p>
            </div>
            <div>
              <p className="label">{t('users.temporaryPassword')}</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <code className="flex-1 select-all break-all rounded border border-line bg-surface-2 px-3 py-2.5 font-mono text-base text-ink">
                  {resetResult.temporaryPassword}
                </code>
                <button type="button" className="btn btn-secondary shrink-0" onClick={() => void copyPassword()}>
                  {copied ? <Check size={16} aria-hidden className="text-ok" /> : <Copy size={16} aria-hidden />}
                  {copied ? t('users.copied') : t('users.copyPassword')}
                </button>
              </div>
            </div>
            <p className="text-xs text-warn">{t('users.shownOnce')}</p>
            <div className="flex justify-end">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setResetResult(null);
                  setCopied(false);
                }}
              >
                {t('actions.close', { ns: 'common' })}
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
