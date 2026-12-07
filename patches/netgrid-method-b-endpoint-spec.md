# Upstream Patch Spec for `rosicjacob-sys/netgrid-1` (Apply Only With Owner Approval)

## Patch 1 — Add `GET /api/v1/edge/posts?domain=<host>` (Read-Only Method B Content Feed)
Today `GET /api/v1/clients/{id}/posts` returns metadata + `externalPostUrl` without `body`, `metaTitle`, `metaDescription`. Adding one read-only route (guarded by existing `apiAuthGuard(request)` using `MARKETING_API_KEY`) lets `scripts/sync-to-kv.mjs` pull directly over HTTPS without needing Neon `DATABASE_URL`:

- **File:** `src/app/api/v1/edge/posts/route.ts`
- **Auth:** `apiAuthGuard(request)` (Bearer `MARKETING_API_KEY`, same as every `/api/v1/*` route)
- **Query params:** `?domain=bionovaflorida.com` (optional; omit for all active/setup blogs), `?status=published,generated`, `?limit=100`
- **Response 200:** `{ domain, count, posts: [{ id, slug, domain, brandName, city, region, orgByline, title, metaTitle, metaDescription, excerpt, body, publishedAt }] }`
- **Note:** Until this route is merged to `netgrid-1`, use `scripts/export-netgrid-posts.sql` (read-only Neon query) — identical JSON shape!

## Patch 2 — Fix Dangerous Shopify Homepage Meta Wipe Bug (`docs/guide/user-manual/08-glossary-faq.md §8.3`)
- **Bug:** On `Edit Blog`, `homepageMetaTitle` and `homepageMetaDescription` inputs initialize empty even when saved in DB; clicking **Save & push to Shopify** pushes empty strings and wipes Shopify's homepage SEO metafields.
- **Fix:** (1) Pre-populate the React form state from `blog.homepageMetaTitle ?? ""` and `blog.homepageMetaDescription ?? ""`; (2) In `updateHomepageSeo()` (`src/lib/services/platform-client.ts:551`), refuse to push if both `metaTitle?.trim()` and `metaDescription?.trim()` are empty unless an explicit `clear: true` flag is passed.

## Patch 3 — Support `edge_worker` Delivery Mode in `platform-client.ts` (Optional Phase 2)
- Today `content-generation-actions.ts:774` refuses auto-publish when a Shopify blog lacks `shopifyClientId`/`shopifyClientSecret`.
- **Workaround today (Zero NetGrid code change):** Generate posts as status `generated` (or run `auto-publish` in draft/edge mode), then run `sync-to-kv.mjs` on a 15-minute cron to publish straight into each brand's Cloudflare KV namespace.
- **Clean upstream PR:** Add `"cloudflare_worker"` as a `deliveryMode` option on `blogs` so NetGrid marks `status = 'published'` and sets `externalPostUrl = 'https://<domain>/blog/<slug>'` cleanly without asking for Shopify API keys!
