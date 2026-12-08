# alxorezmiy — architecture map (audit input)

Snapshot: git HEAD `d48e458`. Language: English. Paths relative to repo root. No secret values are recorded here.
Scope exclusions: node_modules, build output, package-lock internals, `.claude/skills/**` (dev tooling only, 3rd-party skill docs), `docs/superpowers/**` (migration notes, markdown).

## 1. Architecture overview

Request path:

```
Client -> Cloudflare edge (custom domain only; workers_dev=false, preview_urls=false)
  -> worker.ts  (fetch handler)
       - per-request CSP nonce (x-nonce header to Next; CSP set on HTML responses)
       - security headers (HSTS, XFO, nosniff, Referrer, Permissions-Policy) on every response
       - edge cache (caches.default) for GET: /{uz|ru|kk|en}(/...), /api/public/*, /sitemap.xml
         key = /__cache/v<cache_version>/<sha1(RSC headers)><path+query>; TTL 1800 s; only status 200
         D1 `cache_version.v` read (5 s memo); admin writes bump it (bumpCacheVersion) = instant invalidation
         on HIT old nonce is string-replaced with the new one in text/html / text/x-component
  -> .open-next/worker.js (OpenNext adapter, open-next.config.ts = default, no incremental cache/ISR)
  -> Next 15 middleware (src/middleware.ts): next-intl locale routing ONLY.
       matcher excludes api, admin, media, cdn-cgi, _next, any path with a dot -> NO auth in middleware
  -> App Router: [locale] pages (force-dynamic, read D1 per request), /admin/* (server layout guard),
     /api/* route handlers (auth done inside each handler), /media/* (R2 proxy)
  -> Bindings: DB (D1), MEDIA (R2), FORM_LIMITER / LOGIN_LIMITER (Workers Rate Limiting), ASSETS
```

Caching layers: (1) Worker Cache API (above); (2) React `cache()` per-request memo in `src/lib/db/queries.ts`, `getSessionUser`; (3) `/media/*` immutable 1y headers (route + R2 object metadata); (4) `public/_headers` for static assets (`/_next/static/*` immutable, `/assets/*` 7d, `/sw.js` no-cache); (5) browser PWA service worker (next-pwa, Workbox): CacheFirst for Google Fonts and `/media/` + `/cdn-cgi/image/`, NetworkOnly for `/api/*`; admin chunks excluded from precache; (6) Cloudflare Image Resizing `/cdn-cgi/image/` (only when NEXT_PUBLIC_IMAGE_RESIZING=1; currently 0 in `.env.production`).
Note: security headers are set in three places (worker.ts, next.config.mjs `headers()`, public/_headers); CSP only in worker.ts (nonce + `strict-dynamic`, with `https:` and `'unsafe-inline'` fallbacks in script-src; `style-src 'unsafe-inline'`).

## 2. Modules (files / lines, `wc -l` on text sources)

| Directory | Files | Lines | Notes |
|---|---|---|---|
| worker.ts | 1 | 175 | Worker entry, CSP, edge cache |
| src/middleware.ts | 1 | 11 | next-intl only |
| src/app/[locale] | 15 | 1346 | public pages + layout/error/not-found |
| src/app/admin | 14 | 3230 | login + 9 panel pages (client-heavy) |
| src/app/api | 16 | 761 | all API route handlers |
| src/app/media | 1 | 26 | R2 proxy |
| src/app (root: layout, robots, sitemap, not-found, global-error) | 5 | 249 | |
| src/lib (top level) | 11 | 939 | admin-api (client), cf, email, http, rate-limit, turnstile, media, seo, utils, fonts, image-loader |
| src/lib/auth | 3 | 424 | approval.ts 250, session.ts 158, reauth.ts 16 |
| src/lib/db | 5 | 703 | admin-crud 298, queries 174, schema 157, rows 48, cache 26 |
| src/lib/telegram | 2 | 268 | bot.ts 87, updates.ts 181 |
| src/components | 61 | 5289 | admin 20 (1741), ui 13 (1116), layout 11 (803), home 8 (505), news 3, others 1 each |
| src/contexts, i18n, types | 2 / 2 / 3 | 182 / 29 / 132 | AuthContext, ThemeContext, routing/request |
| src/messages | 4 | 1516 | uz/ru/en/kk JSON |
| src/styles | 4 | 4829 | CSS |
| migrations | 2 | 200 | 0001_init.sql, 0002_telegram_login.sql |
| scripts | 3 | 650 | create-admin.mjs 74, setup-bot.mjs 98, test-auth.cjs 478 |
| public | 5 | 54 | _headers, manifest.json, assets/ (images, icons; generated sw.js is gitignored) |
| Config | - | - | wrangler.jsonc, open-next.config.ts, next.config.mjs, cloudflare-env.d.ts (generated), .env.production, .dev.vars.example, eslint/prettier/tsconfig |
| Docs/other | - | - | README.md 168, IMPROVEMENT_PLAN.md 189, docs/superpowers/*, .claude/skills (dev tooling) |

## 3. Entry points

- `worker.ts` (wrangler `main`): the only `fetch` handler. NO `scheduled`, NO `queue`, no Durable Objects, no cron triggers in wrangler.jsonc. Expired sessions / login_requests are purged opportunistically inside `createSession` / `createApproval` (no cron).
- `src/middleware.ts`: next-intl locale middleware (localePrefix always; locales uz, ru, kk, en; default uz).
- Next config: `next.config.mjs` (next-intl plugin, next-pwa, custom image loader `src/lib/image-loader.ts`, security headers, redirect `/news/:id` -> `/uz/news/:id`).
- `scripts/` (manual, Node):
  - `create-admin.mjs`: inserts admin (telegram_id) into D1 through `wrangler d1 execute` (needs --local or --remote).
  - `setup-bot.mjs`: calls Telegram `setWebhook` (secret_token = HMAC-SHA256(token,"alxorezmiy-webhook")) with `NEXT_PUBLIC_SITE_URL`/webhook URL; `--check` is read-only. Reads `TELEGRAM_BOT_TOKEN` from process env.
  - `test-auth.cjs`: `node --test` suite for the auth flow (npm run test:auth).

## 4. Routes

Locale prefix always; `[locale]` in {uz, ru, kk, en}. All public pages `force-dynamic`, no auth, edge-cached by worker.ts.

### 4.1 Public pages (src/app/[locale]/**)
| Path | File | Purpose |
|---|---|---|
| /[locale] | [locale]/page.tsx | home |
| /[locale]/about, /directions, /teachers, /achievements, /faq, /gallery | [locale]/<name>/page.tsx | static info + D1 content |
| /[locale]/admission | [locale]/admission/page.tsx | admission info + application form (client, posts /api/apply) |
| /[locale]/contact | [locale]/contact/page.tsx | contact form (posts /api/send-message) |
| /[locale]/news, /[locale]/news/[id] | news/page.tsx, news/[id]/page.tsx | list + detail (published only, via queries.ts) |
| /[locale]/[...rest] | [...rest]/page.tsx | catch-all -> notFound() |
| /sitemap.xml, /robots.txt | app/sitemap.ts, app/robots.ts | SEO (sitemap force-dynamic, edge cached) |
| /manifest.json, /sw.js | public/ | PWA (sw.js generated at build) |

### 4.2 Admin pages (src/app/admin/**)
Auth: `/admin/(panel)/layout.tsx` calls `getSessionUser()`; no session -> redirect `/admin/login`. Middleware does not cover /admin.
| Path | File | Purpose |
|---|---|---|
| /admin/login | admin/login/page.tsx + LoginForm.tsx | Telegram login UI (no auth) |
| /admin | (panel)/page.tsx | dashboard (counts) |
| /admin/news, /teachers, /olympiad, /faq, /gallery | (panel)/<name>/page.tsx | content CRUD (client, uses /api/admin/data/*, /api/admin/upload) |
| /admin/applications, /admin/messages | (panel)/<name>/page.tsx | view/mark/delete PII |
| /admin/settings | (panel)/settings/page.tsx | site settings |
| /admin/users | (panel)/users/page.tsx | admin list/add/remove (reauth for add/remove) |

### 4.3 API routes (16 route files; `requireAdmin` = session + same-origin for non-GET/HEAD)
| Path | Methods | File | Auth | Purpose |
|---|---|---|---|---|
| /api/apply | POST | api/apply/route.ts | no (same-origin, honeypot, FORM_LIMITER 5/60s per IP, Turnstile) | insert `applications`, email admin (Resend) |
| /api/send-message | POST | api/send-message/route.ts | no (same checks) | insert `messages`, email admin |
| /api/public/news | GET | api/public/news/route.ts | no | news pagination cursor (edge cached) |
| /api/public/search | GET | api/public/search/route.ts | no | search index per locale (edge cached) |
| /api/telegram/webhook | POST | api/telegram/webhook/route.ts | secret header `x-telegram-bot-api-secret-token` (HMAC derived from bot token, constant-time compare) | bot updates: /start, approval buttons |
| /api/admin/login | POST, DELETE | api/admin/login/route.ts | no (same-origin, LOGIN_LIMITER 5/60s per IP) | start Telegram login request / cancel it |
| /api/admin/login/poll | POST | api/admin/login/poll/route.ts | no session; browser-bound secret cookie `__Host-ax_login` + request id | poll approval, issues session |
| /api/admin/logout | POST | api/admin/logout/route.ts | same-origin only (no session check; idempotent) | destroy session |
| /api/admin/reauth | POST | api/admin/reauth/route.ts | requireAdmin + LOGIN_LIMITER per admin | Telegram re-confirmation for dangerous ops |
| /api/admin/stats | GET | api/admin/stats/route.ts | requireAdmin | table counts |
| /api/admin/data/[collection] | GET, POST, PATCH | api/admin/data/[collection]/route.ts | requireAdmin | list/create/bulk-update (whitelisted collections) |
| /api/admin/data/[collection]/[id] | PATCH, DELETE | .../[id]/route.ts | requireAdmin | update/delete row (+ R2 file cleanup) |
| /api/admin/settings | GET, PUT | api/admin/settings/route.ts | requireAdmin | site settings JSON (validated keys) |
| /api/admin/upload | POST, DELETE | api/admin/upload/route.ts | requireAdmin | image upload to R2 (magic-byte sniff, 10 MB), delete orphan |
| /api/admin/users | GET, POST | api/admin/users/route.ts | requireAdmin; POST also `isRecentLogin` (<15 min) | list / add admin |
| /api/admin/users/[id] | PATCH, DELETE | api/admin/users/[id]/route.ts | requireAdmin; DELETE also recent login | rename (any admin, any id) / delete admin + sessions |
| /media/[...key] | GET | app/media/[...key]/route.ts | no (public) | R2 object proxy, key regex-validated `^(news\|teachers\|gallery\|misc)/yyyy/hex32.ext$` |

Server actions: none (`grep "use server"` empty). No other route handlers (`route.ts`) exist.

## 5. Auth and roles

- Single role: every row in `admins` is a full admin (no role column, no per-collection permission). Only "dangerous" actions (add/delete admin) need a fresh Telegram verification (`verifiedAt` < 15 min, `src/lib/auth/reauth.ts`). Content CRUD, uploads, settings, PII access need only a valid session.
- Login flow (`src/lib/auth/approval.ts`, `src/lib/telegram/updates.ts`):
  1. Browser POST /api/admin/login -> row in `login_requests` (id, `secret_hash`=sha256 of random cookie secret, 2-digit `code`, 5 min TTL, IP, UA/geo description); cookie `__Host-ax_login` (HttpOnly, Secure, SameSite=Strict, 5 min). Response: id, code, deep link `https://t.me/<bot>?start=<id>`.
  2. Admin opens bot -> webhook `/start <id>` -> bot looks up admin by `telegram_id`; non-admin gets `not_admin` and own Telegram ID; request is bound to first admin who arrives; bot sends 3 numeric buttons + "not me".
  3. Admin taps the number displayed on the website (callback `a:<id>:<n>`; checked `from.id == admin.telegram_id`, pending, not expired) -> status approved/denied.
  4. Browser polls POST /api/admin/login/poll (needs id + cookie secret); on approved: atomic `DELETE ... status='approved'` (single use), `createSession`.
- Session (`src/lib/auth/session.ts`): random 32-byte token in cookie `__Host-ax_session` (HttpOnly, Secure, SameSite=Lax, Path=/); only sha256 stored in `sessions.id`. Idle TTL 12 h (sliding, renewed after 1 h), absolute 7 days (code; migration 0001 comment says 30 days - stale comment). Old session of same browser deleted on login (fixation). `revokeAllSessions` exists; delete-admin removes sessions.
- Reauth: POST /api/admin/reauth creates `kind='reauth'` request bound to current session id; bot DM with buttons; poll updates `sessions.verifiedAt`.
- CSRF: `isSameOrigin` (Sec-Fetch-Site / Origin host) on all POST/PUT/PATCH/DELETE; GET admin APIs rely on cookie SameSite=Lax.
- Where checked: `requireAdmin` (src/lib/http.ts) in every /api/admin/* handler except login, poll, logout; page-level guard in `src/app/admin/(panel)/layout.tsx`. No middleware auth.
- Bootstrapping: first admin only via `scripts/create-admin.mjs` (wrangler d1 execute).
- Webhook auth: `x-telegram-bot-api-secret-token` vs HMAC(bot token); no separate webhook secret; Telegram `update_id` replay not tracked (state transitions are idempotent via `status='pending'` guards).

## 6. Database and integrations

D1 `alxorezmiy-db` (binding DB). All SQL via prepared statements with `.bind`; dynamic identifiers only from whitelist (`src/lib/db/schema.ts`, `ident()`).
| Table | Key columns |
|---|---|
| news | id, category, status(draft/published), image, imageId(R2 key), title_/content_{uz,ru,kk,en}, publishedAt, createdAt, updatedAt |
| teachers | id, name_/subject_{lang}, category, experience, photo, photoId, achievements(JSON), "order" |
| olympiad | id, student, subject, level, place, olympiad_name, year |
| faq | id, category, "order", question_/answer_{lang} |
| gallery | id, url, fileId(R2 key), category, caption_{lang} |
| messages (PII) | id, name, email, subject, message, read, createdAt |
| applications (PII) | id, studentName, phone, grade, message, status(new/contacted/accepted/rejected), read |
| settings | id='main', data JSON (contacts, socials, stats, names) |
| admins | id, telegram_id UNIQUE, name, username, lastLoginAt (0002 recreated; old email/password table dropped) |
| sessions | id=sha256(token), admin_id FK cascade, expiresAt, absoluteExpiresAt, verifiedAt |
| login_requests | id, secret_hash UNIQUE, kind(login/reauth), code, admin_id, session_id, status, ip, client, expiresAt |
| cache_version | id=1, v (edge cache version) |
(`login_failures` and password hashing removed in 0002.)

Query locations: public reads `src/lib/db/queries.ts` (+ `getSettings`); admin CRUD `src/lib/db/admin-crud.ts` (generic over `COLLECTIONS` whitelist; columns, enums, URL-column validation, file cleanup); auth SQL inline in `src/lib/auth/*`, `src/lib/telegram/updates.ts`, `src/app/api/admin/users/**`, `api/admin/settings`; form inserts inline in `api/apply`, `api/send-message`; `worker.ts` reads `cache_version`.

External integrations (outbound only; none contacted during this audit):
| Service | Where | Notes |
|---|---|---|
| Telegram Bot API `https://api.telegram.org` | src/lib/telegram/bot.ts, scripts/setup-bot.mjs | sendMessage, answerCallbackQuery, editMessageText, getMe, setWebhook; token in URL path |
| Cloudflare Turnstile siteverify `https://challenges.cloudflare.com/turnstile/v0/siteverify` | src/lib/turnstile.ts; widget in src/components/ui/Turnstile.tsx | fail-closed in production when secret missing; hostname check against NEXT_PUBLIC_SITE_URL |
| Resend `https://api.resend.com/emails` | src/lib/email.ts | admin notification emails; never throws |
| R2 bucket `alxorezmiy-media` (MEDIA) | api/admin/upload, media route, admin-crud deleteMedia | |
| Workers Rate Limiting FORM_LIMITER (ns 4101, 5/60s), LOGIN_LIMITER (ns 4102, 5/60s) | src/lib/rate-limit.ts | in-memory fallback if binding missing/erroring (per isolate, weak) |
| Google Fonts (CSP/PWA mention), Google frames (CSP `frame-src https://www.google.com`, presumably map embed) | worker.ts CSP, next.config.mjs | check src/lib/fonts.ts (next/font) and contact page embed |
| Cloudflare Image Resizing `/cdn-cgi/image/` | src/lib/image-loader.ts | toggled by env |

## 7. Environment variables, secrets, bindings (names only)

| Name | Kind | Read in | In wrangler.jsonc | .env.production | .dev.vars.example |
|---|---|---|---|---|---|
| TELEGRAM_BOT_TOKEN | secret | src/lib/telegram/bot.ts (getSecret), scripts/setup-bot.mjs, test-auth.cjs | comment only | no | yes (empty) |
| RESEND_API_KEY | secret | src/lib/email.ts | comment only | no | yes (empty) |
| ADMIN_EMAIL | secret | src/lib/email.ts | comment only | no | yes (empty) |
| TURNSTILE_SECRET_KEY | secret | src/lib/turnstile.ts | comment only | no | yes (empty) |
| RESEND_FROM | var | src/lib/email.ts | vars (value `Al-Xorazmiy <onboarding@resend.dev>` - Resend sandbox sender) | no | no |
| NEXT_PUBLIC_SITE_URL | var, build-inlined | seo.ts, sitemap.ts, robots.ts, turnstile.ts | vars | yes (public URL) | no |
| NEXT_PUBLIC_TURNSTILE_SITE_KEY | public build var | components/ui/Turnstile.tsx | no | yes `.env.production` line 7 `0x4***` (public site key, not secret) | no |
| NEXT_PUBLIC_IMAGE_RESIZING | public build var | lib/image-loader.ts | no | yes (=0) | no |
| NEXT_PUBLIC_MEDIA_URL | public build var | lib/media.ts | no | yes (empty) | no |
| NODE_ENV | runtime | turnstile.ts, image-loader.ts, next.config.mjs | - | - | - |
Bindings (wrangler.jsonc): DB (D1, database_id `4cc1aaef***` committed - identifier, not a credential), MEDIA (R2), FORM_LIMITER, LOGIN_LIMITER, ASSETS. Flags: nodejs_compat, global_fetch_strictly_public; compatibility_date 2026-10-01; observability enabled.
Secret handling: `.dev.vars` and `.env*.local` gitignored; `.env.production` is committed and contains only NEXT_PUBLIC_* values. No real secret value found in tracked config files in this pass (a dedicated secrets scan of git history is still advisable). `getSecret()` falls back to `process.env`.
Gap: `getSecret('RESEND_FROM')` reads a wrangler `var` (works), but `cloudflare-env.d.ts` does not declare secrets (types only for vars).

## 8. Build / deploy / CI / tests

- npm scripts: `dev`, `build`, `start`, `lint` (next lint), `typecheck` (tsc), `test:auth` (node --test scripts/test-auth.cjs), `format`, `cf:build` (opennextjs-cloudflare build), `preview`, `deploy` (build + deploy to Cloudflare), `cf-typegen`, `db:migrate:local|remote` (wrangler d1 migrations apply), `admin:create`, `bot:setup`, `bot:check`.
- Deps: next ^15.5.28, react 18.3, next-intl 4.14.9, @opennextjs/cloudflare ^1.20.13, @ducanh2912/next-pwa, wrangler ^4.153; engines node >=20. No runtime dependencies besides these 5; package overrides pin postcss, glob, serialize-javascript.
- CI: no `.github/`, no other CI config found. Deploys are manual (`npm run deploy`); migrations are manual (`db:migrate:remote`), not tied to deploy.
- Tests: only `scripts/test-auth.cjs` (478 lines, 15 tests: migrations, login/poll/reauth/webhook/session/CSRF, bot setup). No tests for upload, admin CRUD, public forms, edge cache/CSP in worker.ts, i18n. No e2e. `.playwright-mcp/` appears in gitignore (ad hoc browser testing).
- `audit/` exists with empty subdirs (coverage, findings, logs, verification) and STATE.md (gitignored).

## 9. Key user flows (file chains)

1. Admission application: `[locale]/admission/page.tsx` -> `components/admission/*` (form, `components/ui/Turnstile.tsx`) -> POST `/api/apply` -> worker.ts (not cached: POST) -> `lib/http.isSameOrigin` -> honeypot -> `lib/rate-limit` (FORM_LIMITER) -> validation -> `lib/turnstile` -> D1 INSERT `applications` -> `lib/email.sendAdminEmail` (Resend, via `runInBackground`/waitUntil) -> admin sees in `/admin/applications` (GET `/api/admin/data/applications`).
2. Contact message: `[locale]/contact/page.tsx` -> `components/contact/*` -> POST `/api/send-message` -> same chain -> `messages` table + email with Reply-To = user email.
3. Admin login via Telegram: `admin/login/LoginForm.tsx` -> POST `/api/admin/login` (`auth/approval.createApproval`, `telegram/bot.getBotUsername`) -> user opens bot -> Telegram -> POST `/api/telegram/webhook` (`webhookSecret`, `telegram/updates.handleUpdate` -> `sendApprovalPrompt`) -> tap number -> `handleCallback` -> LoginForm polls POST `/api/admin/login/poll` -> `pollApproval` -> `session.createSession` -> redirect `/admin`.
4. Admin content CRUD + upload: `admin/(panel)/<x>/page.tsx` + `components/admin/*` -> `lib/admin-api.ts` (client fetch) -> POST `/api/admin/upload` (`requireAdmin`, magic-byte sniff, R2 put `<folder>/<yyyy>/<uuid>.ext`) -> POST/PATCH `/api/admin/data/[collection]` -> `db/admin-crud` (whitelist validation, URL column check, old R2 file delete) -> `bumpCacheVersion` -> worker.ts cache key changes -> public pages re-render; images served via `/media/[...key]`.
5. Dangerous admin op (add/remove admin): `/admin/users` -> POST `/api/admin/reauth` -> bot DM -> webhook callback -> poll `/api/admin/login/poll` -> `sessions.verifiedAt` -> POST/DELETE `/api/admin/users[/id]` (`isRecentLogin`).

## 10. Risk zones

| Zone | Paths | Why |
|---|---|---|
| Auth / session / Telegram approval | src/lib/auth/*, src/lib/telegram/*, api/admin/login*, api/admin/reauth, api/admin/logout, api/telegram/webhook | account takeover; 2-digit code (90 values, 3 shown) guarded only by 5 min TTL + per-PoP rate limit + binding to first admin; webhook secret derived from bot token; token in URL path of outbound calls (log leakage) |
| Admin authorization | src/lib/http.ts (`requireAdmin`), all api/admin/** | flat role model: any admin can read all PII, change settings, delete content, rename any admin; reauth only for add/delete admin |
| File upload / media | api/admin/upload, lib/media.ts, app/media/[...key], db/admin-crud (deleteMedia, isMediaReferenced) | GIF/AVIF/WebP accepted w/o re-encode; DELETE endpoint removes R2 objects if not referenced; `urlColumns` may accept arbitrary https URLs (stored XSS/tracking via `<img>`; CSP img-src allows https:) |
| PII | tables applications, messages; api/apply, api/send-message, admin/(panel)/applications|messages, lib/email.ts | student name/phone/email stored plaintext; emailed to ADMIN_EMAIL (3rd party Resend); no retention/deletion policy beyond manual delete |
| Public write endpoints | api/apply, api/send-message | spam/abuse: rate limit is per PoP + in-memory fallback; honeypot returns fake success; Turnstile fail-closed only in production NODE_ENV; email-injection/HTML escaping (uses `escapeHtml` in lib/utils.ts - verify); D1 failure path returns 503 only if email also fails |
| Edge cache / CSP | worker.ts | cache key includes arbitrary query string (cache pollution / cost, unbounded keys); nonce string replace on cached HTML; `Set-Cookie` stripped before caching (verify no per-user HTML cached); CSP keeps `'unsafe-inline'` + `https:` fallback and `style-src 'unsafe-inline'`; 3 duplicated header sources |
| Webhook | api/telegram/webhook | unauthenticated except header secret; error -> 503 triggers Telegram retries |
| Admin client code | src/app/admin/**, components/admin/*, lib/admin-api.ts | large client surface (3230+1741 lines); `dangerouslySetInnerHTML` only in `components/ui/JsonLd.tsx` and `[locale]/layout.tsx` (HEAD_SCRIPT) - audit for injected data |
| Config / deploy | wrangler.jsonc, .env.production, no CI, manual migrations, `scripts/*` | no pipeline gates (lint/typecheck/test not enforced); `RESEND_FROM` is sandbox sender |

## 11. Proposed audit units

HIGH risk (deep review, line by line):
- `worker.ts`
- `src/lib/auth/**`, `src/lib/telegram/**`, `src/app/api/telegram/webhook/`, `src/app/api/admin/login/**`, `api/admin/reauth`, `api/admin/logout`, `src/lib/http.ts`, `src/lib/rate-limit.ts`, `src/lib/cf.ts`
- `src/app/api/admin/upload/`, `src/lib/media.ts`, `src/app/media/`
- `src/lib/db/admin-crud.ts`, `src/lib/db/schema.ts`, `src/app/api/admin/data/**`, `api/admin/settings`, `api/admin/users/**`
- `src/app/api/apply/`, `src/app/api/send-message/`, `src/lib/turnstile.ts`, `src/lib/email.ts`, `src/lib/utils.ts` (escapeHtml)
- `migrations/*.sql`, `wrangler.jsonc`, `.env.production`, `scripts/create-admin.mjs`, `scripts/setup-bot.mjs`, `next.config.mjs`, `public/_headers`

MEDIUM:
- `src/app/admin/(panel)/layout.tsx`, `src/app/admin/login/**`, `src/components/admin/**`, `src/lib/admin-api.ts`, `src/contexts/AuthContext.tsx`
- `src/app/api/public/**`, `src/lib/db/queries.ts`, `src/lib/db/rows.ts`, `src/lib/db/cache.ts`
- `src/app/[locale]/layout.tsx` (HEAD_SCRIPT, nonce), `src/components/ui/JsonLd.tsx`, `src/lib/seo.ts`, `src/app/sitemap.ts`
- `src/components/admission/**`, `components/contact/**`, `components/ui/Turnstile.tsx`, `src/middleware.ts`, `open-next.config.ts`
- `scripts/test-auth.cjs` (test quality / coverage gaps)

LOW:
- `src/app/[locale]/**` presentational pages, `src/components/{home,layout,news,teachers,faq,gallery,achievements}/**`, `src/components/ui/*` (except Turnstile), `src/styles/**`, `src/messages/**` (content/i18n completeness only), `src/types/**`, `src/lib/{fonts,image-loader}.ts`, `public/assets/**`, `docs/**`, `README.md`, `IMPROVEMENT_PLAN.md`, `.claude/skills/**` (excluded).
