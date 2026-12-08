# V3-C — Public endpoints, render sinks, config — CORRECTNESS & RELIABILITY lens

Unit / lens: V3-C (correctness & reliability). Snapshot: working tree at audit time (MAP: HEAD d48e458).

Scope (all read fully):
src/app/api/apply/route.ts; src/app/api/send-message/route.ts; src/app/api/public/news/route.ts; src/app/api/public/search/route.ts; src/lib/turnstile.ts; src/lib/email.ts; src/lib/utils.ts; src/lib/seo.ts; src/components/admission/ApplicationForm.tsx; src/components/contact/ContactForm.tsx; src/components/ui/Turnstile.tsx; src/components/ui/SearchModal.tsx; src/components/news/NewsLoadMore.tsx; src/components/ui/JsonLd.tsx; src/app/[locale]/layout.tsx; src/app/[locale]/news/[id]/page.tsx; src/app/sitemap.ts; src/app/robots.ts; next.config.mjs; open-next.config.ts; public/_headers; wrangler.jsonc.

Opened outside scope only to trace data flow: worker.ts, src/lib/db/queries.ts, src/lib/http.ts, src/lib/rate-limit.ts, src/lib/cf.ts, src/lib/db/rows.ts, src/lib/image-loader.ts, src/components/ui/FormFeedback.tsx, src/contexts/ThemeContext.tsx, src/app/[locale]/news/page.tsx, src/app/layout.tsx, src/middleware.ts, src/i18n/routing.ts, src/lib/db/admin-crud.ts (lines 110-215), src/lib/admin-api.ts (185-240), src/app/admin/(panel)/news/page.tsx (date helpers), src/messages/*.json (key check by script), package.json, README.md (deploy section), public/manifest.json (head).

Assumptions:
- A1: `node_modules/` is not installed in this checkout, so library behaviour (@ducanh2912/next-pwa 10.2.9 defaults, OpenNext dummy incremental cache) is stated from the libraries' documented defaults, not from source. Each such finding says how to confirm.
- A2: Workers Static Assets serve only the assets of the currently deployed Worker version (no retention of previous builds' `/_next/static/*`), and `caches.default` entries survive a deploy. This is Cloudflare's documented behaviour; it is the basis of V3C-02.
- A3: `public/_headers` is copied into `.open-next/assets/` by the OpenNext build and honoured by Workers Static Assets.
- A4: Next 15 returns HTTP 500 (not 200) when a server-component error on `news/[id]` reaches `error.tsx` before the shell is flushed, so the worker (caches 200 only) does not store DB-error pages. Not verified by running a build.
- A5: Whether apex and `www` are both live without a zone-level redirect is unknown (wrangler.jsonc:22-23 tells operators to attach both); not raised as a finding.
- A6: No requests were made to Turnstile, Resend, Cloudflare or production. SQLite LIMIT behaviour was checked locally with Python's sqlite3 (3.53.1), which D1 is built on.

Unread files: none.

Checked — no issue found:
- Client/server validation parity: phone regex identical (`/^[+\d][\d\s()-]{6,19}$/`, client trims like server); email regex identical; required fields match.
- Server error strings are Uzbek-only, but clients ignore the body and map status → localized text (`submitErrorFromStatus` + FormFeedback: 403/429/other). All translation keys used by the in-scope client components exist in uz/ru/kk/en (checked by script); all client-component namespaces are in `CLIENT_NAMESPACES`.
- Double-submit: `<fieldset disabled>` + disabled button while sending; button SSR-renders disabled until a Turnstile token exists, so implicit (Enter) submission is impossible before hydration.
- Turnstile: token cleared on expired/timeout/error callbacks; widget reset after every submit attempt (finally); script-load failure shows a localized "unavailable — call/email the school" message; widget re-rendered on theme/locale change with valid `theme` values; StrictMode double-effect safe (`cancelled` flag); siteverify called last, after validation, so validation failures do not burn tokens; fail-closed when the secret is missing in production.
- API persistence semantics: D1 insert first; on success email runs via `ctx.waitUntil` (never throws); on D1 failure the email is awaited and 503 is returned if it also fails, so the user never gets "success" while nothing was stored or sent.
- Public news API: cursor `(publishedAt,id)` with matching `ORDER BY publishedAt DESC, id DESC` and tuple predicate — no skips/duplicates on equal timestamps; `limit` clamped 1..48 (see V3C-09 for non-integers); invalid cursor → 400 (not edge-cached).
- Search API: locale whitelisted before being spliced into column names; per-locale fallback `COALESCE(NULLIF(col_l,''), col_uz)`; bounded result sets (100/200/200) in one `db.batch`; edge-cached per cache version; client keeps a 5-min sessionStorage cache and aborts on unmount.
- news/[id]: any id string (non-hex, huge) → parameterized lookup → `notFound()`; drafts → 404; metadata for missing item is `noindex`; DB errors go to error boundary (not a false 404); related-news failure isolated with `safe()`; per-field locale fallback with correct `lang` attributes; JSON-LD serialized with `safeJsonLd` (`<`, `>`, `&`, U+2028/9 escaped); `formatDate` uses Asia/Tashkent (kk path adds fixed +5h, correct — no DST).
- seo.ts: canonical = self per locale, hreflang for all 4 locales + x-default (/uz); relative OG images resolved via `metadataBase` (layout) or `absoluteUrl`; `SITE_URL` falls back to https://alxorezmiy.uz when NEXT_PUBLIC_SITE_URL is missing (Turnstile hostname check is then skipped, not broken).
- [locale]/layout: invalid locale → `notFound()` (metadata path also guarded); `lang` = `kaa` for /kk; theme pre-paint script reads the same `theme` key/values as ThemeProvider; nonce passed to the inline script.
- escapeHtml covers & < > " '; email bodies escape every user field; `emailLayout` only interpolates escaped values.
- Headers in 3 places do not conflict: worker.ts `set()`s identical values over next.config `headers()` for dynamic responses; `public/_headers` covers static assets (which bypass the worker); `/sw.js` is `no-cache`; `/_next/static/*` immutable.
- PWA: user `runtimeCaching` replaces next-pwa defaults (extendDefaultRuntimeCaching=false), so HTML/RSC are not runtime-cached; `/api/*` NetworkOnly; `cacheStartUrl:false`; admin chunks and hero excluded from precache; public precache is ~10 KB besides hero.
- wrangler.jsonc: compatibility_date 2026-10-01 (not in the future), `nodejs_compat` present (required by OpenNext), rate-limit period 60 valid, `workers_dev`/`preview_urls` false. open-next.config.ts default (no incremental cache) is consistent with force-dynamic pages; static `robots.txt` still renders on demand.

---

[V3C-01] next-pwa reloads every open page when the connection returns — typed form data and admin edits are lost
- Severity: Medium
- Confidence: Medium (library default; confirm with `grep -rn reloadOnOnline node_modules/@ducanh2912/next-pwa/dist` after `npm ci`, or search the built client chunk for `addEventListener("online"` + `location.reload`)
- Location: next.config.mjs:10-17
- Evidence:
      const pwa = withPWAInit({
        dest: 'public',
        disable: process.env.NODE_ENV === 'development',
        register: true,
        cacheStartUrl: false,
        publicExcludes: [...],
        workboxOptions: { skipWaiting: true, ... }
  `reloadOnOnline` is not set; in @ducanh2912/next-pwa 10.x it defaults to `true`, which injects `window.addEventListener('online', () => location.reload())` into the registered client bundle (all pages, including /admin).
- Impact: On flaky mobile/Wi-Fi links (common for the target audience) an `offline → online` transition reloads the page. A parent half-way through the admission form, a visitor writing a contact message, or an admin writing a long news article in the admin modal loses everything typed, with no warning. The site has no offline fallback page, so the reload buys nothing.
- Fix: add `reloadOnOnline: false` to `withPWAInit({...})`. Optionally show a small "you are offline" banner instead.
- Effort: S

[V3C-02] Edge-cached HTML/RSC outlives a deploy — for up to 30 min pages reference deleted JS chunks (no hydration: forms stay disabled)
- Severity: Medium
- Confidence: Medium (see A2; overlaps worker.ts owned by V1 — raised here because the deploy/config path and the public forms are in this unit)
- Location: worker.ts:143-146 (cache key), worker.ts:29 (TTL 1800 s), package.json:16 (`deploy` script), open-next.config.ts:5
- Evidence:
      const key = new Request(
        `${url.origin}/__cache/v${version}/${vary}${url.pathname}${url.search}`
      );
      // version = D1 cache_version.v — bumped only by admin writes (db/cache.ts), not by deploys
      "deploy": "opennextjs-cloudflare build && opennextjs-cloudflare deploy",
- Impact: After any deploy that changes client code, cached `/uz/...` HTML and RSC payloads (per PoP, up to 30 min) still point at the previous build's hashed `/_next/static/chunks/*.js`. Those files are not in the new asset set, so they fall through to the worker and 404. The page renders as static HTML but never hydrates: the admission/contact submit button stays disabled with "Running security check…", search, mobile menu and "Load more" do nothing. Client navigations from a fresh page that receive a cached old RSC payload hit ChunkLoadError and hard-reload into the same broken cached HTML. Nothing clears it except an admin content edit or TTL expiry.
- Fix: include the build identity in the cache key (e.g. inject `BUILD_ID` at build via a wrangler `define`/var written by the deploy script, key `/__cache/<build>/v<version>/...`), or bump `cache_version` as the last deploy step (`wrangler d1 execute DB --remote --command "UPDATE cache_version SET v=v+1 WHERE id=1"`). Consider OpenNext skew protection if preview URLs are ever enabled.
- Effort: S

[V3C-03] Admin notifications use the Resend sandbox sender and fail silently — new applications can go unnoticed
- Severity: Medium
- Confidence: Medium (depends on whether ADMIN_EMAIL is exactly the Resend account owner's address and on secrets being set; not verifiable without the dashboard)
- Location: wrangler.jsonc:61; src/lib/email.ts:15-18, 35-40
- Evidence:
      "RESEND_FROM": "Al-Xorazmiy <onboarding@resend.dev>"          // wrangler.jsonc:61
      if (!apiKey || !to) return false;                              // email.ts:17 — no log
      const from = getSecret('RESEND_FROM') || 'Al-Xorazmiy <onboarding@resend.dev>';
      if (!r.ok) console.warn('[email] Resend failed:', r.status, await r.text());
- Impact: Resend only delivers mail from `onboarding@resend.dev` to the account owner's own address; any other ADMIN_EMAIL (or a comma-separated list, which the code supports) gets a 4xx and no email. Missing RESEND_API_KEY/ADMIN_EMAIL returns false without any log line. Because the D1 insert succeeded, the user sees success and the only trace is a `console.warn` (or nothing). During admission season the school relies on these notifications; applications sit unseen until someone opens /admin/applications. In the D1-failure path the same misconfiguration turns every submission into a 503.
- Fix: verify the school domain in Resend and set `RESEND_FROM` to e.g. `Al-Xorazmiy <noreply@alxorezmiy.uz>`; log `console.error` when key/recipient are missing; add a deploy checklist item (send a test application after deploy). Optionally show an "unread applications" badge on the admin dashboard as a second channel.
- Effort: S

[V3C-04] IPv6 visitors: a /64 CIDR string is sent to Turnstile siteverify as `remoteip`
- Severity: Medium
- Confidence: Low (the bug is certain; the effect depends on siteverify's handling of a malformed `remoteip` — confirm by calling siteverify from a staging Worker with a real token and `remoteip=2001:db8:1:2::/64`)
- Location: src/lib/rate-limit.ts:51-61; src/app/api/apply/route.ts:30,50; src/app/api/send-message/route.ts:31,50; src/lib/turnstile.ts:23
- Evidence:
      // rate-limit.ts clientIp()
      if (!ip.includes(':')) return ip;
      ...
      return `${[...groups, '0', '0', '0', '0'].slice(0, 4).join(':')}::/64`;
      // apply/route.ts
      const ip = clientIp(req);            // used for the rate-limit key ...
      if (!(await verifyTurnstile(str(body.turnstileToken), ip))) {   // ... and for Turnstile
      // turnstile.ts:23
      if (ip && ip !== 'unknown') body.append('remoteip', ip);
- Impact: `clientIp` is designed for rate-limit bucketing, but the same value is forwarded to Turnstile as the visitor IP. For every IPv6 visitor siteverify receives `"xxxx:xxxx:xxxx:xxxx::/64"`, which is not an IP address. Best case the anti-abuse IP signal is lost; if siteverify rejects the malformed field (e.g. `bad-request`), every IPv6 user gets 403 "security check failed" on both forms on every attempt.
- Fix: keep the raw address for Turnstile: `const rawIp = req.headers.get('cf-connecting-ip') ?? ''`; pass `rawIp` to `verifyTurnstile`, use `clientIp(req)` only for `rateLimit` keys.
- Effort: S

[V3C-05] Server length limits are not enforced on the client; a 400 is shown as a generic "try again later" error
- Severity: Low
- Confidence: High
- Location: src/components/admission/ApplicationForm.tsx:20-28, 55-57, 89-101, 157-164; src/components/contact/ContactForm.tsx:18-27, 55-57; src/app/api/apply/route.ts:47-49; src/app/api/send-message/route.ts:44-49; src/components/ui/Turnstile.tsx:149-153
- Evidence:
      // server (apply)
      if (studentName.length > 120 || grade.length > 20 || message.length > 2000) {
        return jsonError('Maydonlar uzunligi cheklovdan oshib ketdi', 400);
      // server (send-message): message > 5000 || subject > 200 || name > 100, email > 254
      // client: no maxLength attributes, validate() checks only emptiness/format
      if (status === 403) return 'forbidden'; if (status === 429) return 'rate_limited'; return 'error';
- Impact: A parent who writes a >2000-character note (or a visitor with a >5000-character message / >100-char name) gets "An error occurred… please try again later" with no field highlighted. Retrying can never succeed, each retry consumes a Turnstile token and one of the 5/min rate-limit slots, and the user eventually sees "too many attempts". The submission is effectively lost.
- Fix: add `maxLength` to the inputs/textarea matching the server (120/2000; 100/254/200/5000) and a length check in `validate()`; optionally return `{ field }` with 400 and map it to a field error.
- Effort: S

[V3C-06] Rate limit is consumed before validation and keyed per IP — shared networks (school Wi-Fi, CGNAT) get 429 on busy days
- Severity: Low
- Confidence: Medium
- Location: src/app/api/apply/route.ts:30-33 (before validation at 35-52); src/app/api/send-message/route.ts:31-34; wrangler.jsonc:41-49
- Evidence:
      const ip = clientIp(req);
      if (!(await rateLimit('FORM_LIMITER', `apply:${ip}`))) {
        return jsonError("Juda ko'p so'rov...", 429);
      }
      const studentName = str(body.studentName); ...   // validation only after the hit is counted
      "simple": { "limit": 5, "period": 60 }
- Impact: 5 attempts per minute per public IP, counting invalid attempts. On an open day where parents submit applications from the school's Wi-Fi (one public IP), or on mobile CGNAT, the 6th submission in a minute is refused with "too many attempts"; users who hit a server-side 400 (V3C-05) burn their own quota quickly.
- Fix: run cheap validation (and ideally Turnstile) before `rateLimit`, so only well-formed, human-verified submissions are counted; consider a higher limit for /api/apply (e.g. 20/60 s) since Turnstile already gates it.
- Effort: S

[V3C-07] Server accepts junk phone numbers and any grade string
- Severity: Low
- Confidence: High
- Location: src/app/api/apply/route.ts:40-49; src/components/admission/ApplicationForm.tsx:10, 24
- Evidence:
      if (!/^[+\d][\d\s()-]{6,19}$/.test(phone)) {       // "+------" passes: zero digits required
      if (studentName.length > 120 || grade.length > 20 || message.length > 2000) {   // grade: any ≤20-char string
      const GRADES = ['5', '6', '7', '8', '9', '10', '11'];                            // client only
- Impact: The phone pattern requires no minimum number of digits (e.g. `+------` or `+ ( ) - -` pass on both client and server), and Uzbek numbers are not normalized (`90 123 45 67`, `+998901234567`, `8 90…` all stored differently), so staff may be unable to call back. `grade` is free text server-side (subject line becomes `[Qabul] X — abc-sinf`).
- Fix: count digits (`phone.replace(/\D/g,'').length` between 9 and 12; if 9, prefix 998) and store a normalized `+998XXXXXXXXX`; validate `grade` against the same `['5'..'11']` list on the server.
- Effort: S

[V3C-08] "Load more" cursor is derived differently by the page and the API; published rows with empty `publishedAt` break pagination
- Severity: Low
- Confidence: Medium (requires a published row with `publishedAt = ''`, reachable via PATCH with `publishedAt:''` and no `status`, admin-crud.ts:201-202, or imported data)
- Location: src/app/[locale]/news/page.tsx:34 (outside scope, producer); src/lib/db/queries.ts:52-54, 62-64; src/app/api/public/news/route.ts:11-15, 20-21
- Evidence:
      const cursor = hasMore && last ? `${newsDate(last)}|${last.id}` : null;  // page: publishedAt || createdAt
      return `${item.publishedAt}|${item.id}`;                                    // API newsCursor: publishedAt only
      if (sep < 1 || !Number.isFinite(Date.parse(at)) || before.length > 120) {
        return jsonError('Invalid cursor', 400);
- Impact: If such a row is the last item of an API page, `nextCursor` is `|<id>` → every further click returns 400 and the button shows "retry" forever. If it is the last item of the first page, the page builds the cursor from `createdAt` while SQL orders by `publishedAt` (where '' sorts last), so the second page re-shows or skips items. Such rows also show their `createdAt` date on cards but sort at the very end.
- Fix: use one helper for both (`newsCursor`), and guarantee the invariant `status='published' ⇒ publishedAt <> ''` in admin-crud (reject/auto-fill instead of `SET "publishedAt" = ''`), or order by `COALESCE(NULLIF(publishedAt,''), createdAt)` consistently in list, page and cursor.
- Effort: S

[V3C-09] Non-integer `limit` on /api/public/news returns 500 (SQLite "datatype mismatch")
- Severity: Low
- Confidence: High (reproduced with sqlite3 3.53.1: `LIMIT ?` bound to 2.5 → `datatype mismatch`)
- Location: src/app/api/public/news/route.ts:9, 18
- Evidence:
      const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 12, 1), 48);
      const page = await getNewsPage(before, limit + 1);    // ?limit=1.5 → LIMIT 2.5
- Impact: `?limit=1.5` (or any fractional value) produces a logged 500 instead of a 400/clamped result; noise in error monitoring and an easy way to generate error-rate alerts. The real client always sends 12, so users are unaffected.
- Fix: `const limit = Math.min(Math.max(Math.trunc(Number(...)) || 12, 1), 48);`
- Effort: S

[V3C-10] Machine-readable dates use UTC while the visible date uses Tashkent time (off by one day for 00:00–04:59)
- Severity: Low
- Confidence: High
- Location: src/lib/utils.ts:99-102; src/app/[locale]/news/[id]/page.tsx:147 (also NewsCard via formatDateISO)
- Evidence:
      export function formatDateISO(ts) { const d = toDate(ts); return d ? d.toISOString().split('T')[0] : ''; }
      <time dateTime={formatDateISO(date)}>{formatDate(date, loc)}</time>   // formatDate uses timeZone 'Asia/Tashkent'
- Impact: News published between 00:00 and 04:59 Tashkent time (publishedAt is auto-set to "now" on publish) shows e.g. "29 mart 2026" while `datetime="2026-03-28"`; search engines/assistive tech get the previous day.
- Fix: format the ISO date in Asia/Tashkent, e.g. `new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tashkent'}).format(d)`, or emit the full `toISOString()` in `dateTime`.
- Effort: S

[V3C-11] No timeouts on Turnstile/Resend/client fetches and no idempotency key — hung spinners and duplicate submissions
- Severity: Low
- Confidence: Medium
- Location: src/lib/turnstile.ts:26-29; src/lib/email.ts:21-34; src/app/api/apply/route.ts:84-88; src/components/admission/ApplicationForm.tsx:50-54; src/components/contact/ContactForm.tsx:50-54
- Evidence:
      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
      const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: {...}, body: ... });
      } else if (!(await notification)) {        // D1 failed → request waits on Resend
      const res = await fetch('/api/apply', { method: 'POST', ... });   // no AbortSignal
- Impact: If siteverify or (in the D1-failure path) Resend stalls, the request and the form spinner hang with the fieldset disabled and no message. Conversely, if the response is lost after the INSERT (mobile drop), the user sees "error", resubmits, and the school receives duplicate applications (no idempotency).
- Fix: `signal: AbortSignal.timeout(8000)` on server fetches (treat timeout as failure) and ~20 s on the client fetch with the generic error; send a client-generated `submissionId` (crypto.randomUUID) and use it as the row id with `INSERT OR IGNORE`.
- Effort: S

[V3C-12] Search covers only the 100 newest news and lets news crowd out teachers/FAQ; ArrowDown on empty results breaks Enter
- Severity: Low
- Confidence: High
- Location: src/lib/db/queries.ts:156-158; src/components/ui/SearchModal.tsx:107-149, 167-170
- Evidence:
      FROM news WHERE status = 'published' ORDER BY publishedAt DESC LIMIT 100
      for (const n of index.news) { ... out.push(...) }   // news first, then teachers, then faq
      return out.slice(0, 10);
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));   // results empty → -1
- Impact: Older articles are silently unsearchable as the archive grows; a common word matching ≥10 news hides all teacher/FAQ matches. Pressing ↓ while the index is still loading sets `activeIdx` to -1, so Enter does nothing after results appear until the user types again.
- Fix: cap per type (e.g. 5 news, 3 teachers, 3 FAQ) or interleave; raise/remove the 100 limit (titles + 160-char excerpts are small) or add a server-side search for older items; clamp `activeIdx` with `Math.max(0, …)`.
- Effort: S

[V3C-13] Sitemap/robots details: churning lastmod, untranslated locale URLs, /api and /admin not excluded
- Severity: Low
- Confidence: High
- Location: src/app/sitemap.ts:34, 46-61; src/app/robots.ts:7-11; src/app/[locale]/news/[id]/page.tsx:46-50 with src/lib/seo.ts:99, 131-134
- Evidence:
      const now = new Date();
      entries.push({ url: `${base}/${locale}${path}`, lastModified: now, ... });    // every render
      for (const item of news) entries.push({ url: `${base}/${locale}/news/${item.id}`, ... })  // all 4 locales
      disallow: ['/admin/'],
- Impact: Static pages report a new `lastmod` on every cache refill (≤30 min), which search engines learn to ignore (contradicts the FALLBACK_DATE comment). Every article is advertised in 4 locales even when only Uzbek text exists; the /ru, /kk, /en variants render the Uzbek fallback with a self-canonical, i.e. near-duplicate pages. `/admin` (no slash) and `/api/` are crawlable.
- Fix: use a fixed/deploy-time date for static paths and the latest news date for `/` and `/news`; emit news URLs only for locales with a non-empty title/content (or point their canonical to /uz); `disallow: ['/admin', '/api/']`.
- Effort: S

[V3C-14] No-JS / blocked-JS visitors see a permanent "Running security check…" and a disabled button with no alternative
- Severity: Low
- Confidence: High
- Location: src/components/admission/ApplicationForm.tsx:167-183; src/components/contact/ContactForm.tsx:165-180; src/components/ui/Turnstile.tsx:137-142; src/components/ui/FormFeedback.tsx:30-34
- Evidence:
      const blocked = TURNSTILE_ENABLED && !token;                  // true in SSR HTML
      const waitingReason = !blocked ? null : failure ? 'unavailable' : 'verifying';
      {state !== 'sending' && state !== 'success' && waitingReason === 'verifying' && (
        <FormStatus kind="info"><Spinner size={16} /> {t('verifying')}</FormStatus>
- Impact: When JS is disabled or the bundle fails (see V3C-02), the forms show an endless spinner and can never be submitted; there is no `<noscript>` text pointing to the phone/email, unlike the script-failure path which does. Inputs have no `name` attributes, so there is no degraded native submission either.
- Fix: add `<noscript>` inside both forms with the "unavailable — call/email the school" text (reuse `forms.captcha_unavailable`) and the school contacts.
- Effort: S

[V3C-15] Honeypot rejections are silent — false positives drop real applications without a trace
- Severity: Low
- Confidence: Low (depends on browser/password-manager autofill touching the hidden `website` field; confirm by logging hits for a week)
- Location: src/app/api/apply/route.ts:27-28; src/app/api/send-message/route.ts:27-29; src/components/admission/ApplicationForm.tsx:75-86
- Evidence:
      // Honeypot — botlar uchun soxta muvaffaqiyat.
      if (str(body.website)) return NextResponse.json({ ok: true });
- Impact: Any real user whose autofill fills the visually-hidden `website` input gets "success" while nothing is stored or emailed; there is no log line, so the school cannot detect or measure it.
- Fix: `console.warn('[apply] honeypot hit', { len: str(body.website).length })` (no PII) before returning; give the field a non-autofillable name (e.g. `hp_extra`) and `autoComplete="new-password"`-style suppression.
- Effort: S

[V3C-16] Icons: apple-touch-icon is WebP and there is no /favicon.ico
- Severity: Low
- Confidence: Medium
- Location: src/app/[locale]/layout.tsx:57-60
- Evidence:
      icons: {
        icon: '/assets/icons/favicon.svg',
        apple: '/assets/images/logo.webp',
      },
- Impact: iOS home-screen icons require PNG; a WebP apple-touch-icon is typically ignored (iOS falls back to a page screenshot). Browsers/crawlers still request `/favicon.ico`, which does not exist: each request goes through the worker into a Next not-found render (not edge-cached), a small but constant CPU cost and 404 noise.
- Fix: add `public/apple-touch-icon.png` (180×180) and `public/favicon.ico` (or `src/app/favicon.ico`), reference the PNG in `icons.apple`.
- Effort: S

[V3C-17] With image resizing disabled, every `next/image` width points at the same full-size file; missing env var turns resizing on
- Severity: Low
- Confidence: High
- Location: next.config.mjs:62-68; src/lib/image-loader.ts:9-10, 21 (outside scope, loader); .env.production:12
- Evidence:
      images: { loader: 'custom', loaderFile: './src/lib/image-loader.ts', deviceSizes: [640, 828, 1200, 1920], imageSizes: [96, 256, 384] },
      const ENABLED = process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_IMAGE_RESIZING !== '0';
      if (!ENABLED || src.endsWith('.svg') || src.startsWith('data:')) return src;
- Impact: With the committed `NEXT_PUBLIC_IMAGE_RESIZING=0`, srcset lists one URL for all widths, so phones download the stored original (up to 2400 px WebP, ~0.3–0.6 MB, larger for GIF/PNG that the admin downscaler skips) for every card thumbnail — e.g. 12 cards on /news ≈ several MB on mobile data. If the variable is absent at build time (e.g. Workers Builds without `.env.production`), resizing silently turns ON and every image breaks unless Image Transformations is enabled on the zone.
- Fix: enable Transformations on the zone and set the var to 1, or generate smaller variants at upload time (e.g. a 640 px copy for cards); make the loader opt-in (`=== '1'`) instead of opt-out.
- Effort: M
