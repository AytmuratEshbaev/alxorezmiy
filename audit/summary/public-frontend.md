# Domain summary — PUBLIC SITE, FORMS & FRONTEND (stage 1 of 2)

- Sources: audit/findings/V3-S.md (8), V3-C.md (17), L1.md (6), L2.md (7), L3.md (15), H8.md (14); verification: audit/verification/01.md (VER-01, all Critical/High), 02.md (VER-02, Medium escalation review). Severity definitions: audit/BRIEF.md. Snapshot HEAD `d48e458`.
- Findings read: **67** (as filed: Critical 0, High 0, Medium 15, Low 52).
- After within-domain de-duplication: **61** (6 merged: V3C-04, V3C-07, V3C-09, V3C-16, V3C-17, V3S-08).
- Final severity (after verification + de-dup): **Critical 0, High 2, Medium 12, Low 47**.
  - 1 of the 2 Highs (V3C-02) is a cross-domain duplicate of V1C-01 (canonical, other domain). Count it once in the final synthesis.
  - Conditional: V3S-01 is High on Workers Paid (VER-02 makes Paid a release requirement via H4-01); Medium if the site stays on Free. V3S-02 becomes High if siteverify rejects the malformed `remoteip`.
- Release-blocking per verification: V3S-01 (1-line fix, ship with the plan switch); V3S-02 (ship 1-line fix or test on staging). V3C-02/V1C-01 is "fix before release", and must ship no later than the 2nd production deploy (bump `cache_version` after each deploy until then).
- Verification inconsistencies to resolve in stage 2: VER-02 calls V3C-02 "Medium looks right" (not selected), while VER-01 formally merged it into V1C-01 at High. VER-01 governs here. VER-02 also calls H11-01 "High", but VER-01 set H11-01 to Medium.

## 1. Critical / High (final)

| Canonical ID | Title | Final sev. | Verdict | Location | Fix | Effort | Merged IDs |
|---|---|---|---|---|---|---|---|
| V3S-01 | Quadratic-time email regex runs on unbounded input before the length check (unauthenticated CPU DoS; 80k chars ≈ 11 s on V8) | High (Medium if Free plan) | CONFIRMED (VER-02, measured) | src/app/api/send-message/route.ts:44-46; client copy src/components/contact/ContactForm.tsx:22 | Check `email.length > 254` first, then the linear pattern `/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/` (verified linear). Add the V3S-03 body cap; optionally set `limits.cpu_ms`. | S | – |
| V3C-02 | Edge-cached HTML/RSC outlives a deploy: for up to 30 min pages reference deleted JS/CSS chunks (no hydration, forms stay disabled, unstyled pages). Hits EVERY deploy (chunk/CSS names change on every build). | High | CONFIRMED (as V1C-01, VER-01) | worker.ts:29, 140-146, 163-169; package.json:16; open-next.config.ts:5 | Add `version_metadata` binding and key `/__cache/${env.CF_VERSION_METADATA.id}/v${version}/…`. Interim only: bump `cache_version` after each deploy. | S | canonical = V1C-01 (other domain) |

## 2. Medium (final)

| Canonical ID | Title | Final sev. | Verdict | Location | Fix | Effort | Merged IDs |
|---|---|---|---|---|---|---|---|
| V3S-02 | IPv6 visitors: Turnstile `remoteip` is sent as a "/64" CIDR string, not an IP | Medium (High if siteverify rejects it) | NEEDS-RUNTIME (bug confirmed, VER-02) | src/lib/turnstile.ts:23; src/lib/rate-limit.ts:51-61; src/app/api/apply/route.ts:30,50; src/app/api/send-message/route.ts:31,50 | Pass raw `cf-connecting-ip` to `verifyTurnstile`; use `clientIp()` only for rate-limit keys. | S | V3C-04 |
| V3C-03 | Admin notifications use the Resend sandbox sender `onboarding@resend.dev` and fail silently (missing key/recipient: no log at all) | Medium | CONFIRMED (cluster, via H10-01 in VER-01) | wrangler.jsonc:61; src/lib/email.ts:15-18, 35-40 | Verify school domain in Resend, set `RESEND_FROM` to `noreply@alxorezmiy.uz`, drop sandbox fallback; `console.error` once per isolate when key/recipient missing; go-live test submission. Optional PII-free Telegram push. | S | V3S-08 (cross: H10-01, H11-04, H10-04) |
| L1-01 | Degraded (D1-failure) renders return HTTP 200 with empty states and are edge-cached for 30 min | Medium | CONFIRMED (as V1C-02, VER-02) | src/lib/utils.ts:139-146 (`safe()`), used by 9 public pages; worker.ts:164-169 | S option: rethrow from `safe()` on critical-query failure so error.tsx (non-200) is not cached, or shorten TTL for degraded renders; "degraded flag" approach is M. | S–M | canonical = V1C-02 (other domain) |
| V3C-01 | next-pwa `reloadOnOnline` default reloads every page on offline→online: typed admission/contact/admin input lost | Medium | – (VER-02 reviewed, not escalated) | next.config.mjs:10-17 | Add `reloadOnOnline: false` to `withPWAInit({...})`. | S | – |
| L2-01 | Image resizing disabled in production: every srcset width is the same full-size original; if the env var is missing at build, resizing silently turns ON and breaks images unless Transformations are enabled | Medium | – | src/lib/image-loader.ts:9-22; .env.production:12; next.config.mjs:62-68; NewsCard.tsx:36-42, GalleryGrid.tsx:166-171, TeacherCard.tsx:20-26 | Enable CF Image Transformations + `NEXT_PUBLIC_IMAGE_RESIZING=1`, or create small variants at upload; make loader opt-in (`=== '1'`). | S–M | V3C-17 |
| L3-01 | Dark theme: white/#efefef text on `var(--navy)` (#8fc1d6) is 1.7–1.95:1 (btn-secondary share/social buttons, skip link, icons) | Medium | – | src/styles/dark-theme.css:8, 195-199; src/styles/globals.css:245-251, 1912-1923, 1953-1957 | Introduce `--on-navy` token (white light / #0b1e27 dark) and use it instead of hard-coded #fff/#efefef. | S | – |
| L3-02 | Hover paints icon in background colour (carousel arrows light 1:1; mobile-nav close light and dark) | Medium | – | src/styles/globals.css:1853-1857; src/styles/responsive.css:80 | Hover colour `var(--on-amber)`. | S | – |
| L3-03 | Form inputs < 16px on mobile → iOS Safari zooms on focus (application/contact forms, search, admin) | Medium | – | src/styles/responsive.css:87; globals.css:2001, 2678; admin.css:394 | `font-size: max(16px, 1rem)` for input/select/textarea, `.form-control`, `.search-modal-input`. | S | – |
| L3-04 | Admin off-canvas sidebar stays focusable / read by screen readers when closed (≤992px) | Medium | – | src/styles/admin.css:78-85, 515-518; src/components/admin/AdminSidebar.tsx:130 | `visibility:hidden` with delayed transition when closed, or `inert`. | S | – |
| L3-05 | Admin `.main-content` flex item lacks `min-width:0`; 600px tables push page wider than phone | Medium | – (needs 375px browser check) | src/styles/admin.css:75, 143-147, 399-400 | `min-width: 0` on `.main-content` and `.content-area`. | S | – |
| L3-06 | Admin text/button colours fail 4.5:1 (badges 1.99–2.31, toasts, danger, Telegram button, primary 4.47) | Medium | – | src/styles/admin.css:19, 110, 202, 380, 382, 410-411, 429-431, 449, 481, 587 | Darken tokens (`--text-tertiary #64748B`, `--primary #4F46E5`, success/warning/danger text, TG button). | S | – |
| H8-01 | Conflicting hreflang: next-intl `Link` header says `kk` + x-default `/`, HTML says `kaa` + x-default `/uz` | Medium | – (observed in local runtime) | src/i18n/routing.ts:4-8; src/lib/seo.ts:63-70 | `defineRouting({ ..., alternateLinks: false })`. | S | – |

## 3. Low (final)

| ID | Title | Location | Fix (1 line) | Effort |
|---|---|---|---|---|
| V3S-03 | Public POST bodies parsed with no size cap, before honeypot and rate limit | src/app/api/apply/route.ts:22-33; send-message/route.ts:22-34; src/lib/http.ts:41-48 | Reject missing or >16 KB Content-Length with 413; require `application/json`. See ordering note below. | S |
| V3S-04 | Contact email accepts URL/display-name syntax; used verbatim in Reply-To and `mailto:` (mailto param injection) | src/app/api/send-message/route.ts:44, 71, 76 | Use the strict regex from V3S-01; `mailto:${encodeURIComponent(email)}`. | S |
| V3S-05 | Form fields not validated/normalised: `grade` free text, phone with zero digits passes, control/bidi chars reach email Subject (+V3C-07) | apply/route.ts:35-49, 70; send-message/route.ts:36-49, 70; ApplicationForm.tsx:10, 24 | Whitelist grade 5–11; require 9–12 digits and store `+998…`; strip control/bidi chars from single-line fields. | S |
| V3S-06 | No global ceiling on notification emails / D1 rows from public forms (spam, Resend quota exhaustion) | apply/route.ts:31, 55-88; send-message/route.ts:32, 55-89; wrangler.jsonc:41-57 | Hourly count threshold → digest; dedupe phone/email within 24 h; coarse global limiter key. | M |
| V3S-07 | Public API params not canonicalised: fractional `limit` → D1 500; junk params bust edge cache (+V3C-09) | src/app/api/public/news/route.ts:9, 18, 23-25; api/public/search/route.ts:10-11; worker.ts:144-146 | `Number.isInteger` guard on limit; cache key from whitelisted params; 400 on unknown locale. | S |
| V3C-05 | Server length limits not mirrored on client; 400 shown as generic "try later" (retries burn tokens and rate limit) | ApplicationForm.tsx:20-28, 55-57, 89-101; ContactForm.tsx:18-27, 55-57; apply/route.ts:47-49 | `maxLength` matching server (120/2000; 100/254/200/5000) + check in `validate()`. | S |
| V3C-06 | Rate limit counted before validation, per IP: school Wi-Fi/CGNAT gets 429 on busy days | apply/route.ts:30-33; send-message/route.ts:31-34; wrangler.jsonc:41-49 | Validate (and Turnstile) before `rateLimit`; raise apply limit (e.g. 20/60 s). | S |
| V3C-08 | "Load more" cursor built differently by page vs API; published rows with empty `publishedAt` break pagination | src/app/[locale]/news/page.tsx:34; src/lib/db/queries.ts:52-54, 62-64; api/public/news/route.ts:11-21 | One shared `newsCursor` helper; enforce published ⇒ `publishedAt <> ''` in admin-crud. | S |
| V3C-10 | `<time dateTime>` in UTC vs visible Tashkent date (off by one day 00:00–04:59) | src/lib/utils.ts:99-102; src/app/[locale]/news/[id]/page.tsx:147 | Format ISO date with `timeZone: 'Asia/Tashkent'`. | S |
| V3C-11 | No timeouts on Turnstile/Resend/client fetches; no idempotency key (hung spinner, duplicate applications) | turnstile.ts:26-29; email.ts:21-34; apply/route.ts:84-88; ApplicationForm.tsx:50-54; ContactForm.tsx:50-54 | `AbortSignal.timeout` (8 s server / 20 s client); client `submissionId` + `INSERT OR IGNORE`. | S |
| V3C-12 | Search indexes only 100 newest news; news crowds out teachers/FAQ; ArrowDown on empty sets index -1 | src/lib/db/queries.ts:156-158; src/components/ui/SearchModal.tsx:107-149, 167-170 | Per-type caps, raise/remove 100 limit, clamp `activeIdx` ≥ 0. | S |
| V3C-13 | Sitemap/robots: churning lastmod, untranslated locale URLs (near-duplicates), `/admin` and `/api/` crawlable | src/app/sitemap.ts:34, 46-61; src/app/robots.ts:7-11 | Fixed lastmod for static paths; emit only translated locales; `disallow: ['/admin', '/api/']`. | S |
| V3C-14 | No-JS / failed-bundle visitors see endless "Running security check…" with no alternative | ApplicationForm.tsx:167-183; ContactForm.tsx:165-180; Turnstile.tsx:137-142 | `<noscript>` with `forms.captcha_unavailable` text + school contacts. | S |
| V3C-15 | Honeypot rejections silent: autofill false positives drop real applications untraceably | apply/route.ts:27-28; send-message/route.ts:27-29; ApplicationForm.tsx:75-86 | `console.warn` on hit (no PII); non-autofillable field name. | S |
| L1-02 | Theme boot script leaves `data-theme` unset when localStorage throws (light flash for dark-OS users) | src/app/[locale]/layout.tsx:70 | Inner try/catch around `getItem`; always apply matchMedia result. | S |
| L1-03 | Contact map embed: generic city coordinates, apparently malformed place id, no sandbox | src/app/[locale]/contact/page.tsx:114-123 | Regenerate embed from real place; add `sandbox` + `strict-origin-when-cross-origin`. | S |
| L1-04 | Settings links rendered without scheme check on read path (defence in depth; write path validated) | src/components/layout/SocialLinks.tsx:25; contact/page.tsx:56, 65; queries.ts:129-139 | Require `^https://` in getSocialLinks; omit `tel:` href without digits. | S |
| L1-05 | kk.json has Uzbek leakage; uz.json mixes U+02BB/02BC with ASCII apostrophes | src/messages/kk.json:25; src/messages/uz.json:107 | Native-speaker correction; normalise apostrophes. | S |
| L1-06 | i18n request config: unknown locale silently → uz; no `timeZone` guard | src/i18n/request.ts:5-9 | Return `timeZone: 'Asia/Tashkent'`. | S |
| L2-02 | LanguageSwitcher drops query string and hash | src/components/ui/LanguageSwitcher.tsx:72-75 | Append `location.search + hash` in `router.replace`. | S |
| L2-03 | LanguageSwitcher: Escape/selection loses focus; no arrow-key navigation | LanguageSwitcher.tsx:27-29, 64-79 | Refocus `.lang-btn` on Escape and selection. | S |
| L2-04 | NewsShareButtons: silent clipboard failure, uncleared timer, empty share-URL fallback | src/components/news/NewsShareButtons.tsx:37-47, 59-62 | Error state; timer cleanup; build URLs from `resolveUrl()`. | S |
| L2-05 | CarouselScroller edge state not recalculated on reflow; hard-coded id | src/components/home/CarouselScroller.tsx:24-41 | ResizeObserver + `useId()`. | S |
| L2-06 | StatsCounter shows "0" for counters already scrolled past on load | src/components/home/StatsCounter.tsx:50-58 | Skip elements with `rect.bottom <= 0`. | S |
| L2-07 | Whole site chrome is a client bundle (observation; no pre-release action) | src/components/layout/SiteShell.tsx:1; Navbar.tsx:1; NavbarDropdown.tsx:1 | Optional post-launch: server-render static nav links. | M |
| L3-07 | Admin imports public globals.css: labels forced lowercase, stat-card hover bar 64px, element overrides | src/app/admin/layout.tsx:2; globals.css:1989-1997, 868-870; admin.css:286-292, 393 | `text-transform:none` + stat-card hover fix now; decouple CSS later. | S/M |
| L3-08 | Dark theme: bronze badge 2.55:1, form placeholder 3.46:1 | src/styles/globals.css:746-750; dark-theme.css:357-359 | Dark `--ac-badge-fg: #e0b48f`; placeholder `var(--ink-3)`. | S |
| L3-09 | Input borders ~1.2:1; focus relies on 1px border change (public + admin) | globals.css:2005, 2013-2017; dark-theme.css:349-356; admin.css:394-395 | ≥3:1 border; `:focus-visible` 2px outline; fix admin halo colour. | S |
| L3-10 | Root `font-size` in px overrides user setting; functional labels ~10px on mobile | src/styles/responsive.css:87, 219; globals.css:721, 777, 1737, 2364, 2773 | Percentage root size; functional text ≥ 0.75rem. | S |
| L3-11 | ~350 lines of dead CSS shipped on every public page | globals.css:928-957, 2344-2526, 2795-2827; responsive.css:113-153; dark-theme.css:438-578 | Delete after PurgeCSS report; move modal styles to admin.css. | M |
| L3-12 | Gallery captions hover-only and `aria-hidden` (invisible on touch/keyboard/SR) | src/styles/globals.css:2106-2123; src/components/gallery/GalleryGrid.tsx:174 | Reveal on `:focus-visible` and `(hover:none)`; caption in accessible name. | S |
| L3-13 | Mobile lightbox prev/next at `bottom:-64px` fall off short landscape viewports | src/styles/responsive.css:178-187 | `100dvh`-based image height; anchor buttons to `.lightbox`. | S |
| L3-14 | Dark theme filter on every raster image and the map iframe (perf) | src/styles/dark-theme.css:428-436 | Drop global img filter or use overlay. | S |
| L3-15 | Admin `100vh` modal/login heights ignore dynamic viewport | src/styles/admin.css:75, 146, 416, 534, 577 | Add `100dvh` after the vh fallback. | S |
| H8-02 | No loading.tsx / Suspense while every page is force-dynamic and reads D1 | src/app/[locale]/layout.tsx:17 | Add `[locale]/loading.tsx`; Suspense around slow sections. | S |
| H8-03 | Admin has no error boundary; D1-down in panel falls to public global-error | src/app/admin/(panel)/layout.tsx:14; src/app/global-error.tsx:79 | Add `admin/error.tsx` and `(panel)/error.tsx`. | S |
| H8-04 | 404 page: "404" hidden under fixed navbar; white eyebrow on light background | src/app/[locale]/not-found.tsx:7-20, 47-52 | Top padding = navbar height; dark eyebrow style. | S |
| H8-05 | Admin a11y: static title, no h1 on 8/9 pages, no skip link, login without `<main>` | src/app/admin/layout.tsx:10-13; src/components/admin/AdminHeader.tsx:53; LoginForm.tsx:10-12 | Per-section metadata, title as h1, skip link, `<main>`. | S |
| H8-06 | No `<header>` banner; primary `<nav>` unnamed | src/components/layout/Navbar.tsx:37 | Wrap in `<header>`; `aria-label` on nav. | S |
| H8-07 | Form polish: no required markers, stale errors, focus lost on submit, student name autofilled with parent's name | ApplicationForm.tsx:20-35, 108-127; ContactForm.tsx:79-100 | Required markers, clear error on change, keep focus, `autoComplete="off"` on student name. | S |
| H8-08 | Gallery/teachers/FAQ queries unbounded; full result serialized twice (HTML + RSC) | src/lib/db/queries.ts:109, 122, 126; src/app/[locale]/gallery/page.tsx:24 | Paginate gallery, select needed columns, cap first render. | M |
| H8-09 | OG image is the 1000×1000 WebP logo for every page | src/lib/seo.ts:101-104, 125-130 | 1200×630 JPEG/PNG `og-default`. | S |
| H8-10 | Icons/manifest: WebP-only, mislabelled sizes, theme-colour mismatch, no favicon.ico / PNG apple icon, shortcuts lack locale (+V3C-16) | public/manifest.json:10-30; src/app/[locale]/layout.tsx:57-65 | Real PNG 180/192/512 (+maskable) + favicon.ico; one theme constant; `/uz/` URLs. | S |
| H8-11 | No image error fallback (deleted R2 object / failed resize shows broken frame) | NewsCard.tsx:36-42; TeacherCard.tsx:20-26; GalleryGrid.tsx:166-172; news/[id]/page.tsx:155-162 | `SafeImage` wrapper with `onError` placeholder. | S |
| H8-12 | next-pwa registration throws uncaught error when SW is blocked (Low confidence) | next.config.mjs:9-11 | Guarded custom register or upgrade; reproduce first. | S |
| H8-13 | 404/error pages use generic site `<title>` | src/app/[locale]/not-found.tsx; src/app/[locale]/error.tsx | `generateMetadata` in not-found; `document.title` in error. | S |
| H8-14 | Admin login tells anonymous visitors `TELEGRAM_BOT_TOKEN` is not configured | src/app/admin/login/LoginForm.tsx:15-18 | Neutral message; log details server-side. | S |

Ordering note (V3S-03 vs V3C-06): V3S-03 says to move `rateLimit` before the body read; V3C-06 says to validate before `rateLimit`. This is a conflict. Once the 16 KB body cap (V3S-03) and the linear regex (V3S-01) land, parsing and validation are cheap, so V3C-06's order (validate first, then rate limit) is safe. Suggested order: same-origin → Content-Length cap → parse → honeypot → length checks + regex → rateLimit → Turnstile → D1.

## 4. Needs runtime / staging checks

- **V3S-02** (NEEDS-RUNTIME): submit both forms from an IPv6-only client on staging. Look for `[turnstile] rejected` in Workers Logs. Or just ship the 1-line fix.
- **V3S-01**: on staging workerd, time a send-message POST with a ~80 KB dotted email. Confirm there is no linear-regex fallback and note the CPU-ms billed. Confirm the Workers plan (Free vs Paid; H4-01).
- **V3C-02 / V1C-01** (optional proof): deploy build A to a staging domain and GET `/uz` twice (expect `X-Edge-Cache: HIT`). Redeploy the same commit (build B) and GET `/uz` again (expect HIT with A's HTML). Fetch that HTML's `css/*.css` and `webpack-*.js` (expect 404).
- **V3C-03**: after deploy, submit a test application and confirm the admin email arrives. Check that ADMIN_EMAIL is accepted with the configured sender, and that RESEND_API_KEY and ADMIN_EMAIL are set.
- **V3-S assumption (Turnstile fail-closed)**: confirm `NODE_ENV === "production"` inside the deployed Worker. On staging without `TURNSTILE_SECRET_KEY`, the forms must reject.
- **L1-01**: simulate a D1 failure on a cache miss (staging). Check the status code and whether `X-Edge-Cache` stores the empty page. H8 assessed this only statically.
- **V3C-01**: after `npm ci`, run `grep -rn reloadOnOnline node_modules/@ducanh2912/next-pwa/dist`, or search the built client chunk for an `online` listener that calls `location.reload`.
- **L2-01 / V3C-17**: check whether Image Transformations is enabled on the zone and the real size of uploaded originals. Confirm `NEXT_PUBLIC_IMAGE_RESIZING` is present in the build environment (Workers Builds/CI).
- **H8-01**: confirm the production response still emits the next-intl `Link` hreflang header (observed only on local `wrangler dev`).
- **L3-05**: open an admin list page at 375 px and check for horizontal page scroll.
- **L1-03**: open /uz/contact in a browser and check that the map pin shows the school.
- **H8-12**: reproduce the SW registration error in a real browser with service workers disabled (e.g. Firefox private mode).
- **V3C-15**: log honeypot hits for a week to measure false positives.
- **L3-12**: check the gallery button's accessible name in the DOM.
- **V3-C A3/A4**: check that `public/_headers` is copied into `.open-next/assets`, and that an error on `news/[id]` returns 500 (not 200) so it is not edge-cached.

## 5. Refuted / withdrawn

- No finding in this domain was REFUTED. Both verifiers confirmed everything they checked here (V3S-01, V3S-02, V3C-02 via V1C-01, V3C-03 via H10-01, L1-01 via V1C-02).
- Merged as duplicates (not separate items): V3C-04 → V3S-02; V3S-08 → V3C-03; V3C-07 → V3S-05; V3C-09 → V3S-07; V3C-17 → L2-01; V3C-16 → H8-10.
- Withdrawn or corrected sub-claims:
  - V3C-03 optional fix "unread applications badge": the badge already exists (admin-crud.ts:285-286; admin/(panel)/page.tsx:31-32), per VER-01.
  - V3C-02 "bump `cache_version` in deploy": only an interim workaround, because it misses rollbacks and races during rollout (VER-01). Impact corrected from "deploys that change client code" to every deploy, CSS included.
  - V3S-02 "applications silently lost": overstated. The user sees a 403 error message (VER-02).
  - V3S-01 as filed was Medium. Raised to High by VER-02 for Workers Paid; on Free the request is killed at about 10 ms.
  - L2-07 is self-described as an observation with no pre-release action. It is kept as Low/optional.

## 6. Cross-domain duplicates suspected (for the final synthesizer)

- **V3C-02 = V1C-01**: VER-01 makes V1C-01 canonical at High. H7-03 lists it as a worker.ts regression test. V3C-14 (no-JS forms) is aggravated by the same non-hydration scenario.
- **V3C-03 (+V3S-08)** is the canonical member of a cluster with **H10-01, H11-04, H10-04** (VER-01; cluster severity Medium). V3S-08 also overlaps the ops/config lens.
- **L1-01 = V1C-02**: VER-02 makes V1C-02 canonical (Medium). **V1C-04** (cache bypass on full D1 outage) is related and tracked under H4-01.
- **V3S-01** has its severity tied to **H4-01** (the Workers Paid decision; H9-07 is folded into H4-01) and **H10-04** (no billing alert). V3S-03 is its delivery vehicle.
- **V3S-07** (cache-busting query strings, worker.ts:144-146): suspected same root cause as **V1S-05**. It also feeds the H4-01 D1 read-quota path via `/api/public/search`.
- **V3S-06** (no global form ceiling): related to **H4-01** (quota exhaustion) and **H10-04** (alerting).
- **V3S-02**: `clientIp()` (src/lib/rate-limit.ts) may also be covered by the V1/auth units. VER-02 confirms V3S-02 is canonical over V3C-04.
- **V3C-08**: the producer of empty `publishedAt` is admin-crud.ts:201-202 (PATCH). Check V2-C for an existing invariant finding.
- **L1-04**: the write-side protection is in api/admin/settings `normalizeSocial` (V2 domain).
- The public forms (ApplicationForm/ContactForm → /api/apply, /api/send-message) are the PII collection point for **H11-01** (privacy notice; VER-01 Medium vs VER-02 "High", to be resolved), **H11-02**, and **H4-03** (residency; VER-02 High, sign-off gate).
- **H7-01 / H7-02** (no tests) list this domain's V3C-07, V3S-03, V3S-04 and V3C-09 as the concrete defects that need tests. H7-03 covers worker.ts.
- Admin-UI items filed here may overlap the admin-panel units (V4a-C/V4b-C, not read by this synthesizer): L3-04, L3-05, L3-06, L3-07, L3-15, H8-03, H8-05. H8-14 (login page discloses a missing bot token) may overlap the auth units (H1/V1-S).

## 7. Checked — no issues (condensed from unit headers)

- No draft leakage. Every public query filters `status = 'published'`; drafts return 404 with noindex; 404s are not edge-cached. Sitemap lists only published ids.
- XSS / injection: no `dangerouslySetInnerHTML` except JsonLd (`safeJsonLd` escapes `< > &` and U+2028/9) and the static theme script. DB strings render as text. Email HTML escapes every user field. No header injection via `reply_to`. Search locale is whitelisted before use in a column name.
- Turnstile: fails closed in production, has a token length cap, checks hostname, uses single-use tokens, runs after cheap checks and before the D1 write. The client resets the widget and handles script failure with a localized fallback.
- Public POST flow: same-origin check first, honeypot, per-form/IP limiter (IPv6 /64), generic errors, no PII in logs. The D1 insert happens before the email; returns 503 only if both fail.
- Secrets: only `NEXT_PUBLIC_*` values reach the client (site key masked `0x4A***`). Server secrets are read only in `server-only` modules. No secrets in wrangler vars.
- Public GET APIs: `limit` clamped (1–48), cursor validated, result sets bounded and indexed. Tuple cursor pagination has no skips or duplicates.
- SEO/i18n: per-locale canonical and HTML hreflang, `lang=kaa` for /kk, admin noindex, robots disallows `/admin/`. The 4 locale files have identical 291-key parity, and `CLIENT_NAMESPACES` is complete.
- Config/PWA: `poweredByHeader:false`, no production source maps, no remotePatterns, `workers_dev`/`preview_urls` false. Headers are consistent across worker, next.config and `_headers`. PWA: `/api/*` is NetworkOnly, no HTML runtime caching, admin chunks excluded from precache.
- Runtime (H8, local wrangler dev + Playwright): exactly one h1 per page, skip link, localized 404 with real 404 status and noindex, accessible forms (labels, `aria-invalid`, live region), no overflow at 375 px. Bundle is 105 kB shared; no admin JS/CSS in public chunks.
- CSS/a11y basics: reduced-motion honoured, global `:focus-visible` ring, light-theme text contrast OK, coherent z-index scale, hidden mobile nav/accordion use `visibility`/`inert`, listeners cleaned up, no hydration hazards.

## 8. Limitations / unread files

- Unread files: none in any of the 6 units (V3-S, V3-C, L1, L2, L3, H8 all report "none").
- `node_modules` was not installed for V3-S, V3-C and L1. Library behaviour (next-pwa `reloadOnOnline` default, `NODE_ENV` inlining, Geist subsets, OpenNext defaults) is taken from documentation.
- No external requests were made. Turnstile siteverify handling of `remoteip` and Resend sandbox/`reply_to` rules come from public docs (basis of V3S-02, V3S-04, V3C-03).
- The Workers/D1 plan is unknown; the V3S-01 severity depends on it. PII data residency was not assessed in these units (see H4-03).
- H8 runtime limits: local D1 was empty (only empty states seen); the "D1 down" case was assessed statically; the Turnstile script cannot load offline; there was no CF image resizing or edge cache locally; service workers were blocked; no forms were submitted.
- L3: contrast was computed with the WCAG formula (alpha blended onto the nearest background); class usage was checked by grep; the admin is assumed light-only.
- V3-C assumptions A2–A4 (Static Assets serve only current-version files, `_headers` copied by OpenNext, error pages return 500) were not verified by a deploy. VER-01 independently supports A2.
- This synthesizer read only the 6 domain findings files plus VER-01/VER-02. Cross-domain IDs (V1C-*, V1S-*, H4-*, H10-*, H11-*, V4a/b-C) are cited only as the verification files describe them.
