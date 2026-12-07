import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";

const SITE = path.resolve(import.meta.dirname, "..", "site");

test("MB-08: Static Render developer playbook has zero unreplaced placeholders and every download exists", () => {
  for (const file of ["index.html", "fleet.html", "styles.css", "app.js", "data/bionova-fleet.json"]) {
    assert.ok(existsSync(path.join(SITE, file)), `missing site/${file}`);
  }
  const idx = readFileSync(path.join(SITE, "index.html"), "utf8");
  const fleet = readFileSync(path.join(SITE, "fleet.html"), "utf8");
  const app = readFileSync(path.join(SITE, "app.js"), "utf8");
  for (const [name, content] of [["index.html", idx], ["fleet.html", fleet], ["app.js", app]]) {
    assert.ok(!/__[A-Z0-9_]+__/.test(content), `unreplaced placeholder in ${name}`);
  }
  const hrefs = [...idx.matchAll(/href="\.\/((?:downloads|data)\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 9, `expected >= 9 downloadable files, got ${hrefs.length}`);
  for (const rel of hrefs) {
    assert.ok(existsSync(path.join(SITE, rel)), `broken download link site/${rel}`);
  }
  assert.ok(!idx.includes("node scripts/sync-to-kv.mjs"), "must use canonical 222-TOD scripts/method-b/sync-to-kv.mjs path");
  assert.ok(!idx.includes("node scripts/verify-store-edge.mjs"), "must use canonical 222-TOD scripts/method-b/verify-store-edge.mjs path");
  assert.ok(!idx.includes("fleet/wrangler/cf-bn-01.wrangler.toml"), "must use canonical 222-TOD fleet/bionova/wrangler/ path");
  assert.ok(!app.includes("fleet/wrangler/cf-bn-01.wrangler.toml"), "app.js checklist must use canonical 222-TOD paths");
  const wr1 = readFileSync(path.join(SITE, "downloads", "cf-bn-01.wrangler.toml"), "utf8");
  assert.ok(wr1.includes('main = "../../../scripts/wp-escape/worker.js"'), "wrangler download must match 222-TOD worker path");
  const fleetJson = JSON.parse(readFileSync(path.join(SITE, "data", "bionova-fleet.json"), "utf8"));
  assert.equal(new Set(fleetJson.stores.map((s) => `${s.city}|${s.region}`)).size, 41, "all 41 BioNova stores must have unique city|region anchors");
});
