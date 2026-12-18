# book-lab — Library Management System

ระบบจัดการห้องสมุดแบบ Full-stack: React + TypeScript (Vite) · Node.js + TypeScript (Express) · MariaDB · phpMyAdmin · Docker Compose

> ทุกฟังก์ชันเชื่อมต่อ Backend และ MariaDB จริง ไม่มี Mock API, ไม่มี Mock Login, ไม่มี LocalStorage เป็นฐานข้อมูล และไม่มีข้อมูลธุรกรรมจำลอง

## Services (Docker Compose)

| Service | Image / Build | Port (host) | Notes |
| --- | --- | --- | --- |
| `frontend` | `./frontend` (Vite build → nginx-unprivileged) | `127.0.0.1:8080` | Serves the SPA and proxies `/api` to the backend (same-origin cookies) |
| `backend` | `./backend` (Node 22, non-root `node`) | internal `:4000` | Express API, runs migrations at startup, health check `/api/health` |
| `database` | `mariadb:11.4` | not published | Persistent volume `db_data`, health check `healthcheck.sh` |
| `phpmyadmin` | `phpmyadmin:5.2` | `127.0.0.1:8081` | DB administration only; **all business logic is in Node.js** |

## Quick start

```bash
# 1. Create your environment file and replace every password
cp .env.example .env
#    edit .env: DB_ROOT_PASSWORD, DB_PASSWORD (use long random values)
#    FRONTEND_ORIGIN must equal the URL you open in the browser (default http://localhost:8080)
#    If port 8080 is already taken (some Docker Desktop installs use it), set
#    FRONTEND_PORT=8090 and FRONTEND_ORIGIN=http://localhost:8090 in .env

# 2. Build and start all services
docker compose up -d --build

# 3. Check status (all services should become healthy)
docker compose ps

# 4. Create the first administrator (choose a strong password yourself)
docker compose exec backend node dist/scripts/create-admin.js \
  --username admin --name "System Administrator" --password "ChangeMe-Use-A-Strong-One-2026"

# 5. Optional: seed a real starter catalog (no fake users/transactions)
docker compose exec backend node dist/scripts/seed-books.js
```

Open http://localhost:8080 and sign in with the administrator account. phpMyAdmin: http://127.0.0.1:8081 (log in with the `DB_USER` / `DB_PASSWORD` values from `.env`).

**Change the admin password after the first login** (Profile → Change password), or pass a password only through a shell you control. For non-interactive use, set `ADMIN_INITIAL_PASSWORD` in the environment instead of `--password`.

### Local development (optional, without Docker)

```bash
# Backend (requires a reachable MariaDB; for local dev set FRONTEND_ORIGIN=http://localhost:5173)
cd backend && npm install
DB_HOST=127.0.0.1 DB_USER=booklab DB_PASSWORD=... DB_NAME=booklab npm run dev

# Frontend (Vite dev server proxies /api → http://127.0.0.1:4000)
cd frontend && npm install && npm run dev
```

## Operations

| Task | Command |
| --- | --- |
| Start | `docker compose up -d` |
| Stop (keeps volumes) | `docker compose down` |
| Restart | `docker compose restart` |
| Logs | `docker compose logs -f backend` / `docker compose logs -f frontend` |
| Status | `docker compose ps` |
| Migrations | run automatically on backend start; manual: `docker compose exec backend node dist/db/migrate.js` |
| Backup DB | `./scripts/backup.sh` (writes `backups/booklab-YYYYMMDD-HHMMSS.sql`) |
| Restore DB | `./scripts/restore.sh backups/<file>.sql` (asks for `RESTORE` confirmation) |
| Create admin | `docker compose exec backend node dist/scripts/create-admin.js --username <name> --name "<display>" --password "<strong>"` |
| Seed catalog | `docker compose exec backend node dist/scripts/seed-books.js` |

- Database data lives in the named volume `book-lab_db_data`; uploaded files live in `book-lab_uploads_data`. `docker compose down` never deletes them. **Never run `docker compose down -v` without a verified backup.**
- Migrations are tracked in `schema_migrations`; files in `database/migrations/` are applied once, in order.

## Environment variables (`.env`)

| Variable | Purpose |
| --- | --- |
| `DB_ROOT_PASSWORD`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | MariaDB credentials |
| `PORT` (4000), `HOST` (127.0.0.1 local / 0.0.0.0 in Docker) | Backend bind |
| `UPLOAD_DIR` (`/app/uploads` in Docker) | Private upload storage (covers, avatars, chat files) |
| `MIGRATIONS_DIR` | Migration SQL directory (mounted read-only from `database/migrations`) |
| `MAX_UPLOAD_MB` (25) | Video / multipart size ceiling |
| `SESSION_IDLE_MINUTES` (30), `SESSION_ABSOLUTE_HOURS` (12), `SESSION_REMEMBER_DAYS` (7) | Session policy |
| `COOKIE_SECURE` (false) | Set `true` behind HTTPS |
| `FRONTEND_ORIGIN` | Allowed CORS origin and CSRF `Origin` check |
| `FRONTEND_PORT` (8080), `PMA_PORT` (8081) | Host ports bound to `127.0.0.1` |

## Feature status

### Implemented and connected (frontend ↔ API ↔ MariaDB)

| Module | Details |
| --- | --- |
| Authentication | Login/logout/me, Argon2id, server sessions with idle + absolute timeout, HttpOnly SameSite cookie, CSRF token, Origin check, 5-attempt username/IP lockout, forced password change after admin reset |
| Profile & Settings | Avatar upload, display name, full name, phone, email, birth date, address, change password, logout |
| Book Catalog | Single search field (title / author / ISBN, partial, case-insensitive via utf8mb4_unicode_ci), 10 Dewey categories, category rails (horizontal scroll) + paginated grid, sort, live availability, book detail, covers |
| Favorites | Add/remove/list, ownership enforced |
| Borrowing | Request form with profile auto-fill, max 7 days, confirmation dialog with the 25 THB/day and current-price notice, `PENDING` request, transaction code `BL-YYYY-NNNNNN`, price snapshot |
| My Borrowing | Active transactions by status, days left / overdue, live late-fee preview, return request with confirmation |
| Borrow History | Completed/rejected transactions, search by code, sort, final fee and return date |
| Staff Dashboard | Real counts: titles, copies (available/reserved/borrowed), members, pending requests/returns, overdue, recent audit activity |
| Manage Books | Add/edit, cover upload, add copies, list/remove available copies, deactivate (soft delete, blocked when active transactions exist), search/filter/pagination |
| Queue (Requests & Returns) | Approve (reserves a copy), reject with required reason, confirm handover (copy → borrowed), confirm return (fee finalized, copy → available) — all with row locks and audit logs |
| Transaction History | Default 20 latest, search code, status filter, single-day or range date filter, operator filter, "Show 100 per page", pagination |
| Chat | Member ↔ staff, text, images and videos, polling every 3 s, read status, unread counts, member search for staff, authorized attachment streaming |
| Manage Accounts (Admin) | Create/edit accounts, roles, enable/disable, reset password with one-time strong temporary password + copy button, self/last-admin protections |
| Audit Logs (Admin) | Read-only, filters by action and date range |
| i18n | Thai / English via i18next per module, instant switch, locale date/number/currency formatting |
| Theme | Light / Dark / System, persisted, CSS design tokens |

### Not implemented (clearly unfinished)

- **Real-time websockets**: chat is near-real-time with 3-second polling, not push.
- **Damage / loss charge workflow**: `book_price_snapshot` is stored, but staff cannot record a damage/loss assessment or charge.
- **Self-service password reset / email**: by requirement the user contacts staff; admin resets passwords.
- **Fine payment tracking**: fees are calculated and stored on the transaction; there is no payment/paid status.
- **Push/email notifications**: staff see new requests in their queue (polled); the member sees status changes in My Borrowing.

## Testing performed

Executed in this environment (Node 24, npm 11):

| Check | Result |
| --- | --- |
| `backend`: `tsc --noEmit` / `npm run build` | ✅ pass |
| `backend`: `npm test` (8 unit tests: late fee, Bangkok date handling, temporary password strength, token hashing/compare, magic-byte file detection, LIKE escaping, availability computation) | ✅ 8/8 pass |
| `frontend`: `tsc --noEmit` | ✅ pass |
| `frontend`: `npm run build` (Vite production build) | ✅ pass |
| `docker compose config` validation | ✅ pass |
| `docker compose up -d --build` (all 4 services healthy, migrations applied to MariaDB 11.4) | ✅ pass |
| API + browser checks: login/logout, RBAC (403 for wrong role), borrow request → approve → handover → return request → confirm return, late-fee preview, staff dashboard and history filters, Thai/English UI, light/dark theme | ✅ pass |

The checklist below lists deeper checks (lockout, concurrency, uploads, persistence) you can run on your own machine after `docker compose up -d --build`:

### Manual verification checklist (after startup)

1. **Auth**: log in as admin; wrong password ×5 → lockout message; logout → session row deleted; restart backend → still logged out; idle timeout works.
2. **Accounts**: admin creates a member & staff (temporary change-password flow at first login); reset password → temp password shown once, old sessions invalidated, copy button works; cannot disable self / demote last admin.
3. **Books**: staff adds a book with 2 copies, uploads a cover (reject a `.txt` renamed to `.jpg`), adds copies, removes an available copy, edits, deactivates; ISBN duplicate rejected.
4. **Borrow flow**: member requests a book (validation: due ≤ 7 days, past date rejected, duplicate blocked). Staff approves → copy becomes `RESERVED`, available count drops; confirm handover → `BORROWED`. A second member gets `BOOK_UNAVAILABLE` when no copies are free.
5. **Return flow**: member clicks Request return → `RETURN_PENDING` with `returnRequestedAt`; staff confirms → `RETURNED`, copy available again, `returnConfirmedAt` differs from request time; overdue case stores `late_days`/`late_fee` (25 THB/day).
6. **History filters**: single-day filter, range filter, operator filter, status filter, transaction code search, pagination, 100 per page.
7. **Security (direct HTTP, e.g. curl/Postman with a member session)**: `GET /api/admin/users` → 403; `GET /api/transactions/<other id>` → 404; another member's attachment → 404; `POST` without `X-CSRF-Token` → 403; foreign `Origin` → 403; SQLi/XSS payloads in search and chat are treated as text; upload `.exe`/fake image → 415.
8. **Concurrency**: two staff approve two pending requests for a book with one free copy → only one succeeds; repeated approve/confirm on the same transaction → `409 INVALID_STATE`.
9. **Persistence**: restart containers (`docker compose restart`, then `docker compose down && docker compose up -d`) → data, covers and chat files remain.
10. **UI**: desktop, tablet, mobile layouts; light/dark; Thai/English switch; loading, empty, error and no-results states.

## Project structure

```
book-lab/
├─ docker-compose.yml        # frontend, backend, database, phpmyadmin + volumes + health checks
├─ .env.example              # placeholders only — copy to .env
├─ database/migrations/      # 001_schema.sql, 002_seed_categories.sql (applied by backend)
├─ backend/                  # Express + TypeScript API
│  ├─ src/config.ts          # env configuration
│  ├─ src/db/                # pool (UTC), migration runner
│  ├─ src/middleware/        # sessions, auth/RBAC, CSRF
│  ├─ src/routes/            # auth, profile, books, favorites, transactions, chat, staff, staffBooks, admin
│  ├─ src/services/          # passwords, audit, book queries, transaction mapping, chat
│  ├─ src/utils/             # dates (Bangkok), crypto, validation, files, SQL escaping
│  ├─ src/scripts/           # create-admin, seed-books
│  └─ tests/                 # unit tests (node:test)
├─ frontend/                 # React + TS + Vite + Tailwind + TanStack Query + i18next
│  ├─ src/components/        # AppShell, BookCard, BookCover, BorrowModal, ChatThread, ui, Toast, Controls
│  ├─ src/pages/             # Login, Catalog, BookDetail, MyBorrows, Favorites, History, Chat, Profile, staff/*, admin/*
│  ├─ src/locales/{en,th}/   # per-module translation files
│  └─ nginx.conf             # SPA + /api reverse proxy
├─ scripts/                  # backup.sh, restore.sh
└─ docs/                     # API.md, ER_DIAGRAM.md, SECURITY.md
```

## Documentation

- [docs/API.md](docs/API.md) — endpoints, permissions, error codes, state rules
- [docs/ER_DIAGRAM.md](docs/ER_DIAGRAM.md) — ER diagram, inventory model, state machine, fee policy
- [docs/SECURITY.md](docs/SECURITY.md) — security checklist and known limitations
