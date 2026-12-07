#!/usr/bin/env node
/**
 * MB-07: Live 10-Point Method B Edge Smoke Verifier.
 *
 * Run against any store after deploying the Cloudflare Worker:
 *   node scripts/verify-store-edge.mjs --domain bionovaflorida.com [--slug <slug>] [--base-url https://bionovaflorida.com]
 *
 * Exits 0 ONLY if all mandatory checks PASS; exits 1 with exact failing check names otherwise.
 */
import { pathToFileURL } from "node:url";

export async function verifyStoreEdge({ domain, baseUrl, slug, fetchImpl = globalThis.fetch }) {
  const origin = (baseUrl || `https://${domain}`).replace(/\/+$/, "");
  const checks = [];
  const push = (id, pass, detail) => checks.push({ id, pass: Boolean(pass), detail });

  // 1. Storefront homepage untouched & 200
  const homeRes = await fetchImpl(`${origin}/`, { redirect: "follow" });
  const homeHtml = homeRes.ok ? await homeRes.text() : "";
  push("01_storefront_home_200", homeRes.status === 200 && homeHtml.length > 200, `status=${homeRes.status} bytes=${homeHtml.length}`);

  // 2. /blog index returns 200 SSR HTML
  const idxRes = await fetchImpl(`${origin}/blog`, { redirect: "follow" });
  const idxHtml = idxRes.ok ? await idxRes.text() : "";
  push("02_blog_index_200", idxRes.status === 200 && /<html/i.test(idxHtml), `status=${idxRes.status} bytes=${idxHtml.length}`);

  // Resolve a post slug from index HTML if not passed explicitly
  let testSlug = slug;
  if (!testSlug && idxHtml) {
    const m = idxHtml.match(/href="\/blog\/([a-z0-9][a-z0-9-]+)"/i);
    if (m) testSlug = m[1];
  }

  // 3-7. /blog/<slug> SSR HTML quality, no raw markdown, canonical, JSON-LD, no fingerprint header
  let postRes = null, postHtml = "";
  if (testSlug) {
    postRes = await fetchImpl(`${origin}/blog/${testSlug}`, { redirect: "follow" });
    postHtml = postRes.ok ? await postRes.text() : "";
  }
  push("03_blog_post_200", Boolean(postRes && postRes.status === 200 && postHtml.length > 300), testSlug ? `slug=${testSlug} status=${postRes?.status}` : "no slug found in /blog");
  const hasRawMd = /(^|[\n>])\s*#{1,3}\s+[A-Za-z]|\*\*[A-Za-z0-9]/.test(postHtml);
  push("04_no_raw_markdown", Boolean(postHtml) && !hasRawMd, hasRawMd ? "raw Markdown tokens detected in HTML!" : "clean HTML");
  const hasCanon = Boolean(postHtml) && new RegExp(`rel="canonical"[^>]*https://${domain.replace(/\./g, "\\.")}/blog/${testSlug || ""}`, "i").test(postHtml);
  push("05_canonical_exact", hasCanon, hasCanon ? `https://${domain}/blog/${testSlug}` : "missing or mismatched canonical");
  const hasLd = Boolean(postHtml) && /<script type="application\/ld\+json">/i.test(postHtml);
  push("06_json_ld_present", hasLd, hasLd ? "application/ld+json present" : "missing JSON-LD");
  const leakedHdr = postRes?.headers?.get("x-served-by") || postRes?.headers?.get("x-netgrid-worker") || "";
  push("07_zero_fingerprint_header", Boolean(postRes) && !leakedHdr, leakedHdr ? `LEAKED HEADER: ${leakedHdr}` : "clean headers");

  // 8. /llms.txt
  const llmsRes = await fetchImpl(`${origin}/llms.txt`);
  const llmsTxt = llmsRes.ok ? await llmsRes.text() : "";
  push("08_llms_txt_200", llmsRes.status === 200 && llmsTxt.includes("#"), `status=${llmsRes.status} bytes=${llmsTxt.length}`);

  // 9. /sitemap-guides.xml
  const smRes = await fetchImpl(`${origin}/sitemap-guides.xml`);
  const smTxt = smRes.ok ? await smRes.text() : "";
  push("09_sitemap_guides_xml", smRes.status === 200 && smTxt.includes("<urlset") && smTxt.includes(`/blog/`), `status=${smRes.status}`);

  // 10. Path traversal rejected (404) & /cart never hijacked by worker
  const badRes = await fetchImpl(`${origin}/blog/..%2fetc%2fpasswd`);
  const cartRes = await fetchImpl(`${origin}/cart`);
  const cartHdr = cartRes.headers?.get("x-served-by") || "";
  push("10_security_and_cart_bypass", (badRes.status === 404 || badRes.status === 400) && !cartHdr, `traversal=${badRes.status} cart=${cartRes.status}`);

  const passed = checks.filter((c) => c.pass).length;
  return { domain, ok: passed === checks.length, passed, total: checks.length, checks };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
  const domain = opt("domain");
  if (!domain) { console.error("Usage: node scripts/verify-store-edge.mjs --domain bionovaflorida.com [--slug <slug>]"); process.exit(2); }
  const res = await verifyStoreEdge({ domain, baseUrl: opt("base-url"), slug: opt("slug") });
  for (const c of res.checks) console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.id.padEnd(28)} ${c.detail}`);
  console.log(`\nResult: ${res.passed}/${res.total} checks passed for ${domain}`);
  process.exit(res.ok ? 0 : 1);
}
