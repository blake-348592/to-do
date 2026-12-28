import test from "node:test";
import assert from "node:assert/strict";
import { readSettings } from "../src/settings.ts";
import { disclosures, destination } from "../src/navigation.ts";
import { readNote, renameTask } from "../src/notebook.ts";

const base = { note: "Notes/Planner.md", openList: "tomorrow", parseDates: false, groupToday: true };
for (const [version, saved] of [
  ["0.1.0", { ...base, accent: "mint" }],
  ["0.2.0", base],
  ["0.3.0", { ...base, sortByTime: false, todayToDaily: false, discover: true,
    includeFolders: "Projects", excludeFolders: "Projects/Archive" }],
  ["0.4.0", { ...base, welcomed: true, dailyHeading: "Open work", todayToDaily: true, discover: false }],
  ["0.5.0", { ...base, welcomed: true, dailyHeading: "Plan", todayToDaily: false, discover: true,
    sortByTime: false, includeFolders: "Work", excludeFolders: "Templates" }],
  ["0.9.0", { ...base, welcomed: true, dailyHeading: "Inbox", todayToDaily: true, discover: true,
    sortByTime: false, includeFolders: "Projects, Work", excludeFolders: "Projects/Archive" }],
  ["0.9.1", { ...base, openList: "inbox", welcomed: true, dailyHeading: "Tasks", todayToDaily: false,
    sortByTime: true, discover: true, includeFolders: "Home, Studio", excludeFolders: "Studio/Archive" }]
]) {
  test("upgrade from " + version + " retains the original planner and chosen settings", () => {
    const settings = readSettings(saved);
    for (const [key, value] of Object.entries(saved)) {
      if (key !== "accent") assert.equal(settings[key], value);
    }
    assert.equal("accent" in settings, false);
    assert.equal(settings.welcomed, true);
    assert.equal(settings.dailyHeading, saved.dailyHeading ?? "Tasks");
    assert.equal(settings.todayToDaily, saved.todayToDaily ?? true);
    assert.equal(settings.discover, saved.discover ?? false);
    assert.equal(settings.listsSide, "right");
    assert.equal(settings.autoOpenLists, true);
    assert.deepEqual(readSettings(settings), settings);
  });
}

test("a new installation starts with daily capture and opt-in discovery", () => {
  for (const data of [[], undefined, null, {}, { openList: "toString", discover: "yes" }]) {
    const settings = readSettings(data);
    assert.equal(settings.welcomed, false);
    assert.equal(settings.todayToDaily, true);
    assert.equal(settings.discover, false);
    assert.equal(settings.openList, "today");
  }
  const settings = readSettings({ note: "New.md", dailyHeading: "Open", welcomed: false });
  assert.equal(settings.welcomed, false);
  assert.equal(settings.dailyHeading, "Open");
});

test("task lists default to automatic on the right and remember manual mode on the left", () => {
  for (const saved of [null, {}, { listsSide: "bottom", autoOpenLists: "false" }]) {
    const settings = readSettings(saved);
    assert.equal(settings.listsSide, "right");
    assert.equal(settings.autoOpenLists, true);
  }
  const settings = readSettings({ listsSide: "left", autoOpenLists: false });
  assert.equal(settings.listsSide, "left");
  assert.equal(settings.autoOpenLists, false);
  assert.deepEqual(readSettings(settings), settings);
});

test("old planner markup, notes, steps, recurrence and CRLF survive an edit", () => {
  const note = [
    "# To Do", "", "%% to-do:begin %%",
    '- [ ] Plan %%to-do {"id":"abc","project":"Studio","start":"2026-12-27","repeat":"daily"}%%',
    "  > Confirm the entrance.", "  - [x] Check exits", "  - [ ] Attach dimensions",
    '- [x] Order %%to-do {"id":"def","completed":"2026-12-26"}%%', "%% to-do:end %%", ""
  ].join("\r\n");
  const [first] = readNote(note).entries;
  assert.equal(first.task.steps.length, 2);
  assert.equal(first.task.repeat, "daily");
  assert.equal(renameTask(note, first, "Sketch"), note.replace("Plan", "Sketch"));
});

test("workspace state validates disclosure keys and supports old tabs", () => {
  const state = { list: "all", project: "Studio", expanded: ["a", "a", "b", 1, false, null], folded: {} };
  assert.deepEqual(destination(state, "today"), { list: "all", project: "Studio" });
  assert.deepEqual([...disclosures(state, "expanded")], ["a", "b"]);
  assert.equal(disclosures(state, "folded"), undefined);
  assert.equal(disclosures(null, "expanded"), undefined);
  assert.equal(disclosures({ expanded: Array.from({length: 600}, (_, i) => String(i)) }, "expanded").size, 256);
});
