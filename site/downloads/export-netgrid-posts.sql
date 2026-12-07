-- MB-05: Read-only SQL export from NetGrid's Neon Postgres database.
-- Pulls every ready/published article for a brand or fleet into JSON rows that
-- `scripts/method-b/sync-to-kv.mjs --source-json` consumes directly — ZERO NetGrid code changes required!
--
-- Usage (read-only psql against NetGrid DATABASE_URL):
--   psql "$NETGRID_DATABASE_URL" -t -A -f scripts/method-b/export-netgrid-posts.sql > out/bionova-posts.json
--   (Optional: uncomment `AND lower(c.name) = 'bionova'` below to export a single client only.)
--
-- Column-verified against rosicjacob-sys/netgrid-1 src/lib/db/schema.ts (commit 05a4d16):
--   blogs:           id, client_id, domain, brand_name, city, region, country_code, org_byline, status
--   generated_posts: id, blog_id, client_id, title, body, excerpt, meta_title, meta_description,
--                    status, published_at, created_at, primary_query
--   clients:         id, name, niche

SELECT COALESCE(json_agg(row_to_json(t)), '[]'::json)
FROM (
  SELECT
    gp.id,
    lower(regexp_replace(b.domain, '^www\.', '')) AS domain,
    COALESCE(b.brand_name, c.name)                AS "brandName",
    b.city,
    b.region,
    b.country_code                                AS "countryCode",
    COALESCE(b.org_byline, b.brand_name, c.name)  AS "orgByline",
    gp.title,
    gp.body,
    gp.excerpt,
    gp.meta_title                                 AS "metaTitle",
    gp.meta_description                           AS "metaDescription",
    gp.primary_query                              AS "primaryQuery",
    gp.status,
    COALESCE(gp.published_at, gp.created_at)      AS "publishedAt"
  FROM generated_posts gp
  INNER JOIN blogs b   ON b.id = gp.blog_id
  INNER JOIN clients c ON c.id = gp.client_id
  WHERE gp.status IN ('published', 'generated')
    AND gp.body IS NOT NULL
    AND length(trim(gp.body)) > 100
    AND b.status IN ('active', 'setup')
  ORDER BY b.domain ASC, COALESCE(gp.published_at, gp.created_at) DESC
) t;
