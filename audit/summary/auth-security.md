# Domain summary — AUTH & SECURITY (stage 1 of 2)

- Snapshot: git HEAD `d48e458`. Severity definitions: audit/BRIEF.md.
- Findings files read in full: audit/findings/V1-S.md (6), V1-C.md (15), H1.md (6), V2-S.md (6), V4-S.md (2).
- Verification applied: audit/verification/01.md (VER-01, all Critical/High) and 02.md (VER-02, selected Mediums).
- Findings read: **35**. Original severities: Critical 0, High 1, Medium 9, Low 25.
- After de-duplication within this domain: **32**. 3 merges:
  - V1C-04 merged into V1C-02 (VER-02 folded it in).
  - V1C-13 merged into V1S-05 (same cache-key query-string root cause; V1C-13 itself points to V1S-05).
  - V1S-03 merged into V1C-06 (same root cause: the webhook returns 503 for every error; V1C-06 (c) points to V1S-03).
- **Final severity counts (after verification + de-dup): Critical 0, High 2, Medium 7, Low 23.**
- Severity changes:
  - V1S-01 raised from Medium to High (VER-02).
  - V1C-01 kept at High (VER-01; its impact is wider than claimed).
  - All other verified items kept their severity.
- Verdicts:
  - 7 canonical findings verified, all CONFIRMED: V1C-01, V1S-01, V1S-02, H1-01, H1-03, V2S-01, V1C-02 (+V1C-04).
  - REFUTED: 0. NEEDS-RUNTIME verdicts in this domain: 0.
  - Unverified: the 2 Mediums V1C-03 and H1-02, and all Lows.
- Release gates from verification:
  - V1S-01 blocks release for its S-sized parts.
  - V1C-01 is not a hard blocker, but it must ship by the 2nd production deploy. Until then, bump `cache_version` after every deploy.

## 1. Critical / High (final)

| Canonical ID | Title | Final severity | Verdict | Location | Fix (≤2 lines) | Effort | Merged duplicates |
|---|---|---|---|---|---|---|---|
| V1S-01 | Phishable Telegram login. An anonymous user gets the deep link **and** the code and relays them to an admin ("press 47"). The prompt has 3 buttons, so a blind tap succeeds 1 time in 3. A fresh login counts as "recent verification", so the attacker can add a backdoor admin at once. No admin is notified. | **High** (raised from Medium, VER-02) | CONFIRMED | `src/lib/auth/approval.ts:17-18,169-195`; `src/app/api/admin/login/route.ts:31-34`; `src/lib/telegram/updates.ts:92-111`; `src/lib/auth/session.ts:68-69` | **Release-blocking S parts:** (1) a prompt warning: "nobody will ask you for this number; continue only if YOU just pressed login on &lt;host&gt;"; (2) insert sessions with `verifiedAt=''`, so add/delete admin needs a separate reauth; (3) a bot notice to all admins on every login and admin add. Later: per-admin cooldown after a denial; more buttons. | M (blocking parts S) | none (overlaps H1-03, V2S-01; canonical for the phishing path per VER-02) |
| V1C-01 | The edge-cache key has no deploy/build id. After **every** deploy, even a rebuild of unchanged source, cached HTML/RSC point at JS/CSS chunks that no longer exist for up to 30 min: no hydration, unstyled pages, forms and Turnstile dead. | **High** | CONFIRMED (impact wider than claimed) | `worker.ts:29,140-146,163-170`; `package.json:16` | Add a `version_metadata` binding and key the cache as `/__cache/${CF_VERSION_METADATA.id}/v${version}/…` (also covers rollbacks). Interim workaround: bump `cache_version` after each deploy. | S | V3C-02 (cross-domain, per VER-01) |

## 2. Medium (final)

| Canonical ID | Title | Final severity | Verdict | Location | Fix (≤2 lines) | Effort | Merged duplicates |
|---|---|---|---|---|---|---|---|
| V1S-02 | A stolen session can push reauth prompts again and again (MFA fatigue; a blind tap succeeds 1 time in 3). "Bu men emas" does not end the session that asked. `revokeAllSessions` has no caller. | Medium | CONFIRMED | `src/app/api/admin/reauth/route.ts:11-34`; `src/lib/telegram/updates.ts:163-180`; `src/lib/auth/session.ts:146-158` | When a reauth gets "x" **or a wrong number**, delete the requesting session (ideally all of that admin's sessions). Add a per-admin cooldown and a daily cap, and expose a "log out other devices" button. | S | none (H1-02 = runbook/containment side) |
| H1-01 | The bot token is the only root of trust for the webhook: the secret is HMAC(token, fixed label). Whoever holds the token can forge `/start` + callback updates with an admin's `from.id` and get a session without any admin action. | Medium | CONFIRMED | `src/lib/telegram/bot.ts:44-61`; `src/app/api/telegram/webhook/route.ts:10-12`; `src/lib/telegram/updates.ts:40-43,140` | Add a zone WAF rule: webhook only from Telegram ranges 149.154.160.0/20 and 91.108.4.0/22. Move BotFather ownership to a school account with 2FA. A separate webhook secret helps less than claimed (VER-02). | S | none |
| H1-03 | Flat admin model: any admin or freshly approved session can delete every other admin, and nobody is notified. Reauth is a blanket 15-min window: the prompt names no action or target, and `withReauth` replays any action that got a 403. | Medium (borderline Low per VER-02) | CONFIRMED | `src/app/api/admin/users/[id]/route.ts:25-38`; `src/lib/auth/approval.ts:181-184`; `src/app/admin/(panel)/users/page.tsx:69-79` | Bind reauth to the action, naming the target in the prompt and consuming it once. Notify all admins on login, add and delete (needed by V1S-01 anyway). Owner role optional. | M | none |
| V2S-01 | PII export (≤1000 rows per call) and deletion, public contact settings and content deletion need only a session: no step-up, no audit trail. | Medium | CONFIRMED | `src/app/api/admin/data/[collection]/route.ts:18-41`; `src/lib/db/admin-crud.ts:65,264-274`; `src/app/api/admin/settings/route.ts:65-112` | Add an `audit_log` table written by CRUD, settings, users and upload DELETE. Require `isRecentLogin` for settings PUT and for PII deletes. Cap PII page size. | M | none (canonical for audit trail per VER-02) |
| V1C-02 | A transient D1 error makes `safe()` render an empty page with status 200, and the worker caches it for 30 min. During a D1 outage the edge cache is bypassed instead of serving stale copies, and every request retries the failing `cache_version` read. | Medium | CONFIRMED | `src/lib/utils.ts:139-146`; `worker.ts:76-87,140-141,163-170` | S: in `cacheVersion()`, return the last memo on error with a short back-off (stale-if-error). Then skip `cache.put` (or use a short TTL) for degraded renders, or rethrow from `safe()` so the response is not a 200. | M (stale-if-error S) | V1C-04; L1-01 (cross-domain, per VER-02) |
| V1C-03 | The client compares the server's absolute `expiresAt` with the device clock. A clock ≥5 min fast makes every login/reauth "expired", and the client also deletes the request on the server. | Medium | – (not selected by VER-02: "affects only a misconfigured device") | `src/components/admin/TelegramApproval.tsx:61-71,106-115` | Return `ttlMs` from login and reauth, and use a `performance.now()` deadline. Treat the server's `'expired'` poll status as the authority. Fix together with H1-05. | S | none |
| H1-02 | No containment or recovery path. There is no "log out everywhere" (`revokeAllSessions` is unused), no way to replace an admin's Telegram ID, no removal script, and no incident or token-rotation runbook. | Medium | – (VER-02: "operational side of V1S-02 and H1-03") | `src/lib/auth/session.ts:146-158`; `src/app/api/admin/users/[id]/route.ts:9-29`; `scripts/create-admin.mjs:42-47`; `README.md:73-104` | Add a revoke-sessions endpoint (own sessions, or another admin's with reauth), an admin-remove script, and a README incident section (lost/hijacked Telegram, token rotation order). Require Telegram 2FA for admins. | M | none (code part overlaps V1S-02, which is canonical for it) |

## 3. Low (final)

| ID | Title | Location | Fix (1 line) | Effort |
|---|---|---|---|---|
| V1S-04 | The worker does not strip `X-Forwarded-Host`, so a next-intl hreflang `Link` header pointing at an attacker host can be edge-cached (SEO hijack) | `worker.ts:128-134,143-170` | Delete `x-forwarded-host`/`forwarded` on every request; strip `Link` before `cache.put` or set `alternateLinks:false` | S |
| V1S-05 (+V1C-13) | The raw query string is part of the cache key: random params bypass the cache and fill it with junk keys, and `fbclid`/`utm_*` links always miss | `worker.ts:94-101,143-146` | Per-route query allow-list, sorted (pages: `_rsc` only; news: `before`,`limit`; search: `locale`) | S |
| V1S-06 | The rate limiter is per PoP. It falls back silently to a per-isolate map that resets after 5000 keys, and poll/cancel are not throttled | `src/lib/rate-limit.ts:15-44`; `src/app/api/admin/login/poll/route.ts:6-12` | Log when the binding is absent; evict oldest keys instead of clearing; fail closed for login/reauth; add a loose poll limiter | S |
| V1C-05 | An approved login is consumed before the session is created; a failure or aborted poll then shows "expired" after a real approval | `src/lib/auth/approval.ts:223-235` | Put the claim, session insert and lastLoginAt in one `db.batch`; return a distinct `'consumed'` status | M |
| V1C-06 (+V1S-03) | The webhook returns 503 for any error, including permanent Telegram 4xx, and has no `update_id` dedupe. The bot replies to every private message, which allows retry loops and backlog. Prompts can be duplicated and the not_admin reply lost | `src/app/api/telegram/webhook/route.ts:21-27`; `src/lib/telegram/updates.ts:36-65,167-198`; `src/lib/telegram/bot.ts:17-28` | Return 200 on permanent Telegram errors; dedupe `update_id`; ignore/throttle non-`/start` text; keep the reauth row on send timeout | M |
| V1C-07 | The poll loop swallows all errors; a persistent 4xx/5xx or a blocked cookie ends in a misleading "time ran out" | `src/components/admin/TelegramApproval.tsx:54-59,116-123`; `src/lib/auth/approval.ts:200-210` | Fail after N errors or on any 4xx; add a `'no_cookie'` status with its own text | S |
| V1C-08 | `AbortSignal.timeout` breaks login on iOS ≤15 / old Safari, and Cancel can hang | `src/components/admin/TelegramApproval.tsx:33,50,146-153` | Add a `timeoutSignal()` fallback; wrap `cancelRemote` in try/catch | S |
| V1C-09 | Closing the tab does not cancel the server request, although the README says it does | `src/components/admin/TelegramApproval.tsx:133-144`; `README.md:98-99` | Add a `pagehide` listener that calls `cancelRemote` (keepalive), or fix the README | S |
| V1C-10 | Desktop login needs the Telegram Desktop app; the deep link is the only hand-off | `src/components/admin/TelegramApproval.tsx:196-216` | Add a QR code and a copyable `/start <id>` | S |
| V1C-11 | A failed logout is silent and sends the admin back into the panel (shared-PC risk) | `src/contexts/AuthContext.tsx:34-41`; `src/app/api/admin/logout/route.ts:5-9` | Check `res.ok`, add a timeout and an error toast; always clear the cookie | S |
| V1C-12 | The return path is lost on session expiry (the guard redirects without `?next=`) | `src/app/admin/(panel)/layout.tsx:13-14` | Pass `next` via a middleware header or the client 401 handler | S |
| V1C-14 | The cache key ignores the User-Agent class, so link-preview bots may get browser-streamed metadata (OG tags in the body) | `worker.ts:33-38,143-146` | Add a bot bucket to the key, or set `htmlLimitedBots: /.*/` | S |
| V1C-15 | `create-admin.mjs` leaves a temp SQL file (Telegram ID + name) behind when wrangler fails | `scripts/create-admin.mjs:53-73` | Set `process.exitCode` and return, instead of `process.exit()` inside the try | S |
| H1-04 | Admins are added by a typed Telegram ID with no invitee confirmation; a typo makes a stranger a dormant full admin | `src/app/api/admin/users/route.ts:23-45`; `src/lib/telegram/updates.ts:58-65` | Use a one-time invite deep link (`start=inv_<token>`) that binds `from.id` | M |
| H1-05 | The session cookie uses an absolute `Expires` (device clock); the login cookie uses relative `maxAge` | `src/lib/auth/session.ts:40-48,79,127` | Set `maxAge` from the remaining time; fix together with V1C-03 | S |
| H1-06 | The auth test suite does not pin route guards on data/settings/stats/upload, idle/absolute expiry, revocation on admin delete, or the edge-cache exclusion | `scripts/test-auth.cjs:350-439`; `worker.ts:94-101` | Add a route-inventory 401/403 test, expiry tests, a delete-revokes-sessions test and `isCacheable` tests | M |
| V2S-02 | The media reference check ignores URL columns; clearing the key leaves a dangling URL; check-then-delete is not atomic | `src/lib/db/admin-crud.ts:81-101,134-147,223`; `src/app/api/admin/upload/route.ts:71-80` | Accept a `/media` URL only if it equals `mediaUrl(file column)`; clear the URL with the key; add a pending-uploads table | S |
| V2S-03 | Image URL columns and social links accept any https host (tracking pixels, look-alike "official" links) | `src/lib/db/admin-crud.ts:97-101`; `src/app/api/admin/settings/route.ts:37-53` | Restrict to `/media/<key>` or a host allow-list; pin the hosts for each social key | S |
| V2S-04 | Uploaded images are stored and served byte-for-byte, so EXIF/GPS can be published | `src/app/api/admin/upload/route.ts:51-62` | Strip JPEG/PNG/WebP metadata server-side before `MEDIA.put` | M |
| V2S-05 | `teachers.achievements` accepts any JSON shape; a bad value crashes the public /teachers page, and values over 50k chars are truncated into invalid JSON | `src/lib/db/schema.ts:71`; `src/lib/db/rows.ts:41-46`; `src/components/teachers/TeacherCard.tsx:13,51-53` | Validate the array/object shape in `pickColumns`; return 400 instead of slicing | S |
| V2S-06 | Any admin can rename any admin without reauth; bidi/zero-width names are allowed; leading-zero Telegram IDs create ghost rows | `src/app/api/admin/users/[id]/route.ts:8-23`; `src/app/api/admin/users/route.ts:23-30` | Allow renaming self only (or require reauth); strip `\p{Cc}\p{Cf}`; validate IDs as `^[1-9]\d{0,15}$` | S |
| V4S-01 | Orphan-upload cleanup (unmount/pagehide) can delete the image of a save that is still in flight | `src/components/admin/useUploadTracker.ts:43-53`; `src/components/admin/useEditorModal.ts:56-82` | Defer `discardAll` until the save promise settles; combine with V2S-02 | S |
| V4S-02 | Required-field and range rules exist only in the UI; a non-string achievement title hangs the teacher editor | `src/app/admin/(panel)/{news,teachers,olympiad,faq,gallery}/page.tsx`; `src/lib/db/admin-crud.ts:109-149`; `src/lib/db/rows.ts:33-37` | Enforce `required`/`ranges` in `pickColumns`; build `data` inside the try | S |

## 4. Needs runtime / staging checks

No finding in this domain received a NEEDS-RUNTIME verdict. These checks would confirm items whose proof depends on platform behaviour. All run on staging or `wrangler dev`, never production.
- **V1C-01** (optional final proof, VER-01, about 5 min):
  1. Deploy build A to a staging domain and GET `/uz` twice; expect `X-Edge-Cache: HIT`.
  2. Redeploy the same commit (build B) and GET `/uz` again; expect a HIT with build A's HTML.
  3. Fetch the `webpack-*.js` and `/_next/static/css/*.css` URLs referenced by that HTML; expect 404.
- **V1S-04**: on a cache MISS, request `/uz` with `X-Forwarded-Host: evil.example`, then send a clean request. Compare the `Link` hreflang header.
- **V1C-06 / V1S-03**:
  - On a staging bot, block the bot and then send messages, or flood it. Check that the webhook returns 503 and that `pending_update_count` grows (`npm run bot:check`).
  - Check whether a send timeout produces duplicate prompts.
- **V1C-14**: on the deployed build, `curl` a news page with a browser UA, then with `facebookexternalhit/1.1`. Compare where `og:title` sits (head vs body) and which copy the cache serves.
- **V1C-03 / H1-05**: log in with the device clock set +5 min and +12 h. Expect "expired" at once (V1C-03), or no session cookie after approval (H1-05).
- **V1C-08**: log in and cancel a reauth on iOS ≤15 Safari.
- **V1C-10**: open the login deep link on a PC without Telegram Desktop.
- **V1S-06**: confirm that the deployed Worker actually has the `LOGIN_LIMITER`/`FORM_LIMITER` bindings. A missing binding falls back silently.
- **H1-02 (c)**: on a staging bot, check whether the webhook and its old secret stay registered after a BotFather `/revoke`, and check the rotation order end to end.
- **V4-S assumptions**:
  - The generated `public/sw.js` has no HTML/RSC runtime caching for `/admin`.
  - Admin pages are sent with `Cache-Control: no-store` (no bfcache restore of PII after logout).
- **V2-S assumptions**:
  - `NEXT_PUBLIC_MEDIA_URL` is empty in production.
  - The production `settings` row holds no legacy non-https/`javascript:` values. Check with a read-only D1 query.

## 5. Refuted / withdrawn

- No finding in this domain was refuted or withdrawn.
- Partial corrections from verification (the findings stay, with the wording or fix adjusted):
  - V1C-01: "every deploy that changes code" → **every** deploy. Chunk and CSS names change on each build, so CSS loss is always part of the impact (VER-01).
  - V1S-01: the prompt already says "Agar bu siz bo'lmasangiz — «Bu men emas»". What is missing is the "nobody will ask you for this number" warning. Fix 1 (more buttons or a typed code) removes only blind taps; a relayed code still works (VER-02).
  - V1S-02: the fix should also delete the requesting session on a wrong number, not only on "x" (VER-02).
  - H1-01: a separate `TELEGRAM_WEBHOOK_SECRET` helps less than claimed, because it would sit in the same secret store as the token. The WAF IP rule and BotFather ownership are the stronger controls (VER-02).
  - V1C-02: there is an S-effort alternative (rethrow from `safe()`, or a shorter HTML TTL) to the M "degraded flag" (VER-02).
  - H1-03: the owner role is optional for a school with 1–3 admins; action-bound reauth plus notifications give most of the value (VER-02).

## 6. Cross-domain duplicates suspected (for the final synthesizer)

- **V1C-01 = V3C-02.** VER-01: merge V3C-02 into V1C-01 and keep High. H7-03 lists the same case as a missing regression test.
- **V1C-02 = L1-01.** VER-02 names V1C-02 canonical.
- **V1C-04 (merged into V1C-02) ↔ H4-01.** VER-02 tracks the full-D1-outage severity under H4-01. Also related: H10-08 (silent swallow of the `cache_version` read) and H2-01 (forms during a D1 failure).
- **V1S-05 (+V1C-13) and V1S-06 ↔ H4-01 / H9-07 / V2C-12.** Quota exhaustion uses per-PoP login limits and cache-busting query strings on pages that read whole tables. VER-02 names H4-01 canonical for the quota/DoS cluster.
- **V1C-06 (+V1S-03) ↔ H10-02** (webhook failures invisible) and the H7 test-gap item for webhook 503/idempotency.
- **V1C-07 ↔ H2-10.** H10's header groups them as "silent login poll". H2-10 adds the missing "bot reached" state and the broken-webhook-after-token-rotation case.
- **V2S-01 ↔ H10-07** (security events not logged; VER-02 names V2S-01 canonical for the audit trail) and **H11-08** (PII deletion as the only data-subject process).
- **H1-03 and V1S-01 ↔ H10-07** (no login/admin-change notifications or logs). **H1-03 ↔ V2C-10** (accidental mutual-delete race).
- **H1-02 and H1-01 ↔ H11-03** (no runbooks: key rotation, incident response). **H1-02(c) ↔ H2-10** (401 on every update after a token rotation).
- **V2S-06 / H1-04 ↔ V2C-10** (leading-zero ghost admin rows, users integrity gaps).
- **V2S-02 / V4S-01 ↔ V2C-01, V4bC-03, H4-02** (R2 deletes and races). V4b-C states that V4bC-03 is a different trigger from V4S-01: related, not identical.
- **V2S-05 / V4S-02 ↔ H7-01** (no tests for admin-crud validation).
- **H1-06 ↔ H7-03** (partial overlap; VER-01 keeps H7-03 canonical for worker.ts tests). Also H7-01, H7-05, H7-06, and H7-04/H9-01 (the suite is not enforced before deploy).
- **V1C-11 ↔ V4bC-01** (logout vs the unsaved-changes prompt). Same area, probably a different root cause.

## 7. Checked — no issues (condensed from the five headers)

- **Login protocol:**
  - The request id is 128 random bits; the browser secret is 256 bits and only its sha256 is stored. Poll and cancel need both.
  - The approved row is consumed once, atomically (`DELETE … status='approved'` + `meta.changes`).
  - State transitions are guarded in SQL: a request binds only while pending; approve/deny need pending and not expired.
  - Reauth is bound to the session that opened it, and reauth rows cannot be claimed via `/start`.
- **Session:**
  - The token is 32 random bytes; the DB stores its sha256.
  - The cookie is `__Host-ax_session`, HttpOnly, Secure, SameSite=Lax.
  - 12 h idle and 7 d absolute expiry are enforced in D1.
  - Session fixation is handled.
  - Deleting an admin revokes their sessions (same batch plus FK cascade).
  - Expiry values agree between DB, code and README (only the 0001 comment is stale).
- **Authorization coverage:**
  - `requireAdmin` is the first statement in all 15 handlers that use it. Login, poll and logout are unauthenticated by design and same-origin checked.
  - The H1 route/page table found no route or page without its intended check.
  - There are no server actions and no CORS headers.
  - `(panel)` pages are client-only and load data only through `requireAdmin` APIs.
  - Bootstrap: there is no "first user becomes admin" path; the first admin is created only via `create-admin.mjs` with Cloudflare credentials.
- **CSRF and redirects:**
  - `isSameOrigin` covers every mutating method and rejects cross-site, same-site, missing and `null` origins.
  - The login cookie is SameSite=Strict.
  - `safeNext` blocks open redirects.
- **Webhook and bot:**
  - The webhook secret is compared in constant time; non-private chats are ignored.
  - Messages are sent without `parse_mode` (no injection).
  - The bot token is not in logs, the client bundle, tracked files or git history.
  - The scripts validate input and spawn no shell, so there is no SQL or command injection.
- **Edge cache and CSP:**
  - Only GET 200 responses on locale pages, `/api/public/*` and `/sitemap.xml` are stored, with `Set-Cookie` stripped.
  - No public render reads the session. `/admin` and `/api/admin` are never cached, including after path normalisation.
  - A fresh nonce is generated per request and swapped in on HIT; CSP uses `strict-dynamic`, `object-src 'none'` and `frame-ancestors 'none'`.
- **Data layer:**
  - All SQL identifiers come from a whitelist and are quoted with `ident()`; all values are bound.
  - Mass assignment is blocked (id and timestamps are immutable; PII rows allow only `read`/`status`).
  - Enums are enforced.
  - Public queries never touch messages, applications or admins, and drafts are filtered out.
- **XSS:**
  - Applicant and admin text is rendered as React text everywhere; there is no `dangerouslySetInnerHTML` on these paths.
  - `safeJsonLd` escapes JSON-LD.
  - Social links are forced to https.
  - `mailto:`/`tel:` links are built safely.
  - Image URL columns are validated.
- **Upload and media:**
  - Auth runs before the body is read, and size caps apply before `formData()`.
  - The file type is decided by magic bytes (no SVG/HTML).
  - Keys are server-generated (no traversal or overwrite).
  - The media route uses a strict key regex and sends `nosniff`.
- **PII hygiene:**
  - Admin GET responses carry `no-store`.
  - The service worker treats `/api/*` as NetworkOnly and does not precache admin chunks.
  - PII is not kept in localStorage or written to console logs.
  - Error bodies are generic.

## 8. Limitations / unread files

- Unread files: **none** in any of the five findings files (each declares its scope as read in full).
- `node_modules` was not installed for V1-S, V1-C, H1 or V4-S. Next.js, next-intl, OpenNext and next-pwa behaviour came from upstream knowledge, which lowers confidence on V1S-04, V1C-08 and V1C-14 and on the V4-S service-worker/bfcache assumptions.
- H1 did not run `npm run test:auth`. VER-01 reports the suite green (16/16).
- Telegram behaviour is undocumented in two places, so the related statements are hedged:
  - re-delivery and ordering of updates (V1S-03, V1C-06);
  - what happens to the webhook after a BotFather `/revoke` (H1-02).
- The Workers/D1 plan is unknown. README recommends Free. This affects the cost/DoS weight of V1S-05 and V1S-06, which is handled cross-domain under H4-01.
- Threat-model differences:
  - V1-S excluded a malicious admin; H1 included a rogue admin.
  - V2-S and V4-S treat admins as trusted and rate admin-only issues as Low or Medium.
  - Repository visibility is unknown; H1 assumes the attacker knows the source.
- V2-S assumes `NEXT_PUBLIC_MEDIA_URL` is empty in production. If it is ever pointed at a public R2 domain, the media-route protections no longer apply and need a re-review.
- Verification covered the High finding and 7 of the 9 original Mediums in this domain (V1C-04 was covered by being folded into V1C-02). V1C-03 and H1-02 and all Lows keep their original, unverified severity.
