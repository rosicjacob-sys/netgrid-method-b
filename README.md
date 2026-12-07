# NetGrid Method B — Cloudflare Worker Edge Delivery Package

Production-hardened Method B package for connecting **NetGrid** (`rosicjacob-sys/netgrid-1`) to ~300 Shopify/WordPress stores starting with **BioNova (41 stores across 5 isolated Cloudflare accounts)** — with zero theme edits, zero Shopify Admin API OAuth apps, and ~10ms edge SSR from Cloudflare KV.

## Hosted Developer Guide (Free on Render)
- **Install Guide:** `https://netgrid-method-b-guide.onrender.com/`
- **BioNova 41-Store Fleet & Live DNS:** `https://netgrid-method-b-guide.onrender.com/fleet.html`

## Quick Start
```bash
npm test                                    # 17/17 unit & integration tests
node scripts/generate-wrangler-configs.mjs  # regenerates NetGrid CSV + 5 isolated wrangler.toml files
node scripts/sync-to-kv.mjs --brand BioNova --source-json out/bionova-posts.json --domain bionovaflorida.com
node scripts/verify-store-edge.mjs --domain bionovaflorida.com
```

## Layout
- `worker/method-b-worker.mjs` — Production Cloudflare Worker (KV-first, zero fingerprint headers, `/cart` & `/checkouts` hard bypass, `/llms.txt`, `/sitemap-guides.xml`, `/robots.txt`)
- `src/render-html.mjs` — Markdown & HTML SSR renderer with per-brand CSS themes (`bn-`, `lx-`, `ex-`), XSS sanitization, canonical/OG/JSON-LD
- `scripts/sync-to-kv.mjs` — Compliance-gated NetGrid/artifact → Cloudflare KV bulk uploader
- `scripts/export-netgrid-posts.sql` — Read-only Neon SQL query for pulling NetGrid's `generated_posts` today
- `scripts/generate-wrangler-configs.mjs` — Generates NetGrid onboarding CSV + per-CF-account `wrangler.toml`
- `scripts/verify-store-edge.mjs` — 10-point live edge smoke verifier
- `fleet/bionova-41-fleet.json` + `fleet/bionova-netgrid-onboarding.csv` + `fleet/wrangler/*.wrangler.toml`
- `patches/` — Verified upstream patches for `222-TOD` (`server.mjs` regex route bug) and `netgrid-1` (edge posts API + homepage meta wipe fix)
- `site/` — Static developer playbook hosted free on Render (`render.yaml`)
- `docs/TASKS.md` — Task ledger with evidence
