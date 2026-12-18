import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { BookPlus, ImageUp, Layers, Pencil, PlusCircle, PowerOff, Search } from 'lucide-react';
import { api } from '../../lib/api';
import { formatDateOnly, formatPrice } from '../../lib/format';
import type { Book, Category, Paged } from '../../lib/types';
import { BookCover } from '../../components/BookCover';
import {
  AvailabilityBadge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PageHeader,
  PaginationBar,
  SkeletonList,
  Spinner,
  errorMessageFor,
} from '../../components/ui';
import { useToast } from '../../components/Toast';

interface BookForm {
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  publishedYear: string;
  categoryId: string;
  price: string;
  initialCopies: string;
  description: string;
  status: 'ACTIVE' | 'INACTIVE';
}

const EMPTY_BOOK_FORM: BookForm = {
  isbn: '',
  title: '',
  author: '',
  publisher: '',
  publishedYear: '',
  categoryId: '',
  price: '',
  initialCopies: '1',
  description: '',
  status: 'ACTIVE',
};

interface CopyItem {
  id: number;
  copyCode: string;
  status: 'AVAILABLE' | 'RESERVED' | 'BORROWED' | 'INACTIVE';
  createdAt: string;
  activeTransactionCode: string | null;
}

export default function StaffManageBooksPage() {
  const { t, i18n } = useTranslation(['staff', 'common']);
  const toast = useToast();
  const queryClient = useQueryClient();
  const lang = i18n.language;

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [page, setPage] = useState(1);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingBook, setEditingBook] = useState<Book | null>(null);
  const [form, setForm] = useState<BookForm>(EMPTY_BOOK_FORM);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const [addCopiesTarget, setAddCopiesTarget] = useState<Book | null>(null);
  const [copiesCount, setCopiesCount] = useState('1');
  const [copiesError, setCopiesError] = useState('');

  const [copiesTarget, setCopiesTarget] = useState<Book | null>(null);

  const [deactivateTarget, setDeactivateTarget] = useState<Book | null>(null);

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

  const booksQuery = useQuery({
    queryKey: ['staff', 'books', { search, categoryFilter, statusFilter, page }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: '10', status: statusFilter });
      if (search) params.set('search', search);
      if (categoryFilter) params.set('categoryId', categoryFilter);
      return api<Paged<Book>>(`/staff/books?${params.toString()}`);
    },
  });

  const copiesQuery = useQuery({
    queryKey: ['staff', 'copies', copiesTarget?.id],
    queryFn: () => api<CopyItem[]>(`/staff/books/${copiesTarget?.id}/copies`),
    enabled: copiesTarget !== null,
  });

  const invalidateBooks = (bookId?: number) => {
    void queryClient.invalidateQueries({ queryKey: ['staff', 'books'] });
    void queryClient.invalidateQueries({ queryKey: ['books'] });
    void queryClient.invalidateQueries({ queryKey: ['categories'] });
    if (bookId) void queryClient.invalidateQueries({ queryKey: ['book', bookId] });
  };

  const setField = (key: keyof BookForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormErrors((current) => ({ ...current, [key]: '' }));
  };

  const openCreate = () => {
    setEditingBook(null);
    setForm(EMPTY_BOOK_FORM);
    setFormErrors({});
    setCoverFile(null);
    setFormModalOpen(true);
  };

  const openEdit = (book: Book) => {
    setEditingBook(book);
    setForm({
      isbn: book.isbn,
      title: book.title,
      author: book.author,
      publisher: book.publisher ?? '',
      publishedYear: book.publishedYear ? String(book.publishedYear) : '',
      categoryId: String(book.category.id),
      price: String(book.price),
      initialCopies: '1',
      description: book.description ?? '',
      status: book.status,
    });
    setFormErrors({});
    setCoverFile(null);
    setFormModalOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        isbn: form.isbn.trim(),
        title: form.title.trim(),
        author: form.author.trim(),
        publisher: form.publisher.trim(),
        publishedYear: form.publishedYear ? Number(form.publishedYear) : null,
        categoryId: Number(form.categoryId),
        description: form.description.trim(),
        price: Number(form.price),
      };
      if (editingBook) {
        return api<Book>(`/staff/books/${editingBook.id}`, { method: 'PATCH', body: { ...payload, status: form.status } });
      }
      return api<Book>('/staff/books', {
        method: 'POST',
        body: { ...payload, initialCopies: Number(form.initialCopies) },
      });
    },
    onSuccess: (book) => {
      toast.success(editingBook ? t('books.bookUpdated') : t('books.bookCreated'));
      invalidateBooks(book.id);
      setFormModalOpen(false);
      setEditingBook(null);
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const coverMutation = useMutation({
    mutationFn: async (bookId: number) => {
      if (!coverFile) throw new Error('missing file');
      const formData = new FormData();
      formData.append('cover', coverFile);
      return api<Book>(`/staff/books/${bookId}/cover`, { method: 'POST', formData });
    },
    onSuccess: (book) => {
      toast.success(t('books.coverUpdated'));
      invalidateBooks(book.id);
      setCoverFile(null);
      if (coverInputRef.current) coverInputRef.current.value = '';
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const addCopiesMutation = useMutation({
    mutationFn: ({ id, count }: { id: number; count: number }) =>
      api<Book>(`/staff/books/${id}/copies`, { method: 'POST', body: { count } }),
    onSuccess: (book) => {
      toast.success(t('books.copiesAdded'));
      invalidateBooks(book.id);
      setAddCopiesTarget(null);
      setCopiesCount('1');
      setCopiesError('');
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const removeCopyMutation = useMutation({
    mutationFn: (copyId: number) => api<void>(`/staff/copies/${copyId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success(t('books.copyRemoved'));
      void queryClient.invalidateQueries({ queryKey: ['staff', 'copies', copiesTarget?.id] });
      invalidateBooks(copiesTarget?.id);
    },
    onError: (error) => toast.error(errorMessageFor(error, t)),
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: number) => api<void>(`/staff/books/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success(t('books.bookDeactivated'));
      invalidateBooks(deactivateTarget?.id);
      setDeactivateTarget(null);
    },
    onError: (error) => {
      toast.error(errorMessageFor(error, t));
      setDeactivateTarget(null);
    },
  });

  const validateForm = (): boolean => {
    const next: Record<string, string> = {};
    if (!form.isbn.trim()) next.isbn = t('books.required');
    if (!form.title.trim()) next.title = t('books.required');
    if (!form.author.trim()) next.author = t('books.required');
    if (!form.categoryId) next.categoryId = t('books.required');
    const price = Number(form.price);
    if (!/^\d+(\.\d{1,2})?$/.test(form.price.trim()) || !Number.isFinite(price) || price < 0 || price > 10_000_000) {
      next.price = t('books.invalidPrice');
    }
    if (form.publishedYear && (!/^\d{4}$/.test(form.publishedYear) || Number(form.publishedYear) < 1000 || Number(form.publishedYear) > 2200)) {
      next.publishedYear = t('books.invalidYear');
    }
    if (!editingBook) {
      if (!/^\d+$/.test(form.initialCopies) || Number(form.initialCopies) > 500) next.initialCopies = t('books.invalidCopies');
    }
    setFormErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmitForm = (event: FormEvent) => {
    event.preventDefault();
    if (validateForm()) saveMutation.mutate();
  };

  const submitAddCopies = (event: FormEvent) => {
    event.preventDefault();
    if (!addCopiesTarget) return;
    if (!/^\d+$/.test(copiesCount) || Number(copiesCount) < 1 || Number(copiesCount) > 100) {
      setCopiesError(t('books.invalidCopies'));
      return;
    }
    addCopiesMutation.mutate({ id: addCopiesTarget.id, count: Number(copiesCount) });
  };

  const isThai = i18n.language.startsWith('th');
  const categoryName = (book: Book) => (isThai ? book.category.nameTh : book.category.nameEn);

  return (
    <div>
      <PageHeader
        title={t('books.title')}
        subtitle={t('books.subtitle')}
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <BookPlus size={16} aria-hidden />
            {t('books.addBook')}
          </button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_200px_160px]">
        <div className="relative">
          <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <label htmlFor="staff-book-search" className="sr-only">
            {t('books.searchPlaceholder')}
          </label>
          <input
            id="staff-book-search"
            type="search"
            className="input pl-10"
            placeholder={t('books.searchPlaceholder')}
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            maxLength={100}
          />
        </div>
        <select
          className="input"
          value={categoryFilter}
          onChange={(event) => {
            setCategoryFilter(event.target.value);
            setPage(1);
          }}
          aria-label={t('books.form.category')}
        >
          <option value="">{t('books.form.selectCategory')}</option>
          {(categoriesQuery.data ?? []).map((category) => (
            <option key={category.id} value={category.id}>
              {category.deweyCode} · {isThai ? category.nameTh : category.nameEn}
            </option>
          ))}
        </select>
        <select
          className="input"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE');
            setPage(1);
          }}
          aria-label={t('books.colStatus')}
        >
          <option value="ALL">{t('books.statusAll')}</option>
          <option value="ACTIVE">{t('books.statusActive')}</option>
          <option value="INACTIVE">{t('books.statusInactive')}</option>
        </select>
      </div>

      {booksQuery.isPending ? (
        <SkeletonList rows={4} />
      ) : booksQuery.isError ? (
        <ErrorState message={errorMessageFor(booksQuery.error, t)} onRetry={() => void booksQuery.refetch()} />
      ) : (booksQuery.data?.items.length ?? 0) === 0 ? (
        <EmptyState title={t('books.noBooks')} />
      ) : (
        <>
          {/* Desktop table */}
          <div className="table-wrap hidden lg:block">
            <table className="table-base">
              <thead>
                <tr>
                  <th>{t('books.colBook')}</th>
                  <th>{t('books.colIsbn')}</th>
                  <th>{t('books.colCategory')}</th>
                  <th>{t('books.colPrice')}</th>
                  <th>{t('books.colCopies')}</th>
                  <th>{t('books.colStatus')}</th>
                  <th>{t('books.colAdded')}</th>
                  <th>{t('books.colActions')}</th>
                </tr>
              </thead>
              <tbody>
                {booksQuery.data?.items.map((book) => (
                  <tr key={book.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <span className="w-10 shrink-0">
                          <BookCover book={book} />
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium leading-snug">{book.title}</p>
                          <p className="text-xs text-muted">{book.author}</p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap font-mono text-xs">{book.isbn}</td>
                    <td className="text-xs">
                      {book.category.deweyCode} · {categoryName(book)}
                    </td>
                    <td className="whitespace-nowrap">{formatPrice(book.price, lang)}</td>
                    <td className="whitespace-nowrap">
                      {book.inventory.available}/{book.inventory.total}
                    </td>
                    <td>
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                          book.status === 'ACTIVE' ? 'border-ok/40 bg-ok/10 text-ok' : 'border-line bg-surface-2 text-muted'
                        }`}
                      >
                        {book.status === 'ACTIVE' ? t('books.statusActive') : t('books.statusInactive')}
                      </span>
                    </td>
                    <td className="whitespace-nowrap text-xs">{formatDateOnly(book.createdAt.slice(0, 10), lang)}</td>
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(book)}>
                          <Pencil size={13} aria-hidden />
                          {t('books.edit')}
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCopiesTarget(book)}>
                          <Layers size={13} aria-hidden />
                          {t('books.manageCopies')}
                        </button>
                        {book.status === 'ACTIVE' ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setAddCopiesTarget(book);
                                setCopiesCount('1');
                                setCopiesError('');
                              }}
                            >
                              <PlusCircle size={13} aria-hidden />
                              {t('books.addCopies')}
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm text-err" onClick={() => setDeactivateTarget(book)}>
                              <PowerOff size={13} aria-hidden />
                              {t('books.deactivate')}
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="space-y-3 lg:hidden">
            {booksQuery.data?.items.map((book) => (
              <article key={book.id} className="card p-4">
                <div className="flex gap-3">
                  <span className="w-14 shrink-0">
                    <BookCover book={book} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display font-semibold leading-snug">{book.title}</p>
                    <p className="text-xs text-muted">{book.author}</p>
                    <p className="mt-1 font-mono text-[11px] text-muted">{book.isbn}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <span>{book.category.deweyCode}</span>
                      <span>{formatPrice(book.price, lang)}</span>
                      <span>
                        {book.inventory.available}/{book.inventory.total}
                      </span>
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          book.status === 'ACTIVE' ? 'border-ok/40 bg-ok/10 text-ok' : 'border-line bg-surface-2 text-muted'
                        }`}
                      >
                        {book.status === 'ACTIVE' ? t('books.statusActive') : t('books.statusInactive')}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(book)}>
                    <Pencil size={13} aria-hidden />
                    {t('books.edit')}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCopiesTarget(book)}>
                    <Layers size={13} aria-hidden />
                    {t('books.manageCopies')}
                  </button>
                  {book.status === 'ACTIVE' ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          setAddCopiesTarget(book);
                          setCopiesCount('1');
                          setCopiesError('');
                        }}
                      >
                        <PlusCircle size={13} aria-hidden />
                        {t('books.addCopies')}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm text-err" onClick={() => setDeactivateTarget(book)}>
                        <PowerOff size={13} aria-hidden />
                        {t('books.deactivate')}
                      </button>
                    </>
                  ) : null}
                </div>
              </article>
            ))}
          </div>

          {booksQuery.data ? <PaginationBar pagination={booksQuery.data.pagination} onPageChange={setPage} /> : null}
        </>
      )}

      {/* Create / edit book modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editingBook ? t('books.editBook') : t('books.addBook')}
        size="lg"
        dismissable={!saveMutation.isPending}
      >
        <form onSubmit={onSubmitForm} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('books.form.isbn')} htmlFor="book-isbn" error={formErrors.isbn}>
              <input id="book-isbn" className="input" value={form.isbn} onChange={(e) => setField('isbn', e.target.value)} maxLength={17} />
            </Field>
            <Field label={t('books.form.title')} htmlFor="book-title" error={formErrors.title}>
              <input id="book-title" className="input" value={form.title} onChange={(e) => setField('title', e.target.value)} maxLength={255} />
            </Field>
            <Field label={t('books.form.author')} htmlFor="book-author" error={formErrors.author}>
              <input id="book-author" className="input" value={form.author} onChange={(e) => setField('author', e.target.value)} maxLength={255} />
            </Field>
            <Field label={t('books.form.category')} htmlFor="book-category" error={formErrors.categoryId}>
              <select id="book-category" className="input" value={form.categoryId} onChange={(e) => setField('categoryId', e.target.value)}>
                <option value="">{t('books.form.selectCategory')}</option>
                {(categoriesQuery.data ?? []).map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.deweyCode} · {isThai ? category.nameTh : category.nameEn}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('books.form.publisher')} htmlFor="book-publisher">
              <input id="book-publisher" className="input" value={form.publisher} onChange={(e) => setField('publisher', e.target.value)} maxLength={255} />
            </Field>
            <Field label={t('books.form.publishedYear')} htmlFor="book-year" error={formErrors.publishedYear}>
              <input id="book-year" className="input" value={form.publishedYear} onChange={(e) => setField('publishedYear', e.target.value.replace(/\D/g, '').slice(0, 4))} inputMode="numeric" maxLength={4} />
            </Field>
            <Field label={t('books.form.price')} htmlFor="book-price" error={formErrors.price}>
              <input
                id="book-price"
                className="input"
                value={form.price}
                onChange={(e) => setField('price', e.target.value.replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1'))}
                inputMode="decimal"
                maxLength={12}
              />
            </Field>
            {editingBook ? (
              <Field label={t('books.form.status')} htmlFor="book-status">
                <select id="book-status" className="input" value={form.status} onChange={(e) => setField('status', e.target.value)}>
                  <option value="ACTIVE">{t('books.statusActive')}</option>
                  <option value="INACTIVE">{t('books.statusInactive')}</option>
                </select>
              </Field>
            ) : (
              <Field label={t('books.form.initialCopies')} htmlFor="book-copies" error={formErrors.initialCopies} hint={t('books.form.copiesHint')}>
                <input id="book-copies" className="input" value={form.initialCopies} onChange={(e) => setField('initialCopies', e.target.value.replace(/\D/g, '').slice(0, 3))} inputMode="numeric" maxLength={3} />
              </Field>
            )}
          </div>
          <Field label={t('books.form.description')} htmlFor="book-description">
            <textarea id="book-description" className="textarea" value={form.description} onChange={(e) => setField('description', e.target.value)} maxLength={5000} />
          </Field>

          {editingBook ? (
            <div className="rounded border border-line bg-surface-2/40 p-3.5">
              <p className="kicker mb-2">{t('books.changeCover')}</p>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-16 shrink-0">
                  <BookCover book={{ ...editingBook, coverUrl: coverFile ? URL.createObjectURL(coverFile) : editingBook.coverUrl }} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-muted">{t('books.coverHint')}</p>
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    className="mt-1.5 block w-full text-xs text-muted file:mr-2 file:rounded file:border file:border-line file:bg-surface file:px-2.5 file:py-1.5 file:text-xs file:text-ink"
                    onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!coverFile || coverMutation.isPending}
                  onClick={() => coverMutation.mutate(editingBook.id)}
                >
                  {coverMutation.isPending ? <Spinner className="h-4 w-4" /> : <ImageUp size={14} aria-hidden />}
                  {t('books.uploadCover')}
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={() => setFormModalOpen(false)} disabled={saveMutation.isPending}>
              {t('actions.cancel', { ns: 'common' })}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? <Spinner className="h-4 w-4" /> : null}
              {saveMutation.isPending ? t('actions.saving', { ns: 'common' }) : t('actions.save', { ns: 'common' })}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add copies modal */}
      <Modal
        open={addCopiesTarget !== null}
        onClose={() => setAddCopiesTarget(null)}
        title={t('books.addCopiesTitle')}
        size="sm"
        dismissable={!addCopiesMutation.isPending}
      >
        {addCopiesTarget ? (
          <form onSubmit={submitAddCopies} className="space-y-4" noValidate>
            <p className="text-sm font-medium">{addCopiesTarget.title}</p>
            <Field label={t('books.copiesCount')} htmlFor="add-copies-count" error={copiesError}>
              <input
                id="add-copies-count"
                className="input"
                value={copiesCount}
                onChange={(event) => {
                  setCopiesCount(event.target.value.replace(/\D/g, '').slice(0, 3));
                  setCopiesError('');
                }}
                inputMode="numeric"
                maxLength={3}
              />
            </Field>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className="btn btn-secondary" onClick={() => setAddCopiesTarget(null)} disabled={addCopiesMutation.isPending}>
                {t('actions.cancel', { ns: 'common' })}
              </button>
              <button type="submit" className="btn btn-primary" disabled={addCopiesMutation.isPending}>
                {addCopiesMutation.isPending ? <Spinner className="h-4 w-4" /> : null}
                {t('books.addCopies')}
              </button>
            </div>
          </form>
        ) : null}
      </Modal>

      {/* Manage copies modal */}
      <Modal open={copiesTarget !== null} onClose={() => setCopiesTarget(null)} title={t('books.manageCopiesTitle')} size="md">
        {copiesTarget ? (
          <div>
            <div className="mb-3 flex items-center gap-3">
              <span className="w-10 shrink-0">
                <BookCover book={copiesTarget} />
              </span>
              <div className="min-w-0">
                <p className="font-medium leading-snug">{copiesTarget.title}</p>
                <AvailabilityBadge availability={copiesTarget.availability} />
              </div>
            </div>
            {copiesQuery.isPending ? (
              <SkeletonList rows={2} />
            ) : copiesQuery.isError ? (
              <ErrorState message={errorMessageFor(copiesQuery.error, t)} onRetry={() => void copiesQuery.refetch()} />
            ) : (copiesQuery.data ?? []).length === 0 ? (
              <p className="text-sm text-muted">{t('books.noCopies')}</p>
            ) : (
              <ul className="divide-y divide-line rounded border border-line">
                {(copiesQuery.data ?? []).map((copy) => (
                  <li key={copy.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                    <div className="min-w-0">
                      <p className="font-mono text-xs">{copy.copyCode}</p>
                      {copy.activeTransactionCode ? (
                        <p className="text-[11px] text-muted">{copy.activeTransactionCode}</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          copy.status === 'AVAILABLE'
                            ? 'border-ok/40 bg-ok/10 text-ok'
                            : copy.status === 'RESERVED'
                              ? 'border-warn/40 bg-warn/10 text-warn'
                              : copy.status === 'BORROWED'
                                ? 'border-accent/40 bg-accent/10 text-accent'
                                : 'border-line bg-surface-2 text-muted'
                        }`}
                      >
                        {t(`books.copyStatus.${copy.status}`)}
                      </span>
                      {copy.status === 'AVAILABLE' ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm text-err"
                          disabled={removeCopyMutation.isPending}
                          onClick={() => removeCopyMutation.mutate(copy.id)}
                        >
                          {t('books.removeCopy')}
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">{t('books.deactivateText')}</p>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={deactivateTarget !== null}
        title={t('books.deactivateTitle')}
        confirmLabel={t('books.deactivate')}
        onCancel={() => setDeactivateTarget(null)}
        onConfirm={() => {
          if (deactivateTarget) deactivateMutation.mutate(deactivateTarget.id);
        }}
        loading={deactivateMutation.isPending}
        danger
      >
        {deactivateTarget ? (
          <>
            <p className="font-medium">{deactivateTarget.title}</p>
            <p>{t('books.deactivateText')}</p>
          </>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
