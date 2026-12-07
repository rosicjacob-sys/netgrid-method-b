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
  const hrefs = [...idx.matchAll(/href="\.\/(downloads\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length >= 9, `expected >= 9 downloadable files, got ${hrefs.length}`);
  for (const rel of hrefs) {
    assert.ok(existsSync(path.join(SITE, rel)), `broken download link site/${rel}`);
  }
});
