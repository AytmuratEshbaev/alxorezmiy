# Domain summary — DATA, BACKEND & ADMIN CORRECTNESS (stage 1 of 2)

- Source findings: audit/findings/V2-C.md (13), V4a-C.md (11), V4b-C.md (5), H4.md (6), H2.md (10)
- Verification applied: audit/verification/01.md (VER-01, all Critical/High), audit/verification/02.md (VER-02, Medium escalation review)
- Snapshot: git HEAD `d48e458`
- Findings read: **45**. After in-domain de-duplication: **42** (3 merges, listed below).
- Final severity (after verification and de-dup): **Critical 0 · High 2 · Medium 4 · Low 36**
- Severity changes from verification: H4-01 Medium → High (VER-02; Free plan only, Low on Workers Paid); H4-03 Medium → High (VER-02; sign-off gate). No other finding in this domain was re-rated.
- Release gates flagged by VER-02 in this domain: H4-01 (choose Workers Paid or formally accept the risk), H4-03 (written owner/counsel sign-off before the admission form goes live). Neither needs a code change to unblock.
- In-domain merges (canonical ← merged): V4bC-01 ← V4aC-02 (same `useUnsavedGuard` root cause; V4b-C says so itself); V2C-09 ← V4aC-05 (reorder via N PATCHes; same root fix: atomic bulk-order endpoint); V2C-04 ← V4aC-09 (same `.slice(0, 50_000)` in rows.ts; V4aC-09 shows it is reachable from the UI).
- Assumptions of this summary: VER-02's "considered but not selected" note on V2C-01 is not a verification verdict, so V2C-01 stays Medium with verdict "–". H2's "Admin inbox" check corroborates V4aC-01 but is not a formal verdict either.

## 1. Critical / High (final)

| ID | Title | Final sev. | Verdict | Location | Fix (≤2 lines) | Effort | Merged IDs |
|---|---|---|---|---|---|---|---|
| H4-01 | Unauthenticated `POST /api/admin/login` can exhaust the D1 Free-plan daily write quota; once any D1 daily limit is hit, every query fails until 00:00 UTC (05:00 Tashkent): empty public pages, no form persistence, no admin login | **High** (raised from Medium; Low on Workers Paid) | CONFIRMED (VER-02 measured ~4.9 rows written/request locally, not ~8; ~20k requests or ~3 IPv4s per day suffice). Read-blocking detail NEEDS-RUNTIME | src/app/api/admin/login/route.ts:11-29; src/lib/auth/approval.ts:108-132; migrations/0002_telegram_login.sql:25-38; README.md:40-41 | Move to Workers Paid before launch and enable usage alerts; add a zone WAF rate-limit rule on `POST /api/admin/login` plus a global limiter key. Turnstile on login helps but does not fix Free-plan DoS alone | S | H9-07 (cross-domain, folded in by VER-02) |
| H4-03 | Applicants' and parents' PII (child's name, parent's phone, contact emails) stored in Cloudflare D1 outside Uzbekistan; likely conflicts with ZRU-547 art. 27¹ localisation and registration rule | **High** (raised from Medium) | CONFIRMED (technical facts); legal reading needs counsel | migrations/0001_init.sql:95-118; src/app/api/apply/route.ts:57-63; src/app/api/send-message/route.ts:57-63; wrangler.jsonc:25-31 | Written acceptance by director/counsel before the admission form goes live; otherwise forward-only with minimised fields, or PII in a registered database hosted in Uzbekistan | S (sign-off) / L (local storage) | – (related H11-01, H11-02, H4-04) |

## 2. Medium (final)

| ID | Title | Final sev. | Verdict | Location | Fix (≤2 lines) | Effort | Merged IDs |
|---|---|---|---|---|---|---|---|
| V2C-01 | No optimistic concurrency: a stale edit form (2 admins / 2 tabs) saves an already-deleted R2 key, deletes the newer image and silently overwrites text edits | Medium | – (VER-02 looked at it for escalation, did not select it: "admin-only image loss, small blast radius") | src/lib/db/admin-crud.ts:134-147, 209-224; clients teachers/page.tsx:107-119,170-181, news/page.tsx:118-168, gallery/page.tsx:61-80 | Client sends loaded `updatedAt`; `UPDATE … WHERE id=? AND updatedAt=?` → 409 on 0 changes; require `MEDIA.head(key)` for a new key; read old key and update in one `db.batch` | M | – |
| H4-02 | No backup/restore runbook; a whole-DB Time Travel restore loses PII received after the restore point, revives removed admins/sessions, reuses old `cache_version` keys (stale edge HITs up to 30 min) and cannot bring back deleted R2 images | Medium | CONFIRMED (kept; confirm dialogs lower accident likelihood) | README.md:88-93; src/lib/db/admin-crud.ts:223, 264-274; src/lib/db/cache.ts:22; worker.ts:29,145 | Write and rehearse a runbook (bookmark, export PII since restore point, restore, then jump cache version, clear sessions, re-apply admin removals); monotonic `cache_version`; R2 `trash/` prefix + ≥30-day lifecycle | M | – |
| V4bC-01 | `useUnsavedGuard` only listens to `beforeunload`: sidebar clicks and Back (incl. Android back / iOS swipe) silently discard unsaved settings and every editor modal (news, teachers, faq, gallery, olympiad, users); logout deletes the session before the "leave page?" prompt | Medium | – | src/components/admin/useUnsavedGuard.ts:5-14; src/components/admin/useEditorModal.ts:40-41; src/app/admin/(panel)/settings/page.tsx:98-101; news/page.tsx:91,342-347; teachers/page.tsx:77,362-367; faq/page.tsx:53,262-267; AdminSidebar.tsx:145-153; AdminHeader.tsx:13-23 | While dirty: intercept same-origin link clicks and handle `popstate` via a sentinel history entry (confirm dialog); modal pushes a history entry so Back → `requestClose`; check dirty before `logout()` | M | V4aC-02 |
| V4aC-01 | Search, status filters and the "Ko'rilmagan (N)" counters on applications, messages and news only look at the rows already loaded (100/page); older applicants are reported as "not found" | Medium | – (corroborated by H2 flow 1 check) | src/app/admin/(panel)/applications/page.tsx:27-48,85-89,142; messages/page.tsx:25-45,83-87,140; news/page.tsx:84-110,269 | Pass filters as `where` (columns already `filterable`); add server `q` (bound `LIKE … ESCAPE`), debounced; counters from `/api/admin/stats`; interim "only N loaded rows searched" hint | M | – |

## 3. Low (final)

| ID | Title | Location | Fix (1 line) | Effort |
|---|---|---|---|---|
| V2C-02 | R2↔D1 drift: orphan uploads never collected (no cron; `misc` folder unreferenceable); DELETE /upload check-then-delete races an in-flight save | src/app/api/admin/upload/route.ts:71-80; src/lib/db/admin-crud.ts:170-187,264-274; src/components/admin/useUploadTracker.ts:33-53 | Cron reconciliation of unreferenced R2 objects >24 h; `MEDIA.head` on save; drop `misc` | M |
| V2C-03 | `achievements` JSON has no shape check; `.slice()` truncation yields invalid JSON; a non-array value crashes the public /teachers page | src/lib/db/rows.ts:19-25,41-46; src/lib/db/schema.ts:71; src/components/teachers/TeacherCard.tsx:13 | Validate array of `{type,title,year}` with limits; 400 on oversize instead of slicing | S |
| V2C-04 | Weak server validation: invalid int → 0, `'1'` bool → 0, no required/range rules, `publishedAt=''` on published news breaks pagination; text silently cut at 50,000 chars (reachable from news/FAQ textareas, V4aC-09) | src/lib/db/rows.ts:34-40; src/lib/db/admin-crud.ts:109-132,151-167,189-203; news/page.tsx:431-440 | `encodeValue` rejects invalid → 400; required/range metadata in schema.ts; never clear `publishedAt` while published; 400 instead of slice + client `maxLength`/counter | S |
| V2C-05 | URL column validated before it is rebuilt from the key: setting `NEXT_PUBLIC_MEDIA_URL` makes every existing image row unsavable (latent) | src/lib/db/admin-crud.ts:97-101,123-127; src/lib/media.ts:6 | Skip URL check when a valid key is present; accept legacy `/media/` prefix | S |
| V2C-06 | Admin "load more" cursor skips rows sharing a `createdAt`; non-paginated lists silently capped at 1000 | src/lib/db/admin-crud.ts:56-69; src/components/admin/useCollection.ts:31,67,78,111-123 | Composite `(createdAt,id)` cursor; warn or paginate beyond 1000 | S |
| V2C-07 | Settings PUT is a non-atomic read-modify-write of one JSON row; overlapping saves lose changes | src/app/api/admin/settings/route.ts:76,103-109 | `UPDATE settings SET data = json_patch(data, ?1)` or an `updatedAt` precondition | S |
| V2C-08 | Social handle typed without "@" is saved as broken link `https://<handle>/` | src/app/api/admin/settings/route.ts:37-53 | Treat dotless input as a handle; otherwise require a dotted hostname or 400 | S |
| V2C-09 | Reorder sends N independent PATCHes (non-atomic, N cache bumps, ~3N D1 queries); client refreshes and re-enables arrows after the first failure while other PATCHes still land (V4aC-05) | src/components/admin/reorder.ts:14-36; src/lib/admin-api.ts:146-163; src/lib/db/admin-crud.ts:209-224 | Atomic bulk-order endpoint (one `db.batch`, one bump); interim: stop queue on error + `Promise.allSettled` | S |
| V2C-10 | Inconsistent error handling (settings/users/upload/media lack try/catch → bare 500); add-admin race → 500 not 409; non-canonical Telegram IDs (leading zero, >2^53) never match login; mutual delete can leave 0 admins; empty name allowed | src/app/api/admin/users/route.ts:9-17,29,34-44; users/[id]/route.ts:17-39; upload/route.ts:59-62,77-78; settings/route.ts:55-68,103-110; src/app/media/[...key]/route.ts:14 | Wrap handlers; UNIQUE → 409; `^[1-9]\d{0,15}$`; guarded DELETE (`COUNT(*) > 1`); non-empty name | S |
| V2C-11 | `/media` proxy ignores conditional/range requests, is never edge-cached, and HEAD does a full R2 GET | src/app/media/[...key]/route.ts:9-26; worker.ts:94-101 | `MEDIA.get(key,{onlyIf,range})` → 304/206; `caches.default` or R2 custom domain; try/catch → 502 | S |
| V2C-12 | Public gallery/teachers/faq queries have no LIMIT; `SELECT *` ships internal columns; related news sorts all rows | src/lib/db/queries.ts:81-93,106-111,121-127 | Paginate gallery; explicit columns; sane LIMITs; related news `LIMIT 3` | M |
| V2C-13 | Upload buffered twice (~2×10 MB) in Worker memory; parallel uploads can hit the 128 MB isolate limit | src/app/api/admin/upload/route.ts:36-41,51,59 | Sniff from `file.slice(0,16)`; `MEDIA.put(key, file)` | S |
| V4aC-03 | No request timeout in `apiFetch`: a stalled save locks the modal, a stalled list load spins forever | src/lib/admin-api.ts:49-57; src/components/admin/useEditorModal.ts:63-65 | `AbortSignal.any([signal, AbortSignal.timeout(20_000)])` → Uzbek error; refresh after timed-out POST | S |
| V4aC-04 | 404 from PATCH/DELETE (row deleted elsewhere) leaves the stale row; every retry shows "Not found" | src/lib/admin-api.ts:108-124 | On 404 call `notifyCollection`; DELETE 404 = success; PATCH 404 → "deleted elsewhere" | S |
| V4aC-06 | Status/read changes have no pending or optimistic state; select jumps back until full refetch; duplicate PATCHes | applications/page.tsx:50-56,174-178,189-199; messages/page.tsx:48-54,163-179 | Optimistic `list.mutate`, disable row while pending, roll back on error | S |
| V4aC-07 | News publish date read/written in device time zone while all display uses Asia/Tashkent | src/app/admin/(panel)/news/page.tsx:63-81,155-159 | Use fixed `+05:00` offset for `toDateInput`/`fromDateInput`/"today" | S |
| V4aC-08 | Teacher save throws outside try on a malformed stored achievement (modal locked "Saqlanmoqda..."); achievement years not validated (`noValidate`) | src/app/admin/(panel)/teachers/page.tsx:117,169-181,482-493 | Normalise achievements in `openEdit`; build `data` inside try; validate year 1990–2100 | S |
| V4aC-10 | `apiFetch`: non-JSON 2xx becomes `{}` and crashes later; raw English/transport errors shown to admins | src/lib/admin-api.ts:58-61,90-93; src/components/admin/useCollection.ts:74-77 | Parse failure on 2xx = error; `Array.isArray(items)`; map statuses/TypeError to Uzbek text | S |
| V4aC-11 | Client downscale may drop EXIF orientation → sideways phone photos (Confidence Low) | src/lib/admin-api.ts:198-217 | `createImageBitmap(file, { imageOrientation: 'from-image' })` | S |
| V4bC-02 | `useCollection`: refresh and "load more" share one sequence counter and discard each other's results; superseded load never clears `loading`; `error` never cleared by load-more; refresh capped at 1000 drops tail | src/components/admin/useCollection.ts:62-91,95-101,111-139 | Separate counters (refresh invalidates load-more); clear loading/error correctly; page refresh beyond `MAX_LIMIT` | S |
| V4bC-03 | Image can be changed while Save is in flight: the key being saved can be deleted, and the new upload is "committed" without being saved (orphan) | src/components/admin/ImageField.tsx:88-91,122-133,160-168; useUploadTracker.ts:30-32; useEditorModal.ts:79-82 | `disabled={modal.submitting}` on ImageField; `tracker.commit(savedKey)` only | S |
| V4bC-04 | ImageField shows "Yuklandi" and re-enables remove once bytes are sent, before the server accepts the file | src/components/admin/ImageField.tsx:82,91-92,113,157,160-168; src/lib/admin-api.ts:249-253 | Explicit `busy` state until `uploadImage` resolves; cap progress at 99% | S |
| V4bC-05 | Settings: input typed during an in-flight save is overwritten by the server response and not shown as unsaved | src/app/admin/(panel)/settings/page.tsx:129-146,180-192,250-264 | `<fieldset disabled={saving}>` or merge only submitted keys | S |
| H4-04 | PII tables (applications, messages) have no retention/purge; deletion is manual one-by-one; deleted rows stay in Time Travel; DB-size limit risk | migrations/0001_init.sql:95-118; worker.ts:123-124; wrangler.jsonc (no `triggers.crons`); src/lib/db/admin-crud.ts:264-274 | Define retention; `scheduled()` + daily cron deleting by `createdAt` (+ expired sessions/login_requests); disclose in privacy notice | S |
| H4-05 | Migrations are a separate manual step with no ordering rule and no rollback; auto-deploy or `wrangler rollback` runs code against the wrong schema (0002 pending → all admin routes 500) | package.json:16,18-19; README.md:112-118,161-166; migrations/0002_telegram_login.sql:4-20 | Prepend `wrangler d1 migrations apply DB --remote` to deploy; expand/contract rule; bookmark before each remote migration | S |
| H4-06 | Real queries full-scan (admin news list, `isMediaReferenced`, unread counts, FK child lookup); `idx_sessions_expires` never used | src/lib/db/admin-crud.ts:66-69,86-91,279-287; src/lib/auth/session.ts:61-63 | Migration 0003 indexes (news createdAt, imageId/photoId/fileId, `(read,createdAt)`, `login_requests.admin_id`); purge on `expiresAt` only | S |
| H2-01 | When D1 fails, the user sees success but the record never reaches the panel; fallback email looks like a normal notification | src/app/api/apply/route.ts:54-89; src/app/api/send-message/route.ts:54-90; src/lib/email.ts:44-72 | Mark fallback email `[SAQLANMADI]` + correlation id in log and email; optional retry in `waitUntil` | S |
| H2-02 | Submission locale is not recorded for applications/messages | ApplicationForm.tsx:50-54; ContactForm.tsx:50-54; apply/route.ts:57-62; send-message/route.ts:57-62; 0001_init.sql:95-117 | Send `locale`, whitelist, migration 0003 column, badge in admin list + email | S |
| H2-03 | A future publish date publishes immediately and pins the article above all newer news (no scheduling, no rejection) | src/lib/db/admin-crud.ts:128-132; src/lib/db/queries.ts:42-49,62-64,98-101,156-158; news/page.tsx:393-404 | Reject future dates (server 400 + client `max`), or add `publishedAt <= now` everywhere | S |
| H2-04 | With image resizing enabled, deleted images stay public in Cloudflare's transform cache (`immutable, 1y`, no purge) — latent | src/app/media/[...key]/route.ts:22; src/app/api/admin/upload/route.ts:60; src/lib/image-loader.ts:37-53 | Purge-by-URL in `deleteMedia` (waitUntil) or `CDN-Cache-Control: max-age=86400` | M |
| H2-05 | Search modal keeps a 5-min sessionStorage index ignoring `cache_version` (unpublished news searchable → 404); FAQ hits land on collapsed list | src/components/ui/SearchModal.tsx:26-27,82-87,135-146; src/components/faq/FaqAccordion.tsx:64-74 | Key cache by version or 60 s TTL; link `/faq#faq-<id>` and open on mount | S |
| H2-06 | Free-text phone setting breaks `tel:` links and JSON-LD on every page; "Qisqa nom" settings change nothing visible | src/app/api/admin/settings/route.ts:9-19,78-82; src/lib/utils.ts:131-133; Footer.tsx:26,62-66 | Validate one number (or store array); wire `shortName_*` into site name or remove inputs | S |
| H2-07 | Single-language admin fields (address, hours, teacher category/achievements, olympiad subject/name) shown on all locales without `lang` | src/app/api/admin/settings/route.ts:9-14; Footer.tsx:57-61,72-76; src/lib/db/schema.ts:63-94; TeacherCard.tsx:36,53 | Localised keys/columns, category enum, or at least `lang="uz"` | M |
| H2-08 | Any 403 starts a Telegram reauth (same-origin failure loops prompts); reauth start bypasses 401 session-expired handling | src/app/admin/(panel)/users/page.tsx:69-78; src/lib/http.ts:31-34; TelegramApproval.tsx:26-41; AuthContext.tsx:84-88 | Machine-readable `code:'reauth_required'`; map 401 in TelegramApproval to `SESSION_EXPIRED_EVENT` | S |
| H2-09 | Login/reauth request lives only in JS memory; mobile tab discard while in Telegram loses the approved request (double approvals) | src/components/admin/TelegramApproval.tsx:88-104,133-144,207-216; src/app/admin/login/LoginForm.tsx:18-24 | Persist `{id,code,expiresAt,url,kind}` in sessionStorage; resume polling on mount | S |
| H2-10 | Poll has no "bot reached" state; broken webhook looks like a 5-min wait ending "Vaqt tugadi", and nothing is logged | src/lib/auth/approval.ts:28,218; src/lib/telegram/updates.ts:92-103; src/app/api/telegram/webhook/route.ts:10-12 | Return `bound` in poll and warn in UI after ~30 s; `console.warn` on secret mismatch | S |

## 4. Needs runtime / staging checks

- **H4-01** — Owner: check the account plan (Workers & Pages → Plans) and D1 "rows written" metrics. Docs/staging: confirm whether exhausting the D1 *write* quota also blocks *reads* (VER-02 NEEDS-RUNTIME detail). Decide Paid vs. accepted risk before launch.
- **H4-03** — Not runtime: owner/counsel written decision before the admission form goes live.
- **H4-05** — Before releasing: `wrangler d1 migrations list --remote` to see whether 0002 is already applied in production; if not, maintenance window in order migrate → deploy → `admin:create`.
- **H4-02** — Rehearse a Time Travel restore once on a copy DB (bookmark, export, restore, cache-version jump, session clear).
- **H2-04** — Staging, only if resizing is enabled: open an image via `/cdn-cgi/image/…/media/<key>`, delete its row, request the same URL from another client, check `cf-cache-status: HIT`.
- **V2C-11** — Confirm on the installed Next version that HEAD is served by the GET handler (full R2 read); check `If-None-Match` → 200 vs 304 and Range → 200 vs 206 on staging.
- **V2C-13** — Staging: several parallel ~10 MB uploads; watch for "Worker exceeded memory limit".
- **V4aC-11** — Upload a >800 KB JPEG with EXIF Orientation=6 from the admins' actual browsers (Android Chrome, iOS Safari); check the public rendering.
- **V4aC-03 / V4bC-03** — DevTools network throttling/offline during Save: modal lock behaviour; change the image while Save is pending and check the saved row's image and R2 orphans.
- **V4aC-08** — Write a teacher with a malformed achievement via API (staging), open edit, Save: confirm the modal locks.
- **H2-09** — Low-memory Android / iOS Safari: start login, switch to Telegram, approve, return; check whether the tab was reloaded.
- **H2-10** — Staging bot: rotate token without `bot:setup`; confirm the UX and absence of logs.
- **V2C-06** (Confidence Medium) — reproduce with two rows sharing one `createdAt` across a page boundary (already simulated in SQLite by V2-C).

## 5. Refuted / withdrawn

- No finding in this domain was REFUTED by VER-01 or VER-02 (VER-01 covered no finding from this domain; VER-02 confirmed H4-01, H4-02, H4-03).
- Partial corrections (not refutations): **H4-01** "~8 rows written/request" → ~4.9 measured; conclusion unchanged. **H4-01** fix 3 (Turnstile on login) alone does not fix Free-plan DoS. **H4-03** VER-02 notes the previous Firebase/Vercel stack also kept this PII abroad (H3-01), so it is a sign-off gate, not a code block. **V2C-04** "truncation only via direct API" is wrong: reachable from the UI (V4aC-09, merged).
- Merged as in-domain duplicates (not separate items): V4aC-02 → V4bC-01; V4aC-05 → V2C-09; V4aC-09 → V2C-04.
- Not filed as findings by their units (notes only): V4a-C's `useCollection` shared-counter note (filed by V4b-C as V4bC-02); achievement rows keyed by index (`teachers/page.tsx:461`, focus only, no data impact).

## 6. Cross-domain duplicates suspected (for the final synthesizer)

- **H4-01** ⇄ H9-07 (Free-plan Worker limits; VER-02 folded it into H4-01), V1S-06 (per-PoP / weak fallback rate limiter), V1S-05 + V1C-13 (cache-busting query strings drain the D1 read quota), V3S-06 (no global ceiling on D1 rows from forms), V1C-04 (D1 outage bypasses edge cache → empty site). Canonical per VER-02: H4-01.
- **H4-03** ⇄ H11-01 (no privacy notice; VER-01 cross-ref), H11-02 (processors not disclosed), H3-01/H3b-01 (legacy Firebase PII abroad). Canonical for residency per VER-02: H4-03.
- **H4-04** ⇄ H9-11 (no Cron Trigger / retention for form data; same root cause and same `scheduled()` fix), H11-08 (no written retention statement). V2C-02's reconciliation cron needs the same `scheduled()` handler.
- **H4-02** ⇄ H9-06 (rollback runbook), H11-03 (runbooks), H3-02 (D1 export files not gitignored).
- **H4-05** ⇄ H9-01 (deploy has no gate), H9-06 (rollback reverts code only), H7-07 (no migration-on-prod-schema check).
- **R2 upload/delete race cluster:** V2C-01, V2C-02(b), V4bC-03 ⇄ V2S-02 (reference check ignores URL columns), V4S-01 (cleanup deletes the image of an in-flight save). One "media lifecycle" fix: optimistic concurrency + `MEDIA.head` on save + scoped `commit` + gate cleanup on submitting + reconciliation cron. Broken-image consequence also in H8-11.
- **V2C-03** (+ client consequence V4aC-08) ⇄ **V2S-05** (achievements accept any JSON shape, /teachers crash): same root cause, same fix — likely exact duplicate.
- **V2C-04** ⇄ V4S-02 (required/range rules only in UI), V3C-08 (empty `publishedAt` breaks public "load more"), H7-01 (no tests for admin CRUD).
- **V2C-08** ⇄ V2S-03 (social links accept any https host), L1-04 (settings links rendered as-is).
- **V2C-10** ⇄ H1-03 (flat admin management / last-admin delete; VER-02 lists the overlap), V2S-06 (names and Telegram IDs not normalised), H1-04 (typed Telegram ID). Error-logging part ⇄ H10-05.
- **V2C-12** ⇄ **H8-08** (unbounded gallery/teachers/FAQ queries serialized into the page): same root cause — likely exact duplicate.
- **V2C-11 / H2-04** ⇄ V3C-17, L2-01 (image resizing disabled / enabling it): one media-serving decision (Worker proxy vs. R2 custom domain vs. resizing) settles both.
- **V4aC-01** corroborated by H2 (flow 1 "Admin inbox" check, not re-filed). Pairs with V2C-06 (cursor/1000 cap).
- **V4bC-01 (+V4aC-02)** ⇄ V3C-01 (Medium; next-pwa reload loses admin edits): same symptom (lost admin input), different trigger; a draft autosave would mitigate both.
- **V4aC-03** ⇄ V3C-11 (no timeouts on client fetches, public forms).
- **V4aC-07** ⇄ V3C-10 (UTC vs Tashkent dates).
- **V4aC-11** ⇄ V2S-04 (EXIF/GPS metadata published): one image-processing fix (apply orientation, strip EXIF).
- **H2-01** ⇄ V3C-03 / H10-01 email cluster (canonical V3C-03 per VER-01), V1C-02 / V1C-04 (D1 failure modes), H10-10 (no signal that applications stopped).
- **H2-08, H2-09** ⇄ V1S-01, V1S-02, H1-03 (approval fatigue / phishing path; VER-02 canonical V1S-01).
- **H2-10** ⇄ **H10-02** (webhook secret mismatch returns 401 without a log — same logging fix), H9-04 (no webhook check after release). H2 states it is distinct from V1C-07.
- **H2-05** ⇄ V3C-12 (search scope issues). **H2-07** ⇄ L1-05 (Uzbek leakage in message files).

## 7. Checked — no issues (condensed from the five headers)

- Schema ↔ code: schema.ts matches 0001/0002 (columns, affinities, enum defaults); all 17 write and 46 read statements prepare on the final schema; nothing references dropped columns; 0001→0002 applies cleanly with FKs on (H4, V2-C).
- SQL safety and access: every value bound; identifiers only via whitelist `ident()`; D1 reachable only through the Worker binding; public queries never touch PII or auth tables.
- Write ordering and cache: D1 write → `cache_version` bump → R2 delete (R2 failure only orphans); bump on every public write path, not on PII/users; `React.cache()` only on reads; `PUBLIC_TABLES` covers every public table.
- Update semantics: PATCH writes only sent keys; settings PUT merges; bulk PATCH capped at 500, chunked under 100 params, atomic `db.batch`.
- Integrity: FK cascades on sessions/login_requests; UNIQUE telegram_id and secret_hash; single-row cache_version; server-generated IDs; uniform ISO-UTC-ms timestamps (lexicographic comparisons correct); public news cursor handles ties; auth tables bounded by purges.
- Upload/media: Content-Length capped before buffering; type from magic bytes; key regex blocks traversal; other-row and cross-folder keys refused (409).
- Admin client: stale-response guards and unmount cleanup; double submit blocked; per-language state kept across tabs; client/server contracts (fields, enums, limits, response shapes) match; 401 → persistent re-login toast without losing the form; confirm on every delete.
- Cross-boundary flows (H2): form/login/upload/settings contracts, Telegram payload sizes, draft filtering on every public read, locale fallback and upload/save partial-failure handling are correct.

## 8. Limitations / unread files

- All five source files report **no unread in-scope files**. V2-C, V4a-C, V4b-C are vertical (full reads); H4 and H2 are horizontal (targeted search; H2 only grep-checked public presentational pages outside its five chains). Files listed as "read only to trace" were not audited under the lens.
- V2-C had no node_modules: Next's HEAD→GET behaviour (V2C-11) is from framework knowledge.
- Production state unknown: Workers/D1 plan, whether 0002 is applied, D1 region. D1 limits and pricing quoted from docs, not re-checked online. H4 used local SQLite 3.53.1 (newer than D1); VER-02 measured H4-01 on local workerd D1.
- Third-party behaviour (Cloudflare transform cache, Telegram, mobile tab discarding) is from documentation. H4-03/H4-04 legal readings are not legal advice.
- Verification coverage: VER-01 covered only Critical/High (none from this domain at audit time); VER-02 reviewed 12 Mediums, of which H4-01/02/03 are in this domain. V2C-01, V4aC-01, V4bC-01 (Medium) and all 36 Lows are unverified.
