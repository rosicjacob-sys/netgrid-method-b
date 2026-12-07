/**
 * MB-02: Production Cloudflare Worker — NetGrid Method B (Edge HTML Delivery).
 *
 * Deploy ONE Worker + ONE KV namespace per Cloudflare account (never shared across accounts).
 * Hardening fixes over the 222-TOD prototype:
 *  - KV-first serving (~10ms, 100% uptime, zero home-PC tunnel dependency) + optional origin fallback.
 *  - Zero fingerprint headers (no X-Served-By, no vendor markers).
 *  - Hard line-1 bypass for checkout/cart/account/admin/assets/apps.
 *  - Serves /blog, /blog/<slug>, /llms.txt, /sitemap-guides.xml, and augments /robots.txt.
 *  - Strict slug regex blocking path traversal; opt-in HTMLRewriter footer link (OFF by default).
 */

export const BYPASS_PREFIXES = [
  "/cart", "/checkouts", "/checkout", "/account", "/admin",
  "/cdn/", "/apps/", "/wallets/", "/services/", "/payments/",
  "/sf_private_access_tokens", "/api/", "/wp-admin", "/wp-login.php",
];

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,140}$/;

export function normalizeHost(hostname) {
  return String(hostname || "").toLowerCase().replace(/^www\./, "");
}

export function shouldBypass(pathname) {
  const lower = String(pathname || "/").toLowerCase();
  return BYPASS_PREFIXES.some((p) => lower === p || lower.startsWith(p));
}

function htmlHeaders(ttl = 3600) {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": `public, max-age=${ttl}, stale-while-revalidate=86400`,
    "X-Content-Type-Options": "nosniff",
  };
}

function textHeaders(contentType, ttl = 3600) {
  return {
    "Content-Type": contentType,
    "Cache-Control": `public, max-age=${ttl}`,
    "X-Content-Type-Options": "nosniff",
  };
}

async function readKvOrOrigin(env, kvKey, originPath, fetchImpl) {
  if (env.GUIDES_KV && typeof env.GUIDES_KV.get === "function") {
    const cached = await env.GUIDES_KV.get(kvKey);
    if (cached !== null && cached !== undefined) return { ok: true, body: cached };
  }
  if (env.ORIGIN_BASE && originPath) {
    try {
      const base = String(env.ORIGIN_BASE).replace(/\/+$/, "");
      const headers = env.ORIGIN_TOKEN ? { Authorization: `Bearer ${env.ORIGIN_TOKEN}` } : {};
      const res = await fetchImpl(`${base}${originPath}`, { headers });
      if (res.ok) return { ok: true, body: await res.text() };
    } catch {
      // Fail open safely — never 500 a live storefront
    }
  }
  return { ok: false, body: null };
}

export function augmentRobotsTxt(original, host) {
  const base = String(original || "").trimEnd();
  const sitemapLine = `Sitemap: https://${host}/sitemap-guides.xml`;
  const additions = [];
  if (!base.toLowerCase().includes(sitemapLine.toLowerCase())) additions.push("", sitemapLine);
  for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) {
    if (!new RegExp(`User-agent:\\s*${bot}\\b`, "i").test(base)) {
      additions.push("", `User-agent: ${bot}`, "Allow: /blog", "Allow: /llms.txt");
    }
  }
  return additions.length ? `${base}\n${additions.join("\n")}\n` : `${base}\n`;
}

export async function handleRequest(request, env = {}, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const url = new URL(request.url);
  const host = normalizeHost(url.hostname);
  const path = url.pathname;

  if ((request.method !== "GET" && request.method !== "HEAD") || shouldBypass(path)) {
    return fetchImpl(request);
  }
  if (path === "/blog" || path === "/blog/") {
    const hit = await readKvOrOrigin(env, `index:${host}`, `/api/v1/edge/index/${encodeURIComponent(host)}`, fetchImpl);
    return hit.ok ? new Response(hit.body, { status: 200, headers: htmlHeaders(1800) }) : fetchImpl(request);
  }
  if (path.startsWith("/blog/")) {
    const rawSlug = path.slice("/blog/".length).replace(/\/$/, "");
    if (!SLUG_RE.test(rawSlug)) {
      return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    }
    const hit = await readKvOrOrigin(env, `post:${host}:${rawSlug}`, `/api/v1/city-post/${encodeURIComponent(host)}/${encodeURIComponent(rawSlug)}`, fetchImpl);
    return hit.ok ? new Response(hit.body, { status: 200, headers: htmlHeaders(3600) }) : fetchImpl(request);
  }
  if (path === "/llms.txt") {
    const hit = await readKvOrOrigin(env, `llms:${host}`, `/api/v1/edge/llms/${encodeURIComponent(host)}`, fetchImpl);
    return hit.ok ? new Response(hit.body, { status: 200, headers: textHeaders("text/plain; charset=utf-8", 3600) }) : fetchImpl(request);
  }
  if (path === "/sitemap-guides.xml") {
    const hit = await readKvOrOrigin(env, `sitemap:${host}`, `/api/v1/edge/sitemap/${encodeURIComponent(host)}`, fetchImpl);
    return hit.ok ? new Response(hit.body, { status: 200, headers: textHeaders("application/xml; charset=utf-8", 3600) }) : new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  if (path === "/robots.txt" && env.AUGMENT_ROBOTS !== "0") {
    const upstream = await fetchImpl(request);
    if (upstream.ok) return new Response(augmentRobotsTxt(await upstream.text(), host), { status: 200, headers: textHeaders("text/plain; charset=utf-8", 3600) });
    return upstream;
  }
  if ((path === "/" || path === "") && env.INJECT_FOOTER_LINK === "1") {
    const upstream = await fetchImpl(request);
    const ct = upstream.headers.get("Content-Type") || "";
    if (upstream.ok && ct.includes("text/html") && typeof globalThis.HTMLRewriter === "function") {
      const label = env.FOOTER_LINK_LABEL || "Research Guides";
      return new globalThis.HTMLRewriter().on("footer", {
        element(el) { el.append(`<div style="text-align:center;padding:8px 0;font-size:13px"><a href="/blog">${label}</a></div>`, { html: true }); },
      }).transform(upstream);
    }
    return upstream;
  }
  return fetchImpl(request);
}

export default {
  async fetch(request, env) { return handleRequest(request, env); },
};
