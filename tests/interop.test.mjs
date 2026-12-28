import test from "node:test";
import assert from "node:assert/strict";
import moment from "moment";
import { DailyPaths, appendDaily, dailyConfig } from "../src/daily.ts";
import { readSource, patchSource } from "../src/sources.ts";
import { draft } from "../src/tasks.ts";

const day = "2026-12-16";
const path = "Journal/Today.md";
const task = { ...draft("today", day), title: "Review" };

for (const [plugin, fields] of [
  ["Tasks", " ⏫ 🔁 every week on Monday 📅 2026-12-21"],
  ["Tasks", " 🛫 2026-12-17 ⏳ 2026-12-18 📅 2026-12-20"],
  ["Dataview", " [due:: 2026-12-30] [owner:: Alice]"],
  ["Dataview", " (priority:: high) [project:: [[Studio]]]"]
]) {
  test(plugin + " fields survive title, checkbox and schedule edits: " + fields, () => {
    const raw = "> - [ ] Review #art" + fields + "  ^anchor\r\n";
    const [entry] = readSource(path, raw);
    assert.equal(entry.task.title, "Review #art");
    assert.equal(entry.source.fields, fields);
    assert.equal(patchSource(raw, entry, { title: "Update" }), raw.replace("Review #art", "Update"));
    assert.equal(patchSource(raw, entry, { done: true }), raw.replace("[ ]", "[x]"));
    const moved = patchSource(raw, entry, { schedule: { ...entry.task, start: day } });
    const [after] = readSource(path, moved);
    assert.equal(after.source.fields, fields);
    assert.equal(after.task.start, day);
    assert.equal(patchSource(moved, after, { schedule: entry.task }), raw);
  });
}

test("Templater blocks stay untouched and never supply a destination or editable task", () => {
  const template = [
    "<%*", "const example = String.raw`", "## Tasks", "- [ ] Example", "`", "%>",
    "- [ ] <% tp.file.title %>", "## Tasks", "- [ ] Real", "### Completed", "- [x] Done"
  ].join("\n");
  assert.deepEqual(readSource(path, template).map(e => e.task.title), ["Real", "Done"]);
  assert.equal(appendDaily(template, task, day), template.replace("Real\n", "Real\n- [ ] Review\n"));
  assert.throws(() => appendDaily("<%*\n## Tasks", task, day), /Close unfinished/);
  assert.throws(() => appendDaily("", { ...task, title: "<% script %>" }, day));
});

test("Periodic Notes-style nested daily naming round trips through matching core settings", () => {
  const paths = new DailyPaths(moment, dailyConfig({ folder: "Journal", format: "YYYY/MM/YYYY-MM-DD" }));
  assert.equal(paths.path(day), "Journal/2026/12/2026-12-16.md");
  assert.equal(paths.date(paths.path(day)), day);
  assert.equal(paths.date("Journal/2026/12/2026-W51.md"), "");
  const note = "## Daily plan\n\n### Later\nText\n";
  const out = appendDaily(note, task, day, "Daily plan");
  assert.equal(out, "## Daily plan\n- [ ] Review\n\n### Later\nText\n");
});

test("ordinary brackets and emoji remain editable title text", () => {
  const title = "Discuss [[Project]] with [Ada](url) 📅 soon";
  const [entry] = readSource(path, "- [ ] " + title);
  assert.equal(entry.task.title, title);
  assert.equal(entry.source.fields, "");
});
