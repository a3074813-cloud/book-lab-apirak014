export type Role = 'USER' | 'STAFF' | 'ADMIN';

export interface AuthUser {
  id: number;
  username: string;
  role: Role;
  displayName: string;
  mustChangePassword: boolean;
  avatarUrl: string | null;
}

export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paged<T> {
  items: T[];
  pagination: Pagination;
}

export interface Category {
  id: number;
  deweyCode: string;
  nameTh: string;
  nameEn: string;
  bookCount?: number;
}

export type Availability = 'AVAILABLE' | 'RESERVED' | 'BORROWED' | 'UNAVAILABLE';

export interface Book {
  id: number;
  isbn: string;
  title: string;
  author: string;
  publisher: string | null;
  publishedYear: number | null;
  description: string | null;
  price: number;
  status: 'ACTIVE' | 'INACTIVE';
  coverUrl: string | null;
  category: { id: number; deweyCode: string; nameTh: string; nameEn: string };
  inventory: { total: number; available: number; reserved: number; borrowed: number };
  availability: Availability;
  createdAt: string;
  updatedAt: string;
  isFavorite?: boolean;
}

export type TransactionStatus = 'PENDING' | 'APPROVED' | 'BORROWED' | 'RETURN_PENDING' | 'RETURNED' | 'REJECTED';

export interface BorrowTransaction {
  id: number;
  transactionCode: string;
  status: TransactionStatus;
  borrowDate: string;
  dueDate: string;
  requestedAt: string;
  approvedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  handedOverAt: string | null;
  returnRequestedAt: string | null;
  returnConfirmedAt: string | null;
  returnedAt: string | null;
  lateDays: number;
  lateFee: number;
  currentLateFee: number;
  daysLeft: number | null;
  overdue: boolean;
  bookPriceSnapshot: number;
  book: { id: number; title: string; author: string; isbn: string; coverUrl: string | null };
  borrower: {
    userId: number;
    username: string;
    displayName: string;
    fullName: string | null;
    phone: string | null;
    subdistrict: string | null;
    district: string | null;
    province: string | null;
    postalCode: string | null;
  };
  operators: {
    approvedBy: string | null;
    handedOverBy: string | null;
    rejectedBy: string | null;
    returnConfirmedBy: string | null;
  };
}

export interface ChatAttachment {
  id: number;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'IMAGE' | 'VIDEO';
  url: string;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  senderName: string;
  senderRole: string;
  body: string | null;
  createdAt: string;
  readAt: string | null;
  attachments: ChatAttachment[];
}

export interface Profile {
  id: number;
  username: string;
  role: Role;
  status: string;
  mustChangePassword: boolean;
  displayName: string;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  birthDate: string | null;
  avatarUrl: string | null;
  address: { subdistrict: string | null; district: string | null; province: string | null; postalCode: string | null };
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminUser {
  id: number;
  username: string;
  role: Role;
  status: 'ACTIVE' | 'DISABLED';
  mustChangePassword: boolean;
  displayName: string;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface Operator {
  id: number;
  username: string;
  role: Role;
  displayName: string;
}

export interface ActivityItem {
  id: number;
  action: string;
  actorName: string | null;
  resourceType: string | null;
  resourceId: string | null;
  previousState: string | null;
  newState: string | null;
  createdAt: string;
}

export interface DashboardData {
  stats: {
    titles: number;
    totalCopies: number;
    availableCopies: number;
    reservedCopies: number;
    borrowedCopies: number;
    members: number;
    pendingBorrowRequests: number;
    pendingReturns: number;
    activeBorrows: number;
    overdueBorrows: number;
  };
  topBorrowers: TopBorrower[];
  recentActivity: ActivityItem[];
}

export interface TopBorrower {
  userId: number;
  username: string;
  displayName: string;
  borrowCount: number;
}

export interface StaffConversation {
  conversationId: number;
  userId: number;
  username: string;
  displayName: string;
  lastMessage: string | null;
  lastAttachmentCount: number;
  unreadCount: number;
  updatedAt: string;
}

export interface MemberSummary {
  userId: number;
  username: string;
  displayName: string;
  conversationId: number | null;
}

export interface AuditLogItem {
  id: number;
  actorId: number | null;
  actorName: string | null;
  action: string;
  resourceType: string | null;
  resourceId: string | null;
  previousState: string | null;
  newState: string | null;
  metadata: unknown;
  createdAt: string;
}
