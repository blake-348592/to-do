import assert from "node:assert/strict";
import test from "node:test";
import moment from "moment";
import { DailyPaths, dailyConfig } from "../src/daily.ts";
import { sourceFiles } from "../src/sources.ts";

const off = { discover: false, includeFolders: "", excludeFolders: "" };
const daily = options => new DailyPaths(moment, dailyConfig(options)).scanFolder;
const file = path => ({ path, extension: path.split(".").at(-1) });
const folder = (path, ...children) => ({ path, name: path.split("/").at(-1), children });
function blocked(path) {
  return { ...folder(path), get children() { assert.fail("Unexpected traversal of " + path); } };
}

test("planner-only mode does no folder lookups, even with saved discovery paths", () => {
  assert.deepEqual(sourceFiles({}, { ...off, includeFolders: "Work" }), []);
  assert.deepEqual(sourceFiles({}, { ...off, excludeFolders: "Private" }, daily({ folder: "Private/Days" })), []);
  assert.deepEqual(sourceFiles({}, off, daily({ folder: "../external" })), []);
});

test("default daily capture checks the root level without visiting subfolders", () => {
  const day = file("2026-12-27.md");
  const vault = { getRoot: () => folder("/", blocked("Work"), day, file("Image.png")) };
  assert.deepEqual(sourceFiles(vault, off, daily({})), [day]);
});

test("nested daily paths respect date levels, exclusions and localized month names", () => {
  const day = file("Journal/2028/February/2028-Feb-29.md");
  const month = folder("Journal/2028/February", day, blocked("Journal/2028/February/Extra"));
  const root = folder("Journal", blocked("Journal/Unrelated"), blocked("Journal/2027"),
    folder("Journal/2028", file("Journal/2028/Plan.md"), month));
  const vault = { getFolderByPath: path => { assert.equal(path, "Journal"); return root; } };
  const scope = { ...off, excludeFolders: "Journal/2027" };
  assert.deepEqual(sourceFiles(vault, scope, daily({ folder: "Journal", format: "YYYY/MMMM/YYYY-MMM-DD" })), [day]);
});

test("selected roots skip hidden and excluded trees and read overlapping folders once", () => {
  const note = file("Work/Today/Plan.md");
  const today = folder("Work/Today", note);
  const work = folder("Work", blocked("Work/.hidden"), blocked("Work/Old"), today);
  const roots = new Map([["Work", work], ["Work/Today", today], ["Missing", null]]);
  const vault = { getFolderByPath: path => { assert.ok(roots.has(path)); return roots.get(path); } };
  const scope = { discover: true, includeFolders: "/Work/, Work/Old/Sub, Work/Today, Missing", excludeFolders: "Work/Old" };
  assert.deepEqual(sourceFiles(vault, scope, daily({ folder: "Work/Today" })), [note]);
});

test("all-folder discovery requires opt-in and stops at excluded folder boundaries", () => {
  const note = file("Archived/Keep.MD");
  const vault = { getRoot: () => folder("/", blocked("Archive"), folder("Archived", note)) };
  assert.deepEqual(sourceFiles(vault, { ...off, discover: true, excludeFolders: "Archive" }), [note]);
});
