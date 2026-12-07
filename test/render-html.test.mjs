import { test } from "node:test";
import assert from "node:assert/strict";
import { renderArticlePage, renderBlogIndexPage, renderLlmsTxt, renderSitemapXml, markdownToHtml, resolveTheme } from "../src/render-html.mjs";

test("MB-01: Markdown converts cleanly to semantic HTML (no raw ## or **)", () => {
  const md = [
    "# Where to buy peptides in Miami",
    "",
    "Looking for **research peptides** in *Miami, FL*? See [catalog](/collections/all).",
    "",
    "## Highlights",
    "- Fast shipping",
    "- Quality verified",
    "",
    "| Compound | Form |",
    "| --- | --- |",
    "| BPC-157 | Lyophilized |",
    "",
    "<!-- ai-summary: BioNova Miami ships research peptides quickly. -->",
  ].join("\n");
  const html = markdownToHtml(md, "bn");
  assert.ok(html.includes("<strong>research peptides</strong>"));
  assert.ok(html.includes("<em>Miami, FL</em>"));
  assert.ok(html.includes("<h2>Highlights</h2>"));
  assert.ok(html.includes("<ul>") && html.includes("<li>Fast shipping</li>"));
  assert.ok(html.includes("<table>") && html.includes("<td>BPC-157</td>"));
  assert.ok(html.includes('<aside class="bn-summary"'));
  assert.ok(!html.includes("**research"));
  assert.ok(!html.includes("## Highlights"));
});

test("MB-01: renderArticlePage handles NetGrid HTML body & strips XSS/scripts safely", () => {
  const html = renderArticlePage({
    domain: "bionovaflorida.com",
    slug: "bpc-157-florida-guide",
    brand: "BioNova Florida",
    title: 'Florida Peptides & "Guide" <Test>',
    metaDescription: "Local Florida research guide.",
    body: '<h1>Duplicate H1</h1><p>Real <strong>HTML</strong> body.</p><script>alert(1)</script><p onclick="bad()">Clean</p>',
    publishedAt: "2026-12-07",
    jsonLd: { "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Test </script><script>", acceptedAnswer: { "@type": "Answer", text: "Safe" } }] },
  });
  assert.ok(html.includes('<link rel="canonical" href="https://bionovaflorida.com/blog/bpc-157-florida-guide">'));
  assert.ok(html.includes('property="og:type" content="article"'));
  assert.ok(html.includes("Real <strong>HTML</strong> body."));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(!html.includes("onclick="));
  assert.ok(!html.includes("Duplicate H1")); // deduped H1
  assert.ok(html.includes("\\u003c/script\\u003e")); // JSON-LD escaped safely
  assert.ok(!html.includes("undefined"));
});

test("MB-01: Distinct brands get distinct CSS class prefixes & palettes (anti-footprint)", () => {
  const bn = resolveTheme("BioNova Miami");
  const lx = resolveTheme("Lexar Toronto");
  const ex = resolveTheme("Elyx Aminos");
  assert.notEqual(bn.prefix, lx.prefix);
  assert.notEqual(lx.prefix, ex.prefix);
  assert.notEqual(bn.accent, lx.accent);
  const bnHtml = renderArticlePage({ domain: "bionovamiami.com", slug: "s1", brand: "BioNova", title: "T", body: "<p>Hi</p>" });
  const lxHtml = renderArticlePage({ domain: "lexartoronto.com", slug: "s1", brand: "Lexar", title: "T", body: "<p>Hi</p>" });
  assert.ok(bnHtml.includes('class="bn-article"'));
  assert.ok(lxHtml.includes('class="lx-article"'));
});

test("MB-01: Blog index, llms.txt, and sitemap XML render cleanly", () => {
  const posts = [{ slug: "guide-1", title: "Guide One", metaDescription: "Desc 1", dateIso: "2026-12-07" }];
  const idx = renderBlogIndexPage({ domain: "bionovaflorida.com", brand: "BioNova Florida", city: "Miami", posts });
  assert.ok(idx.includes('href="/blog/guide-1"'));
  assert.ok(idx.includes('rel="canonical" href="https://bionovaflorida.com/blog"'));
  const llms = renderLlmsTxt({ domain: "bionovaflorida.com", brand: "BioNova Florida", city: "Miami", region: "FL", posts });
  assert.ok(llms.includes("# BioNova Florida") && llms.includes("https://bionovaflorida.com/blog/guide-1"));
  const xml = renderSitemapXml({ domain: "bionovaflorida.com", posts, todayIso: "2026-12-07" });
  assert.ok(xml.includes("<urlset") && xml.includes("https://bionovaflorida.com/blog/guide-1"));
});
