#!/usr/bin/env node
/**
 * MB-03: NetGrid / Sidecar Artifact -> Cloudflare KV Sync Engine.
 * Builds isolated per-CF-account KV bulk payloads:
 *   post:<domain>:<slug>, index:<domain>, llms:<domain>, sitemap:<domain>
 * Default is --dry-run (zero live writes). Pass --live with CF_ACCOUNT_ID / CF_KV_NAMESPACE_ID / CF_API_TOKEN.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { renderArticlePage, renderBlogIndexPage, renderLlmsTxt, renderSitemapXml } from "../src/render-html.mjs";

export const BANNED_CLAIM_PATTERNS = [
  /\bcure[sd]?\b/i,
  /\btreat(?:s|ed|ing|ment)?\b/i,
  /\bfda[- ]approved\b/i,
  /\bguaranteed results\b/i,
  /\bno side effects\b/i,
  /\b100%\s*safe\b/i,
  /\binjectable weight loss drug\b/i,
];

export function findComplianceViolations(post) {
  const haystack = `${post.title || ""}\n${post.metaTitle || ""}\n${post.metaDescription || ""}\n${post.body || ""}`;
  const hits = [];
  for (const re of BANNED_CLAIM_PATTERNS) {
    const m = haystack.match(re);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function stripCrossDomainFooter(body) {
  return String(body || "").replace(/\n## Other [^\n]+ locations[\s\S]*?(?=\n<!--|\n## |$)/i, "\n");
}

export function slugify(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120);
}

export function loadPosts({ sourceJson, sourceDir, domainFilter, brandOverride, stripCrossDomain = true }) {
  const byDomain = new Map();
  const addPost = (raw) => {
    const domain = String(raw.domain || "").toLowerCase().replace(/^https?:\/\//i, "").replace(/^www\./, "").replace(/\/.*$/, "");
    if (!domain || (domainFilter && domain !== domainFilter.toLowerCase())) return;
    const slug = raw.slug ? slugify(raw.slug) : slugify(raw.title || raw.topic || raw.id);
    if (!slug) return;
    const body = stripCrossDomain ? stripCrossDomainFooter(raw.body || "") : String(raw.body || "");
    const item = {
      domain, slug,
      brand: brandOverride || raw.brandName || raw.brand || domain,
      city: raw.city || "", region: raw.region || "",
      title: raw.title || slug,
      metaTitle: raw.metaTitle || raw.meta_title || raw.title || slug,
      metaDescription: raw.metaDescription || raw.meta_description || raw.excerpt || "",
      body,
      author: raw.author || raw.orgByline || raw.org_byline || "",
      dateIso: String(raw.publishedAt || raw.published_at || raw.dateIso || "").slice(0, 10),
      jsonLd: raw.jsonLd || null,
    };
    if (!byDomain.has(domain)) byDomain.set(domain, new Map());
    byDomain.get(domain).set(slug, item);
  };

  if (sourceJson && existsSync(sourceJson)) {
    const parsed = JSON.parse(readFileSync(sourceJson, "utf8"));
    for (const r of Array.isArray(parsed) ? parsed : (parsed.posts || [])) addPost(r);
  }
  if (sourceDir && existsSync(sourceDir)) {
    for (const ent of readdirSync(sourceDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const dom = ent.name.toLowerCase();
      if (domainFilter && dom !== domainFilter.toLowerCase()) continue;
      const dir = path.join(sourceDir, ent.name);
      for (const f of readdirSync(dir).filter((n) => n.endsWith(".payload.json"))) {
        try { const p = JSON.parse(readFileSync(path.join(dir, f), "utf8")); addPost({ ...p, domain: p.domain || dom }); } catch { /* skip */ }
      }
    }
  }
  return byDomain;
}
export function buildKvBundle(byDomain, { todayIso } = {}) {
  const pairs = [];
  const rejected = [];
  const summary = { domains: 0, postsAccepted: 0, postsRejected: 0, kvKeys: 0 };

  for (const [domain, postMap] of byDomain.entries()) {
    const accepted = [];
    for (const post of postMap.values()) {
      const violations = findComplianceViolations(post);
      if (violations.length) { rejected.push({ domain, slug: post.slug, violations }); summary.postsRejected++; continue; }
      pairs.push({ key: `post:${domain}:${post.slug}`, value: renderArticlePage(post), metadata: { domain, type: "post", updatedAt: todayIso || new Date().toISOString() } });
      accepted.push(post);
      summary.postsAccepted++;
    }
    if (!accepted.length) continue;
    accepted.sort((a, b) => String(b.dateIso).localeCompare(String(a.dateIso)) || a.slug.localeCompare(b.slug));
    const sample = accepted[0];
    pairs.push({ key: `index:${domain}`, value: renderBlogIndexPage({ domain, brand: sample.brand, city: sample.city, posts: accepted }), metadata: { domain, type: "index" } });
    pairs.push({ key: `llms:${domain}`, value: renderLlmsTxt({ domain, brand: sample.brand, city: sample.city, region: sample.region, posts: accepted }), metadata: { domain, type: "llms" } });
    pairs.push({ key: `sitemap:${domain}`, value: renderSitemapXml({ domain, posts: accepted, todayIso }), metadata: { domain, type: "sitemap" } });
    summary.domains++;
  }
  summary.kvKeys = pairs.length;
  return { pairs, rejected, summary };
}

export async function uploadKvBulk({ accountId, namespaceId, apiToken, pairs, fetchImpl = globalThis.fetch }) {
  if (!accountId || !namespaceId || !apiToken) {
    throw new Error("CF_ACCOUNT_ID, CF_KV_NAMESPACE_ID, and CF_API_TOKEN are required for --live upload");
  }
  const CHUNK = 500;
  let uploaded = 0;
  for (let i = 0; i < pairs.length; i += CHUNK) {
    const slice = pairs.slice(i, i + CHUNK);
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/storage/kv/namespaces/${encodeURIComponent(namespaceId)}/bulk`;
    const res = await fetchImpl(url, {
      method: "PUT",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(slice),
    });
    if (!res.ok) throw new Error(`Cloudflare KV bulk upload failed (${res.status}): ${await res.text()}`);
    uploaded += slice.length;
  }
  return { uploaded };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };
  const live = args.includes("--live");
  const byDomain = loadPosts({
    sourceJson: opt("source-json"),
    sourceDir: opt("source-dir"),
    domainFilter: opt("domain"),
    brandOverride: opt("brand"),
    stripCrossDomain: !args.includes("--keep-cross-domain"),
  });
  const { pairs, rejected, summary } = buildKvBundle(byDomain);
  const outDir = path.resolve(opt("out-dir") || "out/kv-bundles");
  mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `${slugify(opt("domain") || opt("brand") || "fleet")}-kv-bundle.json`);
  writeFileSync(outFile, JSON.stringify({ generatedAt: new Date().toISOString(), summary, rejected, pairs }, null, 2));
  console.log(`sync-to-kv: ${summary.domains} domain(s), ${summary.postsAccepted} accepted, ${summary.postsRejected} rejected, ${summary.kvKeys} KV keys -> ${outFile}`);
  if (live) {
    const r = await uploadKvBulk({ accountId: process.env.CF_ACCOUNT_ID, namespaceId: process.env.CF_KV_NAMESPACE_ID, apiToken: process.env.CF_API_TOKEN, pairs });
    console.log(`sync-to-kv: LIVE upload complete (${r.uploaded} KV keys written)`);
  }
}
