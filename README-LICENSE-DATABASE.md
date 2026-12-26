# BLACKVEIL License Manager 1.9.2

## New in this build
- SQLite-backed license storage with one-time import of the legacy `data/database.json`.
- Admin password login with an HttpOnly, SameSite=Strict session cookie (8-hour session).
- On first start, a random Admin password is created at `data/admin.password` with owner-only file permissions and printed once to the server console. Save it securely. Alternatively set `ADMIN_PASSWORD` and a stable `ADMIN_SESSION_SECRET` in your environment.
- Batch key generation (up to 50 per request), search/filter, extend, revoke/reactivate, delete, and device unbinding.
- Per-license device limit from 1 to 20; first device binding is enforced on redemption. Each device can be individually unbound in Admin.
- Dashboard counts, security/license audit log, and rate limits for Admin and redemption endpoints.
- Client version endpoint at `/api/client/version`; configure `BLACKVEIL_LATEST_VERSION` and optionally `BLACKVEIL_RELEASE_URL` to publish an update notice.

## Requirements and start
- Node.js 22.5+ (uses built-in `node:sqlite`).
- `npm start`.
- Admin panel: `http://localhost:3000/admin`.
- Client portal: `http://localhost:3000/`.

## Environment variables
- `PORT`: listen port (default `3000`).
- `ADMIN_PASSWORD`: optional explicit Admin password. If omitted, `data/admin.password` is used/created.
- `ADMIN_SESSION_SECRET`: set a stable random secret in production so signed sessions are secure and consistent between restarts.
- `SQLITE_PATH`: optional absolute path for SQLite database.
- `BLACKVEIL_LATEST_VERSION`: latest version displayed by the client (defaults to this server build).
- `BLACKVEIL_RELEASE_URL`: optional trusted release/download URL shown in the update notice.

## Upgrade notes
1. Stop the server.
2. Back up `data/` including `licenses.sqlite`, `database.json`, and `admin.password`.
3. Extract the update over the project root. This archive contains project-relative paths and does not wrap files in an extra parent directory.
4. Run `npm install` if dependencies changed, then `npm start`.
5. Keep `data/licenses.sqlite` and `data/admin.password`; do not replace them with copies from the ZIP. Do not expose the Admin panel over the public internet without HTTPS and a strong password.

## Security notes
- Admin APIs require a signed session. Login attempts and Admin requests are rate limited.
- Set `ADMIN_PASSWORD` and `ADMIN_SESSION_SECRET` in the service environment for production. Use HTTPS behind a correctly configured reverse proxy.
- Device identifiers are provided by the client and can be spoofed by a modified client; HWID binding is not hardware-backed attestation.
- SQLite is the live store; `data/database.json` is retained as a legacy backup and is not updated after migration.


## Admin theme
The admin panel includes a Dark/Light mode toggle. The selected theme is saved in the current browser only. Admins can permanently delete all audit log history from the audit panel; this action requires confirmation.
