import assert from "node:assert/strict";
import test from "node:test";
import { agenda } from "../src/agenda.ts";
import { choices, destination, same, viewRequests } from "../src/navigation.ts";
import { draft, lists } from "../src/tasks.ts";

const today = "2028-02-29";
const entry = patch => ({ task: { ...draft("inbox", today), title: "Prepare prints", ...patch } });

test("quick list clicks finish on the last selection even when the planner is still opening", async () => {
  const opening = Promise.withResolvers();
  const seen = [];
  const planner = viewRequests(target => {
    seen.push(target);
    return opening.promise;
  }, assert.fail);
  planner.request();
  planner.request("inbox");
  planner.request("upcoming");
  planner.request();
  assert.deepEqual(seen, [undefined]);
  opening.resolve();
  await opening.promise;
  assert.deepEqual(seen, [undefined, "upcoming"]);
});

test("duplicate sidebar clicks share a move and a newer side survives a failed request", async () => {
  const opening = Promise.withResolvers();
  const seen = [], errors = [];
  const sidebar = viewRequests(side => {
    seen.push(side);
    return side === "right" ? opening.promise : Promise.resolve();
  }, error => errors.push(error));
  sidebar.request("right");
  sidebar.request("right");
  sidebar.request("left");
  assert.deepEqual(seen, ["right"]);
  const error = new Error("Unavailable");
  opening.reject(error);
  await assert.rejects(opening.promise, error);
  assert.deepEqual(errors, [error]);
  assert.deepEqual(seen, ["right", "left"]);
});

test("unloading drops a queued move", async () => {
  const opening = Promise.withResolvers();
  const seen = [];
  const sidebar = viewRequests(side => {
    seen.push(side);
    return opening.promise;
  }, assert.fail);
  sidebar.request("left");
  sidebar.request("right");
  sidebar.cancel();
  opening.resolve();
  await opening.promise;
  assert.deepEqual(seen, ["left"]);
});

test("restores saved planner destinations without stale project filters", () => {
  const project = { list: "all", project: "Studio / Prints" };
  assert.deepEqual(destination({ ...project, count: 12 }, "today"), project);
  assert.deepEqual(destination({ ...project, list: "upcoming" }, "today"), { list: "upcoming", project: "" });
  assert.deepEqual(destination({ list: "all", project: 5 }, "today"), { list: "all", project: "" });
  assert.equal(same(project, { ...project }), true);
  assert.equal(same(project, { ...project, project: "" }), false);
  assert.equal(same({ list: "today", project: "" }, { list: "inbox", project: "" }), false);
});

test("invalid saved views return to the configured opening list", () => {
  for (const state of [null, undefined, "today", {}, { list: "constructor" }, { list: "__proto__" }, { list: "old" }]) {
    assert.deepEqual(destination(state, "inbox"), { list: "inbox", project: "" });
  }
});

test("sidebar and switcher counts agree with each unfiltered planner view", () => {
  const entries = [
    entry({}), entry({ project: "Design", due: today, start: "2028-02-28" }),
    entry({ project: "Design", start: "2028-03-01", repeat: "daily" }),
    entry({ done: true, project: "Finished" }), entry({ trash: true, project: "Old" }),
    entry({ done: true, trash: true, project: "Design" }), entry({ project: "Today", lane: "someday" })
  ];
  const items = choices(entries, today);
  assert.deepEqual(items.filter(item => !item.project).map(item => item.list), Object.keys(lists));
  assert.deepEqual(items.filter(item => item.group === "Projects").map(item => [item.name, item.count]),
    [["Design", 2], ["Today", 1]]);
  for (const item of items) {
    const visible = agenda(entries, item.list, today, "", true, item.project).flatMap(section => section.rows);
    assert.equal(item.count, visible.length, item.name);
    assert.ok(item.icon);
  }
  const [list, project] = items.filter(item => item.name === "Today");
  assert.equal(same(list, project), false);
});

test("empty vaults keep all built-in destinations, even when Upcoming has empty days", () => {
  const items = choices([], today);
  assert.equal(items.length, Object.keys(lists).length);
  assert.ok(items.every(item => item.count === 0 && !item.project));
  assert.equal(agenda([], "upcoming", today, "", false).length, 7);
});
