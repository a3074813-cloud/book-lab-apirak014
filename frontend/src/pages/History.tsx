import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { History as HistoryIcon, Search } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateOnly, formatPrice } from '../lib/format';
import type { BorrowTransaction, Paged } from '../lib/types';
import { BookCover } from '../components/BookCover';
import { EmptyState, ErrorState, PageHeader, PaginationBar, SkeletonList, StatusBadge, errorMessageFor } from '../components/ui';

export default function HistoryPage() {
  const { t, i18n } = useTranslation(['borrowing', 'common']);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);
  const lang = i18n.language;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const query = useQuery({
    queryKey: ['transactions', 'history', search, sort, page],
    queryFn: () => {
      const params = new URLSearchParams({ scope: 'history', sort, page: String(page), pageSize: '10' });
      if (search) params.set('search', search);
      return api<Paged<BorrowTransaction>>(`/transactions?${params.toString()}`);
    },
  });

  return (
    <div>
      <PageHeader title={t('history.title')} subtitle={t('history.subtitle')} />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="history-search" className="sr-only">
            {t('history.searchPlaceholder')}
          </label>
          <input
            id="history-search"
            type="search"
            className="input pl-10"
            placeholder={t('history.searchPlaceholder')}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            maxLength={50}
          />
        </div>
        <select
          className="input w-full sm:w-auto"
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as 'newest' | 'oldest');
            setPage(1);
          }}
          aria-label={t('sortLabel', { ns: 'books' })}
        >
          <option value="newest">{t('history.sortNewest')}</option>
          <option value="oldest">{t('history.sortOldest')}</option>
        </select>
      </div>

      {query.isPending ? (
        <SkeletonList rows={4} />
      ) : query.isError ? (
        <ErrorState message={errorMessageFor(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (query.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={<HistoryIcon size={20} aria-hidden />}
          title={t('history.emptyTitle')}
          text={t('history.emptyText')}
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="table-wrap hidden md:block">
            <table className="table-base">
              <thead>
                <tr>
                  <th>{t('history.colCode')}</th>
                  <th>{t('history.colBook')}</th>
                  <th>{t('history.colBorrow')}</th>
                  <th>{t('history.colDue')}</th>
                  <th>{t('history.colReturned')}</th>
                  <th>{t('history.colFee')}</th>
                  <th>{t('history.colStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {query.data?.items.map((txn) => (
                  <tr key={txn.id}>
                    <td className="whitespace-nowrap font-mono text-xs">{txn.transactionCode}</td>
                    <td>
                      <Link to={`/books/${txn.book.id}`} className="flex items-center gap-3 hover:text-accent">
                        <span className="w-9 shrink-0">
                          <BookCover book={{ title: txn.book.title, author: txn.book.author, coverUrl: txn.book.coverUrl }} />
                        </span>
                        <span className="font-medium leading-snug">{txn.book.title}</span>
                      </Link>
                    </td>
                    <td className="whitespace-nowrap">{formatDateOnly(txn.borrowDate, lang)}</td>
                    <td className="whitespace-nowrap">{formatDateOnly(txn.dueDate, lang)}</td>
                    <td className="whitespace-nowrap">{txn.returnedAt ? formatDateOnly(txn.returnedAt, lang) : t('history.notReturned')}</td>
                    <td className="whitespace-nowrap">
                      {txn.lateFee > 0 ? <span className="font-medium text-err">{formatPrice(txn.lateFee, lang)}</span> : t('history.noFee')}
                    </td>
                    <td>
                      <StatusBadge status={txn.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {query.data?.items.map((txn) => (
              <article key={txn.id} className="card p-4">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-mono text-xs text-muted">{txn.transactionCode}</span>
                  <StatusBadge status={txn.status} />
                </div>
                <div className="mt-3 flex gap-3">
                  <Link to={`/books/${txn.book.id}`} className="w-12 shrink-0">
                    <BookCover book={{ title: txn.book.title, author: txn.book.author, coverUrl: txn.book.coverUrl }} />
                  </Link>
                  <div className="min-w-0">
                    <Link to={`/books/${txn.book.id}`} className="block font-display font-semibold leading-snug hover:text-accent">
                      {txn.book.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-muted">{txn.book.author}</p>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  <div>
                    <dt className="text-muted">{t('history.colBorrow')}</dt>
                    <dd>{formatDateOnly(txn.borrowDate, lang)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('history.colDue')}</dt>
                    <dd>{formatDateOnly(txn.dueDate, lang)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('history.colReturned')}</dt>
                    <dd>{txn.returnedAt ? formatDateOnly(txn.returnedAt, lang) : t('history.notReturned')}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t('history.colFee')}</dt>
                    <dd className={txn.lateFee > 0 ? 'font-medium text-err' : ''}>
                      {txn.lateFee > 0 ? formatPrice(txn.lateFee, lang) : t('history.noFee')}
                    </dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>

          {query.data ? <PaginationBar pagination={query.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}
    </div>
  );
}
