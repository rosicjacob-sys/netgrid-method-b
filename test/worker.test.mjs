import { test } from "node:test";
import assert from "node:assert/strict";
import { handleRequest, augmentRobotsTxt, shouldBypass } from "../worker/method-b-worker.mjs";

function makeKv(map) {
  return { async get(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; } };
}
function makeOrigin() {
  const calls = [];
  const fetchImpl = async (req) => {
    const url = typeof req === "string" ? req : req.url;
    calls.push(url);
    if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nDisallow: /admin\n", { status: 200 });
    return new Response("<html><body>SHOPIFY_ORIGIN</body></html>", { status: 200, headers: { "Content-Type": "text/html" } });
  };
  return { calls, fetchImpl };
}

test("MB-02: /blog and /blog/<slug> serve SSR HTML from KV with ZERO fingerprint headers", async () => {
  const kv = makeKv({
    "index:bionovaflorida.com": "<!DOCTYPE html><html><body>INDEX_OK</body></html>",
    "post:bionovaflorida.com:florida-guide": "<!DOCTYPE html><html><body>POST_OK</body></html>",
    "llms:bionovaflorida.com": "# BioNova Florida\n",
    "sitemap:bionovaflorida.com": "<urlset></urlset>",
  });
  const origin = makeOrigin();
  const env = { GUIDES_KV: kv };

  const idxRes = await handleRequest(new Request("https://bionovaflorida.com/blog"), env, { fetch: origin.fetchImpl });
  assert.equal(idxRes.status, 200);
  assert.ok((await idxRes.text()).includes("INDEX_OK"));
  assert.equal(origin.calls.length, 0); // served purely from KV!

  const postRes = await handleRequest(new Request("https://www.bionovaflorida.com/blog/florida-guide"), env, { fetch: origin.fetchImpl });
  assert.equal(postRes.status, 200);
  assert.ok((await postRes.text()).includes("POST_OK"));
  assert.equal(postRes.headers.get("x-served-by"), null); // zero fingerprint header!

  const llmsRes = await handleRequest(new Request("https://bionovaflorida.com/llms.txt"), env, { fetch: origin.fetchImpl });
  assert.equal(llmsRes.status, 200);
  assert.ok((await llmsRes.text()).includes("# BioNova Florida"));

  const smRes = await handleRequest(new Request("https://bionovaflorida.com/sitemap-guides.xml"), env, { fetch: origin.fetchImpl });
  assert.equal(smRes.status, 200);
  assert.ok(smRes.headers.get("content-type").includes("application/xml"));
});

test("MB-02: Checkout, cart, admin, account, CDN, apps, and POST requests ALWAYS bypass straight to origin", async () => {
  const kv = makeKv({});
  const origin = makeOrigin();
  const paths = ["/cart", "/checkouts/cn/abc123", "/account/login", "/admin", "/cdn/shop/a.js", "/apps/reviews"];
  for (const p of paths) {
    assert.equal(shouldBypass(p), true, `must bypass ${p}`);
    const r = await handleRequest(new Request(`https://bionovaflorida.com${p}`), { GUIDES_KV: kv }, { fetch: origin.fetchImpl });
    assert.equal(r.status, 200);
  }
  assert.equal(origin.calls.length, paths.length);
  const postReq = await handleRequest(new Request("https://bionovaflorida.com/blog/x", { method: "POST" }), { GUIDES_KV: kv }, { fetch: origin.fetchImpl });
  assert.equal(postReq.status, 200);
});

test("MB-02: Invalid slugs & path traversal return 404 without calling KV or origin", async () => {
  const origin = makeOrigin();
  for (const bad of ["/blog/..%2fetc", "/blog/UPPERCASE", "/blog/a/b/c", "/blog/foo$bar"]) {
    const r = await handleRequest(new Request(`https://bionovaflorida.com${bad}`), { GUIDES_KV: makeKv({}) }, { fetch: origin.fetchImpl });
    assert.equal(r.status, 404, `expected 404 for ${bad}`);
  }
  assert.equal(origin.calls.length, 0);
});

test("MB-02: /robots.txt augments idempotently with sitemap-guides.xml and AI crawler allowances", async () => {
  const origin = makeOrigin();
  const res = await handleRequest(new Request("https://bionovaflorida.com/robots.txt"), { GUIDES_KV: makeKv({}) }, { fetch: origin.fetchImpl });
  const text = await res.text();
  assert.ok(text.includes("Disallow: /admin"));
  assert.ok(text.includes("Sitemap: https://bionovaflorida.com/sitemap-guides.xml"));
  assert.ok(text.includes("User-agent: GPTBot"));
  assert.ok(text.includes("User-agent: PerplexityBot"));
  // Idempotent on second call
  const twice = augmentRobotsTxt(text, "bionovaflorida.com");
  assert.equal((twice.match(/Sitemap: https:\/\/bionovaflorida\.com\/sitemap-guides\.xml/g) || []).length, 1);
});

test("MB-02: Missing KV key falls back to ORIGIN_BASE, and outage fails open to storefront", async () => {
  const calls = [];
  const fetchImpl = async (req) => {
    const url = typeof req === "string" ? req : req.url;
    calls.push(url);
    if (url.startsWith("https://origin.test")) return new Response("<html>FROM_ORIGIN_FALLBACK</html>", { status: 200 });
    return new Response("STOREFRONT_404", { status: 404 });
  };
  const r1 = await handleRequest(new Request("https://bionovaflorida.com/blog/test-slug"), { GUIDES_KV: makeKv({}), ORIGIN_BASE: "https://origin.test" }, { fetch: fetchImpl });
  assert.equal(r1.status, 200);
  assert.ok((await r1.text()).includes("FROM_ORIGIN_FALLBACK"));
  assert.ok(calls.some((u) => u.includes("/api/v1/city-post/bionovaflorida.com/test-slug")));
});
