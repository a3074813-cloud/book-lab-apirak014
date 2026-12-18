# book-lab — API Documentation

Base URL: `/api` (same origin through the frontend nginx proxy in Docker).

## Conventions

- Success responses: `{ "data": ... }`.
- Error responses: `{ "error": { "code": "MACHINE_CODE", "message": "Human readable text", "details"?: [...] } }`.
- Authentication uses an opaque session token in the `bl_session` HttpOnly cookie. The raw token is never stored in the database; only its SHA-256 hash is stored in `sessions`.
- Every unsafe method (`POST`, `PUT`, `PATCH`, `DELETE`) from a browser must send the `Origin` header that matches `FRONTEND_ORIGIN`. Authenticated requests must also send `X-CSRF-Token` with the token returned by `GET /api/auth/me` or `POST /api/auth/login`.
- Pagination query params: `page` (>= 1), `pageSize` (1–100 depending on endpoint). Paged responses contain `{ items, pagination: { page, pageSize, total, totalPages } }`.
- All timestamps are returned as UTC strings `YYYY-MM-DD HH:MM:SS`. Calendar dates are `YYYY-MM-DD` in the Asia/Bangkok timezone.
- Roles: `USER`, `STAFF`, `ADMIN`.

## Authentication

| Method | Path | Auth | Body / Query | Notes |
| --- | --- | --- | --- | --- |
| POST | `/auth/login` | public | `{ username, password, remember? }` | Argon2id verify. 5 failed attempts per username or IP within 15 minutes triggers a 15-minute lockout (`429 TOO_MANY_ATTEMPTS`). Wrong credentials always return the same `401 INVALID_CREDENTIALS`. |
| POST | `/auth/logout` | session | — | Deletes the server session row and clears the cookie. |
| GET | `/auth/me` | optional | — | Returns `{ user: null }` or `{ user, csrfToken }`. |
| POST | `/auth/change-password` | session (allowed while `must_change_password`) | `{ currentPassword, newPassword }` | Verifies the current password, stores Argon2id hash, clears `must_change_password`, deletes all other sessions. |

## Profile

| Method | Path | Auth | Body | Notes |
| --- | --- | --- | --- | --- |
| GET | `/profile` | session | — | Own account, profile, address. |
| PUT | `/profile` | session | `{ displayName, fullName?, phone?, email?, birthDate?, address? }` | Upserts profile and address. Empty values become `NULL`. |
| POST | `/profile/avatar` | session | multipart `avatar` | JPEG/PNG/GIF/WebP only (detected from bytes), max 5 MB, random filename. |
| GET | `/profile/avatar` | session | — | Streams own avatar (private cache). |

## Catalog (public)

| Method | Path | Auth | Query | Notes |
| --- | --- | --- | --- | --- |
| GET | `/categories` | public | — | Dewey categories with active book counts. |
| GET | `/books` | optional | `search`, `categoryId`, `sort` (`newest`,`title_asc`,`title_desc`,`author_asc`), `page`, `pageSize` (max 50) | Searches title, author and ISBN with escaped `LIKE`. Each item includes inventory counts and computed availability. If a session exists, adds `isFavorite`. |
| GET | `/books/:id` | optional | — | Active book detail. `404 BOOK_NOT_FOUND` for missing or inactive books. |
| GET | `/books/:id/cover` | public | — | Serves uploaded cover image; `404 COVER_NOT_FOUND` if none. |

## Favorites

| Method | Path | Auth | Body | Notes |
| --- | --- | --- | --- | --- |
| GET | `/favorites` | session | — | Own favorites with book summaries and live availability. |
| POST | `/favorites` | session | `{ bookId }` | Idempotent (`INSERT IGNORE`). |
| DELETE | `/favorites/:bookId` | session | — | Removes only the caller's favorite row. |

## Borrowing (member)

| Method | Path | Auth | Body / Query | Notes |
| --- | --- | --- | --- | --- |
| POST | `/borrow-requests` | session | `{ bookId, borrowerFullName, borrowerPhone, borrowDate, dueDate, subdistrict, district, province, postalCode, saveProfile? }` | Validates dates (not in the past, 1–7 days). Inside one transaction: locks the book row, requires an `AVAILABLE` copy, rejects duplicate active borrows of the same book, inserts a `PENDING` transaction with `BL-YYYY-NNNNNN` code, stores the request form, optionally updates the profile/address. Inventory is **not** changed here. |
| GET | `/transactions` | session | `scope` (`all`,`active`,`history`), `status?`, `search`, `sort` (`newest`,`oldest`), `page`, `pageSize` | Only the caller's own transactions. Active rows include a live late-fee preview (`currentLateFee`). |
| GET | `/transactions/:id` | session | — | Own transaction only; other users' IDs return `404 TRANSACTION_NOT_FOUND`. |
| POST | `/transactions/:id/return-request` | session | — | Own transaction in `BORROWED` only (row locked). Inserts `return_requests.requested_at` and sets status `RETURN_PENDING`. |

## Chat

| Method | Path | Auth | Body / Query | Notes |
| --- | --- | --- | --- | --- |
| GET | `/chat/messages` | session | `afterId`, `limit` (max 100) | Own conversation (created on first use), marks staff messages as read. |
| POST | `/chat/messages` | session | multipart `body`, `files[]` (max 4) | Images max 5 MB, videos max 25 MB; type detected from magic bytes; files stored under random names in `uploads/chat/<conversationId>/`. |
| GET | `/attachments/:id` | session | — | Members can read only attachments of their own conversation; STAFF/ADMIN can read any. Streams file with `nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`. |

## Staff (`STAFF`, `ADMIN`)

| Method | Path | Body / Query | Notes |
| --- | --- | --- | --- |
| GET | `/staff/dashboard` | — | Real counts (titles, copies by state, members, pending requests/returns, overdue) and latest 12 audit entries. |
| GET | `/staff/operators` | — | Active STAFF/ADMIN accounts for the history operator filter. |
| GET | `/staff/transactions` | `status?`, `search`, `dateFrom?`, `dateTo?`, `operatorId?`, `page`, `pageSize` | Date filters use Bangkok calendar days converted to UTC. Default `pageSize=20`. |
| GET | `/staff/transactions/:id` | — | Full transaction detail including borrower request data and operator names. |
| POST | `/staff/transactions/:id/approve` | — | `PENDING → APPROVED`. Locks the transaction, locks one `AVAILABLE` copy, marks it `RESERVED`. `409 INVALID_STATE` / `409 BOOK_UNAVAILABLE`. |
| POST | `/staff/transactions/:id/reject` | `{ reason }` (required, 1–500 chars) | `PENDING → REJECTED`. |
| POST | `/staff/transactions/:id/confirm-borrow` | — | `APPROVED → BORROWED`. Reserved copy becomes `BORROWED`; records `handed_over_at/by`. |
| POST | `/staff/transactions/:id/confirm-return` | — | `RETURN_PENDING → RETURNED`. Copy returns to `AVAILABLE`. Final `late_days`/`late_fee` are computed from `due_date` and the Bangkok confirmation date (25 THB/day) and stored on both `return_requests` and `borrow_transactions`. |
| GET | `/staff/books` | `search`, `categoryId`, `status` (`ALL`,`ACTIVE`,`INACTIVE`), `page`, `pageSize` | Includes inactive books and inventory counts. |
| POST | `/staff/books` | `{ isbn, title, author, publisher?, publishedYear?, categoryId, description?, price, initialCopies? }` | Creates the book and its initial physical copies in one transaction. `409 ISBN_EXISTS`. |
| PATCH | `/staff/books/:id` | Any of the book fields plus `status` | Allowlisted column updates with audit log. |
| POST | `/staff/books/:id/copies` | `{ count }` (1–100) | Adds physical copies with unique copy codes. |
| GET | `/staff/books/:id/copies` | — | Lists copies with status and active transaction code. |
| DELETE | `/staff/copies/:copyId` | — | Only `AVAILABLE` copies; marks the copy `INACTIVE`. |
| DELETE | `/staff/books/:id` | — | Soft delete: blocked while active transactions exist (`409 BOOK_HAS_ACTIVE_TRANSACTIONS`); disables free copies and sets book `INACTIVE`. |
| POST | `/staff/books/:id/cover` | multipart `cover` | Image validated by bytes, max 5 MB, random filename. |
| GET | `/staff/conversations` | `search` | Conversations with last message, unread count, sorted by latest activity. |
| GET | `/staff/members` | `search` | Active USER accounts to start a conversation. |
| GET | `/staff/conversations/:userId/messages` | `afterId`, `limit` | Messages of that member's conversation; marks member messages as read. |
| POST | `/staff/conversations/:userId/messages` | multipart `body`, `files[]` | Send as staff. |

## Admin (`ADMIN`)

| Method | Path | Body / Query | Notes |
| --- | --- | --- | --- |
| GET | `/admin/users` | `search`, `role?`, `status?`, `page`, `pageSize` | Never returns password hashes. |
| POST | `/admin/users` | `{ username, password, displayName, fullName?, email?, role? }` | Password policy enforced; account is created with `must_change_password = 1`; `409 USERNAME_TAKEN`. |
| PATCH | `/admin/users/:id` | `{ displayName?, fullName?, email?, role?, status? }` | Cannot change own role or disable own account (`400 CANNOT_MODIFY_SELF`). Cannot remove the last active administrator (`409 LAST_ADMIN`). Disabling deletes all sessions of that user. |
| POST | `/admin/users/:id/reset-password` | — | Generates a 16-character cryptographically random temporary password, stores only the Argon2id hash, sets `must_change_password = 1`, deletes the user's sessions, writes `password_reset_records` and an audit entry. The temporary password is returned once in the response and is never stored in plain text or logged. |
| GET | `/admin/audit-logs` | `action?`, `actorId?`, `dateFrom?`, `dateTo?`, `page`, `pageSize` | Read-only. Audit rows cannot be modified or deleted through the API. |

## Health

`GET /api/health` — returns `{ data: { status: "ok", database: "ok" } }` or `503 DATABASE_UNAVAILABLE`. Used by Docker health checks.
