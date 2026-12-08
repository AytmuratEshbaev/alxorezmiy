# Pre-production audit hisoboti — Muhammad al-Xorazmiy ixtisoslashtirilgan maktabi (Nukus filiali) sayti

- Sana: 2026-12-08. Snapshot: git HEAD `d48e458` (branch `ccr-6a95b536-7a5o7i`). Stack: Next.js 15 App Router → `@opennextjs/cloudflare` → Cloudflare Workers (custom domain), D1, R2, Telegram-bot admin login, Resend, Turnstile, next-intl (uz/ru/kk/en).
- Severity ta'riflari: `audit/BRIEF.md`. Manbalar: 24 unit findings fayli, VER-01/VER-02 verifikatsiyasi, 4 ta domen xulosasi (7-ilova (d)). Huquqiy fikrlar yuridik maslahat emas.

## 1. Hukm: **SHARTLI GO**

Critical topilma yo'q: lint, typecheck, `test:auth` (16/16), `next build` va `cf:build` muvaffaqiyatli; login protokoli, sessiyalar, SQL parametrlash, XSS himoyasi, upload va sirlar boshqaruvi puxta, to'liq git tarixida (145 commit, 996 blob) birorta ham sir topilmadi. Verifikatsiya va global de-dup'dan keyin 6 ta High qoldi: uchtasi S hajmli kod tuzatishi (V1C-01, V1S-01, V3S-01), bittasi tarif/infra qarori (H4-01), ikkitasi huquqiy masala — biri kod+kontent ishi (H11-01, M), biri faqat yozma qaror (H4-03). Hech biri arxitekturani qayta qurishni talab qilmaydi: dasturchi uchun taxminan 2 ish kuni, qolgani maktab rahbariyati va yurist qarorlari. Shartlar bajarilmasa hukm NO-GO: Free tarifda istalgan skript saytni har kuni 05:00 (Toshkent) gacha o'chira oladi, phishing orqali admin egallash voyaga yetmaganlar ma'lumotlarini to'liq ochadi, rozilsiz yig'ilgan ma'lumotni esa keyin "tuzatib" bo'lmaydi.

**Ishga tushirishdan oldingi shartlar** (har biri bajarilishi shart):
1. **V1C-01** — edge-cache kalitiga `CF_VERSION_METADATA.id` qo'shilgan (eng kechi 2-prod deploygacha; S bo'lgani uchun relizga kiritiladi).
2. **V1S-01** (+V1S-02) — promptda ogohlantirish, yangi login sessiyasida `verifiedAt=''`, har login va admin qo'shilishida barcha adminlarga bot xabari; rad/noto'g'ri raqamda so'ragan sessiya o'chiriladi.
3. **V3S-01** (+V3S-03) — email uzunligi regex'dan oldin, chiziqli regex, 16 KB tana chegarasi.
4. **V3S-02** — Turnstile'ga xom `cf-connecting-ip` yuboriladi (yoki staging'da IPv6 testi o'tgan).
5. **H4-01** — Workers Paid tarifi yoqilgan + usage/billing alertlari (H10-04) + `POST /api/admin/login` uchun zone WAF rate-limit qoidasi. Free qolsa — rahbariyatning yozma xavf qabuli (WAF qoidasi baribir majburiy).
6. **H11-01** (+H11-02) — 4 tilda privacy sahifasi va ikkala formada majburiy rozilik (flag + vaqt saqlanadi); matnni yurist tasdiqlagan.
7. **H4-03** — PII lokalizatsiyasi bo'yicha direktor/yuristning yozma qarori ariza formasi ochilishidan oldin.
8. **H3-01** — eski Firebase/Vercel/ImageKit konsolda tekshirilgan va yopilgan/o'chirilgan (ochiq Firestore topilsa — alohida PII incident, Critical).
9. Go-live tekshiruvlari: test ariza va xabar har bir `ADMIN_EMAIL` ga yetdi (V3C-03); remote D1 migratsiyalari qo'llangan (H4-05); settings 4 tilda to'ldirilgan (H11-05).

| Yakuniy severity (global de-dup) | Soni | Shundan verifikatsiya qilingan |
|---|---|---|
| Critical | 0 | – |
| High | 6 | 6 (hammasi CONFIRMED) |
| Medium | 41 | 12 (10 CONFIRMED, 2 NEEDS-RUNTIME) |
| Low | 125 | 1 (H6-01, CONFIRMED) |
| **Jami** | **172** (xom 208; 34 tasi dublikat sifatida birlashtirildi, 2 tasi olib tashlandi) | 19 |

| Verifikatsiya | Ko'rildi | CONFIRMED | REFUTED | NEEDS-RUNTIME | Severity o'zgarishi |
|---|---|---|---|---|---|
| VER-01 (barcha original High) | 7 | 7 | 0 | 0 | V1C-01 High qoldi; H7-01, H7-03, H7-04, H10-01, H11-01 → Medium; H6-01 → Low |
| VER-02 (Medium eskalatsiya nomzodlari) | 12 | 10 | 0 | 2 (V3S-02, H3-01) | V1S-01, V3S-01, H4-01, H4-03 → High |
| Yakuniy sintez | – | – | – | – | H11-01 Medium → High (7-ilova (b)) |

Qolgan 153 kanonik topilma verifikatsiya qilinmagan (severity — auditor bahosi).

## 2. Bloklovchilar

### 2.1 Tasdiqlangan High (Critical yo'q)

| ID | Sarlavha | Joyi (file:line) | Tuzatish | Hajm | Holat |
|---|---|---|---|---|---|
| V1C-01 (+V3C-02) | Edge-cache kalitida deploy/build id yo'q: HAR deploydan keyin (o'zgarmagan manba qayta build qilinganda ham) 30 daqiqagacha keshlangan HTML/RSC o'chirilgan JS/CSS chunk'larga ishora qiladi — stilsiz sahifa, hydration yo'q, formalar va Turnstile ishlamaydi | worker.ts:29,140-146,163-170; package.json:16 | `wrangler.jsonc` ga `"version_metadata": {"binding": "CF_VERSION_METADATA"}`, kalit `/__cache/${env.CF_VERSION_METADATA.id}/v${version}/…`, `Env` interfeysiga qo'shish. Vaqtinchalik: har deploydan keyin `cache_version` bump | S | CONFIRMED (VER-01, ta'siri da'vodan kengroq) |
| V1S-01 | Telegram login phishing'ga ochiq: anonim kishi deep link va kodni olib adminga "botda 47 ni bosing" deydi; 3 tugma — ko'r bosish 1/3; yangi login "yaqinda tasdiqlangan" hisoblanadi → darhol backdoor admin qo'shiladi; hech kim xabardor qilinmaydi | src/lib/auth/approval.ts:17-18,169-195; src/app/api/admin/login/route.ts:31-34; src/lib/telegram/updates.ts:92-111; src/lib/auth/session.ts:68-69 | (1) promptga "bu raqamni sizdan hech kim so'ramaydi; faqat SIZ hozir <host> da login bosgan bo'lsangiz davom eting"; (2) yangi login sessiyasini `verifiedAt=''` bilan yaratish — admin qo'shish/o'chirish alohida reauth talab qiladi; (3) har login va admin qo'shilishida barcha adminlarga bot xabari. Keyin: rad etishdan keyin cooldown | S (bloklovchi qismlar), to'liq M | CONFIRMED (VER-02, Medium→High) |
| V3S-01 | Kvadratik email regex uzunlik tekshiruvidan oldin cheklanmagan inputda ishlaydi: autentifikatsiyasiz CPU DoS (80k belgi ≈ 11 s V8 da); Paid'da har so'rov 30 s gacha billed CPU | src/app/api/send-message/route.ts:41-46 (klient nusxasi src/components/contact/ContactForm.tsx:22) | Avval `email.length > 254`, keyin chiziqli `/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/` (chiziqliligi tekshirilgan); V3S-03 16 KB tana chegarasi; keyinroq `limits.cpu_ms` | S | CONFIRMED (VER-02, o'lchangan; Paid'da High) |
| H4-01 (+H9-07) | Autentifikatsiyasiz `POST /api/admin/login` D1 Free kunlik yozish kvotasini tugatadi (~4.9 qator/so'rov → ~20k so'rov yoki ~3 IPv4 yetarli); limit tugagach 00:00 UTC gacha D1 xato beradi: bo'sh sahifalar, formalar saqlanmaydi, admin login yo'q. Free'da 100k so'rov/kun va 5M o'qish/kun yo'llari ham bor | src/app/api/admin/login/route.ts:11-29; src/lib/auth/approval.ts:108-132; migrations/0002_telegram_login.sql:25-38; README.md:40-41; wrangler.jsonc:15-17 | Ishga tushirishdan oldin Workers Paid + usage/billing alertlari (H10-04); `POST /api/admin/login` ga zone WAF rate-limit qoidasi + global limiter kaliti. Login'dagi Turnstile yolg'iz yetarli emas | S | CONFIRMED (VER-02); o'qishlar ham bloklanishi NEEDS-RUNTIME; qaror talab qiladi (tarif) |
| H11-01 | Maxfiylik siyosati, rozilik matni va huquqiy sahifalar yo'q; formalar voyaga yetmagan bolaning ismi va ota-onaning telefonini yig'adi | src/components/admission/ApplicationForm.tsx:76-182; src/components/contact/ContactForm.tsx (butun forma); src/components/layout/Footer.tsx:34-90; src/app/[locale]/ (privacy route yo'q) | 4 tilda `/[locale]/privacy` (operator, maqsad, processorlar va joylashuv — H11-02, muddat, o'chirish kontakti); ikkala formada majburiy checkbox, `consent` + matn versiyasi + vaqt (migratsiya 0003, API rozilik belgisisiz so'rovni rad etadi); footer va formalardan havola; matnni yurist tasdiqlaydi | M | CONFIRMED (VER-01); sintezda High ga qaytarildi; qaror talab qiladi (matn) |
| H4-03 | Arizachilar va ota-onalar PII (bola ismi, telefon, email) O'zbekistondan tashqarida — Cloudflare D1 da (va Resend orqali email nusxasi) saqlanadi; ZRU-547 27¹-modda (lokalizatsiya + Davlat reyestri) bilan zid bo'lishi ehtimoli | migrations/0001_init.sql:95-118; src/app/api/apply/route.ts:57-63; src/app/api/send-message/route.ts:57-63; wrangler.jsonc:25-31 | Ariza formasi ochilishidan oldin direktor/yurist yozma qarori: (a) xavfni qabul qilish, (b) forward-only + minimal maydonlar, yoki (c) PII ni O'zbekistonda ro'yxatdan o'tgan bazada saqlash | S (qaror) / L (lokal saqlash) | CONFIRMED (texnik faktlar, VER-02); huquqiy talqin — yurist; qaror talab qiladi |

### 2.2 Shart bilan bloklovchiga aylanadiganlar (NEEDS-RUNTIME)

| ID | Sarlavha | Joyi (file:line) | Tuzatish | Hajm | Holat / shart |
|---|---|---|---|---|---|
| V3S-02 (+V3C-04) | IPv6 tashrifchilar uchun Turnstile `remoteip` "/64" CIDR satri bo'lib ketadi; siteverify rad etsa har bir IPv6 ota-ona ikkala formada 403 oladi | src/lib/turnstile.ts:23; src/lib/rate-limit.ts:51-61; src/app/api/apply/route.ts:30,50; src/app/api/send-message/route.ts:31,50 | `verifyTurnstile` ga xom `cf-connecting-ip`; `clientIp()` faqat rate-limit kaliti uchun | S | NEEDS-RUNTIME (bug CONFIRMED). Rad etsa → High. Arzon: tuzatishni chiqarish (shart 4) |
| H3-01 (+H3b-01) | Eski Firebase/Vercel/ImageKit infratuzilmasi eski PII va autentifikatsiyasiz endpoint'lar bilan hali ishlashi mumkin; decommission qadami yo'q | git tarixi: `bcb6112:js/firebase-config.js:12-20`, `bcb6112:contact.html:179`, `8a140ae^:src/app/api/apply/route.ts:72-75`, `bcb6112:api/imagekit-auth.js:10-38`; README.md (decommission yo'q); konfiguratsiya/tashkiliy | Egasi konsolda (~15 daq): Firestore/Storage rules, Email/Password sign-up, Auth foydalanuvchilari; Vercel loyihasi va env; ImageKit/Resend/firebase-admin kalitlari. Rules `if false` + sign-up o'chirish yoki loyihani o'chirish, kalitlarni bekor qilish | S (tekshiruv) / M (incident) | NEEDS-RUNTIME, Medium. Firestore o'z-o'zini ro'yxatdan o'tkazish bilan o'qilsa → **Critical** (PII incident: loglar, ko'lam, xabar berish qarori); o'chirilgan bo'lsa → Low |

## 3. Tuzatish rejasi

### Chiqishdan oldin

| # | ID | Harakat | Hajm | Egasi |
|---|---|---|---|---|
| 1 | V1C-01 | `version_metadata` binding va kesh kalitida version id | S | dasturchi |
| 2 | V1S-01, V1S-02 | Ogohlantirish matni, `verifiedAt=''`, adminlarga login/admin-qo'shish xabari; "x"/noto'g'ri raqamda so'ragan sessiyani o'chirish | S | dasturchi |
| 3 | V3S-01, V3S-03 | Uzunlik avval + chiziqli regex; Content-Length >16 KB → 413 | S | dasturchi |
| 4 | V3S-02 | Turnstile'ga xom `cf-connecting-ip` | S | dasturchi |
| 5 | H4-01, H10-04 | Workers Paid; Cloudflare Notifications (xato/CPU, D1 ≥80%, billing) + uptime monitor; login uchun WAF rate-limit | S | maktab rahbariyati (to'lov) + dasturchi |
| 6 | H11-01, H11-02 | Privacy sahifa (4 til, processorlar ro'yxati bilan), rozilik checkbox + `consent` ustuni | M | yurist (matn) + dasturchi |
| 7 | H4-03 | Lokalizatsiya bo'yicha yozma qaror (qabul / minimallashtirish / lokal saqlash) | S | maktab rahbariyati + yurist |
| 8 | H3-01 | Eski Firebase/Vercel/ImageKit tekshiruvi va yopish, kalitlarni bekor qilish | S | maktab rahbariyati (akkaunt egasi) + dasturchi |
| 9 | V3C-03 | Resend'da domenni tasdiqlash (SPF/DKIM/DMARC), `RESEND_FROM`, sandbox fallback'ni olib tashlash, "sozlanmagan" logi; test ariza/xabar | S | dasturchi |
| 10 | H4-05 | Deploydan oldin `wrangler d1 migrations list/apply --remote` (0002 qo'llanganmi) | S | dasturchi |
| 11 | H11-05 | Settings 4 tilda to'ldirish, ikkinchi admin yaratish | S | maktab rahbariyati |
| 12 | V1C-02 | `cacheVersion()` da stale-if-error; degraded render'ni keshlamaslik (`safe()` dan rethrow yoki qisqa TTL) | S | dasturchi |
| 13 | V3C-01 | `withPWAInit({ reloadOnOnline: false })` — forma matni yo'qolmasin | S | dasturchi |
| 14 | H9-01, H6-01 | `"predeploy": "npm run test:auth"` + clean-tree tekshiruvi; `.nvmrc`=24, engines/`packageManager` npm 11 | S | dasturchi |
| 15 | H1-01 | WAF: `/api/telegram/webhook` faqat 149.154.160.0/20 va 91.108.4.0/22 dan; BotFather egaligini 2FA li maktab akkauntiga o'tkazish | S | dasturchi + maktab rahbariyati |
| 16 | H5-03 | `next` ni `^15.5.29` ga, lock'ni npm 11 bilan yangilash, build + login smoke | S | dasturchi |
| 17 | H3-05 | Zone: Always Use HTTPS + Min TLS 1.2 (PII formalari http orqali ketmasin) | S | dasturchi |

### Birinchi hafta

| ID | Harakat | Hajm | Egasi |
|---|---|---|---|
| H1-03 | Reauth'ni amalga bog'lash (nishon promptda, bir martalik), admin o'chirilganda xabar | M | dasturchi |
| V2S-01 (+H10-07) | D1 `audit_log` (CRUD, settings, users, upload, login hodisalari); settings PUT va PII delete uchun reauth | M | dasturchi |
| H1-02, H11-03, H4-02 | Revoke-sessions endpoint; `docs/RUNBOOK.md`: sir rotatsiyasi, Telegram break-glass, rollback, Time Travel restore, incident, DSR | M | dasturchi + maktab rahbariyati |
| H9-04, H10-02 | `GET /api/health`, deploydan keyingi smoke skript, `bot:check`; webhook 401/xato logi | M | dasturchi |
| H10-03, H10-10 | `onRequestError` + xato kuzatuvi; "oxirgi ariza N kun oldin" + kunlik heartbeat | M | dasturchi |
| H7-01, H7-03, H7-08 | Ommaviy formalar, admin CRUD/upload, worker.ts va schema↔migratsiya testlari (fix to'lqini bilan) | M | dasturchi |
| H9-02, H9-05 | CI (npm ci, typecheck, lint, test, cf:build) + himoyalangan `main`; `env.staging` | M | dasturchi |
| H4-04 (+H9-11) | Saqlash muddatini belgilash; `scheduled()` + kunlik cron (PII, sessiyalar, login_requests) | S | maktab rahbariyati + dasturchi |
| V4bC-01, V4aC-01, V2C-01 | Saqlanmagan tahrir himoyasi; server tomonda qidiruv/filtr; optimistik konkurentlik (409) | M | dasturchi |
| V1C-03, H1-05 | Server `ttlMs`, cookie `maxAge` (qurilma soati farqi) | S | dasturchi |
| L3-01…L3-06, H8-01 | Kontrast tokenlari, iOS input 16px, admin sidebar `inert`, `min-width:0`, `alternateLinks:false` | S | dasturchi |
| L2-01 | Image resizing qarori (Transformations yoqish yoki upload'da variantlar); loader opt-in | S–M | dasturchi |
| V1S-04, V1S-05, V1S-06 | `x-forwarded-host` ni olib tashlash; kesh kalitida query allow-list; limiter binding yo'qligini log qilish | S | dasturchi |
| V3S-05, V3S-06, V3C-06, V3C-11 | Forma normallashtirish, global chegara/dedupe, "validatsiya → rate limit" tartibi, timeout + idempotency | S–M | dasturchi |
| H5-01, H5-02 | `cross-spawn` override, `wrangler` `^4.171.1` | S | dasturchi |

### Keyinroq
- Admin UX va ma'lumot butunligi: V2C-02…V2C-13, V2S-02…V2S-04, V2S-06, V4S-01, V4aC-03…11, V4bC-02…05, H2-03, H2-06, H4-06 — "media lifecycle" klasteri bitta to'lqinda (7-ilova (c)).
- Login UX: V1C-05…V1C-12, V1C-15, H1-04, H2-08…H2-10, H8-14.
- Ommaviy sayt/SEO/a11y: V3C-05, V3C-08, V3C-10, V3C-12…15, H2-02, H2-05, H2-07, L1-02…06, L2-02…07, L3-07…15, H8-02…07, H8-09…13.
- Infra/observability/deps: H3-02, H3-03, H3-04, H3-06, H9-08, H9-10, H9-12, H10-05, H10-06, H10-08, H10-09, H5-04, H5-05, H5-06 (Serwist qarori), H5-09, H5-10, V1C-14, V2C-11, H2-01, H2-04.
- Testlar va hujjatlar: H1-06, H7-05, H7-06, H11-06, H11-07, H11-08.
- Egasi: barchasi dasturchi; H11-08 matni — yurist; L1-05 tarjimasi — ona tili egasi (maktab).

## 4. Qolgan topilmalar soha bo'yicha

Medium va Low. "CONFIRMED"/"NEEDS-RUNTIME" belgisi bo'lmasa, topilma verifikatsiya qilinmagan (auditor bahosi). Qavs ichidagi IDlar — birlashtirilgan dublikatlar (7-ilova (c)).

### 4.1 Auth va xavfsizlik

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| V1S-02 | Medium, CONFIRMED | O'g'irlangan sessiya reauth so'rovlarini qayta-qayta yuboradi (MFA fatigue, ko'r bosish 1/3); "Bu men emas" sessiyani tugatmaydi; `revokeAllSessions` chaqirilmaydi | src/app/api/admin/reauth/route.ts:11-34; src/lib/telegram/updates.ts:163-180; src/lib/auth/session.ts:146-158 | "x"/noto'g'ri raqamda so'ragan sessiyani (yoki adminning barcha sessiyalarini) o'chirish; cooldown + kunlik limit |
| H1-01 | Medium, CONFIRMED | Webhook ishonchi faqat bot tokeniga bog'liq (secret = HMAC(token, qat'iy label)); token egasi admin harakatisiz sessiya oladi | src/lib/telegram/bot.ts:44-61; src/app/api/telegram/webhook/route.ts:10-12; src/lib/telegram/updates.ts:40-43,140 | WAF: faqat Telegram IP diapazonlari; BotFather egaligini 2FA li maktab akkauntiga |
| H1-03 | Medium, CONFIRMED (chegarada Low) | Tekis admin modeli: istalgan admin/yangi sessiya boshqa adminlarni o'chiradi, xabar yo'q; reauth 15 daqiqalik umumiy oyna, amal/nishonni ko'rsatmaydi | src/app/api/admin/users/[id]/route.ts:25-38; src/lib/auth/approval.ts:181-184; src/app/admin/(panel)/users/page.tsx:69-79 | Amalga bog'langan bir martalik reauth; login/qo'shish/o'chirishda adminlarga xabar |
| V2S-01 (+H10-07) | Medium, CONFIRMED | PII eksport (≤1000 qator/so'rov) va o'chirish, settings, kontent o'chirish faqat sessiya bilan; audit izi va xavfsizlik hodisalari logi yo'q | src/app/api/admin/data/[collection]/route.ts:18-41; src/lib/db/admin-crud.ts:65,264-274; src/app/api/admin/settings/route.ts:65-112; src/lib/auth/{approval,session}.ts | PII'siz `audit_log` (CRUD, settings, users, upload, login); settings PUT va PII delete uchun `isRecentLogin`; PII sahifa hajmini cheklash |
| V1C-03 | Medium | Klient serverning mutlaq `expiresAt` ini qurilma soati bilan solishtiradi: soat ≥5 daq oldinda bo'lsa login/reauth darhol "muddati o'tdi" | src/components/admin/TelegramApproval.tsx:61-71,106-115 | Serverdan `ttlMs`, `performance.now()` deadline; H1-05 bilan |
| H1-02 | Medium | Cheklash/tiklash yo'li yo'q: "hamma joydan chiqish", admin Telegram ID sini almashtirish/o'chirish skripti, incident/rotatsiya runbooki yo'q | src/lib/auth/session.ts:146-158; src/app/api/admin/users/[id]/route.ts:9-29; scripts/create-admin.mjs:42-47; README.md:73-104 | Revoke-sessions endpoint, admin-remove skripti, README incident bo'limi; adminlarga Telegram 2FA |
| V1S-06 | Low | Rate limiter per-PoP; binding bo'lmasa jim per-isolate Map'ga tushadi (5000 kalitda tozalanadi); poll/cancel cheklanmagan | src/lib/rate-limit.ts:15-44; src/app/api/admin/login/poll/route.ts:6-12 | Binding yo'qligini log; eng eskisini chiqarish; login/reauth fail-closed |
| V1C-05 | Low | Tasdiqlangan login sessiya yaratilishidan oldin iste'mol qilinadi; xatoda haqiqiy tasdiqdan keyin "muddati o'tdi" | src/lib/auth/approval.ts:223-235 | Claim + session insert + lastLoginAt bitta `db.batch`; `'consumed'` statusi |
| V1C-06 (+V1S-03) | Low | Webhook har xatoda 503 (doimiy 4xx ham), `update_id` dedupe yo'q: retry halqasi, takroriy promptlar | src/app/api/telegram/webhook/route.ts:21-27; src/lib/telegram/updates.ts:36-65,167-198; src/lib/telegram/bot.ts:17-28 | Doimiy xatoda 200; `update_id` dedupe; `/start` dan boshqa matnni e'tiborsiz qoldirish |
| V1C-07 | Low | Poll barcha xatolarni yutadi; doimiy 4xx/5xx yoki bloklangan cookie "vaqt tugadi" bilan tugaydi | src/components/admin/TelegramApproval.tsx:54-59,116-123; src/lib/auth/approval.ts:200-210 | N xato yoki 4xx dan keyin to'xtash; `'no_cookie'` statusi |
| V1C-08 | Low | `AbortSignal.timeout` iOS ≤15 / eski Safari'da login'ni buzadi; Cancel osilishi mumkin | src/components/admin/TelegramApproval.tsx:33,50,146-153 | `timeoutSignal()` fallback; `cancelRemote` try/catch |
| V1C-09 | Low | Tabni yopish server so'rovini bekor qilmaydi (README aksini aytadi) | src/components/admin/TelegramApproval.tsx:133-144; README.md:98-99 | `pagehide` + keepalive `cancelRemote` yoki README'ni tuzatish |
| V1C-10 | Low | Desktopda login faqat Telegram Desktop orqali | src/components/admin/TelegramApproval.tsx:196-216 | QR kod va nusxalanadigan `/start <id>` |
| V1C-11 | Low | Logout xatosi jim, admin panelga qaytadi (umumiy kompyuter xavfi) | src/contexts/AuthContext.tsx:34-41; src/app/api/admin/logout/route.ts:5-9 | `res.ok`, timeout, toast; cookie'ni har doim tozalash |
| V1C-12 | Low | Sessiya tugaganda qaytish yo'li yo'qoladi (`?next=` yo'q) | src/app/admin/(panel)/layout.tsx:13-14 | `next` ni header yoki 401 handler orqali |
| V1C-15 | Low | `create-admin.mjs` wrangler xatosida Telegram ID + ismli vaqtinchalik SQL faylni qoldiradi | scripts/create-admin.mjs:53-73 | `process.exit()` o'rniga `process.exitCode` |
| H1-04 | Low | Admin yozilgan Telegram ID bilan qo'shiladi, taklif tasdig'i yo'q; xato ID begonani admin qiladi | src/app/api/admin/users/route.ts:23-45; src/lib/telegram/updates.ts:58-65 | Bir martalik taklif deep link (`start=inv_<token>`) |
| H1-05 | Low | Sessiya cookie mutlaq `Expires` (qurilma soati) bilan | src/lib/auth/session.ts:40-48,79,127 | Qolgan vaqtdan `maxAge` |
| V2S-06 | Low | Istalgan admin istalgan adminni reauthsiz qayta nomlaydi; bidi/zero-width nomlar; bosh nolli ID "arvoh" qator | src/app/api/admin/users/[id]/route.ts:8-23; src/app/api/admin/users/route.ts:23-30 | Faqat o'zini nomlash; `\p{Cc}\p{Cf}` ni olib tashlash; ID `^[1-9]\d{0,15}$` |
| H2-08 | Low | Har qanday 403 Telegram reauth'ni boshlaydi (same-origin xatosi prompt halqasi); reauth start 401 ni chetlab o'tadi | src/app/admin/(panel)/users/page.tsx:69-78; src/lib/http.ts:31-34; src/components/admin/TelegramApproval.tsx:26-41 | `code:'reauth_required'`; 401 → `SESSION_EXPIRED_EVENT` |
| H2-09 | Low | Login/reauth so'rovi faqat JS xotirada; mobil tab tashlansa tasdiqlangan so'rov yo'qoladi | src/components/admin/TelegramApproval.tsx:88-104,133-144; src/app/admin/login/LoginForm.tsx:18-24 | sessionStorage'da saqlash, mount'da pollni davom ettirish |
| H2-10 | Low | Poll'da "bot yetib keldi" holati yo'q; buzilgan webhook 5 daqiqalik kutish bo'lib ko'rinadi | src/lib/auth/approval.ts:28,218; src/lib/telegram/updates.ts:92-103; src/app/api/telegram/webhook/route.ts:10-12 | Poll'da `bound`, ~30 s dan keyin ogohlantirish; secret mos kelmasa `console.warn` |
| H8-14 | Low | Admin login sahifasi anonim tashrifchiga `TELEGRAM_BOT_TOKEN` sozlanmaganini aytadi | src/app/admin/login/LoginForm.tsx:15-18 | Neytral xabar, tafsilot server logida |
| H3-03 | Low | `getSecret()` `process.env` ga tushadi — build'dagi `.env*` sirlari prod'ga chiqishi mumkin | src/lib/cf.ts:13-17 | Prod'da faqat binding'lar; predeploy `.env*` tekshiruvi |
| H9-12 | Low | `bot:setup --site` prod webhook'ini jimgina tunnelga yo'naltirishi mumkin | scripts/setup-bot.mjs:41-52,71-82 | URL farq qilsa `--force`; dev va prod botlarni ajratish |

### 4.2 Ma'lumotlar va backend

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| V2C-01 | Medium | Optimistik konkurentlik yo'q: eskirgan tahrir formasi (2 admin/2 tab) yangi rasmni o'chiradi, matn tahrirlarini jim ustiga yozadi | src/lib/db/admin-crud.ts:134-147,209-224; src/app/admin/(panel)/{teachers,news,gallery}/page.tsx | `UPDATE … WHERE id=? AND updatedAt=?` → 409; yangi kalitga `MEDIA.head` |
| H4-02 | Medium, CONFIRMED | Backup/restore runbooki yo'q; Time Travel restore keyingi PII ni yo'qotadi, o'chirilgan admin/sessiyalarni qaytaradi, `cache_version` ni qayta ishlatadi; R2 rasmlar qaytmaydi | README.md:88-93; src/lib/db/admin-crud.ts:223,264-274; src/lib/db/cache.ts:22; worker.ts:29,145 | Runbook + mashq; monoton `cache_version`; R2 `trash/` + ≥30 kun lifecycle |
| V2S-02 | Low | Media reference tekshiruvi URL ustunlarini e'tiborsiz qoldiradi; check-then-delete atomar emas | src/lib/db/admin-crud.ts:81-101,134-147,223; src/app/api/admin/upload/route.ts:71-80 | URL faqat `mediaUrl(kalit)` ga teng bo'lsa; kalit bilan URL ni tozalash |
| V2S-03 | Low | Rasm URL ustunlari va ijtimoiy havolalar istalgan https hostni qabul qiladi | src/lib/db/admin-crud.ts:97-101; src/app/api/admin/settings/route.ts:37-53 | `/media/<key>` yoki host allow-list |
| V2S-04 | Low | Yuklangan rasmlar bayt-bayt saqlanadi: EXIF/GPS ommaga chiqishi mumkin | src/app/api/admin/upload/route.ts:51-62 | Server tomonda metadata'ni olib tashlash (V4aC-11 bilan) |
| V2C-02 | Low | R2↔D1 nomuvofiqligi: yetim yuklamalar yig'ilmaydi; DELETE /upload saqlash bilan poyga | src/app/api/admin/upload/route.ts:71-80; src/lib/db/admin-crud.ts:170-187,264-274; src/components/admin/useUploadTracker.ts:33-53 | Cron bilan >24 soatlik yetim obyektlarni tozalash; `misc` ni olib tashlash |
| V2C-03 (+V2S-05) | Low | `teachers.achievements` JSON shakli tekshirilmaydi; `.slice()` noto'g'ri JSON beradi; massiv bo'lmagan qiymat /teachers sahifasini yiqitadi | src/lib/db/rows.ts:19-25,41-46; src/lib/db/schema.ts:71; src/components/teachers/TeacherCard.tsx:13,51-53 | `{type,title,year}` massivini tekshirish; kesish o'rniga 400 |
| V2C-04 (+V4aC-09, V4S-02) | Low | Server validatsiyasi zaif: noto'g'ri int → 0, `'1'` bool → 0, required/range faqat UI'da, published'da `publishedAt=''`; matn 50 000 belgida jim kesiladi | src/lib/db/rows.ts:33-40; src/lib/db/admin-crud.ts:109-167,189-203; src/app/admin/(panel)/news/page.tsx:431-440 | Noto'g'ri qiymatga 400; schema.ts'da required/range; klient `maxLength` |
| V2C-05 | Low | URL ustuni kalitdan qayta qurilishidan oldin tekshiriladi: `NEXT_PUBLIC_MEDIA_URL` o'rnatilsa rasmli qatorlar saqlanmaydi (latent) | src/lib/db/admin-crud.ts:97-101,123-127; src/lib/media.ts:6 | To'g'ri kalit bo'lsa URL tekshiruvini o'tkazib yuborish |
| V2C-06 | Low | Admin kursori bir xil `createdAt` li qatorlarni o'tkazib yuboradi; ro'yxatlar 1000 da jim kesiladi | src/lib/db/admin-crud.ts:56-69; src/components/admin/useCollection.ts:31,67,78,111-123 | `(createdAt,id)` kursor; 1000 dan oshsa ogohlantirish |
| V2C-07 | Low | Settings PUT bitta JSON qatorni atomar bo'lmagan read-modify-write bilan yangilaydi | src/app/api/admin/settings/route.ts:76,103-109 | `json_patch(data, ?1)` yoki `updatedAt` sharti |
| V2C-08 | Low | "@" siz ijtimoiy handle `https://<handle>/` buzilgan havolaga aylanadi | src/app/api/admin/settings/route.ts:37-53 | Nuqtasiz kiritish = handle; aks holda 400 |
| V2C-09 (+V4aC-05) | Low | Tartiblash N ta mustaqil PATCH (atomar emas, N cache bump); xatodan keyin qolganlari hali yoziladi | src/components/admin/reorder.ts:14-36; src/lib/admin-api.ts:146-163; src/lib/db/admin-crud.ts:209-224 | Atomar bulk-order endpoint (bitta `db.batch`) |
| V2C-10 | Low | Xato boshqaruvi nomuvofiq (try/catch yo'q → 500); admin qo'shish poygasi 500; bosh nolli ID; o'zaro o'chirish 0 admin qoldirishi mumkin | src/app/api/admin/users/route.ts:9-44; src/app/api/admin/users/[id]/route.ts:17-39; src/app/api/admin/upload/route.ts:59-78; src/app/api/admin/settings/route.ts:55-110; src/app/media/[...key]/route.ts:14 | Handler'larni o'rash; UNIQUE → 409; `COUNT(*) > 1` sharti bilan DELETE |
| V2C-11 | Low | `/media` proksi conditional/range so'rovlarni e'tiborsiz qoldiradi, edge-cache yo'q, HEAD to'liq R2 GET | src/app/media/[...key]/route.ts:9-26; worker.ts:94-101 | `MEDIA.get(key,{onlyIf,range})` → 304/206; kesh yoki R2 custom domain |
| V2C-12 (+H8-08) | Low | Ommaviy gallery/teachers/faq so'rovlarida LIMIT yo'q, `SELECT *`; natija HTML + RSC da ikki marta | src/lib/db/queries.ts:81-93,106-127; src/app/[locale]/gallery/page.tsx:24 | Sahifalash, aniq ustunlar, LIMIT |
| V2C-13 | Low | Upload Worker xotirasida ikki marta buferlanadi (~2×10 MB) | src/app/api/admin/upload/route.ts:36-41,51,59 | `file.slice(0,16)` dan sniff; `MEDIA.put(key, file)` |
| H4-04 (+H9-11) | Low | PII jadvallarida saqlash muddati/tozalash yo'q; o'chirish qo'lda; sessiyalar faqat login'da tozalanadi; cron yo'q | migrations/0001_init.sql:95-118; wrangler.jsonc (`triggers.crons` yo'q); src/lib/auth/session.ts:62; src/lib/db/admin-crud.ts:264-274 | Muddatni belgilash; `scheduled()` + kunlik cron; privacy'da e'lon |
| H4-05 | Low | Migratsiyalar alohida qo'lda qadam, tartib qoidasi va rollback yo'q; 0002 qo'llanmasa barcha admin route'lar 500 | package.json:16,18-19; README.md:112-118,161-166; migrations/0002_telegram_login.sql:4-20 | Deploy oldidan `d1 migrations apply --remote`; expand/contract; bookmark |
| H4-06 | Low | Real so'rovlar to'liq skan qiladi; `idx_sessions_expires` ishlatilmaydi | src/lib/db/admin-crud.ts:66-69,86-91,279-287; src/lib/auth/session.ts:61-63 | Migratsiya 0003 indekslari |
| H2-01 | Low | D1 ishlamasa foydalanuvchi muvaffaqiyat ko'radi, yozuv panelga tushmaydi; fallback email oddiy xabardek | src/app/api/apply/route.ts:54-89; src/app/api/send-message/route.ts:54-90; src/lib/email.ts:44-72 | Fallback'ni `[SAQLANMADI]` + correlation id bilan belgilash |
| H2-03 | Low | Kelajakdagi nashr sanasi darhol nashr qiladi va maqolani tepada qotiradi | src/lib/db/admin-crud.ts:128-132; src/lib/db/queries.ts:42-64,98-101,156-158 | Kelajak sanani rad etish yoki `publishedAt <= now` |
| H2-04 | Low | Image resizing yoqilsa o'chirilgan rasmlar transform keshida ochiq qoladi (latent) | src/app/media/[...key]/route.ts:22; src/app/api/admin/upload/route.ts:60; src/lib/image-loader.ts:37-53 | Purge-by-URL yoki `CDN-Cache-Control: max-age=86400` |

### 4.3 Admin panel

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| V4bC-01 (+V4aC-02) | Medium | `useUnsavedGuard` faqat `beforeunload` ni tinglaydi: sidebar va Back saqlanmagan sozlama va tahrir modallarini jim tashlaydi; logout prompt'dan oldin sessiyani o'chiradi | src/components/admin/useUnsavedGuard.ts:5-14; src/components/admin/useEditorModal.ts:40-41; src/app/admin/(panel)/settings/page.tsx:98-101; src/components/admin/AdminSidebar.tsx:145-153; src/components/admin/AdminHeader.tsx:13-23 | Dirty paytida link/`popstate` ni ushlash; modal history yozuvi; `logout()` dan oldin tekshiruv |
| V4aC-01 | Medium | Qidiruv, filtrlar va "Ko'rilmagan (N)" faqat yuklangan 100 qatorga qaraydi; eski arizachilar "topilmadi" | src/app/admin/(panel)/applications/page.tsx:27-48,85-89,142; messages/page.tsx:25-45,83-87,140; news/page.tsx:84-110,269 | Filtrlar serverda (`where`, bound `LIKE … ESCAPE`); hisoblagichlar `/api/admin/stats` dan |
| L3-04 | Medium | Yopiq off-canvas admin sidebar (≤992px) fokuslanadi va ekran o'quvchida o'qiladi | src/styles/admin.css:78-85,515-518; src/components/admin/AdminSidebar.tsx:130 | `visibility:hidden` yoki `inert` |
| L3-05 | Medium | Admin `.main-content` da `min-width:0` yo'q; 600px jadvallar sahifani telefondan kengaytiradi | src/styles/admin.css:75,143-147,399-400 | `min-width: 0` |
| L3-06 | Medium | Admin matn/tugma ranglari 4.5:1 dan past (badge 1.99–2.31, toast, danger, Telegram tugmasi) | src/styles/admin.css:19,110,202,380-382,410-411,429-431,449,481,587 | Tokenlarni to'qlashtirish |
| V4S-01 | Low | Yetim upload tozalash davom etayotgan saqlashning rasmini o'chirishi mumkin | src/components/admin/useUploadTracker.ts:43-53; src/components/admin/useEditorModal.ts:56-82 | `discardAll` ni saqlash tugaguncha kechiktirish |
| V4aC-03 | Low | `apiFetch` da timeout yo'q: osilgan saqlash modalni qulflaydi | src/lib/admin-api.ts:49-57; src/components/admin/useEditorModal.ts:63-65 | `AbortSignal.timeout(20_000)` + o'zbekcha xato |
| V4aC-04 | Low | PATCH/DELETE 404 (boshqa joyda o'chirilgan) eskirgan qatorni qoldiradi | src/lib/admin-api.ts:108-124 | 404 da `notifyCollection`; DELETE 404 = muvaffaqiyat |
| V4aC-06 | Low | Status/o'qildi o'zgarishida pending/optimistik holat yo'q; takroriy PATCH | src/app/admin/(panel)/applications/page.tsx:50-56,174-199; messages/page.tsx:48-54,163-179 | Optimistik `mutate`, pending'da qatorni o'chirish |
| V4aC-07 | Low | Yangilik sanasi qurilma vaqt zonasida, ko'rsatish Asia/Tashkent'da | src/app/admin/(panel)/news/page.tsx:63-81,155-159 | Qat'iy `+05:00` offset |
| V4aC-08 | Low | Buzilgan achievement'da o'qituvchi saqlash try'dan tashqarida otadi (modal qotadi); yillar tekshirilmaydi | src/app/admin/(panel)/teachers/page.tsx:117,169-181,482-493 | `openEdit` da normallashtirish; `data` ni try ichida |
| V4aC-10 | Low | JSON bo'lmagan 2xx `{}` bo'ladi va keyin yiqiladi; xom inglizcha xatolar | src/lib/admin-api.ts:58-61,90-93; src/components/admin/useCollection.ts:74-77 | Parse xatosi = xato; o'zbekcha matnlar |
| V4aC-11 | Low (Confidence Low) | Klient kichraytirishi EXIF orientatsiyani yo'qotishi mumkin | src/lib/admin-api.ts:198-217 | `createImageBitmap(file, { imageOrientation: 'from-image' })` |
| V4bC-02 | Low | `useCollection`: refresh va "ko'proq yuklash" bitta hisoblagichni bo'lishadi; `loading`/`error` noto'g'ri | src/components/admin/useCollection.ts:62-101,111-139 | Alohida hisoblagichlar |
| V4bC-03 | Low | Saqlash davomida rasmni almashtirish mumkin: saqlanayotgan kalit o'chiriladi, yangi upload yetim | src/components/admin/ImageField.tsx:88-91,122-133,160-168; src/components/admin/useUploadTracker.ts:30-32 | `disabled={modal.submitting}`; faqat `commit(savedKey)` |
| V4bC-04 | Low | ImageField server qabul qilishidan oldin "Yuklandi" ko'rsatadi | src/components/admin/ImageField.tsx:82,91-92,113,157-168; src/lib/admin-api.ts:249-253 | `busy` holati; progress 99% da to'xtaydi |
| V4bC-05 | Low | Settings: saqlash davomida yozilgan matn server javobi bilan ustiga yoziladi | src/app/admin/(panel)/settings/page.tsx:129-146,180-192,250-264 | `<fieldset disabled={saving}>` |
| H2-06 | Low | Erkin matnli telefon sozlamasi `tel:` va JSON-LD ni buzadi; "Qisqa nom" hech narsani o'zgartirmaydi | src/app/api/admin/settings/route.ts:9-19,78-82; src/lib/utils.ts:131-133; src/components/layout/Footer.tsx:26,62-66 | Bitta raqam validatsiyasi; `shortName_*` ni ulash yoki olib tashlash |
| H8-03 | Low | Admin'da error boundary yo'q; D1 ishlamasa ommaviy global-error | src/app/admin/(panel)/layout.tsx:14; src/app/global-error.tsx:79 | `admin/error.tsx`, `(panel)/error.tsx` |
| H8-05 | Low | Admin a11y: statik title, 8/9 sahifada h1 yo'q, skip link yo'q, login'da `<main>` yo'q | src/app/admin/layout.tsx:10-13; src/components/admin/AdminHeader.tsx:53; src/app/admin/login/LoginForm.tsx:10-12 | Bo'lim metadata, h1, skip link, `<main>` |
| L3-07 | Low | Admin ommaviy globals.css ni import qiladi: label'lar kichik harfda, stat-card hover | src/app/admin/layout.tsx:2; src/styles/globals.css:868-870,1989-1997; src/styles/admin.css:286-292,393 | `text-transform:none`; keyin CSS'ni ajratish |
| L3-15 | Low | Admin `100vh` balandliklari dinamik viewport'ni hisobga olmaydi | src/styles/admin.css:75,146,416,534,577 | `100dvh` qo'shish |

### 4.4 Ommaviy sayt va formalar

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| V3S-02 (+V3C-04) | Medium, NEEDS-RUNTIME | IPv6 Turnstile `remoteip` — 2.2-bo'limga qarang | src/lib/turnstile.ts:23 | 2.2-bo'lim |
| V3C-03 (+V3S-08, H10-01, H11-04) | Medium, CONFIRMED | Admin bildirishnomalari Resend sandbox jo'natuvchisi `onboarding@resend.dev` dan ketadi va jim muvaffaqiyatsiz bo'ladi (kalit/qabul qiluvchi yo'q — log ham yo'q; fon natijasi tekshirilmaydi) | wrangler.jsonc:61; src/lib/email.ts:15-18,35-40; src/app/api/apply/route.ts:84-85; src/app/api/send-message/route.ts:85-86; src/lib/cf.ts:24-29 | Domen tasdiqlash, `RESEND_FROM`, fallback'ni olib tashlash; isolate'ga bir marta log; go-live test; PII'siz Telegram xabar (ixtiyoriy) |
| V3C-01 | Medium | next-pwa `reloadOnOnline` (default) offline→online da sahifani qayta yuklaydi: forma matni yo'qoladi | next.config.mjs:10-17 | `reloadOnOnline: false` |
| V3S-03 | Low | Ommaviy POST tanasi hajm chegarasisiz, honeypot va rate limitdan oldin parse qilinadi | src/app/api/apply/route.ts:22-33; src/app/api/send-message/route.ts:22-34; src/lib/http.ts:41-48 | >16 KB → 413; `application/json` talab |
| V3S-04 | Low | Kontakt email URL/display-name sintaksisini qabul qiladi; Reply-To va `mailto:` da xom | src/app/api/send-message/route.ts:44,71,76 | Qat'iy regex; `encodeURIComponent(email)` |
| V3S-05 (+V3C-07) | Low | Maydonlar normallashtirilmaydi: `grade` erkin matn, raqamsiz telefon o'tadi, control/bidi belgilar Subject'ga | src/app/api/apply/route.ts:35-49,70; src/app/api/send-message/route.ts:36-49,70; src/components/admission/ApplicationForm.tsx:10,24 | grade 5–11; 9–12 raqam, `+998…`; control/bidi ni olib tashlash |
| V3S-06 | Low | Ommaviy formalardan email/D1 qatorlari uchun global chegara yo'q (spam, Resend kvotasi) | src/app/api/apply/route.ts:31,55-88; src/app/api/send-message/route.ts:32,55-89; wrangler.jsonc:41-57 | Soatlik chegara → digest; 24 soatlik dedupe |
| V3S-07 (+V3C-09) | Low | Ommaviy API parametrlari kanoniklashtirilmagan: kasr `limit` → D1 500; noma'lum locale (kesh qismi → V1S-05) | src/app/api/public/news/route.ts:9,18,23-25; src/app/api/public/search/route.ts:10-11 | `Number.isInteger`; noma'lum locale → 400 |
| V3C-05 | Low | Server uzunlik limitlari klientda yo'q; 400 umumiy "keyinroq urining" bo'lib ko'rinadi | src/components/admission/ApplicationForm.tsx:20-28,55-57,89-101; src/components/contact/ContactForm.tsx:18-27,55-57 | Mos `maxLength` va `validate()` |
| V3C-06 | Low | Rate limit validatsiyadan oldin, IP bo'yicha: maktab Wi-Fi/CGNAT band kunlarda 429 | src/app/api/apply/route.ts:30-33; src/app/api/send-message/route.ts:31-34; wrangler.jsonc:41-49 | Tartib 7-ilova (b)5 bo'yicha; apply limitini oshirish |
| V3C-08 | Low | "Ko'proq yuklash" kursori sahifa va API da turlicha; bo'sh `publishedAt` sahifalashni buzadi | src/app/[locale]/news/page.tsx:34; src/lib/db/queries.ts:52-54,62-64; src/app/api/public/news/route.ts:11-21 | Umumiy `newsCursor`; published ⇒ `publishedAt <> ''` |
| V3C-10 | Low | `<time dateTime>` UTC da, ko'rinadigan sana Toshkent'da (00:00–04:59 da farq) | src/lib/utils.ts:99-102; src/app/[locale]/news/[id]/page.tsx:147 | `timeZone: 'Asia/Tashkent'` |
| V3C-11 | Low | Turnstile/Resend/klient fetch'larida timeout yo'q; idempotency kaliti yo'q (takroriy arizalar) | src/lib/turnstile.ts:26-29; src/lib/email.ts:21-34; src/components/admission/ApplicationForm.tsx:50-54; src/components/contact/ContactForm.tsx:50-54 | `AbortSignal.timeout`; `submissionId` + `INSERT OR IGNORE` |
| V3C-12 | Low | Qidiruv faqat 100 ta yangilikni indekslaydi; o'qituvchi/FAQ siqib chiqariladi; bo'sh ro'yxatda indeks −1 | src/lib/db/queries.ts:156-158; src/components/ui/SearchModal.tsx:107-149,167-170 | Tur bo'yicha cheklov; `activeIdx ≥ 0` |
| V3C-14 | Low | JS'siz tashrifchi cheksiz "Xavfsizlik tekshiruvi…" ko'radi | src/components/admission/ApplicationForm.tsx:167-183; src/components/contact/ContactForm.tsx:165-180; src/components/ui/Turnstile.tsx:137-142 | `<noscript>` + maktab kontaktlari |
| V3C-15 | Low | Honeypot rad etishlari jim: autofill haqiqiy arizani izsiz tashlashi mumkin | src/app/api/apply/route.ts:27-28; src/app/api/send-message/route.ts:27-29; src/components/admission/ApplicationForm.tsx:75-86 | PII'siz `console.warn`; autofill qilinmaydigan nom |
| H2-02 | Low | Ariza/xabar qaysi tilda yuborilgani saqlanmaydi | src/components/admission/ApplicationForm.tsx:50-54; src/app/api/apply/route.ts:57-62; migrations/0001_init.sql:95-117 | `locale` ustuni (migratsiya 0003) |
| H2-05 | Low | Qidiruv sessionStorage indeksi `cache_version` ga qaramaydi; FAQ natijasi yopiq ro'yxatga olib boradi | src/components/ui/SearchModal.tsx:26-27,82-87,135-146; src/components/faq/FaqAccordion.tsx:64-74 | Versiya bo'yicha kalit yoki 60 s TTL; `/faq#faq-<id>` |
| H2-07 | Low | Bir tilli admin maydonlari barcha tillarda `lang` siz | src/app/api/admin/settings/route.ts:9-14; src/components/layout/Footer.tsx:57-61,72-76; src/lib/db/schema.ts:63-94; src/components/teachers/TeacherCard.tsx:36,53 | Lokallashtirilgan maydonlar yoki `lang="uz"` |
| L1-03 | Low | Kontakt xaritasi umumiy shahar koordinatalari, noto'g'ri place id, sandbox yo'q | src/app/[locale]/contact/page.tsx:114-123 | Real joydan embed; `sandbox` + referrer policy |
| L1-04 | Low | Settings havolalari o'qish yo'lida sxema tekshiruvisiz (defence in depth) | src/components/layout/SocialLinks.tsx:25; src/app/[locale]/contact/page.tsx:56,65; src/lib/db/queries.ts:129-139 | `^https://` talab; raqamsiz `tel:` ni tashlash |
| H8-07 | Low | Forma sayqali: majburiy belgilar yo'q, eskirgan xatolar, fokus yo'qoladi, o'quvchi ismi ota-ona ismi bilan autofill | src/components/admission/ApplicationForm.tsx:20-35,108-127; src/components/contact/ContactForm.tsx:79-100 | Belgilar, xatoni tozalash, `autoComplete="off"` |

### 4.5 Frontend/a11y/SEO

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| L2-01 (+V3C-17) | Medium | Prod'da image resizing o'chiq: srcset har kenglikda to'liq original; env var build'da bo'lmasa resizing jimgina yoqiladi va rasmlar buzilishi mumkin | src/lib/image-loader.ts:9-22; .env.production:12; next.config.mjs:62-68 | Transformations + `NEXT_PUBLIC_IMAGE_RESIZING=1` yoki upload'da variantlar; loader opt-in |
| L3-01 | Medium | Dark tema: `var(--navy)` ustida oq matn 1.7–1.95:1 (share/social tugmalari, skip link) | src/styles/dark-theme.css:8,195-199; src/styles/globals.css:245-251,1912-1923,1953-1957 | `--on-navy` tokeni |
| L3-02 | Medium | Hover ikonni fon rangida bo'yaydi (karusel strelkalari 1:1; mobil nav yopish) | src/styles/globals.css:1853-1857; src/styles/responsive.css:80 | Hover `var(--on-amber)` |
| L3-03 | Medium | Mobil'da input'lar < 16px → iOS Safari fokusda zoom (ariza/kontakt, qidiruv, admin) | src/styles/responsive.css:87; src/styles/globals.css:2001,2678; src/styles/admin.css:394 | `font-size: max(16px, 1rem)` |
| H8-01 | Medium | Ziddiyatli hreflang: next-intl `Link` header `kk` + x-default `/`, HTML `kaa` + `/uz` | src/i18n/routing.ts:4-8; src/lib/seo.ts:63-70 | `alternateLinks: false` |
| V3C-13 | Low | Sitemap/robots: o'zgaruvchan lastmod, tarjima qilinmagan locale URL'lari, `/api/` va `/admin` (slashsiz) crawl qilinadi | src/app/sitemap.ts:34,46-61; src/app/robots.ts:7-11 | Qat'iy lastmod; `disallow: ['/admin', '/api/']` |
| L1-02 | Low | localStorage xato bersa tema skripti `data-theme` ni o'rnatmaydi | src/app/[locale]/layout.tsx:70 | Ichki try/catch |
| L1-05 | Low | kk.json da o'zbekcha qoldiq; uz.json da apostroflar aralash | src/messages/kk.json:25; src/messages/uz.json:107 | Ona tili egasi tuzatishi; normallashtirish |
| L1-06 | Low | i18n config: noma'lum locale jim → uz; `timeZone` yo'q | src/i18n/request.ts:5-9 | `timeZone: 'Asia/Tashkent'` |
| L2-02 | Low | LanguageSwitcher query string va hash'ni tashlaydi | src/components/ui/LanguageSwitcher.tsx:72-75 | `location.search + hash` |
| L2-03 | Low | LanguageSwitcher: Escape/tanlashda fokus yo'qoladi | src/components/ui/LanguageSwitcher.tsx:27-29,64-79 | `.lang-btn` ga fokus qaytarish |
| L2-04 | Low | NewsShareButtons: clipboard xatosi jim, timer tozalanmaydi, bo'sh URL fallback | src/components/news/NewsShareButtons.tsx:37-47,59-62 | Xato holati; cleanup; `resolveUrl()` |
| L2-05 | Low | CarouselScroller chekka holati reflow'da yangilanmaydi; qotirilgan id | src/components/home/CarouselScroller.tsx:24-41 | ResizeObserver + `useId()` |
| L2-06 | Low | StatsCounter o'tib ketilgan hisoblagichlar uchun "0" | src/components/home/StatsCounter.tsx:50-58 | `rect.bottom <= 0` ni o'tkazish |
| L2-07 | Low (kuzatuv) | Butun sayt "chrome"i client bundle | src/components/layout/SiteShell.tsx:1; src/components/layout/Navbar.tsx:1 | Ixtiyoriy: statik nav'ni server render |
| L3-08 | Low | Dark tema: bronza badge 2.55:1, placeholder 3.46:1 | src/styles/globals.css:746-750; src/styles/dark-theme.css:357-359 | Rang tokenlarini tuzatish |
| L3-09 | Low | Input chegaralari ~1.2:1; fokus faqat 1px chegara o'zgarishi | src/styles/globals.css:2005,2013-2017; src/styles/dark-theme.css:349-356; src/styles/admin.css:394-395 | ≥3:1 chegara; `:focus-visible` outline |
| L3-10 | Low | Root `font-size` px da; funksional label ~10px | src/styles/responsive.css:87,219; src/styles/globals.css:721,777,1737,2364,2773 | Foizli root; ≥ 0.75rem |
| L3-11 | Low | ~350 qator o'lik CSS | src/styles/globals.css:928-957,2344-2526,2795-2827; src/styles/responsive.css:113-153; src/styles/dark-theme.css:438-578 | PurgeCSS hisobotidan keyin o'chirish |
| L3-12 | Low | Galereya izohlari faqat hover'da va `aria-hidden` | src/styles/globals.css:2106-2123; src/components/gallery/GalleryGrid.tsx:174 | `:focus-visible`, `(hover:none)`; accessible name |
| L3-13 | Low | Mobil lightbox tugmalari qisqa landshaft ekrandan tushib ketadi | src/styles/responsive.css:178-187 | `100dvh` asosida joylashtirish |
| L3-14 | Low | Dark tema filtri har bir rasm va xarita iframe'ida (perf) | src/styles/dark-theme.css:428-436 | Global filtrni olib tashlash |
| H8-02 | Low | force-dynamic sahifalarda loading.tsx / Suspense yo'q | src/app/[locale]/layout.tsx:17 | `[locale]/loading.tsx` |
| H8-04 | Low | 404: "404" navbar ostida; yorug' fonda oq eyebrow | src/app/[locale]/not-found.tsx:7-20,47-52 | Padding va rang |
| H8-06 | Low | `<header>` banner yo'q; asosiy `<nav>` nomlanmagan | src/components/layout/Navbar.tsx:37 | `<header>`, `aria-label` |
| H8-09 | Low | OG rasm har sahifada 1000×1000 WebP logo | src/lib/seo.ts:101-104,125-130 | 1200×630 JPEG/PNG |
| H8-10 (+V3C-16) | Low | Ikon/manifest: faqat WebP, noto'g'ri o'lchamlar, theme-colour nomuvofiq, favicon.ico yo'q, shortcut'larda locale yo'q | public/manifest.json:10-30; src/app/[locale]/layout.tsx:57-65 | PNG 180/192/512 + favicon.ico; `/uz/` URL'lar |
| H8-11 | Low | Rasm xato fallback'i yo'q (o'chirilgan R2 obyekt) | src/components/news/NewsCard.tsx:36-42; src/components/teachers/TeacherCard.tsx:20-26; src/components/gallery/GalleryGrid.tsx:166-172; src/app/[locale]/news/[id]/page.tsx:155-162 | `onError` placeholder'li `SafeImage` |
| H8-12 | Low (Confidence Low) | SW bloklanganda next-pwa ro'yxatdan o'tkazish ushlanmagan xato tashlaydi | next.config.mjs:9-11 | Himoyalangan register; avval qayta ishlab chiqarish |
| H8-13 | Low | 404/error sahifalari umumiy `<title>` | src/app/[locale]/not-found.tsx; src/app/[locale]/error.tsx | `generateMetadata` / `document.title` |

### 4.6 Infra/deploy/CI

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| V1C-02 (+L1-01, V1C-04) | Medium, CONFIRMED | D1 vaqtinchalik xatosida `safe()` bo'sh sahifani 200 bilan qaytaradi, worker 30 daq keshlaydi; D1 to'liq ishlamasa edge cache chetlab o'tiladi (bo'sh sayt) | src/lib/utils.ts:139-146; worker.ts:76-87,140-141,163-170 | `cacheVersion()` stale-if-error (S); degraded render'ni keshlamaslik |
| H9-01 (+H7-04) | Medium, CONFIRMED (qisman) | `npm run deploy` lokal daraxtni test gate'siz, clean-tree tekshiruvisiz, commit tamg'asiz chiqaradi (lint/typecheck `next build` da bor) | package.json:16; README.md:108-118 | `predeploy: test:auth` + clean-tree; `GIT_SHA` |
| H9-02 (+H6-04) | Medium | CI/CD va branch himoyasi yo'q; Prettier tekshiruvi allaqachon yiqiladi (24 fayl) | repo ildizi (.github/ yo'q); README.md:108-118; package.json:13 | Workflow + himoyalangan `main`; `format:check` |
| H9-04 (+H7-07) | Medium | Health endpoint, deploydan keyingi smoke test, webhook tekshiruvi yo'q | src/app/api/ (health yo'q); README.md:93-104; scripts/setup-bot.mjs:75-96 | `GET /api/health`; smoke skript; `bot:check`; uptime monitor |
| H9-05 | Medium | Staging/preview muhit yo'q; edge cache, limiterlar, Telegram oqimini faqat prod'da sinash mumkin | wrangler.jsonc:20-21; package.json:15 | `env.staging` (alohida Worker, D1, R2, test bot, Access) |
| V1S-04 | Low | Worker `X-Forwarded-Host` ni olib tashlamaydi: hujumchi hostiga ishora qiluvchi hreflang `Link` keshga tushishi mumkin | worker.ts:128-134,143-170 | Header'ni o'chirish; `cache.put` dan oldin `Link` ni olib tashlash (H8-01) |
| V1S-05 (+V1C-13, V3S-07 kesh qismi) | Low | Xom query string kesh kalitida: tasodifiy parametrlar keshni chetlab o'tadi va axlat kalitlar to'playdi; `utm_*` doim MISS | worker.ts:94-101,143-146 | Route bo'yicha saralangan query allow-list |
| V1C-14 | Low | Kesh kaliti UA sinfini hisobga olmaydi: link-preview botlar stream metadata olishi mumkin | worker.ts:33-38,143-146 | Bot bucket yoki `htmlLimitedBots` |
| H6-01 (+H5-07, H5-08, H9-03) | Low, CONFIRMED (toraytirilgan) | Toolchain qotirilmagan: `npm ci` npm 10 da yiqiladi (lock npm 11 da yozilgan); engines `>=20`, test:auth ≥22.13 talab qiladi | package.json:43-45; package-lock.json (`@swc/helpers`); README.md:39 | `.nvmrc`=24, engines/`packageManager`, CI'da `NODE_VERSION` |
| H3-02 | Low | .gitignore'da audit/, D1 eksportlari, lokal DB, kalit fayllari, `.dev.vars.<env>` yo'q | .gitignore:1-39 | `/audit/`, `.dev.vars*`, `/*.sql`, `*.sqlite*`, `*.pem` va h.k. |
| H3-04 | Low | `NEXT_PUBLIC_SITE_URL` ikki manbada (.env.production va wrangler var) | .env.production:5; wrangler.jsonc:60; scripts/setup-bot.mjs:35-44 | Yagona manba |
| H3-05 (+H9-09) | Low | HTTP→HTTPS majburlanmagan; HSTS preload'siz, 3 joyda | worker.ts:44-46,123-138; public/_headers:4 | Always Use HTTPS + Min TLS 1.2; preload keyin |
| H3-06 | Low | logo.webp shaxsiy ism va Canva ID li XMP ni olib yuradi | public/assets/images/logo.webp | `exiftool -all=` |
| H9-08 | Low | Custom domenlar faqat dashboard'da; apex va www redirect'siz | wrangler.jsonc:22-24 | `routes` + `custom_domain`; www→apex 301 |
| H9-10 | Low | Kerakli sirlar deploy'da tekshirilmaydi; commit qilingan `vars` dashboard tahrirlarini ustiga yozadi | wrangler.jsonc:59-64; src/lib/cf.ts:13-17 | `secrets.required` yoki health'da boolean'lar |

### 4.7 Observability

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| H10-04 | Medium | Monitoring/alerting yo'q (uptime, 5xx, CPU 1102, D1 kvota, billing) | wrangler.jsonc:15-17; README.md:40-41 | Cloudflare Notifications + uptime monitor (3-bo'lim #5) |
| H10-02 | Medium | Telegram webhook xatolari ko'rinmaydi: 401 log qilinmaydi, callback xatolari yutiladi, getWebhookInfo kuzatilmaydi | src/app/api/telegram/webhook/route.ts:12; src/lib/telegram/updates.ts:116,123 | Throttled warn; davriy getWebhookInfo |
| H10-03 | Medium | Xato kuzatuvi yo'q (`instrumentation.ts`/`onRequestError` yo'q; klient xatolari konsolda qoladi) | src/app/global-error.tsx:14; src/app/[locale]/error.tsx:18; src/components/admission/ApplicationForm.tsx:62; src/components/contact/ContactForm.tsx:62 | `onRequestError` + Sentry yoki `sendBeacon` logger |
| H10-10 | Medium | Arizalar kelmay qolganini maktabga hech narsa bildirmaydi | src/app/admin/(panel)/page.tsx; src/app/api/admin/stats/route.ts | "Oxirgi ariza N kun oldin"; kunlik heartbeat |
| H10-05 | Low | Loglar tuzilmasiz, ray id yo'q; rate-limit xatosi logni to'ldirishi mumkin | src/lib/rate-limit.ts:41; worker.ts | JSON log helper + cf-ray |
| H10-06 | Low | `safe()` va admin handler'lar to'liq xato obyektini, Resend xom tanasini log qiladi | src/lib/utils.ts:143; src/app/api/admin/data/[collection]/route.ts:14; src/lib/email.ts:35 | `err.message` + kod; ~200 belgigacha |
| H10-08 | Low | Jim catch'lar infratuzilma xatosini yashiradi | worker.ts:80-85; src/lib/cf.ts:27-29; src/app/api/admin/settings/route.ts:57-61 | Throttled `console.warn` |
| H10-09 | Low | Turnstile noto'g'ri sozlansa barcha formalar 403, faqat bitta log qatori | src/lib/turnstile.ts:11-14; src/app/api/apply/route.ts:55-57 | `[turnstile]` alert; deploydan keyin sintetik submit |

### 4.8 Dependencies

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| H5-03 (+H6-02) | Medium | Next.js 15.5.28 da Worker runtime'ga tegishli 3 ta moderate advisory (15.5.29 chiqqan) | package.json:27; package-lock.json `node_modules/next` | `^15.5.29` + smoke |
| H5-06 | Medium | `@ducanh2912/next-pwa` 2024-09 dan beri qo'llab-quvvatlanmaydi; workbox/glob zanjirini qulflaydi | package.json:25; next.config.mjs:2,10-30 | Serwist'ga ko'chish yoki override; qarorni yozish |
| H5-01 | Medium | Build/dev zanjirida critical cross-spawn advisory (Windows, faqat build) | package-lock.json `node_modules/cross-spawn` 7.0.6 | Override `^7.1.2` |
| H5-02 | Medium | wrangler → miniflare orqali High `ws` advisory (dev-server) | package.json:41; package-lock.json `node_modules/ws` 8.21.0 | `wrangler` `^4.171.1` |
| H5-04 | Low | `@opennextjs/cloudflare` 1.20.13 orqada; override zaif glob 10.5.0 ni qotiradi | package.json:26,46-49 | `^1.20.20`, override'ni olib tashlash |
| H5-05 | Low | Faqat build'dagi moderate advisory zanjiri (terser, minimatch, typescript-eslint, eslint 8) | package-lock.json | Paket yangilash to'lqini |
| H5-09 | Low | Build vositalari `dependencies` da | package.json:24-31 | devDependencies'ga |
| H5-10 (+H6-03) | Low | ESLint 8 EOL, `next lint` deprecated, React 18, next-intl aniq pin | package.json:10,28-30,37 | Alohida major yangilashlar |

### 4.9 Testlar

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| H7-01 (+H7-02) | Medium, CONFIRMED | /api/apply, /api/send-message, admin CRUD, upload, media key/sniff funksiyalarida avtomatik test yo'q | src/lib/db/admin-crud.ts:109-149; src/app/api/admin/upload/route.ts:15-23; src/lib/media.ts:26-28; src/app/api/{apply,send-message}/route.ts | Ikkinchi suite: R2 shim, Turnstile/Resend mock, table testlar |
| H7-03 | Medium, CONFIRMED | worker.ts (kesh kaliti, invalidatsiya, nonce) test qilinmagan | worker.ts:78-175 | Fake `caches.default` + `.open-next/worker.js` mock; V1C-01 testi |
| H7-08 | Medium | schema.ts ustunlari migratsiyalarga mosligi test qilinmaydi | src/lib/db/schema.ts:35-155; migrations/0001_init.sql | `PRAGMA table_info` + create/list round-trip |
| H1-06 | Low | Auth suite data/settings/stats/upload guard'larini, expiry'ni, revoke'ni, kesh istisnosini qotirmaydi | scripts/test-auth.cjs:350-439; worker.ts:94-101 | Route inventari 401/403, expiry, `isCacheable` testlari |
| H7-05 | Low | "Bir marta iste'mol" testi haqiqiy D1 poygasini aniqlamaydi (sinxron shim) | scripts/test-auth.cjs:44-48,309-318 | Shim yield qilsin; V1C-05 holati |
| H7-06 | Low | Bot moduli 16 testdan 15 tasida mock, webhook secret ham | scripts/test-auth.cjs:101-117,277-290 | Haqiqiy bot.ts + HMAC bilan 401 testlari |

### 4.10 Ishga tayyorlik/maxfiylik

| ID | Severity | Sarlavha | Joyi | Tuzatish (qisqa) |
|---|---|---|---|---|
| H3-01 (+H3b-01) | Medium, NEEDS-RUNTIME | Eski Firebase/Vercel/ImageKit — 2.2-bo'limga qarang | git tarixi `bcb6112:js/firebase-config.js:12-20` | 2.2-bo'lim |
| H11-02 | Medium | Uchinchi tomon qabul qiluvchilar (Resend, Turnstile, Google Maps iframe) oshkor qilinmagan | src/app/[locale]/contact/page.tsx:114-125; src/lib/email.ts:21-35; src/components/ui/Turnstile.tsx:14-15 | Privacy sahifasida sanash (H11-01 bilan) |
| H11-03 (+H9-06) | Medium | Runbooklar yo'q: sir rotatsiyasi, Telegram break-glass, buzilgan admin, rollback, incident, DSR | README.md (runbook yo'q); wrangler.jsonc:63-64 | `docs/RUNBOOK.md` sinovdan o'tgan buyruqlar bilan |
| H11-05 | Medium | Sayt bo'sh rekvizitlar bilan ishga tushadi (settings `{}`); go-live checklist yo'q | migrations/0001_init.sql:126; src/app/[locale]/contact/page.tsx:34-41; src/components/layout/Footer.tsx:15-18 | Checklist; bo'sh settings'da dashboard ogohlantirishi |
| H11-06 | Low | Eskirgan Firebase/Vercel/ImageKit hujjatlari; README Node 20+ | docs/superpowers/**; IMPROVEMENT_PLAN.md:138-189; README.md:39 | Arxivlash / "tarixiy" banner |
| H11-07 | Low | Env namuna fayllarida bo'shliqlar (RESEND_FROM yo'q) | .dev.vars.example:1-10; .env.production:1-3 | Nomlarni qo'shish, majburiyligini belgilash |
| H11-08 | Low | Saqlash muddati va PII ni kim ko'rishi haqida yozma bayonot yo'q; panel delete — yagona DSR jarayoni | src/app/admin/(panel)/applications/page.tsx:69-78,202 | Privacy va runbook'da rollar, muddat, o'chirish tartibi |

## 5. NEEDS-RUNTIME

Hech biri prod'da emas: staging, `wrangler dev` yoki egasining konsolida. Birinchi 7 tasi ishga tushirishdan oldin.

| ID | Nimani tekshirish | Qanday | Natijaga ko'ra |
|---|---|---|---|
| H3-01 (+H3b-01) | Eski Firebase `alxorezmiy-school`, Vercel, ImageKit holati | Firebase konsol: Firestore/Storage rules, Email/Password sign-up, Auth foydalanuvchilari; GCP: `AIza***` kaliti cheklovlari, SA kalitlari; Vercel: loyiha, `*.vercel.app`, env; ImageKit/Resend kalitlari | Ochiq → Critical, PII incident; noma'lum → Medium; o'chirilgan → Low |
| V3S-02 | Siteverify noto'g'ri `remoteip` ni rad etadimi | Staging'da IPv6-only klientdan ikkala formani yuborish, Workers Logs'da `[turnstile] rejected` | Rad etsa → High; oddiyroq: 1 qatorli tuzatishni chiqarish |
| H4-01 | Tarif va kvota xatti-harakati | Dashboard: Workers & Pages → Plans, D1 "rows written"; hujjat/staging: yozish kvotasi tugasa o'qishlar ham bloklanadimi | Paid → Low; Free → yozma qabul + WAF |
| V3C-03 (+H10-01) | Email yetkazilishi | `wrangler secret list` (4 sir); test ariza va xabar har bir `ADMIN_EMAIL` ga keladimi | Kelmasa — launch to'xtatiladi |
| H4-05 | Prod sxemasi | `wrangler d1 migrations list --remote` — 0002 qo'llanganmi | Yo'q bo'lsa: migrate → deploy → `admin:create` |
| Turnstile fail-closed (V3-S taxmini) | Prod'da `NODE_ENV === 'production'` | Staging'da `TURNSTILE_SECRET_KEY` siz forma rad etilishi kerak | Rad etilmasa — High |
| H3-05, H9-08 | Zone sozlamalari | Always Use HTTPS, Min TLS, apex/www, barcha `*.alxorezmiy.uz` subdomenlar HTTPS | Preload faqat hammasi HTTPS bo'lsa |
| V1C-01 | Yakuniy platforma isboti (ixtiyoriy, ~5 daq) | Staging: build A deploy, `/uz` ×2 (`X-Edge-Cache: HIT`); shu commitni qayta deploy; `/uz` (eski HTML); undagi `css/*.css` va `webpack-*.js` → 404 | Tuzatishdan keyin 404 bo'lmasligi kerak |
| V3S-01 | Haqiqiy CPU vaqti | Staging workerd'da ~80 KB nuqtali email bilan send-message POST, billed CPU-ms | Tuzatishni tasdiqlash |
| V1C-02 (+L1-01) | Degraded sahifa keshlanishi | Staging'da cache miss paytida D1 xatosini simulyatsiya; status kodi va `X-Edge-Cache` | 200 + saqlansa — tuzatish ishlamagan |
| V1S-04, H8-01 | `Link` hreflang header | Cache MISS'da `X-Forwarded-Host: evil.example` bilan `/uz`, keyin toza so'rov; prod javobida next-intl `Link` bormi | Begona host keshda bo'lsa — darhol tuzatish |
| V1S-06 | Limiter binding'lari | Deploy qilingan Worker'da `LOGIN_LIMITER`/`FORM_LIMITER` bormi | Yo'q bo'lsa jim fallback |
| V1C-06, H10-02, H2-10, H1-02(c) | Telegram webhook xatti-harakati | Staging bot: botni bloklash/flood → 503 va `pending_update_count` (`bot:check`); token rotatsiyasi `bot:setup` siz; BotFather `/revoke` dan keyin eski webhook | Runbook'ga natijani yozish |
| V4-S taxminlari | Admin PII keshlanmasligi | Generatsiya qilingan `public/sw.js` da `/admin` HTML/RSC runtime caching yo'q; admin sahifalari `Cache-Control: no-store` (bfcache) | Aks holda logout'dan keyin PII ko'rinishi mumkin |
| V2-S taxminlari | Media va settings holati | Prod'da `NEXT_PUBLIC_MEDIA_URL` bo'sh; read-only D1 so'rovi: settings'da non-https/`javascript:` qiymat yo'q | Aks holda media himoyasini qayta ko'rib chiqish |
| V3-C A3/A4 | Header va xato statuslari | `public/_headers` `.open-next/assets` ga ko'chiriladimi; `news/[id]` xatosi 500 qaytaradimi | 200 bo'lsa xato sahifa keshlanadi |
| V3C-01 | `reloadOnOnline` default | `grep -rn reloadOnOnline node_modules/@ducanh2912/next-pwa/dist` yoki build chunk'da `online` → `location.reload` | Tuzatish baribir S |
| L2-01 (+V3C-17), H2-04 | Image Transformations | Zone'da yoqilganmi; build muhitida `NEXT_PUBLIC_IMAGE_RESIZING`; yoqilgan bo'lsa o'chirilgan rasm `/cdn-cgi/image/…` orqali `cf-cache-status: HIT` | Qarorga ko'ra |
| H3-03, H6-01 | Deploy mashinasi | `.env`/`.env.local` da non-public kalitlar; `cf:build` dan keyin `.open-next/cloudflare/next-env.mjs`; Workers Builds'ning default Node/npm | `NODE_VERSION` ni o'rnatish |
| H10-04 | Mavjud alertlar | Notifications, Logpush, Health Checks, uptime monitor, Workers Logs retention | Yo'q bo'lsa — 3-bo'lim #5 |
| V1C-03, H1-05 | Soat farqi | Qurilma soati +5 daq va +12 soat bilan login | Darhol "expired" yoki cookie yo'q |
| V1C-08, V1C-10, H2-09 | Qurilmalar | iOS ≤15 Safari'da login/cancel; Telegram Desktop'siz PC; kam xotirali Android'da tab tashlanishi | UX tuzatishlari ustuvorligi |
| V1C-14 | Botlar uchun metadata | Brauzer UA va `facebookexternalhit/1.1` bilan news sahifasi; `og:title` head'dami | Body'da bo'lsa — kalitga bot bucket |
| V2C-11, V2C-13 | Media proksi | HEAD, `If-None-Match`, Range; bir nechta parallel ~10 MB upload | 128 MB limit xatosi |
| V4aC-03, V4bC-03, V4aC-08, V4aC-11 | Admin editor | Throttling/offline'da saqlash; saqlash davomida rasm almashtirish; buzilgan achievement; EXIF Orientation=6 JPEG | Ustuvorlikni oshirish |
| L3-05, L1-03, L3-12, H8-12 | Brauzer tekshiruvlari | 375px admin ro'yxati; /uz/contact xarita pini; galereya accessible name; SW o'chiq brauzer | – |
| V3C-15 | Honeypot noto'g'ri ijobiylari | Bir hafta PII'siz log | Ko'p bo'lsa maydon nomini o'zgartirish |
| H4-02 | Restore jarayoni | Nusxa DB'da Time Travel restore mashqi | Runbook'ga |
| H5-03 (ixtiyoriy) | Advisory qo'llanilishi | `npm audit --json` matni (GHSA-f3mh-rxg3-f5g2, GHSA-pc58-hwjq-p385) | Next bump bilan ahamiyatsiz |
| H3b taxmini | GitHub repo ko'rinishi | Public/private | Public bo'lsa H3-02 (audit/ commit) muhimroq |

## 6. Qamrov va cheklovlar

**Audit qilingan:**
- 24 unit: vertikal xavfli zonalar alohida xavfsizlik (S) va to'g'rilik (C) linzalari bilan — V1 (auth/Telegram/edge), V2 (admin API + data), V3 (ommaviy endpoint'lar, render sink'lar, config), V4 (admin UI; C ikkiga bo'lingan: V4a, V4b); past xavfli L1 (ommaviy sahifalar + i18n), L2 (ommaviy komponentlar), L3 (stillar); gorizontal H1–H11 + H3b. Oldidan MAP, keyin VER-01/VER-02 va 4 domen xulosasi.
- Kod fayllari: **154/154 to'liq o'qilgan** (ts/tsx/mjs/cjs/sql/css, ~19.5k qator; `audit/coverage/*.txt` da 160 ta noyob yo'l, qo'shimcha: `src/messages/*.json`, `wrangler.jsonc`, `public/_headers`). Xavfli zonadagi har bir fayl kamida 2 unitda (S+C) o'qilgan.
- Gorizontal sohalar: auth e2e, muhim oqimlar e2e, sirlar/config/header'lar/git tarixi (unshallow'dan keyin to'liq: 7 ref, 145 commit, 996 blob; sir topilmadi), D1 sxema/indeks/restore, dependencies, build/test dinamik, testlar, frontend/a11y/SEO, infra/deploy, observability, ishga tayyorlik/maxfiylik.
- Dinamik tekshiruvlar: `npm ci` (npm 10.9.9 da FAIL, npm 11.19.1 da PASS), scratch nusxada `npm install`, lint (0), typecheck (0 xato), `test:auth` 16/16, `next build` 44 s, `cf:build` 64 s (Worker ~1.1 MB gzip), `prettier --check` (24 fayl FAIL), `npm audit` (lock-only), bundle/source-map tekshiruvi; lokal `wrangler dev` + Playwright (375/1280 px, 7 route, skrinshotlar `audit/logs/H8-*.png`); VER-01: bir xil manbadan ikki build (chunk determinizmi), `npm ci --dry-run` ikki npm bilan; VER-02: regex vaqti, lokal D1 da login uchun yozilgan qatorlar, `remoteip` qiymati.

**Audit qilinmagan / cheklovlar:**
- Production'ga kirish yo'q: Cloudflare dashboard (tarif, alertlar, Logpush, zone TLS, custom domenlar, o'rnatilgan sirlar), prod D1 holati (migratsiyalar, settings), Resend domeni tekshirilmagan.
- Hech qanday tashqi servisga so'rov yuborilmagan (Telegram, Turnstile siteverify, Resend, Firebase/Vercel/ImageKit); bu servislar xatti-harakati hujjatlardan olingan (V3S-02, V3C-03, V1C-06, H1-02 ehtiyotkor yozilgan). Cloudflare limitlari verifikator xotirasidan, onlayn qayta tekshirilmagan.
- `npm ci` lockfile npm 11 da yozilgani uchun npm 10 da yiqildi; H6 scratch nusxada `npm install` bilan davom etdi (repo lock'i o'zgarmadi), VER-01 npm 11 da o'tishini ko'rsatdi. `wrangler deploy --dry-run` bajarilmagan; Worker hajmi gzip bo'yicha baholangan.
- Eski Firebase/Vercel/ImageKit infratuzilmasi tekshirilmagan (faqat git tarixidan) — H3-01 NEEDS-RUNTIME.
- Huquqiy masalalar (H11-*, H4-03, H4-04) kod auditi emas va yuridik maslahat emas; yakuniy talqin — maktab yuristi.
- Shallow clone muammosi hal qilingan: orkestrator read-only `git fetch --unshallow` qildi, H3b to'liq tarixni skanladi. gitleaks/trufflehog o'rnatilmagan — maxsus regex va entropiya skanerlari ishlatildi.
- Ba'zi vertikal unitlarda `node_modules` yo'q edi: Next.js/next-intl/OpenNext/next-pwa xatti-harakati hujjatlardan (V1S-04, V1C-08, V1C-14, V3C-01, V2C-11 ishonchliligi pastroq).
- H8 runtime: lokal D1 bo'sh (faqat bo'sh holatlar ko'rildi), D1-down statik baholangan, Turnstile oflayn yuklanmadi, image resizing va edge cache lokal yo'q, SW bloklangan, formalar yuborilmagan. Staging yo'q.
- Auditdan tashqari: `node_modules`, `.next`/`.open-next`, `.claude/skills/**`, `public/assets` binarlari (logo metadata'dan tashqari); `package-lock.json` faqat dependency sohasi uchun; `docs/superpowers/**` faqat grep.
- Verifikatsiya faqat 19 kanonik topilmani qamradi; qolgan 153 tasining severity'si — auditor bahosi. GitHub repo ko'rinishi noma'lum. Ba'zi qator raqamlari bir necha qatorga siljigan bo'lishi mumkin (README plan qatori qayta tekshirildi: README.md:40-41).

## 7. Ilova

### (a) Rad etilgan / olib tashlangan topilmalar va tuzatilgan da'volar
- **To'liq REFUTED: 0** (VER-01 0/7, VER-02 0/12).
- **Olib tashlangan (withdrawn):** H6-05 (barcha ommaviy sahifalar dinamik SSR — nonce CSP tufayli ataylab; kuzatuv) va H6-06 (next-intl extractor webpack ogohlantirishi — upstream, prod ta'siri yo'q). Mualliflarning o'zi nuqson emas deb yozgan. L2-07 kuzatuv sifatida Low/ixtiyoriy qoldirildi.
- **Tuzatilgan sub-da'volar:**
  - V1C-01: "kod o'zgargan deploy" → HAR deploy (bir xil manbadan ikki build'da 70 statik fayldan 25 tasi farq qiladi, CSS ham); `cache_version` bump faqat vaqtinchalik chora (rollback va rollout poygasini qamramaydi).
  - H6-01: "lockfile umuman sinxron emas" rad etildi — npm 11.19.1 da `npm ci` o'tadi; muammo faqat npm ≤10 → High→Low; tuzatish "qayta generatsiya" emas, toolchain'ni qotirish.
  - H7-04: "deploy lint/typecheck qilmaydi" rad etildi (`next build` ichida bor); faqat `test:auth` va clean-tree gate yo'q.
  - H7 coverage jadvali: `rate-limit.ts` tranzitiv yuklanadi (lekin assert yo'q).
  - H10-01 / V3C-03 tuzatish (c) "dashboard badge" allaqachon bor (src/lib/db/admin-crud.ts:285-286; src/app/admin/(panel)/page.tsx:31-32); D1 insert email'dan oldin, ma'lumot yo'qolmaydi.
  - V1S-01: prompt allaqachon "Bu men emas" deydi; yetishmayotgani "bu raqamni hech kim so'ramaydi" ogohlantirishi; 1-tuzatish (ko'proq tugma/yozilgan kod) faqat ko'r bosishni yo'qotadi, uzatilgan kod baribir ishlaydi.
  - V1S-02: tuzatish noto'g'ri raqamda ham so'ragan sessiyani o'chirishi kerak.
  - H1-01: alohida `TELEGRAM_WEBHOOK_SECRET` kam foyda (token bilan bir xil sir omborida); WAF IP qoidasi va BotFather egaligi kuchliroq.
  - H1-03: owner roli 1–3 adminli maktab uchun ixtiyoriy.
  - H4-01: ~8 emas, ~4.9 qator/so'rov (lokal o'lchov), xulosa o'zgarmaydi; login'dagi Turnstile yolg'iz Free DoS ni hal qilmaydi.
  - H4-03: oldingi Firebase stek ham PII ni chet elda saqlagan → kod emas, qaror gate'i.
  - V2C-04: "faqat to'g'ridan-to'g'ri API orqali" noto'g'ri — UI'dan ham (V4aC-09).
  - V3S-02: "arizalar jim yo'qoladi" oshirilgan — foydalanuvchi 403 xabarini ko'radi.
  - V3S-01: Medium → Paid'da High; Free'da so'rov ~10 ms da to'xtatiladi.
  - V1C-02: M "degraded flag" o'rniga S variant bor (rethrow yoki qisqa TTL).
  - H3b-01: alohida Low bahosi H3-01 ga birlashtirilib bekor qilindi.

### (b) Ziddiyatlarni hal qilish
1. **V3C-02 va V1C-01 → bitta topilma: V1C-01, High, S.** VER-01 to'liq tekshiruv o'tkazgan va yangi dalil keltirgan (ikki build'da chunk/CSS nomlari farqi), VER-02 esa V3C-02 ni faqat bir qatorda "Medium ko'rinadi" deb o'tgan va taklif qilgan tuzatishi (deploy'da bump) VER-01 tomonidan yetarsiz deb ko'rsatilgan. Tuzatish S va har deployni qamraydi, shuning uchun relizga kiritiladi; eng kechi muddat — 2-prod deploy (oraliqda har deploydan keyin `cache_version` bump).
2. **H11-01 → High.** O'zbekistonning "Shaxsga doir ma'lumotlar to'g'risida"gi qonuni ma'lumot subyektining (voyaga yetmagan uchun — qonuniy vakilining) roziligini va qayta ishlash maqsadi haqida xabardor qilishni talab qiladi; formalar bola ismi va ota-ona telefonini hech qanday xabarnoma va rozilik qayd qilinmasdan yig'adi, rozilsiz yig'ilgan yozuvlarni esa orqaga qarab "rozilashtirib" bo'lmaydi — qabul mavsumida har bir ariza bilan muammo kattalashadi. Tuzatish arzon (M: bitta sahifa + checkbox + ustun) va to'liq jamoa nazoratida, shuning uchun "chiqishdan oldin tuzatish" mezoni bajariladi; VER-01 ning "H4-03 Medium, shuning uchun bu ham Medium" argumenti mustaqil asos emas va hisobga olinmadi.
3. **H4-03 → High (qaror gate'i, kod blokeri emas).** 27¹-modda fuqarolarning internet orqali qayta ishlanadigan ma'lumotlarini O'zbekistondagi ro'yxatdan o'tgan bazalarda saqlashni aniq talab qiladi, subyektlar voyaga yetmaganlar, operator — davlat ixtisoslashtirilgan maktabi, chet eldagi har bir yozuv (Time Travel va Resend nusxalari bilan) qaytarib bo'lmaydigan ekspozitsiya — bu High uchun yetarli. Ammo texnik yechim L hajmli va ekspozitsiya oldingi Firebase holatiga teng, shuning uchun reliz faqat direktor/yuristning yozma qarori (qabul / minimallashtirish / lokal saqlash) bilan bloklanadi; VER-02 ning "H11-01 High bilan izchil" argumenti mustaqil asos emas va hisobga olinmadi.
4. **V3S-01 severity tarifga bog'liq:** 5-shart Workers Paid'ni talab qilgani uchun High. Maktab yozma qabul bilan Free'da qolsa Medium bo'ladi, lekin 1 qatorli tuzatish baribir chiqariladi.
5. **V3S-03 va V3C-06 (tekshiruv tartibi):** 16 KB tana chegarasi va chiziqli regex'dan keyin parse/validatsiya arzon, shuning uchun tartib: same-origin → Content-Length chegarasi → parse → honeypot → uzunlik + regex → `rateLimit` → Turnstile → D1.
6. **Email klasteri kanonigi:** ops xulosasida H10-01 lokal kanonik edi; VER-01 bo'yicha kanonik — V3C-03 (Medium). H10-01 (+H11-04) va V3S-08 unga birlashtirildi, H10-01 ning logging tuzatishi V3C-03 tuzatishiga qo'shildi.
7. **Audit izi:** V2S-01 (VER-02 kanonigi) va H10-07 birlashtirildi; login/approve/deny/admin add-remove hodisalari V2S-01 tuzatishiga qo'shildi. Phishing yo'li uchun kanonik V1S-01 (H1-03, V2S-01, H1-04 bilan kesishadi); adminlarga xabar kodi umumiy.

### (c) Dublikatlar xaritasi (kanonik ← birlashtirilgan)

| Kanonik | Birlashtirilgan | Daraja |
|---|---|---|
| V1C-01 | V3C-02 | global (VER-01) |
| H4-01 | H9-07 | global (VER-02) |
| V3C-03 | V3S-08; H10-01 (o'zi H11-04 ni o'z ichiga olgan) | domen ichi + global (VER-01) |
| V1C-02 | V1C-04; L1-01 | domen ichi + global (VER-02) |
| V2S-01 | H10-07 | global (VER-02 kanonigi) |
| V2C-03 | V2S-05 | global (aynan bir xil sabab va tuzatish) |
| V2C-04 | V4aC-09; V4S-02 | domen ichi + global (required/range server'da) |
| V2C-12 | H8-08 | global |
| H4-04 | H9-11 | global (bitta `scheduled()` tuzatish) |
| V1S-05 | V1C-13; V3S-07 ning kesh-kalit qismi (+V3C-09) | domen ichi + qisman global (V3S-07 `limit`/locale qismi bilan qoladi) |
| V1C-06 | V1S-03 | domen ichi |
| V4bC-01 | V4aC-02 | domen ichi |
| V2C-09 | V4aC-05 | domen ichi |
| V3S-02 | V3C-04 | domen ichi |
| V3S-05 | V3C-07 | domen ichi |
| V3S-07 | V3C-09 | domen ichi |
| L2-01 | V3C-17 | domen ichi |
| H8-10 | V3C-16 | domen ichi |
| H3-01 | H3b-01 | domen ichi |
| H6-01 | H5-07, H5-08, H9-03 | domen ichi |
| H5-03 | H6-02 | domen ichi |
| H5-10 | H6-03 | domen ichi |
| H9-02 | H6-04 | domen ichi |
| H7-01 | H7-02 | domen ichi |
| H9-01 | H7-04 | domen ichi |
| H9-04 | H7-07 (sxema-drift qismi → H7-08) | domen ichi |
| H11-03 | H9-06 | domen ichi |
| H3-05 | H9-09 | domen ichi |

Hisob: xom 208 − 25 (domen ichi) − 9 (global: V3C-02, H9-07, H10-01, L1-01, H10-07, V2S-05, V4S-02, H8-08, H9-11) − 2 (olib tashlangan: H6-05, H6-06) = **172**.

Bog'liq, lekin birlashtirilmagan klasterlar (sababi yoki tuzatishi farq qiladi): media lifecycle (V2C-01, V2C-02, V4bC-03, V2S-02, V4S-01, H8-11); webhook (V1C-06, H10-02, H2-10, V1C-07); huquqiy (H11-01, H11-02, H11-08, H4-03, H4-04, H3-01); admin users (H1-03, H1-04, V2S-06, V2C-10); runbook (H11-03, H1-02, H4-02, H4-05); kvota/DoS (H4-01, V1S-05, V1S-06, V3S-06, V2C-12); rasm qayta ishlash (V2S-04, V4aC-11); testlar (H7-01, H7-03, H1-06); timeout (V4aC-03, V3C-11); sana zonasi (V4aC-07, V3C-10).

### (d) Audit fayllari
- `audit/BRIEF.md` — barcha agentlar uchun qoidalar va severity ta'riflari; `audit/STATE.md` — reja, unitlar, taxminlar, cheklovlar, qamrov.
- `audit/MAP.md` — arxitektura xaritasi (228 qator).
- Findings (unit — linza/soha — C/H/M/L, filed holatida):
  - `audit/findings/V1-S.md` — V1 auth/Telegram/edge, xavfsizlik — 0/0/2/4
  - `audit/findings/V1-C.md` — V1, to'g'rilik/ishonchlilik — 0/1/3/11
  - `audit/findings/V2-S.md` — V2 admin API + data, xavfsizlik — 0/0/1/5
  - `audit/findings/V2-C.md` — V2, to'g'rilik — 0/0/1/12
  - `audit/findings/V3-S.md` — V3 ommaviy endpoint'lar/render/config, xavfsizlik — 0/0/2/6
  - `audit/findings/V3-C.md` — V3, to'g'rilik — 0/0/4/13
  - `audit/findings/V4-S.md` — V4 admin UI, xavfsizlik — 0/0/0/2
  - `audit/findings/V4a-C.md` — V4a admin UI (applications, messages, news, teachers, faq, admin-api), to'g'rilik — 0/0/2/9
  - `audit/findings/V4b-C.md` — V4b admin UI (gallery, olympiad, settings, users, components/admin), to'g'rilik — 0/0/1/4
  - `audit/findings/L1.md` — ommaviy sahifalar + i18n — 0/0/1/5
  - `audit/findings/L2.md` — ommaviy komponentlar — 0/0/1/6
  - `audit/findings/L3.md` — stillar/CSS a11y — 0/0/6/9
  - `audit/findings/H1.md` — auth e2e — 0/0/3/3
  - `audit/findings/H2.md` — muhim oqimlar e2e — 0/0/0/10
  - `audit/findings/H3.md` — sirlar/config/header'lar/git tarixi (shallow) — 0/0/1/5
  - `audit/findings/H3b.md` — to'liq git tarixi (unshallow) — 0/0/0/1
  - `audit/findings/H4.md` — D1 ma'lumotlar bazasi — 0/0/3/3
  - `audit/findings/H5.md` — dependencies — 0/0/4/6
  - `audit/findings/H6.md` — build/lint/typecheck/test (dinamik) — 0/1/1/4
  - `audit/findings/H7.md` — testlar va `test-auth.cjs` qamrovi — 0/3/3/2
  - `audit/findings/H8.md` — frontend/a11y/SEO (runtime) — 0/0/1/13
  - `audit/findings/H9.md` — infra/deploy — 0/0/5/7
  - `audit/findings/H10.md` — observability — 0/1/4/5
  - `audit/findings/H11.md` — ishga tayyorlik/maxfiylik — 0/1/4/3
- `audit/verification/01.md` — VER-01: barcha High (7): 7 CONFIRMED.
- `audit/verification/02.md` — VER-02: 12 Medium eskalatsiya: 10 CONFIRMED, 2 NEEDS-RUNTIME, 4 tasi High ga.
- `audit/summary/auth-security.md` (32: 0/2/7/23), `audit/summary/data-backend.md` (42: 0/2/4/36), `audit/summary/public-frontend.md` (61: 0/2/12/47), `audit/summary/ops-readiness.md` (48: 0/1/22/25) — domen ichi de-dup'dan keyingi oraliq xulosalar.
- `audit/coverage/*.txt` — vertikal unitlar va H7 uchun to'liq o'qilgan fayllar ro'yxati.
- `audit/logs/` — H3/H3b (sir va tarix skanlari, env inventari), H4 (sxema/EXPLAIN, restore simulyatsiyasi), H5 (npm audit/ls/outdated/view), H6 (install, lint, typecheck, test, build, cf:build, hajmlar, prettier), H7 (test-auth), H8 (skrinshotlar 375/1280 px, `H8-runtime.json`, `H8-wrangler-dev.log`), VER-01 (npm ci dry-run, chunk determinizmi, test qamrovi), VER-02 (regex vaqti, D1 login qatorlari, remoteip, Medium ro'yxati).
