# Security review — WC-SEC

- **Date:** 2026-11-25
- **Branch / PR:** `task/wc-sec` → PR #5 (base `main` @ `65a836b`)
- **Auditor role:** white-box review with a red-team mindset, against the
  dummy bundle only (`tester` / `schnee123`). No real personal content was
  requested, read, or processed. No local `content/` folder exists in this
  clone (verified with `ls -d content`); nothing under `content/` was opened.
- **Result headline:** all 10 scope items **pass** or are documented accepted
  risks. No Critical/High finding in shipped code → no code changes on this
  branch (report-only, per the card's fix policy).

## Scope

The 10 audit items from task card WC-SEC: (1) crypto correctness,
(2) secret hygiene, (3) PII sweep over the full commit history, (4) build
output, (5) XSS / DOM injection, (6) bundle confidentiality, (7)
lockout/session honesty, (8) deploy workflow, (9) dependency audit,
(10) residual risks.

## Methodology per item (exact commands)

1. **Crypto correctness** — read `src/crypto.ts`, `scripts/encode.mjs`,
   `src/content.ts`; compared constants side by side; ran
   `grep -n 'trim().toLowerCase\|PBKDF2\|SHA-256\|600000\|256\|getRandomValues\|AES-GCM' src/crypto.ts scripts/encode.mjs`;
   swept for weak/custom primitives with
   `grep -rnE 'Math\.random|createHash|createCipher|RC4|MD5|SHA1\b|DES' src scripts`;
   inspected the committed bundle header with a Python JSON dump of
   `public/content.enc`; relied on the existing round-trip tests
   (`src/encode.test.ts`, `src/bundle.test.ts`, `src/crypto.test.ts`).
2. **Secret hygiene** — read `src/session.ts`, `src/login.ts`,
   `src/lockout.ts`, `src/doors.ts`, `scripts/encode.mjs`; ran
   `grep -rn 'console\.' src scripts` and
   `grep -rn 'localStorage\.\|STORAGE_KEY = ' src --include='*.ts'`;
   checked every `console.*` output string for secret material.
3. **PII sweep** — `git log --all --name-status --format='COMMIT %H %an %ae %s'`;
   `git log --all --name-only --format= | sort -u` (full path list);
   `git log --all --name-only --format= | grep -i '^content/'` (empty);
   `git rev-list --all --objects | awk 'NF{print $1}' | sort -u | git cat-file --batch-check='%(objecttype) %(objectsize)' | sort -k2 -nr | head`
   (blob sizes); magic-byte scan of all 180 objects (`git cat-file blob <sha> | head -c 8 | od -An -tx1`);
   email-pattern scan over every blob
   (`grep -aoE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'` → zero hits);
   secret-string scan over every blob (`schnee|password\s*[:=]|secret|api[_-]?key|token`);
   `git log --all --format='%an <%ae> | %cn <%ce>' | sort -u` (identities);
   image-path listing (`git rev-list --all --objects | grep -E 'icons|\.png|\.jpg|...'`).
4. **Build output** — `npm install --no-audit --no-fund`, `npm run build`;
   `find dist -type f`; `find dist -name '*.map' | wc -l`;
   `grep -rniE 'schnee' dist` (empty); `cmp dist/content.enc public/content.enc`.
5. **XSS / DOM injection** —
   `grep -rnE 'innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|\.src\s*=|setAttribute' src scripts index.html`;
   manual review of every DOM write in `src/app.ts`, `src/calendar.ts`,
   `src/lightbox.ts`, `src/login.ts`, `src/main.ts`.
6. **Bundle confidentiality** — `node /tmp/verify-bundle.mjs` and
   `node /tmp/verify-wrong.mjs`: standalone Node `webcrypto` script that
   re-implements the derivation and attempts AES-256-GCM decrypt of the
   committed `public/content.enc` with the dummy pair and with 5 wrong pairs.
7. **Lockout/session honesty** — read `src/lockout.ts` (comment),
   `src/session.ts`, `src/main.ts` boot flow; checked tests
   `src/lockout.test.ts`, `src/session.test.ts`.
8. **Deploy workflow** — read `.github/workflows/deploy.yml`,
   `.github/workflows/ci.yml`; listed `uses:` lines and `permissions:` blocks.
9. **Dependency audit** — network was available, so `npm audit --json` ran
   (parsed for severity/name/range/fix); `npm ls --prod --all` for the
   shipped-surface check.
10. **Residual risks** — verified `?date` gating in the production bundle:
    `grep -oE '.{60}location\.search.{200}' dist/assets/*.js` and
    `grep -c 'import.meta.env' dist/assets/*.js`.

## Verdicts and findings

| # | Item | Verdict | Evidence | Severity / action |
|---|------|---------|----------|-------------------|
| 1 | Crypto correctness | PASS | `src/crypto.ts:11-50` and `scripts/encode.mjs:298-320` are formula-identical: material `name.trim().toLowerCase() + "\n" + password`, PBKDF2-SHA-256, `DEFAULT_ITERATIONS = 600000` both sides, 16-byte salt, 12-byte IV, 256-bit key, AES-256-GCM. Bundle header: `v:1`, `alg:"PBKDF2-SHA256-AES-GCM"`, `iter:600000`, salt = 16 bytes (24 b64 chars), iv = 12 bytes (16 b64 chars). All decrypt failures surface as `DecryptError` (`src/crypto.ts:38-51` catch-all). No custom/weak primitives (`Math.random`, MD5/SHA1/DES/RC4 grep empty; only WebCrypto `subtle` + `getRandomValues`). Drift between the two derivations is guarded by `src/encode.test.ts` (CLI output decrypts through `src/crypto.ts`) and `src/bundle.test.ts`. | None |
| 2 | Secret hygiene | PASS | No name/password/key material in any log, error, or storage beyond the specified keys. `src/login.ts` shows a constant error text ("Sorry, that did not match."); `src/session.ts` stores only `wc.key` (base64 derived key bits) and `wc.name`; lockout state in `wc.attempts`/`wc.until`; opened doors in `wc.opened`. `scripts/encode.mjs` prints only counts, sizes, and the relative output path (`report()`), refuses with a fixed message, and prompts with a muted stream; its only secret-like string is the documented dummy pair. `console.*` grep shows no secret interpolation (the one variable echo, `?date` raw value in `src/doors.ts:58`, is dev-only). | None |
| 3 | PII sweep, full history | **CLEAN** | 25 commits, 180 objects, all on `main` history. No path under `content/` ever existed (`git log --all --name-only | grep '^content/'` empty). Only image blobs are the 4 generated placeholder icons under `public/icons/` (PNG magic `89504e47`, added in `1b334d0`). Largest blobs: two `public/content.enc` versions (727727 / 727723 bytes, ciphertext JSON) and `package-lock.json` (123399 bytes) — no unexpected large binaries. Zero email-pattern hits in any blob. Secret-string scan hits only the documented dummy pair in code/tests/decisions. Commit messages are conventional `WC-*` + GitHub noreply co-author trailers. Info observation: the 4 merge commits (`c435bc8`, `cb027dc`, `912642b`, `65a836b`) carry the repo account's login address in the author *metadata* field, auto-attached by GitHub web merges — not committed content; no action taken because history rewriting is forbidden by the card. | Info, accepted (no action possible without forbidden history ops) |
| 4 | Build output | PASS | `npm run build` → `dist/` contains exactly `index.html`, `assets/index-*.js` + `assets/index-*.css`, `content.enc` (byte-identical to the committed `public/content.enc`, `cmp` clean), `icon.svg`, 4 icon PNGs, `manifest.webmanifest`. Zero `*.map` sourcemaps. `grep -rniE 'schnee' dist` empty; the only "password" string in the JS is the `autocomplete` attribute value. Only `content.enc` ciphertext ships as content. | None |
| 5 | XSS / DOM injection | PASS | No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, or `new Function` anywhere in `src/`, `scripts/`, `index.html`. All DOM writes are `textContent`, `className`, `dataset`, `setAttribute` with constant or number-derived values (`aria-label`, `role`), or `img.src = data:image/jpeg;base64,...` assigned as a property in `src/lightbox.ts:47` (property assignment, not HTML parsing; the base64 payload comes from the encrypted bundle). The selector in `src/app.ts` interpolates only a numeric door number. Decrypted strings (welcome line, door text, header) all go through `textContent`. | None |
| 6 | Bundle confidentiality | PASS | Round trip: committed `public/content.enc` decrypts with `tester`/`schnee123` → `v:1`, 24 doors, 24 placeholder photos, placeholder texts. Wrong pairs `tester/schnee124`, `tester2/schnee123`, `admin/admin`, `tester/""`, `""/schnee123` all throw `DecryptError`. Note (by design, covered by `src/crypto.test.ts`): name is normalized with `trim().toLowerCase()`, so case/whitespace variants of the same name derive the same key — that is the specified normalization, not a bypass. | None |
| 7 | Lockout/session honesty | PASS | `src/lockout.ts:1-2` comment states the ladder is a "cosmetic client-side fallback only … not a security boundary". `src/session.ts` stores derived key bits, never the password. `src/main.ts` boot: a stored session that fails the silent decrypt falls back to login (empty catch → `renderLogin`). | None |
| 8 | Deploy workflow | PASS | `.github/workflows/deploy.yml` has exactly `permissions: { contents: read, pages: write, id-token: write }`, no secrets referenced, and only official actions: `actions/checkout@v4`, `actions/setup-node@v4`, `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, `actions/deploy-pages@v4`. Triggers: push to `main` + `workflow_dispatch`. `ci.yml` uses only `actions/checkout@v4` + `actions/setup-node@v4`. | None |
| 9 | Dependency audit | PASS with documented limitation | Network was available; `npm audit --json` ran and reports 5 advisories — all in **dev-only** packages: vitest 0.0.95–4.1.10 (critical, via tinypool + @vitest/mocker), tinypool ≤2.1.1 (critical), @vitest/mocker ≤4.1.11 (moderate), happy-dom ≤21.0.3 (critical), sharp ≤0.35.5-rc.1 (high, libvips/libheif). `npm ls --prod --all` is **empty**: the project has zero runtime dependencies, so nothing from `node_modules` ships to the deployed static site; exposure is limited to CI runners and local dev machines running tests/build/encode. Fixes require major bumps (vitest 5, happy-dom 21, sharp 0.35.5) that conflict with the pinned set accepted in PR #1 → accepted risk this card, open question to the human. Shipped-surface check for CI: `npm audit --omit=dev` (currently 0 findings). | Medium, accepted risk (decision logged in decisions.md, Proposed in PR #5) |
| 10 | Residual risks | Documented | (a) Session key bits sit in `localStorage` (`wc.key`) on the device — anyone with access to the unlocked device can read content until data is cleared. (b) Client-side lockout is cosmetic (mitigated by PBKDF2-SHA256 @ 600000 iterations + strong passphrase; planner decision). (c) `?date` override verified inert in production: in `dist/assets/*.js` the compiled `resolveNow` is `function x(e=window.location.search, t=!1){ if(t){...} }` — `import.meta.env.DEV` was replaced by `!1` (0 occurrences of `import.meta.env` in dist), and the only call site passes no dev flag, so the `?date` branch is dead code in the build. | Accepted risks, no fix per card |

### Findings table (summary)

| Severity | Count | Items |
|----------|-------|-------|
| Critical | 0 | — |
| High | 0 | — |
| Medium | 1 | #9 dev-only npm audit advisories (accepted risk, decision logged, open question to human) |
| Low | 0 | — |
| Info | 1 | #3 merge-commit author metadata carries the account login address (no action; history rewrite forbidden) |

No Critical/High findings → no code changes on this branch, per the card's
fix policy.

## Residual risks (accepted, documented — not fixed)

1. **Session key bits in localStorage:** `wc.key` holds the base64 derived
   key bits. Anyone with access to the unlocked device/browser profile can
   decrypt `content.enc` until site data is cleared. Mitigation is the
   device lock + the slow KDF; clearing site data removes it.
2. **Cosmetic client-side lockout:** the delay ladder in `src/lockout.ts`
   is a fallback, not a boundary; real resistance comes from
   PBKDF2-SHA256 at 600000 iterations and a strong passphrase.
3. **`?date` override:** dev-only by construction (`import.meta.env.DEV`
   compiled to `false` in production, verified in `dist/`); inert in the
   deployed build.
4. **Dev-only dependency advisories:** see item 9; `npm audit --omit=dev`
   is clean, so the shipped site is unaffected.

## What to re-check after WC-05..WC-07

- **New DOM paths:** re-run the XSS sink grep
  (`innerHTML|outerHTML|insertAdjacentHTML|document.write|eval|new Function`)
  over `src/` after every new interaction (scratch-off, mini-game, scene).
  Any canvas usage (WC-05..WC-07 may draw on `<canvas>`) must not draw
  decrypted strings into a tainted/exported image without review, and any
  `toDataURL`/`toBlob` export path needs a fresh look.
- **New interactions:** every new event handler that renders decrypted
  content (door texts, photos, names) must keep using `textContent` /
  property-assigned `src`; re-audit `openLightbox` successors.
- **New storage:** any new `localStorage` key beyond `wc.key`, `wc.name`,
  `wc.attempts`, `wc.until`, `wc.opened` needs a decisions.md entry and a
  secret-hygiene check.
- **New network calls:** the only fetch today is
  `${import.meta.env.BASE_URL}content.enc`; any new remote call must be
  re-reviewed (the design is offline-first).
- **Crypto drift:** if `scripts/encode.mjs` or `src/crypto.ts` change, the
  round-trip tests (`src/encode.test.ts`, `src/bundle.test.ts`) must still
  pass; re-verify constants (600000 / 16-byte salt / 12-byte IV / AES-256-GCM).
- **Workflow changes:** keep `permissions` minimal and actions within the
  official `actions/*` set; re-run `npm audit --omit=dev` in CI and the
  history PII sweep (`git log --all --name-only | grep '^content/'`) after
  any new content pipeline.

## WC-SEC-2 — final pre-launch audit (2026-11-28)

- **Branch / PR:** `task/wc-sec-2` → PR #9 (base `main` @ `ca71ab4c`, merge of PR #8)
- **Auditor role:** white-box re-audit with a red-team mindset, against the
  dummy bundle only (`tester` / `schnee123`, `node scripts/encode.mjs
  --placeholders`). No real personal content was requested, read, or
  processed. No local `content/` folder exists in this clone; nothing under
  `content/` was opened.
- **Baseline verified before starting:** branch created from `ca71ab4c`
  exactly; `npm test` 438/438 passing; `npm run lint` clean; `npm run build`
  clean; CI check-runs on `main@ca71ab4c` all `success` (ci, deploy, both
  CodeQL analyses).
- **Result headline:** 0 Critical, 0 High findings. Per the card's fix
  policy this card is report-only: the deliverable is this section plus
  housekeeping; no code changes.

### A. Full re-run of the WC-SEC audit

| # | Item | Verdict | Evidence | Severity / fix status |
|---|------|---------|----------|----------------------|
| A1 | Crypto correctness | PASS | `src/crypto.ts` and `scripts/encode.mjs` are formula-identical (material `name.trim().toLowerCase()+"\n"+password`, PBKDF2-SHA-256, `DEFAULT_ITERATIONS = 600000` both sides, 16-byte salt, 12-byte IV, 256-bit key, AES-256-GCM, `getRandomValues` for salt/IV). Bundle header dump of `public/content.enc`: `v:1`, `alg:"PBKDF2-SHA256-AES-GCM"`, `iter:600000`, salt 24 b64 chars, iv 16 b64 chars. `grep -rn 'Math.random\|createHash\|createCipher\|MD5\|SHA1\b\|DES\|RC4' src scripts` empty (the seeded PRNG in `src/snow.ts` is decorative art only; keys/salts use WebCrypto). | None |
| A2 | Stay-logged-in key in localStorage | PASS (accepted risk, unchanged) | `src/session.ts`: only `wc.key` (base64 key bits) + `wc.name`; password never stored; invalid base64 → `loadSession()` returns null (tested in `src/session.test.ts`); `src/main.ts` boot: stored session that fails the silent decrypt falls back to login. Same accepted risk as WC-SEC residual #1. | Info, accepted (device-access threat model, documented) |
| A3 | Lockout logic + dependency check | PASS | Lockout not re-reported as bypassable (locked decision). Dependency verification: `wc.attempts`/`wc.until` are read only in `src/lockout.ts`, consumed only by `src/login.ts` (submit-button gate + `attempt()` early return). The session-restore path in `src/main.ts` never consults lockout; nothing else depends on the ladder being reliable. | None |
| A4 | PII sweep, FULL history (101 commits, 657 objects) | CLEAN | `git log --all --name-only --format= | grep '^content/'` → empty. Streaming scan of every blob in history (`git cat-file --batch`): 0 email-pattern hits; secret-pattern hits are only the documented dummy pair (`schnee123` in encoder/tests/docs) and generic words (`secret` in AGENTS.md/review, `id-token` in deploy.yml); the only image blobs are the 4 generated icons under `public/icons/` (PNG magic); large blobs are only the three `public/content.enc` ciphertext versions (836691 / 727727 / 727723 bytes). Info: some commits carry the repo account's configured public email in author/committer metadata (GitHub profile metadata, not committed content; history rewrite forbidden). | Info, accepted (no action without forbidden history ops) |
| A5 | Secrets / plaintext in build output | PASS | `npm run build` → `dist/` = index.html, assets js+css, content.enc (byte-identical to `public/content.enc`, `cmp` clean), fonts, icons, manifest, sw.js, sw-core.js. 0 `*.map`. `grep -rniE 'schnee\|tester\|placeholder number' dist` → empty; no password/secret strings beyond the `autocomplete` attribute values. 0 occurrences of `import.meta.env` in dist; compiled `resolveNow(t=window.location.search,e=!1)` — the `?date` branch is dead in production. | None |
| A6 | Bundle validation (wrong pair = no decryption) | PASS | Standalone Node webcrypto script against the committed `public/content.enc`: `tester`/`schnee123` → 24 doors, 24 placeholder photos; `tester/schnee124`, `tester2/schnee123`, `admin/admin`, `tester/""`, `""/schnee123` → all fail GCM. `TESTER `/`schnee123` decrypts (specified name normalization, not a bypass). Round-trip drift guards green in `npm test` (`src/encode.test.ts`, `src/bundle.test.ts`, `src/crypto.test.ts`). | None |
| A7 | XSS on every DOM path content touches | PASS | Sink grep over `src/`, `scripts/`, `index.html`, `public/*.js`: no `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`eval`/`new Function`/`toDataURL`/`toBlob`. The only `img.src` writes are property assignments with a fixed `data:image/jpeg;base64,` prefix: grid thumbs `src/calendar.ts:143` (`thumbDataUrl`), lightbox full photo `src/lightbox.ts:238` (`photoDataUrl`); payloads come from the GCM-authenticated bundle, and property assignment never parses HTML. All decrypted strings (door text) go through `textContent`. Scene SVG is built via `createElementNS` + `setAttribute` with constant/numeric values; every selector interpolation is numeric (`app.ts` door number, `scene.ts` `data-stage`). Scratch canvas: `getImageData` only, no external image is ever drawn into it (not tainted), no export path. | None |

### B. New surfaces merged since WC-SEC

| # | Surface | Verdict | Evidence | Severity / fix status |
|---|---------|---------|----------|----------------------|
| B1 | Scratch-off opening | PASS | Threshold is `SCRATCH_OPEN_THRESHOLD = 0.75` (`src/scratch.ts:2`) — the card text says 0.7, but 0.7→0.75 is planner ruling WC-06T2 in decisions.md (now Accepted in PR #8); implemented behavior matches the ruling. Pure scratch math (32×32 sample grid, tap/scratch classification <6px/<350ms, segment interpolation, progress) lives in `src/scratch.ts`; canvas/pointer glue in `src/scratch-canvas.ts` is thin and tested with a stubbed 2D context (`src/scratch-canvas.test.ts`) plus one e2e scratch in `src/app.test.ts`. Tap fallback: `attachScratchOverlay` returns null on unmeasurable door or null context, so the plain click path still opens; a scratch gesture swallows the trailing click via a capture-phase listener; `finish()` is idempotent. Opaque base coat painted at attach so the thumb cannot flash through before the font loads. | None |
| B2 | Opened-door thumbnails + lightbox | PASS | Grid renders only `photo.thumb` (encoder-generated 320×320 JPEG q70) via `<img class="door-thumb">` for every photo door (`src/calendar.ts:139-145`); at all-doors-open the grid decodes 24 thumbnails, never 24 full images — `photo.data` is referenced only inside `openLightbox` on activation (`src/lightbox.ts:238`), one full image at a time. Zoom: all math pure in `src/zoom.ts` (clamp 1×..4×, pinch by distance ratio anchored at midpoint, pan clamped to viewport, double-tap 1×↔2.5× within 300ms, CSS transform string); DOM glue `attachPhotoZoom` in `src/lightbox.ts` uses only the `transform` property. | None |
| B3 | Service worker | PASS | Registration only in PROD at `${BASE_URL}sw.js` → scope is the base directory (`src/main.ts`); `importScripts(registration.scope + 'sw-core.js')` — same-origin only. `SW_VERSION='v1'`, caches `wc-assets-v1`/`wc-shell-v1`, activate prunes only `wc-`-prefixed orphans, `skipWaiting()`+`clients.claim()` → mid-December deploys take over invisibly; content-only deploys need no SW update because `content.enc` is network-first. Routing (`SWCore.routeRequest`, tested in `src/sw-core.test.ts`): hashed `assets/*` → cache-first; `content.enc`, shell, manifest, icons → network-first; non-GET and cross-origin → passthrough (handler never calls `respondWith`); only same-origin GET `response.ok` bytes are ever cached. Poisoning check: `networkFirst` in `public/sw.js` always tries `fetch` first and only falls back to `cache.match(request, {ignoreSearch:true})` on network error — a manipulated cached copy can never silently substitute for a fresh one (a fresh ok response always wins and overwrites the cache entry); even a poisoned offline copy cannot yield plaintext because AES-GCM rejects it (`DecryptError` → login). | None (Info notes C8/C9) |
| B4 | Scene + calendar-item logic | PASS | Stages: `earnedStages(opened)` = first N of 1..24 with `openedDoorCount` clamped to integers 1..24 (`src/scene-stages.ts`); `syncSceneStages`/`revealSceneStages` toggle classes on `g.scene-stage[data-stage=N]`. Date gating: wreath Nov 29 2026 (`FIRST_ADVENT`), tree Dec 1 (`TREE_START`), stockings Dec 16 (`STOCKINGS_START`) + stage ≥14 (`src/calendar-items.ts`). Opened-memory: `loadOpened` validates shape on read (try/catch JSON, `Array.isArray`, per-entry integer check; garbage cases tested in `src/doors.test.ts`). Frost/tint/glow: deterministic seeded PRNG (`src/frost.ts`, `src/snow.ts createPrng`), frozen tint table (`src/door-palette.ts`), glow step pure function of the day (`src/glow.ts`); no storage, no DOM sinks. | Info: `loadOpened` accepts any integer (e.g. 999) — inert, every consumer clamps to 1..24 |
| B5 | decisions.md entries since WC-SEC | PASS | Read every entry after the WC-SEC block; security-relevant rulings verified against code: session-fallback-on-failed-decrypt (`src/main.ts`), lockout cosmetic + `wc.attempts`/`wc.until` + reset on success (`src/lockout.ts`, `src/login.ts`), bundle fetch `${BASE_URL}content.enc` (`src/login.ts:15`), encoder refuses when `content/` is not git-ignored in real mode (`scripts/encode.mjs` `checkContentIgnored`), SW strategy/version/precache/registration decisions match `public/sw.js`, `public/sw-core.js`, `src/main.ts`, schema stays `v:1 {v,doors}` (`src/content.ts`), graceful degradation returns null (`src/scratch-canvas.ts`). | None |
| B6 | Tooling: npm audit + repo scanning | PASS (no new advisories) | `npm audit --json`: totals {critical 3, high 1, moderate 1, total 5} — the same 5 known dev-only packages (vitest, tinypool, @vitest/mocker, happy-dom, sharp); `npm audit --omit=dev` → 0 findings. No NEW advisories beyond the 5 (the via-lists under happy-dom/sharp list additional GHSAs, all inside the same 5 deferred dev-only packages and cleared by the same post-Dec-26 tooling pass; locked ruling respected: not fixed, no auto-PRs). Repo scanning: CodeQL check-runs on `main@ca71ab4c` ("Analyze (actions)", "Analyze (javascript-typescript)") completed `success`; the alert-level code-scanning API returns 403 for the available token, so alert detail was not reachable from the sandbox — noted. | None |
| B6-fix | CodeQL alert "Workflow does not contain permissions" (Medium, `.github/workflows/ci.yml:15`), raised via the planner ruling rider after the report was written | FIXED in PR #9 | Top-level `permissions: contents: read` added to `.github/workflows/ci.yml` (YAML re-validated); every other file in `.github/workflows/` checked — `deploy.yml` already carries the full set Pages deploys require (`contents: read`, `pages: write`, `id-token: write`) and was deliberately left unchanged; CI green on the new head. | Fixed in PR #9 (planner ruling) |
| B7 | Build & deploy surface | PASS | See A5 for build output. `public/` holds only the app shell, `content.enc`, fonts, icons, manifest, sw.js/sw-core.js. `.gitignore` still covers `content/` (plus `reference/`, `dist/`, `node_modules/`, `coverage/`); no `content/` path exists anywhere in history (A4). Workflows: `ci.yml` (checkout/setup-node only) and `deploy.yml` (`permissions: contents:read, pages:write, id-token:write`, official `actions/*` only, no secrets referenced, triggers push-to-main + workflow_dispatch). | None |

### C. Go-wild findings (attack surface beyond the card's list)

| # | Finding | Severity | Evidence | Fix status |
|---|---------|----------|----------|------------|
| C1 | URL parameters: only `?date` exists, dev-only and dead in the production build | Info (PASS) | `grep URLSearchParams src` → only `src/doors.ts`; dist shows `e=!1` | none needed |
| C2 | localStorage tampering: `wc.key` garbage → null session → login; `wc.opened` garbage → empty set; `wc.attempts`/`wc.until` tamper → cosmetic only (nothing depends, A3) | Info (PASS) | `src/session.ts:12-20`, `src/doors.ts:82-104`, tests in `src/session.test.ts` / `src/doors.test.ts` | none needed |
| C3 | Service-worker abuse: cross-origin and non-GET always passthrough; only same-origin GET ok responses cached; scope limited to base path; `importScripts` scope-relative | Info (PASS) | `public/sw-core.js routeRequest`, `public/sw.js`, tests `src/sw-core.test.ts` | none needed |
| C4 | Timing side channels: PBKDF2-SHA-256 @ 600000 makes per-guess cost uniform and dominates; error text constant ("Sorry, that did not match."); `DecryptError` message constant; `loadBundle` error carries only the HTTP status; lockout countdown reveals only cosmetic state | Info (PASS) | `src/login.ts`, `src/crypto.ts:38-51`, `src/lockout.ts` | none needed |
| C5 | Dependency confusion: zero runtime dependencies; `package-lock.json` committed; CI uses `npm ci` | Info (PASS) | `package.json`, `npm ls --prod --all` empty, `.github/workflows/ci.yml` | none needed |
| C6 | No CSP / security headers: `index.html` has no CSP meta and Pages sends no `X-Frame-Options`, so the login page can be framed (clickjacking) and any future injection sink would lack a mitigation layer. No injection sinks exist today (A7), so this is defense-in-depth only. | Low | `index.html` (no CSP), A7 sink grep | report-only (planner rules) |
| C7 | Unauthenticated bundle header + unenforced encoder `--iterations`: the client trusts `bundle.iter`/`salt`/`iv`/`alg` from the network (tampering any of them only breaks decryption — DoS, never confidentiality, because the GCM tag covers `ct`), and `scripts/encode.mjs` documents `--iterations` as test-only but does not enforce 600000 in real mode, so an operator mistake would produce a weak-KDF bundle that the client would then trust via `bundle.iter`. | Low | `src/login.ts:15-21` + `src/crypto.ts` (uses `bundle.iter`), `scripts/encode.mjs` parseArgs/USAGE | report-only (planner rules; changing the locked "client reads iter from bundle" design would grow the diff) |
| C8 | SW precache robustness: the install-time `fetch(index.html)` in `public/sw.js precache()` is not individually guarded (unlike the per-URL `cache.add` calls), so an offline install fails as a whole — robustness only, the page still works online and later installs succeed. | Info | `public/sw.js:17-28` | report-only |
| C9 | Freshness bound: `networkFirst` uses the default HTTP cache mode, so a "fresh" `content.enc` fetch can be up to the Pages `max-age` stale; still GCM-authenticated, freshness only. | Info | `public/sw.js:54-67` | report-only |
| C10 | Commit author/committer metadata carries the account's configured public email on some commits (GitHub profile metadata, not committed content; no action without forbidden history ops). | Info | `git log --all --format='%an <%ae> | %cn <%ce>' | sort -u` | accepted |

### Findings summary

| Severity | Count | Items |
|----------|-------|-------|
| Critical | 0 | — |
| High | 0 | — |
| Medium | 1 | B6-fix: workflow-permissions CodeQL alert — fixed in PR #9 |
| Low | 2 | C6 (no CSP / frame-ancestors), C7 (unauthenticated bundle header + unenforced encoder iterations) |
| Info | 10 | A2, A4, B4, B6 scan note, C1, C2, C3, C4, C5, C8, C9, C10 (PASS / accepted) |

No Critical or High finding. The single Medium code-scanning alert
(workflow permissions) was fixed in PR #9 per planner ruling; the Low/Info
findings remain report-only for the planner. Quality gates at session end:
`npm test` 438/438, `npm run lint` clean, `npm run build` clean.

## WC-SEC-3 — final post-launch audit (2026-12-08)

- **Branch / PR:** `task/wc-sec-3` → PR (base `main` @ `c9f5f702`, merge of
  PR #13). Report-only per card §1: the only changes are docs
  (`docs/security-review.md`, `PROJECT.md`, `decisions.md` housekeeping).
- **Auditor role:** white-box re-audit with a red-team mindset against the
  committed REAL encrypted bundle (`public/content.enc`) as an artifact
  only. The real name/password pair does not exist in this session and was
  never requested; all behavior tests used the dummy pair `tester` /
  `schnee123` or wrong pairs against the real bundle. No plaintext real
  content or key material was found anywhere (see A4).
- **Baseline verified before starting:** branch created from `c9f5f702`
  exactly; `npm test` 461/461 passing; `npm run lint` clean; `npm run build`
  clean.
- **Result headline:** 0 Critical, 0 High, 0 Medium, 0 new Low findings.
  All WC-SEC / WC-SEC-2 checks still green; live-site checks green within
  sandbox method limits (noted per item).

### A. Full re-run of WC-SEC / WC-SEC-2 checks

| # | Item | Verdict | Evidence | Severity / fix status |
|---|------|---------|----------|----------------------|
| A1 | Crypto + no name-existence oracle | PASS | `src/crypto.ts` unchanged: single derivation path `name.trim().toLowerCase()+"\n"+password`, PBKDF2-SHA-256, `DEFAULT_ITERATIONS = 600000`, 16-byte salt, 12-byte IV, AES-256-GCM, one `DecryptError` catch-all. Standalone Node webcrypto run against the committed real bundle: `wrongname/schnee123`, `tester/wrongpass`, `wrongname/wrongpass`, and the dummy pair `tester/schnee123` ALL fail identically with `DecryptError` (timings 88–119 ms, all dominated by the same 600k-iteration KDF — no early-exit signal; name and password are combined before the KDF). `src/login.ts` shows one constant error text for every failure. | None |
| A2 | Stay-logged-in key in localStorage | PASS (accepted risk, unchanged) | `src/session.ts`: only `wc.key` + `wc.name`; password never stored; invalid base64 → null session → login fallback in `src/main.ts`. Same accepted risk as WC-SEC residual #1. | Info, accepted |
| A3 | Lockout | PASS (locked decision, not re-litigated) | `src/lockout.ts` unchanged (cosmetic per-device ladder); verified no regression: consumed only by `src/login.ts`. | None |
| A4 | PII / secrets sweep, FULL history (125 commits) | CLEAN | Every historical version of `public/content.enc` parses with EXACTLY the schema keys `v,alg,iter,salt,iv,ct` (multiline sweep over `git log --all -- public/content.enc`). File-extension inventory of all paths ever committed: only ts/md/css/png/mjs/js/json/yml/woff2/webmanifest/txt/svg/html/gitignore/enc. Credential-pattern scan over every blob in history (`ghp_`, `github_pat_`, `AKIA…`, `-----BEGIN`, `sk-…`, `xox…`) → 0 hits; keyword scan (`password|passwort|secret|token|api key|private key`) → only the documented dummy pair and generic doc/workflow words. Web-upload commit `b425835` ("Finalize content bundle for launch") touches ONLY `public/content.enc` (3+/3- envelope lines). `.gitignore` still covers `content/`, `reference/`, `dist/`, `node_modules`, `coverage`; no `content/` path exists in history. | None |
| A5 | Secrets in build output | PASS | `npm run build` → `dist/` = index.html, hashed assets js+css, `content.enc` (`cmp` byte-identical to `public/content.enc`, blob `0351bd7c6b28b8cfdb9d61c67d569018ab20ccc9`), fonts, icons, manifest, sw.js, sw-core.js. Secret-pattern grep over `dist/` → only a random-base64 substring false positive inside the ciphertext itself. No `import.meta.env` left in dist. | None |
| A6 | XSS on every DOM path content touches | PASS | Sink grep over `src/` (non-test), `scripts/`, `index.html`, `public/*.js`: no `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`eval`/`new Function`. Only `img.src` writes are property assignments with the fixed `data:image/jpeg;base64,` prefix (`src/calendar.ts:143` thumbs, `src/lightbox.ts:255` lightbox photo) — mime is structural, payload is GCM-authenticated base64; property assignment never parses HTML. All decrypted strings (door text, German UI strings) go through `textContent`. Scene/hearts SVG via `createElementNS` + `setAttribute` with constant/numeric values. Escaping is structural, not data-dependent. | None |

### B. Surfaces merged since WC-SEC-2

| # | Surface | Verdict | Evidence | Severity / fix status |
|---|---------|---------|----------|----------------------|
| B1 | WC-08 German UI | PASS | All UI strings are `textContent` constants (`src/login.ts`, `src/lightbox.ts`, `src/restore.ts`); no string handling introduced any innerHTML/eval-style path (A6 grep). | None |
| B2 | WC-09 deploy retry (`deploy.yml`, `error_count: 120`) | PASS | `.github/workflows/deploy.yml` permissions block intact and least-privilege: `contents: read`, `pages: write`, `id-token: write`; `error_count` is only the retry budget of the `actions/deploy-pages@v4` step — weakens nothing. `ci.yml` keeps top-level `permissions: contents: read`. | None |
| B3 | WC-10 state-aware bundle tests | PASS | `src/bundle.test.ts`: the real bundle is NEVER decrypted — only the dummy pair is attempted, and on the finalized real bundle the test asserts `DecryptError`; wrong-password and wrong-name tests assert rejection unconditionally. No real key material or content can appear in tests by construction; suite green (461/461). | None |
| B4 | WC-11 hearts + dog hit area | PASS | `src/hearts.ts` + `src/scene.ts:1391-1470`: heart specs come from a seeded PRNG over fixed numeric bounds; hearts are injected via `svgEl`/`createElementNS` with constant attributes (path `d`, palette color, numeric `transform`/`style` custom properties); no user-controllable string ever reaches an HTML/style injection path; 600 ms cooldown (`canSpawn`) plus remove-then-spawn caps DOM growth at one burst; no state, no storage, no network. | None |
| B5 | Real bundle as an artifact | PASS | `public/content.enc` envelope keys exactly `v,alg,iter,salt,iv,ct` (no filenames/dates/usernames/metadata); `v=1`, `alg=PBKDF2-SHA256-AES-GCM`, `iter=600000`; salt 16 B, iv 12 B, ct 6,865,343 B; file 9,153,935 B; git blob `0351bd7c6b28b8cfdb9d61c67d569018ab20ccc9`. `ct` byte histogram flat (counts 26,337–27,227 vs expected 26,818) and Shannon entropy 8.0000 bits/byte — uniform random, no structure. | None |

### C. Live-site attacks (`https://unknownvibe23.github.io/winter-calendar-2026/`)

| # | Check | Verdict | Evidence | Severity / fix status |
|---|-------|---------|----------|----------------------|
| C1 | Served-bundle integrity | PASS | Live site responds (login gate renders: "Adventskalender" / Name / Passwort). Deploy run 46263968157 "Deploy to GitHub Pages" on `main@c9f5f702` = `success`; the workflow builds `dist/` from that checkout and `dist/content.enc` is byte-identical to the committed `public/content.enc` (`cmp` clean), blob `0351bd7c6b28b8cfdb9d61c67d569018ab20ccc9`, 9,153,935 bytes — exactly the card's expected live values. Method note: raw HTTP egress is blocked in this sandbox (curl/DNS) and the web tools refuse non-HTML bodies, so the live `content.enc` could not be fetched byte-for-byte; the hash was verified through the deployed-artifact chain (deploy run on the exact head + byte-identical dist copy). | None (Info: method note) |
| C2 | Dev-only `?date` override | PASS (disabled in prod) | Production bundle compiles `resolveNow` to `function(t=window.location.search,e=!1){if(e){…}}` — the override branch is dead (`e` defaults to false, no caller passes true); no `import.meta.env` remains in dist. Door opening is per-device only (`wc.opened` in localStorage, shape-validated on read). | None |
| C3 | Deployment footprint | PASS | `dist/` (the deployed artifact) contains only: index.html, hashed `assets/*` js+css, `content.enc`, `sw.js`, `sw-core.js`, `manifest.webmanifest`, `icon.svg`, `icons/*`, `fonts/*`. No `content/`, `scripts/`, `src/`, `package.json`, or `.github/` is deployed. Live probes of `/content/`, `/scripts/encode.mjs`, `/src/main.ts` and a bogus path returned no readable content (consistent with 404; raw status codes not observable from this sandbox). | None (Info: method note) |
| C4 | Service worker | PASS | Registration only in PROD (`src/main.ts:45`), scope = base path, `importScripts` scope-relative same-origin. `public/sw.js` + `sw-core.js`: `content.enc`/shell/manifest/icons network-first, hashed `assets/*` cache-first, non-GET and cross-origin passthrough; versioned caches `wc-*-v1` with orphan pruning, `skipWaiting()` + `clients.claim()` keep updates invisible. Cache-poisoning reasoning (verified in code + `src/sw-core.test.ts` routing tests; no browser available in sandbox for a live simulation): `networkFirst` always tries `fetch` first and a fresh `response.ok` overwrites the cache entry, so a manipulated cache can never silently substitute for fresh content while online; an offline poisoned copy still fails AES-GCM (`DecryptError` → login), never yields plaintext. | None |
| C5 | Login gate, dummy attempts | PASS | Live login page serves; against the (byte-identical) live bundle: wrong name, wrong password, both wrong, and the dummy pair all fail with the identical `DecryptError` and one constant UI error — no oracle, no information leak, timings uniform (A1). Lockout engages per device in localStorage (cosmetic by locked design). Manual in-browser attempts were not possible from the sandbox; the equivalent was executed against the live-identical bytes in Node webcrypto. | None (Info: method note) |
| C6 | Remaining live surface | PASS | `dist/index.html`: no inline scripts, all refs relative/https, no mixed content anywhere in `index.html`/`public/`/`src/` (only the w3.org SVG namespace); manifest uses relative icon paths only; absence of CSP/frame-ancestors headers unchanged — known, accepted GitHub Pages limitation (locked ruling, Info); no regression. | Info (accepted, locked) |

### D. Tooling

| # | Check | Verdict | Evidence | Severity / fix status |
|---|-------|---------|----------|----------------------|
| D1 | `npm audit` | PASS (no NEW advisories) | Totals {critical 4, high 1, moderate 1, low 1} across 7 packages — the same deferred dev-only cluster as the locked ruling (tinypool, happy-dom, sharp, plus transitive vitest, @vitest/mocker, cross-spawn, minimatch), all dev-only; zero runtime dependencies (`package.json` has no `dependencies`, dist bundle is self-contained). Nothing new or runtime/bundle-relevant beyond the deferred set; locked ruling respected (not fixed, no auto-PRs). | None |
| D2 | Repo scanning state | Not reachable | Code-scanning and Dependabot alert APIs return 403 for the available token from this session (same as WC-SEC-2); card noted CodeQL scheduled green as of Dec 7. Latest workflow runs on `main@c9f5f702` (CI, Deploy, Scheduled) all `success`. | Info |

### Findings summary

| Severity | Count | Items |
|----------|-------|-------|
| Critical | 0 | — |
| High | 0 | — |
| Medium | 0 | — |
| Low | 0 | no new Low (C6/C7 from WC-SEC-2 remain report-only, unchanged) |
| Info | 6 | A2 (accepted), C1/C3/C5 method notes, C6 accepted (locked), D2 scan reachability |

No Critical, High, Medium, or new Low finding. Quality gates at session end:
`npm test` 461/461 (unchanged — no code changed), `npm run lint` clean,
`npm run build` clean.
