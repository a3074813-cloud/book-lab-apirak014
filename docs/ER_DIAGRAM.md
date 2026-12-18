# book-lab — Database ER Diagram

Source of truth: `database/migrations/001_schema.sql` (tables, constraints, indexes) and `002_seed_categories.sql` (Dewey categories).

```mermaid
erDiagram
  USERS ||--|| USER_PROFILES : "has"
  USERS ||--|| USER_ADDRESSES : "has"
  USERS ||--o{ SESSIONS : "owns"
  USERS ||--o{ FAVORITES : "marks"
  USERS ||--o{ BORROW_TRANSACTIONS : "requests"
  USERS ||--o{ AUDIT_LOGS : "performs"
  USERS ||--o{ PASSWORD_RESET_RECORDS : "receives"
  USERS ||--o{ CHAT_CONVERSATIONS : "opens"
  USERS ||--o{ CHAT_MESSAGES : "sends"
  USERS ||--o{ CHAT_ATTACHMENTS : "uploads"

  BOOK_CATEGORIES ||--o{ BOOKS : "classifies"
  BOOKS ||--o{ BOOK_COPIES : "has physical copies"
  BOOKS ||--o{ BORROW_TRANSACTIONS : "is borrowed in"
  BOOKS ||--o{ FAVORITES : "is marked in"

  BORROW_TRANSACTIONS ||--|| BORROW_REQUESTS : "stores request form"
  BORROW_TRANSACTIONS ||--o| RETURN_REQUESTS : "has return request"
  BORROW_TRANSACTIONS }o--o| BOOK_COPIES : "reserves / uses"
  BORROW_TRANSACTIONS }o--o| USERS : "approved / handed over / rejected by"

  CHAT_CONVERSATIONS ||--o{ CHAT_MESSAGES : "contains"
  CHAT_MESSAGES ||--o{ CHAT_ATTACHMENTS : "carries"

  USERS {
    bigint id PK
    varchar username UK
    varchar password_hash
    enum role "USER | STAFF | ADMIN"
    enum status "ACTIVE | DISABLED"
    tinyint must_change_password
    datetime last_login_at
    datetime created_at
    datetime updated_at
  }
  USER_PROFILES {
    bigint user_id PK, FK
    varchar display_name
    varchar full_name
    varchar phone
    varchar email
    date birth_date
    varchar avatar_path
  }
  USER_ADDRESSES {
    bigint user_id PK, FK
    varchar subdistrict
    varchar district
    varchar province
    varchar postal_code
  }
  BOOK_CATEGORIES {
    int id PK
    char(3) dewey_code UK
    varchar name_th
    varchar name_en
  }
  BOOKS {
    bigint id PK
    varchar isbn UK
    varchar title
    varchar author
    varchar publisher
    smallint published_year
    int category_id FK
    text description
    decimal price
    varchar cover_path
    enum status "ACTIVE | INACTIVE"
    bigint created_by FK
    datetime created_at
    datetime deleted_at
  }
  BOOK_COPIES {
    bigint id PK
    bigint book_id FK
    varchar copy_code UK
    enum status "AVAILABLE | RESERVED | BORROWED | INACTIVE"
  }
  BORROW_TRANSACTIONS {
    bigint id PK
    varchar transaction_code UK "BL-YYYY-NNNNNN"
    bigint user_id FK
    bigint book_id FK
    bigint copy_id FK
    enum status "PENDING | APPROVED | BORROWED | RETURN_PENDING | RETURNED | REJECTED"
    decimal book_price_snapshot
    date borrow_date
    date due_date
    datetime requested_at
    datetime approved_at
    bigint approved_by FK
    datetime handed_over_at
    bigint handed_over_by FK
    datetime rejected_at
    bigint rejected_by FK
    varchar rejection_reason
    datetime returned_at
    int late_days
    decimal late_fee
  }
  BORROW_REQUESTS {
    bigint id PK
    bigint transaction_id UK, FK
    varchar borrower_full_name
    varchar borrower_phone
    varchar subdistrict
    varchar district
    varchar province
    varchar postal_code
  }
  RETURN_REQUESTS {
    bigint id PK
    bigint transaction_id UK, FK
    datetime requested_at "member request time"
    datetime confirmed_at "staff receipt time"
    bigint confirmed_by FK
    int late_days
    decimal late_fee
    varchar note
  }
  FAVORITES {
    bigint user_id PK, FK
    bigint book_id PK, FK
    datetime created_at
  }
  CHAT_CONVERSATIONS {
    bigint id PK
    bigint user_id UK, FK
    datetime updated_at
  }
  CHAT_MESSAGES {
    bigint id PK
    bigint conversation_id FK
    bigint sender_id FK
    text body
    datetime read_at
    datetime created_at
  }
  CHAT_ATTACHMENTS {
    bigint id PK
    bigint conversation_id FK
    bigint message_id FK
    bigint uploader_id FK
    varchar original_name
    varchar stored_path
    varchar mime_type
    int size_bytes
    enum kind "IMAGE | VIDEO"
  }
  SESSIONS {
    char(64) id PK "SHA-256 of cookie token"
    bigint user_id FK
    char(64) csrf_token
    varchar ip_address
    varchar user_agent
    datetime created_at
    datetime last_seen_at
    datetime expires_at
  }
  LOGIN_ATTEMPTS {
    bigint id PK
    enum identifier_type "USERNAME | IP"
    varchar identifier
    tinyint success
    datetime created_at
  }
  PASSWORD_RESET_RECORDS {
    bigint id PK
    bigint user_id FK
    bigint admin_id FK
    datetime created_at
  }
  AUDIT_LOGS {
    bigint id PK
    bigint actor_id FK
    varchar action
    varchar resource_type
    varchar resource_id
    varchar previous_state
    varchar new_state
    json metadata
    varchar ip_address
    datetime created_at
  }
```

## Inventory model

- A **book** is a title record. Each physical item is a row in **book_copies**.
- `available_copies` = copies with status `AVAILABLE`.
- `RESERVED` copies belong to an `APPROVED` transaction not yet handed over.
- `BORROWED` copies belong to a `BORROWED` or `RETURN_PENDING` transaction.
- `INACTIVE` copies are excluded from totals; they are never hard-deleted because transactions reference them.
- Borrow request → no copy change. Approve → copy `AVAILABLE → RESERVED` under row locks. Confirm handover → `RESERVED → BORROWED`. Confirm return → `BORROWED → AVAILABLE`.

## Transaction state machine

```
Borrow:  PENDING ──approve──▶ APPROVED ──confirm-borrow──▶ BORROWED ──return-request──▶ RETURN_PENDING ──confirm-return──▶ RETURNED
           └──reject──▶ REJECTED
```

## Time and fee policy

- All `DATETIME` values are stored in UTC (`SET time_zone = '+00:00'` on every connection).
- Borrow/due dates are calendar dates in `Asia/Bangkok`.
- Late fee at return confirmation: `max(0, daysBetween(due_date, Bangkok date of confirmed_at)) × 25 THB`, stored permanently in `return_requests.late_fee` and `borrow_transactions.late_fee` with `late_days`.
- `borrow_transactions.book_price_snapshot` preserves the price at request time for damage/loss reference. Historical fees are never recalculated from current book prices.
- `return_requests.requested_at` (member) and `return_requests.confirmed_at` (staff) are separate columns and are never substituted for each other.
