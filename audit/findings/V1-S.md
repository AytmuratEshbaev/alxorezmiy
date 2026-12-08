# V1-S — Security lens (auth / Telegram login / session / CSRF / rate limit / webhook / worker edge cache + CSP)

- Unit / lens: V1-S, SECURITY
- Snapshot: git HEAD `d48e458`
- Scope (all read fully): worker.ts; src/middleware.ts; src/lib/auth/{approval,session,reauth}.ts; src/lib/telegram/{bot,updates}.ts; src/lib/http.ts; src/lib/rate-limit.ts; src/lib/cf.ts; src/app/api/admin/login/route.ts; src/app/api/admin/login/poll/route.ts; src/app/api/admin/logout/route.ts; src/app/api/admin/reauth/route.ts; src/app/api/telegram/webhook/route.ts; src/app/admin/login/{page,LoginForm}.tsx; src/app/admin/layout.tsx; src/app/admin/(panel)/layout.tsx; src/components/admin/TelegramApproval.tsx; src/contexts/AuthContext.tsx; migrations/0002_telegram_login.sql; scripts/create-admin.mjs; scripts/setup-bot.mjs
- Files opened outside scope only to trace data flow: src/app/api/admin/users/route.ts, src/app/api/admin/users/[id]/route.ts, migrations/0001_init.sql (FK lines), wrangler.jsonc, next.config.mjs (headers), public/_headers, src/i18n/routing.ts, grep over src/app/api/**, src/app/admin/(panel)/** and src/app/[locale]/**.

## Assumptions
- Production is reached only through the custom domains (workers_dev=false, preview_urls=false), so Cloudflare always sets `CF-Connecting-IP`.
- Attacker models considered: anonymous internet user; any Telegram user; a holder of a stolen admin session cookie. A malicious admin is out of scope because there is only one flat role.
- `node_modules/` is not installed in this checkout, so the behaviour of next-intl, OpenNext and Next.js comes from what I know of the upstream code. Findings that depend on it have a lowered Confidence and say how to confirm them.
- None of the conclusions depend on Telegram's server checking `callback_data` against the buttons. Even if a user can forge callback data, only the bound admin's `from.id` is accepted, and there is one guess per request.

## Unread files
none

## Checked — no issue found
- Login request id = 16 random bytes (base64url, 128 bits). Brute-forcing or enumerating ids is not feasible. The browser secret is 32 random bytes; only sha256 is stored; the lookup needs id AND secret_hash (approval.ts:91-131, 199-207). Comparing a hash in SQL is not timing-exploitable.
- Single use: approval is consumed by an atomic `DELETE ... WHERE id=? AND status='approved'` and `meta.changes` is checked (approval.ts:224-228). Parallel polls cannot create two sessions.
- Before approval the poll response returns only `pending`/`expired`. `not_admin`/`denied` only tell the browser the outcome. No code, admin identity or Telegram data leaks.
- Status transitions are guarded in SQL: the bind needs `pending` + (`admin_id IS NULL` or the same admin) (updates.ts:93-99). `not_admin` is set only while unbound (updates.ts:81-87). Approve/deny needs `pending AND expiresAt > now` (updates.ts:152-157). Expiry is checked in /start, in the callback (JS + SQL) and in poll.
- Callback parsing is an anchored regex `^a:([\w-]{10,64}):(\d{2}|x)$`. The row is joined to `admins` and `from.id` must equal the bound admin's `telegram_id` (updates.ts:126-144). Reauth requests cannot be claimed through `/start` (`kind = 'login'` filter, updates.ts:69).
- Reauth is bound to the session that opened it (`session_id === currentSessionId()`, and the UPDATE also requires `admin_id` and an unexpired session) (approval.ts:236-247).
- Session: 32-byte random token; only sha256 is stored. The cookie is `__Host-ax_session`, HttpOnly, Secure, SameSite=Lax, Path=/. The 12 h idle timeout is enforced in D1 and in the cookie expiry. The 7-day absolute timeout is enforced. An expired row is deleted on use. The old session of the same browser is deleted at login (fixation). The `verifiedAt` default `''` makes `isRecentLogin` false.
- Revocation when an admin is deleted: `DELETE FROM sessions WHERE admin_id` + delete admin in one batch (users/[id]/route.ts:33-36), plus FK `ON DELETE CASCADE` on sessions and login_requests.
- CSRF: `isSameOrigin` rejects `cross-site` and `same-site` Sec-Fetch-Site, rejects a missing Origin unless `same-origin`, and rejects `Origin: null` (URL throws). It is applied to every POST/PUT/PATCH/DELETE (grep of all 16 route files). Login cookie is SameSite=Strict. GET admin APIs only renew the session (harmless).
- `requireAdmin` is called in every `/api/admin/*` handler except login, poll and logout, which are unauthenticated by design. All `(panel)` pages are `'use client'` and load data only through `requireAdmin` APIs. Skipping the `(panel)/layout.tsx` guard (partial rendering) would expose only client JS, not data.
- The `safeNext` redirect allow-list on /admin/login blocks open redirects (`//`, `.`, `:` are not allowed).
- Webhook: secret = HMAC-SHA256(bot token, constant), 64 hex chars, compared with constant-time `safeEqual`. A missing token returns 401. A non-object body returns 400. Messages from non-private chats are ignored. Replay needs the secret, and state changes are idempotent.
- Bot messages are sent without `parse_mode`, so there is no HTML/Markdown injection. The `client` string is built from a fixed browser/OS list plus Cloudflare geo.
- Secrets: the bot token appears only in the outbound Telegram URL path, which the Telegram Bot API requires. It is not in error messages (`Telegram <method>: <description>`), logs or the client bundle (`server-only`; LoginForm gets only a boolean). wrangler.jsonc enables Workers Logs only (`observability.enabled`), not traces, so subrequest URLs are not recorded. Keep it that way. The login route discloses only that the token is missing (503 text). Low value, not reported.
- `clientIp` uses `cf-connecting-ip` first. The spoofable `x-real-ip`/`x-forwarded-for` fallbacks are reached only when CF does not set the header (next dev). The IPv6 /64 normalisation is correct for full and `::`-compressed forms.
- worker.ts CSP: 16-byte nonce per request. Client-supplied `x-nonce`/`content-security-policy` request headers are overwritten for page paths. `strict-dynamic` makes the `https:`/`'unsafe-inline'` fallbacks inert in CSP3 browsers. `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`. On a cache HIT the stored nonce is replaced with a fresh one, so a nonce is never served twice. The replaced string is a 128-bit random value that is fixed before any reflected input could know it.
- Edge cache stores only GET status 200 for `/{locale}/*`, `/api/public/*` and `/sitemap.xml`. `Set-Cookie` is removed before storing. No public page, `/api/public/*` handler or component calls `cookies()`/`getSessionUser`; the only `headers()` read is `x-nonce`. Admin HTML and admin APIs are never cached. RSC variants are keyed with sha1 of the RSC headers. There are no interception routes, so `Next-Url` does not need keying.
- scripts/create-admin.mjs: telegram id must match `^\d{1,20}$`. The name is escaped as an SQL literal (`'`→`''`), which is enough for SQLite. The SQL goes through a mkdtemp file, and wrangler is spawned with `shell:false`. No command or SQL injection.
- scripts/setup-bot.mjs: the token is read from env or a prompt without echo. Its format is validated and it is never printed. The site must match `^https://[^/]+$`. The HMAC formula matches bot.ts. `allowed_updates` is limited to message/callback_query.
- migrations/0002: `telegram_id UNIQUE NOT NULL`. `secret_hash UNIQUE`. `admin_id` FK cascade. Sessions are cleared when the admins table is rebuilt.

---

[V1S-01] A login request can be approved by a phished admin: anyone can send the deep link, the prompt offers 3 buttons (1-in-3 blind guess), and one approval also gives the 15-minute "recent verification" needed to add a backdoor admin
- Severity: Medium
- Confidence: Medium
- Location: src/app/api/admin/login/route.ts:11-38; src/lib/telegram/updates.ts:92-111; src/lib/auth/approval.ts:169-195; src/lib/auth/session.ts:68-77; src/lib/auth/reauth.ts:10-14
- Evidence:
  ```
  // login/route.ts — any anonymous visitor gets id + code + deep link
  { id: row.id, code: row.code, url: `https://t.me/${username}?start=${row.id}`, ... }
  // updates.ts:92-111 — request binds to whichever admin opens the link, then the prompt is sent
  `UPDATE login_requests SET admin_id = ?1 WHERE id = ?2 AND status = 'pending' AND (admin_id IS NULL OR admin_id = ?1)`
  // approval.ts:170-171 — prompt = correct code + 2 random numbers
  const choices = new Set([row.code]); while (choices.size < 3) choices.add(String(randomInt(10, 99)));
  // session.ts:69 — new session starts with verifiedAt = now → isRecentLogin() true for 15 min
  ```
- Impact: An anonymous attacker clicks "Telegram orqali kirish" and gets an id, a code (for example 47) and a link to the school's real bot. They send the link to a school admin with a pretext such as "confirm in the bot, press 47". The admin opens the link and gets a genuine bot prompt. The prompt does not say "only continue if YOU are logging in now". If the admin presses 47, the attacker's browser gets a full admin session. If the admin taps without reading, the attacker still has a 1-in-3 chance, and can repeat with a new link. Nothing slows prompts for that admin after a wrong tap. Because `createSession` sets `verifiedAt = now`, the attacker can add their own Telegram ID as an admin straight away (`POST /api/admin/users` passes `isRecentLogin`). That gives persistent access to all applications/messages PII and content, even after the session is revoked. No other admin is notified of the new login or the new admin.
- Fix:
  1. Reduce blind-guess odds. Show 6–9 buttons, or make the admin type the 2-digit code as a reply (1/90).
  2. Make the prompt explicit. Add the site host and: "Faqat hozir o'zingiz <host>/admin/login sahifasida kirishni boshlagan bo'lsangiz davom eting. Hech kim sizdan bu raqamni so'ramaydi."
  3. After a `denied`/`x` result for an admin, put that admin on a cooldown (for example 10 min, or no new login prompts after 2 denials in 1 h).
  4. Do not count a login as "recent verification" for add/delete admin. Insert sessions with `verifiedAt = ''` and always require `/api/admin/reauth` for dangerous operations.
  5. Send a bot notification to all admins on every successful login and every admin addition.
- Effort: M

[V1S-02] A stolen session can send reauth prompts to the admin over and over (MFA fatigue, 1-in-3 per blind tap), and "Bu men emas" does not end the session that asked
- Severity: Medium
- Confidence: Medium
- Location: src/app/api/admin/reauth/route.ts:11-34; src/lib/telegram/updates.ts:163-180; src/lib/auth/session.ts:146-158
- Evidence:
  ```
  // reauth/route.ts:14-22 — only throttle is 5/60 s per admin (per PoP); prompt is pushed straight to the admin
  if (!(await rateLimit('LOGIN_LIMITER', `reauth:${auth.user.id}`))) { ...429 }
  await sendApprovalPrompt(auth.user.telegramId, row);
  // updates.ts:170-174 — "not me" only marks the request denied
  } else if (choice === 'x') { await answer('Bekor qilindi'); await editTo(`❌ So'rov bekor qilindi ...`) }
  // session.ts:147 — revokeAllSessions() exists but is never called (grep: no callers)
  ```
- Impact: reauth.ts says reauth exists so that "an old stolen session cannot create a backdoor admin". Someone holding a stolen cookie (shared PC, malware, a forgotten logged-in browser) can call `POST /api/admin/reauth` up to 5 times a minute per Cloudflare PoP. Each call sends a "confirm dangerous action" DM to the admin's Telegram, and the admin does not need to click anything first. A tired or confused admin who taps any number approves with probability 1/3. After that the attacker adds their own admin and stays even after the stolen session expires. If the admin does recognise the attack and presses "Bu men emas", the stolen session stays valid. There is no self-service "log out all devices", because `revokeAllSessions` has no caller. Another admin has to delete and re-add the victim.
- Fix: in `handleCallback`, when `choice === 'x'` (or a wrong number) and `row.kind === 'reauth'`, run `DELETE FROM sessions WHERE id = row.session_id`. Better, revoke all of that admin's sessions and tell them in the bot message. Add a per-admin cooldown after a denied reauth (for example no new reauth prompts for 15 min) and a daily cap. Expose `revokeAllSessions(adminId, true)` as a "Boshqa qurilmalardan chiqish" button. Apply the 3-button odds fix from V1S-01.
- Effort: S

[V1S-03] The webhook returns 503 for permanent Telegram API errors, and the bot replies to every private message, so any Telegram user can trigger retry loops and a growing update backlog
- Severity: Low
- Confidence: Low
- Location: src/app/api/telegram/webhook/route.ts:21-27; src/lib/telegram/updates.ts:36-44, 58-65; src/lib/telegram/bot.ts:28
- Evidence:
  ```
  // updates.ts:40-43 — every private text message (not only /start) goes to handleStart → findAdmin (D1) + sendMessage
  if (!msg?.from || msg.chat.type !== 'private') return; ... return handleStart(msg.from, payload);
  // bot.ts:28 — any non-ok Telegram reply (403 blocked, 400 chat not found, 429 flood) throws
  if (!res.ok || !data.ok) throw new Error(`Telegram ${method}: ${data.description || res.status}`);
  // webhook/route.ts:24-26 — every throw → 503 → Telegram re-delivers the same update
  return NextResponse.json({ ok: false }, { status: 503 });
  ```
- Impact: One or more Telegram accounts flood the bot with messages, or send messages and then block the bot. Each update costs a D1 read and a `sendMessage`. Replies hit Telegram's per-chat or global flood limit (429), or fail with 403. Those are permanent errors, yet each becomes 503, so Telegram re-delivers and retries, multiplying worker invocations and outbound calls. `pending_update_count` grows, which can delay the `/start` and button updates that admin login depends on. (Telegram's exact retry and ordering behaviour is not documented. Confirm with `npm run bot:check` on a staging bot under load.)
- Fix: return 503 only for transient infrastructure errors (D1). Catch Telegram API errors from `sendMessage` in `handleStart`, log them, and return 200. Reply to non-`/start` text at most once per user per N minutes, for example with an in-memory or D1 throttle keyed on `from.id`, or ignore non-command messages.
- Effort: S

[V1S-04] Edge cache does not key or strip `X-Forwarded-Host`, so a next-intl `Link` hreflang header pointing at an attacker host can be cached and served to everyone at that PoP
- Severity: Low
- Confidence: Low
- Location: worker.ts:128-134, 143-170 (with src/middleware.ts:4, src/i18n/routing.ts:4-8)
- Evidence:
  ```
  // worker.ts:130-133 — only nonce headers are rewritten; all other client headers reach Next/middleware
  const headers = new Headers(request.headers); headers.set('content-security-policy', ...); headers.set('x-nonce', nonce);
  // worker.ts:144-145 — cache key = version + RSC-header hash + path + query (no Host/X-Forwarded-* input)
  `${url.origin}/__cache/v${version}/${vary}${url.pathname}${url.search}`
  // worker.ts:165-169 — whole response (incl. middleware `Link` header) stored as public for 1800 s
  ```
- Impact: As far as I know the upstream code, next-intl middleware builds its default `Link: <…>; rel="alternate"; hreflang=…` header from `x-forwarded-host` (then `host`). Cloudflare passes a client-supplied `X-Forwarded-Host` through to the Worker. An attacker requests `/uz` (cache MISS right after a version bump or TTL expiry) with `X-Forwarded-Host: evil.example`. The response, including hreflang alternates pointing to `https://evil.example/{uz,ru,en,kk}`, is then stored under the normal key. Every visitor and crawler routed through that PoP gets it for up to 30 min. The attacker can repeat this after each expiry. The impact is SEO/hreflang hijacking (the attacker controls the reciprocal links), not script execution. To confirm without touching production: on `wrangler dev` or a staging domain, send one request with `X-Forwarded-Host` and then a clean request, and compare the `Link` header.
- Fix: in worker.ts, before calling `openNext.fetch`, remove the forwarding headers clients can spoof. Run `headers.delete('x-forwarded-host'); headers.delete('forwarded');` and set `x-forwarded-proto` to `https`. Do this for every request, not only nonce paths. As defence in depth, remove `Link` from `stored` before `cache.put`, or set `alternateLinks: false` in `defineRouting` and keep hreflang in page metadata, which is built from `NEXT_PUBLIC_SITE_URL`.
- Effort: S

[V1S-05] The edge cache key contains the raw query string, so anyone can bypass the cache and fill it with junk keys
- Severity: Low
- Confidence: High
- Location: worker.ts:94-101, 144-146
- Evidence:
  ```
  const key = new Request(
    `${url.origin}/__cache/v${version}/${vary}${url.pathname}${url.search}`
  );
  ```
- Impact: `/{locale}/*` pages are `force-dynamic` and read D1 on every render. None of them reads `searchParams`; only `/api/public/news` (before, limit) and `/api/public/search` (locale) do. Adding a random `?x=<n>` gives a guaranteed MISS: a full SSR plus D1 queries per request, with no rate limit on public GETs. Each response is also stored as a new 30-min entry. A cheap flood turns cached traffic into origin and D1 load (cost, D1 limits, slower pages for real users). It also evicts real entries from the per-colo cache.
- Fix: normalise the key per route. For locale pages keep only `_rsc` (or nothing, since the RSC headers are already hashed). For `/api/public/news` keep only `before` and `limit`, and for `/api/public/search` keep only `locale`, with sorted parameters. Example: `const keep = ALLOWED[route] ?? []; const qs = new URLSearchParams([...url.searchParams].filter(([k]) => keep.includes(k)).sort());`. Optionally add a Cloudflare WAF or rate-limiting rule for unknown query parameters on these paths.
- Effort: S

[V1S-06] Rate limiting is per PoP, falls back silently to a weak per-isolate limiter that an attacker can reset, and poll/cancel are not throttled
- Severity: Low
- Confidence: Medium
- Location: src/lib/rate-limit.ts:15-26, 29-44; src/app/api/admin/login/poll/route.ts:6-12; src/app/api/admin/login/route.ts:41-49
- Evidence:
  ```
  // rate-limit.ts:24 — whole fallback map is cleared once 5000 keys exist
  if (memory.size > 5000) memory.clear();
  // rate-limit.ts:36 — missing binding → silent per-isolate fallback (no log)
  if (!binding) return memoryLimit(`${limiter}:${key}`);
  // poll/route.ts — no rateLimit(): any cookie value ≤128 chars → one D1 SELECT per request
  ```
- Impact: The binding is configured (wrangler.jsonc:41-58), but its counters are per Cloudflare location. If the binding is missing (bad deploy or config) or errors, limits fall back to per-isolate memory. An attacker rotating more than 5000 keys (for example IPv6 /64s from one /48) can clear that memory and reset every counter, including `reauth:<adminId>`. Fail-open is logged only on a binding error, not when the binding is absent. `POST /api/admin/login/poll` and `DELETE /api/admin/login` have no limiter, so each request can cost a D1 read or delete. That is cheap, but unbounded.
- Fix: log once (`console.error`) when the binding is absent in production. In fallback mode evict the oldest keys instead of `clear()`. In production, deny login/reauth when the limiter is unavailable (fail closed). Add a looser limiter for poll (for example 60/60 s per IP, legit clients poll every 2 s), or reject poll early when the `__Host-ax_login` cookie is not 43 base64url characters.
- Effort: S
