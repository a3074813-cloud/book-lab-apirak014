import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { addDays, bangkokToday, daysBetween, formatDateOnly } from '../lib/format';
import type { Book, BorrowTransaction, Profile } from '../lib/types';
import { ConfirmDialog, Field, Modal, errorMessageFor } from './ui';
import { useToast } from './Toast';

interface BorrowFormState {
  borrowerFullName: string;
  borrowerPhone: string;
  borrowDate: string;
  dueDate: string;
  subdistrict: string;
  district: string;
  province: string;
  postalCode: string;
  saveProfile: boolean;
}

type FormErrors = Partial<Record<keyof BorrowFormState, string>>;

interface BorrowModalProps {
  book: Book;
  open: boolean;
  onClose: () => void;
  onSuccess: (transaction: BorrowTransaction) => void;
}

export function BorrowModal({ book, open, onClose, onSuccess }: BorrowModalProps) {
  const { t, i18n } = useTranslation(['borrowing', 'common']);
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const today = bangkokToday();

  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [form, setForm] = useState<BorrowFormState>({
    borrowerFullName: '',
    borrowerPhone: '',
    borrowDate: today,
    dueDate: addDays(today, 3),
    subdistrict: '',
    district: '',
    province: '',
    postalCode: '',
    saveProfile: true,
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [prefilled, setPrefilled] = useState(false);

  const profileQuery = useQuery({
    queryKey: ['profile'],
    queryFn: () => api<Profile>('/profile'),
    enabled: open && Boolean(user),
    staleTime: 0,
  });

  useEffect(() => {
    if (!open) {
      setStep('form');
      setErrors({});
      setPrefilled(false);
      return;
    }
    setForm({
      borrowerFullName: '',
      borrowerPhone: '',
      borrowDate: bangkokToday(),
      dueDate: addDays(bangkokToday(), 3),
      subdistrict: '',
      district: '',
      province: '',
      postalCode: '',
      saveProfile: true,
    });
  }, [open, book.id]);

  useEffect(() => {
    if (!open || prefilled || !profileQuery.data) return;
    const profile = profileQuery.data;
    setForm((current) => ({
      ...current,
      borrowerFullName: current.borrowerFullName || profile.fullName || profile.displayName || '',
      borrowerPhone: current.borrowerPhone || (profile.phone ?? '').replace(/\D/g, '').slice(0, 10),
      subdistrict: current.subdistrict || profile.address.subdistrict || '',
      district: current.district || profile.address.district || '',
      province: current.province || profile.address.province || '',
      postalCode: current.postalCode || profile.address.postalCode || '',
    }));
    setPrefilled(true);
  }, [open, prefilled, profileQuery.data]);

  const mutation = useMutation({
    mutationFn: (payload: Omit<BorrowFormState, 'saveProfile'> & { saveProfile: boolean; bookId: number }) =>
      api<BorrowTransaction>('/transactions/borrow-requests', { method: 'POST', body: payload }),
    onSuccess: (created) => {
      toast.success(`${t('modal.success')} · ${t('modal.successCode', { code: created.transactionCode })}`);
      void queryClient.invalidateQueries({ queryKey: ['book', book.id] });
      void queryClient.invalidateQueries({ queryKey: ['books'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['profile'] });
      onSuccess(created);
      onClose();
    },
    onError: (error) => {
      toast.error(errorMessageFor(error, t));
    },
  });

  const setField = <K extends keyof BorrowFormState>(key: K, value: BorrowFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (!form.borrowerFullName.trim()) next.borrowerFullName = t('modal.required');
    if (!/^\d{10}$/.test(form.borrowerPhone)) next.borrowerPhone = t('modal.phoneInvalid');
    if (!form.borrowDate) next.borrowDate = t('modal.dateRequired');
    if (!form.dueDate) next.dueDate = t('modal.dateRequired');
    if (form.borrowDate && form.dueDate) {
      if (form.borrowDate < today) next.borrowDate = t('modal.pastDate');
      const span = daysBetween(form.borrowDate, form.dueDate);
      if (span <= 0) next.dueDate = t('modal.dueBefore');
      else if (span > 7) next.dueDate = t('modal.tooLong');
    }
    if (!form.subdistrict.trim()) next.subdistrict = t('modal.required');
    if (!form.district.trim()) next.district = t('modal.required');
    if (!form.province.trim()) next.province = t('modal.required');
    if (!/^\d{5}$/.test(form.postalCode.trim())) next.postalCode = t('modal.required');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (validate()) setStep('confirm');
  };

  const submitBorrow = () => {
    mutation.mutate({ ...form, bookId: book.id });
  };

  const lang = i18n.language;

  return (
    <>
      <Modal open={open && step === 'form'} onClose={onClose} title={t('modal.title')} size="lg">
        <p className="mb-4 text-sm text-muted">{t('modal.subtitle')}</p>
        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          <fieldset className="space-y-4">
            <legend className="kicker mb-2">{t('modal.borrowerSection')}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('modal.fullName')} htmlFor="borrow-name" error={errors.borrowerFullName}>
                <input id="borrow-name" className="input" value={form.borrowerFullName} onChange={(e) => setField('borrowerFullName', e.target.value)} maxLength={150} autoComplete="name" />
              </Field>
              <Field label={t('modal.phone')} htmlFor="borrow-phone" error={errors.borrowerPhone}>
                <input
                  id="borrow-phone"
                  className="input"
                  value={form.borrowerPhone}
                  onChange={(e) => setField('borrowerPhone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                  maxLength={10}
                  autoComplete="tel"
                  inputMode="numeric"
                  placeholder="0812345678"
                />
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('modal.borrowDate')} htmlFor="borrow-date" error={errors.borrowDate}>
                <input id="borrow-date" type="date" className="input" value={form.borrowDate} min={today} onChange={(e) => setField('borrowDate', e.target.value)} />
              </Field>
              <Field label={t('modal.dueDate')} htmlFor="borrow-due" error={errors.dueDate} hint={t('modal.periodHint')}>
                <input id="borrow-due" type="date" className="input" value={form.dueDate} min={form.borrowDate ? addDays(form.borrowDate, 1) : today} max={form.borrowDate ? addDays(form.borrowDate, 7) : undefined} onChange={(e) => setField('dueDate', e.target.value)} />
              </Field>
            </div>
          </fieldset>

          <fieldset className="space-y-4 border-t border-line pt-5">
            <legend className="kicker mb-2">{t('modal.addressSection')}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('modal.subdistrict')} htmlFor="borrow-subdistrict" error={errors.subdistrict}>
                <input id="borrow-subdistrict" className="input" value={form.subdistrict} onChange={(e) => setField('subdistrict', e.target.value)} maxLength={100} />
              </Field>
              <Field label={t('modal.district')} htmlFor="borrow-district" error={errors.district}>
                <input id="borrow-district" className="input" value={form.district} onChange={(e) => setField('district', e.target.value)} maxLength={100} />
              </Field>
              <Field label={t('modal.province')} htmlFor="borrow-province" error={errors.province}>
                <input id="borrow-province" className="input" value={form.province} onChange={(e) => setField('province', e.target.value)} maxLength={100} />
              </Field>
              <Field label={t('modal.postalCode')} htmlFor="borrow-postal" error={errors.postalCode}>
                <input id="borrow-postal" className="input" value={form.postalCode} onChange={(e) => setField('postalCode', e.target.value.replace(/\D/g, '').slice(0, 5))} inputMode="numeric" maxLength={5} />
              </Field>
            </div>
          </fieldset>

          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-accent" checked={form.saveProfile} onChange={(e) => setField('saveProfile', e.target.checked)} />
            <span>{t('modal.saveProfile')}</span>
          </label>

          <div className="flex flex-col-reverse gap-2 border-t border-line pt-5 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={mutation.isPending}>
              {t('actions.cancel', { ns: 'common' })}
            </button>
            <button type="submit" className="btn btn-primary">
              {t('modal.next')}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={open && step === 'confirm'}
        title={t('modal.confirmTitle')}
        confirmLabel={mutation.isPending ? t('modal.submitting') : t('modal.confirmSubmit')}
        cancelLabel={t('modal.confirmBack')}
        onCancel={() => setStep('form')}
        onConfirm={submitBorrow}
        loading={mutation.isPending}
      >
        <p className="rounded border border-warn/40 bg-warn/10 px-3 py-2.5 text-sm text-ink">{t('modal.confirmNotice')}</p>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t('modal.confirmBorrower')}</dt>
            <dd className="text-right font-medium">{form.borrowerFullName}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t('modal.phone')}</dt>
            <dd className="text-right">{form.borrowerPhone}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t('modal.confirmDates')}</dt>
            <dd className="text-right">
              {formatDateOnly(form.borrowDate, lang)} → {formatDateOnly(form.dueDate, lang)}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted">{t('modal.bookLabel')}</dt>
            <dd className="text-right font-medium">{book.title}</dd>
          </div>
        </dl>
      </ConfirmDialog>
    </>
  );
}
