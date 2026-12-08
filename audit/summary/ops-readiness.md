# Domain summary (stage 1): OPS, CONFIG, DEPENDENCIES, TESTS, OBSERVABILITY & LAUNCH READINESS

- **Sources:** audit/findings/H3.md, H3b.md, H5.md, H6.md, H7.md, H9.md, H10.md, H11.md. Verification: audit/verification/01.md (VER-01, all original Highs) and 02.md (VER-02, 12 escalation Mediums). Severity scale: audit/BRIEF.md. Snapshot: HEAD `d48e458`.
- **Findings read:** 61 (H3 6, H3b 1, H5 10, H6 6, H7 8, H9 12, H10 10, H11 8). Original severities: Critical 0, High 6, Medium 23, Low 32.
- **After de-duplication:** 48 canonical items (13 merged).
- **Final severity (after verification and merges): Critical 0, High 1, Medium 22, Low 25.**
  - The only High is H9-07. VER-02 folded it into H4-01 (DB domain, raised to High). The final synthesizer should count it once, under H4-01.
  - VER-01 downgraded all 6 original Highs here: H7-01, H7-03, H7-04, H10-01 and H11-01 to Medium, and H6-01 to Low. 0 REFUTED. 1 NEEDS-RUNTIME (H3-01+H3b-01, which becomes Critical if the old Firestore turns out to be open).
- **Merged (13):** H3b-01→H3-01; H5-07, H5-08, H9-03→H6-01; H6-02→H5-03; H6-03→H5-10; H6-04→H9-02; H7-02→H7-01; H7-04→H9-01; H7-07→H9-04 (its schema-drift part goes to H7-08); H9-06→H11-03; H9-09→H3-05; H11-04→H10-01.
- **Assumptions:**
  - (A1) H9-07 takes H4-01's final severity, because VER-02 folded it in.
  - (A2) VER-01 named V3C-03 (V3 domain) as canonical for the e-mail cluster. Here H10-01 stays the local canonical and the link is flagged in section 7.
  - (A3) The merges VER did not name are same-root-cause, same-fix merges. Each keeps the highest severity in its group, so no severity was raised by a merge.
  - (A4) Line refs re-checked for wrangler.jsonc, package.json, the README plan note (README.md:40-41, not 21-23 as cited) and the webhook route. Other refs are as the findings cite them.

**Dynamic results (H6, H7, VER-01):**
```
INSTALL   npm ci FAIL on Node 22.23.5/npm 10.9.9 ("Missing: @swc/helpers@0.5.24 from lock file"); PASS on Node 24/npm 11.19.1 (VER-01); fallback npm install OK (878 pkgs, 11 deprecated warnings)
QUALITY   lint OK (0 problems; `next lint` deprecated) | typecheck OK (0 errors, strict) | test:auth 16/16 pass, ~1.5 s (the only suite) | prettier --check FAIL (24 files)
BUILD     next build OK 44 s (17 static pages; every public route dynamic; First Load JS 105-132 kB; middleware 90.3 kB) | cf:build (OpenNext) OK 64 s
BUNDLE    handler.mjs 4.2 MB raw / 971 kB gzip + middleware 135 kB gzip = ~1.1 MB gzip (< 3 MB Free / 10 MB Paid); assets 90 files 2.1 MB; 0 public *.map
NPM AUDIT full lockfile: 24 (1 critical cross-spawn [Windows, build-only], 3 high ws/miniflare/wrangler [dev], 20 moderate incl. next <=15.5.28); --omit=dev: 15 (1/3/11); no Critical/High in shipped Worker code
```

## 2. Critical / High (final)

| ID | Title | Final | Verdict | Location | Fix | Effort | Merged |
|---|---|---|---|---|---|---|---|
| H9-07 | Free-plan Worker/D1 limits: the plan is not decided, pinned or monitored. Anonymous scripts can exhaust the daily quotas, and the site stays down until 00:00 UTC. | **High** (via H4-01; was Medium) | CONFIRMED (VER-02, as H4-01) | README.md:40-41 ("Free tarif odatda yetadi"); wrangler.jsonc:15-17 (observability only, no `limits`) | Choose Workers Paid before launch and state it in the README as a requirement; add a zone WAF rate-limit rule. Pair with alerts (H10-04). | S | canonical = **H4-01** (DB domain); H9-07 folded in |

No other item in this domain is High after verification. Critical: none.

## 3. Medium (final)

| ID | Title | Final | Verdict | Location | Fix (≤2 lines) | Effort | Merged |
|---|---|---|---|---|---|---|---|
| H10-01 | A missing or broken e-mail setup is silent: sandbox `RESEND_FROM`, missing secrets return `false` with no log, background send result discarded; README lacks Resend domain steps | Medium (was High) | CONFIRMED | src/lib/email.ts:15-18,35; src/app/api/apply/route.ts:84-85; src/app/api/send-message/route.ts:85-86; src/lib/cf.ts:24-29; wrangler.jsonc:61 | Log once per isolate when not configured or when a send fails; verify the Resend domain (SPF/DKIM/DMARC), switch RESEND_FROM, drop the sandbox fallback. Go-live test submission; PII-free Telegram ping to admins. | S | H11-04; cluster canonical V3C-03 |
| H11-01 | No privacy notice, consent text or legal pages; forms collect a child's name and a parent's phone | Medium (was High) | CONFIRMED | src/components/admission/ApplicationForm.tsx:76-182; src/components/contact/ContactForm.tsx; src/components/layout/Footer.tsx:34-90; src/app/[locale]/ (no privacy route) | Add /[locale]/privacy in 4 locales (controller, purpose, processors, location, retention, deletion contact). Required consent checkbox, flag and timestamp stored (migration 0003); counsel approves the wording. | M | – (fix together with H11-02, H11-08) |
| H3-01 | Legacy Firebase/Vercel/ImageKit stack may still be live with old PII and unauthenticated endpoints; no decommission step | Medium (Critical if Firestore is readable via self-sign-up; Low if deleted) | **NEEDS-RUNTIME** | history: `bcb6112:js/firebase-config.js:12-20`, `bcb6112:contact.html:179`, `8a140ae^:src/app/api/apply/route.ts:72-75`, `bcb6112:api/imagekit-auth.js:10-38`; README.md (no decommission step) | Owner console check (section 5). Lock the rules (`if false`) and disable sign-up, or delete the project; delete the Vercel project and env; revoke ImageKit, Resend and firebase-admin keys. If Firestore is open, run it as a PII incident. | M | H3b-01 |
| H9-01 | `npm run deploy` ships the local working tree with no test gate, no clean-tree or branch check, and no commit stamp | Medium | CONFIRMED in part (as H7-04; lint and tsc already run inside `next build`) | package.json:16; README.md:108-118 | `"predeploy": "npm run test:auth"` plus a clean-tree check; stamp `GIT_SHA` as a var. The deploy machine then needs Node ≥22.13 (see H6-01). | S | H7-04 |
| H9-02 | No CI/CD pipeline and no branch protection; the Prettier check already fails (24 files) | Medium | – | repo root (no .github/); README.md:108-118; package.json:13 (no `format:check`) | Workflow: pinned Node, `npm ci`, typecheck, lint, test:auth, cf:build, audit (non-blocking at first). Protected `main` with a required job; scoped CF token; `format:check` + .prettierignore. | M | H6-04 |
| H9-04 | No health endpoint, no post-deploy smoke test, no webhook check after a release or domain change | Medium | – | src/app/api/ (no health route); README.md:93-104; scripts/setup-bot.mjs:75-96 | Uncached `GET /api/health` (D1 `SELECT 1`, secret-presence booleans). Smoke script: /uz real content, /admin/login, admin API 401, CSP nonce, sw.js. `bot:check` in the release steps; external uptime monitor. | M | H7-07 |
| H9-05 | No staging or preview environment; edge cache, limiters and the Telegram flow can only be tested in production | Medium | – | wrangler.jsonc:20-21 (no `env` blocks); package.json:15 (`preview` = local workerd) | `env.staging` with its own Worker, D1, R2, limiter ids and test bot, on an Access-protected subdomain. CI deploys to staging, runs the smoke test, then promotes to prod. | M | – |
| H7-01 | Public write path (/api/apply, /api/send-message), admin CRUD, upload, and the media key/sniff functions have zero automated tests | Medium (was High) | CONFIRMED | src/lib/db/admin-crud.ts:109-149; src/app/api/admin/upload/route.ts:15-23; src/lib/media.ts:26-28; src/app/api/{apply,send-message}/route.ts | Second suite reusing `harness()`/`load()`, with an R2 Map shim and mocked Turnstile/Resend fetch. Table tests for `isSafeMediaKey` and an exported `sniffImageType`. Ship with the fix wave. | M | H7-02 |
| H7-03 | worker.ts (edge cache key, invalidation, nonce replacement) is untested | Medium (was High) | CONFIRMED | worker.ts:78-175 | Fake `caches.default`, D1 `cache_version` and `openNext.fetch` (mock `./.open-next/worker.js`). Cover the V1C-01 key change on version id, nonce uniqueness on HIT, and that Set-Cookie/POST responses are not stored. | M | – (partial overlap H1-06) |
| H7-08 | No test that schema.ts collection columns match the migrations | Medium | – | src/lib/db/schema.ts:35-155; migrations/0001_init.sql | In the harness, assert every column, file column and URL column exists via `PRAGMA table_info`; round-trip create + list for each collection. | S | (schema part of H7-07) |
| H10-04 | No monitoring or alerting (uptime, 5xx, CPU 1102, D1 quota, billing); Workers Logs on defaults | Medium | – | wrangler.jsonc:15-17; README.md:40-41 | Before launch: Cloudflare Notifications (error rate/CPU, D1 ≥80%, billing on Paid) and an uptime monitor, sent to school e-mail/Telegram. Explicit observability keys; short monitoring runbook. | S | – (overlaps H9-04 step 3) |
| H10-02 | Telegram webhook failures are invisible: 401 on a bad secret is not logged, callback errors are swallowed, getWebhookInfo is not watched | Medium | – | src/app/api/telegram/webhook/route.ts:12; src/lib/telegram/updates.ts:116,123 | Throttled warn on 401; log inside the catches. Periodic getWebhookInfo check (cron or monitor) that alerts on a recent `last_error_date` or a growing `pending_update_count`. | S | – |
| H10-03 | No error tracking: no instrumentation.ts / `onRequestError`; client errors stay in the visitor's console | Medium | – | (no instrumentation.ts); src/app/global-error.tsx:14; src/app/[locale]/error.tsx:18; ApplicationForm.tsx:62; ContactForm.tsx:62 | `onRequestError` plus the Sentry Cloudflare SDK, or a `sendBeacon('/api/client-error')` logger. Scrub form bodies. | M | – |
| H10-07 | Admin and security events are never logged (login start/approve/deny, session, admin add/remove, settings, upload, PII delete) | Medium | – | src/lib/auth/{approval,session}.ts; src/lib/telegram/updates.ts; src/app/api/admin/{users/**,settings,upload}/route.ts | One JSON line per event (admin id, truncated IP/ray, no PII). Durable D1 `audit_log` per V2S-01; Telegram DM to admins on admin add/remove (shared with the V1S-01 fix). | M | – (V2S-01 canonical cross-domain) |
| H10-10 | Nothing tells the school that applications have stopped arriving | Medium | – | src/app/admin/(panel)/page.tsx; src/app/api/admin/stats/route.ts | "Last application N days ago" on the dashboard; daily Telegram digest/heartbeat via a Cron Trigger; a second notification channel. | M | – |
| H11-02 | Third-party recipients (Resend, Turnstile, Google Maps iframe) are not disclosed | Medium | – (VER-02 glance: Medium ok) | src/app/[locale]/contact/page.tsx:114-125; src/lib/email.ts:21-35; src/components/ui/Turnstile.tsx:14-15 | List the processors on the H11-01 privacy page; add mailbox/Resend copies to the deletion runbook. Optional: click-to-load map, PII-free notification e-mail. | S | – |
| H11-03 | No runbooks: secret rotation, Telegram outage/break-glass, compromised admin, rollback, incident, data-subject requests | Medium | – | README.md (no runbook section); wrangler.jsonc:63-64 | docs/RUNBOOK.md with tested commands: rotate each secret (+ bot:setup/check, site-key rebuild), emergency admin via `d1 execute`, rollback (versions list → rollback → bump cache_version → smoke; additive migrations), DSR steps, owners. | M | H9-06 |
| H11-05 | The site launches with empty school details (settings `{}`) and there is no content/requisites go-live checklist | Medium | – | migrations/0001_init.sql:126; src/app/[locale]/contact/page.tsx:34-41; src/components/layout/Footer.tsx:15-18 | README go-live checklist: settings filled in 4 languages, both forms tested end to end, second admin created, RESEND_FROM switched, privacy page live. Dashboard warning when settings are empty. | S | – |
| H5-03 | Next.js 15.5.28 has 3 moderate advisories that touch the Worker runtime (15.5.29 is out) | Medium | – (VER-02 glance: Medium ok, S bump) | package.json:27; package-lock.json `node_modules/next`; next.config.mjs:62-64; src/middleware.ts | Set `"next": "^15.5.29"`, regenerate the lock with the pinned npm, smoke-test the build and admin login. | S | H6-02 |
| H5-06 | `@ducanh2912/next-pwa` unmaintained since 2024-09; it locks an unfixable workbox/glob chain and generates sw.js for every visitor | Medium | – | package.json:25; next.config.mjs:2,10-30 | Decide: migrate to a maintained Serwist integration (M), or override the workbox packages after SW tests (S). Record the decision. | M | – |
| H5-01 | Critical cross-spawn advisory (Windows command injection) in the build/dev chain | Medium | – | package-lock.json `node_modules/cross-spawn` 7.0.6 (via eslint 8.57.1, glob chain) | Add the override `"cross-spawn": "^7.1.2"`, regenerate the lock, re-run audit. | S | – |
| H5-02 | High ws advisory via wrangler 4.153.0 → miniflare (dev-server memory DoS) | Medium | – | package.json:41; package-lock.json `node_modules/ws` 8.21.0 | Bump `wrangler` to `^4.171.1` (needs Node ≥22.12), regenerate the lock, re-run audit. | S | – |

## 4. Low (final)

| ID | Title | Location | Fix (1 line) | Effort |
|---|---|---|---|---|
| H6-01 | Toolchain not pinned: `npm ci` fails on npm 10 (lockfile written by npm 11); engines `>=20` while wrangler needs ≥22 and test:auth ≥22.13; invalid `@swc/helpers` peer. VER-01: High→Low, CONFIRMED narrowed. Merged H5-08, H9-03, H5-07 | package.json:43-45; package-lock.json (`@swc/helpers` 0.5.15 vs next-intl's `@swc/core`); no .nvmrc; README.md:39 | Pin one toolchain: `.nvmrc`=24, engines node ≥24/npm ≥11 or `packageManager: npm@11.x`, `NODE_VERSION` in CI/Workers Builds; check `npm ci` on both npm 10 and 11 | S |
| H3-02 | .gitignore misses audit/, root D1 exports, local DBs, key files, `.dev.vars.<env>` | .gitignore:1-39 | Add `/audit/`, `.dev.vars*` + `!.dev.vars.example`, `/*.sql`, `/backups/`, `*.sqlite*`, `*.db`, `*.pem`, `*.key` | S |
| H3-03 | `getSecret()` falls back to `process.env`, which can be filled from `.env*` bundled at build time; local secrets can ship and stand in for missing prod secrets | src/lib/cf.ts:13-17 | Read only bindings in production; predeploy check fails if `.env*` holds non-`NEXT_PUBLIC_` keys | S |
| H3-04 | `NEXT_PUBLIC_SITE_URL` has two sources that can drift (build-time .env.production vs the wrangler var read by bot:setup) | .env.production:5; wrangler.jsonc:60; scripts/setup-bot.mjs:35-44 | Keep a single source (setup-bot reads .env.production, or a runtime `SITE_URL` read server-side) | S |
| H3-05 | HTTP→HTTPS is not enforced in code or in documented zone settings; HSTS without preload, set in 3 places. Merged H9-09 | worker.ts:123-138, 44-46; public/_headers:4 | 301 http→https at the top of the worker; Always Use HTTPS + Min TLS 1.2; add `preload` only after confirming every subdomain serves HTTPS | S |
| H3-06 | logo.webp ships XMP with a personal name and Canva IDs | public/assets/images/logo.webp | `exiftool -all=` or `cwebp -metadata none`; check new assets the same way | S |
| H5-04 | `@opennextjs/cloudflare` 1.20.13 is behind a fixed release; an override pins the vulnerable glob 10.5.0 | package.json:26,46-49 | Bump to `^1.20.20` after H5-03, drop the glob override, verify cf:build | S |
| H5-05 | Build-only moderate advisory chain (terser, minimatch, typescript-eslint, eslint 8, workbox glob) | package-lock.json (terser, @typescript-eslint/*, workbox-build 7.1.1) | Batch update after H5-01/H5-04 and the ESLint migration; re-run audit | M |
| H5-09 | Build tooling (`@opennextjs/cloudflare`, next-pwa) sits in `dependencies`, so prod installs pull wrangler/miniflare/sharp | package.json:24-31 | Move to devDependencies once build and cf:build are verified | S |
| H5-10 | Outdated/EOL direct deps: ESLint 8 EOL, `next lint` deprecated, React 18, next-intl exact pin, TS. Merged H6-03 | package.json:10,28-30,37 | Separate majors: ESLint 9/10 flat config (codemod), React 19, caret range for next-intl, Next 16 later | M–L |
| H6-05 | All public pages are dynamic SSR and rely on the worker edge cache (informational) | audit/logs/H6-5-build.log (route table) | None required (nonce CSP forces dynamic rendering); capacity planning with H4-01 | S |
| H6-06 | next-intl extractor dynamic-import webpack warning (informational) | audit/logs/H6-5-build.log | None (upstream) | S |
| H7-05 | The "consumed once under parallel polls" test cannot detect a real D1 race (synchronous shim) | scripts/test-auth.cjs:44-48,309-318 | Make the shim yield before each statement; add a case where createSession throws (V1C-05) | S |
| H7-06 | Bot module is mocked in 15 of 16 tests, including the webhook secret comparison | scripts/test-auth.cjs:101-117,277-290 | Run the webhook test against the real bot.ts and HMAC secret; assert 401 for forged, empty and missing headers | S |
| H9-08 | Custom domains exist only in the dashboard; apex and www both serve the site with no redirect | wrangler.jsonc:22-24 | Declare `routes` with `custom_domain: true`; 301 www→apex (worker or Redirect Rule) | S |
| H9-10 | Required secrets are not declared or checked at deploy; committed `vars` overwrite dashboard edits | wrangler.jsonc:59-64; src/lib/cf.ts:13-17 | `secrets.required` if wrangler supports it, else presence booleans in health (H9-04); the URL part is H3-04 | S |
| H9-11 | Expired sessions and login requests are purged only on login; no cron, no PII retention | src/lib/auth/session.ts:62; src/lib/auth/approval.ts:109 | Optional daily Cron Trigger + `scheduled` in worker.ts (retention per H4-04) | S |
| H9-12 | `bot:setup --site` can silently repoint the production webhook to a tunnel | scripts/setup-bot.mjs:41-52,71-82 | Read getWebhookInfo first and require `--force` when the URL differs; separate dev and prod bots | S |
| H10-05 | Logs are unstructured and uncorrelated (no ray id or outcome counters); the rate-limit binding error can flood the log | src/lib/rate-limit.ts:41; all server `console.*`; worker.ts | JSON `log(level, event, fields)` helper with cf-ray; counters for form and login outcomes | M |
| H10-06 | `safe()` and admin handlers log full error objects; the raw Resend body is logged | src/lib/utils.ts:143; src/app/api/admin/data/[collection]/route.ts:14; src/lib/email.ts:35 | Log `err.message` + a code; truncate the Resend body to ~200 chars | S |
| H10-08 | Silent catches hide infrastructure failure (cache-version read, runInBackground, settings parse) | worker.ts:80-85; src/lib/cf.ts:27-29; src/app/api/admin/settings/route.ts:57-61 | One throttled `console.warn` per catch; log a corrupt settings row | S |
| H10-09 | A Turnstile misconfiguration turns every public form into a 403, with only one log line | src/lib/turnstile.ts:11-14; src/app/api/apply/route.ts:55-57 | Alert on `[turnstile]` lines; "last successful submission" on the dashboard; synthetic submit after deploy | S |
| H11-06 | Outdated Firebase/Vercel/ImageKit docs; README says Node 20+ and has a wrong cancel statement | docs/superpowers/**; IMPROVEMENT_PLAN.md:138-189; README.md:39 | Archive the docs or add a "historical" banner; fix the README Node version and cancel note | S |
| H11-07 | Gaps in the env example files (RESEND_FROM missing from .dev.vars.example; contradictory comments) | .dev.vars.example:1-10; .env.production:1-3 | Add the missing names and mark each as required in prod or optional locally | S |
| H11-08 | No written statement of retention or of who can see PII; panel delete is the only data-subject process | src/app/admin/(panel)/applications/page.tsx:69-78,202 | State roles, retention and the deletion procedure (incl. mailbox and Resend copies) in the privacy page and runbook | S |

## 5. Needs runtime / staging / organisational checks
- **H3-01 + H3b-01 (NEEDS-RUNTIME, owner, about 15 min, at cutover):**
  - Firebase project `alxorezmiy-school`: does it still exist? Check the Firestore and Storage rules, whether Email/Password sign-up is on, and whether there are non-staff Auth users.
  - GCP: restrictions on the browser key `AIza***`; firebase-admin service-account keys in IAM.
  - Vercel: the project, its `*.vercel.app` deployments, and env vars (IMAGEKIT_PRIVATE_KEY, RESEND_API_KEY, ADMIN_EMAIL, FIREBASE_*).
  - The ImageKit private key, and any Resend key that was ever set on Vercel.
  - The outcome sets the final severity: Critical (open Firestore, handled as a PII incident), Medium (state unknown) or Low (already deleted).
- **H3b assumption:** GitHub repository visibility (public or private) is unknown; confirm it. No secret is in history either way, but it matters for H3-02 (audit/ could be committed).
- **H9-07 → H4-01 (organisational):**
  - Decide the Cloudflare plan (Workers/D1 Free vs Paid) before launch.
  - Docs or staging: does exhausting the D1 write quota also block reads?
  - First week: Workers metrics for 1102 errors and p99 CPU, to set `limits.cpu_ms`.
- **H10-01 + H11-04 (V3C-03 cluster), go-live:**
  - Resend domain verified (SPF/DKIM/DMARC) and RESEND_FROM switched.
  - `wrangler secret list` shows all 4 secrets.
  - Submit one test application and one test message, and confirm both arrive in every ADMIN_EMAIL inbox.
- **H10-04 / H10-02 (dashboard):**
  - Do any Cloudflare Notifications, Logpush, Health Checks or external uptime monitors exist? What is the Workers Logs retention on the chosen plan?
  - Run `bot:check` after each deploy (`pending_update_count`, `last_error_message`).
- **H3-05 (+H9-09), H9-08 (zone):**
  - Check Always Use HTTPS, Min TLS, Automatic HTTPS Rewrites, the apex and www custom domains, and any redirect rule.
  - List every `*.alxorezmiy.uz` subdomain and confirm HTTPS before adding HSTS `preload`.
- **H3-03 (build machine):**
  - Does the deploy machine have `.env`/`.env.local` with non-public keys?
  - Confirm the bundling: `npm run cf:build` with a dummy `.env.local`, then inspect `.open-next/cloudflare/next-env.mjs`.
- **H9-10 / H11-07:** does the installed wrangler support `secrets.required`?
- **H6-01:** if Workers Builds is used, confirm its default Node/npm. VER-01 assumed Node 22 / npm 10, under which `npm ci` fails. Set `NODE_VERSION`.
- **H7-03 / H9-05 + V1C-01 (other domain):** optional ~5 min staging proof that cached HTML points at deleted chunks after a redeploy (steps in VER-01). This needs the staging domain from H9-05.
- **H11-01 (+H11-02, H11-08), legal/owner:** counsel approves the privacy text and consent wording; the school sets a retention period. Related sign-off gate in another domain: H4-03 data localisation (VER-02 High, blocks release as a sign-off only). Reference only.
- **H11-05 (content owner):** fill the settings in all 4 languages before go-live.
- **H5-03 (optional):** read the advisory text (`npm audit --json`) to confirm whether GHSA-f3mh-rxg3-f5g2 and GHSA-pc58-hwjq-p385 apply to the middleware and route handlers. This is moot once Next is bumped.

## 6. Refuted / withdrawn
- **Fully REFUTED in this domain: none.** VER-01 refuted 0 of 7; VER-02 refuted 0 of 12. These partial refutations and corrections were applied:
  - **H7-04, sub-claim "deploy runs no typecheck/lint": refuted.** `opennextjs-cloudflare build` runs `next build`, which lints and type-checks (H6-5-build.log:23, H6-6-cfbuild.log:39). Only the test:auth and clean-tree gates are missing.
  - **H6-01, "lockfile out of sync" in general: refuted.** `npm ci` passes with npm 11.19.1; the failure is specific to npm ≤10, so the item is Low. The fix "regenerate with `npm install`" is replaced by pinning the toolchain.
  - **H10-01, fix (c) "add a dashboard unread badge": already exists** (src/lib/db/admin-crud.ts:285-286; src/app/admin/(panel)/page.tsx:31-32). No data is lost, because the D1 insert happens before the e-mail.
  - **H7 coverage table, "rate-limit.ts not loaded": corrected.** It is loaded transitively through login and reauth (in-memory fallback), but nothing asserts on it.
  - **H3b-01, its standalone Low rating: superseded** by the merge into H3-01 (Medium, NEEDS-RUNTIME).
- **Withdrawal candidates** (their authors say they are not defects): H6-05 (intentional dynamic rendering) and H6-06 (upstream warning, no production effect). Kept as Low/info; the final synthesizer may drop them.

## 7. Cross-domain duplicates suspected (for the final synthesizer)
- **H9-07 → H4-01** (DB domain, canonical, High after VER-02; related V1S-05, V1S-06, V2C-12, V1C-04). Count once.
- **H10-01 (+H11-04) → V3C-03 cluster** (canonical in V3), together with V3S-08 (Low). Related: H10-04 (alerting), H10-10 (business signal), H2-01 (D1 failure path).
- **H11-01 / H11-02 / H11-08 ↔ H4-03** (residency, High after VER-02, sign-off gate) **and H4-04** (retention).
  - **Severity inconsistency:** VER-01 lowered H11-01 to Medium "because H4-03 is Medium", while VER-02 raised H4-03 to High "consistent with H11-01, which is High". Each verifier used the other's pre-verification rating.
  - Reconcile them, for example as one owner/legal sign-off gate at a single severity.
- **Within-domain merges the brief asked about (for traceability):**
  - H6-01 has H5-08 merged in, as VER-01 directed; H9-03 and H5-07 were merged here as the same toolchain root cause. H9-02's "Workers Builds would fail" is the same consequence.
  - H7-04 duplicates H9-01, which is canonical.
- **H7-03 ↔ H1-06** (the auth suite does not pin the edge-cache exclusion; H7-03 stays canonical for worker.ts tests). H7-03 is also the regression test for V1C-01 (High, with V3C-02 as duplicate), V1C-02/L1-01, V1C-13/14 and V1S-04/05.
- **H7-01 (+H7-02) ↔ bugs in the untested modules:** V2C-04, V2S-02, V2S-05, V3C-07, V3S-03/04, V3C-09, V2C-10. The tests should ship with those fixes.
- **H10-07 ↔ V2S-01** (canonical for the audit trail), H1-03 and V1S-01. Admin notifications on login and admin add are a release-blocking S part of V1S-01, and the same code change covers H10-07's DM.
- **H11-03 (+H9-06) ↔ H1-02** (compromise runbook), **H4-02** (backup/restore runbook), H4-05 (migration skew), V1C-01 (cache after rollback), and H1-01 (BotFather ownership, token rotation).
- **H10-02 ↔ H2-10 / V1C-07** (silent login poll) **and V1C-06 / V1S-03** (webhook retry loop).
- **H10-08 ↔ V1C-04 and V1C-02 (= L1-01):** a D1 outage bypasses the cache, and degraded pages get cached.
- **H9-04 (+H7-07) ↔ V1C-02/L1-01** (degraded 200 pages defeat a simple "is it up" check) **and H4-05** (schema skew).
- **H10-04 ↔ V3S-01** (no billing alert; High on Paid) **and H4-01**.
- **H10-09 ↔ V3S-02 (= V3C-04):** if siteverify rejects the IPv6 `remoteip` value, every IPv6 parent gets a 403. Same "zero applications" symptom.
- **H5-06 ↔ V3C-01** (a next-pwa reload loses typed form data).
- **H3-02 ↔ H4-02** (D1 export files land in the repo root).
- **H3-01 ↔ H4-03** (the old stack also kept PII abroad) **and H11-06** (legacy docs).
- **H9-12 ↔ H1-01** (the bot token is the only webhook root of trust; use separate dev and prod bots).
- **H9-05 ↔ V1C-01 and V3S-02:** both staging checks need a staging domain.

## 8. Checked — no issues
- **No credential was ever committed.** The full unshallowed history was scanned: 145 commits, 7 refs, 996 blobs.
  - Zero hits for private keys, bot tokens, Resend keys, ImageKit private keys, Turnstile secret keys, CF/Vercel tokens and password hashes.
  - No history rewrite is needed (H3, H3b).
- **The working tree holds only public-by-design values:** the Turnstile site key `0x4A***` and the D1 `database_id` `4cc1***`. `.env.production` has only `NEXT_PUBLIC_*`, and `.dev.vars.example` lists all 4 secrets with empty values (H3).
- **Secrets stay server-side.** Every module that reads a secret imports `server-only`, client code reads only `NEXT_PUBLIC_*`, and Turnstile fails closed in production (H3, H11).
- **Build quality:**
  - No public source maps, `poweredByHeader: false`, strict TS.
  - lint, typecheck and test:auth are green.
  - The Worker is ~1.1 MB gzip, under both plan limits, and First Load JS is ≤135 kB (H6).
- **Lockfile and licenses:**
  - All 988 entries resolve from registry.npmjs.org with integrity hashes; there are no git or file dependencies.
  - Licenses are OK: the only LGPL code is in sharp, which is not shipped.
  - No Critical/High advisory affects shipped Worker code (H5).
- **Logging:** no PII, cookie, session token or bot token is logged, and error pages show only the digest (H10, H3).
- **Cookies and caching:**
  - Admin cookies are `__Host-`, HttpOnly, Secure and SameSite, and admin/PII APIs send `no-store`.
  - Set-Cookie is stripped before edge caching.
  - There are no trackers, so the current cookies need no consent banner, and the service worker uses NetworkOnly for `/api/*` (H3, H11).
- **wrangler.jsonc and deploy scripts:**
  - `workers_dev` and `preview_urls` are off, no secrets are in `vars`, and the compat date is current.
  - Limiter namespaces are distinct, and subrequests stay far below the limits.
  - `admin:create` needs an explicit `--local` or `--remote` (H3, H9).
- **Security headers:** the values are identical across next.config, `worker.finalize` and `_headers`, so nothing conflicts (H3).
- **Auth test suite:** it loads the real modules, is deterministic and makes no network calls (H7).

## Limitations
- **Shallow clone:** H3 ran on a shallow clone with its boundary at `bcb6112`. This was resolved by the orchestrator's read-only unshallow and H3b's full-history scan. gitleaks and trufflehog were not installed, so custom regex and entropy scanners were used.
- **GitHub visibility:** unknown. The H3b ratings assume the repository may be public.
- **H6 toolchain:** H6 ran on Node 22.23.5 / npm 10.9.9.
  - `npm ci` failed, so H6 ran `npm install` in a scratch copy; the repo lockfile was untouched.
  - VER-01 later showed that npm 11.19.1 passes.
  - No `wrangler deploy --dry-run` was run; Worker size is estimated from gzip.
- **H5 audit method:**
  - H5 installed nothing. `npm audit` ran lock-only against the registry on 2026-12-08.
  - Applicability was judged by whether a package reaches the Worker bundle. `--omit=dev` does not filter here, because opennext is in `dependencies`.
- **No dashboard or external state was checked:** Cloudflare plan, alerts, Logpush, zone TLS settings, custom domains, the secrets that are set, the Resend domain, and Firebase/Vercel/ImageKit.
  - Cloudflare limits come from the verifier's memory (VER-02).
  - The Workers Builds default Node version was not verified (VER-01).
- **Method of other units:** H10 is a static review only. H11's legal statements are not legal advice. docs/superpowers/plans was grepped, not read in full.
- **Verification coverage:** independent verification covered only the original Highs (VER-01) and 12 escalation Mediums (VER-02). From this domain, VER-02 covered only H3-01+H3b-01 and H9-07 (via H4-01); H5-03 and H11-02 got a one-line glance. All rows marked "–" are unverified.
- **Line numbers:** some line refs in the findings are off (for example the README plan note). Re-checked refs are used where noted in A4.
