import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, X } from 'lucide-react';
import { ApiError } from '../lib/api';
import type { Availability, Pagination, TransactionStatus } from '../lib/types';

export function errorMessageFor(error: unknown, t: (key: string, options?: Record<string, unknown>) => string): string {
  if (error instanceof ApiError) {
    if (error.code === 'VALIDATION_ERROR' && Array.isArray(error.details) && error.details.length > 0) {
      return t('errors.VALIDATION_ERROR', { ns: 'common' });
    }
    const translated = t(`errors.${error.code}`, { ns: 'common', defaultValue: '' });
    return translated || error.message;
  }
  return t('errors.HTTP_ERROR', { ns: 'common' });
}

export function Spinner({ className = 'h-5 w-5' }: { className?: string }) {
  return <Loader2 className={`${className} animate-spin`} aria-hidden />;
}

export function PageLoading() {
  const { t } = useTranslation('common');
  return (
    <div className="flex min-h-[40vh] items-center justify-center gap-3 text-sm text-muted" role="status">
      <Spinner />
      {t('states.loading')}
    </div>
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-hidden>
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="card flex items-center gap-4 p-4">
          <div className="skeleton h-20 w-14" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-1/3" />
            <div className="skeleton h-3 w-1/2" />
            <div className="skeleton h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonCards({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" aria-hidden>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="space-y-2">
          <div className="skeleton aspect-[2/3] w-full" />
          <div className="skeleton h-4 w-3/4" />
          <div className="skeleton h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation('common');
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center" role="alert">
      <AlertTriangle size={28} className="text-err" aria-hidden />
      <div>
        <p className="font-display text-lg font-semibold">{t('states.errorTitle')}</p>
        <p className="mt-1 text-sm text-muted">{message}</p>
      </div>
      {onRetry ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          {t('actions.retry')}
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({
  title,
  text,
  action,
  icon,
}: {
  title: string;
  text?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-surface-2 text-muted">
        {icon ?? <Inbox size={20} aria-hidden />}
      </div>
      <div>
        <p className="font-display text-lg font-semibold">{title}</p>
        {text ? <p className="mx-auto mt-1 max-w-md text-sm text-muted">{text}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label className="label" htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint && !error ? <p className="hint mt-1">{hint}</p> : null}
      {error ? <p className="field-error">{error}</p> : null}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  size = 'md',
  dismissable = true,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  dismissable?: boolean;
}) {
  useEffect(() => {
    if (!open || !dismissable) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, dismissable]);

  if (!open) return null;
  const width = size === 'sm' ? 'max-w-sm' : size === 'lg' ? 'max-w-3xl' : 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (dismissable && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`card flex max-h-[92vh] w-full ${width} flex-col overflow-hidden rounded-b-none shadow-sheet sm:rounded-b-lg`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
          {dismissable ? (
            <button type="button" className="btn-icon" onClick={onClose} aria-label="Close dialog">
              <X size={18} aria-hidden />
            </button>
          ) : null}
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  loading = false,
  danger = false,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
  danger?: boolean;
}) {
  const { t } = useTranslation('common');
  return (
    <Modal open={open} onClose={onCancel} title={title} size="sm" dismissable={!loading}>
      <div className="space-y-4 text-sm leading-relaxed text-ink">{children}</div>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={loading}>
          {cancelLabel ?? t('actions.cancel')}
        </button>
        <button
          type="button"
          className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
          onClick={onConfirm}
          disabled={loading}
        >
          {loading ? <Spinner className="h-4 w-4" /> : null}
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function PaginationBar({
  pagination,
  onPageChange,
}: {
  pagination: Pagination;
  onPageChange: (page: number) => void;
}) {
  const { t } = useTranslation('common');
  if (pagination.totalPages <= 1) return null;
  return (
    <nav className="mt-6 flex items-center justify-between gap-3" aria-label="Pagination">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => onPageChange(pagination.page - 1)}
        disabled={pagination.page <= 1}
      >
        <ChevronLeft size={16} aria-hidden />
        {t('pagination.previous')}
      </button>
      <span className="text-xs text-muted">
        {t('pagination.pageOf', { page: pagination.page, totalPages: pagination.totalPages })}
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => onPageChange(pagination.page + 1)}
        disabled={pagination.page >= pagination.totalPages}
      >
        {t('pagination.next')}
        <ChevronRight size={16} aria-hidden />
      </button>
    </nav>
  );
}

const TXN_TONES: Record<TransactionStatus, string> = {
  PENDING: 'border-warn/40 bg-warn/10 text-warn',
  APPROVED: 'border-info/40 bg-info/10 text-info',
  BORROWED: 'border-accent/40 bg-accent/10 text-accent',
  RETURN_PENDING: 'border-warn/40 bg-warn/10 text-warn',
  RETURNED: 'border-ok/40 bg-ok/10 text-ok',
  REJECTED: 'border-err/40 bg-err/10 text-err',
};

export function StatusBadge({ status }: { status: TransactionStatus }) {
  const { t } = useTranslation('common');
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${TXN_TONES[status]}`}
    >
      {t(`txnStatus.${status}`)}
    </span>
  );
}

const AVAILABILITY_TONES: Record<Availability, string> = {
  AVAILABLE: 'border-ok/40 bg-ok/10 text-ok',
  RESERVED: 'border-warn/40 bg-warn/10 text-warn',
  BORROWED: 'border-accent/40 bg-accent/10 text-accent',
  UNAVAILABLE: 'border-line bg-surface-2 text-muted',
};

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  const { t } = useTranslation('common');
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${AVAILABILITY_TONES[availability]}`}
    >
      {t(`availability.${availability}`)}
    </span>
  );
}
