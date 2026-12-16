# AGENTS.md

## What this repo actually runs
- Production is **not** the Laravel app: it is one Node process (Express API + built React SPA) from `server.ts` → `dist/server.cjs`, run by systemd as `karovitaprice`, behind Caddy at `app.karovita.ir` → `127.0.0.1:3000`.
- `server/` = TypeScript backend; `src/` = React 18 frontend (`index.html` → `src/main.jsx`).
- `backend/` (Laravel 11) and `public/api/*.php` are legacy and unused by the live app. The README's Laravel/MySQL instructions are stale; trust `package.json`, `server.ts`, `vite.config.ts`, `ops/`, `deploy.sh`.
- Node 22 + npm. Use `package-lock.json` (`npm ci`); `bun.lock` is not used by CI.

## Commands
- Install: `npm ci`
- Dev: `npm run dev` → a single Express server on `PORT` (default **3000**) with Vite middleware mode (API + SPA + HMR on the same port). The `3100`/`5173` comments in `vite.config.ts` are stale; there is no separate Vite dev script.
- Build / main verification: `npm run build` (Vite → `dist/`, then esbuild `server.ts` → `dist/server.cjs`).
- Prod start: `NODE_ENV=production npm start`. Without `NODE_ENV=production` it boots Vite dev middleware instead of serving `dist/`.
- Tests: `npx tsx --test test/*.test.js`; single file: `npx tsx --test test/subscriptionPeriod.test.js`. `node --test` fails (`ERR_UNKNOWN_FILE_EXTENSION`) because tests import `.ts` files directly.
- Ad-hoc checks: `npx tsx scripts/verify-*.ts` (assert-based scripts, not a test runner).
- No lint or typecheck script exists. CI (`.github/workflows/ci.yml`) only runs `npm ci && npm run build` on PRs/pushes to `main`; run `npm run build` before pushing.

## Data & persistence (easy to get wrong)
- No SQL/ORM in the live app. `server/db.ts` is a singleton (`export const db = new Database()`) with in-memory arrays persisted to `data/db.json` under `process.cwd()`.
- Every mutation must call `db.saveToFile()` (alias `db.save()`), or it is lost on restart. Follow existing patterns in `server/routes.ts` and `server/affiliate/*`.
- `data/db.json` is gitignored, contains real data, and is the **live production DB** on the server. Deploy backs it up and never overwrites it. Never commit it.
- `scripts/seed-affiliate-test.ts` writes to the real `data/db.json` and resets the admin password to `secret123`. Never run it against production; back up locally first.

## Backend map
- `server/routes.ts` is one ~5.5k-line router with core API/auth logic (`JWT_SECRET = process.env.APP_KEY || 'secret_key_owj_abri_123'`, 30-day Bearer tokens). Add core endpoints here.
- Affiliate/reseller/agency, referral, and Odoo integration live in `server/affiliate/*`, mounted at the bottom of `server/routes.ts` via `createAffiliateRouter`. Referral counting is in `server/referralService.ts`.
- Frontend: SPA with `BrowserRouter` in `src/main.jsx`; API client `src/services/api.js`; token storage (cookie + localStorage) `src/services/authStorage.js`; admin UI in `src/components/Admin/`.

## Gotchas
- `vite.config.ts` sets `emptyOutDir: false`, so old hashed bundles accumulate in `dist/`; after building, confirm `dist/index.html` references the new `index-*.js`.
- `dist/server.cjs` is built with `--packages=external`: `node_modules` must exist at runtime.
- UI is Persian/RTL; keep user-facing copy Persian.
- `.env` is never committed; production env is `/opt/karovitaprice/.env`, and `.env.example` holds dev/placeholder values only.
- `.antigravity-rules.md` (Superpowers workflow) is the repo's generic agent convention. There is no React test harness, so tests are limited to pure logic under `test/`.

## Deploy (manual, after merge)
- Workflow in `DEPLOY.md`: branch from `main` → PR → CI → merge (`main` is protected). **Merging does not deploy.**
- On the server: `ssh karovita-server '/opt/karovitaprice/deploy.sh'` (back up `data/db.json` → `git pull --ff-only origin main` → `npm ci` → `npm run build` → restart service → ping).
- Verify: `curl -s https://app.karovita.ir/api/ping` and `systemctl is-active karovitaprice`.
