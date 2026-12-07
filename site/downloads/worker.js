// P6.T11b: Production Method B Cloudflare Worker (KV-first + optional SIDECAR_BASE fallback).
// Deploy ONE isolated Worker + ONE KV namespace per Cloudflare account (never shared across accounts).
// Hardened 2026-12-07:
//  - Serves /blog, /blog/<slug>, /llms.txt, /sitemap-guides.xml from edge KV (~10ms, 100% uptime)
//    with graceful fallback to SIDECAR_BASE (/api/v1/city-post/*) if configured
//  - Zero fingerprint headers (NO X-Served-By or vendor headers)
//  - Hard line-1 bypass for /cart, /checkouts, /account, /admin, /cdn/, /apps/, /api/ and non-GET
//  - Strict slug regex blocking path traversal; idempotent /robots.txt AI crawler + sitemap append
//  - Opt-in HTMLRewriter footer link (INJECT_FOOTER_LINK=1); OFF by default (zero storefront mutation)
//
// Deploy: npx wrangler deploy -c fleet/bionova/wrangler/<cf-account>.wrangler.toml

const BYPASS = ['/cart', '/checkouts', '/checkout', '/account', '/admin', '/cdn/', '/apps/', '/wallets/', '/services/', '/payments/', '/api/', '/wp-admin', '/wp-login.php'];
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,140}$/;

const normalizeHost = (h) => String(h || '').toLowerCase().replace(/^www\./, '');
const shouldBypass = (p) => { const lo = String(p || '/').toLowerCase(); return BYPASS.some((b) => lo === b || lo.startsWith(b)); };
const hdrs = (ct, ttl = 3600) => ({ 'Content-Type': ct, 'Cache-Control': `public, max-age=${ttl}`, 'X-Content-Type-Options': 'nosniff' }); // policy-exempt: HTTP cache TTL

async function readEdge(env, kvKey, originPath, fetchImpl) {
  if (env.GUIDES_KV && typeof env.GUIDES_KV.get === 'function') {
    const val = await env.GUIDES_KV.get(kvKey);
    if (val !== null && val !== undefined) return { ok: true, body: val };
  }
  const base = env.ORIGIN_BASE || env.SIDECAR_BASE;
  if (base && originPath) {
    try {
      const headers = env.ORIGIN_TOKEN ? { Authorization: `Bearer ${env.ORIGIN_TOKEN}` } : {};
      const res = await fetchImpl(`${String(base).replace(/\/+$/, '')}${originPath}`, { headers });
      if (res.ok) return { ok: true, body: await res.text() };
    } catch { /* fail open to storefront — never 500 */ }
  }
  return { ok: false, body: null };
}

function augmentRobots(original, host) {
  const base = String(original || '').trimEnd();
  const sm = `Sitemap: https://${host}/sitemap-guides.xml`;
  const add = [];
  if (!base.toLowerCase().includes(sm.toLowerCase())) add.push('', sm);
  for (const bot of ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) {
    if (!new RegExp(`User-agent:\\s*${bot}\\b`, 'i').test(base)) add.push('', `User-agent: ${bot}`, 'Allow: /blog', 'Allow: /llms.txt');
  }
  return add.length ? `${base}\n${add.join('\n')}\n` : `${base}\n`;
}

export async function handleMethodBRequest(request, env = {}, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const url = new URL(request.url);
  const host = normalizeHost(url.hostname);
  const path = url.pathname;

  // pass through non-GET/HEAD and all revenue/admin/asset paths untouched
  if ((request.method !== 'GET' && request.method !== 'HEAD') || shouldBypass(path)) return fetchImpl(request);

  if (path === '/blog' || path === '/blog/') {
    const hit = await readEdge(env, `index:${host}`, `/api/v1/city-posts/${encodeURIComponent(host)}`, fetchImpl);
    if (hit.ok) return new Response(hit.body, { status: 200, headers: hdrs('text/html; charset=utf-8', 1800) }); // policy-exempt: index TTL
    return fetchImpl(request);
  }

  if (path.startsWith('/blog/')) {
    const slug = path.slice('/blog/'.length).replace(/\/$/, '');
    if (!SLUG_RE.test(slug)) return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const hit = await readEdge(env, `post:${host}:${slug}`, `/api/v1/city-post/${encodeURIComponent(host)}/${encodeURIComponent(slug)}`, fetchImpl);
    if (hit.ok) return new Response(hit.body, { status: 200, headers: hdrs('text/html; charset=utf-8', 3600) });
    return fetchImpl(request);
  }

  if (path === '/llms.txt') {
    const hit = await readEdge(env, `llms:${host}`, `/api/v1/edge/llms/${encodeURIComponent(host)}`, fetchImpl);
    if (hit.ok) return new Response(hit.body, { status: 200, headers: hdrs('text/plain; charset=utf-8', 3600) });
    return fetchImpl(request);
  }

  if (path === '/sitemap-guides.xml') {
    const hit = await readEdge(env, `sitemap:${host}`, `/api/v1/edge/sitemap/${encodeURIComponent(host)}`, fetchImpl);
    if (hit.ok) return new Response(hit.body, { status: 200, headers: hdrs('application/xml; charset=utf-8', 3600) });
    return new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  if (path === '/robots.txt' && env.AUGMENT_ROBOTS !== '0') {
    const upstream = await fetchImpl(request);
    if (upstream.ok) return new Response(augmentRobots(await upstream.text(), host), { status: 200, headers: hdrs('text/plain; charset=utf-8', 3600) });
    return upstream;
  }

  if ((path === '/' || path === '') && env.INJECT_FOOTER_LINK === '1') {
    const upstream = await fetchImpl(request);
    if (upstream.ok && upstream.headers.get('Content-Type')?.includes('text/html') && typeof globalThis.HTMLRewriter === 'function') {
      const label = env.FOOTER_LINK_LABEL || 'Research Guides';
      return new globalThis.HTMLRewriter().on('footer', {
        element(el) { el.append(`<div style="text-align:center;padding:8px 0;font-size:13px"><a href="/blog">${label}</a></div>`, { html: true }); },
      }).transform(upstream);
    }
    return upstream;
  }

  // pass through all other paths straight to Shopify / WordPress origin
  return fetchImpl(request);
}

export default {
  async fetch(request, env) { return handleMethodBRequest(request, env); },
};