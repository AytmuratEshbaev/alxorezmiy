# V3-S — Security lens — public forms, public APIs, render sinks, edge/config

- Unit / lens: V3-S, SECURITY. Snapshot: git HEAD `d48e458`.
- Scope (all read fully): src/app/api/apply/route.ts; src/app/api/send-message/route.ts; src/app/api/public/news/route.ts; src/app/api/public/search/route.ts; src/lib/turnstile.ts; src/lib/email.ts; src/lib/utils.ts; src/lib/seo.ts; src/components/admission/ApplicationForm.tsx; src/components/contact/ContactForm.tsx; src/components/ui/Turnstile.tsx; src/components/ui/SearchModal.tsx; src/components/news/NewsLoadMore.tsx; src/components/ui/JsonLd.tsx; src/app/[locale]/layout.tsx; src/app/[locale]/news/[id]/page.tsx; src/app/sitemap.ts; src/app/robots.ts; next.config.mjs; open-next.config.ts; public/_headers; wrangler.jsonc.
- Opened only to trace data flow (not audited as scope): src/lib/http.ts, src/lib/rate-limit.ts, src/lib/cf.ts, src/lib/db/queries.ts, worker.ts, src/lib/image-loader.ts, src/components/news/NewsCard.tsx, src/components/news/NewsShareButtons.tsx (first 80 lines), src/lib/db/admin-crud.ts:90-150, migrations/0001_init.sql (index lines), src/app/admin/layout.tsx (robots meta), .env.production (masked).

## Assumptions
- `process.env.NODE_ENV` is `"production"` inside the deployed Worker: Next.js inlines it at `next build` for server bundles and the OpenNext Cloudflare bundler also defines it. node_modules is not installed in this checkout, so this was not verified against the installed package source. If it were not "production", `verifyTurnstile` would fail OPEN when the secret is missing (src/lib/turnstile.ts:11-16).
- Deployment is on a custom domain (workers_dev/preview_urls false), so `cf-connecting-ip` is always set by Cloudflare and cannot be spoofed. The `x-real-ip` / `x-forwarded-for` fallbacks in rate-limit.ts are never reached in production.
- The Workers plan is unknown. CPU-cost findings assume the Standard usage model (default 30 s CPU limit per request, billed CPU). On the Free plan (10 ms CPU), V3S-01 only kills the attacker's own request.
- Resend behaviour (sandbox sender restrictions, `reply_to` validation) and Turnstile siteverify behaviour are taken from public API documentation and general knowledge. No external service was contacted.
- Legal data-residency of PII (D1/Resend outside Uzbekistan) was not assessed: it is a compliance question, not code.

## Unread files
none

## Checked — no issue found
- Draft leakage: `getNewsById`, `getNewsPage`, `getNewsList`, `getRelatedNews`, `getNewsSitemapEntries` and `getSearchIndex` all filter `status = 'published'` in SQL. news/[id] adds `item.status !== 'published'` → notFound() and noindex metadata. 404s are not edge-cached (worker caches status 200 only).
- XSS sinks: news content is rendered as a React text node (no markdown, no dangerouslySetInnerHTML). SearchModal, NewsLoadMore/NewsCard and PageHeader render DB strings as text. Links are built from DB ids and fixed paths. The only `dangerouslySetInnerHTML` uses are JsonLd (`safeJsonLd` escapes `< > &` and U+2028/2029, so `</script>` and `<!--` cannot break out) and the static HEAD_SCRIPT, which only accepts the localStorage values 'dark' or 'light'.
- Nonce: layout reads `x-nonce`, which worker.ts overwrites on every page path. A client-supplied `x-nonce` only reaches /api, /media and /_next paths, where this layout does not render.
- Email HTML: `escapeHtml` handles all of `& < > " '`. Every user value in `emailLayout` is escaped. Titles and labels are constants. The phone in `tel:` is constrained by the regex. The email field cannot contain whitespace, so CR/LF header injection through `reply_to` is not possible. Resend is called through its JSON API, not raw SMTP.
- Turnstile: fail-closed when the secret is missing in production, token length cap, hostname check (apex plus www), siteverify errors → reject, single-use token (siteverify duplicate check), client resets the widget after every submit. Turnstile runs after the cheap checks and before the D1 write.
- Public POSTs: same-origin check runs first. The honeypot returns the same `{ok:true}` as a real success. FORM_LIMITER is keyed per form and IP (IPv6 grouped to /64). Error bodies are generic (no stack traces or internals). Nothing written to logs contains PII (only D1 error message, Turnstile error codes, Resend status/body).
- Secrets: only `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (public site key `0x4A***`), `NEXT_PUBLIC_IMAGE_RESIZING` and `NEXT_PUBLIC_MEDIA_URL` reach the client. RESEND_API_KEY, ADMIN_EMAIL and TURNSTILE_SECRET_KEY are read only in `server-only` modules. ADMIN_EMAIL is never returned to clients.
- Public GET responses: `/api/public/news` limit is clamped to 48 and the cursor is validated (≤120 chars, parsable date). Search locale is whitelisted before being interpolated into a column name. Results are bounded (100/200/200 rows) and indexed (`idx_news_status_published`, `idx_teachers_order`, `idx_faq_order`).
- next.config.mjs: `poweredByHeader:false`. No `productionBrowserSourceMaps`. Custom image loader; no remotePatterns or `dangerouslyAllowSVG`. The `/news/:id` → `/uz/news/:id` redirect cannot become an open redirect (destination always starts with `/uz/`). PWA: `/api/*` is NetworkOnly, admin chunks are excluded from precache, there is no HTML runtime caching and no navigation fallback.
- sitemap/robots: only published news ids are listed. `/admin/` is disallowed. Admin layout sets `robots: noindex,nofollow`.
- wrangler.jsonc: `workers_dev:false`, `preview_urls:false`, `global_fetch_strictly_public` set. No secrets in vars; D1 `database_id` `4cc1***` is an identifier, not a credential. public/_headers matches the worker's HSTS/XFO/nosniff/Referrer values for static assets. Static assets are repo-controlled: favicon.svg, webp images, manifest.

---

[V3S-01] Quadratic-time email regex runs on unbounded input before the length check (unauthenticated CPU DoS)
- Severity: Medium
- Confidence: High
- Location: src/app/api/send-message/route.ts:44-46 (same regex client-side in src/components/contact/ContactForm.tsx:22, which only affects the user's own browser)
- Evidence:
  ```ts
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
  ```
  `[^\s@]+\.[^\s@]+` overlaps on '.', so it backtracks quadratically. Measured locally in Node 22 (V8, the same regex engine as Workers) with `email = "a@" + "."×N + "@"`: N=10k 187 ms, 20k 618 ms, 40k 2 980 ms, 80k 9 123 ms. The `length > 254` check runs only after the regex.
- Impact: An attacker POSTs `{name, email: <~100–150 KB of dots>, subject, message}` with a matching `Origin` header (trivial outside a browser). The same-origin check and FORM_LIMITER (5/60 s per IP per PoP) are the only gates before the regex. Turnstile and the length limits come later. Each request pins a Worker isolate's event loop for seconds, up to the CPU limit (30 s by default on Standard), so other visitors' SSR requests on that isolate stall. The CPU time is billed. IPv6 /64 rotation and a handful of IPs multiply the effect.
- Fix: Check the length first and use a non-overlapping pattern (verified linear: 160k chars in under 6 ms):
  ```ts
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) …
  ```
  Also apply the body-size cap from V3S-03. Optionally set `"limits": { "cpu_ms": … }` in wrangler.jsonc to bound any future regression. Update ContactForm.tsx:22 to the same regex.
- Effort: S

[V3S-02] IPv6 clients: Turnstile `remoteip` is sent as a "/64" CIDR string, not an IP address
- Severity: Medium
- Confidence: Low
- Location: src/lib/turnstile.ts:23; IP derived in src/lib/rate-limit.ts:57-60; passed from src/app/api/apply/route.ts:30,50 and src/app/api/send-message/route.ts:31,50
- Evidence:
  ```ts
  // rate-limit.ts clientIp(): IPv6 → `${[...groups,'0','0','0','0'].slice(0,4).join(':')}::/64`
  if (ip && ip !== 'unknown') body.append('remoteip', ip);   // turnstile.ts:23
  ```
  For a visitor at `2001:db8:1:2:3:4:5:6`, siteverify receives `remoteip=2001:db8:1:2::/64`.
- Impact: If siteverify treats a malformed `remoteip` as a bad request or invalid input, every IPv6 visitor gets 403 "Tekshiruvdan o'tilmadi" on both forms. Admission applications from mobile/IPv6 networks would be silently lost. If siteverify ignores the value, only the IP-binding signal is lost (minor). The `ip !== 'unknown'` guard suggests the author expected invalid values to matter.
  To confirm: submit a form from an IPv6-only client against staging and look for `[turnstile] rejected: [...]` in Workers Logs, or check the siteverify docs for remoteip validation.
- Fix: Keep the /64 grouping only for the rate-limit key. Pass the raw `cf-connecting-ip` to Turnstile, e.g. `verifyTurnstile(token, req.headers.get('cf-connecting-ip') ?? '')`, or return both values from a helper.
- Effort: S

[V3S-03] Public POST bodies are parsed without a size limit, before the honeypot and rate limit
- Severity: Low
- Confidence: Medium
- Location: src/app/api/apply/route.ts:22-33; src/app/api/send-message/route.ts:22-34; src/lib/http.ts:41-48 (`readJson`)
- Evidence:
  ```ts
  if (!isSameOrigin(req)) return jsonError('Forbidden', 403);
  const body = await readJson<Body>(req);            // req.json(): whole body buffered + parsed
  if (!body) return jsonError('Invalid JSON', 400);
  if (str(body.website)) return NextResponse.json({ ok: true });
  const ip = clientIp(req);
  if (!(await rateLimit('FORM_LIMITER', `apply:${ip}`))) { … }
  ```
- Impact: Any client can send a JSON body up to the Cloudflare plan limit (100 MB on Free/Pro). It is fully buffered and parsed before any throttling, so the rate limit never limits this cost. Bodies of tens of MB can push the 128 MB isolate memory limit, and the isolate is reset together with other in-flight requests. Content-Type is not checked. Field length limits (2 000/5 000 chars) are applied only after parsing. This is also the delivery vehicle for V3S-01.
- Fix: Move `rateLimit` (it needs only the IP) before the body read. Reject `Content-Length` > 16 KB, or a missing length, with 413. Require `content-type: application/json`. Optionally read through a capped reader (`req.body` stream, abort past 16 KB) before `JSON.parse`.
- Effort: S

[V3S-04] Contact email accepted with URL or display-name syntax and used verbatim as Reply-To and in the `mailto:` link
- Severity: Low
- Confidence: High
- Location: src/app/api/send-message/route.ts:44, 71, 76
- Evidence: The current regex accepts both of the following (checked locally): `x@y.z?cc=evil%40a.b&body=hi` and `"Admin"<x@y.z>`.
  ```ts
  replyTo: email,
  ['Email:', `<a href="mailto:${escapeHtml(email)}" …>${escapeHtml(email)}</a>`],
  ```
- Impact: When an admin clicks the address in the notification, the mail client opens a compose window with attacker-chosen CC/BCC/body (mailto parameter injection). The Reply-To can carry an arbitrary display name. Alternatively, Resend rejects the malformed `reply_to` (4xx), so the admin notification is silently dropped (the row is still saved). No HTML or header injection is possible (escaped, no whitespace).
- Fix: Use the strict, linear address regex from V3S-01, which has no `?`, `%`, quotes or angle brackets in the domain. Optionally restrict the local part to `[A-Za-z0-9._%+-]` and build the link as `mailto:${encodeURIComponent(email)}`.
- Effort: S

[V3S-05] Single-line form fields not normalised: `grade` is free text, and control characters/newlines flow into the email Subject
- Severity: Low
- Confidence: Medium
- Location: src/app/api/apply/route.ts:35-49, 70; src/app/api/send-message/route.ts:36-49, 70
- Evidence:
  ```ts
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');   // trims ends only
  if (studentName.length > 120 || grade.length > 20 || message.length > 2000) …   // grade: any text
  subject: `[Qabul] ${studentName} — ${grade}-sinf`,
  subject: `[Sayt] ${subject}`,
  ```
  The client offers only grades 5–11 (ApplicationForm.tsx:10), but the server accepts any string of 20 characters or fewer.
- Impact: Garbage or abusive values reach the admin panel and the admin's inbox. A subject line arrives from the school's own sender with attacker-chosen text, e.g. a fake "admin login expired" notice (phishing lure). Embedded CR/LF, bidi or other control characters in the Subject may make Resend reject the message, so the notification is lost. Low, because everything is HTML-escaped and stored through bound parameters.
- Fix: Whitelist the grade on the server: `if (!/^(?:[5-9]|1[01])$/.test(grade)) return jsonError(…, 400)`. For single-line fields (studentName, name, subject), strip `[\u0000-\u001F\u007F  ‪-‮⁦-⁩]` and collapse whitespace before validation and use.
- Effort: S

[V3S-06] No global ceiling on notification emails or D1 rows from public forms (spam and quota exhaustion)
- Severity: Low
- Confidence: Medium
- Location: src/app/api/apply/route.ts:31, 55-88; src/app/api/send-message/route.ts:32, 55-89; wrangler.jsonc:41-57
- Evidence: The only throttle is per-key `FORM_LIMITER` (5/60 s per IP, per Cloudflare PoP). Every accepted request does one D1 INSERT and one Resend email (`sendAdminEmail(...)` → `runInBackground`). There is no per-day cap, no dedupe (same phone or email), and no notification batching.
- Impact: Turnstile is the real barrier, and solved tokens can be bought cheaply from solver services. With several IPs or IPv6 /64s, an attacker can insert thousands of fake applications or messages a day. Real admission applications get buried in the panel. The Resend quota (free tier 100/day, 3 000/month) runs out, after which genuine notifications silently stop (`console.warn` only).
- Fix: Before emailing, count recent rows, e.g. `SELECT COUNT(*) FROM applications WHERE createdAt > ?` for the last hour. Above a threshold, skip per-item emails and send one digest or alert. Reject or flag a duplicate phone/email within 24 h. Optionally add a second limiter key with a coarser scope, e.g. `apply:global`, with a dedicated namespace.
- Effort: M

[V3S-07] Public API query parameters not canonicalised: fractional `limit` causes a D1 error 500, and junk parameters bypass and pollute the edge cache
- Severity: Low
- Confidence: High
- Location: src/app/api/public/news/route.ts:9, 18, 23-25; src/app/api/public/search/route.ts:10-11; cache key built from the raw query in worker.ts:144-146 (another unit)
- Evidence:
  ```ts
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 12, 1), 48); // "1.5" → 1.5
  const page = await getNewsPage(before, limit + 1);   // binds 2.5 to "LIMIT ?3"
  ```
  SQLite with `LIMIT 2.5` → `datatype mismatch` (reproduced with node:sqlite). The handler then logs `console.error('[public/news]', err)` and returns 500. Search accepts any `locale` (an unknown value falls back to uz), so `?locale=uz&x=<random>` is a fresh cache key each time.
- Impact: Unauthenticated, un-rate-limited GETs. Every unique query string is an edge-cache miss: a D1 query, or for search a 3-statement batch reading up to ~500 rows, plus a new cache object at that PoP. The `limit=1.5` variant also produces an error log line per request (log noise that hides real errors). The cost is bounded by indexes and row limits, so this is cost and noise, not data exposure.
- Fix: In news, `const n = Number(raw); const limit = Number.isInteger(n) ? Math.min(Math.max(n,1),48) : 12;`. Reject unknown parameters, or have worker.ts build the cache key only from whitelisted, validated parameters (`locale` for search; `before`, `limit` for news). For search, return 400 or redirect to the canonical URL when `locale` is not in the whitelist instead of silently falling back.
- Effort: S

[V3S-08] `RESEND_FROM` is the Resend sandbox sender `onboarding@resend.dev`
- Severity: Low
- Confidence: High
- Location: wrangler.jsonc:61; fallback in src/lib/email.ts:18
- Evidence:
  ```jsonc
  "RESEND_FROM": "Al-Xorazmiy <onboarding@resend.dev>"
  ```
- Impact: Resend delivers mail from the shared sandbox sender only to the Resend account owner's own address. If ADMIN_EMAIL is any other address, or a comma-separated list, every notification fails with a Resend 4xx, logged only as `console.warn`. Admins are then never notified of new applications or messages. The mail is also not aligned with the school's domain (no own SPF/DKIM/DMARC), so it lands in spam and cannot be told apart from a spoofed notice. This overlaps with the ops/config lens.
- Fix: Verify `alxorezmiy.uz` in Resend and set `RESEND_FROM="Al-Xorazmiy <noreply@alxorezmiy.uz>"`. Remove the sandbox fallback in email.ts:18 (return false and log when it is unset). Consider surfacing email-send failures somewhere admins will see them, not only in `console.warn`.
- Effort: S
