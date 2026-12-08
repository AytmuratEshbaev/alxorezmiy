# V4a-C — Correctness & Reliability (admin panel client UI, part A)

- Unit / lens: V4a-C, correctness and reliability
- Snapshot: git HEAD `d48e458` (working tree as found)
- Scope (all read fully):
  - src/app/admin/(panel)/page.tsx
  - src/app/admin/(panel)/applications/page.tsx
  - src/app/admin/(panel)/messages/page.tsx
  - src/app/admin/(panel)/news/page.tsx
  - src/app/admin/(panel)/teachers/page.tsx
  - src/app/admin/(panel)/faq/page.tsx
  - src/lib/admin-api.ts
- Read only to trace contracts (not audited; another unit owns them): src/components/admin/{useCollection,useEditorModal,useUnsavedGuard,useUploadTracker,reorder,validate,lang,labels,errors,ListStatus,ImageField,AdminModal}.ts(x), Toast.tsx (session-expired part), LangTabs.tsx (panel `hidden`), AdminSidebar.tsx (Link usage); src/lib/db/{admin-crud,schema,rows}.ts; src/app/api/admin/data/** , stats, upload (field names / limits); src/lib/utils.ts (formatDate); migrations/0001_init.sql (NOT NULL columns); src/lib/db/queries.ts (public sort order); audit/findings/V2-C.md.

## Assumptions
- The school has several admins, and admins use both desktop and phone browsers. Admin pages are reached through the sidebar `next/link`, so Back is a client-side (same-document) navigation.
- Volumes: more than 100 admission applications per season and more than 100 news items within a year or two are realistic. Teachers and FAQ stay well below 1000 rows.
- Server semantics are taken from V2-C. To avoid duplicates, these points are not repeated here: concurrent edits and stale R2 keys (V2C-01), the cursor skipping rows with the same timestamp and the 1000-row cap (V2C-06), reorder sending N PATCHes (V2C-09), and weak server validation (V2C-04). The findings below are client-side additions only.
- Notes for the components/admin unit (outside this scope, so not filed as findings): in `useCollection.ts:64-88,111-138`, `load` and `loadMore` share one `seq` counter. Each one silently discards the other's response if they overlap: a background refresh after "mark read" is dropped, or the requested "Ko'proq yuklash" page is dropped. A superseded `load(true)` also never resets `loading`. Teacher achievement rows are keyed by array index (`teachers/page.tsx:461`), so removing a row moves focus to the wrong row. The values are not affected.

## Unread files
- none

## Checked — no issue found
- Stale-response protection: the dashboard (`page.tsx:48-75`) and useCollection use request sequence counters. The cleanup bumps the counter and removes the `visibilitychange` and collection listeners, so a response never sets state after unmount or overwrites a newer one. ImageField aborts the XHR on unmount and deletes an upload that finishes after the modal has closed.
- Double submit: Save is `disabled` while submitting or uploading. This also blocks implicit Enter submission, because the default button is disabled. React flushes discrete events synchronously, so a second click hits a disabled button.
- Per-language data: all four languages live in one form state. `LangPanel` only sets `hidden`, so panels stay mounted. `validateFields` switches to the tab that has the error. Switching tabs loses no data.
- The full form is sent on PATCH (news, teachers, faq). The server does a partial update, so no field is lost on save (the concurrency risk is V2C-01).
- Contract: the field names, enums (labels.ts vs schema.ts), int and bool types (`parseIntField`, booleans), the bulk PATCH limit (client chunk 500 = server max 500) and the response shapes (`{items,hasMore}`, `{id}`, `{error}`, the stats `Counts` keys, upload `{url,fileId,name}`) all match the server. `applications.phone` is NOT NULL, so `a.phone.replace` is safe.
- 401 handling: `apiFetch` and `uploadImage` dispatch the session-expired event. The persistent toast opens `/admin/login` in a new tab, the modal and form stay intact, and `toastError` does not show the error twice.
- Unsaved uploads: they are tracked and deleted on cancel, close, unmount or pagehide, and committed on save. The server refuses to delete a key that is still referenced, so an "error but actually saved" response does not lose the image.
- Every delete (applications, messages, news, teachers, faq) asks for confirmation. Bulk "mark loaded as read" is labelled "Yuklanganlarni" (loaded ones only), which matches its behaviour.
- Displayed dates (createdAt, publishedAt) use `formatDate`, which uses Asia/Tashkent. The admin news list shows publishedAt, or createdAt marked "yaratilgan" (created).
- Reorder: the update is applied optimistically and reloaded on error. Arrows are disabled while a filter is active or a move is in progress. Moves are computed on the full, unfiltered list.
- Performance at the expected sizes (at most 1000 rows): filtering is O(n) per keystroke, and `items.indexOf` inside the teachers and faq row map is O(n²) but tiny. No object URLs, intervals or leaking listeners. The progress timeout is guarded.
- Upload size: the client limit (10 MB after downscale) matches the server cap (10 MB + 64 KB of multipart overhead). Non-image files are rejected on the client before upload.

## Findings

[V4aC-01] Search, status filters and counters on the applications, messages and news pages only look at rows already loaded (100 per page)
- Severity: Medium
- Confidence: High
- Location: src/app/admin/(panel)/applications/page.tsx:27-48, 85-89, 142; src/app/admin/(panel)/messages/page.tsx:25-45, 83-87, 140; src/app/admin/(panel)/news/page.tsx:84-110, 269
- Evidence:
  ```tsx
  useCollection<Application>('applications', { orderBy: 'createdAt', direction: 'desc', pageSize: 100, paginate: true });
  const filtered = items.filter((a) => { if (filter === 'unread' && a.read) return false;
    if (filter !== 'all' && filter !== 'unread' && a.status !== filter) return false;
    if (q && ![a.studentName, a.phone, a.grade, a.message].some(...)) return false; ... });
  const unread = items.filter((a) => !a.read).length;   // "Ko'rilmagan (N)" counts loaded rows only
  noMatchText="Mos ariza topilmadi"
  ```
- Impact: Once there are more than 100 applications (one admission season is enough), a parent calls and the admin searches by phone or name. If that application is older than the newest 100, the page says "Mos ariza topilmadi" (no matching application) even though it exists. The same happens with the status filters ("Qabul qilindi" lists only accepted applications among the newest 100), the "Ko'rilmagan (N)" counter (which then differs from the server count on the dashboard), the messages search and "O'qilmagan" filter, and the news search with its category and status filters ("Filterga mos yangilik topilmadi"). Nothing tells the admin to press "Ko'proq yuklash" first. Applicants can be missed, or their applications handled twice.
- Fix: Move the filters to the server. `status`/`read` (applications), `read` (messages) and `status`/`category` (news) are already `filterable`: pass them as `where` to useCollection, which re-queries when `where` changes. For search, add a server `q` parameter (bound `LIKE ? ESCAPE '\'` over the listed text columns), debounced to about 300 ms. Take the counters from `/api/admin/stats`. Until then, when `hasMore` is true, show "Faqat yuklangan N ta ichidan qidirildi" (only the N loaded rows were searched) next to the no-match text.
- Effort: M

[V4aC-02] Browser Back (mouse back button, Android back, iOS swipe) while an editor modal is open silently discards the unsaved form
- Severity: Medium
- Confidence: High
- Location: src/app/admin/(panel)/news/page.tsx:91, 342-347; src/app/admin/(panel)/teachers/page.tsx:77, 362-367; src/app/admin/(panel)/faq/page.tsx:53, 262-267; guard: src/components/admin/useUnsavedGuard.ts:5-14, src/components/admin/useEditorModal.ts:40-41
- Evidence:
  ```ts
  // useUnsavedGuard — the only unsaved-changes protection the pages get
  window.addEventListener('beforeunload', handler);
  ```
  `grep -rn "popstate\|history\." src` finds nothing (only an i18n key in about/page.tsx). AdminSidebar uses `next/link`.
- Impact: Admin pages are opened with client-side navigation, so Back is a same-document history navigation that the Next.js App Router handles, and `beforeunload` does not fire. An admin types a news article in four languages, or a teacher card with achievements, then presses Back. On Android that is the normal way to "close a dialog". The previous admin page opens with no prompt. The editor page unmounts, the form is lost, and the uploaded image is deleted by the tracker's unmount cleanup. The confirm dialog only covers Esc, ×, backdrop click and "Bekor qilish", and `beforeunload` only covers reload and tab close.
- Fix: While `modal.open`, push a history entry (`history.pushState({ adminModal: true }, '')`) and listen for `popstate`. If the form is dirty, show the existing confirm dialog and push the entry again when the user cancels; otherwise close the modal. Remove the entry (`history.back()`) on a normal close. Optionally autosave the draft to `sessionStorage` (key collection+id) and offer to restore it.
- Effort: M

[V4aC-03] No request timeout: a stalled save keeps the modal locked, and a stalled list load spins forever
- Severity: Low
- Confidence: Medium
- Location: src/lib/admin-api.ts:49-57; src/components/admin/useEditorModal.ts:63-65; src/app/admin/(panel)/news/page.tsx:153-182; teachers/page.tsx:169-195; faq/page.tsx:106-126
- Evidence:
  ```ts
  const res = await fetch(url, { ...init, credentials: 'same-origin', headers: ... });  // no signal, no timeout
  // useEditorModal.requestClose:
  if (submittingRef.current) return;   // Esc, ×, backdrop and "Bekor qilish" are all ignored while saving
  ```
- Impact: On a weak mobile connection a POST or PATCH can hang for minutes, because browsers set no fetch timeout. During that time Save shows "Saqlanmoqda..." and the modal cannot be closed. The only way out is to reload the page, which drops the form after the beforeunload prompt. If the request did reach the server, the admin cannot tell, and may create a duplicate by typing it again. A list load that hangs shows "Yuklanmoqda..." with no retry button.
- Fix: In `apiFetch`, combine the caller's signal with `AbortSignal.timeout(20_000)` (`AbortSignal.any`). Map the timeout to `ApiError("Server javob bermadi — qayta urinib ko'ring", 0)`. The form stays open with its data. After a timed-out POST, refresh the list and warn that the record may already have been saved.
- Effort: S

[V4aC-04] A 404 from PATCH or DELETE (row already deleted elsewhere) leaves the stale row in the list
- Severity: Low
- Confidence: High
- Location: src/lib/admin-api.ts:108-124; callers applications/page.tsx:50-56, 69-83; messages/page.tsx:48-54, 67-81; news/page.tsx:185-199; teachers/page.tsx:198-212; faq/page.tsx:129-143
- Evidence:
  ```ts
  await apiFetch(`/api/admin/data/${name}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  notifyCollection(name);   // skipped when apiFetch throws (server answers 404 "Not found")
  ```
- Impact: Two admins work on the same inbox. A deletes an application, and B's list still shows it. When B changes its status or deletes it, the server returns 404 and B sees "Xatolik: Not found". The row stays on screen, and every retry gives the same error until a tab switch or reload. Saving the edit modal of an item deleted elsewhere fails with the same English message, with no hint that the item is gone.
- Fix: In `updateDocument` and `deleteDocument`, catch `ApiError` with status 404 and call `notifyCollection(name)`. For DELETE, treat 404 as success ("allaqachon o'chirilgan", already deleted). For PATCH, show "Yozuv boshqa joyda o'chirilgan" (the record was deleted elsewhere).
- Effort: S

[V4aC-05] Reorder: after the first failed PATCH, the UI refreshes and re-enables the arrows while the other PATCHes are still being sent
- Severity: Low
- Confidence: High
- Location: src/lib/admin-api.ts:146-163; src/components/admin/reorder.ts:27-36; src/app/admin/(panel)/teachers/page.tsx:214-219; faq/page.tsx:145-150
- Evidence:
  ```ts
  const worker = async () => { while (next < updates.length) { const u = updates[next++];
      await updateDocument(name, u.id, u.data, { silent: true }); } };
  try { await Promise.all(Array.from({ length: Math.min(concurrency, updates.length) }, worker)); }
  finally { notifyCollection(name); }
  ```
- Impact: When one request fails (a brief 5xx or a network blip), `Promise.all` rejects at once, but the other five workers keep sending the queued `order` PATCHes. `notifyCollection` and moveItem's `reload()` run immediately, so the list is fetched while writes are still landing. It then shows an order that is no longer what the DB holds, and the late silent PATCHes never trigger another refresh. `setReordering(false)` re-enables the arrows. The next move renumbers from the stale list and skips rows whose displayed `order` already "matches", so duplicate or mixed `order` values reach the public /teachers and /faq pages. This is the client-side complement of V2C-09.
- Fix: Stop the queue on the first error (a shared `failed` flag checked in the loop). Use `Promise.allSettled`, so the refresh runs only after every in-flight request has settled. Better: use the single atomic bulk-order endpoint proposed in V2C-09.
- Effort: S

[V4aC-06] Status and read changes have no pending or optimistic state: the status select jumps back to the old value until a full-list refetch finishes
- Severity: Low
- Confidence: High
- Location: src/app/admin/(panel)/applications/page.tsx:50-56, 174-178, 189-199; messages/page.tsx:48-54, 163-179; src/lib/admin-api.ts:108-119
- Evidence:
  ```tsx
  <select value={a.status} onChange={(e) => update(a.id, { status: e.target.value, read: true })}>
  // update -> PATCH -> notifyCollection -> useCollection.load(false): GET limit = max(100, loaded count)
  ```
- Impact: The select is controlled by `a.status`, so React restores the old option right after the change. The new status appears only after the PATCH and a GET of every loaded row (up to 1000 rows, with full message bodies) have finished. On a slow connection the change seems not to take, so the admin selects again or moves on. If the refetch fails, the UI keeps the old status (with only a generic "Yangilashda xatolik" banner) although the server saved the new one. The controls are not disabled during the request, so repeated clicks send duplicate PATCHes and refetches.
- Fix: Apply the change locally with `list.mutate` (optimistic), disable the row's controls while the request is pending, and roll back on error. Refresh only the changed row, or use `{ silent: true }` plus the local update.
- Effort: S

[V4aC-07] The news publish date is read and written in the device's time zone, while every displayed date uses Asia/Tashkent
- Severity: Low
- Confidence: High
- Location: src/app/admin/(panel)/news/page.tsx:63-81, 155-159; src/lib/utils.ts:86-92
- Evidence:
  ```ts
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;   // device-local date
  const d = new Date(`${date}T12:00:00`);                                       // device-local noon
  // formatDate: new Intl.DateTimeFormat(..., { timeZone: 'Asia/Tashkent' })
  ```
- Impact: This is only correct when the admin's OS time zone is UTC+5. Take a device set to UTC (common on misconfigured PCs or VMs) and an article published between 00:00 and 05:00 Tashkent time. The date input shows the previous day, while the admin list and the public site show the correct Tashkent date. The "today" check (line 78) also uses the device's day. On devices at UTC−7 or further west, local noon is already the next day in Tashkent, so every chosen date appears one day later on the site.
- Fix: Use the fixed Tashkent offset (Uzbekistan has no DST). `toDateInput`: `new Date(Date.parse(iso) + 5 * 3600e3).toISOString().slice(0, 10)`. `fromDateInput`: `new Date(`${date}T12:00:00+05:00`).toISOString()`. Compute "today" the same way.
- Effort: S

[V4aC-08] Saving a teacher can throw after `setSubmitting(true)`, outside try/catch, and lock the modal; achievement years are not validated
- Severity: Low
- Confidence: Medium
- Location: src/app/admin/(panel)/teachers/page.tsx:117, 169-181, 482-493
- Evidence:
  ```ts
  achievements: Array.isArray(t.achievements) ? t.achievements.map((a) => ({ ...a })) : [],  // shape not normalised
  modal.setSubmitting(true);
  const data = { ..., achievements: form.achievements.filter((a) => a.title.trim()) ... };      // outside try
  ```
- Impact: The API accepts any JSON for `achievements` (V2C-03). If a stored achievement has no string `title` (older data or a direct API write), `a.title.trim()` throws a TypeError in the submit handler. `submitting` then stays true, Save shows "Saqlanmoqda..." forever and `requestClose` ignores every close attempt, so that teacher cannot be edited from the UI at all. Separately, the form has `noValidate`, so `min={1990} max={2100}` on the year input is ignored. A typo such as "202" or "20244" is saved and shown on the public card.
- Fix: Normalise each achievement in `openEdit`: `{ type: String(a?.type ?? 'other'), title: String(a?.title ?? ''), year: Number.isInteger(a?.year) ? a.year : null }`. Build `data` before `setSubmitting(true)` or inside the `try`. Add a `validateFields` check that years are in 1990–2100.
- Effort: S

[V4aC-09] Long article text is silently cut at 50,000 characters while the UI reports success
- Severity: Low
- Confidence: High
- Location: src/app/admin/(panel)/news/page.tsx:431-440, 160-176 (also faq/page.tsx:322-330); server src/lib/db/rows.ts:34
- Evidence:
  ```tsx
  <textarea id={`news-content-${l}`} ... value={form.contents[l]} />   // no maxLength, no counter
  // rows.ts: return value == null ? '' : String(value).slice(0, 50_000);
  ```
- Impact: V2C-04 treats the truncation as reachable only by a direct API call, but the news content and FAQ answer textareas accept any length. If an admin pastes a long document (a regulation, an exam timetable), the UI says "Yangilik yangilandi" (news updated), but the end of the text is missing from the DB and the public page. Nobody notices until a reader does.
- Fix: Add `maxLength={50000}` and a character counter to the long text fields. The server should reject the request with 400 instead of slicing (V2C-04).
- Effort: S

[V4aC-10] apiFetch error handling: a non-JSON 2xx becomes `{}` and fails later; network and server errors are shown raw
- Severity: Low
- Confidence: High
- Location: src/lib/admin-api.ts:58-61, 90-93; consumer src/components/admin/useCollection.ts:74-77
- Evidence:
  ```ts
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(data.error || `HTTP ${res.status}`, res.status);
  return data as T;           // 200 + HTML -> {} -> getPage returns items: undefined
  ```
- Impact: A 2xx response that is not JSON (a captive portal, a proxy page, a misrouted request) resolves as `{}`. `getPage` returns `items: undefined`, and the list shows "Ma'lumotlarni yuklab bo'lmadi: Cannot read properties of undefined (reading 'length')". Offline, the admin sees "Xatolik: Failed to fetch". Server messages are shown as-is in English ("Not found", "Forbidden", "Invalid value for experience", "Server error"). None of these tells the admin what to do, for example "check your internet connection".
- Fix: Treat a JSON parse failure on a 2xx as an error (`ApiError("Serverdan noto'g'ri javob", res.status)`). In `getPage`, check `Array.isArray(res.items)`. Map a `TypeError` from `fetch` to "Internet aloqasi yo'q" (no internet connection). Map 403, 404, 409, 413, 429 and 5xx to Uzbek messages on the client.
- Effort: S

[V4aC-11] Client-side downscaling may lose the EXIF orientation of phone photos
- Severity: Low
- Confidence: Low
- Location: src/lib/admin-api.ts:198-217
- Evidence:
  ```ts
  const bitmap = await createImageBitmap(file);              // no { imageOrientation: 'from-image' }
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h);    // re-encoded to WebP, EXIF dropped
  ```
- Impact: Photos of 800 KB or more are re-encoded to WebP without EXIF. If a browser's `createImageBitmap` does not apply the EXIF Orientation tag by default (older engines did not, and the spec default changed only recently), a portrait phone photo of a teacher or an event is uploaded rotated 90° and shows sideways on the public site. To confirm, upload a JPEG with Orientation=6, larger than 800 KB, from the browsers the admins use.
- Fix: Call `createImageBitmap(file, { imageOrientation: 'from-image' })`. If that option throws, keep the original file.
- Effort: S
