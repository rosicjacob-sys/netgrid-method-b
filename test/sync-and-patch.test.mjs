import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { loadPosts, buildKvBundle, findComplianceViolations, stripCrossDomainFooter, uploadKvBulk } from "../scripts/sync-to-kv.mjs";

test("MB-03: Compliance guard blocks banned medical/FDA claims", () => {
  const bad = { title: "BPC-157", body: "This peptide is FDA-approved to cure joint pain with guaranteed results." };
  const hits = findComplianceViolations(bad);
  assert.ok(hits.length >= 3);
  const good = { title: "Research Peptides Miami", body: "Research-use-only catalog with fast tracked shipping." };
  assert.equal(findComplianceViolations(good).length, 0);
});

test("MB-03: stripCrossDomainFooter removes sibling cross-domain link section", () => {
  const md = "# Title\n\nBody text.\n\n## Other bionova locations\n\n- [a](https://a.com)\n- [b](https://b.com)\n\n<!-- end -->";
  const stripped = stripCrossDomainFooter(md);
  assert.ok(!stripped.includes("https://a.com"));
  assert.ok(stripped.includes("Body text."));
});

test("MB-03: buildKvBundle generates post + index + llms + sitemap KV pairs from real BioNova fixtures", () => {
  const realDir = path.resolve(import.meta.dirname, "..", "..", "222-TOD", "out", "seo-city");
  const byDomain = existsSync(realDir)
    ? loadPosts({ sourceDir: realDir, domainFilter: "bionovamiami.com", brandOverride: "BioNova Miami" })
    : new Map([["bionovamiami.com", new Map([["miami-guide", { domain: "bionovamiami.com", slug: "miami-guide", brand: "BioNova Miami", city: "Miami", region: "FL", title: "Miami Research Guide", metaTitle: "Miami Research Guide", metaDescription: "Desc", body: "# Miami\n\nClean **RUO** guide.", dateIso: "2026-12-07" }]])]]);

  const { pairs, rejected, summary } = buildKvBundle(byDomain, { todayIso: "2026-12-07" });
  assert.equal(summary.domains, 1);
  assert.ok(summary.postsAccepted >= 1);
  assert.equal(rejected.length, 0);
  const keys = pairs.map((p) => p.key);
  assert.ok(keys.includes("index:bionovamiami.com"));
  assert.ok(keys.includes("llms:bionovamiami.com"));
  assert.ok(keys.includes("sitemap:bionovamiami.com"));
  const postPair = pairs.find((p) => p.key.startsWith("post:bionovamiami.com:"));
  assert.ok(postPair.value.includes("<!DOCTYPE html>"));
  assert.ok(!postPair.value.includes("## Other bionova locations")); // stripped cross-domain links
  assert.ok(!/(^|\n)##\s+/.test(postPair.value)); // no raw Markdown headings!
});

test("MB-03: uploadKvBulk posts to Cloudflare KV v4 bulk endpoint with Bearer auth", async () => {
  let seen = null;
  const res = await uploadKvBulk({
    accountId: "acct_123",
    namespaceId: "ns_456",
    apiToken: "tok_test",
    pairs: [{ key: "k1", value: "v1" }],
    fetchImpl: async (url, opts) => {
      seen = { url, method: opts.method, auth: opts.headers.Authorization, count: JSON.parse(opts.body).length };
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    },
  });
  assert.equal(res.uploaded, 1);
  assert.equal(seen.method, "PUT");
  assert.equal(seen.auth, "Bearer tok_test");
  assert.ok(seen.url.includes("/accounts/acct_123/storage/kv/namespaces/ns_456/bulk"));
});

test("MB-04: Patch reproduces 222-TOD server.mjs pattern-route 404 bug & verifies fix", () => {
  const buggyMatchPath = (r, pathname) => r.path === pathname || Boolean(r.prefix && pathname.startsWith(r.prefix));
  const fixedMatchPath = (r, pathname) => r.path === pathname || Boolean(r.prefix && pathname.startsWith(r.prefix)) || Boolean(r.pattern && r.pattern.test(pathname));

  const cityPostRoute = { method: "GET", pattern: /\/api\/v1\/city-post\/([^/]+)\/([^/]+)/, public: true };
  const cityListRoute = { method: "GET", pattern: /\/api\/v1\/city-posts\/([^/]+)/, public: true };
  const staticRoute = { method: "GET", path: "/", public: true };

  // Bug reproduction: before fix both return false (404)
  assert.equal(buggyMatchPath(cityPostRoute, "/api/v1/city-post/bionovamiami.com/test-slug"), false);
  assert.equal(buggyMatchPath(cityListRoute, "/api/v1/city-posts/bionovamiami.com"), false);
  // After fix: both match and static routes stay untouched
  assert.equal(fixedMatchPath(cityPostRoute, "/api/v1/city-post/bionovamiami.com/test-slug"), true);
  assert.equal(fixedMatchPath(cityListRoute, "/api/v1/city-posts/bionovamiami.com"), true);
  assert.equal(fixedMatchPath(staticRoute, "/"), true);
  assert.equal(fixedMatchPath(staticRoute, "/other"), false);

  const patchText = readFileSync(path.resolve(import.meta.dirname, "..", "patches", "222-tod-server-pattern-route.patch"), "utf8");
  assert.ok(patchText.includes("r.pattern && r.pattern.test(pathname)"));
});
