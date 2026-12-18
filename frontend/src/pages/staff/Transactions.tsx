import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Check, PackageCheck, Undo2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateOnly, formatDateTime, formatPrice } from '../../lib/format';
import type { BorrowTransaction, Paged } from '../../lib/types';
import { BookCover } from '../../components/BookCover';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PageHeader,
  PaginationBar,
  SkeletonList,
  StatusBadge,
  errorMessageFor,
} from '../../components/ui';
import { useToast } from '../../components/Toast';

type QueueTab = 'PENDING' | 'APPROVED' | 'BORROWED' | 'RETURN_PENDING';
const TABS: QueueTab[] = ['PENDING', 'APPROVED', 'BORROWED', 'RETURN_PENDING'];

export default function StaffTransactionsPage() {
  const { t, i18n } = useTranslation(['staff', 'common']);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<QueueTab>('PENDING');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [rejectTarget, setRejectTarget] = useState<BorrowTransaction | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [handoverTarget, setHandoverTarget] = useState<BorrowTransaction | null>(null);
  const [returnTarget, setReturnTarget] = useState<BorrowTransaction | null>(null);
  const lang = i18n.language;

  const query = useQuery({
    queryKey: ['staff', 'transactions', tab, page],
    queryFn: () => api<Paged<BorrowTransaction>>(`/staff/transactions?status=${tab}&page=${page}&pageSize=10`),
    refetchInterval: 15_000,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['staff'] });
    void queryClient.invalidateQueries({ queryKey: ['transactions'] });
    void queryClient.invalidateQueries({ queryKey: ['books'] });
  };

  const approveMutation = useMutation({
    mutationFn: (id: number) => api<BorrowTransaction>(`/staff/transactions/${id}/approve`, { method: 'POST' }),
    onSuccess: () => {
      toast.success(t('transactions.approvedDone'));
      invalidate();
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ id, reason }: { id: number; reason: string }) =>
      api<BorrowTransaction>(`/staff/transactions/${id}/reject`, { method: 'POST', body: { reason } }),
    onSuccess: () => {
      toast.success(t('transactions.rejectedDone'));
      setRejectTarget(null);
      setRejectReason('');
      setRejectError('');
      invalidate();
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const handoverMutation = useMutation({
    mutationFn: (id: number) => api<BorrowTransaction>(`/staff/transactions/${id}/confirm-borrow`, { method: 'POST' }),
    onSuccess: () => {
      toast.success(t('transactions.handedOverDone'));
      setHandoverTarget(null);
      invalidate();
    },
    onError: (error) => {
      toast.error(errorMessageFor(error, t));
      setHandoverTarget(null);
    },
  });

  const returnMutation = useMutation({
    mutationFn: (id: number) => api<BorrowTransaction>(`/staff/transactions/${id}/confirm-return`, { method: 'POST' }),
    onSuccess: () => {
      toast.success(t('transactions.returnConfirmedDone'));
      setReturnTarget(null);
      invalidate();
    },
    onError: (error) => {
      toast.error(errorMessageFor(error, t));
      setReturnTarget(null);
    },
  });

  const submitReject = () => {
    if (!rejectTarget) return;
    if (!rejectReason.trim()) {
      setRejectError(t('transactions.rejectRequired'));
      return;
    }
    rejectMutation.mutate({ id: rejectTarget.id, reason: rejectReason.trim() });
  };

  const tabLabel: Record<QueueTab, string> = {
    PENDING: t('transactions.tabPending'),
    APPROVED: t('transactions.tabApproved'),
    BORROWED: t('transactions.tabBorrowed'),
    RETURN_PENDING: t('transactions.tabReturnPending'),
  };

  return (
    <div>
      <PageHeader title={t('transactions.title')} subtitle={t('transactions.subtitle')} />

      <div className="mb-5 flex gap-2 overflow-x-auto pb-1 no-scrollbar" role="tablist" aria-label={t('transactions.title')}>
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`chip ${tab === key ? 'chip-active' : ''}`}
            onClick={() => {
              setTab(key);
              setPage(1);
              setExpandedId(null);
            }}
          >
            {tabLabel[key]}
          </button>
        ))}
      </div>

      {query.isPending ? (
        <SkeletonList rows={3} />
      ) : query.isError ? (
        <ErrorState message={errorMessageFor(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (query.data?.items.length ?? 0) === 0 ? (
        <EmptyState title={t('transactions.emptyTitle')} text={t('transactions.emptyText')} />
      ) : (
        <>
          <div className="space-y-4">
            {query.data?.items.map((txn) => {
              const expanded = expandedId === txn.id;
              const addressParts = [txn.borrower.subdistrict, txn.borrower.district, txn.borrower.province, txn.borrower.postalCode].filter(Boolean);
              return (
                <article key={txn.id} className="card p-4 sm:p-5">
                  <div className="flex gap-4">
                    <Link to={`/books/${txn.book.id}`} className="hidden w-16 shrink-0 sm:block">
                      <BookCover book={{ title: txn.book.title, author: txn.book.author, coverUrl: txn.book.coverUrl }} />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <span className="font-mono text-xs text-muted">{txn.transactionCode}</span>
                        <StatusBadge status={txn.status} />
                      </div>

                      <div className="mt-2 flex gap-3">
                        <Link to={`/books/${txn.book.id}`} className="w-12 shrink-0 sm:hidden">
                          <BookCover book={{ title: txn.book.title, author: txn.book.author, coverUrl: txn.book.coverUrl }} />
                        </Link>
                        <div className="min-w-0">
                          <Link to={`/books/${txn.book.id}`} className="font-display text-lg font-semibold leading-snug hover:text-accent">
                            {txn.book.title}
                          </Link>
                          <p className="mt-1 text-sm">
                            <span className="text-muted">{t('transactions.borrower')}: </span>
                            <span className="font-medium">{txn.borrower.fullName || txn.borrower.displayName}</span>
                            <span className="text-muted"> ({txn.borrower.username})</span>
                          </p>
                          <p className="text-sm">
                            <span className="text-muted">{t('transactions.phone')}: </span>
                            {txn.borrower.phone || '—'}
                          </p>
                        </div>
                      </div>

                      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
                        <div>
                          <dt className="text-muted">{t('transactions.borrowDate')}</dt>
                          <dd className="font-medium">{formatDateOnly(txn.borrowDate, lang)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted">{t('transactions.dueDate')}</dt>
                          <dd className="font-medium">{formatDateOnly(txn.dueDate, lang)}</dd>
                        </div>
                        <div>
                          <dt className="text-muted">{t('transactions.requestedAt')}</dt>
                          <dd>{formatDateTime(txn.requestedAt, lang)}</dd>
                        </div>
                        {txn.returnRequestedAt ? (
                          <div>
                            <dt className="text-muted">{t('transactions.returnRequestedAt')}</dt>
                            <dd>{formatDateTime(txn.returnRequestedAt, lang)}</dd>
                          </div>
                        ) : null}
                      </dl>

                      {txn.status === 'BORROWED' && txn.currentLateFee > 0 ? (
                        <p className="mt-3 text-xs font-medium text-err">
                          {t('transactions.feePreview')}: {formatPrice(txn.currentLateFee, lang)}
                        </p>
                      ) : null}

                      {txn.status === 'RETURN_PENDING' && txn.currentLateFee > 0 ? (
                        <p className="mt-3 text-xs font-medium text-err">
                          {t('transactions.feePreview')}: {formatPrice(txn.currentLateFee, lang)}
                        </p>
                      ) : null}

                      {expanded ? (
                        <div className="mt-4 space-y-1.5 rounded border border-line bg-surface-2/50 px-3 py-3 text-xs">
                          <p>
                            <span className="text-muted">{t('transactions.address')}: </span>
                            {addressParts.length > 0 ? addressParts.join(', ') : t('transactions.noAddress')}
                          </p>
                          <p>
                            <span className="text-muted">{t('transactions.submittedBy')}: </span>
                            {txn.borrower.displayName} ({txn.borrower.username})
                          </p>
                          <p>
                            <span className="text-muted">{t('transactions.snapshotPrice')}: </span>
                            {formatPrice(txn.bookPriceSnapshot, lang)}
                          </p>
                          {txn.operators.approvedBy ? (
                            <p>
                              <span className="text-muted">{t('transactions.operator')}: </span>
                              {txn.operators.approvedBy}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        {txn.status === 'PENDING' ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => approveMutation.mutate(txn.id)}
                              disabled={approveMutation.isPending}
                            >
                              <Check size={15} aria-hidden />
                              {t('transactions.approve')}
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setRejectTarget(txn);
                                setRejectReason('');
                                setRejectError('');
                              }}
                            >
                              <X size={15} aria-hidden />
                              {t('transactions.reject')}
                            </button>
                          </>
                        ) : null}
                        {txn.status === 'APPROVED' ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setHandoverTarget(txn)}>
                            <PackageCheck size={15} aria-hidden />
                            {t('transactions.confirmHandover')}
                          </button>
                        ) : null}
                        {txn.status === 'BORROWED' ? (
                          <span className="text-xs text-muted">{t('transactions.waitingReturnRequest')}</span>
                        ) : null}
                        {txn.status === 'RETURN_PENDING' ? (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setReturnTarget(txn)}>
                            <Undo2 size={15} aria-hidden />
                            {t('transactions.confirmReturn')}
                          </button>
                        ) : null}
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExpandedId(expanded ? null : txn.id)}>
                          {expanded ? t('transactions.hideDetail') : t('transactions.detail')}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {query.data ? <PaginationBar pagination={query.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}

      {/* Reject dialog */}
      <Modal
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        title={t('transactions.rejectTitle')}
        size="sm"
        dismissable={!rejectMutation.isPending}
      >
        <p className="text-sm text-muted">{t('transactions.rejectText')}</p>
        <div className="mt-4">
          <Field label={t('transactions.rejectReason')} htmlFor="reject-reason" error={rejectError}>
            <textarea
              id="reject-reason"
              className="textarea"
              value={rejectReason}
              onChange={(event) => {
                setRejectReason(event.target.value);
                setRejectError('');
              }}
              placeholder={t('transactions.rejectReasonPlaceholder')}
              maxLength={500}
            />
          </Field>
        </div>
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" className="btn btn-secondary" onClick={() => setRejectTarget(null)} disabled={rejectMutation.isPending}>
            {t('actions.cancel', { ns: 'common' })}
          </button>
          <button type="button" className="btn btn-danger" onClick={submitReject} disabled={rejectMutation.isPending}>
            {t('transactions.rejectSubmit')}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={handoverTarget !== null}
        title={t('transactions.confirmHandoverTitle')}
        confirmLabel={t('transactions.confirmHandover')}
        onCancel={() => setHandoverTarget(null)}
        onConfirm={() => {
          if (handoverTarget) handoverMutation.mutate(handoverTarget.id);
        }}
        loading={handoverMutation.isPending}
      >
        {handoverTarget ? (
          <>
            <p className="font-medium">{handoverTarget.book.title}</p>
            <p className="text-muted">{handoverTarget.transactionCode}</p>
            <p>{t('transactions.confirmHandoverText')}</p>
          </>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={returnTarget !== null}
        title={t('transactions.confirmReturnTitle')}
        confirmLabel={t('transactions.confirmReturn')}
        onCancel={() => setReturnTarget(null)}
        onConfirm={() => {
          if (returnTarget) returnMutation.mutate(returnTarget.id);
        }}
        loading={returnMutation.isPending}
      >
        {returnTarget ? (
          <>
            <p className="font-medium">{returnTarget.book.title}</p>
            <p className="text-muted">{returnTarget.transactionCode}</p>
            <p>{t('transactions.confirmReturnText')}</p>
            <dl className="space-y-1 rounded border border-line bg-surface-2/50 px-3 py-2.5 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('transactions.returnRequestedAt')}</dt>
                <dd>{formatDateTime(returnTarget.returnRequestedAt, lang)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('transactions.dueDate')}</dt>
                <dd>{formatDateOnly(returnTarget.dueDate, lang)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">{t('transactions.feePreview')}</dt>
                <dd className={returnTarget.currentLateFee > 0 ? 'font-medium text-err' : ''}>
                  {formatPrice(returnTarget.currentLateFee, lang)}
                </dd>
              </div>
            </dl>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
