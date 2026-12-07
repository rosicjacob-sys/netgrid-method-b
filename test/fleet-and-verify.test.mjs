import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { generateAll } from "../scripts/generate-wrangler-configs.mjs";
import { verifyStoreEdge } from "../scripts/verify-store-edge.mjs";
import { renderArticlePage, renderBlogIndexPage, renderLlmsTxt, renderSitemapXml } from "../src/render-html.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

test("MB-06: BioNova 41-store manifest has exact 41 unique stores across 5 isolated CF accounts", () => {
  const fleet = JSON.parse(readFileSync(path.join(ROOT, "fleet", "bionova-41-fleet.json"), "utf8"));
  assert.equal(fleet.totalStores, 41);
  assert.equal(fleet.stores.length, 41);
  const domains = new Set(fleet.stores.map((s) => s.domain));
  assert.equal(domains.size, 41);
  const shops = new Set(fleet.stores.map((s) => s.myshopify));
  assert.equal(shops.size, 41);
  assert.equal(fleet.cfAccounts.length, 5);
  let sum = 0;
  for (const acct of fleet.cfAccounts) {
    const count = fleet.stores.filter((s) => s.cfAccount === acct.id).length;
    assert.equal(count, acct.storeCount, `CF account ${acct.id} count mismatch`);
    sum += count;
  }
  assert.equal(sum, 41);
  assert.equal(fleet.stores.filter((s) => s.dnsMode === "orange_o2o").length, 1);
  assert.equal(fleet.stores.find((s) => s.domain === "bionovaflorida.com").dnsMode, "orange_o2o");
  assert.ok(fleet.stores.some((s) => s.domain === "bionovamilwuakee.com"));
});

test("MB-07: Generator produces valid NetGrid CSV (niche=peptides, zero myshopify URLs) + 5 safe Wrangler configs", () => {
  const tmp = mkdtempSync(path.join(tmpdir(), "mb-gen-"));
  try {
    const res = generateAll({
      fleetPath: path.join(ROOT, "fleet", "bionova-41-fleet.json"),
      csvOut: path.join(tmp, "bionova.csv"),
      wranglerDir: path.join(tmp, "wrangler"),
    });
    const csvLines = readFileSync(res.csvOut, "utf8").trim().split("\n");
    assert.equal(csvLines.length, 42); // header + 41 stores
    for (const line of csvLines.slice(1)) {
      assert.ok(line.includes(",peptides,"), "niche must be exact key peptides");
      assert.ok(!line.includes("myshopify.com"), "CSV url must be public custom domain, never myshopify");
      assert.ok(line.includes(",shopify,https://"));
    }
    assert.equal(res.written.length, 5);
    let totalRouteDomains = 0;
    for (const w of res.written) {
      const toml = readFileSync(w.file, "utf8");
      const routeSection = toml.slice(toml.indexOf("routes = ["));
      assert.ok(!routeSection.includes("/cart"), "wrangler routes must NEVER touch /cart");
      assert.ok(!routeSection.includes("/checkouts"), "wrangler routes must NEVER touch /checkouts");
      assert.ok(routeSection.includes("/blog/*"));
      assert.ok(routeSection.includes("/sitemap-guides.xml"));
      totalRouteDomains += w.storeCount;
    }
    assert.equal(totalRouteDomains, 41);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("MB-07: 10-point live edge verifier passes on compliant edge mock and fails on leaky/broken mock", async () => {
  const domain = "bionovaflorida.com";
  const slug = "florida-peptides-guide";
  const post = { domain, slug, brand: "BioNova Florida", city: "Miami", region: "FL", title: "Florida Peptides Guide", metaDescription: "Fast shipping across FL.", body: "## Overview\n\nClean **RUO** guide.", dateIso: "2026-12-07" };
  const postHtml = renderArticlePage(post);
  const idxHtml = renderBlogIndexPage({ domain, brand: "BioNova Florida", city: "Miami", posts: [post] });
  const llms = renderLlmsTxt({ domain, brand: "BioNova Florida", city: "Miami", region: "FL", posts: [post] });
  const xml = renderSitemapXml({ domain, posts: [post], todayIso: "2026-12-07" });

  let leaky = false;
  const server = http.createServer((req, res) => {
    const hdrs = leaky ? { "X-Served-By": "city-post-worker" } : {};
    if (req.url === "/") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end("<html><body>" + "x".repeat(300) + "</body></html>"); }
    if (req.url === "/blog") { res.writeHead(200, { "Content-Type": "text/html", ...hdrs }); return res.end(idxHtml); }
    if (req.url === `/blog/${slug}`) { res.writeHead(200, { "Content-Type": "text/html", ...hdrs }); return res.end(leaky ? "<html>## Raw Markdown</html>" : postHtml); }
    if (req.url === "/llms.txt") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end(llms); }
    if (req.url === "/sitemap-guides.xml") { res.writeHead(200, { "Content-Type": "application/xml" }); return res.end(xml); }
    if (req.url === "/cart") { res.writeHead(200, { "Content-Type": "text/html" }); return res.end("<html>cart</html>"); }
    res.writeHead(404); res.end("Not Found");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const okRes = await verifyStoreEdge({ domain, baseUrl });
    assert.equal(okRes.ok, true, JSON.stringify(okRes.checks.filter((c) => !c.pass)));
    assert.equal(okRes.passed, 10);

    leaky = true;
    const badRes = await verifyStoreEdge({ domain, baseUrl });
    assert.equal(badRes.ok, false);
    assert.equal(badRes.checks.find((c) => c.id === "04_no_raw_markdown").pass, false);
    assert.equal(badRes.checks.find((c) => c.id === "07_zero_fingerprint_header").pass, false);
  } finally {
    server.close();
  }
});
