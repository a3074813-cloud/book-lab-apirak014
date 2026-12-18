import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateOnly, formatDateTime, formatPrice } from '../../lib/format';
import type { BorrowTransaction, Operator, Paged, TransactionStatus } from '../../lib/types';
import {
  EmptyState,
  ErrorState,
  PageHeader,
  PaginationBar,
  SkeletonList,
  StatusBadge,
  errorMessageFor,
} from '../../components/ui';

// History lists finished transactions only. Open ones stay on the Requests & Returns page.
const STATUSES: TransactionStatus[] = ['RETURNED', 'REJECTED'];

export default function StaffHistoryPage() {
  const { t, i18n } = useTranslation(['staff', 'common']);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [operatorId, setOperatorId] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const lang = i18n.language;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const operatorsQuery = useQuery({
    queryKey: ['staff', 'operators'],
    queryFn: () => api<Operator[]>('/staff/operators'),
    staleTime: 120_000,
  });

  const query = useQuery({
    queryKey: ['staff', 'history', { search, status, dateFrom, dateTo, operatorId, page, pageSize }],
    queryFn: () => {
      const params = new URLSearchParams({ scope: 'completed', page: String(page), pageSize: String(pageSize) });
      if (search) params.set('search', search);
      if (status) params.set('status', status);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (operatorId) params.set('operatorId', operatorId);
      return api<Paged<BorrowTransaction>>(`/staff/transactions?${params.toString()}`);
    },
  });

  const resetPage = () => setPage(1);

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setStatus('');
    setDateFrom('');
    setDateTo('');
    setOperatorId('');
    setPage(1);
  };

  const operatorNames = (txn: BorrowTransaction) => {
    const names = [txn.operators.approvedBy, txn.operators.handedOverBy, txn.operators.returnConfirmedBy, txn.operators.rejectedBy].filter(
      (name): name is string => Boolean(name),
    );
    return Array.from(new Set(names));
  };

  return (
    <div>
      <PageHeader
        title={t('history.title')}
        subtitle={t('history.subtitle')}
        actions={
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setPageSize(100);
              setPage(1);
            }}
            disabled={pageSize === 100}
          >
            {t('history.showAll')}
          </button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="relative">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="staff-history-search" className="sr-only">
            {t('history.searchCode')}
          </label>
          <input
            id="staff-history-search"
            type="search"
            className="input pl-10"
            placeholder={t('history.searchCode')}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            maxLength={50}
          />
        </div>
        <select
          className="input"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            resetPage();
          }}
          aria-label={t('history.statusAll')}
        >
          <option value="">{t('history.statusAll')}</option>
          {STATUSES.map((key) => (
            <option key={key} value={key}>
              {t(`txnStatus.${key}`, { ns: 'common' })}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={operatorId}
          onChange={(event) => {
            setOperatorId(event.target.value);
            resetPage();
          }}
          aria-label={t('history.operatorAll')}
        >
          <option value="">{t('history.operatorAll')}</option>
          {(operatorsQuery.data ?? []).map((operator) => (
            <option key={operator.id} value={operator.id}>
              {operator.displayName} ({operator.username})
            </option>
          ))}
        </select>
        <div>
          <label htmlFor="staff-history-from" className="sr-only">
            {t('history.dateFrom')}
          </label>
          <input
            id="staff-history-from"
            type="date"
            className="input"
            value={dateFrom}
            onChange={(event) => {
              setDateFrom(event.target.value);
              resetPage();
            }}
            aria-label={t('history.dateFrom')}
          />
        </div>
        <div>
          <label htmlFor="staff-history-to" className="sr-only">
            {t('history.dateTo')}
          </label>
          <input
            id="staff-history-to"
            type="date"
            className="input"
            value={dateTo}
            onChange={(event) => {
              setDateTo(event.target.value);
              resetPage();
            }}
            aria-label={t('history.dateTo')}
          />
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
            {t('actions.clearFilters', { ns: 'common' })}
          </button>
        </div>
      </div>
      <p className="mb-5 text-xs text-muted">{t('history.dateHint')}</p>

      {query.isPending ? (
        <SkeletonList rows={5} />
      ) : query.isError ? (
        <ErrorState message={errorMessageFor(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (query.data?.items.length ?? 0) === 0 ? (
        <EmptyState title={t('history.emptyTitle')} text={t('history.emptyText')} />
      ) : (
        <>
          {/* Desktop table */}
          <div className="table-wrap hidden lg:block">
            <table className="table-base min-w-[980px]">
              <thead>
                <tr>
                  <th>{t('history.colCode')}</th>
                  <th>{t('history.colBook')}</th>
                  <th>{t('history.colBorrower')}</th>
                  <th>{t('history.colStatus')}</th>
                  <th>{t('history.colRequested')}</th>
                  <th>{t('history.colBorrowDue')}</th>
                  <th>{t('history.colReturned')}</th>
                  <th>{t('history.colFee')}</th>
                  <th>{t('history.colOperators')}</th>
                </tr>
              </thead>
              <tbody>
                {query.data?.items.map((txn) => (
                  <tr key={txn.id}>
                    <td className="whitespace-nowrap font-mono text-xs">{txn.transactionCode}</td>
                    <td className="max-w-[220px]">
                      <p className="font-medium leading-snug">{txn.book.title}</p>
                      <p className="text-xs text-muted">{txn.book.author}</p>
                    </td>
                    <td>
                      <p className="font-medium leading-snug">{txn.borrower.fullName || txn.borrower.displayName}</p>
                      <p className="text-xs text-muted">{txn.borrower.username}</p>
                    </td>
                    <td>
                      <StatusBadge status={txn.status} />
                    </td>
                    <td className="whitespace-nowrap text-xs">{formatDateTime(txn.requestedAt, lang)}</td>
                    <td className="whitespace-nowrap text-xs">
                      {formatDateOnly(txn.borrowDate, lang)}
                      <br />
                      {formatDateOnly(txn.dueDate, lang)}
                    </td>
                    <td className="whitespace-nowrap text-xs">
                      {txn.returnedAt ? formatDateOnly(txn.returnedAt.slice(0, 10), lang) : t('history.notReturned')}
                    </td>
                    <td className="whitespace-nowrap text-xs">
                      {txn.lateFee > 0 ? <span className="font-medium text-err">{formatPrice(txn.lateFee, lang)}</span> : '—'}
                    </td>
                    <td className="text-xs">
                      {operatorNames(txn).length > 0 ? operatorNames(txn).join(', ') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 lg:hidden">
            {query.data?.items.map((txn) => (
              <article key={txn.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-mono text-xs text-muted">{txn.transactionCode}</span>
                  <StatusBadge status={txn.status} />
                </div>
                <p className="mt-2 font-display font-semibold leading-snug">{txn.book.title}</p>
                <p className="text-xs text-muted">
                  {txn.borrower.fullName || txn.borrower.displayName} ({txn.borrower.username})
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  <div>
                    <dt className="text-muted">{t('history.colRequested')}</dt>
                    <dd>{formatDateTime(txn.requestedAt, lang)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('history.colBorrowDue')}</dt>
                    <dd>
                      {formatDateOnly(txn.borrowDate, lang)} / {formatDateOnly(txn.dueDate, lang)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('history.colReturned')}</dt>
                    <dd>{txn.returnedAt ? formatDateOnly(txn.returnedAt.slice(0, 10), lang) : t('history.notReturned')}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('history.colFee')}</dt>
                    <dd className={txn.lateFee > 0 ? 'font-medium text-err' : ''}>
                      {txn.lateFee > 0 ? formatPrice(txn.lateFee, lang) : '—'}
                    </dd>
                  </div>
                </dl>
                {operatorNames(txn).length > 0 ? (
                  <p className="mt-2 text-xs text-muted">
                    {t('history.colOperators')}: {operatorNames(txn).join(', ')}
                  </p>
                ) : null}
              </article>
            ))}
          </div>

          {query.data ? <PaginationBar pagination={query.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}
    </div>
  );
}
