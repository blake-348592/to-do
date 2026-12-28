import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { blankNote, change, checkPath, difference, History, readNote, renameTask } from "../src/notebook.ts";
import { draft, stepLines, toggle } from "../src/tasks.ts";

const day = "2027-06-01";
const make = extra => ({ ...draft("today", day), title: "Plan a trip #travel", ...extra });
const first = text => readNote(text).entries[0];

test("manifest, package and version map agree", () => {
  const json = file => JSON.parse(readFileSync(file, "utf8"));
  const manifest = json("manifest.json");
  assert.equal(manifest.id, "to-do");
  assert.equal(manifest.name, "To Do");
  assert.equal(json("package.json").version, manifest.version);
  assert.equal(json("versions.json")[manifest.version], manifest.minAppVersion);
  assert.equal(manifest.isDesktopOnly, false);
});

test("planner path is a relative Markdown file in a visible folder", () => {
  assert.equal(checkPath("Daily Plans/To Do.md"), undefined);
  for (const name of ["", ".obsidian/a.md", "../a.md", "/root.md", "x//y.md", "x/./note.md", "x\\b.md", "x.js", "notes.md "]) {
    assert.ok(checkPath(name), name);
  }
});

test("a task with notes, a link and a checklist round trips through Markdown", () => {
  const task = make({ project: "Home / 50% off", heading: "Ideas %% more", due: "2027-06-05",
    notes: "Use [[Tickets]]\n\nWindow seat", steps: stepLines("- [x] Book\n- [ ] Pack") });
  const note = change(blankNote, null, [task]);
  assert.ok(note.includes("- [ ] Plan a trip #travel"));
  assert.ok(note.includes("  > Use [[Tickets]]"));
  assert.ok(note.includes("  - [x] Book"));
  assert.deepEqual(first(note).task, task);
});

test("manual checkboxes have no metadata requirement and get an ID on edit", () => {
  const note = blankNote.replace("%% to-do:end", "- [ ] Coffee\n\t- [x] Beans\n%% to-do:end");
  const entry = first(note);
  assert.equal(entry.task.id, "");
  assert.equal(entry.task.steps[0].done, true);
  const updated = change(note, entry, toggle(entry.task, day));
  assert.ok(first(updated).task.id);
  assert.equal(first(updated).task.completed, day);
  assert.equal(first(updated).task.done, true);
});

test("edits preserve surrounding note content and CRLF byte for byte", () => {
  const prefix = "---\r\ntags: [work]\r\n---\r\n- [ ] Independent task\r\n";
  const suffix = "## Archive\r\n~~~md\r\n- [ ] Example\r\n~~~\r\n";
  const original = prefix + blankNote.replaceAll("\n", "\r\n") + suffix;
  const a = make({ notes: "Line one\nLine two" }), b = make({ title: "Keep me" });
  const note = change(original, null, [a, b]);
  const after = change(note, first(note), toggle(a, day));
  assert.ok(after.startsWith(prefix));
  assert.ok(after.endsWith(suffix));
  assert.ok(!after.replaceAll("\r\n", "").includes("\n"));
  assert.equal(readNote(after).entries[1].raw, readNote(note).entries[1].raw);
  assert.equal(first(after).task.done, true);
});

test("native edits to the title and checkboxes are visible immediately on read", () => {
  const note = change(blankNote, null, [make({ steps: stepLines("Check fares") })]);
  const edited = note.replace("- [ ] Plan", "- [X] Book").replace("[ ] Check", "[x] Check");
  assert.equal(first(edited).task.title, "Book a trip #travel");
  assert.equal(first(edited).task.done, true);
  assert.equal(first(edited).task.steps[0].done, true);
});

test("edits apply by identity after unrelated changes and reject conflicts", () => {
  const note = change(blankNote, null, [make(), make({ title: "Meal" })]);
  const entry = readNote(note).entries[1];
  const moved = note.replace("Plan", "Change plans for");
  const after = change(moved, entry, [{ ...entry.task, title: "Breakfast" }]);
  assert.match(after, /Change plans for/);
  assert.match(after, /Breakfast/);
  assert.throws(() => change(after, entry, [entry.task]), /changed elsewhere/);
  assert.throws(() => change(blankNote, entry, [entry.task]), /changed elsewhere/);
});

test("writes fail on missing markers, duplicate markers, duplicates and unknown syntax", () => {
  const task = make();
  for (const input of ["# Private note", blankNote + blankNote, blankNote.replace("%% to-do:end", "Body\n%% to-do:end")]) {
    assert.throws(() => change(input, null, [task]));
  }
  assert.throws(() => change(blankNote, null, [task, task]), /Duplicate/);
  for (const data of ['{"nextVersion":true}', '{"evening":5}', '{"start":"bad"}', '{"__proto__":{}}', "{bad}"]) {
    const note = blankNote.replace("%% to-do:end", "- [ ] Item %%to-do " + data + "%%\n%% to-do:end");
    assert.throws(() => change(note, null, [task]));
  }
});

test("a bad batch cannot partially insert valid entries", () => {
  const original = change(blankNote, null, [make()]);
  assert.throws(() => change(original, null, [make(), make({ title: "bad\n- [ ] injected" })]));
  assert.equal(readNote(original).entries.length, 1);
});

test("a recurring completion writes both rows together and retains the original ID", () => {
  const task = make({ repeat: "daily" });
  const original = change(blankNote, null, [task]);
  const after = change(original, first(original), toggle(task, day));
  const [a, b] = readNote(after).entries;
  assert.equal(a.task.id, task.id);
  assert.equal(a.task.successor, b.task.id);
  assert.equal(a.task.done, true);
  assert.equal(b.task.done, false);
  assert.equal(b.task.start, "2027-06-02");
});

test("the editor patch reconstructs exactly the expected Markdown", () => {
  for (const [a, b] of [["abc", "abc"], ["x", ""], ["", "x"], ["first 😃 last", "first 😁 last"],
    [blankNote, change(blankNote, null, [make()])]]) {
    const { start, end, replacement } = difference(a, b);
    assert.equal(a.slice(0, start) + replacement + a.slice(end), b);
  }
});

test("undo and redo preserve the batch, invalidate on external edits and branch after undo", () => {
  const history = new History();
  const before = blankNote;
  const after = change(before, null, [make(), make()]);
  history.record(before, after, "edit");
  assert.equal(history.target(after, false), before);
  history.record(after, before, "undo");
  assert.equal(history.target(before, true), after);
  history.record(before, after, "redo");
  assert.equal(history.canRedo, false);
  history.record(after, before, "undo");
  const other = change(before, null, [make()]);
  history.record(before, other, "edit");
  assert.equal(history.canRedo, false);
  assert.throws(() => history.target(other + "External", false), /changed/);
  assert.equal(history.canUndo, false);
});

test("inline renaming preserves the exact Markdown around a title", () => {
  const raw = blankNote.replace("%% to-do:end", "- [X] Coffee #errands\n  > [[Map]]\n\t- [x] Buy\n%% to-do:end").replaceAll("\n", "\r\n");
  const edit = first(raw);
  assert.equal(renameTask(raw, edit, " Tea #shopping "), raw.replace("Coffee #errands", "Tea #shopping"));
  for (const title of ["", "    ", "Two\nlines", "Title %%marker%%"]) {
    assert.throws(() => renameTask(raw, edit, title));
  }
  assert.throws(() => renameTask(raw.replace("Coffee", "Milk"), edit, "Tea"), /changed elsewhere/);
});

test("renaming a moved planner task keeps its ID, dates, repeat, and checklist", () => {
  const raw = change(blankNote, null, [make({ steps: stepLines("Read"), repeat: "weekly" })]);
  const moved = "Intro\n" + raw;
  assert.equal(renameTask(moved, first(raw), "Reserve tickets"), moved.replace("Plan a trip #travel", "Reserve tickets"));
});
