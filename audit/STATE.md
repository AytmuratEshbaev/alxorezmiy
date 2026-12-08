# Audit STATE — yagona haqiqat manbai

Boshlangan: 2026-12-08. Branch: `ccr-6a95b536-7a5o7i`. Orkestrator manba kodni o'qimaydi.

## 0. Razvedka (done)
- Stack (manifest/config nomlaridan): Next.js 15 (App Router) + React 18, `@opennextjs/cloudflare` → Cloudflare Workers (`wrangler.jsonc`, `worker.ts`), D1 (`migrations/*.sql`, `db:migrate`), next-intl (uz/ru/en/kk), next-pwa, Telegram bot/login (`src/lib/telegram`, `api/telegram/webhook`), Turnstile, admin panel.
- Kod fayllari: 154 ta (ts/tsx/mjs/cjs/sql/css), ~19.5k qator (shundan CSS 4.8k). i18n JSON 4×379 qator.
- Hajm: app/api 761 (16 f) · app/admin 3230 (14 f) · app/[locale] 1346 (15 f) · components 5289 (61 f) · lib 2334 (21 f) · styles 4829 (4 f) · scripts 650 · migrations 200 · root config (worker.ts, next.config.mjs, ...) ~400.
- Auditdan tashqari: `node_modules`, `.next`/`.open-next` build natijalari, `package-lock.json` (faqat dependency sohasi uchun), `.claude/skills/**` (AI tooling, ilova kodi emas), `public/assets` binar rasmlar.
- E'tibor: `.env.production` repoda commit qilingan (secrets sohasida tekshiriladi). Git tarixida oldingi audit-fix commitlari bor.

## Taxminlar
- T1: Loyiha — Muhammad al-Xorazmiy maktabi (Nukus filiali) sayti: ommaviy sahifalar + admin panel. Rollar, oqimlar MAP'dan aniqlanadi.
- T2: `.claude/skills/**` (51 fayl, py/csv/md) — dev tooling; production kodiga kirmaydi, auditdan chiqarildi.
- T3: Production = Cloudflare Workers + D1 + R2 (MAP tasdiqladi). Custom domain, workers_dev=false.
- T4: High soni kam (7) bo‘lgani uchun, GO/NO-GO hukmi past baholangan topilmaga tayanmasligi uchun Medium’lardan eskalatsiya nomzodlari ham mustaqil tekshiriladi (VER-02).

## Cheklovlar
- C1: Klon shallow edi; H3 faqat bcb6112 dan keyingi tarixni ko‘rdi. Orkestrator `git fetch --unshallow origin` qildi (faqat o‘qish, repo manbasi; production emas) → H3b qo‘shildi.
- C2: `npm ci` lock fayl mos emasligi sababli yiqildi (H6-01); H6 nusxada `npm install` bilan davom etdi. Build nusxasi: /tmp/claude-0/s/093062480009/scratchpad/build (repo o‘zgarmadi, git status: faqat audit/).

## Reja va unitlar
Umumiy qoidalar/format: `audit/BRIEF.md` (har bir agent avval o'qiydi). Findings: `audit/findings/<UNIT>.md`, coverage: `audit/coverage/<UNIT>.txt`.
MAP xulosasi: yagona admin roli (flat), Telegram orqali login (2 xonali kod), sessiya cookie, D1, R2 media, Resend email, worker.ts edge cache + CSP, CI yo'q, test faqat auth uchun.

### Vertikal — xavfli zonalar (S = xavfsizlik, C = to'g'rilik/ishonchlilik; ikkalasi alohida agent)
- V1 Auth/Telegram/edge (~1.8k qator, 22 f): worker.ts, src/middleware.ts, src/lib/auth/*, src/lib/telegram/*, src/lib/{http,rate-limit,cf}.ts, src/app/api/admin/{login,login/poll,logout,reauth}, src/app/api/telegram/webhook, src/app/admin/login/*, src/app/admin/layout.tsx, src/app/admin/(panel)/layout.tsx, src/components/admin/TelegramApproval.tsx, src/contexts/AuthContext.tsx, migrations/0002, scripts/{create-admin,setup-bot}.mjs
- V2 Admin API + data (~1.3k, 14 f): src/app/api/admin/{data/**,settings,stats,upload,users/**}, src/app/media/**, src/lib/db/*, src/lib/media.ts, migrations/0001
- V3 Public endpoints + render sinks + config (~2.2k, 22 f): src/app/api/{apply,send-message,public/**}, src/lib/{turnstile,email,utils,seo}.ts, components {admission/ApplicationForm, contact/ContactForm, ui/Turnstile, ui/SearchModal, news/NewsLoadMore, ui/JsonLd}, src/app/[locale]/layout.tsx, src/app/[locale]/news/[id]/page.tsx, src/app/{sitemap,robots}.ts, next.config.mjs, open-next.config.ts, public/_headers, wrangler.jsonc
- V4 Admin UI (~4.9k, 30 f): src/app/admin/(panel)/**/page.tsx, src/components/admin/* (TelegramApproval'dan tashqari), src/lib/admin-api.ts. S — bitta agent hammasiga; C — ikkiga bo'lingan: V4a (applications, messages, news, teachers, faq, panel page.tsx, lib/admin-api.ts), V4b (gallery, olympiad, settings, users, components/admin/*)

### Vertikal — past xavf (bitta agent, ikkala linza)
- L1 Public pages (~1.5k + i18n JSON 1.5k): src/app/[locale]/** (layout va news/[id]dan tashqari), src/app/{layout,not-found,global-error}.tsx, src/i18n/*, src/lib/{fonts,image-loader}.ts, src/contexts/ThemeContext.tsx, src/types/*, cloudflare-env.d.ts, src/messages/*.json
- L2 Public components (~2.6k, ~35 f): src/components/** (admin/* va V3 dagilardan tashqari)
- L3 Styles (4.8k, 4 f): src/styles/*

### Gorizontal
H1 auth e2e (opus) · H2 muhim oqimlar e2e (opus) · H3 secrets/config/headers/git tarix (opus) · H4 D1 DB (opus) · H5 dependencies (haiku) · H6 build/lint/typecheck/test dinamik (sonnet) · H7 testlar + scripts/test-auth.cjs coverage (sonnet) · H8 frontend/a11y/SEO (sonnet) · H9 infra/deploy (sonnet) · H10 observability (sonnet) · H11 ishga tayyorlik/privacy (sonnet)

### To'lqinlar
- W1: V1-S, V1-C, V2-S, V2-C, V3-S, V3-C (opus) — DONE (jami C0 H1 M13 L51)
- W2: V4-S, V4a-C, V4b-C, H1, H2, H3 (opus) — DONE (jami C0 H0 M7 L33)
- W3: H4 (opus), H5 (haiku), H6, L1, L2, L3 (sonnet) — DONE (jami C0 H1 M16 L33)
- W4: H7, H8, H9, H10, H11 (sonnet), H3b (opus) — DONE (jami C0 H5 M17 L31)
- AUDIT JAMI (24 unit): Critical 0, High 7, Medium 53, Low 148. High manbalari: V1-C, H6, H7 (3), H10, H11.
- Verifikatsiya: VER-01 = barcha High/Critical (7 ta); VER-02 = eskalatsiya tekshiruvi — xavfsizlik/mavjudlik/ma’lumot yo‘qolishi/huquqiy sohadagi Medium topilmalardan High bo‘lishi mumkin bo‘lgan ≤12 tasi (T4).
- Keyin: qamrov tekshiruvi → verifikatsiya (opus, 8–12 topilma/agent) → sintez (opus) → REPORT.md

| Unit | Model | Holat | C/H/M/L | Izoh |
|---|---|---|---|---|
| MAP | sonnet | done | – | audit/MAP.md 228 qator |
| V1-S | opus | done | 0/0/2/4 | |
| V1-C | opus | done | 0/1/3/11 | |
| V2-S | opus | done | 0/0/1/5 | |
| V2-C | opus | done | 0/0/1/12 | |
| V3-S | opus | done | 0/0/2/6 | |
| V3-C | opus | done | 0/0/4/13 | coverage faylida +13 iz kuzatish fayli |
| V4-S | opus | done | 0/0/0/2 | |
| V4a-C | opus | done | 0/0/2/9 | |
| V4b-C | opus | done | 0/0/1/4 | |
| H1 | opus | done | 0/0/3/3 | |
| H2 | opus | done | 0/0/0/10 | |
| H3 | opus | done | 0/0/1/5 | shallow clone: bcb6112 dan oldingi tarix skanlanmadi |
| H4 | opus | done | 0/0/3/3 | |
| H5 | haiku | done | 0/0/4/6 | |
| H6 | sonnet | done | 0/1/1/4 | |
| L1 | sonnet | done | 0/0/1/5 | |
| L2 | sonnet | done | 0/0/1/6 | |
| L3 | sonnet | done | 0/0/6/9 | |
| H7 | sonnet | done | 0/3/3/2 | |
| H8 | sonnet | done | 0/0/1/13 | |
| H9 | sonnet | done | 0/0/5/7 | |
| H10 | sonnet | done | 0/1/4/5 | |
| H11 | sonnet | done | 0/1/4/3 | |
| H3b | opus | done | 0/0/0/1 | 7 ref, 145 commit, 996 blob: credential topilmadi |

## Qamrov (4-bosqich)
- 2026-12-08, W4 vaqtida: kod fayllari 154 ta (ts/tsx/mjs/cjs/sql/css; ro'yxat: scratchpad codefiles.txt). Coverage fayllari bo'yicha qamrab olinmagan: faqat `scripts/test-auth.cjs` → H7 ga topshirilgan.
- Xavfli zonadagi har bir fayl kamida 2 ta unit (S+C) coverage'ida bor; bitta unitda qolganlar faqat L1/L2/L3 (past xavf, kombinatsion linza) — rejaga mos.
- Qo'shimcha qamrab olinganlar (kod ro'yxatidan tashqari): src/messages/*.json, wrangler.jsonc, public/_headers.
- Izoh: V3-C va V4-S coverage fayllariga iz kuzatish uchun ochilgan fayllarni ham qo'shgan; bu fayllar o'z unitlarida ham to'liq o'qilgan, shuning uchun qamrovga ta'sir qilmaydi.
- Yangilanish: H7 `scripts/test-auth.cjs` ni to‘liq o‘qidi → kod fayllari qamrovi 154/154 (100%).

## Verifikatsiya (5-bosqich)
| Unit | Qamrov | Model | Holat | Natija |
|---|---|---|---|---|
| VER-01 | Barcha Critical/High (V1-C, H6, H7, H10, H11 + boshqa fayllarda bo'lsa) | opus | done | 7 CONFIRMED; yakuniy: H1 (V1C-01), M5, L1 (H6-01); release bloklovchi yo‘q |
| VER-02 | Medium eskalatsiya nomzodlari (≤12) | opus | done | 12 ko‘rildi: High ga ko‘tarildi 4 (V1S-01, H4-01, H4-03, V3S-01), Medium qoldi 6, NEEDS-RUNTIME 2 (V3S-02, H3-01+H3b-01) |
| SYN-1..4 | Oraliq xulosalar: summary/{auth-security,data-backend,public-frontend,ops-readiness}.md | opus | done | auth 32, data 42, public 61, ops 48 (de-dup ichki) |
| SYN | Yakuniy sintez → REPORT.md | opus | done | SHARTLI GO; C0 H6 M41 L125 (jami 172, xom 208) |
- SYN-1 auth-security: done (32 ta; C0 H2 M7 L23). SYN-3 public-frontend: done (61 ta; C0 H2 M12 L47). Izoh: VER-01/VER-02 V3C-02 (High/Medium) va H11-01 (Medium/High) bo‘yicha farq qiladi → yakuniy sintez hal qiladi.
- SYN-2 data-backend: done (42 ta; C0 H2 M4 L36; High: H4-01, H4-03 — egasi qarori kerak).
- SYN-4 ops-readiness: done (48 ta; C0 H1 M22 L25; H9-07 → H4-01 ga birlashadi). Ziddiyat: H11-01 ↔ H4-03 baholari bir-biriga tayangan → yakuniy sintezda hal qilinadi.
- C3: Yakuniy sintez agentining Write chaqiruvi harness tomonidan rad etildi ("Subagents should return findings as text"). Agent to'liq matnni qaytardi; orkestrator uni o'zgartirmasdan `audit/REPORT.md` ga ko'chirdi (487 qator; secret-pattern skani toza).

## Holat: AUDIT TUGADI (2026-12-08)
- Hukm: SHARTLI GO. Bloklovchilar: V1C-01, V1S-01, V3S-01, H4-01, H4-03, H11-01 (+ shartli: V3S-02, H3-01/H3b-01).
- Foydalanuvchi ruxsat berdi ("Ha"). `audit/` (109 fayl, gitignore qilingan *.log dalillar `-f` bilan) commit `c44644f` sifatida `origin/ccr-6a95b536-7a5o7i` ga push qilindi. Loyiha kodi o‘zgarmagan.
