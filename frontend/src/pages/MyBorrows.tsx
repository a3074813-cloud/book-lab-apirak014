import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { RotateCcw } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateOnly, formatDateTime, formatPrice } from '../lib/format';
import type { BorrowTransaction, Paged, TransactionStatus } from '../lib/types';
import { BookCover } from '../components/BookCover';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  PaginationBar,
  SkeletonList,
  StatusBadge,
  errorMessageFor,
} from '../components/ui';
import { useToast } from '../components/Toast';

const ACTIVE_FILTERS: Array<TransactionStatus | ''> = ['', 'PENDING', 'APPROVED', 'BORROWED', 'RETURN_PENDING'];

export default function MyBorrowsPage() {
  const { t, i18n } = useTranslation(['borrowing', 'common']);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<TransactionStatus | ''>('');
  const [page, setPage] = useState(1);
  const [returnTarget, setReturnTarget] = useState<BorrowTransaction | null>(null);
  const lang = i18n.language;

  const query = useQuery({
    queryKey: ['transactions', 'active', status, page],
    queryFn: () =>
      api<Paged<BorrowTransaction>>(
        `/transactions?scope=active&page=${page}&pageSize=8${status ? `&status=${status}` : ''}`,
      ),
    refetchInterval: 15_000,
  });

  const returnMutation = useMutation({
    mutationFn: (id: number) => api<BorrowTransaction>(`/transactions/${id}/return-request`, { method: 'POST' }),
    onSuccess: () => {
      toast.success(t('myBorrows.returnDone'));
      setReturnTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['books'] });
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  return (
    <div>
      <PageHeader
        title={t('myBorrows.title')}
        subtitle={t('myBorrows.subtitle')}
        actions={
          <Link to="/books" className="btn btn-secondary btn-sm">
            {t('myBorrows.browseBooks')}
          </Link>
        }
      />

      <div className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar">
        {ACTIVE_FILTERS.map((key) => (
          <button
            key={key || 'all'}
            type="button"
            className={`chip ${status === key ? 'chip-active' : ''}`}
            onClick={() => {
              setStatus(key);
              setPage(1);
            }}
            aria-pressed={status === key}
          >
            {key ? t(`txnStatus.${key}`, { ns: 'common' }) : t('myBorrows.filterAll')}
          </button>
        ))}
      </div>

      {query.isPending ? (
        <SkeletonList rows={3} />
      ) : query.isError ? (
        <ErrorState message={errorMessageFor(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (query.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title={t('myBorrows.emptyTitle')}
          text={t('myBorrows.emptyText')}
          action={
            <Link to="/books" className="btn btn-primary btn-sm">
              {t('myBorrows.browseBooks')}
            </Link>
          }
        />
      ) : (
        <>
          <div className="space-y-4">
            {query.data?.items.map((txn) => (
              <article key={txn.id} className="card p-4 sm:p-5">
                <div className="flex gap-4">
                  <Link to={`/books/${txn.book.id}`} className="w-16 shrink-0 sm:w-20">
                    <BookCover book={{ title: txn.book.title, author: txn.book.author, coverUrl: txn.book.coverUrl }} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                      <span className="font-mono text-xs text-muted">{txn.transactionCode}</span>
                      <StatusBadge status={txn.status} />
                      {txn.status === 'BORROWED' || txn.status === 'RETURN_PENDING' ? (
                        txn.daysLeft === null ? null : txn.daysLeft < 0 ? (
                          <span className="text-xs font-medium text-err">
                            {t('myBorrows.overdueBy', { days: Math.abs(txn.daysLeft) })}
                          </span>
                        ) : txn.daysLeft === 0 ? (
                          <span className="text-xs font-medium text-warn">{t('myBorrows.dueToday')}</span>
                        ) : (
                          <span className="text-xs font-medium text-muted">{t('myBorrows.daysLeft', { days: txn.daysLeft })}</span>
                        )
                      ) : null}
                    </div>
                    <Link to={`/books/${txn.book.id}`} className="mt-1 block font-display text-lg font-semibold leading-snug hover:text-accent">
                      {txn.book.title}
                    </Link>
                    <p className="text-xs text-muted">{txn.book.author}</p>

                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
                      <div>
                        <dt className="text-muted">{t('history.colBorrow')}</dt>
                        <dd className="font-medium">{formatDateOnly(txn.borrowDate, lang)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted">{t('history.colDue')}</dt>
                        <dd className="font-medium">{formatDateOnly(txn.dueDate, lang)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted">{t('myBorrows.requestedAt')}</dt>
                        <dd>{formatDateTime(txn.requestedAt, lang)}</dd>
                      </div>
                      {txn.returnRequestedAt ? (
                        <div>
                          <dt className="text-muted">{t('myBorrows.returnRequestedAt')}</dt>
                          <dd>{formatDateTime(txn.returnRequestedAt, lang)}</dd>
                        </div>
                      ) : null}
                    </dl>

                    {txn.status === 'PENDING' ? <p className="mt-3 text-xs text-muted">{t('myBorrows.pendingWaitingApproval')}</p> : null}
                    {txn.status === 'APPROVED' ? (
                      <p className="mt-3 rounded border border-info/30 bg-info/5 px-3 py-2 text-xs text-info">
                        {t('myBorrows.approvedWaitingHandover')}
                      </p>
                    ) : null}
                    {txn.status === 'RETURN_PENDING' ? (
                      <p className="mt-3 rounded border border-warn/30 bg-warn/5 px-3 py-2 text-xs text-warn">
                        {t('myBorrows.waitingStaff')}
                      </p>
                    ) : null}
                    {txn.status === 'REJECTED' && txn.rejectionReason ? (
                      <p className="mt-3 text-xs text-err">
                        {t('myBorrows.rejectedReason')}: {txn.rejectionReason}
                      </p>
                    ) : null}

                    {txn.currentLateFee > 0 ? (
                      <p className="mt-3 text-xs font-medium text-err">
                        {txn.status === 'RETURNED' ? t('myBorrows.feeFinal') : t('myBorrows.feePreview')}:{' '}
                        {formatPrice(txn.currentLateFee, lang)}
                      </p>
                    ) : null}

                    {txn.status === 'BORROWED' ? (
                      <div className="mt-4">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReturnTarget(txn)}>
                          <RotateCcw size={14} aria-hidden />
                          {t('myBorrows.returnButton')}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </div>
          {query.data ? <PaginationBar pagination={query.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}

      <ConfirmDialog
        open={returnTarget !== null}
        title={t('myBorrows.returnConfirmTitle')}
        confirmLabel={returnMutation.isPending ? t('myBorrows.returnSubmitting') : t('myBorrows.returnConfirmButton')}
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
            <p>{t('myBorrows.returnConfirmText')}</p>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
