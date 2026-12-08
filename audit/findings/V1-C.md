# V1-C — Correctness & Reliability (worker edge cache, auth/login, Telegram bot, admin login UI)

- Unit / lens: V1-C, correctness and reliability
- Snapshot: git HEAD `d48e458`
- Scope (all read fully):
  - worker.ts, src/middleware.ts
  - src/lib/auth/approval.ts, session.ts, reauth.ts
  - src/lib/telegram/bot.ts, updates.ts
  - src/lib/http.ts, src/lib/rate-limit.ts, src/lib/cf.ts
  - src/app/api/admin/login/route.ts, login/poll/route.ts, logout/route.ts, reauth/route.ts
  - src/app/api/telegram/webhook/route.ts
  - src/app/admin/login/page.tsx, LoginForm.tsx, src/app/admin/layout.tsx, src/app/admin/(panel)/layout.tsx
  - src/components/admin/TelegramApproval.tsx, src/contexts/AuthContext.tsx
  - migrations/0002_telegram_login.sql, scripts/create-admin.mjs, scripts/setup-bot.mjs
- Read to trace data flow (outside scope): migrations/0001_init.sql, src/lib/db/{rows,cache,queries}.ts, src/lib/utils.ts (`safe`), src/app/[locale]/{page,layout,error}.tsx, teachers/page.tsx, news/[id]/page.tsx, src/components/layout/Footer.tsx, src/app/sitemap.ts, src/app/api/public/{news,search}/route.ts, src/app/api/admin/users/** , src/app/admin/(panel)/users/page.tsx (withReauth), src/lib/admin-api.ts (401 handling), src/components/admin/Toast.tsx (expiry toast), wrangler.jsonc, package.json scripts, open-next.config.ts, src/i18n/routing.ts, README.md (runbook parts).

## Assumptions
- node_modules is not installed. Next.js 15.5 and OpenNext behaviour comes from framework knowledge, not from the installed code. This covers status codes on render errors, streaming metadata for bots and static-asset paths. Each such finding says what would confirm it.
- Cloudflare Workers Static Assets serve only the assets of the deployed Worker version. Hashed `/_next/static/*` files from an earlier build are gone after `wrangler deploy` (standard behaviour). No skew protection (`deploymentId`, version metadata) is configured.
- Public visitors in Uzbekistan are mostly served by one or two Cloudflare PoPs. A poisoned or stale per-PoP cache entry therefore reaches most of the audience.
- D1 runs a migration file and a `db.batch` atomically (Cloudflare documents this). Read replication / the Sessions API is not enabled (no config found), so a write is visible to the next read.
- A page server component that throws outside a Suspense boundary returns status 500 (there is no `loading.tsx` under `[locale]`), so it is not cached. Only errors swallowed by `safe()` give a 200.
- Telegram webhook semantics: a non-2xx answer makes Telegram re-deliver the same update (same `update_id`) later.
- Security aspects of the same code (phishing, MFA fatigue, cache-key abuse, rate-limit weakness) belong to V1-S and are only cross-referenced.

## Unread files
- none (all 24 in-scope files read in full)

## Checked — no issue found
- Login state machine: `createApproval` runs cleanup, the previous-request delete and the insert in one `db.batch` (atomic). The cookie is set only after the DB succeeds.
- Single use: `DELETE … WHERE id=? AND status='approved'` lets only one of two parallel polls create a session. Terminal states (denied/not_admin/expired) delete the row.
- Approve vs. cancel vs. expire are settled by conditional SQL (`UPDATE … WHERE status='pending' AND expiresAt > now`, `DELETE … WHERE id AND secret_hash`). A double tap on a callback gets "already finished" and changes nothing. A second `/start` from the same admin rebinds idempotently (`admin_id IS NULL OR admin_id = ?1`).
- Reauth is bound to the session that started it (`session_id` check after the claim). The `verifiedAt` update is guarded by session validity. `isRecentLogin` treats `''` (pre-0002 rows) as not recent.
- Time handling: every timestamp is `toISOString()` (UTC, ms, `Z`) produced in JS. SQL compares the ISO strings lexicographically, which is safe because the format is identical everywhere. The 0001 `strftime('%Y-%m-%dT%H:%M:%fZ')` uses the same format. Seconds and milliseconds are not mixed (`maxAge: TTL_MS/1000` is correct). The bot shows times in Asia/Tashkent explicitly.
- Sliding session: it is renewed when more than 1 h has passed since the last renewal (`remaining < TTL − 1h`), capped by `absoluteExpiresAt`. The cookie expiry follows the D1 expiry on API calls. Expired sessions are deleted on read and purged in `createSession`. Session fixation is handled (old browser session deleted in the same batch).
- Rate-limit fallback map is bounded (cleared above 5000 keys, at most 5 timestamps per key). The sliding-log window math is correct. No per-isolate memory leak.
- Worker cache:
  - Only GET and status 200 are stored. `Set-Cookie` is stripped before `cache.put`. `res.clone()` is taken before the body is consumed. `Content-Length` is dropped when the body is rewritten.
  - The nonce is a fixed 24-char random base64 string, so `replaceAll` has no realistic false matches, and `+ / =` are not escaped by React or JSON in HTML/RSC.
  - `x-ax-nonce` is removed from client responses, and CSP is set on HIT.
  - HEAD, POST, redirects and 404s are not cached. `/` (locale negotiation) is not cached.
  - RSC variants are keyed by the four RSC headers plus `_rsc`. There are no intercepting routes, so `Next-Url` is not needed.
- Every public write path bumps `cache_version` (admin-crud ×4, settings). The 5 s per-isolate memo gives at most about 5 s of staleness. Data is written before the bump, so no render can see the new version with old data.
- Client: the poll loop stops on unmount via the run counter. Timers and intervals are cleared. The Strict Mode double-mount is guarded with `setTimeout(0)`. The active request is cancelled on unmount (modal close). `onApproved` is held in a ref. Concurrent `reauthenticate()` calls share one promise, and the promise resolves `false` on unmount. After approval, `activeId` is cleared before `onApproved`, so a consumed request is never "cancelled".
- Session expiry mid-use: `apiFetch` 401 shows a persistent toast with "Qayta kirish" in a new tab, so form state is kept. A server navigation redirects to `/admin/login`.
- Migration 0002:
  - It runs correctly after 0001. `PRAGMA defer_foreign_keys` plus emptying `sessions` first makes `DROP TABLE admins` safe. The `sessions` FK re-binds to the new `admins`. `login_requests.admin_id` cascades on admin delete.
  - The data loss (old admins and sessions) is intentional and documented in README with a backup and re-create runbook. Content tables are untouched. It is not idempotent, but wrangler's `d1_migrations` tracking covers that.
  - Nit: the comment in 0001 says the absolute session limit is 30 days; the code uses 7 days.
- Scripts:
  - create-admin requires an explicit `--local` or `--remote`, validates the id, upserts, avoids the shell and gives a clear usage message.
  - setup-bot validates the site and token, derives the webhook secret exactly as `bot.ts` does (HMAC-SHA256(token, "alxorezmiy-webhook") hex), keeps `--check` read-only, verifies via `getWebhookInfo` and prints `last_error_message`.
- `http.ts`: `isSameOrigin` handles `Origin: null` and bad origins (returns false). `readJson` never throws. `cf.ts`: `runInBackground` uses `waitUntil`.

---

[V1C-01] Edge cache key has no build/deploy identifier — after every deploy, cached HTML points at JS/CSS chunks that no longer exist (up to 30 min of broken pages)
- Severity: High
- Confidence: High
- Location: worker.ts:29, worker.ts:143-146, worker.ts:163-170; package.json:16 (`deploy` script); README.md:112-118 (Workers Builds deploy)
- Evidence:
  ```ts
  const CACHE_TTL_SECONDS = 1800;
  const key = new Request(
    `${url.origin}/__cache/v${version}/${vary}${url.pathname}${url.search}`   // version = D1 cache_version only
  );
  // package.json: "deploy": "opennextjs-cloudflare build && opennextjs-cloudflare deploy"   (no cache_version bump)
  ```
- Impact:
  - The key depends only on the D1 `cache_version`, which changes only on admin content writes. A code deploy does not change it.
  - After a deploy, every PoP keeps serving HTML and RSC payloads rendered by the previous build for up to 30 min. That HTML references content-hashed `/_next/static/chunks/*.js` (and `/_next/static/css/*.css` if styles changed), which the new Worker version no longer serves (404).
  - Result: hydration fails, so the menu, language switcher, search, and the admission and contact forms with Turnstile stop working. Pages may also be unstyled. Old RSC payloads served to new clients trigger build-id mismatch hard reloads that land on the same stale HTML.
  - This happens on every deploy that changes code, which is frequent in the first weeks after launch.
- Fix: add a deploy identifier to the key. Either:
  - Add `"version_metadata": { "binding": "CF_VERSION_METADATA" }` to wrangler.jsonc and use `` `/__cache/${env.CF_VERSION_METADATA.id}/v${version}/…` ``, or
  - Bump `cache_version` as part of the deploy step (`wrangler d1 execute DB --remote --command "UPDATE cache_version SET v=v+1 WHERE id=1"` after deploy, also in Workers Builds).

  The first option also covers Workers Builds and rollbacks.
- Effort: S

[V1C-02] One transient D1 error makes a page render empty (200) via `safe()`, and the worker caches that degraded page for 30 minutes
- Severity: Medium
- Confidence: High
- Location: worker.ts:29, worker.ts:163-170; src/lib/utils.ts:139-146; callers: src/app/[locale]/page.tsx:32-35, teachers/page.tsx:25, faq/page.tsx:25, gallery/page.tsx:24, news/page.tsx:29, achievements/page.tsx:39, about/page.tsx:24, contact/page.tsx:34, src/components/layout/Footer.tsx:11, src/app/sitemap.ts:37-41
- Evidence:
  ```ts
  // utils.ts
  export async function safe<T>(fn, fallback, label) { try { return await fn(); } catch (err) { console.warn(...); return fallback; } }
  // teachers/page.tsx
  const items = await safe<Teacher[]>(() => getTeachers(), [], 'teachers getTeachers');
  // worker.ts
  if (res.status === 200 && !res.headers.has('x-middleware-rewrite-error')) { … ctx.waitUntil(cache.put(key, stored)); }
  ```
- Impact:
  - `cacheVersion()` succeeds, but a page query then fails (D1 "Network connection lost", overload, timeout). The page renders with fallbacks: no teachers, no news, no FAQ, no gallery, no contacts in the footer. It returns 200 and is stored for 1800 s under the current version.
  - Every visitor routed to that PoP (most of the audience) sees an empty site section until the TTL ends or an admin saves something.
  - The sitemap is cached without news URLs in the same way.
  - The comment at worker.ts:29 accepts this, but nothing limits it.
- Fix: send a per-request "degraded" flag from `safe()` to the worker and skip `cache.put` (or use a 30–60 s TTL) when it is set. Example: a module-level `WeakSet<object>` keyed by `getCloudflareContext().ctx`, which is the same `ctx` object worker.ts passes to `openNext.fetch`. Alternative: have the page set a response header via middleware-visible state. Simplest fallback: lower `CACHE_TTL_SECONDS` for HTML; the version bump already handles freshness.
- Effort: M

[V1C-03] Client-side expiry uses the device clock against the server's absolute `expiresAt`: a device clock running 5 or more minutes fast can never log in or reauth
- Severity: Medium
- Confidence: High
- Location: src/components/admin/TelegramApproval.tsx:106-115, 61-71; src/lib/auth/approval.ts:103; src/app/api/admin/login/route.ts:35; reauth/route.ts:32
- Evidence:
  ```ts
  while (alive()) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    if (Date.now() >= Date.parse(info.expiresAt)) {   // server time (UTC ISO) vs client clock
      activeId.current = null; run.current++;
      setState({ phase: 'failed', result: 'expired' });
      void cancelRemote(info.id);                        // also deletes the server-side request
      return;
  ```
- Impact:
  - `expiresAt` is the server's `now + 5 min`. If the admin's PC or phone clock is 5 or more minutes ahead, the first loop iteration (after 2 s) shows "Vaqt tugadi — so'rov 5 daqiqa amal qiladi" and deletes the request on the server.
  - Login and reauth then always fail with a misleading message. The classic case is a Windows PC with the wrong timezone and the clock hand-set to Tashkent wall time (5 h off).
  - A smaller skew shortens the window and makes the countdown show wrong values (for example 0:00 while still valid).
- Fix: do not compare absolute server times with the client clock. Return `ttlMs` (or the server `now`) from `/api/admin/login` and `/api/admin/reauth`. Compute `deadline = performance.now() + ttlMs` on receipt and use it for the loop and the countdown. Let the server's `'expired'` poll status be the authority.
- Effort: S

[V1C-04] During a D1 outage the edge cache is bypassed (not used as a fallback), and every request retries the `cache_version` query
- Severity: Medium
- Confidence: Medium
- Location: worker.ts:76-87, worker.ts:140-141
- Evidence:
  ```ts
  if (memo && Date.now() - memo.at < VERSION_MEMO_MS) return memo.v;
  try { const v = await env.DB.prepare('SELECT v FROM cache_version WHERE id = 1').first<number>('v'); … }
  catch { return null; }            // memo not refreshed, no negative caching
  …
  if (version === null) return finalize(await openNext.fetch(req, env, ctx), nonce);  // cache skipped
  ```
- Impact:
  - When D1 errors or is slow, the valid cached copies under the last known version are never served. Every public request goes to Next, which renders empty pages through `safe()` (or 500 on news detail).
  - Each request first waits on a failing D1 call, since no failure memo exists, adding latency to every request.
  - A complete D1 incident therefore takes down the content of the whole public site, even though the edge cache could have served it.
- Fix: on error, return the last known `memo?.v` (stale-if-error) and keep the memo for a short back-off (for example 5–10 s) so failing D1 calls are not repeated per request. Return `null` only when no version was ever read in this isolate.
- Effort: S

[V1C-05] An approved login is consumed before the session is created and before the cookie reaches the browser; any failure after the claim shows "expired" although the admin approved
- Severity: Low
- Confidence: High
- Location: src/lib/auth/approval.ts:223-235; src/components/admin/TelegramApproval.tsx:33, 117-123
- Evidence:
  ```ts
  const claimed = await db.prepare(`DELETE FROM login_requests WHERE id = ? AND status = 'approved'`).bind(row.id).run();
  if (!claimed.meta.changes) return 'expired';
  if (row.kind === 'login') {
    await createSession(row.admin_id);            // may throw (D1) → 500; request already gone
    await db.prepare(`UPDATE admins SET lastLoginAt = ? …`).run();   // separate statement
  ```
- Impact:
  - The claim is committed first. If `createSession` fails, the poll returns 500, the client `continue`s, and the next poll finds no row, so the user sees "Vaqt tugadi…" after a successful approval.
  - The same happens when the client aborts a slow poll (15 s `AbortSignal.timeout`) that the server still completes. The session row is created, but `Set-Cookie` is discarded, and the next poll says "expired".
  - The user must start again and approve again in Telegram. The message blames the timeout, which misleads.
- Fix: do the claim and the session insert in one `db.batch`. Generate the token first, then batch `DELETE … status='approved'` plus `INSERT INTO sessions` plus the `UPDATE admins` and check `results[0].meta.changes` (roll back by deleting the session if the claim lost). Also give the poll a longer client timeout than D1's worst case, or return a distinct `'consumed'` status.
- Effort: M

[V1C-06] Webhook update handling is not idempotent across Telegram re-deliveries: any thrown error gives 503, side effects before it are repeated or diverge, and there is no `update_id` dedupe
- Severity: Low
- Confidence: Medium
- Location: src/app/api/telegram/webhook/route.ts:21-27; src/lib/telegram/updates.ts:167-176, 180-198; src/lib/telegram/bot.ts:17-22; src/app/api/admin/reauth/route.ts:20-30
- Evidence:
  ```ts
  try { await handleUpdate(update); }
  catch (err) { console.error(...); return NextResponse.json({ ok: false }, { status: 503 }); }
  // updates.ts (not_admin path)
  await db.prepare(`UPDATE login_requests SET status = 'not_admin' …`).run();
  await sendMessage(tgId, NOT_ADMIN_TEXT(tgId));        // throws → 503 → retry
  ```
- Impact:
  - (a) The not-admin path commits `not_admin`, then a failed `sendMessage` gives 503. On the retry the row is no longer pending, so the user gets "request not found or expired" instead of their Telegram ID (needed to be added as admin).
  - (b) `sendApprovalPrompt` hits the 10 s timeout after Telegram already delivered the message. The retry sends a second prompt with different decoy numbers.
  - (c) Permanent Telegram errors (403 bot blocked, 400) are retried like transient ones (see V1S-03 for the abuse angle).
  - (d) Reauth: when `sendApprovalPrompt` times out after delivery, the route deletes the request. The admin then taps a number on a prompt that answers "So'rov topilmadi".
- Fix:
  - Return 200 for permanent Telegram 4xx errors (classify via the `error_code` from `callBot`). Return 503 only for D1 and network errors.
  - Record processed `update_id`s (small table with TTL, or `INSERT OR IGNORE` at the start).
  - Do the DB state change after a successful send where possible, or make the not-admin reply independent of row status.
  - In reauth, on timeout keep the row (let it expire) instead of deleting it.
- Effort: M

[V1C-07] Poll loop silently swallows every error, so persistent failures and blocked cookies end in a misleading "time ran out" message
- Severity: Low
- Confidence: High
- Location: src/components/admin/TelegramApproval.tsx:116-123, 54-59; src/lib/auth/approval.ts:200-210
- Evidence:
  ```ts
  try { status = (await postJson('/api/admin/login/poll', { id: info.id })).status; }
  catch { continue; } // any 4xx/5xx or network error → keep polling until local expiry
  // approval.ts
  if (!secret || secret.length > 128) return 'expired';
  if (!row) return 'expired';
  ```
- Impact:
  - A persistent 403 (Origin stripped by a proxy or extension), 400, or 500 (D1 down) leaves the user on "Tasdiq kutilmoqda…" for 5 minutes, then shows "Vaqt tugadi".
  - If the browser does not store the `__Host-` cookie (cookies blocked, http dev host), the first poll returns `'expired'` after 2 s with the same 5-minute text.
  - Both cases are hard to diagnose for a school admin.
- Fix: count consecutive failures and, after N (for example 5) or on any 4xx, show `phase:'failed', result:'error'` with the server message. Return a distinct status (`'no_cookie'`) when the login cookie is missing, and map it to a "cookies must be enabled" text.
- Effort: S

[V1C-08] Login and reauth UI depend on `AbortSignal.timeout` (Safari 16+/Chrome 103+), so admins on older iOS and Safari cannot log in, and Cancel can hang
- Severity: Low
- Confidence: High
- Location: src/components/admin/TelegramApproval.tsx:33, 50, 146-153
- Evidence:
  ```ts
  signal: AbortSignal.timeout(15_000),   // postJson (start/poll)
  signal: AbortSignal.timeout(10_000),   // cancelRemote — evaluated before fetch(), so .catch() does not cover it
  ```
- Impact:
  - On browsers without `AbortSignal.timeout` (iOS ≤ 15, for example iPhone 6s/7, still common), `startLogin` rejects immediately with "AbortSignal.timeout is not a function", so login is impossible.
  - In the reauth modal on such a browser, `cancel()` awaits a rejecting `cancelRemote` and never calls `onCancel`, so the modal stays on "bekor qilinmoqda…".
  - Next's default browserslist (Safari 12+) suggests these browsers are supported. This is the only client use of the API.
- Fix: use a small helper `timeoutSignal(ms)` that falls back to `AbortController` + `setTimeout` when `AbortSignal.timeout` is missing. Wrap `cancelRemote`'s body in try/catch.
- Effort: S

[V1C-09] Closing or navigating away from the login tab does not cancel the server request (README says it does); an approval can then land on a request nobody polls
- Severity: Low
- Confidence: High
- Location: src/components/admin/TelegramApproval.tsx:133-144; README.md:98-99
- Evidence:
  ```ts
  useEffect(() => { … return () => { clearTimeout(timer); run.current++; …; if (id) void cancelRemote(id); }; }, [begin]);
  // no 'pagehide' / 'beforeunload' listener — React cleanup does not run on tab close
  ```
  README: "«Bekor qilish» yoki oynani yopish serverdagi so'rovni ham bekor qiladi."
- Impact:
  - The pending request stays valid for up to 5 min. The admin can still approve it in Telegram, and the bot answers "✅ Kirish tasdiqlandi … Brauzerga qayting" although nothing will use it.
  - The row lingers until the next `createApproval` cleanup. This is not exploitable (it needs the cookie), but behaviour and docs disagree.
- Fix: add a `pagehide` listener that calls `cancelRemote(activeId.current)`. It already uses `keepalive: true`, which works during unload. Otherwise correct the README sentence.
- Effort: S

[V1C-10] Desktop login needs the Telegram Desktop app: the deep link is the only hand-off (no QR code or copyable `/start` command)
- Severity: Low
- Confidence: Medium
- Location: src/components/admin/TelegramApproval.tsx:196-216; src/app/api/admin/login/route.ts:34
- Evidence:
  ```tsx
  {url && (<a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-primary tg-approval-open">Telegram&apos;ni ochish</a>)}
  // url = `https://t.me/${username}?start=${row.id}` — request id is not shown anywhere else
  ```
- Impact:
  - On a school office PC without Telegram Desktop, `t.me/<bot>?start=<id>` only offers to open the app. The `start` payload cannot be passed to Telegram Web or the phone.
  - The admin cannot finish login from that PC unless they install Telegram Desktop or log in on the phone instead.
  - Confirm by opening the link on a machine without Telegram Desktop.
- Fix: also render the deep link as a QR code (scan with the phone's Telegram), and/or show the text `/start <id>` with a copy button for sending to the bot manually. Both work with the existing `handleStart`.
- Effort: S

[V1C-11] Logout failure is silent and bounces the admin straight back into the panel
- Severity: Low
- Confidence: High
- Location: src/contexts/AuthContext.tsx:34-41; src/app/admin/login/page.tsx:17; src/app/api/admin/logout/route.ts:5-9
- Evidence:
  ```ts
  try { await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' }); }
  finally { window.location.href = '/admin/login'; }     // no res.ok check, no timeout
  // login/page.tsx: if (await getSessionUser()) redirect(next);
  ```
- Impact:
  - If the POST fails (network error, 403 from `isSameOrigin`, 500 from D1), the session is still valid. `/admin/login` then redirects to `/admin`, so the admin believes they logged out on a shared school PC when they did not.
  - A network rejection also surfaces as an unhandled promise rejection.
  - With no timeout, a hanging request blocks logout indefinitely.
- Fix: check `res.ok`, and on failure show an error toast ("Chiqib bo'lmadi, qayta urinib ko'ring") instead of navigating. Add a timeout. Consider clearing the cookie even if the D1 delete fails: run `destroySession`'s cookie reset in `finally`.
- Effort: S

[V1C-12] Return path is lost on session expiry: the panel guard redirects to `/admin/login` without `next`, although the login page supports it
- Severity: Low
- Confidence: High
- Location: src/app/admin/(panel)/layout.tsx:13-14; src/app/admin/login/page.tsx:6-17
- Evidence:
  ```ts
  if (!user) redirect('/admin/login');                  // (panel)/layout.tsx
  const next = safeNext((await searchParams).next);     // login/page.tsx — never receives a value
  ```
- Impact: after the 12 h idle or 7-day absolute expiry, opening any panel page (for example `/admin/applications`) lands the admin on the dashboard after login instead of the page they wanted. This is a usability problem only.
- Fix: pass the current path. The layout has no pathname, so either set it in `src/middleware.ts` (header `x-pathname` for `/admin` routes) or redirect from each page. Simplest: have the client 401 handler and the toast link use `/admin/login?next=${encodeURIComponent(location.pathname)}`.
- Effort: S

[V1C-13] Cache key includes the full query string even for locale pages that ignore it, so tracking parameters (fbclid, utm_*) turn shared-link traffic into 100% misses
- Severity: Low
- Confidence: High
- Location: worker.ts:143-146
- Evidence:
  ```ts
  `${url.origin}/__cache/v${version}/${vary}${url.pathname}${url.search}`
  // no [locale] page reads searchParams (grep: none outside admin); only `_rsc` matters for pages
  ```
- Impact:
  - News shared on Facebook or Telegram channels arrives with unique `fbclid` or `utm_*` values. Every click is a MISS that renders from D1 and stores a new single-use entry.
  - The cache gives no protection exactly during traffic spikes (for example an admission announcement).
  - This is a reliability and cost view; the abuse view is V1S-05.
- Fix: for `LOCALE_PAGE` paths build the key from the pathname plus `_rsc` only. For `/api/public/*` keep only the known params (`before`, `limit`, `locale`) in sorted order.
- Effort: S

[V1C-14] Cached HTML may carry browser-style streamed metadata (`<title>`/OG tags in `<body>`) and be served to link-preview bots, because the key ignores User-Agent class
- Severity: Low
- Confidence: Low
- Location: worker.ts:33-38, worker.ts:143-146
- Evidence:
  ```ts
  const RSC_VARY = ['rsc','next-router-prefetch','next-router-state-tree','next-router-segment-prefetch'];
  const vary = await sha1(RSC_VARY.map((h) => request.headers.get(h) || '').join('\n'));   // no UA bucket
  ```
- Impact:
  - Since Next 15.2, async `generateMetadata` streams for normal browsers (tags end up in `<body>`), but blocks for "HTML-limited bots" (facebookexternalhit, Twitterbot, WhatsApp, …).
  - If a browser fills the PoP cache, those bots receive the browser variant. Shared news links may then show no title or image preview, and only for some PoPs and some time windows, so it looks random.
  - To confirm: with the deployed build, `curl` a news page with a browser UA, then with `facebookexternalhit/1.1`, and compare where `og:title` sits. Alternatively check `htmlLimitedBots` handling in the installed Next.
- Fix: add a bot bucket to the key, using Next's own `HTML_LIMITED_BOT_UA_RE` or a similar regex (`isBot ? 'b' : 'h'`). Or set `htmlLimitedBots: /.*/` in next.config so metadata always blocks.
- Effort: S

[V1C-15] `create-admin.mjs` leaves its temp SQL file (Telegram ID and name) behind when wrangler fails
- Severity: Low
- Confidence: High
- Location: scripts/create-admin.mjs:53-73
- Evidence:
  ```js
  try {
    …
    if (res.error) { console.error(res.error.message); process.exit(1); }   // process.exit skips finally
    if (res.status !== 0) process.exit(res.status ?? 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
  ```
- Impact: on any wrangler failure (not logged in, migration 0002 not applied yet, wrong DB), `/tmp/ax-admin-*/admin.sql` with the admin's Telegram ID and name stays on disk. This is minor PII left behind, and repeated attempts accumulate directories.
- Fix: set `process.exitCode = …` and `return` (or do the `rmSync` before `process.exit`) instead of calling `process.exit()` inside the `try`.
- Effort: S
