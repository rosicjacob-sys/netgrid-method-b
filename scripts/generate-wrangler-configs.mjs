#!/usr/bin/env node
/**
 * MB-06/07: Generate NetGrid onboarding CSV + isolated per-CF-account Wrangler configs
 * from fleet/bionova-41-fleet.json (or any brand fleet JSON).
 *
 * Usage:
 *   node scripts/generate-wrangler-configs.mjs [--fleet fleet/bionova-41-fleet.json]
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function buildNetgridOnboardingCsv(fleet, { clientMode = "brand" } = {}) {
  const header = "store_name,brand,city,niche,address,platform,url,region,country,gsc";
  const rows = fleet.stores.map((s) => {
    const storeName = clientMode === "brand" ? fleet.brand : s.storeName;
    const addr = `${s.city}, ${s.region}, ${s.country} — replace with store address on file`;
    return [
      `"${storeName}"`,
      `"${s.storeName}"`,
      `"${s.city}"`,
      fleet.niche,
      `"${addr}"`,
      "shopify",
      `https://${s.domain}`,
      s.region,
      s.country,
      "defer",
    ].join(",");
  });
  return [header, ...rows].join("\n") + "\n";
}

export function buildWranglerToml(account, stores, { includeRobots = true } = {}) {
  const routes = [];
  for (const s of stores) {
    routes.push(`  { pattern = "${s.domain}/blog", zone_name = "${s.domain}" },`);
    routes.push(`  { pattern = "${s.domain}/blog/*", zone_name = "${s.domain}" },`);
    routes.push(`  { pattern = "${s.domain}/llms.txt", zone_name = "${s.domain}" },`);
    routes.push(`  { pattern = "${s.domain}/sitemap-guides.xml", zone_name = "${s.domain}" },`);
    if (includeRobots) {
      routes.push(`  { pattern = "${s.domain}/robots.txt", zone_name = "${s.domain}" },`);
    }
  }
  return `# Generated for Cloudflare account ${account.id} (${account.nsPair})
# Stores in this CF account: ${stores.length}
# SAFETY: Only narrow SEO routes are attached — /cart, /checkouts, /account, /admin NEVER invoke this Worker.

name = "${account.workerName}"
main = "../../worker/method-b-worker.mjs"
compatibility_date = "2025-11-01"

# Fill in your real Cloudflare account_id and KV namespace id for THIS account only:
# account_id = "REPLACE_WITH_${account.id.toUpperCase()}_ACCOUNT_ID"

[[kv_namespaces]]
binding = "${account.kvBinding || "GUIDES_KV"}"
id = "REPLACE_WITH_${account.id.toUpperCase()}_KV_NAMESPACE_ID"

[vars]
AUGMENT_ROBOTS = "1"
INJECT_FOOTER_LINK = "0"

routes = [
${routes.join("\n")}
]
`;
}

export function generateAll({ fleetPath, csvOut, wranglerDir }) {
  const fleet = JSON.parse(readFileSync(fleetPath, "utf8"));
  const csv = buildNetgridOnboardingCsv(fleet, { clientMode: "brand" });
  mkdirSync(path.dirname(csvOut), { recursive: true });
  writeFileSync(csvOut, csv);

  mkdirSync(wranglerDir, { recursive: true });
  const written = [];
  for (const acct of fleet.cfAccounts) {
    const stores = fleet.stores.filter((s) => s.cfAccount === acct.id);
    const toml = buildWranglerToml(acct, stores);
    const target = path.join(wranglerDir, `${acct.id}.wrangler.toml`);
    writeFileSync(target, toml);
    written.push({ accountId: acct.id, file: target, storeCount: stores.length });
  }
  return { fleet, csvOut, written };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(import.meta.dirname, "..");
  const args = process.argv.slice(2);
  const opt = (n, def) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : def; };
  const res = generateAll({
    fleetPath: path.resolve(root, opt("fleet", "fleet/bionova-41-fleet.json")),
    csvOut: path.resolve(root, opt("csv", "fleet/bionova-netgrid-onboarding.csv")),
    wranglerDir: path.resolve(root, opt("wrangler-dir", "fleet/wrangler")),
  });
  console.log(`generated CSV (${res.fleet.stores.length} stores) -> ${res.csvOut}`);
  for (const w of res.written) console.log(`  ${w.accountId}: ${w.storeCount} store(s) -> ${w.file}`);
}
