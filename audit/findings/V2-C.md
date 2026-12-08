# V2-C — Correctness & Reliability (admin data API, media, DB layer)

- Unit / lens: V2-C, correctness and reliability
- Snapshot: git HEAD `d48e458`
- Scope (all read fully):
  - src/app/api/admin/data/[collection]/route.ts
  - src/app/api/admin/data/[collection]/[id]/route.ts
  - src/app/api/admin/settings/route.ts
  - src/app/api/admin/stats/route.ts
  - src/app/api/admin/upload/route.ts
  - src/app/api/admin/users/route.ts
  - src/app/api/admin/users/[id]/route.ts
  - src/app/media/[...key]/route.ts
  - src/lib/db/admin-crud.ts, cache.ts, queries.ts, rows.ts, schema.ts
  - src/lib/media.ts
  - migrations/0001_init.sql
- Read only to trace data flow (not audited line by line): src/lib/http.ts, src/lib/cf.ts, src/lib/auth/reauth.ts, src/lib/auth/session.ts (getSessionUser), src/lib/telegram/updates.ts (admin lookup), migrations/0002_telegram_login.sql, src/lib/admin-api.ts, src/components/admin/{useCollection,reorder,useUploadTracker,ImageField,useEditorModal,labels,validate}.ts(x), src/app/admin/(panel)/{news,teachers,gallery,olympiad,faq,settings,applications,messages,users,page}.tsx (save/list logic), src/app/api/public/news/route.ts, src/components/teachers/TeacherCard.tsx, src/components/gallery/GalleryGrid.tsx, src/lib/utils.ts (`safe`), worker.ts (edge cache part).

## Assumptions
- The admin panel UI is the normal client. Inputs that the UI never sends but a logged-in admin could send with a direct API call are rated as admin-only (Low). Who can be an admin is a security question and is left to the security units.
- "Concurrent edit" means two admins, or one admin with two tabs, editing the same row. This is plausible for a school team with several admins, so it is rated as a realistic trigger.
- D1 runs without read replication or the Sessions API: no such configuration was found. `db.batch` is treated as one atomic transaction, as Cloudflare documents.
- Next.js App Router answers HEAD with the GET handler when there is no HEAD export. node_modules is not installed, so this comes from framework knowledge and was not checked in the installed version.
- Plan type (Workers Free or Paid) is unknown, so cost and quota points are rated Low.
- No data import script exists (only create-admin, setup-bot, test-auth). So all `createdAt` values come from `nowIso()`: ISO-8601 with milliseconds and `Z`.

## Unread files
- none (every in-scope file was read in full)

## Checked — no issue found
- schema.ts and 0001_init.sql match. Every column in `COLLECTIONS` exists in the right table, with a matching affinity (int↔INTEGER, bool↔INTEGER 0/1, json/text↔TEXT). Every table written by `buildSet` has `updatedAt`. The DB defaults for enum columns (`news.status` 'draft', `news.category` 'announcements', `olympiad.level` 'respublika', `faq.category` 'general', `gallery.category` 'building', `applications.status` 'new') are members of the API enums. `sortable` and `filterable` only name existing columns.
- The client enum lists (components/admin/labels.ts) match the server enums in schema.ts for news, faq, gallery, olympiad and applications.
- PATCH /data/[collection]/[id] is a true partial update: only the keys present in the body are written (`pickColumns` `col in data`). The settings PUT merges into the stored JSON, so keys not sent are kept. The settings UI sends only changed keys.
- Bulk PATCH: ids are capped at 500, each statement is chunked under D1's 100-parameter limit (at most 14 SET parameters, so chunks never become 0 or negative), and the chunks run in one `db.batch`, so the update is atomic.
- Order of D1 and R2 writes: `updateDocument` and `deleteDocument` write the row first, then bump the cache, then delete the old R2 object. An R2 failure only logs and leaves an orphan; the row is never lost. Uploading a key that is already used by another row is refused with 409. Saving a key from another folder is refused.
- `cache_version` is bumped on every public write path (create, update, bulk update, delete for news/teachers/olympiad/faq/gallery, and the settings PUT), and not on reads, uploads, PII tables or users. A failed write throws before the bump. A failed bump does not fail the write (documented TTL fallback).
- publishedAt: it is set to now on create or update when the status is published and the date is empty. Republishing keeps the original date (CASE WHEN). Dates are normalised with `toISOString()` (UTC, ms). The admin date input uses local noon to avoid a day shift.
- Public news cursor: `publishedAt|id` with `ORDER BY publishedAt DESC, id DESC`, so ties are handled correctly. The cursor is validated in api/public/news.
- Indexes cover the hot public queries: news (status, publishedAt), teachers ("order", name_uz), olympiad (year, place), faq ("order", createdAt), gallery/messages/applications (createdAt). The admin list sorts on small tables.
- Every query uses bound parameters. Identifiers come only from the whitelist through `ident()`.
- `React.cache()` is used correctly: only in RSC read paths, keyed by arguments, never around writes. `getNewsPage` and `getSearchIndex` are deliberately not cached.
- Stats counts are correct: `newApplications` = `applications.read = 0`, which matches the dashboard label "Ko'rilmagan arizalar". `unreadMessages` = `messages.read = 0`.
- Users: self-delete is blocked, so one admin always remains (except the race in V2C-10). Deleting an admin removes its sessions and the admin row in one atomic batch. login_requests rows are removed by ON DELETE CASCADE.
- Upload: Content-Length is required and capped before the body is buffered. The type comes from magic bytes, not the client Content-Type. The extension and Content-Type both come from the sniffed type. A multipart parse error returns 400.
- Media route: the key regex blocks traversal and arbitrary keys. A missing object returns 404. ETag and immutable cache headers are set.

## Findings

[V2C-01] A stale edit form saves a deleted R2 key and deletes the newer image (no optimistic concurrency)
- Severity: Medium
- Confidence: High
- Location: src/lib/db/admin-crud.ts:134-147, 209-224 (client side: src/app/admin/(panel)/teachers/page.tsx:107-119,170-181; news/page.tsx:118-168; gallery/page.tsx:61-80)
- Evidence:
  ```ts
  // pickColumns: the key is only checked against OTHER rows, not against the row's current key or R2 existence
  if (await isMediaReferenced(key, selfId ? { table: d.table, id: selfId } : undefined)) { ...409 }
  // updateDocument
  const oldKey = d.file && d.file.column in row ? await getFileKey(d, id) : null;   // separate read
  ... UPDATE ... SET <all columns sent by the form> WHERE id = ?                    // no version check
  if (oldKey && d.file && oldKey !== String(row[d.file.column] ?? '')) await deleteMedia(oldKey);
  ```
- Impact: The edit modal always sends the whole form, including `photoId`/`imageId`/`fileId`. Two admins (or one admin with two tabs) open the same teacher, whose photo is K1. Tab B uploads K2 and saves, so the server sets K2 and deletes K1 from R2. Tab A, still holding the stale form with K1, changes only the experience field and saves. K1 is no longer referenced by any other row, so `pickColumns` accepts it. The row now points to K1, which no longer exists, and `oldKey` is K2, which is now deleted too. Result: a broken photo on the public /teachers page (404 from /media), the newly uploaded image is permanently lost, and B's text edits are silently overwritten. The same applies to news and gallery. A plain text-only race silently loses edits.
- Fix: (1) Optimistic concurrency: the client sends the `updatedAt` it loaded, and the server runs `UPDATE ... WHERE id = ? AND updatedAt = ?`. When there are 0 changes and the row exists, return 409 "Yozuv boshqa joyda o'zgartirildi — qayta yuklang". (2) When the incoming key differs from the current key, require that the object exists (`await env.MEDIA.head(key)`); otherwise return 409. (3) Read the old key and update inside one `db.batch([SELECT..., UPDATE...])` so `oldKey` is consistent with the write.
- Effort: M

[V2C-02] R2 and D1 can drift: orphaned objects are never collected, and a row can reference an object that was already deleted
- Severity: Low
- Confidence: High
- Location: src/app/api/admin/upload/route.ts:71-80; src/lib/db/admin-crud.ts:170-187, 264-274; src/components/admin/useUploadTracker.ts:33-53; src/lib/media.ts:22 ('misc' folder)
- Evidence:
  ```ts
  if (!isSafeMediaKey(key)) return jsonError(...);
  if (await isMediaReferenced(key)) return NextResponse.json({ ok: true, deleted: false });
  await deleteMedia(key);                      // check-then-delete, not atomic with a concurrent save
  ```
- Impact: (a) Cleanup of unsaved uploads is best-effort and client-only (pagehide keepalive, modal close). Uploads stay in R2 forever when the tab is killed, the network fails, or the session expired before close (DELETE then returns 401). No server-side sweep exists, and there is no cron/`scheduled` handler. `folder='misc'` uploads can never be referenced by any row (FILE_REFERENCES has no misc column). (b) The DELETE /upload check races with an in-flight PATCH. Example: the user confirms leaving the page during Save, so pagehide sends DELETE (keepalive) while the PATCH still commits. The row then references a deleted object, and nothing detects it later. (c) `deleteDocument` and `updateDocument` read the key in a separate statement, so concurrent delete and update orphan the replacement file. The impact is storage growth plus occasional broken images. There is no data corruption of rows.
- Fix: Add a periodic reconciliation (a Cron Trigger in worker.ts) that lists R2 objects older than 24 h and deletes those not referenced in news.imageId, teachers.photoId or gallery.fileId. In `pickColumns`, verify that new keys exist with `MEDIA.head`. Drop 'misc' from UPLOAD_FOLDERS, or give it an owner. Do the key read and the write in one `db.batch`.
- Effort: M

[V2C-03] `achievements` JSON has no shape check, and truncation can corrupt it; a bad value crashes or silently empties the public teacher card
- Severity: Low
- Confidence: High
- Location: src/lib/db/rows.ts:41-46, 19-25; src/lib/db/schema.ts:71; consumer src/components/teachers/TeacherCard.tsx:13
- Evidence:
  ```ts
  case 'json':
    return JSON.stringify(value ?? null).slice(0, 50_000);   // cut mid-string -> invalid JSON
  // decodeRow: JSON.parse fails -> out[col] = null (silent)
  // TeacherCard: (item.achievements ?? []).filter(...)       // {} / "str" / 5 -> TypeError
  ```
  node check: `JSON.parse(JSON.stringify([{t:'a'.repeat(60000)}]).slice(0,50000))` gives "Unterminated string in JSON".
- Impact: Any JSON value is accepted for `achievements`. A non-array value (object, string, number) or an achievement with an object `title` makes the TeacherCard render throw, which takes the whole public /teachers page to the error boundary. Over-long JSON is truncated into invalid JSON, saved with 200 OK, and decoded as null, so the teacher's achievements silently disappear. The admin UI always sends an array of {type,title,year}, so the trigger is a direct API call or a future client bug.
- Fix: In `pickColumns`, add per-column validators: `achievements` must be an array of at most N `{type∈ACHIEVEMENT_TYPES, title:string≤300, year:int|null}`. Reject with 400 when the serialized length exceeds the limit, instead of using `.slice()`.
- Effort: S

[V2C-04] Weak server-side validation: invalid numbers become 0, required fields and ranges are not enforced, and a published article's date can be cleared
- Severity: Low
- Confidence: High
- Location: src/lib/db/rows.ts:35-40; src/lib/db/admin-crud.ts:109-132, 151-167, 189-203; migrations/0001_init.sql:82; src/lib/db/queries.ts:52-54 with src/app/api/public/news/route.ts:11-15
- Evidence:
  ```ts
  case 'int': { const n = typeof value === 'number' ? value : parseInt(String(value), 10);
    return Number.isFinite(n) ? Math.trunc(n) : 0; }          // "abc", null, true -> 0 (never "invalid")
  case 'bool': return value === true || value === 1 || value === 'true' ? 1 : 0;   // '1' -> 0
  // buildSet: row.publishedAt === '' without status -> SET "publishedAt" = '' even if status is 'published'
  ```
- Impact: Only the client validates year (1990–2100), place (≥1) and experience (≥0). The API stores year 0, a negative place, or a huge order, and garbage becomes 0 without an error. `where=read:1` filters unread instead of read. `POST /data/gallery` without `url` hits `url NOT NULL` and returns 500 "Server error" instead of 400. `url: ''` is accepted, which gives an empty tile on the public gallery. Empty news, teacher or faq rows can be created (blank cards on public pages). `PATCH {publishedAt:''}` (or a bulk PATCH) on a published article leaves it published with `publishedAt=''`: it sorts last, and its "load more" cursor `|id` is rejected by `/api/public/news` (`sep < 1` returns 400), which breaks pagination. Text fields are silently cut at 50,000 characters. All of these need a direct API call, so they are admin-only.
- Fix: `encodeValue` returns null (→ 400) for a non-numeric int or a non-boolean bool. Add per-collection `required` and `range` metadata to schema.ts (e.g. olympiad.year 1990–2100, place ≥ 1, experience 0–80, gallery.url non-empty, *_uz required for news/teachers/faq). In `buildSet`, never clear `publishedAt` while the row is or becomes published (`CASE WHEN status='published' THEN publishedAt ELSE '' END`). Return 400 when text exceeds the limit instead of truncating.
- Effort: S

[V2C-05] Image URLs are validated before they are rebuilt from the file key, so setting NEXT_PUBLIC_MEDIA_URL makes every existing image record impossible to save
- Severity: Low
- Confidence: High
- Location: src/lib/db/admin-crud.ts:97-101, 123-127 (runs before 134-146); src/lib/media.ts:6
- Evidence:
  ```ts
  for (const col of d.urlColumns || []) {
    if (col in row && !isAllowedImageUrl(String(row[col]))) throw new CrudError("Rasm manzili noto'g'ri", 400);
  }
  ...
  if (urlCol) row[urlCol] = mediaUrl(key);          // URL rebuilt from key only afterwards
  // isAllowedImageUrl: v.startsWith(`${MEDIA_BASE}/`) || /^https:\/\//
  ```
- Impact: media.ts invites operators to set `NEXT_PUBLIC_MEDIA_URL` to an R2 custom domain. After that change, `MEDIA_BASE` becomes `https://media...`. Every existing row still stores `/media/...`, and the edit form sends that value back. It is neither under the new base nor `https://`, so every save of an existing news, teacher or gallery item with an image fails with 400, even though a valid `imageId`/`photoId`/`fileId` is present and the URL would be regenerated anyway. Admins can only save by uploading the image again. This is latent today, because the variable is empty in .env.production.
- Fix: For collections with `d.file`, when a valid key is present, skip the URL-column check and always derive the URL from the key. Also accept the legacy `/media/` prefix in `isAllowedImageUrl`. Optionally, store only keys and build URLs at read time.
- Effort: S

[V2C-06] Admin "load more" cursor skips rows that share a timestamp; non-paginated admin lists are silently capped at 1000
- Severity: Low
- Confidence: Medium
- Location: src/lib/db/admin-crud.ts:56-69; client src/components/admin/useCollection.ts:111-123, 31, 67, 78
- Evidence:
  ```ts
  clauses.push(`${ident(d.cursorColumn!)} < ?`);                 // strict <, createdAt only
  ` ORDER BY ${ident(orderCol)} ${orderDir}, id ASC LIMIT ?`
  ```
  SQLite simulation: rows a,b,c share one createdAt and z is older. Page 1 (LIMIT 2) gives [a,b]. Page 2 with `before=b.createdAt` gives [z], so c is never shown.
- Impact: In the PII inboxes (messages, applications) and in news and gallery, a row inserted in the same millisecond as the last row of a page is never listed in the admin panel. It still counts toward the dashboard unread total, so the admin sees a count they cannot find. The probability is low because timestamps have ms precision. Separately, teachers, faq and olympiad use `paginate:false` with limit 1000 and ignore `hasMore`, so rows beyond 1000 (realistic only for olympiad results over many years) are invisible in the admin panel with no indication.
- Fix: Use a composite cursor `(createdAt, id)` with the same direction for both columns, e.g. `ORDER BY createdAt DESC, id DESC` and `WHERE createdAt < ?1 OR (createdAt = ?1 AND id < ?2)`, as public news already does. Show a "more than 1000 rows" warning, or paginate olympiad.
- Effort: S

[V2C-07] Settings PUT is a non-atomic read-modify-write of a single JSON row: concurrent saves lose changes
- Severity: Low
- Confidence: High
- Location: src/app/api/admin/settings/route.ts:76, 103-109
- Evidence:
  ```ts
  const next: Record<string, unknown> = { ...(await readSettings()) };   // read
  ... merge body keys ...
  INSERT INTO settings ... ON CONFLICT(id) DO UPDATE SET data = ?1        // blind overwrite
  ```
- Impact: The UI sends only changed keys, which is meant to avoid clobbering others (comment in settings/page.tsx). But two PUTs that overlap in time both read the old blob, and the later write discards the other admin's change, such as a phone number or a statistic, without any error. The window is short (two D1 round trips), so this is rare.
- Fix: Merge inside SQLite atomically: `UPDATE settings SET data = json_patch(data, ?1), updatedAt = ?2 WHERE id='main'`. Removed stat keys are sent as `null`, which `json_patch` deletes. Validate the patch in JS as today. Alternatively, add an `updatedAt` precondition.
- Effort: S

[V2C-08] A social handle typed without "@" is saved as a broken link `https://<handle>/`
- Severity: Low
- Confidence: High
- Location: src/app/api/admin/settings/route.ts:37-53
- Evidence:
  ```ts
  if (/^@[\w.]{1,64}$/.test(v)) return SOCIAL_BASE[key] + v.slice(1);
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : `https://${v.replace(/^\/+/, '')}`;
  ```
  node: `new URL('https://alxorezmiy_nukus').toString()` gives `https://alxorezmiy_nukus/`, which is accepted.
- Impact: An admin who enters `alxorezmiy_nukus` (a Telegram or Instagram username without "@") gets a 200 response, and the public footer and contact page link to a non-existent host. This is a realistic input mistake.
- Fix: When there is no scheme and the first path segment has no dot, treat the value as a handle (`SOCIAL_BASE[key] + v`). Otherwise require `url.hostname` to contain a dot, or match the platform's domain, and return 400 when it does not.
- Effort: S

[V2C-09] Reordering sends N independent PATCH requests: not atomic, N cache invalidations, about 3N D1 queries
- Severity: Low
- Confidence: High
- Location: src/components/admin/reorder.ts:14-36 → src/lib/admin-api.ts:146-163 → src/lib/db/admin-crud.ts:209-224 (no bulk "different values" API)
- Evidence:
  ```ts
  const renumbered = next.map((item, i) => ({ ...item, order: i }));
  const updates = renumbered.filter(...).map((item) => ({ id: item.id, data: { order: item.order } }));
  await updateEach(collection, updates);      // up to n PATCHes, 6 in parallel; each: session read(+renew), UPDATE, bump
  ```
- Impact: The first move on a list with gaps or duplicate `order` values renumbers every row. For 50 teachers that is 50 requests, about 150 D1 queries and 50 cache_version bumps (each one drops the edge cache for all public pages). If some requests fail (session expiry or a transient D1 error midway), the stored order is a mix with duplicates. The UI reloads, and the public order is inconsistent until the next successful move.
- Fix: Add `PATCH /api/admin/data/[collection]/order` with body `{ids:[...]}`. It runs one `db.batch` of `UPDATE ... SET "order" = ? WHERE id = ?` (atomic) and bumps the cache once.
- Effort: S

[V2C-10] Error handling is inconsistent: several handlers do not catch D1/R2 errors, races give 500 instead of 409, and users have small integrity gaps
- Severity: Low
- Confidence: High
- Location: src/app/api/admin/settings/route.ts:55-68,103-110; src/app/api/admin/users/route.ts:9-17,29,34-44; src/app/api/admin/users/[id]/route.ts:17-21,25-39; src/app/api/admin/upload/route.ts:59-62,77-78; src/app/media/[...key]/route.ts:14
- Evidence:
  ```ts
  if (!/^\d{1,20}$/.test(telegramId)) ...                 // allows "0123", >2^53
  const exists = await getDb().prepare(`SELECT 1 FROM admins WHERE telegram_id = ?`)...;
  if (exists) return jsonError(..., 409);
  await getDb().prepare(`INSERT INTO admins ...`).run();   // UNIQUE race -> uncaught -> 500
  await getEnv().MEDIA.put(key, bytes, {...});              // no try/catch
  ```
- Impact: Unlike admin/data and stats, the settings, users, upload and media handlers have no try/catch. A D1 or R2 hiccup returns the framework's bare 500, which has no `{error}` JSON body and no tagged log line. The client then shows only "HTTP 500" or "Yuklash muvaffaqiyatsiz". Two concurrent "add admin" calls for the same ID give 500, not 409. A Telegram ID with leading zeros ("0123…"), or one sent as a JSON number above 2^53 (precision is lost, e.g. `12345678901234567890` becomes `"12345678901234567000"`), is stored, but the login lookup `WHERE telegram_id = String(from.id)` never matches it. The result is a silently unusable admin that can also coexist with the correct ID. Two admins deleting each other at the same moment can leave zero admins, recoverable only through the CLI script. Renaming to an empty string is allowed.
- Fix: Wrap these handlers like admin/data (log with a tag and return `jsonError('Server error', 500)`). Catch `UNIQUE constraint failed` and return 409. Normalise the Telegram ID: require a string, `^[1-9]\d{0,15}$`, `BigInt(id) <= 2n**52n`. Run the DELETE inside a batch with a guard, e.g. `DELETE FROM admins WHERE id = ? AND (SELECT COUNT(*) FROM admins) > 1`. Require a non-empty name.
- Effort: S

[V2C-11] The /media proxy ignores conditional and range requests, never caches at the edge, and runs a full R2 GET for HEAD
- Severity: Low
- Confidence: Medium
- Location: src/app/media/[...key]/route.ts:9-26; worker.ts:94-101 (isCacheable excludes /media)
- Evidence:
  ```ts
  const object = await getEnv().MEDIA.get(key);              // no onlyIf / range
  if (!object) return new Response('Not found', { status: 404 });   // miss: no cache headers
  return new Response(object.body, { headers: { ..., etag: object.httpEtag, 'cache-control': 'public, max-age=31536000, immutable' } });
  ```
- Impact: Cloudflare does not cache Worker responses, and worker.ts does not put /media in `caches.default`. So every first view of every image by every visitor is a Worker invocation plus an R2 Class B read; a gallery page with 60 images means 60 Worker requests per new visitor. This uses request quota (a Free-plan cap applies to the whole site) and adds latency. `If-None-Match` revalidations get a full 200 body instead of 304. Range requests get a full 200. HEAD (served by the auto GET) streams the object for nothing. Repeated misses on deleted keys always reach R2. An R2 exception produces a bare 500.
- Fix: In the route, call `MEDIA.get(key, { onlyIf: req.headers, range: req.headers })` and return 304 or 206 as appropriate. Wrap the route with `caches.default` (key = URL, cache 200 for 1 y and 404 for 60 s), or serve media from an R2 custom domain (NEXT_PUBLIC_MEDIA_URL, after the V2C-05 fix). Add a try/catch that returns 502 or 503.
- Effort: S

[V2C-12] Public list queries have no LIMIT: gallery, teachers and faq ship every row
- Severity: Low
- Confidence: High
- Location: src/lib/db/queries.ts:106-111, 121-127, 81-93
- Evidence:
  ```ts
  export const getGallery = cache(async () => all('gallery', `SELECT * FROM gallery ORDER BY createdAt DESC`));
  export const getTeachers = cache(async () => all('teachers', `SELECT * FROM teachers ORDER BY "order" ASC, name_uz COLLATE NOCASE ASC`));
  ```
- Impact: The gallery grows every school year. All rows, with 4 captions each plus `fileId`, are serialized into the RSC payload of the client `GalleryGrid`. Page weight, D1 rows read per cache miss, and hydration time grow without bound, and there is no pagination. `SELECT *` also ships internal columns (photoId, fileId, createdAt) to public pages. `getRelatedNews` sorts all published news for every article render. Mitigated by the 30-minute edge cache.
- Fix: Paginate the gallery (cursor `(createdAt,id)`, e.g. 48 per page, with "load more" like news). Select explicit columns. Put a sane LIMIT on teachers and faq (e.g. 500). For related news, use `WHERE status='published' AND category=? ... LIMIT 3`, plus a fallback query.
- Effort: M

[V2C-13] An upload is buffered twice in Worker memory (about 2 × 10 MB per request)
- Severity: Low
- Confidence: Medium
- Location: src/app/api/admin/upload/route.ts:36-41, 51, 59
- Evidence:
  ```ts
  form = await req.formData();                                // whole multipart body in memory
  const bytes = new Uint8Array(await file.arrayBuffer());    // second full copy
  await getEnv().MEDIA.put(key, bytes, {...});
  ```
- Impact: Each upload holds about 20 MB, and an isolate is limited to 128 MB shared by all its concurrent requests. Several simultaneous uploads (one admin uploading many gallery photos from several tabs, or several admins) can hit "Worker exceeded memory limit". That kills the isolate together with any public requests it was serving at that moment. Client-side downscaling makes most files small, so the risk is low.
- Fix: Sniff the type from `new Uint8Array(await file.slice(0, 16).arrayBuffer())`, then `MEDIA.put(key, file, …)` (R2 accepts a Blob). Longer term, stream with a known length or use presigned R2 uploads.
- Effort: S
