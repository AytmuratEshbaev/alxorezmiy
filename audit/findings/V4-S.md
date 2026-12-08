# V4-S — Security lens: admin panel client UI

- Unit / lens: V4-S, SECURITY
- Scope (all read fully):
  src/app/admin/(panel)/page.tsx; src/app/admin/(panel)/{applications,messages,news,teachers,faq,gallery,olympiad,settings,users}/page.tsx;
  src/components/admin/{AdminHeader,AdminModal,AdminSidebar,ConfirmDialog,ImageField,LangTabs,ListStatus,SidebarContext,Toast}.tsx;
  src/components/admin/{errors,labels,lang,reorder,useCollection,useDialogFocus,useEditorModal,useUnsavedGuard,useUploadTracker,validate}.ts;
  src/lib/admin-api.ts
- Opened outside scope only to trace data flow / confirm protections: src/app/admin/layout.tsx, src/app/admin/(panel)/layout.tsx,
  src/contexts/AuthContext.tsx, src/lib/auth/session.ts (getSessionUser return shape), src/app/api/admin/users/route.ts,
  src/app/api/admin/users/[id]/route.ts, src/app/api/admin/settings/route.ts, src/app/api/admin/logout/route.ts,
  src/app/api/apply/route.ts + src/app/api/send-message/route.ts (field validation), src/lib/db/schema.ts, src/lib/db/admin-crud.ts
  (pickColumns), src/lib/db/rows.ts (encodeValue), src/lib/utils.ts (formatDate), src/app/[locale]/contact/page.tsx (settings usage),
  next.config.mjs (PWA runtime caching), worker.ts (Cache-Control for non-cacheable paths), src/app/admin/login/page.tsx (grep only: safeNext).
  Cross-checked against audit/findings/V2-S.md to avoid duplicates.

## Assumptions
- Threat model as in V2-S: admins are trusted, single flat role. Attackers are (a) public visitors who control the text of
  applications/messages that admins read here, and (b) someone holding a stolen/abused admin session.
- `@ducanh2912/next-pwa`: providing `workboxOptions.runtimeCaching` replaces the default runtime cache list
  (`extendDefaultRuntimeCaching` is not set), so admin navigations/RSC payloads are not runtime-cached by the service worker and
  `/api/*` is NetworkOnly. Not verified against the package source (node_modules not installed, generated `public/sw.js` absent).
- Admin pages are dynamic (cookie read in the panel layout) and not edge-cached by worker.ts, so they keep Next.js's default
  `Cache-Control: private, no-cache, no-store, ...`; therefore back/forward-cache restoration of PII pages after logout is
  largely prevented by the browsers. Not verified against a running build.
- `TelegramApproval.tsx`, `AuthContext.tsx` and `src/app/admin/login/**` are outside this unit (reauth/login UX is covered by the
  auth units); AuthContext was read only to trace `logout` / `reauthenticate`.

## Unread files
- none

## Checked — no issue found
- XSS from attacker-controlled data: no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `window.open`, clipboard or `document.write`
  in scope. `studentName`, `phone`, `grade`, `message` (applications) and `name`, `email`, `subject`, `message` (messages) are rendered
  only as React text nodes or escaped attributes (`title`, `aria-label`, `alt`). Confirm-dialog and toast messages are text.
- `tel:` link (applications/page.tsx:166) keeps only digits and `+`; the server also enforces `^[+\d][\d\s()-]{6,19}$` (api/apply).
- `mailto:` reply link (messages/page.tsx:158) URL-encodes both the visitor's e-mail and subject, so `?cc=`/`&bcc=`/`&body=` cannot be
  injected even though the server e-mail regex allows `?`/`&` in the local part. Scheme is fixed.
- No CSV/Excel export, print view or copy-to-clipboard of PII → no formula-injection surface.
- Links: only "Saytni ochish" (`/`, `target=_blank rel="noopener noreferrer"`) and the session-expired toast action (fixed
  `/admin/login`, `rel="noopener"`). No admin-entered URL is rendered as a link inside the panel; admin-entered image URLs are used
  only in `<img src>` and are server-restricted to `/media/<key>` or `https://` (third-party host issue already in V2S-03).
- admin-api.ts: `credentials: 'same-origin'`; XHR upload is same-origin; no auth token in JS (session cookie is HttpOnly); ids are
  `encodeURIComponent`-ed in paths; collection names are constants. CSRF protection for every mutation (incl. keepalive
  DELETE upload and XHR upload) is the server-side `isSameOrigin` in `requireAdmin` — consistent with the client.
- 401 handling: no automatic redirect, hence no redirect loop; an event shows a persistent toast with a fixed login link in a new tab.
  Logout posts to `/api/admin/logout` then hard-navigates to the fixed `/admin/login` (full reload drops in-memory PII; no open redirect;
  login page uses `safeNext`).
- No `localStorage`/`sessionStorage`/IndexedDB use in scope (only the theme key in ThemeContext, outside scope). `console.*` calls log
  only Error objects with generic/server-static messages — no PII, cookies or tokens.
- The user object serialized from the panel layout to the client (AuthContext) contains id, telegramId, name, username, verifiedAt — no
  session token or hash.
- Error strings from the server (`data.error`, upload `result.error`) are displayed as text only; non-JSON error bodies become `HTTP <n>`.
- Users page: delete button hidden for the current admin and the server also refuses self-delete (400); add/delete go through the
  reauth retry; Telegram ID validated client- and server-side (leading-zero gap already in V2S-06); listing other admins' Telegram
  IDs/usernames is needed for management and is admin-only with `no-store`. Rename-any-admin is V2S-06.
- Settings page sends only changed keys; all public-facing normalisation (https-forced social links, e-mail regex, stat range
  0..1 000 000) is repeated server-side (api/admin/settings/route.ts:37-53, 85-101). Contact-page map iframe is a hard-coded URL, not a
  setting.
- Upload UI: client MIME/size checks are convenience only (server sniffs magic bytes and caps size). No `URL.createObjectURL` (preview
  uses the server URL), so no object-URL leaks. `deleteUpload` is only called for keys uploaded in the current modal session
  (`tracker` pending set); removing an already-saved image never calls DELETE (server deletes the old file on save). Stale/aborted
  upload responses are cleaned up (ImageField.tsx:83-87).
- PII lists: 100 rows per page with cursor paging; data kept only in React state; `/api/*` NetworkOnly in the service worker; admin
  chunks excluded from precache; admin GET responses are `no-store`.
- Observation (UX, not rated): users/page.tsx:69-79 `withReauth` treats every 403 as "reauth required"; a same-origin rejection
  (`Forbidden`) would trigger a needless Telegram prompt and then fail. Consider matching the server's `REAUTH_ERROR` text or a code.

---

[V4S-01] Orphan-upload cleanup can delete the image of a save that is still in flight (unmount / pagehide not gated on "submitting")
- Severity: Low
- Confidence: Medium
- Location: src/components/admin/useUploadTracker.ts:43-53; src/components/admin/useEditorModal.ts:56-61, 65 (only `requestClose` waits for the save), 79-82; src/components/admin/useUnsavedGuard.ts:6-14 (beforeunload only); trigger example src/app/admin/(panel)/news/page.tsx:153-182 (same pattern in teachers, gallery)
- Evidence:
  ```
  // useUploadTracker.ts:45-52
  const onPageHide = (e) => { if (!e.persisted) tracker.discardAll({ keepalive: true }); };
  ...
  return () => { window.removeEventListener('pagehide', onPageHide); tracker.discardAll(); };
  // useEditorModal.ts:65 — the modal close path is the only one that respects an in-flight save
  if (submittingRef.current) return;
  // useUnsavedGuard.ts — beforeunload only; App Router <Link> navigation (sidebar) is not intercepted
  ```
- Impact: An admin uploads a new photo, clicks "Saqlash", and while the POST/PATCH is in flight clicks a sidebar link (client-side
  navigation, no prompt) or confirms "Leave page" on the beforeunload prompt. The page unmounts / fires `pagehide`, and
  `discardAll()` sends `DELETE /api/admin/upload` for the just-uploaded key (it is still "pending" because `commit()` runs only
  after the save resolves). If that DELETE's `isMediaReferenced` check runs before the save's INSERT/UPDATE commits (the server-side
  check-then-delete race noted in V2S-02(c)), the R2 object is deleted and the saved record points to a missing file; on PATCH the
  server has also deleted the previous image (admin-crud.ts:223), so the public news/teacher/gallery item shows a broken image until
  someone re-uploads. Integrity/availability only, needs admin timing; no confidentiality impact. This is the client-side trigger;
  V2S-02 proposes the server-side fix.
- Fix: Give the tracker an "in-flight save" guard: set a ref in `setSubmitting(true/false)`; in the unmount and `pagehide` handlers skip
  (or defer) `discardAll` while a save is running, e.g. keep the save promise and run `savePromise.finally(() => tracker.discardAll())`
  so only keys that were not committed are deleted. Combine with V2S-02 (pending-uploads table or atomic check) to close the race fully.
- Effort: S

[V4S-02] Required-field and range rules exist only in the admin UI; the editor also trusts shapes the server does not enforce
- Severity: Low
- Confidence: High
- Location: client-only checks — src/app/admin/(panel)/news/page.tsx:135-152; src/app/admin/(panel)/teachers/page.tsx:145-168, 169-182; src/app/admin/(panel)/olympiad/page.tsx:77-88; src/app/admin/(panel)/faq/page.tsx:88-105; src/app/admin/(panel)/gallery/page.tsx:74. Server side without equivalents — src/lib/db/admin-crud.ts:109-149 (pickColumns), src/lib/db/rows.ts:33-37 (encodeValue), src/lib/db/schema.ts:46-131
- Evidence:
  ```
  // olympiad/page.tsx:81-85 (client only)
  { valid: place >= 1, ... }, { valid: year >= 1990 && year <= 2100, ... }
  // teachers/page.tsx:161 (client only)  valid: experience >= 0
  // rows.ts:33-37 (server) — text: no required check; int: any integer, invalid -> 0, no range
  case 'text': return value == null ? '' : String(value).slice(0, 50_000);
  case 'int': { ... return Number.isFinite(n) ? Math.trunc(n) : 0; }
  // teachers/page.tsx:169-182 — submitting set before an unguarded .trim() that runs outside try
  modal.setSubmitting(true); ... .filter((a) => a.title.trim()) ... try {
  ```
- Impact: (a) A direct API call with any valid admin session (stolen cookie, script, or a future UI bug) can publish news/FAQ with an
  empty Uzbek title/body, gallery rows without an image, olympiad results with place 0/negative or year 0, teachers with negative
  experience; they are shown as-is on the public site (blank headlines in lists/sitemap, "-5-o'rin"). No script execution — all text is
  React-escaped. (b) Because `teachers.achievements` accepts any JSON (V2S-05), a stored achievement whose `title` is not a string
  makes `a.title.trim()` throw after `setSubmitting(true)`; `finally` never runs, the editor stays on "Saqlanmoqda..." and
  `requestClose` refuses to close (submittingRef stays true) — that teacher cannot be edited until the page is reloaded and the data
  fixed in D1.
- Fix: Move the rules to the server once: extend `CollectionDef` with e.g. `required` (news `title_uz`/`content_uz`, faq
  `question_uz`/`answer_uz`, teachers `name_uz`/`subject_uz`, olympiad `student`, gallery `fileId` or `url` on create) and
  `ranges` (`place` 1..1000, `year` 1990..2100, `experience` 0..80), enforce them in `pickColumns` with a 400, and validate the
  achievements shape (V2S-05). In teachers/page.tsx build `data` inside the `try` (or use `String(a.title ?? '').trim()`) so
  `setSubmitting(false)` always runs.
- Effort: S
