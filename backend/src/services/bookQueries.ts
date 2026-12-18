export interface BookRow {
  id: number;
  isbn: string;
  title: string;
  author: string;
  publisher: string | null;
  published_year: number | null;
  description: string | null;
  price: number;
  cover_path: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  created_at: string;
  updated_at: string;
  category_id: number;
  dewey_code: string;
  category_name_th: string;
  category_name_en: string;
  total_copies: number;
  available_copies: number;
  reserved_copies: number;
  borrowed_copies: number;
}

export type Availability = 'AVAILABLE' | 'RESERVED' | 'BORROWED' | 'UNAVAILABLE';

export const BOOK_SUMMARY_SELECT = `
  SELECT b.id, b.isbn, b.title, b.author, b.publisher, b.published_year, b.description, b.price,
         b.cover_path, b.status, b.created_at, b.updated_at,
         c.id AS category_id, c.dewey_code, c.name_th AS category_name_th, c.name_en AS category_name_en,
         (SELECT COUNT(*) FROM book_copies cp WHERE cp.book_id = b.id AND cp.status <> 'INACTIVE') AS total_copies,
         (SELECT COUNT(*) FROM book_copies cp WHERE cp.book_id = b.id AND cp.status = 'AVAILABLE') AS available_copies,
         (SELECT COUNT(*) FROM book_copies cp WHERE cp.book_id = b.id AND cp.status = 'RESERVED') AS reserved_copies,
         (SELECT COUNT(*) FROM book_copies cp WHERE cp.book_id = b.id AND cp.status = 'BORROWED') AS borrowed_copies
    FROM books b
    JOIN book_categories c ON c.id = b.category_id
`;

export function computeAvailability(available: number, reserved: number, borrowed: number): Availability {
  if (available > 0) return 'AVAILABLE';
  if (reserved > 0) return 'RESERVED';
  if (borrowed > 0) return 'BORROWED';
  return 'UNAVAILABLE';
}

export function coverUrl(row: Pick<BookRow, 'id' | 'cover_path' | 'updated_at'>): string | null {
  if (!row.cover_path) return null;
  return `/api/books/${row.id}/cover?v=${encodeURIComponent(row.updated_at)}`;
}

export function mapBook(row: BookRow) {
  const total = Number(row.total_copies);
  const available = Number(row.available_copies);
  const reserved = Number(row.reserved_copies);
  const borrowed = Number(row.borrowed_copies);
  return {
    id: Number(row.id),
    isbn: row.isbn,
    title: row.title,
    author: row.author,
    publisher: row.publisher,
    publishedYear: row.published_year === null ? null : Number(row.published_year),
    description: row.description,
    price: Number(row.price),
    status: row.status,
    coverUrl: coverUrl(row),
    category: {
      id: Number(row.category_id),
      deweyCode: row.dewey_code,
      nameTh: row.category_name_th,
      nameEn: row.category_name_en,
    },
    inventory: { total, available, reserved, borrowed },
    availability: computeAvailability(available, reserved, borrowed),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
