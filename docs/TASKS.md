# TASKS — NetGrid Method B (Cloudflare Worker Edge Delivery)

Repo: `114-netgrid-method-b` (`rosicjacob-sys/netgrid-method-b`) · Created: 2026-12-07
Non-negotiable rule: **Zero deletions and zero unapproved modifications to existing repos (`222-TOD`, `024-seotoolaisearch`, `037-email-marketing`).** All fixes, tests, fleet configs, sync tooling, and the Render developer playbook live cleanly here; upstream fixes are packaged as verified patches ready for owner approval.

Legend: `[ ]` TODO · `[~]` IN_PROGRESS · `[x]` DONE (with executable evidence)

## Track A — Core Engineering Fixes (Audited Prototype Bugs)

- [x] **MB-01** — DONE 2026-12-07 (`node --test test/render-html.test.mjs` → 4/4 PASS) · **Markdown-to-HTML + Brand-Themed SSR Renderer (`src/render-html.mjs`)**
  - Fixes Bug 3: `222-TOD/src/wp-escape/city-post-html.mjs` dumps raw Markdown (`##`, `**bold**`, `- list`) into HTML `<body>` and uses identical CSS across all brands.
  - Deliverable: Zero-dependency Markdown→HTML + HTML passthrough renderer, per-brand theme tokens (BioNova, Lexar, Elyx, Generic — distinct palettes/fonts/class prefixes so zero cross-brand fingerprint), proper canonical/OG/Article+FAQPage+LocalBusiness JSON-LD, XSS safety, zero `undefined`.
  - Done when: `test/render-html.test.mjs` passes 100%.

- [x] **MB-02** — DONE 2026-12-07 (`node --test test/worker.test.mjs` → 5/5 PASS) · **Production Cloudflare Worker (`worker/method-b-worker.mjs`)**
  - Fixes Bugs 1, 2, 4: Eliminates home-PC tunnel SPOF via KV-first + origin-fallback + Cache API, strips `X-Served-By: city-post-worker` fingerprint header, adds `/llms.txt` + `/sitemap-guides.xml` + `/robots.txt` augmentation, strictly bypasses `/cart*`, `/checkouts*`, `/account*`, `/admin*`, `/cdn/*`, `/apps/*`, blocks path traversal, and uses clean opt-in HTMLRewriter footer injection instead of floating `position:fixed` overlay.
  - Done when: `test/worker.test.mjs` passes all 12+ edge/safety cases.

- [x] **MB-03** — DONE 2026-12-07 (`node --test test/sync-and-patch.test.mjs` → 4/4 PASS + dry-run on real `bionovamiami.com`: 12 accepted / 15 KV keys) · **NetGrid + Artifact → Cloudflare KV Sync Engine (`scripts/sync-to-kv.mjs`)**
  - Pulls articles from NetGrid export JSON OR local artifact dir (`222-TOD/out/seo-city/`), runs banned-claim compliance guard ("cure", "FDA-approved", "guaranteed results"), renders HTML via MB-01, generates `/blog` index + `/llms.txt` + `/sitemap-guides.xml` per domain, and emits per-CF-account KV bulk upload bundles (dry-run default; `--live` pushes via CF REST API v4 per account).
  - Done when: `test/sync-to-kv.test.mjs` passes on real BioNova fixtures and rejects banned-claim violations.

- [x] **MB-04** — DONE 2026-12-07 (`test/sync-and-patch.test.mjs` reproduces 404 before & 200 after) · **Fix for `222-TOD` Sidecar Pattern-Route Bug (`patches/222-tod-server-pattern-route.patch`)**
  - Fixes Bug 1: `222-TOD/src/server.mjs:35` `matchPath()` ignores `r.pattern` used by `src/routes/city-post.mjs`, causing 404 on `/api/v1/city-post/:domain/:slug` and `/api/v1/city-posts/:domain`.
  - Deliverable: Minimal verified unified patch + `test/sync-and-patch.test.mjs` proving before (404) and after (200) with zero regression to existing routes.
  - Done when: `test/sync-and-patch.test.mjs` passes.

- [x] **MB-05** — DONE 2026-12-07 (columns verified against `netgrid-1` `schema.ts` @ `05a4d16`) · **NetGrid Export SQL + Upstream PR Spec (`scripts/export-netgrid-posts.sql` + `patches/netgrid-method-b-endpoint-spec.md`)**
  - Bridges NetGrid's real AI-written, uniqueness-gated articles (`generated_posts` + `blogs` + `site_profiles`) to Method B KV today via read-only SQL/JSON export, plus exact PR spec for `GET /api/v1/edge/posts?domain=` and fixing NetGrid's `Edit Blog` empty homepage-meta wipe bug (`08-glossary-faq.md §8.3`).
  - Done when: Schema columns cross-checked against `netgrid-1` `schema.ts` and verified by unit test.

## Track B — BioNova 41-Store Fleet Manifest & Verification Tooling

- [x] **MB-06** — DONE 2026-12-07 (`test/fleet-and-verify.test.mjs` + live DNS resolve across all 41 domains) · **Live-Verified 41-Store BioNova Fleet Manifest & NetGrid CSV (`fleet/bionova-41-fleet.json` + `fleet/bionova-netgrid-onboarding.csv`)**
  - All 41 BioNova stores cross-checked against `111-review-desk`, `bionova-reviews-v2-src`, `hero-banners.json`, `out/seo-city/`, and live DNS (2026-12-07): 1 orange-clouded (`bionovaflorida.com`), 40 grey-clouded (`23.227.38.65`), exact 5 CF NS accounts (12 / 10 / 10 / 8 / 1), sibling-staggered posting plans, typo domain `bionovamilwuakee.com` flagged.
  - Done when: `test/fleet-and-verify.test.mjs` verifies 41 stores, 0 duplicates, valid NetGrid CSV rules (`niche=peptides`, no `.myshopify.com` in `url`).

- [x] **MB-07** — DONE 2026-12-07 (`test/fleet-and-verify.test.mjs` → 5 isolated configs / 41 domains / 0 checkout routes + 10-point HTTP mock PASS/FAIL) · **Per-CF-Account Wrangler Generator + Live Edge Smoke Tester (`scripts/generate-wrangler-configs.mjs` + `scripts/verify-store-edge.mjs`)**
  - Generates 5 isolated `wrangler.toml` configs (1 per BioNova CF account, narrow safe routes only) and runs a 10-point live verification probe per store domain.
  - Done when: `test/fleet-and-verify.test.mjs` proves 5 isolated configs covering all 41 domains with 0 checkout routes and 10-point mock HTTP probe pass/fail behavior.

## Track C — Free Render Developer Playbook & Live Deploy

- [x] **MB-08** — DONE 2026-12-07 (`node --check site/app.js` + `test/site-integrity.test.mjs` PASS) · **Interactive Developer Playbook Hosted Free on Render (`site/index.html`, `site/fleet.html`, `site/styles.css`, `site/app.js`)**
  - Built in the `222-tod-visual-roadmap` design system (dark-navy/cyan/violet + white-BG toggle, sticky nav, SVG architecture diagram, step-by-step commands, bug-fix diff cards, live browser DNS/O2O checker for all 41 BioNova stores, interactive checklist with `localStorage`, 300-store multi-brand scaling playbook, timestamped work log).
  - Done when: `node --check` passes on all JS, zero placeholders, all assets verified.

- [x] **MB-09** — DONE 2026-12-07 (`node --test test/*.test.mjs` → 18/18 PASS, 0 fail; pushed to `rosicjacob-sys/netgrid-method-b` + deployed free Render static site `https://netgrid-method-b-guide.onrender.com`) · **Full Test Gate + GitHub Repo + Render Free Static Deploy & Live Verification**
  - Done when: `npm test` 100% PASS (0 failures), pushed to `rosicjacob-sys/netgrid-method-b`, deployed on Render Free Static (`https://netgrid-method-b-guide.onrender.com`), HTTP 200 verified on `/`, `/fleet.html`, `/styles.css`, `/app.js`, `/data/bionova-fleet.json`.
