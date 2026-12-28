import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = name => JSON.parse(readFileSync(new URL("../" + name, import.meta.url), "utf8"));

test("plugin ID, package version, lockfile and minimum API agree", () => {
  const manifest = read("manifest.json");
  const pkg = read("package.json");
  const lock = read("package-lock.json");
  assert.equal(manifest.id, "to-do");
  assert.equal(manifest.id, pkg.name);
  assert.equal(manifest.name, "To Do");
  assert.equal(manifest.isDesktopOnly, false);
  assert.equal(pkg.license, "MIT");
  assert.equal(lock.packages[""].license, pkg.license);
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  for (const version of [pkg.version, lock.version, lock.packages[""].version]) {
    assert.equal(version, manifest.version);
  }
  assert.equal(read("versions.json")[manifest.version], manifest.minAppVersion);
});

test("planner styles avoid broad relational selectors and unsupported layout features", () => {
  const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
  assert.doesNotMatch(css, /:has\s*\(|\bcolumn-gap\s*:|display\s*:\s*contents\b/i);
});
