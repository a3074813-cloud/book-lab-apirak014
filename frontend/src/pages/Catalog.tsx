import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Search, X } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import type { Book, Category, Paged } from '../lib/types';
import { BookCard } from '../components/BookCard';
import { EmptyState, ErrorState, PageHeader, PaginationBar, SkeletonCards, errorMessageFor } from '../components/ui';
import { useToast } from '../components/Toast';

type SortKey = 'newest' | 'title_asc' | 'title_desc' | 'author_asc';

function buildBookQuery(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  return search.toString();
}

function useFavoriteToggle() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t } = useTranslation('books');
  return useMutation({
    mutationFn: (book: Book): Promise<unknown> =>
      book.isFavorite
        ? api<void>(`/favorites/${book.id}`, { method: 'DELETE' })
        : api<{ bookId: number }>('/favorites', { method: 'POST', body: { bookId: book.id } }),
    onSuccess: (_data, book) => {
      toast.success(book.isFavorite ? t('favorite.removed') : t('favorite.added'));
      void queryClient.invalidateQueries({ queryKey: ['books'] });
      void queryClient.invalidateQueries({ queryKey: ['book', book.id] });
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });
}

function CategoryRail({
  category,
  sort,
  onViewAll,
  onToggleFavorite,
  favoritePendingId,
}: {
  category: Category;
  sort: SortKey;
  onViewAll: () => void;
  onToggleFavorite?: (book: Book) => void;
  favoritePendingId?: number;
}) {
  const { t, i18n } = useTranslation(['books', 'common']);
  const isThai = i18n.language.startsWith('th');
  const query = useQuery({
    queryKey: ['books', 'rail', category.id, sort],
    queryFn: () =>
      api<Paged<Book>>(
        `/books?${buildBookQuery({ categoryId: category.id, sort, pageSize: 12, page: 1 })}`,
      ),
  });

  return (
    <section className="border-t border-line pt-5 first:border-t-0 first:pt-0">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="kicker">{category.deweyCode}</p>
          <h2 className="mt-0.5 truncate font-display text-xl font-semibold sm:text-2xl">
            {isThai ? category.nameTh : category.nameEn}
          </h2>
        </div>
        <button type="button" className="btn btn-ghost btn-sm shrink-0" onClick={onViewAll}>
          {t('browseAll')}
          <ChevronRight size={15} aria-hidden />
        </button>
      </div>

      {query.isPending ? (
        <div className="flex gap-4 overflow-hidden">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="w-36 shrink-0 space-y-2 sm:w-40">
              <div className="skeleton aspect-[2/3] w-full" />
              <div className="skeleton h-3.5 w-3/4" />
              <div className="skeleton h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : query.isError ? (
        <p className="rounded border border-err/30 bg-err/5 px-3 py-2 text-sm text-err">{errorMessageFor(query.error, t)}</p>
      ) : (query.data?.items.length ?? 0) === 0 ? (
        <p className="text-sm text-muted">{t('railEmpty')}</p>
      ) : (
        <div className="-mx-1 flex snap-x gap-4 overflow-x-auto px-1 pb-2 no-scrollbar sm:gap-5">
          {query.data?.items.map((book) => (
            <div key={book.id} className="w-36 shrink-0 snap-start sm:w-40">
              <BookCard book={book} showFavorite={Boolean(onToggleFavorite)} onToggleFavorite={onToggleFavorite} favoritePending={favoritePendingId === book.id} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function CatalogPage() {
  const { t, i18n } = useTranslation(['books', 'common']);
  const { user } = useAuth();
  const isThai = i18n.language.startsWith('th');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [sort, setSort] = useState<SortKey>('newest');
  const [page, setPage] = useState(1);

  const favoriteToggle = useFavoriteToggle();
  const toggleFavorite = user ? (book: Book) => favoriteToggle.mutate(book) : undefined;
  const favoritePendingId = favoriteToggle.isPending ? favoriteToggle.variables?.id : undefined;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 60_000,
  });

  const isBrowseMode = search === '' && categoryId === null;

  const listQuery = useQuery({
    queryKey: ['books', 'list', search, categoryId, sort, page],
    queryFn: () =>
      api<Paged<Book>>(
        `/books?${buildBookQuery({ search: search || undefined, categoryId: categoryId ?? undefined, sort, page, pageSize: 12 })}`,
      ),
    enabled: !isBrowseMode,
  });

  const selectCategory = (id: number | null) => {
    setCategoryId(id);
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setCategoryId(null);
    setPage(1);
  };

  return (
    <div>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />

      {/* Single search field + sort */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="catalog-search" className="sr-only">
            {t('searchLabel')}
          </label>
          <input
            id="catalog-search"
            type="search"
            className="input h-11 pl-10 pr-10"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={t('searchPlaceholder')}
            maxLength={100}
          />
          {searchInput ? (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-muted hover:text-ink"
              aria-label={t('actions.clearFilters', { ns: 'common' })}
            >
              <X size={16} aria-hidden />
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="catalog-sort" className="shrink-0 text-xs text-muted">
            {t('sortLabel')}
          </label>
          <select
            id="catalog-sort"
            className="input h-11 w-auto min-w-[160px]"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as SortKey);
              setPage(1);
            }}
          >
            {(Object.keys({ newest: 1, title_asc: 1, title_desc: 1, author_asc: 1 }) as SortKey[]).map((key) => (
              <option key={key} value={key}>
                {t(`sort.${key}`)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Category chips */}
      <div className="-mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar" role="group" aria-label={t('allCategories')}>
        <button type="button" className={`chip ${categoryId === null ? 'chip-active' : ''}`} onClick={() => selectCategory(null)} aria-pressed={categoryId === null}>
          {t('allCategories')}
        </button>
        {(categoriesQuery.data ?? []).map((category) => (
          <button
            key={category.id}
            type="button"
            className={`chip ${categoryId === category.id ? 'chip-active' : ''}`}
            onClick={() => selectCategory(category.id)}
            aria-pressed={categoryId === category.id}
          >
            <span className="font-display tracking-wide opacity-70">{category.deweyCode}</span>
            <span>{isThai ? category.nameTh : category.nameEn}</span>
          </button>
        ))}
      </div>

      {categoriesQuery.isError ? (
        <ErrorState message={errorMessageFor(categoriesQuery.error, t)} onRetry={() => void categoriesQuery.refetch()} />
      ) : isBrowseMode ? (
        categoriesQuery.isPending ? (
          <SkeletonCards count={10} />
        ) : (categoriesQuery.data ?? []).length === 0 ? (
          <EmptyState title={t('states.emptyTitle', { ns: 'common' })} text={t('states.emptyText', { ns: 'common' })} />
        ) : (
          <div className="space-y-9">
            {(categoriesQuery.data ?? []).map((category) => (
              <CategoryRail
                key={category.id}
                category={category}
                sort={sort}
                onViewAll={() => selectCategory(category.id)}
                onToggleFavorite={toggleFavorite}
                favoritePendingId={favoritePendingId}
              />
            ))}
          </div>
        )
      ) : listQuery.isPending ? (
        <SkeletonCards count={10} />
      ) : listQuery.isError ? (
        <ErrorState message={errorMessageFor(listQuery.error, t)} onRetry={() => void listQuery.refetch()} />
      ) : (listQuery.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title={t('noResultsTitle')}
          text={t('noResultsText')}
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
              {t('actions.clearFilters', { ns: 'common' })}
            </button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {listQuery.data?.items.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                showFavorite={Boolean(toggleFavorite)}
                onToggleFavorite={toggleFavorite}
                favoritePending={favoritePendingId === book.id}
              />
            ))}
          </div>
          {listQuery.data ? <PaginationBar pagination={listQuery.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}

      {!user ? (
        <p className="mt-8 text-center text-xs text-muted">
          <Link to="/login" className="link">
            {t('detail.loginToBorrow')}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
