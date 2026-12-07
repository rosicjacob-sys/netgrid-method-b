const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

(function initTheme() {
  const saved = localStorage.getItem("mb-theme") || "dark";
  if (saved === "light") document.documentElement.setAttribute("data-theme", "light");
  const btn = $("#theme-toggle");
  if (!btn) return;
  const syncLabel = () => {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    btn.textContent = isLight ? "🌙 Dark BG" : "☀ White BG";
  };
  syncLabel();
  btn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    if (next === "light") document.documentElement.setAttribute("data-theme", "light");
    else document.documentElement.removeAttribute("data-theme");
    localStorage.setItem("mb-theme", next);
    syncLabel();
  });
})();

(function initCopyButtons() {
  $$("pre").forEach((pre) => {
    if (pre.querySelector(".copy-btn")) return;
    const btn = document.createElement("button");
    btn.className = "copy-btn";
    btn.type = "button";
    btn.textContent = "Copy";
    btn.addEventListener("click", async () => {
      const code = pre.querySelector("code")?.textContent || pre.textContent;
      try {
        await navigator.clipboard.writeText(code.trim());
        btn.textContent = "Copied ✓";
        setTimeout(() => (btn.textContent = "Copy"), 1600);
      } catch {
        btn.textContent = "Select & Copy";
      }
    });
    pre.appendChild(btn);
  });
})();

const DEV_CHECKLIST = [
  { sec: "Phase 0 — Pre-Flight & 222-TOD Setup", items: [
    "Clone rosicjacob-sys/222-TOD to a LOCAL disk (never run npm/wrangler on SMB /Volumes)",
    "Run Gate Z21: node --test test/unit/g34-method-b-netgrid.test.mjs (PASS) + node scripts/method-b/o2o-audit.mjs",
    "Copy active MARKETING_API_KEY from NetGrid /integrations (do NOT rotate — Deep2K shares it)",
    "Confirm owner's 3 locked rules: 1 BioNova NetGrid client, strictly same-domain links ONLY, zero city/query overlap",
    "Verify live domain spelling bionovamilwuakee.com (confirmed live DNS) and 41 distinct city anchors in CSV",
  ]},
  { sec: "Phase 1 — NetGrid Onboarding (BioNova 41 Stores · 1 Client)", items: [
    "Fill verified street addresses into 222-TOD/fleet/bionova/bionova-netgrid-onboarding.csv",
    "Dry-run: npx tsx src/lib/db/import-store-shells.ts ../222-TOD/fleet/bionova/bionova-netgrid-onboarding.csv (0 refused)",
    "Apply: npx tsx src/lib/db/import-store-shells.ts ../222-TOD/fleet/bionova/bionova-netgrid-onboarding.csv --apply",
    "Verify style_profiles assigned (min_hamming_at_assign >= 5.0) across all 41 stores",
    "Populate site_profiles (neighborhood, 3+ city facts, does_not compliance lines) + orgByline",
    "Run DataForSEO keyword scrape + Mine SERP gaps on the BioNova client; verify sibling-staggered postingDays",
  ]},
  { sec: "Phase 2 — Canary #1: bionovaflorida.com (Already Orange-Clouded)", items: [
    "Log into CF Account cf-bn-01 (kip.ns.cloudflare.com + novalee.ns.cloudflare.com)",
    "Create isolated KV namespace (wrangler kv namespace create GUIDES_KV) and paste ID into fleet/bionova/wrangler/cf-bn-01.wrangler.toml",
    "Export NetGrid posts via scripts/method-b/export-netgrid-posts.sql and run scripts/method-b/sync-to-kv.mjs --fleet fleet/bionova/bionova-41-fleet.json --source-json out/bionova-posts.json --domain bionovaflorida.com (dry-run then --live)",
    "Deploy Worker: npx wrangler deploy -c fleet/bionova/wrangler/cf-bn-01.wrangler.toml",
    "Run 10-point live smoke test: node scripts/method-b/verify-store-edge.mjs --domain bionovaflorida.com (10/10 PASS)",
    "Manually verify Shopify homepage, add-to-cart, and checkout on bionovaflorida.com",
  ]},
  { sec: "Phase 3 — Canary #2: O2O Grey→Orange Flip on bionovamiami.com", items: [
    "Match bionovaflorida.com O2O blueprint: SSL/TLS = Full (strict) FIRST, then CNAME @ & www → shops.myshopify.com (Proxied Orange)",
    "Run node scripts/method-b/o2o-audit.mjs and confirm bionovamiami.com flips grey_shopify → orange_o2o",
    "Confirm HTTPS 200, valid SSL cert, Shopify Admin Domains still Connected, Checkout + Deep2K + Review Desk OK",
    "Deploy cf-bn-04 Worker for bionovamiami.com routes first and run scripts/method-b/verify-store-edge.mjs (10/10 PASS)",
    "Monitor 24–48h for zero SSL/525/429 regressions before flipping remaining 39 stores",
  ]},
  { sec: "Phase 4 — Full BioNova 41-Store Rollout & 300-Store Scaling", items: [
    "Deploy isolated Workers + KV namespaces for cf-bn-02 (12), cf-bn-03 (10), cf-bn-04 (10), cf-bn-05 (8)",
    "Flip remaining BioNova zones to Orange Cloud in batches of 5, running scripts/method-b/verify-store-edge.mjs on each",
    "Submit https://<domain>/sitemap-guides.xml in Google Search Console for all 41 stores",
    "Schedule hourly scripts/method-b/sync-all-accounts.mjs --live (enforces brand-wide uniqueness across all 5 CF accounts)",
    "Replicate fleet JSON + generate-fleet-configs.mjs for Lexar (39+), OldPC/CA, Elyx (~300 stores total)",
  ]},
];
(function initChecklist() {
  const host = $("#dev-checklist-host");
  if (!host) return;
  const LS = "netgrid-method-b-checklist-v1";
  let state = {};
  try { state = JSON.parse(localStorage.getItem(LS) || "{}"); } catch { state = {}; }
  const k = (s, i) => `${s}::${i}`;
  const render = () => {
    let total = 0, done = 0;
    host.innerHTML = DEV_CHECKLIST.map((g) => {
      const gDone = g.items.filter((_, i) => state[k(g.sec, i)]).length;
      total += g.items.length; done += gDone;
      return `<div class="card" style="margin-bottom:14px">
        <h3>${esc(g.sec)} <span class="badge b-dim" style="margin-left:8px">${gDone}/${g.items.length}</span></h3>
        <div class="progress-bar"><div class="progress-fill" style="width:${Math.round((gDone / g.items.length) * 100)}%"></div></div>
        ${g.items.map((it, i) => `<label class="chk ${state[k(g.sec, i)] ? "done" : ""}"><input type="checkbox" data-k="${esc(k(g.sec, i))}" ${state[k(g.sec, i)] ? "checked" : ""}><span class="t">${esc(it)}</span></label>`).join("")}
      </div>`;
    }).join("");
    const pct = total ? Math.round((done / total) * 100) : 0;
    const kpi = $("#kpi-check-pct");
    if (kpi) kpi.textContent = `${pct}% (${done}/${total})`;
    host.querySelectorAll("input[type=checkbox]").forEach((cb) => {
      cb.addEventListener("change", () => { state[cb.dataset.k] = cb.checked; localStorage.setItem(LS, JSON.stringify(state)); render(); });
    });
  };
  render();
})();

async function doh(name, type) {
  try {
    const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`);
    const d = await r.json();
    return (d.Answer || []).map((a) => String(a.data).replace(/^"|"$/g, ""));
  } catch { return []; }
}

(async function initFleetPage() {
  const tableBody = $("#fleet-tbody");
  if (!tableBody) return;
  const fleet = await fetch("./data/bionova-fleet.json", { cache: "no-store" }).then((r) => r.json());
  const acctFilter = $("#filter-acct");
  const waveFilter = $("#filter-wave");
  const searchInput = $("#filter-search");
  const acctSummary = $("#acct-cards");

  if (acctSummary) {
    acctSummary.innerHTML = fleet.cfAccounts.map((a) => `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <b>${esc(a.id)}</b>
          <span class="badge ${a.canary ? "b-green" : "b-cyan"}">${a.storeCount} store${a.storeCount === 1 ? "" : "s"}</span>
        </div>
        <div class="mono" style="color:var(--muted);margin-top:6px;word-break:break-all">${esc(a.nsPair)}</div>
        <div style="margin-top:8px;font-size:.8rem;color:var(--muted)">Worker: <code>${esc(a.workerName)}</code> · <a href="./downloads/${esc(a.id)}.wrangler.toml" download>Download wrangler.toml</a></div>
      </div>`).join("");
  }

  fleet.cfAccounts.forEach((a) => {
    const o = document.createElement("option");
    o.value = a.id; o.textContent = `${a.id} (${a.storeCount}) — ${a.nsPair.split("+")[0]}`;
    acctFilter.appendChild(o);
  });

  const liveCache = new Map();
  const renderRows = () => {
    const q = (searchInput.value || "").trim().toLowerCase();
    const ac = acctFilter.value, wv = waveFilter.value;
    const rows = fleet.stores.filter((s) =>
      (!ac || s.cfAccount === ac) && (!wv || String(s.wave) === wv) &&
      (!q || s.domain.includes(q) || s.city.toLowerCase().includes(q) || s.myshopify.includes(q)),
    );
    tableBody.innerHTML = rows.map((s) => {
      const live = liveCache.get(s.domain);
      const modeBadge = live
        ? (live.isOrange ? '<span class="badge b-green">LIVE ORANGE O2O</span>' : `<span class="badge b-amber">LIVE GREY (${esc(live.a || "none")})</span>`)
        : (s.dnsMode === "orange_o2o" ? '<span class="badge b-green">ORANGE O2O</span>' : '<span class="badge b-amber">GREY SHOPIFY</span>');
      return `<tr>
        <td class="mono"><a href="https://${esc(s.domain)}" target="_blank">${esc(s.domain)}</a>${s.note ? `<div style="font-size:.73rem;color:var(--amber)">${esc(s.note)}</div>` : ""}</td>
        <td class="mono" style="color:var(--muted)">${esc(s.myshopify)}</td>
        <td>${esc(s.city)}, ${esc(s.region)}</td>
        <td><span class="badge b-cyan">${esc(s.cfAccount)}</span></td>
        <td><span class="badge b-violet">Wave ${s.wave}</span></td>
        <td>${modeBadge}</td>
        <td class="mono">${(s.postingDays || []).join(",")}</td>
      </tr>`;
    }).join("");
    const shown = $("#fleet-shown");
    if (shown) shown.textContent = `Showing ${rows.length} of ${fleet.stores.length} BioNova stores`;
  };

  [acctFilter, waveFilter].forEach((el) => el.addEventListener("change", renderRows));
  searchInput.addEventListener("input", renderRows);
  renderRows();

  const probeBtn = $("#run-live-dns");
  if (probeBtn) {
    probeBtn.addEventListener("click", async () => {
      probeBtn.disabled = true; probeBtn.textContent = "Checking all 41 domains via DoH…";
      let orange = 0, grey = 0;
      await Promise.all(fleet.stores.map(async (s) => {
        const a = (await doh(s.domain, "A"))[0] || "";
        const isOrange = /^(104\.|172\.6|188\.114)/.test(a);
        if (isOrange) orange++; else grey++;
        liveCache.set(s.domain, { a, isOrange });
      }));
      renderRows();
      probeBtn.disabled = false;
      probeBtn.textContent = `Live DNS Checked ✓ (${orange} Orange O2O · ${grey} Grey)`;
    });
  }
})();
