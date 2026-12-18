import { calculateLateFee, daysBetween, libraryToday } from '../utils/dates.js';
import { coverUrl } from './bookQueries.js';

export interface TransactionRow {
  id: number;
  transaction_code: string | null;
  user_id: number;
  book_id: number;
  copy_id: number | null;
  status: 'PENDING' | 'APPROVED' | 'BORROWED' | 'RETURN_PENDING' | 'RETURNED' | 'REJECTED';
  book_price_snapshot: number;
  borrow_date: string;
  due_date: string;
  requested_at: string;
  approved_at: string | null;
  approved_by: number | null;
  rejected_at: string | null;
  rejected_by: number | null;
  rejection_reason: string | null;
  handed_over_at: string | null;
  handed_over_by: number | null;
  returned_at: string | null;
  late_days: number;
  late_fee: number;
  created_at: string;
  updated_at: string;
  // joined columns
  book_title: string;
  book_author: string;
  book_isbn: string;
  book_cover_path: string | null;
  book_updated_at: string;
  username: string;
  display_name: string | null;
  full_name: string | null;
  profile_phone: string | null;
  borrower_full_name: string | null;
  borrower_phone: string | null;
  subdistrict: string | null;
  district: string | null;
  province: string | null;
  postal_code: string | null;
  return_requested_at: string | null;
  return_confirmed_at: string | null;
  return_note: string | null;
  approved_by_name: string | null;
  handed_over_by_name: string | null;
  rejected_by_name: string | null;
  return_confirmed_by_name: string | null;
}

export const TRANSACTION_SELECT = `
  SELECT t.id, t.transaction_code, t.user_id, t.book_id, t.copy_id, t.status, t.book_price_snapshot,
         t.borrow_date, t.due_date, t.requested_at, t.approved_at, t.approved_by, t.rejected_at, t.rejected_by,
         t.rejection_reason, t.handed_over_at, t.handed_over_by, t.returned_at, t.late_days, t.late_fee,
         t.created_at, t.updated_at,
         b.title AS book_title, b.author AS book_author, b.isbn AS book_isbn,
         b.cover_path AS book_cover_path, b.updated_at AS book_updated_at,
         u.username, p.display_name, p.full_name, p.phone AS profile_phone,
         br.borrower_full_name, br.borrower_phone, br.subdistrict, br.district, br.province, br.postal_code,
         rr.requested_at AS return_requested_at, rr.confirmed_at AS return_confirmed_at, rr.note AS return_note,
         COALESCE(ap.display_name, apu.username) AS approved_by_name,
         COALESCE(ho.display_name, hou.username) AS handed_over_by_name,
         COALESCE(rj.display_name, rju.username) AS rejected_by_name,
         COALESCE(cf.display_name, cfu.username) AS return_confirmed_by_name
    FROM borrow_transactions t
    JOIN books b ON b.id = t.book_id
    JOIN users u ON u.id = t.user_id
    LEFT JOIN user_profiles p ON p.user_id = t.user_id
    LEFT JOIN borrow_requests br ON br.transaction_id = t.id
    LEFT JOIN return_requests rr ON rr.transaction_id = t.id
    LEFT JOIN users apu ON apu.id = t.approved_by LEFT JOIN user_profiles ap ON ap.user_id = apu.id
    LEFT JOIN users hou ON hou.id = t.handed_over_by LEFT JOIN user_profiles ho ON ho.user_id = hou.id
    LEFT JOIN users rju ON rju.id = t.rejected_by LEFT JOIN user_profiles rj ON rj.user_id = rju.id
    LEFT JOIN users cfu ON cfu.id = rr.confirmed_by LEFT JOIN user_profiles cf ON cf.user_id = cfu.id
`;

const ACTIVE_STATUSES = ['APPROVED', 'BORROWED', 'RETURN_PENDING'];

export function mapTransaction(row: TransactionRow) {
  const today = libraryToday();
  const status = row.status;
  const isOpen = ACTIVE_STATUSES.includes(status);
  const isOverduePeriod = status === 'BORROWED' || status === 'RETURN_PENDING' || status === 'RETURNED';

  const preview = status === 'BORROWED' || status === 'RETURN_PENDING' ? calculateLateFee(row.due_date, today) : null;
  const finalFee = status === 'RETURNED' ? Number(row.late_fee) : 0;
  const currentLateFee = status === 'RETURNED' ? finalFee : preview ? preview.lateFee : 0;
  const daysLeft = isOpen ? daysBetween(today, row.due_date) : null;

  return {
    id: Number(row.id),
    transactionCode: row.transaction_code ?? `BL-${String(row.id).padStart(6, '0')}`,
    status,
    borrowDate: row.borrow_date,
    dueDate: row.due_date,
    requestedAt: row.requested_at,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    rejectionReason: row.rejection_reason,
    handedOverAt: row.handed_over_at,
    returnRequestedAt: row.return_requested_at,
    returnConfirmedAt: row.return_confirmed_at,
    returnedAt: row.returned_at,
    lateDays: status === 'RETURNED' ? Number(row.late_days) : preview ? preview.lateDays : 0,
    lateFee: status === 'RETURNED' ? finalFee : 0,
    currentLateFee: isOverduePeriod ? currentLateFee : 0,
    daysLeft,
    overdue: (status === 'BORROWED' || status === 'RETURN_PENDING') && today > row.due_date,
    bookPriceSnapshot: Number(row.book_price_snapshot),
    book: {
      id: Number(row.book_id),
      title: row.book_title,
      author: row.book_author,
      isbn: row.book_isbn,
      coverUrl: coverUrl({ id: Number(row.book_id), cover_path: row.book_cover_path, updated_at: row.book_updated_at }),
    },
    borrower: {
      userId: Number(row.user_id),
      username: row.username,
      displayName: row.display_name ?? row.username,
      fullName: row.borrower_full_name ?? row.full_name,
      phone: row.borrower_phone ?? row.profile_phone,
      subdistrict: row.subdistrict,
      district: row.district,
      province: row.province,
      postalCode: row.postal_code,
    },
    operators: {
      approvedBy: row.approved_by_name,
      handedOverBy: row.handed_over_by_name,
      rejectedBy: row.rejected_by_name,
      returnConfirmedBy: row.return_confirmed_by_name,
    },
  };
}
