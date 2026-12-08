# V4b-C — Correctness & Reliability (admin panel client UI, part B)

- Unit / lens: V4b-C, correctness and reliability
- Snapshot: git HEAD `d48e458` (working tree as found)
- Scope (all read fully):
  - src/app/admin/(panel)/gallery/page.tsx
  - src/app/admin/(panel)/olympiad/page.tsx
  - src/app/admin/(panel)/settings/page.tsx
  - src/app/admin/(panel)/users/page.tsx
  - src/components/admin/{AdminHeader,AdminModal,AdminSidebar,ConfirmDialog,ImageField,LangTabs,ListStatus,SidebarContext,Toast}.tsx
  - src/components/admin/{errors,labels,lang,reorder,useCollection,useDialogFocus,useEditorModal,useUnsavedGuard,useUploadTracker,validate}.ts
- Read only to trace contracts (not audited under this lens): src/lib/admin-api.ts, src/lib/db/{admin-crud,schema,rows}.ts, src/lib/http.ts, src/lib/auth/reauth.ts, src/app/api/admin/{settings,users,users/[id],data/[collection],data/[collection]/[id],upload}/route.ts, src/contexts/AuthContext.tsx, src/components/admin/TelegramApproval.tsx, src/app/admin/layout.tsx, src/app/admin/(panel)/layout.tsx, src/lib/utils.ts (formatDate/toDate), scripts/create-admin.mjs (createdAt format), migrations (olympiad/gallery/admins DDL), src/styles/admin.css + globals.css (overlay z-index), src/components/gallery/GalleryGrid.tsx (caption fallback), callers of moveItem in teachers/faq pages.

## Assumptions
- Admins use current desktop and mobile browsers; on phones the system Back gesture/button is a normal way to "close" things. Admin pages are reached through `next/link` (client-side navigation), so Back and sidebar clicks do not fire `beforeunload`.
- React 18 concurrent root (Next 15 App Router): updates made in discrete events (click, keydown, submit) are flushed before the next input event, so a disabled button blocks a second click/Enter.
- Severity is judged for an admin-only UI used by a small trusted team; data-loss of typed input is rated by how much is typically typed in that form.
- To avoid duplicates, issues already filed by other units are not repeated even where they also apply to pages in this scope:
  - V4aC-02 (Back while an editor modal is open) — same root cause as V4bC-01; this file covers the guard itself and the non-modal / logout paths.
  - V4aC-03 (no request timeout; `requestClose` silently ignored while `submitting`) — applies equally to gallery/olympiad/users modals and to settings `saving` / users `creating`/`deleting`.
  - V4aC-04 and V4aC-10 (404 leaves stale row; raw English / transport error texts such as "Not found", "Server error", "HTTP 502", "Failed to fetch") — apply equally to gallery/olympiad delete and save, users rename/delete; double-clicking a row's delete during a pending DELETE also ends in "Xatolik: Not found".
  - V4aC-05 and V2C-09 (reorder.ts partial failure / non-atomic N PATCHes).
  - V4S-01 (unmount/pagehide discard during an in-flight save) — V4bC-03 is a different trigger inside the open modal.
  - V2C-01 (stale edit form), V2C-02 (orphan GC), V2C-06 (cursor ties, 1000 cap), V2C-07 (settings RMW race), V2C-08 (social handle without "@"), V2C-10 (users integrity: Telegram ID normalisation, delete race, empty name).

## Unread files
- none

## Checked — no issue found
- Contracts: gallery payload (`url`, `fileId`, `category`, `caption_{uz,ru,kk,en}`) and olympiad payload (`student`, `subject`, `level`, `place`/`year` as numbers, `olympiad_name`) match the `COLLECTIONS` whitelist, enums and int kinds in schema.ts; `fileId` "" is accepted and skips key validation; upload folder "gallery" matches `file.folder`. Settings: `ALL_KEYS` equals the server's TEXT_KEYS + INT_KEYS; only changed keys are sent; a cleared stat is sent as "" and the server deletes the key ("hidden on site"); the PUT response `settings` re-seeds both form and snapshot (server normalisation of social links is reflected). Users: GET `{items,currentId}`, POST `{name,telegramId}`, PATCH `{name}`, DELETE shapes match; client Telegram-ID regex equals the server's.
- labels.ts option values equal the server enums (gallery, olympiad, news, faq, applications). DB defaults (`gallery.category` 'building', `olympiad.level` 'respublika') are valid options.
- Per-language fields: values live in one parent state; `LangPanel` only toggles `hidden`, so switching tabs never loses input; `validateFields` switches to the failing tab before focusing (focus runs in rAF after the sync flush). Empty caption translations are safe: the public GalleryGrid falls back (`getLocalizedField`/`fallbackLang`).
- useEditorModal: dirty = JSON snapshot comparison (key order preserved by all setters) or upload in progress; confirm on Esc/×/backdrop/Cancel; `closeSaved` commits before `close` discards; pending uploads are deleted on cancel, replacement, unmount and real `pagehide` (bfcache `persisted` excluded); the server refuses to delete referenced keys, so "error but actually saved" does not lose the image.
- ImageField: stale/late upload responses are deleted, XHR aborted on unmount and on replacement, the file input is reset so the same file can be re-picked, progress state is guarded by `isCurrent()`; no object URLs are created (preview uses the server URL), so nothing leaks.
- useCollection: responses after unmount or after a parameter change are ignored (counter bumped in cleanup); listeners (`visibilitychange`, collection change) are removed; refresh keeps the number of already-loaded rows; `loadMore` de-duplicates by id. (Interaction bug between refresh and load-more: V4bC-02.)
- Olympiad: client sort (year desc, place asc) is consistent with the server default sort (`year desc`), so the 1000-row cap keeps the newest years; form validation (student required, place ≥ 1, year 1990–2100) runs before any request; place/year sent as integers.
- Users: own row has no delete button and the server also refuses self-delete (400), so at least one admin remains (concurrent mutual delete is V2C-10); reauth is retried once on 403 and a cancelled reauth returns quietly; AuthProvider de-duplicates concurrent reauth prompts and resolves `false` on unmount; the delete modal cannot be closed while deleting; renaming oneself calls `router.refresh()` so the header name updates. Only REAUTH_ERROR and the same-origin check produce 403 on these routes, so "any 403 ⇒ reauth" is currently correct (fragile if new 403 cases are added).
- 401 handling: `apiFetch`/`uploadImage` dispatch the session-expired event; ToastHost shows one persistent toast (dedupe key) with a new-tab re-login link; `toastError` suppresses the duplicate; open forms keep their data.
- ConfirmDialog: opening a second dialog resolves the first with `false`; Esc/backdrop resolve `false`; double-click on a button is harmless (promise resolves once); danger dialogs focus "Cancel".
- AdminModal/useDialogFocus: Esc handled on the dialog element with `stopPropagation`, so a ConfirmDialog (sibling tree, z-index 5000) and the sidebar Esc listener do not double-handle; overlay closes only when mousedown starts on the backdrop; focus restored only if the element is still in the DOM; stacking order sidebar 100 < modal 1000 < confirm 5000 < toast 6000, and `.main-content` creates no stacking context; the reauth modal (rendered by AuthProvider after the page) sits above the users-page delete modal.
- Toast: timers are not cleared on unmount, but ToastHost lives in the admin root layout for the whole session (logout is a full reload), so no leak or stale update.
- SidebarContext: closes on route change and on Esc (listener only while open, removed on cleanup).
- Dates: `formatDate` uses `Asia/Tashkent`; `admins.createdAt` is ISO from both the API and scripts/create-admin.mjs; `lastLoginAt` default "" renders "Hali kirmagan".
- Settings stats validation (integer 0…1,000,000, "" allowed) matches the server; native constraint validation (type=email, number min/max) applies only to visible fields, hidden language panels have no constraints.

## Findings

[V4bC-01] useUnsavedGuard ignores in-app navigation: settings edits are lost on a sidebar click or Back, and logout destroys the session before the "leave page?" prompt
- Severity: Medium
- Confidence: High
- Location: src/components/admin/useUnsavedGuard.ts:5-14; src/app/admin/(panel)/settings/page.tsx:98-101; src/components/admin/useEditorModal.ts:40-41; src/components/admin/AdminSidebar.tsx:145-153; src/components/admin/AdminHeader.tsx:13-23 → src/contexts/AuthContext.tsx:34-41
- Evidence:
  ```ts
  // useUnsavedGuard.ts — the only navigation protection used by settings and every editor modal
  const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
  window.addEventListener('beforeunload', handler);
  // AdminSidebar.tsx — client-side navigation, never fires beforeunload
  <Link key={item.href} href={item.href} ...>
  // AuthContext.tsx — session is destroyed first, beforeunload fires only at the redirect
  try { await fetch('/api/admin/logout', { method: 'POST', ... }); } finally { window.location.href = '/admin/login'; }
  ```
- Impact: The settings page is an inline form (no modal overlay), so the sidebar stays clickable. An admin edits the school names in four languages and the contacts, then clicks "Adminlar" (or presses Back / the mouse back button): the App Router swaps the page with no prompt and every unsaved change is gone; `dirty` is only consulted on tab close/reload. The same guard is all the gallery/olympiad/users editor modals have against Back (V4aC-02 reports the news/teachers/faq symptom of this same defect). Logout from a dirty settings page: the logout POST runs first, then the redirect triggers the browser's "Leave site?" prompt; if the admin chooses "Stay" to save, the session is already deleted and the next Save fails with 401.
- Fix: Make the guard cover client navigation once, in useUnsavedGuard: while `dirty`, (1) add a capture-phase `click` listener on `document` that intercepts same-origin `a[href]` clicks (not `target=_blank`, no modifier keys), calls `confirmDialog(...)` and then `router.push(href)`; (2) push a sentinel history entry and handle `popstate` (confirm; re-push the entry when the user stays). Expose a module-level "dirty" counter from the hook and check it in `AdminHeader.handleLogout` before calling `logout()`. For editor modals, combine with the V4aC-02 history-entry approach so Back closes the modal via `requestClose`.
- Effort: M

[V4bC-02] useCollection: refresh and "load more" share one request counter, so each silently discards the other's result
- Severity: Low
- Confidence: High
- Location: src/components/admin/useCollection.ts:62-91, 95-101, 111-139 (consumers in scope: gallery/page.tsx:45-50, 177-181; also news, messages, applications)
- Evidence:
  ```ts
  const mine = ++seq.current;                       // load()     (line 64)
  const mine = ++seq.current;                       // loadMore() (line 115) — same counter
  .then((page) => { if (mine !== seq.current) return; ... })
  .finally(() => { if (mine === seq.current) setLoading(false); });   // load: skipped when superseded
  .finally(() => setLoadingMore(false));            // loadMore never clears `error`
  const limit = Math.min(MAX_LIMIT, Math.max(pageSize, countRef.current));
  ```
- Impact: (a) Deleting or editing an image triggers an automatic refresh; if the admin clicks "Ko'proq yuklash" before it returns, the refresh is dropped: the deleted image stays in the grid (opening it ends in "Not found") and the next page is appended to the stale list. (b) Any refresh started while a "load more" is in flight — returning to the browser tab (`visibilitychange`), or a write in the same collection — drops the page the admin asked for; the button just stops spinning. (c) A superseded `load(true)` (e.g. "Qayta urinish") never resets `loading`, and a successful load-more never clears `error`, so the "Yangilashda xatolik" banner can stay over fresh data. (d) After more than 1000 rows were loaded with load-more, every refresh is capped at `MAX_LIMIT` and silently drops the tail. V4a-C noted (a)–(c) for this unit.
- Fix: Use two counters. A refresh bumps both `loadSeq` and `moreSeq` (the base list changed, so a pending page is invalid) and always clears `loading` in its own `finally`; `loadMore` bumps only `moreSeq` and does not cancel a refresh — or simply ignore `loadMore` while a refresh is in flight (disable the button). Clear `error` on load-more success. When `countRef.current > MAX_LIMIT`, refresh in pages or keep the extra rows.
- Effort: S

[V4bC-03] The image can still be changed while Save is in flight: the key being saved can be deleted, and the new upload is "committed" without being saved
- Severity: Low
- Confidence: Medium
- Location: src/components/admin/ImageField.tsx:88-91, 122-133, 160-168; src/components/admin/useUploadTracker.ts:30-32; src/components/admin/useEditorModal.ts:79-82; src/app/admin/(panel)/gallery/page.tsx:76-91, 193-204 (same pattern in news/teachers)
- Evidence:
  ```ts
  // ImageField: the file input has no disabled state; only the submit button is disabled while saving
  tracker.add(res.fileId);
  const prev = fileIdRef.current;              // = key that the in-flight POST/PATCH is saving
  if (prev && prev !== res.fileId) tracker.drop(prev);   // pending → DELETE /api/admin/upload
  // useUploadTracker: commit forgets every pending key, not just the saved one
  commit: () => pending.current.clear(),
  ```
- Impact: An admin clicks "Saqlash" and, while the request is still running (slow mobile link, see V4aC-03), picks a different image. If the new upload finishes first, `drop(prev)` deletes the key the save is writing; when the DELETE's "is referenced?" check runs before the INSERT/UPDATE commits, the object is removed and the saved gallery row points to a missing file (broken image on the public gallery). When the save then succeeds, `closeSaved()` → `commit()` also forgets the new key: the modal closes with "Rasm yangilandi" although the old image was saved, and the new object stays in R2 forever. If the new upload is still running at that moment, unmount aborts it and the choice is silently dropped. Needs interaction during the save window, so it is rare. V4S-01 covers the related unmount/pagehide trigger.
- Fix: Pass `disabled={modal.submitting}` to ImageField and apply it to the file input and the remove button. Scope the commit to what was sent: `tracker.commit(savedKey)` removes only that key from `pending`, and `close()` then discards anything uploaded later.
- Effort: S

[V4bC-04] ImageField shows "Yuklandi" and re-enables "Rasmni olib tashlash" when the bytes are sent, before the server has accepted the file
- Severity: Low
- Confidence: High
- Location: src/components/admin/ImageField.tsx:82, 91-92, 113, 157, 160-168; progress source src/lib/admin-api.ts:249-253
- Evidence:
  ```ts
  const uploading = pct !== null && pct < 100;          // false as soon as xhr.upload reports 100%
  <small>{pct < 100 ? `${pct}%` : 'Yuklandi'}</small>
  <button ... onClick={remove} disabled={uploading}>    // enabled while the server is still processing
  // later, when the response arrives (seq unchanged):
  onChangeRef.current({ url: res.url, fileId: res.fileId });
  ```
- Impact: `xhr.upload` progress reaches 100% when the request body is sent; the Worker still has to buffer, sniff and write to R2. In that gap the field already says "Yuklandi" (uploaded). If the server then rejects the file (415 for HEIC from an iPhone on Chrome, 413, 5xx), the admin sees "Yuklandi" followed by an error. In news/teachers (removable images), clicking "Rasmni olib tashlash" in the gap is silently undone: the response sets the new image again. Gallery shows the same misleading label.
- Fix: Track an explicit `busy` state from `handleFile` start to its `finally` and use it for `uploading` and the remove button; cap the displayed progress at 99% (or show "Serverda ishlanmoqda…") until `uploadImage` resolves, and show "Yuklandi" only after success.
- Effort: S

[V4bC-05] Settings: edits typed while a save is in flight are overwritten by the server response
- Severity: Low
- Confidence: High
- Location: src/app/admin/(panel)/settings/page.tsx:129-146, 180-192, 250-264
- Evidence:
  ```ts
  setSaving(true);                                   // inputs stay enabled; only the Save button is disabled
  const res = await apiFetch(... { method: 'PUT', body: JSON.stringify(payload) });
  const next = res.settings ? toForm(res.settings) : form;
  setSnapshot(next);
  setForm(next);                                     // replaces every field, including ones typed after submit
  ```
- Impact: The admin clicks "Saqlash" and keeps typing (e.g. fixes a typo in another field). When the PUT returns, the whole form is replaced by the saved state and the snapshot is reset to the same values, so the newer input disappears and the page does not even show it as unsaved. Window is the PUT round trip (longer on mobile).
- Fix: Wrap the form in `<fieldset disabled={saving}>`, or merge: for each key, keep the current form value when it differs from the value that was submitted (`payload`), and only take the server value for keys that were submitted or untouched.
- Effort: S
