import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Heart } from 'lucide-react';
import { api } from '../lib/api';
import type { Book, Paged } from '../lib/types';
import { BookCard } from '../components/BookCard';
import { EmptyState, ErrorState, PageHeader, PaginationBar, SkeletonCards, errorMessageFor } from '../components/ui';
import { useToast } from '../components/Toast';

export default function FavoritesPage() {
  const { t } = useTranslation(['books', 'common']);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['favorites', page],
    queryFn: () => api<Paged<Book>>(`/favorites?page=${page}&pageSize=12`),
  });

  const removeMutation = useMutation({
    mutationFn: (book: Book) => api<void>(`/favorites/${book.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success(t('favorite.removed'));
      void queryClient.invalidateQueries({ queryKey: ['favorites'] });
      void queryClient.invalidateQueries({ queryKey: ['books'] });
      void queryClient.invalidateQueries({ queryKey: ['book'] });
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const pendingId = removeMutation.isPending ? removeMutation.variables?.id : undefined;

  return (
    <div>
      <PageHeader
        title={t('nav.favorites', { ns: 'common' })}
        actions={
          <Link to="/books" className="btn btn-secondary btn-sm">
            {t('myBorrows.browseBooks', { ns: 'borrowing' })}
          </Link>
        }
      />

      {query.isPending ? (
        <SkeletonCards count={10} />
      ) : query.isError ? (
        <ErrorState message={errorMessageFor(query.error, t)} onRetry={() => void query.refetch()} />
      ) : (query.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          icon={<Heart size={20} aria-hidden />}
          title={t('states.emptyTitle', { ns: 'common' })}
          text={t('states.emptyText', { ns: 'common' })}
          action={
            <Link to="/books" className="btn btn-primary btn-sm">
              {t('myBorrows.browseBooks', { ns: 'borrowing' })}
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {query.data?.items.map((book) => (
              <BookCard
                key={book.id}
                book={{ ...book, isFavorite: true }}
                showFavorite
                favoritePending={pendingId === book.id}
                onToggleFavorite={(target) => removeMutation.mutate(target)}
              />
            ))}
          </div>
          {query.data ? <PaginationBar pagination={query.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}
    </div>
  );
}
