# book-lab — Security Checklist

Status legend: ✅ implemented and covered by code review or unit tests · ✅* implemented, but database-backed verification needs the Docker stack (not run in this session) · ⚠️ limitation noted.

## Authentication

- ✅ Argon2id password hashing (`argon2` 0.45, memory 19 MiB, time cost 2, parallelism 1). No plaintext passwords anywhere.
- ✅ Server-side sessions stored in MariaDB `sessions`; only SHA-256 hash of the cookie token is stored.
- ✅ Cookie: `HttpOnly`, `SameSite=Lax`, `Path=/`; `Secure` is controlled by `COOKIE_SECURE` for HTTPS deployments.
- ✅ Session token never stored in LocalStorage (CSRF token is kept only in memory).
- ✅ Idle timeout (`SESSION_IDLE_MINUTES`, default 30) and absolute expiration (`SESSION_ABSOLUTE_HOURS`, default 12; `SESSION_REMEMBER_DAYS` for "remember me").
- ✅ Logout deletes the session row on the server and clears the cookie.
- ✅ Changing a password deletes all other sessions of the account. Admin reset deletes all sessions of the target account.
- ✅ Login rate limiting per username and per IP: 5 failures in 15 minutes → temporary lockout (`429 TOO_MANY_ATTEMPTS`).
- ✅ Unknown username, wrong password and disabled account return the same generic `401 INVALID_CREDENTIALS`; dummy Argon2 verify burns comparable time for unknown users.
- ✅ Temporary passwords from admin reset: 16 chars, mixed case, digits, symbols, `crypto.randomInt`; hash stored only; shown once in the response; never in audit logs.

## Authorization (RBAC)

- ✅ `requireAuth` on every non-public router; `requireRole('STAFF','ADMIN')` on `/api/staff/*`; `requireRole('ADMIN')` on `/api/admin/*`.
- ✅ Member resources filter by `user_id = req.auth.userId`: transactions list/detail/return-request, favorites, profile, chat, avatar.
- ✅ Accessing another member's transaction returns `404` (no existence leak). Accessing another member's chat attachment returns `404`.
- ✅ Staff chat verifies the target user exists; messages are attached to that member's single `chat_conversations` row.
- ✅ Admin protections: cannot change own role or disable own account; cannot remove the last active administrator.
- ✅ Frontend hides unavailable actions, but every rule above is enforced on the backend.
- ✅* Unauthorized API calls, IDOR and privilege escalation scenarios are listed in the manual test plan (README) — not executed here because the Docker daemon was not running.

## API security

- ✅ Parameterised queries everywhere (`pool.query(sql, params)` / `conn.query(sql, params)`).
- ✅ SQL identifiers (sort columns, update columns) come from explicit static allowlists/literal lists.
- ✅ `LIKE` input escapes `%`, `_` and `\\` and uses `ESCAPE '\\'`.
- ✅ Zod validation on bodies/queries; numeric IDs parsed and bounds-checked.
- ✅ Request body limit 256 KB for JSON; `multipleStatements: false` on the MySQL pool.
- ✅ CSRF: unsafe methods reject a mismatched `Origin`; authenticated requests require the per-session `X-CSRF-Token` compared in constant time.
- ✅ CORS restricted to `FRONTEND_ORIGIN` with credentials; API is also served same-origin through nginx.
- ✅ Helmet security headers, `X-Powered-By` disabled; nginx adds `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`.
- ✅ Central error handler never returns SQL errors, stack traces or credentials; unknown errors are logged server-side only.
- ✅ Response DTOs never include `password_hash`, session tokens, CSRF secrets of other users, or internal file paths.
- ✅ Uploads: MIME type validated from magic bytes (JPEG/PNG/GIF/WebP images; MP4/WebM video), per-type size limits (5 MB image / 25 MB video), max 4 files per message, random `base64url` filenames, stored outside the web root (Docker volume `uploads_data`), path traversal blocked by `resolveUploadPath`.
- ✅ Attachment URLs require authentication and conversation permission checks.
- ✅ React escapes rendered text; no `dangerouslySetInnerHTML` is used; attachment responses carry `nosniff` and a sandbox CSP.

## Secrets and configuration

- ✅ All credentials and settings come from environment variables (`.env`, git-ignored); `.env.example` contains placeholders only.
- ✅ Database port is not published to the host; phpMyAdmin and the frontend bind to `127.0.0.1` only.
- ✅ No hardcoded users or passwords; the first administrator is created with a dedicated CLI script using a password you provide.

## Audit logging

- ✅ `audit_logs` records actor, action, resource type/id, previous/new state, metadata, IP, user agent, timestamp.
- ✅ Logged events: `LOGIN`, `LOGOUT`, `LOGIN_FAILED`, `PASSWORD_CHANGED`, `PASSWORD_RESET`, `PROFILE_UPDATED`, `AVATAR_UPDATED`, `BOOK_CREATED`, `BOOK_UPDATED`, `BOOK_DEACTIVATED`, `BOOK_COVER_UPDATED`, `COPIES_ADDED`, `COPY_REMOVED`, `BORROW_REQUESTED`, `BORROW_APPROVED`, `BORROW_REJECTED`, `BORROW_HANDED_OVER`, `RETURN_REQUESTED`, `RETURN_CONFIRMED`, `USER_CREATED`, `USER_UPDATED`, `ADMIN_BOOTSTRAPPED`.
- ✅ Passwords, session tokens and temporary passwords are never written to audit metadata.
- ✅ Audit logs are read-only in the UI and API (no update/delete endpoint).

## Known limitations

- ⚠️ Chat uses 3-second polling (near-real-time), not WebSockets.
- ⚠️ No damage/loss charge workflow: the book price snapshot is stored for reference, but assessing and recording a damage/loss charge is not implemented.
- ⚠️ No self-service "forgot password" flow (by requirement, the user contacts staff; admins reset from Manage Accounts).
- ⚠️ No email notifications. "Notify staff" means the request appears in the staff queue (polling every 15–20 s).
- ⚠️ Uploaded files are validated by magic bytes and served with `nosniff`, but not virus-scanned.
