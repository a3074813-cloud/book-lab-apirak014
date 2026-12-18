import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BookOpen, Heart } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatPrice } from '../lib/format';
import type { Book } from '../lib/types';
import { BookCover } from '../components/BookCover';
import { BorrowModal } from '../components/BorrowModal';
import { AvailabilityBadge, EmptyState, ErrorState, Spinner, errorMessageFor } from '../components/ui';
import { useToast } from '../components/Toast';

export default function BookDetailPage() {
  const { t, i18n } = useTranslation(['books', 'common']);
  const { id } = useParams();
  const bookId = Number(id);
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [borrowOpen, setBorrowOpen] = useState(false);

  const isThai = i18n.language.startsWith('th');

  const bookQuery = useQuery({
    queryKey: ['book', bookId],
    queryFn: () => api<Book>(`/books/${bookId}`),
    enabled: Number.isInteger(bookId) && bookId > 0,
  });

  const favoriteMutation = useMutation({
    mutationFn: (book: Book): Promise<unknown> =>
      book.isFavorite
        ? api<void>(`/favorites/${book.id}`, { method: 'DELETE' })
        : api<{ bookId: number }>('/favorites', { method: 'POST', body: { bookId: book.id } }),
    onSuccess: (_data, book) => {
      toast.success(book.isFavorite ? t('favorite.removed') : t('favorite.added'));
      void queryClient.invalidateQueries({ queryKey: ['book', bookId] });
      void queryClient.invalidateQueries({ queryKey: ['books'] });
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  if (!Number.isInteger(bookId) || bookId <= 0) {
    return (
      <EmptyState
        title={t('states.notFoundTitle', { ns: 'common' })}
        action={
          <Link to="/books" className="btn btn-secondary btn-sm">
            {t('detail.back')}
          </Link>
        }
      />
    );
  }

  if (bookQuery.isPending) {
    return (
      <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="skeleton aspect-[2/3] w-full max-w-[240px]" />
        <div className="space-y-4">
          <div className="skeleton h-4 w-24" />
          <div className="skeleton h-10 w-3/4" />
          <div className="skeleton h-4 w-1/3" />
          <div className="skeleton h-24 w-full" />
        </div>
      </div>
    );
  }

  if (bookQuery.isError) {
    const code = (bookQuery.error as { code?: string }).code;
    if (code === 'BOOK_NOT_FOUND' || code === 'NOT_FOUND') {
      return (
        <EmptyState
          icon={<BookOpen size={20} aria-hidden />}
          title={t('noResultsTitle')}
          text={t('noResultsText')}
          action={
            <Link to="/books" className="btn btn-secondary btn-sm">
              {t('detail.back')}
            </Link>
          }
        />
      );
    }
    return <ErrorState message={errorMessageFor(bookQuery.error, t)} onRetry={() => void bookQuery.refetch()} />;
  }

  const book = bookQuery.data;
  if (!book) return null;

  const categoryName = isThai ? book.category.nameTh : book.category.nameEn;
  const canBorrow = book.availability === 'AVAILABLE';

  const onBorrowClick = () => {
    if (!user) {
      navigate('/login', { state: { from: `/books/${book.id}` } });
      return;
    }
    setBorrowOpen(true);
  };

  const facts: Array<{ label: string; value: string }> = [
    { label: t('detail.isbn'), value: book.isbn },
    { label: t('detail.category'), value: `${book.category.deweyCode} · ${categoryName}` },
    { label: t('detail.publisher'), value: book.publisher || '—' },
    { label: t('detail.year'), value: book.publishedYear ? String(book.publishedYear) : '—' },
    { label: t('detail.price'), value: formatPrice(book.price, i18n.language) },
    { label: t('detail.totalCopies'), value: `${book.inventory.total} ${t('detail.copies')}` },
    { label: t('detail.availableCopies'), value: `${book.inventory.available} ${t('detail.copies')}` },
  ];

  return (
    <div>
      <Link to="/books" className="btn btn-ghost btn-sm -ml-2 mb-5">
        <ArrowLeft size={16} aria-hidden />
        {t('detail.back')}
      </Link>

      <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-12">
        <div className="mx-auto w-full max-w-[220px] lg:mx-0 lg:max-w-none">
          <div className="lg:sticky lg:top-8">
            <BookCover book={book} className="shadow-sheet" />
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="chip chip-active cursor-default">{book.category.deweyCode} · {categoryName}</span>
            <AvailabilityBadge availability={book.availability} />
          </div>

          <h1 className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-4xl">{book.title}</h1>
          <p className="mt-2 text-base text-muted">{t('detail.byAuthor', { author: book.author })}</p>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <button
              type="button"
              className="btn btn-primary h-11 px-6"
              onClick={onBorrowClick}
              disabled={Boolean(user) && !canBorrow}
            >
              <BookOpen size={17} aria-hidden />
              {user ? t('detail.borrow') : t('detail.loginToBorrow')}
            </button>
            {user ? (
              <button
                type="button"
                className="btn btn-secondary h-11"
                onClick={() => favoriteMutation.mutate(book)}
                disabled={favoriteMutation.isPending}
                aria-pressed={Boolean(book.isFavorite)}
              >
                {favoriteMutation.isPending ? (
                  <Spinner className="h-4 w-4" />
                ) : (
                  <Heart size={17} fill={book.isFavorite ? 'currentColor' : 'none'} aria-hidden className={book.isFavorite ? 'text-accent' : ''} />
                )}
                {book.isFavorite ? t('detail.favoriteRemove') : t('detail.favoriteAdd')}
              </button>
            ) : null}
          </div>

          {user && !canBorrow ? <p className="mt-2.5 text-sm text-warn">{t('detail.unavailableHint')}</p> : null}

          <dl className="mt-8 grid grid-cols-1 gap-x-8 gap-y-4 border-t border-line pt-6 sm:grid-cols-2">
            {facts.map((fact) => (
              <div key={fact.label} className="flex items-baseline justify-between gap-4 border-b border-line/60 pb-2.5">
                <dt className="text-xs uppercase tracking-wide text-muted">{fact.label}</dt>
                <dd className="text-right text-sm font-medium text-ink">{fact.value}</dd>
              </div>
            ))}
          </dl>

          <section className="mt-8">
            <h2 className="font-display text-xl font-semibold">{t('detail.description')}</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">
              {book.description || t('detail.noDescription')}
            </p>
            <p className="mt-4 text-xs leading-relaxed text-muted">{t('detail.priceNote')}</p>
          </section>
        </div>
      </div>

      {user ? (
        <BorrowModal
          book={book}
          open={borrowOpen}
          onClose={() => setBorrowOpen(false)}
          onSuccess={() => navigate('/borrows')}
        />
      ) : null}
    </div>
  );
}
