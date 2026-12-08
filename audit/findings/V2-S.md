# V2-S — Security lens: admin data / settings / stats / upload / users APIs, media route, DB layer

- Unit / lens: V2-S, SECURITY
- Scope (all read fully):
  src/app/api/admin/data/[collection]/route.ts; src/app/api/admin/data/[collection]/[id]/route.ts;
  src/app/api/admin/settings/route.ts; src/app/api/admin/stats/route.ts; src/app/api/admin/upload/route.ts;
  src/app/api/admin/users/route.ts; src/app/api/admin/users/[id]/route.ts; src/app/media/[...key]/route.ts;
  src/lib/db/admin-crud.ts; src/lib/db/cache.ts; src/lib/db/queries.ts; src/lib/db/rows.ts; src/lib/db/schema.ts;
  src/lib/media.ts; migrations/0001_init.sql
- Opened outside scope only to trace data flow / confirm protections: src/lib/http.ts, src/lib/auth/session.ts,
  src/lib/auth/reauth.ts, migrations/0002_telegram_login.sql, src/lib/admin-api.ts (upload/delete helpers),
  src/components/admin/ImageField.tsx, src/components/admin/useUploadTracker.ts, src/components/layout/SocialLinks.tsx,
  src/components/layout/Footer.tsx, src/app/[locale]/contact/page.tsx, src/components/teachers/TeacherCard.tsx,
  src/components/ui/JsonLd.tsx + src/lib/seo.ts (safeJsonLd), src/lib/utils.ts (telHref/filled), src/lib/image-loader.ts,
  src/app/api/public/news/route.ts, worker.ts (CSP img-src, cache paths, finalize()).

## Assumptions
- Admins are trusted and the flat single-role model is intentional. Findings about admin-reachable actions are rated
  for the realistic threat: a stolen/abused session (cookie theft, shared/unlocked device) or a rogue admin — not an
  anonymous attacker. No unauthenticated path to data/mutation was found in scope, hence no Critical/High.
- `NEXT_PUBLIC_MEDIA_URL` is empty in production (per `.env.production`), so all media is served through
  `src/app/media/[...key]/route.ts` (regex-validated key, `nosniff`, worker security headers). If it is ever pointed at a
  public R2 custom domain, those protections (key regex, nosniff, HSTS etc.) no longer apply — re-review then.
- Next.js 15 auto-implements HEAD (by calling the GET handler) and OPTIONS for route handlers; `requireAdmin` skips the
  same-origin check for HEAD, which is safe because HEAD only ever maps to the read-only GET handlers here.
- D1 enforces foreign keys by default (so `login_requests.admin_id ... ON DELETE CASCADE` fires on admin delete).
- The production `settings` row has only been written through `PUT /api/admin/settings` (no legacy import with
  unvalidated URL values; React 18 does not block `javascript:` hrefs, so a legacy bad value would not be caught).

## Unread files
- none

## Checked — no issue found
- AuthN/AuthZ: every exported handler in scope (data GET/POST/PATCH, data/[id] PATCH/DELETE, settings GET/PUT, stats GET,
  upload POST/DELETE, users GET/POST, users/[id] PATCH/DELETE) calls `requireAdmin(req)` as its first statement, before
  reading the body. `requireAdmin` = session lookup + same-origin check for every non-GET/HEAD method
  (src/lib/http.ts:31-38). Only `/media/[...key]` GET is public, by design. No IDOR concept (single role).
- SQL injection: all dynamic identifiers come from the `COLLECTIONS` whitelist (table, `columns` keys, `sortable`,
  `filterable`, `cursorColumn`, `FILE_REFERENCES`) and are additionally quoted by `ident()`; `pickColumns`/`buildSet`
  iterate schema keys, never client keys; ORDER direction constrained to ASC/DESC; LIMIT and all values bound;
  `before` cursor checked by ISO regex; `getCollection` uses `hasOwnProperty` (no `__proto__`/`constructor` lookups);
  bulk PATCH ids are bound placeholders, ≤500, ≤64 chars, chunked under D1's 100-param limit; `queries.ts`
  `getSearchIndex` interpolates only a whitelisted locale.
- Mass assignment: `id`, `createdAt`, `updatedAt` are not writable; messages/applications are `creatable:false` and only
  `read` / `status` are writable; `status`/`category`/`level` enums enforced; R2 key columns must match
  `isSafeMediaKey`, live in the collection's own folder and not be referenced by another row (409); when a key is set
  the URL column is derived server-side from the key; bulk PATCH forbids file and URL columns.
- Stored XSS: every admin-entered value reaching public pages is rendered as React text/attributes (escaped); JSON-LD
  uses `safeJsonLd` (escapes `<`, `>`, `&`, U+2028/9); social links are re-parsed with `new URL` and forced to `https:`
  (`javascript:`, `data:` rejected; `//host` normalised); `mailto:`/`tel:` prefixes are fixed and `telHref` strips
  non-digits; image URL columns accept only `''`, `/media/<safe key>` or `https://` without whitespace/quotes/`<>`/`\`.
  News content, captions, FAQ answers are rendered as plain text (no `dangerouslySetInnerHTML` in those paths).
- Upload: auth before body read; `Content-Length` required and capped (10 MB + 64 KB) before `formData()` buffers;
  `file.size` re-checked; type decided by magic bytes, never by client Content-Type or filename; SVG/HTML impossible;
  extension and stored `contentType` come from the sniffed type; key is server-generated
  (`<whitelisted folder>/<UTC year>/<uuid hex>.<ext>`) so no path traversal or overwrite; original filename only stored in
  R2 custom metadata (not served). Polyglots (valid magic + trailing HTML) are served as `image/*` with `nosniff`, so
  browsers will not render them as HTML.
- Upload DELETE: key must pass `isSafeMediaKey` (cannot touch arbitrary bucket keys) and is refused when referenced by a
  file column (see V2S-02 for the URL-column gap).
- Media route: strict key regex (`^(news|teachers|gallery|misc)/\d{4}/[a-f0-9]{32}\.(jpg|png|webp|avif|gif)$`) blocks
  traversal/encoded tricks; 404 responses carry no cache headers; immutable caching only on hits (keys are never reused);
  `nosniff` set; worker `finalize()` adds HSTS/XFO/etc. No Range support (functional, not security).
- Users: add/delete require `isRecentLogin` (<15 min Telegram verification); self-delete blocked, so at least the actor
  remains; deleting an admin deletes their sessions in the same batch (and FK cascade clears login_requests);
  `telegram_id` digits-only and duplicate-checked (UNIQUE in 0002 as backstop); input validated before the reauth check,
  so nothing leaks.
- PII: admin GET responses carry `Cache-Control: no-store`; admin API paths are not edge-cached (worker `isCacheable`);
  error bodies are generic (`Server error`) and `CrudError` messages are static/whitelisted column names; D1 errors go
  only to logs; stats returns counts only; public queries (`queries.ts`) never touch messages/applications/admins.
- Cache bump: `bumpCacheVersion` is only reachable from authenticated admin write paths, only for public tables; anonymous
  traffic cannot trigger it. Public reads filter `status = 'published'` in list, page cursor, by-id, related, sitemap and
  search index — no draft leakage into the edge cache. (Minor: a failed bump is only logged; public pages may stay stale
  ≤30 min after an unpublish/delete — accepted trade-off, documented in cache.ts.)
- migrations/0001_init.sql: `cache_version` single-row CHECK; `sessions.admin_id` FK with cascade; plaintext-password-era
  tables (`admins` with password_hash, `login_failures`) are dropped/replaced by 0002. No DB-level CHECK constraints for
  enum columns — acceptable because admin-crud is the only writer and enforces enums.

---

[V2S-01] PII export/deletion, public contact settings and content deletion need only a session — no step-up, no audit trail
- Severity: Medium
- Confidence: High
- Location: src/app/api/admin/data/[collection]/route.ts:18-41; src/lib/db/admin-crud.ts:65 (limit up to 1000), 264-274 (hard delete); src/app/api/admin/data/[collection]/[id]/route.ts:23-35; src/app/api/admin/settings/route.ts:70-112; src/app/api/admin/upload/route.ts:25-65 (no quota/rate limit)
- Evidence:
  ```
  // data/[collection]/route.ts — only requireAdmin, then full rows
  const auth = await requireAdmin(req); ...
  limit: Number(url.searchParams.get('limit')) || undefined,   // admin-crud.ts:65 → up to 1000, SELECT *
  // admin-crud.ts:267 — irreversible
  .prepare(`DELETE FROM ${ident(d.table)} WHERE id = ?`)
  // grep -rniE "audit|activity_log" src migrations  → no results; isRecentLogin used only in users/*
  ```
- Impact: Whoever holds any admin session (valid up to 12 h idle / 7 days absolute) can, without a fresh Telegram
  confirmation: page through and export all `applications` (student names, parent phone numbers) and `messages`
  (`?limit=1000&before=<createdAt>`), permanently delete them one by one, or replace the school's public phone/e-mail/
  Telegram/Instagram links in `settings` with attacker-controlled ones (parents then contact/send documents to the
  attacker). Nothing records which admin did it (only generic Workers request logs without admin identity), so an
  incident cannot be investigated or attributed. Reauth exists but protects only add/delete admin.
- Fix: (1) Add an `audit_log` table (ts, admin_id, action, collection, record id, ip) written from
  `createDocument/updateDocument/updateManyDocuments/deleteDocument`, settings PUT, users PATCH/DELETE and upload DELETE
  (pass `auth.user` down). (2) Require `isRecentLogin(auth.user)` for settings PUT and for DELETE on `messages` /
  `applications` (or turn PII deletes into soft-delete with a purge job). (3) Cap PII list pages (e.g. 100) and consider a
  per-admin rate limit on admin mutations/uploads (LOGIN_LIMITER-style binding).
- Effort: M

[V2S-02] Media reference check ignores URL columns — files used via `image`/`photo`/`url` can be deleted; clearing the key leaves a dangling URL
- Severity: Low
- Confidence: High
- Location: src/lib/db/admin-crud.ts:81-101, 134-147, 223; src/lib/db/schema.ts:135-138; src/app/api/admin/upload/route.ts:71-80
- Evidence:
  ```
  // isAllowedImageUrl: any safe key in ANY folder is accepted when the file column is absent/'' 
  if (v.startsWith(`${MEDIA_BASE}/`)) return isSafeMediaKey(v.slice(MEDIA_BASE.length + 1));
  // FILE_REFERENCES = only imageId / photoId / fileId
  .map((d) => ({ table: d.table, column: d.file!.column }));
  // upload DELETE
  if (await isMediaReferenced(key)) return NextResponse.json({ ok: true, deleted: false });
  await deleteMedia(key);
  ```
- Impact: (a) A row can show `/media/gallery/.../X.jpg` in its URL column while its file column is empty or different;
  `isMediaReferenced` does not see that use, so `DELETE /api/admin/upload`, deleting the owning record, or the
  "pagehide → discardAll" cleanup removes the object and the public page shows a broken image. (b) PATCH with
  `imageId: ''` but without `image: ''` deletes the old R2 object (line 223) while `image` still points to it.
  (c) Check-then-delete is not atomic: a cleanup DELETE racing an in-flight save can delete a key that the save then
  references. Integrity/availability only; requires an admin session (the shipped UI always sends url+fileId together).
- Fix: In `pickColumns`, accept a `/media/...` value in a URL column only when it equals `mediaUrl(<file column value>)`;
  when the file column is set to `''`, force the URL column to `''` unless it is an external https URL. Optionally record
  uploads in a `pending_uploads(key, admin_id, createdAt)` table and let DELETE remove only keys uploaded by the same
  admin and still pending.
- Effort: S

[V2S-03] Image URL columns and social links accept any third-party https host (tracking pixels, look-alike links)
- Severity: Low
- Confidence: High
- Location: src/lib/db/admin-crud.ts:97-101; src/app/api/admin/settings/route.ts:37-53; rendered in src/components/news/NewsCard.tsx:37, src/components/teachers/TeacherCard.tsx:21, src/components/gallery/GalleryGrid.tsx:167,205, src/app/admin/(panel)/news/page.tsx:277; CSP `img-src 'self' data: blob: https:` (worker.ts:55)
- Evidence:
  ```
  return /^https:\/\/[^\s"'<>\\]+$/.test(v) && v.length <= 2000;      // any host
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v.replace(/^\/+/, '')}`;
  ... if (url.protocol !== 'https:' && url.protocol !== 'http:') throw ...  // host never checked
  ```
- Impact: A rogue/compromised admin can set a news/teacher/gallery image to an external URL that logs every visitor's IP,
  user agent and visit time (and every admin opening the panel), and can set `telegram`/`instagram` etc. to an arbitrary
  domain (e.g. a look-alike Telegram page) that the site presents as the school's official channel. No script execution.
- Fix: Restrict URL columns to `''` or `/media/<safe key>` (uploads already exist for all three collections), or to an
  explicit host allowlist; in `normalizeSocial` pin hosts per key (telegram: `t.me`, `telegram.me`; instagram:
  `instagram.com`, `www.instagram.com`; facebook: `facebook.com`, `www.facebook.com`, `fb.com`; youtube: `youtube.com`,
  `www.youtube.com`, `youtu.be`) and reject others.
- Effort: S

[V2S-04] Uploaded images are stored and served byte-for-byte — EXIF/GPS metadata can be published
- Severity: Low
- Confidence: Medium
- Location: src/app/api/admin/upload/route.ts:51-62; client-only stripping in src/lib/admin-api.ts:197-218; served unchanged by src/app/media/[...key]/route.ts:14-25
- Evidence:
  ```
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);            // magic bytes only, no re-encode
  await getEnv().MEDIA.put(key, bytes, { ... });
  // admin-api.ts downscale(): skipped when file.type==='image/gif' || file.size < 800*1024
  //   or when the WebP result is not smaller → original bytes uploaded
  ```
- Impact: JPEG/PNG/WebP photos under 800 KB (or where re-encoding does not shrink them, or uploaded via the API
  directly) keep EXIF GPS coordinates, capture time and device identifiers, and are publicly downloadable at
  `/media/...` — e.g. teacher portraits or student photos taken at home reveal locations. Image Resizing (which would
  strip metadata) is disabled (`NEXT_PUBLIC_IMAGE_RESIZING=0`) and originals stay reachable anyway.
- Fix: Strip metadata server-side before `MEDIA.put` (drop JPEG APP1/APP13 segments, PNG `eXIf`/`tEXt`/`iTXt`/`zTXt`
  chunks, WebP `EXIF`/`XMP ` chunks; reject or pass-through GIF/AVIF), or always re-encode on the client for every
  non-GIF image and additionally enforce the strip on the server.
- Effort: M

[V2S-05] `teachers.achievements` accepts any JSON shape — one bad value takes down the public /teachers page
- Severity: Low
- Confidence: High
- Location: src/lib/db/schema.ts:71; src/lib/db/rows.ts:41-46; src/components/teachers/TeacherCard.tsx:13,51-53
- Evidence:
  ```
  achievements: 'json',                                     // schema.ts — no shape validation
  return JSON.stringify(value ?? null).slice(0, 50_000);    // rows.ts — truncation yields invalid JSON
  const achievements = (item.achievements ?? []).filter((a) => a && a.title);   // TeacherCard
  <span className="teacher-achievement-title">{a.title}</span>
  ```
- Impact: Saving `achievements` as an object/string (`.filter` is not a function) or with an object `title`/`year`
  ("Objects are not valid as a React child") makes the whole /[locale]/teachers page error for every visitor until fixed
  in the DB/admin; values >50 000 chars are silently truncated into invalid JSON (decoded as null). Needs an admin
  session (stored-input availability issue, no XSS).
- Fix: Validate server-side in `pickColumns` for `teachers.achievements`: array of ≤50 objects
  `{type: enum, title: string ≤200, year: int|''}`; return 400 on anything else instead of slicing JSON text.
- Effort: S

[V2S-06] Any admin can rename any other admin without reauth; names and Telegram IDs are not normalised
- Severity: Low
- Confidence: High
- Location: src/app/api/admin/users/[id]/route.ts:8-23; src/app/api/admin/users/route.ts:23-30
- Evidence:
  ```
  /** Ismni o'zgartirish (har qanday admin, o'zi ham). */
  .prepare(`UPDATE admins SET name = ? WHERE id = ?`)
  .bind(body.name.trim().slice(0, 100), id)          // no isRecentLogin, no char filtering
  if (!/^\d{1,20}$/.test(telegramId)) ...             // "000123" accepted
  ```
- Impact: A compromised/rogue session can relabel admins in the Users list (e.g. give an attacker-added admin the
  director's name, or use RTL-override/zero-width characters) so the other admins delete the wrong row or overlook the
  backdoor. Leading-zero Telegram IDs (`000123` vs `123`) pass the duplicate check but never match Telegram's numeric
  `from.id`, creating dead "ghost" admin rows. Display/consistency impact only; no privilege gain.
- Fix: Allow renaming only of `auth.user.id`, or require `isRecentLogin` for other ids; strip control/bidi/zero-width
  characters (`/[\p{Cc}\p{Cf}]/gu`); validate Telegram IDs as `^[1-9]\d{0,15}$`.
- Effort: S
