import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Heart } from 'lucide-react';
import type { Book } from '../lib/types';
import { BookCover } from './BookCover';

interface BookCardProps {
  book: Book;
  showFavorite?: boolean;
  onToggleFavorite?: (book: Book) => void;
  favoritePending?: boolean;
}

export function BookCard({ book, showFavorite = false, onToggleFavorite, favoritePending = false }: BookCardProps) {
  const { t, i18n } = useTranslation(['books', 'common']);
  const isThai = i18n.language.startsWith('th');
  const categoryName = isThai ? book.category.nameTh : book.category.nameEn;
  const availabilityKey = book.availability;
  const availabilityTone =
    availabilityKey === 'AVAILABLE'
      ? 'text-ok'
      : availabilityKey === 'RESERVED'
        ? 'text-warn'
        : availabilityKey === 'BORROWED'
          ? 'text-accent'
          : 'text-muted';

  return (
    <article className="group relative flex w-full flex-col">
      <Link to={`/books/${book.id}`} className="block focus-visible:outline-none">
        <div className="overflow-hidden rounded-md transition-transform duration-200 group-hover:-translate-y-0.5">
          <BookCover book={book} />
        </div>
        <div className="mt-2.5">
          <h3 className="line-clamp-2 font-display text-[15px] font-semibold leading-snug text-ink group-hover:text-accent">
            {book.title}
          </h3>
          <p className="mt-0.5 line-clamp-1 text-xs text-muted">{book.author}</p>
          <p className="mt-1 text-[11px] text-muted">
            {book.category.deweyCode} · {categoryName}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">ISBN {book.isbn}</p>
          <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
            <span className={`font-medium ${availabilityTone}`}>{t(`availability.${availabilityKey}`, { ns: 'common' })}</span>
            <span className="text-muted">
              {book.inventory.available}/{book.inventory.total}
            </span>
          </div>
        </div>
      </Link>
      {showFavorite && onToggleFavorite ? (
        <button
          type="button"
          onClick={() => onToggleFavorite(book)}
          disabled={favoritePending}
          aria-label={book.isFavorite ? t('favorite.remove') : t('favorite.add')}
          aria-pressed={Boolean(book.isFavorite)}
          className={`absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface/95 transition-colors hover:bg-surface-2 disabled:opacity-60 ${
            book.isFavorite ? 'text-accent' : 'text-muted hover:text-ink'
          }`}
        >
          <Heart size={15} fill={book.isFavorite ? 'currentColor' : 'none'} aria-hidden />
        </button>
      ) : null}
    </article>
  );
}
