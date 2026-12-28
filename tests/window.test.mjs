import assert from "node:assert/strict";
import test from "node:test";
import { arrange, pageSize, rowWindow } from "../src/window.ts";
import { untilTomorrow } from "../src/dates.ts";
import { taskFilter, draft } from "../src/tasks.ts";

test("a large list can be traversed both ways with bounded, overlapping pages", () => {
  for (const total of [0, 1, 47, 48, 49, 145, 12018]) {
    let range = rowWindow({first: 0, end: pageSize}, total);
    const sizes = [];
    while (range.end < total) {
      const next = rowWindow(range, total, "later");
      assert.ok(next.first < range.end && next.end > range.end);
      assert.ok(next.end <= total);
      sizes.push(next.end - next.first);
      range = next;
    }
    assert.equal(range.end, total);
    while (range.first) {
      const previous = rowWindow(range, total, "earlier");
      assert.ok(previous.first < range.first && previous.end > range.first);
      sizes.push(previous.end - previous.first);
      range = previous;
    }
    assert.equal(range.first, 0);
    assert.ok(sizes.every(count => count <= 3 * pageSize));
  }
});

test("collapsed sections skip rows, keep empty days and clamp a stale range", () => {
  const sections = [
    { label: "One", rows: new Array(12000) },
    { label: "Two", rows: [] },
    { label: "Three", rows: ["A","B","C"] }
  ];
  const {groups, total} = arrange(sections, section => section.label === "One");
  assert.equal(total, 5);
  assert.equal(groups[0].section.rows.length, 12000);
  assert.deepEqual(groups.map(g => [g.start,g.end,g.hidden]), [[0,1,true],[1,2,false],[2,5,false]]);
  assert.deepEqual(rowWindow({first: 120, end: 240}, total), {first: 0, end: 5});
});

test("the midnight timer follows the local calendar on clock-change days", () => {
  for (const date of [new Date(2026,2,8,0,0),new Date(2026,10,1,0,0),new Date(2026,11,31,23,59,59,999)]) {
    const next = new Date(date.getTime() + untilTomorrow(date));
    assert.equal(next.getHours(), 0);
    assert.equal(next.getMinutes(), 0);
    assert.notEqual(next.getDate(), date.getDate());
  }
});

test("compiled filters match free text, source paths, exact tags and updated snapshots", () => {
  const task = {...draft("inbox","2026-03-03"), title:"Sketch #Art/Prints", sourcePath:"Studio/Plans.md",
    steps: [{done:false,title:"Pick ink"}]};
  const cache = new WeakMap();
  const check = taskFilter("  STUDIO  ink   #art/prints ", cache);
  assert.equal(check(task),true);
  assert.equal(cache.has(task),true);
  assert.equal(taskFilter("sketch", cache)(task), true);
  assert.equal(taskFilter("#art")(task),false);
  assert.equal(check({...task, title:"Changed"}),false);
  assert.equal(check({...task, steps:[]}),false);
  assert.equal(taskFilter(" ")(task),true);
});
