import { useState } from 'react';

interface CoverBook {
  title: string;
  author: string;
  coverUrl: string | null;
  category?: { deweyCode: string };
}

/**
 * Book cover with a typographic fallback that follows the editorial design system.
 */
export function BookCover({ book, className = '' }: { book: CoverBook; className?: string }) {
  const [failed, setFailed] = useState(false);
  const showImage = book.coverUrl && !failed;

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden rounded-md border border-line bg-surface-2 ${className}`}
    >
      {showImage ? (
        <img
          src={book.coverUrl ?? undefined}
          alt={book.title}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full flex-col justify-between bg-surface-2 p-3 text-ink" aria-label={book.title}>
          <div className="flex items-start justify-between gap-2">
            <span className="font-display text-[11px] font-semibold tracking-widest text-accent">
              {book.category?.deweyCode ?? '—'}
            </span>
            <span className="h-8 w-px bg-line" aria-hidden />
          </div>
          <div className="min-h-0">
            <p className="line-clamp-4 font-display text-sm font-semibold leading-snug sm:text-base">{book.title}</p>
            <p className="mt-1.5 line-clamp-2 text-[11px] text-muted">{book.author}</p>
          </div>
          <div className="h-1 w-8 bg-accent" aria-hidden />
        </div>
      )}
    </div>
  );
}
