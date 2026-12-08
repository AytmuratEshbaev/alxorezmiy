# H3b — Horizontal: secrets in the FULL git history (follow-up to H3)

- **Unit / lens:** H3b, secrets and personal data across the full, unshallowed git history (horizontal).
- **Scope:** every object reachable from every ref.
  - Refs scanned (7): `refs/heads/main`, `refs/heads/ccr-6a95b536-7a5o7i`, `origin/main`, `origin/ccr-6a95b536-7a5o7i` (all at `d48e458`), `origin/feat/certificates` (`9ad598f`), `origin/feat/redesign` (`56f4dd6`), `origin/migrate/cloudflare` (`ef3ae82`).
  - No tags, stash or notes exist. `.git/shallow` is gone.
- **Volume:**
  - 145 unique commits (`git rev-list --all`), from root `f495086` (2026-05-07) to `56f4dd6` (2026-11-23).
  - 1955 reachable objects, including 996 blobs. That equals the unique packed objects; `git fsck --unreachable/--dangling` finds 0.
  - **New compared with H3:** 80 commits and 432 blobs. These are the 77 commits before `bcb6112` plus the 3 unmerged branch commits `9ad598f`, `7082106`, `56f4dd6`. Every blob was scanned anyway, not only the new ones.
- **Tools:** read-only git plumbing only:
  - `git rev-list --all --objects`, `git cat-file --batch/--batch-check`
  - `git log --all --no-renames -p/-G/-S/--name-only/--diff-filter=A/--find-object`
  - `git grep <rev>` per revision, `git fsck --no-reflogs`, `git branch -a --contains`
  - Two Python regex/entropy scanners over every blob (run with `python3 -I`, output masked)
  - `rg`, `identify`, and a PNG chunk reader for image metadata

  gitleaks and trufflehog are not installed. Nothing was installed, and no network request was made.
- **Patterns used:**
  - **Private keys and service accounts:** PEM `-----BEGIN … PRIVATE KEY-----`; service-account `"private_key"`, `"private_key_id"`, `"client_email"`, `"type":"service_account"`.
  - **Google and Firebase:** `AIza[0-9A-Za-z_-]{35}`, `GOCSPX-`, `ya29.`, `1//0…`.
  - **ImageKit:** `private_[A-Za-z0-9+/=]{16,}`, `public_…`.
  - **Telegram:** bot token `\d{8,10}:AA[\w-]{30,}`, plus a looser `\d{6,12}:[\w-]{30,}`; `api.telegram.org/bot<digits>`; `telegram_id/chat_id` + digits; `t.me/…`.
  - **Resend:** `re_[A-Za-z0-9_]{16,}`.
  - **Turnstile:** `0x4AAAAAAA…`, plus the `1x/2x/3x000…AA` test keys.
  - **Vercel:** `vcp_/vci_/…`, `VERCEL_(TOKEN|ORG_ID|PROJECT_ID)=`.
  - **Cloudflare:** `(CLOUDFLARE|CF)_(API_TOKEN|API_KEY|ACCOUNT_ID)=`, `account_id` with 32 hex characters.
  - **Tokens and hashes:** JWT `eyJ….eyJ….…`; bcrypt `$2?$`, `$argon2`, `pbkdf2[_:$]`.
  - **Other providers:** GitHub `ghp_/github_pat_`, AWS `AKIA/ASIA`, Slack `xox?-`, Stripe `[sr]k_live/test_`, `sk-`/`sk-ant-`.
  - **URLs:** credentials in URLs (`scheme://user:pass@`), `Bearer …`, `?token=/key=/secret=/sig=/password=` query parameters.
  - **Email services:** SMTP, nodemailer, gmail, EmailJS (`service_/template_/user_`).
  - **Generic assignments:** `secret|password|api_key|token|private_key|client_secret|access_key = "literal"`, `KEY=literal` env lines, `parol/password/пароль: value`.
  - **High entropy:** hex strings of 32–64 characters; strings of 20+ characters with letters and digits and Shannon entropy of 4.0 or more.
  - **File names, every path ever added (326):** `.env*`, `.dev.vars*`, `*.pem/*.key/*.p12`, `service*account*`, `credential*`, `*.sql/*.csv/*.xlsx/*.db/*.sqlite`, `dump/backup/export`, `.vercel`, `.firebaserc`, `firebase.json`, `*.rules`, `.npmrc`, `id_rsa`.
  - **Personal data:** `+998…` phone numbers, e-mail addresses, commit identities, binary blobs (EXIF/XMP).
  - **Commit messages:** the same patterns.
- **Raw outputs (masked):**
  - `audit/logs/H3b-refs.txt`: refs, counts, list of the 80 newly covered commits
  - `audit/logs/H3b-history-paths.txt`: all 326 paths, the sensitive-name filter, binary blobs
  - `audit/logs/H3b-pattern-hits.txt`: every regex and entropy hit, masked
  - `audit/logs/H3b-pii-and-messages.txt`: phones, e-mails, identities, image metadata, commit-message scan

## Assumptions
- "Secret" means a credential that grants access: a private key, API key with write or admin capability, bot token, password or password hash, session secret. Values that are public by design are classified separately and not counted as leaked secrets: the Firebase web `apiKey`, the ImageKit **public** key, the Turnstile **site** key, the Google Search Console verification token, the GA measurement ID and the D1 `database_id`.
- **GitHub visibility of `github.com/AytmuratEshbaev/alxorezmiy` is UNKNOWN from local data.** There are no README badges or visibility hints. `package.json` `"private": true` is only the npm publish flag. History shows a merged GitHub PR #1 (`8c33b91`) and a second contributor pushing branches. The risk ratings below assume the repo **may be public**.
- Whether a credential is still valid was judged from context only. Nothing was validated against Firebase, Vercel, ImageKit, Resend, Telegram or Cloudflare.
- The seed names in `admin/js/seed.js` are fabricated. Two things support this: the commit message of `d0c38d2` ("Add seed page with **placeholder** data"), and the generic names, which come with no contact details.

## Unread files
- none. All 996 reachable blobs and all 145 commit messages were scanned by pattern. Files around every hit were read in context.

## Checked — no issue found
- **No credential was ever committed, on any branch, in any of the 145 commits.** Zero hits in all 996 blobs (including `.claude/skills/**`, which is third-party) for:
  - PEM private keys and service-account JSON (`private_key`, `client_email`, `service_account`)
  - ImageKit `private_…`, Telegram bot tokens, Resend `re_…`
  - Turnstile secret keys (the only `0x4A***` value is the 24-character **site** key in `.env.production`)
  - Vercel or Cloudflare tokens and Cloudflare account IDs
  - JWTs, bcrypt, argon2 or PBKDF2 hash literals
  - AWS, GitHub, Slack, Stripe or OpenAI/Anthropic keys
  - credentials or tokens inside URLs, and `Bearer` literals

  All 16 `password`/`parol` hits are code identifiers. Example: `scripts/create-admin.mjs:53/58` reads `process.env.ADMIN_PASSWORD` or asks for it with a hidden prompt. The only stored-hash literal is the test dummy `'old-hash'` in `scripts/test-auth.cjs`.
- **Secrets were always read from environment variables, never committed.** This covers:
  - legacy Vercel functions `api/imagekit-auth.js` (`f495086`→`069e788`) and `api/send-message.js` (`39e59fb`→`069e788`): `IMAGEKIT_PRIVATE_KEY`, `RESEND_API_KEY`, `ADMIN_EMAIL`
  - `src/lib/firebase/admin.ts` (`e189ac1`, `83b90db`): `FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY`
  - the Cloudflare era: `wrangler secret`

  The templates `.env.local.example` (`fe01fa2`) and `.dev.vars.example` (`8a140ae`, `c331180`) only ever had empty values. `vercel.json` (all 7 revisions) has headers and rewrites, no `env`. `next.config.mjs` (all revisions) has no `env:` block.
- **`.gitignore` ignored `.env`, `.env.local`, `.env.*.local` and `.vercel` from the root commit `f495086` on.** None of these was ever added: `.env`, `.env.local`, `.dev.vars`, `*.pem`, `*.key`, `serviceAccount*.json`, `.firebaserc`, `firebase.json`, `.vercel/`, `.npmrc`, database files, dumps or exports. The only `*.sql` files are `migrations/0001-0004`. They hold DDL only, plus `INSERT` of `settings('main','{}')` and `cache_version(1,0)`: no admin rows, no hashes. The only `.csv` files are 29 third-party design tables in `.claude/skills/ui-ux-pro-max/data/`. The committed `.claude/` content is only `skills/**`; no `settings.local.json`.
- **Unmerged branches** `feat/certificates` and `feat/redesign` (`9ad598f`, `7082106`, `56f4dd6`) add only UI, i18n, CSS and DDL. The `certificates` table has no seed rows. No secrets, no personal data.
- **Commit messages and authors.** Messages of all 145 commits contain only prose; no secrets and no tokenized URLs. Docs (`docs/superpowers/**`, `IMPROVEMENT_PLAN.md`, README in every revision) carry only placeholder commands (`--email you***@example.com`, `admin***@alxorezmiy.uz`) and placeholder URLs (`https://YOUR-PROJECT.vercel.app/...`, `alxorezmiy.vercel.app` public pages). No dashboard links with account IDs, no `?token=` URLs.
- **Personal data in history: none of applicants or students.**
  - **Phone numbers.** Only placeholder or school numbers appear: `+998 61 222-33-**`, `+998 90 123 45 **`, `+998 61 000 00 **`.
  - **E-mail addresses.** Only these appear in file content: school role addresses (`inf***@`, `adm***@`, `nor***@`), `onb***@resend.dev`, and `example.com`/`test.uz`.
  - **Seed data.** `admin/js/seed.js` (`d0c38d2`→`3456006`) holds fabricated teacher and olympiad names only.
  - **No files of personal data.** No screenshots, PDFs, spreadsheets or exports were ever committed. The only binaries are `hero.webp`, `logo.webp` and the legacy `assets/images/logo.png` (`dda4a89`→`67c4ba7`).
  - **Image metadata.** `logo.png` carries the same kind of Canva XMP as H3-06: `pdf:Author` equal to the git author name, Canva IDs, no GPS.
  - **Commit identities.** These expose the developers' personal Gmail addresses, including a typo variant `a.e***@gmmail.com` (4 commits). That is normal git metadata and gives no access. Optionally enable GitHub "Keep my email address private" for future commits. A history rewrite is not justified for this.
- **History-purge decision: no `git filter-repo` / force-push is required.** No reachable object contains a credential, so a rewrite would revoke nothing. If a rewrite is ever done for other reasons, also note:
  - GitHub keeps `refs/pull/1/*` and cached objects until GitHub Support purges them.
  - All 7 refs and every collaborator's clone must be rewritten.
- **Not in HEAD and not in any branch tip:** the Firebase config and the ImageKit public key and endpoint. Both were deleted on the shared trunk, so no branch tip has them (`85ceb25`, `069e788`).

---

[H3b-01] Firebase web config of project `alxorezmiy-school` sits permanently in every branch's history; its security rules were never versioned, and every Firebase-era revision treats any signed-in user as an admin
- Severity: Low (public-by-design key, per the guidance. It rises to H3-01's Medium only if the live project still has auth-only rules with sign-up enabled, which cannot be checked offline.)
- Confidence: Medium (key, project and client authorization model are certain from history; the backend rule state is inferred)
- Location:
  - `f495086:js/firebase-config.js:12-20` (root commit 2026-05-07; deleted in `85ceb25` 2026-05-15; not in HEAD). Reachable from all 7 refs, verified with `git branch -a --contains f495086`.
  - `f495086:admin/js/auth.js:29-41`, `85ceb25^:admin/js/auth.js:31-43`, `8a140ae^:src/contexts/AuthContext.tsx:25`
  - `91af3df:contact.html:227` (anonymous browser write of `messages`)
  - `5dced5d:IMPROVEMENT_PLAN.md` ("`firestore.rules` repoda yo'qligi", i.e. `firestore.rules` is not in the repo)
  - No `firestore.rules`, `storage.rules`, `firebase.json` or `.firebaserc` exists in any of the 145 commits (log `H3b-history-paths.txt`).
- Evidence (masked):
  ```
  // f495086:js/firebase-config.js
  13  apiKey: "AIza***",            // len 39
  15  projectId: "alxorezmiy-school",
  16  storageBucket: "alxorezmiy-school.firebasestorage.app",
  25  const storage = getStorage(app);
  // f495086:admin/js/auth.js — the only gate is "is signed in"; no role, claim or allow-list check exists in ANY revision
  29  onAuthStateChanged(auth, (user) => { if (!user && !isLoginPage) location.href = 'login.html'; ...
  41      if (userRoleEl) userRoleEl.textContent = 'Admin';
  ```
  `git grep` over all revisions finds no `isAdmin`, `customClaims`, `getIdTokenResult`, `admins` collection or `ADMIN_EMAILS` before the D1 migration (`8a140ae`).
- Impact:
  - **The key itself is not the problem, and purging history will not help.** The apiKey identifies the project. It was also served to every visitor of the old static site, so it is in browser caches and web archives regardless of git.
  - **The risk is in the backend.** The client code shows the intended model: "any authenticated Firebase user = admin". Rules written to match that model would be `allow read, write: if request.auth != null` for content, `messages` and `applications`, plus `allow create: if true` on `messages`. Email/Password sign-up is on by default once the provider is enabled. If both hold, anyone who has this apiKey can call the public sign-up endpoint, get an ID token, and then do three things:
    1. read every contact message and admission application still stored in the old project (names and phones of minors);
    2. overwrite or delete content;
    3. use the `alxorezmiy-school.firebasestorage.app` bucket for arbitrary file hosting.
  - Because the rules were never versioned, nobody can tell from the repo what is deployed. This finding adds the full-history evidence to H3-01: the config is present from the very first commit, Storage was initialized, and there is no role model in any revision.
- Fix (no git rewrite):
  1. In the Firebase console, check whether `alxorezmiy-school` still exists.
     - If it is not needed: export what must be kept into D1, then delete the project.
     - Otherwise:
       - set Firestore and Storage rules to `allow read, write: if false;`;
       - disable Email/Password sign-up, or the provider entirely;
       - delete any Auth users that are not staff.
  2. In GCP → APIs & Services → Credentials, delete the browser key `AIza***`, or restrict it to the HTTP referrer `https://alxorezmiy.uz/*` with API restrictions. The current site no longer uses Firebase, so deleting it breaks nothing.
  3. In IAM → Service accounts, delete the firebase-admin keys that were set on Vercel as `FIREBASE_PRIVATE_KEY` / `FIREBASE_CLIENT_EMAIL`. These were never in git, but they live on Vercel and local machines.
  4. Track the rest of the decommission under H3-01: Vercel project, ImageKit private key, Resend key on Vercel.
- Effort: S
