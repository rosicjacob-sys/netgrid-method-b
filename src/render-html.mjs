/**
 * MB-01: Brand-Themed SSR HTML & Markdown Renderer for NetGrid Method B.
 *
 * Fixes bugs found in 222-TOD/src/wp-escape/city-post-html.mjs:
 *  1. Raw Markdown (##, **bold**, - lists, [links](url)) was dumped verbatim into <body>.
 *  2. One hardcoded identical CSS stylesheet + class names across every brand.
 *  3. Missing OpenGraph tags, Article/Breadcrumb JSON-LD, and safe script-tag escaping.
 */

export const BRAND_THEMES = {
  bionova: {
    prefix: "bn", displayName: "BioNova",
    fontHead: "'DM Sans', system-ui, -apple-system, sans-serif",
    fontBody: "'Inter', system-ui, -apple-system, sans-serif",
    bg: "#f8fafc", surface: "#ffffff", ink: "#0f172a", muted: "#475569",
    accent: "#0e7490", accentSoft: "#ecfeff", border: "#e2e8f0",
    maxWidth: "780px", radius: "12px",
  },
  lexar: {
    prefix: "lx", displayName: "Lexar",
    fontHead: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
    fontBody: "system-ui, -apple-system, 'Segoe UI', sans-serif",
    bg: "#faf8ff", surface: "#ffffff", ink: "#1e1b4b", muted: "#4c1d95",
    accent: "#6d28d9", accentSoft: "#f3e8ff", border: "#ddd6fe",
    maxWidth: "740px", radius: "10px",
  },
  elyx: {
    prefix: "ex", displayName: "Elyx Aminos",
    fontHead: "Georgia, 'Times New Roman', serif",
    fontBody: "system-ui, -apple-system, sans-serif",
    bg: "#f9fafb", surface: "#ffffff", ink: "#111827", muted: "#4b5563",
    accent: "#047857", accentSoft: "#ecfdf5", border: "#d1d5db",
    maxWidth: "760px", radius: "8px",
  },
  default: {
    prefix: "gd", displayName: "Research Guides",
    fontHead: "system-ui, -apple-system, 'Segoe UI', sans-serif",
    fontBody: "system-ui, -apple-system, 'Segoe UI', sans-serif",
    bg: "#ffffff", surface: "#f8fafc", ink: "#18181b", muted: "#52525b",
    accent: "#1d4ed8", accentSoft: "#eff6ff", border: "#e4e4e7",
    maxWidth: "750px", radius: "10px",
  },
};

export function resolveTheme(brand) {
  const key = String(brand || "").trim().toLowerCase();
  if (key.includes("bionova")) return BRAND_THEMES.bionova;
  if (key.includes("lexar")) return BRAND_THEMES.lexar;
  if (key.includes("elyx")) return BRAND_THEMES.elyx;
  return BRAND_THEMES.default;
}

export function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Escape JSON-LD so embedded `</script>` or `<!--` can never break out of <script>. */
export function safeJsonLd(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function isHtmlBody(body) {
  const trimmed = String(body || "").trim();
  return Boolean(trimmed) && /^<(?:p|h[1-6]|div|article|section|ul|ol|blockquote|figure|table)\b/i.test(trimmed);
}

export function sanitizeHtmlBody(html) {
  return String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
}
function renderInlineMarkdown(line) {
  let out = escHtml(line);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const cleanHref = href.replace(/&amp;/g, "&");
    if (!/^(https?:\/\/|\/)/i.test(cleanHref)) return label;
    return `<a href="${escHtml(cleanHref)}">${label}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
  out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
  return out;
}

export function markdownToHtml(md, prefix = "gd") {
  let raw = String(md || "").replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n?/, "");
  let aiSummaryText = "";
  raw = raw.replace(/<!--\s*ai-summary:\s*([\s\S]*?)-->/gi, (_, txt) => { aiSummaryText = txt.trim(); return ""; });
  raw = raw.replace(/<!--[\s\S]*?-->/g, "");
  const lines = raw.split("\n"), out = [];
  let inUl = false, inOl = false, paraBuf = [];
  const flushPara = () => { if (paraBuf.length) { out.push(`<p>${renderInlineMarkdown(paraBuf.join(" "))}</p>`); paraBuf = []; } };
  const closeLists = () => { if (inUl) { out.push("</ul>"); inUl = false; } if (inOl) { out.push("</ol>"); inOl = false; } };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { flushPara(); closeLists(); continue; }
    const h = line.match(/^(#{1,4})\s+(.+)$/);
    if (h) { flushPara(); closeLists(); out.push(`<h${h[1].length}>${renderInlineMarkdown(h[2])}</h${h[1].length}>`); continue; }
    if (/^[-*_]{3,}$/.test(line)) { flushPara(); closeLists(); out.push("<hr>"); continue; }
    const ul = line.match(/^[-*]\s+(.+)$/);
    if (ul) { flushPara(); if (inOl) { out.push("</ol>"); inOl = false; } if (!inUl) { out.push("<ul>"); inUl = true; } out.push(`<li>${renderInlineMarkdown(ul[1])}</li>`); continue; }
    const ol = line.match(/^\d+\.\s+(.+)$/);
    if (ol) { flushPara(); if (inUl) { out.push("</ul>"); inUl = false; } if (!inOl) { out.push("<ol>"); inOl = true; } out.push(`<li>${renderInlineMarkdown(ol[1])}</li>`); continue; }
    const bq = line.match(/^>\s+(.+)$/);
    if (bq) { flushPara(); closeLists(); out.push(`<blockquote><p>${renderInlineMarkdown(bq[1])}</p></blockquote>`); continue; }
    if (line.startsWith("|") && line.endsWith("|") && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      flushPara(); closeLists();
      const headers = line.slice(1, -1).split("|").map((c) => c.trim());
      i++;
      const rows = [];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith("|")) { i++; rows.push(lines[i].trim().slice(1, -1).split("|").map((c) => c.trim())); }
      out.push(`<table><thead><tr>${headers.map((c) => `<th>${renderInlineMarkdown(c)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${renderInlineMarkdown(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    closeLists(); paraBuf.push(line);
  }
  flushPara(); closeLists();
  if (aiSummaryText) out.push(`<aside class="${prefix}-summary" aria-label="Quick summary"><p>${escHtml(aiSummaryText)}</p></aside>`);
  return out.join("\n");
}
function buildCss(t) {
  const p = t.prefix;
  return `body{margin:0;background:${t.bg};color:${t.ink};font:16px/1.7 ${t.fontBody}}
.${p}-shell{max-width:${t.maxWidth};margin:0 auto;padding:28px 20px 64px}
.${p}-top{display:flex;justify-content:space-between;align-items:center;padding-bottom:16px;margin-bottom:28px;border-bottom:1px solid ${t.border};font-size:14px}
.${p}-top a{color:${t.accent};text-decoration:none;font-weight:600}.${p}-top a:hover{text-decoration:underline}
.${p}-article{background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};padding:32px 28px}
.${p}-article h1{font:800 1.95rem/1.25 ${t.fontHead};margin:0 0 12px;color:${t.ink}}
.${p}-article h2{font:700 1.35rem/1.35 ${t.fontHead};margin:28px 0 10px;color:${t.ink}}
.${p}-article h3{font:700 1.08rem/1.4 ${t.fontHead};margin:20px 0 8px;color:${t.ink}}
.${p}-meta{font-size:13px;color:${t.muted};margin-bottom:22px}
.${p}-article a{color:${t.accent}}
.${p}-article ul,.${p}-article ol{padding-left:22px;margin:12px 0}.${p}-article li{margin:6px 0}
.${p}-article table{width:100%;border-collapse:collapse;margin:18px 0;font-size:14px}
.${p}-article th,.${p}-article td{border:1px solid ${t.border};padding:8px 10px;text-align:left}
.${p}-article th{background:${t.accentSoft}}
.${p}-summary{background:${t.accentSoft};border-left:4px solid ${t.accent};padding:14px 16px;border-radius:8px;margin:22px 0;font-size:14.5px}
.${p}-foot{margin-top:28px;padding-top:18px;border-top:1px solid ${t.border};display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;font-size:14px}
.${p}-foot a{color:${t.accent};text-decoration:none;font-weight:600}
.${p}-list{list-style:none;padding:0;margin:0;display:grid;gap:14px}
.${p}-card{background:${t.surface};border:1px solid ${t.border};border-radius:${t.radius};padding:18px 20px}
.${p}-card a{color:${t.ink};text-decoration:none;font:700 1.08rem/1.35 ${t.fontHead}}.${p}-card a:hover{color:${t.accent}}
.${p}-card p{margin:6px 0 0;font-size:14px;color:${t.muted}}`;
}

export function renderArticlePage(post) {
  const domain = String(post.domain || "").replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
  const slug = String(post.slug || "").replace(/^\/+|\/+$/g, "");
  const brand = post.brand || post.brandName || domain;
  const theme = resolveTheme(brand);
  const p = theme.prefix;
  const title = String(post.metaTitle || post.title || slug);
  const h1Text = String(post.title || title);
  const metaDesc = String(post.metaDescription || post.excerpt || title).slice(0, 160);
  const published = post.publishedAt || post.dateIso || "";
  const author = post.author || post.orgByline || `${brand} Editorial`;
  const canonical = `https://${domain}/blog/${slug}`;

  const rawBody = String(post.body || "");
  let bodyHtml = "";
  if (rawBody.trim()) {
    bodyHtml = isHtmlBody(rawBody) ? sanitizeHtmlBody(rawBody) : markdownToHtml(rawBody, p);
    bodyHtml = bodyHtml.replace(/^\s*<h1\b[^>]*>[\s\S]*?<\/h1>\s*/i, "");
  }

  const graph = [];
  if (post.jsonLd) {
    if (Array.isArray(post.jsonLd["@graph"])) graph.push(...post.jsonLd["@graph"]);
    else graph.push(post.jsonLd);
  }
  if (!graph.some((n) => n && /Article|BlogPosting/i.test(String(n["@type"] || "")))) {
    graph.unshift({
      "@type": "BlogPosting", headline: h1Text, description: metaDesc, mainEntityOfPage: canonical,
      author: { "@type": "Organization", name: author }, publisher: { "@type": "Organization", name: String(brand) },
      ...(published ? { datePublished: published } : {}),
    });
  }
  const schemaScript = graph.length
    ? `<script type="application/ld+json">${safeJsonLd({ "@context": "https://schema.org", "@graph": graph })}</script>` : "";

  return `<!DOCTYPE html>
<html lang="en"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escHtml(title)}</title><meta name="description" content="${escHtml(metaDesc)}">
  <link rel="canonical" href="${escHtml(canonical)}">
  <meta property="og:type" content="article"><meta property="og:title" content="${escHtml(title)}">
  <meta property="og:description" content="${escHtml(metaDesc)}"><meta property="og:url" content="${escHtml(canonical)}">
  ${schemaScript}<style>${buildCss(theme)}</style>
</head><body><div class="${p}-shell">
  <nav class="${p}-top" aria-label="Breadcrumb"><a href="https://${escHtml(domain)}/">&larr; ${escHtml(brand)} Store</a><a href="/blog">All Guides</a></nav>
  <article class="${p}-article">
    <h1>${escHtml(h1Text)}</h1>
    <div class="${p}-meta">By ${escHtml(author)}${published ? ` &middot; <time datetime="${escHtml(published)}">${escHtml(String(published).slice(0, 10))}</time>` : ""}</div>
    ${bodyHtml}
  </article>
  <footer class="${p}-foot"><a href="/blog">&larr; Browse all ${escHtml(brand)} guides</a><a href="https://${escHtml(domain)}/collections/all">Shop ${escHtml(brand)} &rarr;</a></footer>
</div></body></html>`;
}
export function renderBlogIndexPage({ domain, brand, city, posts = [] }) {
  const cleanDomain = String(domain || "").toLowerCase();
  const label = brand || cleanDomain;
  const theme = resolveTheme(label);
  const p = theme.prefix;
  const heading = city ? `${label} — ${city} Research Guides` : `${label} Research Guides`;
  const canonical = `https://${cleanDomain}/blog`;
  const cards = posts
    .map((item) => `<li class="${p}-card"><a href="/blog/${escHtml(item.slug)}">${escHtml(item.title)}</a>${item.metaDescription ? `<p>${escHtml(item.metaDescription)}</p>` : ""}</li>`)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en"><head>
  <meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escHtml(heading)}</title>
  <meta name="description" content="${escHtml(`Local research guides, FAQs, and shipping updates from ${label}.`)}">
  <link rel="canonical" href="${escHtml(canonical)}">
  <style>${buildCss(theme)}</style>
</head><body><div class="${p}-shell">
  <nav class="${p}-top"><a href="https://${escHtml(cleanDomain)}/">&larr; Back to ${escHtml(label)}</a><span>${posts.length} guide${posts.length === 1 ? "" : "s"}</span></nav>
  <h1 style="font:800 1.8rem/1.25 ${theme.fontHead};margin:0 0 18px">${escHtml(heading)}</h1>
  <ul class="${p}-list">${cards || `<li class="${p}-card"><p>Guides are being published for ${escHtml(label)}.</p></li>`}</ul>
</div></body></html>`;
}

export function renderLlmsTxt({ domain, brand, city, region, posts = [] }) {
  const cleanDomain = String(domain || "").toLowerCase();
  const label = brand || cleanDomain;
  const loc = [city, region].filter(Boolean).join(", ");
  const lines = [
    `# ${label}`,
    `> Research peptide catalog and local guides${loc ? ` serving ${loc}` : ""}.`,
    "",
    "## Storefront",
    `- [Home](https://${cleanDomain}/)`,
    `- [Catalog](https://${cleanDomain}/collections/all)`,
    `- [Guides Index](https://${cleanDomain}/blog)`,
    "",
    "## Published Guides",
    ...posts.map((p) => `- [${p.title}](https://${cleanDomain}/blog/${p.slug})${p.dateIso ? ` (${p.dateIso})` : ""}`),
  ];
  return lines.join("\n") + "\n";
}

export function renderSitemapXml({ domain, posts = [], todayIso }) {
  const cleanDomain = String(domain || "").toLowerCase();
  const today = todayIso || new Date().toISOString().slice(0, 10);
  const urls = [
    `  <url><loc>https://${escHtml(cleanDomain)}/blog</loc><lastmod>${escHtml(today)}</lastmod><changefreq>daily</changefreq></url>`,
    ...posts.map((p) => `  <url><loc>https://${escHtml(cleanDomain)}/blog/${escHtml(p.slug)}</loc><lastmod>${escHtml(String(p.publishedAt || p.dateIso || today).slice(0, 10))}</lastmod><changefreq>weekly</changefreq></url>`),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

