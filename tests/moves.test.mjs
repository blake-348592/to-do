import assert from "node:assert/strict";
import test from "node:test";
import { moved, reorder, peers } from "../src/moves.ts";
import { patchSource, readSource } from "../src/sources.ts";
import { blankNote, change, readNote } from "../src/notebook.ts";
import { draft } from "../src/tasks.ts";

const today = "2027-02-02";
const task = { ...draft("today", today), title: "A", notes: "Memo", steps: [{ title: "Call", done: true }] };
const dest = (list, project = "") => ({ destination: { list, project } });

test("reorder moves entire blocks, leaving hidden rows, blank lines and prose in place", () => {
  const note = change(blankNote, null, [task, { ...task, title: "B", id: "b" }, { ...task, title: "C", id: "c" }]);
  const text = ("Before\n" + note.replace("- [ ] B", "\n- [ ] B") + "After\n").replaceAll("\n", "\r\n");
  const [a,b,c] = readNote(text).entries;
  const result = reorder(text, [a,c], a, c, true);
  assert.equal(result, text.slice(0, a.from) + c.raw + "\r\n" + b.raw + a.raw + text.slice(c.to));
  assert.equal(reorder(text, [a,b,c], c, b, true), text);
  assert.throws(() => reorder(text.replace("Memo","Changed"), [a,b,c], b, a, false), /changed/);
});

test("move between projects and lists keeps details, handles repeats and protects deadlines", () => {
  const project = moved(task, dest("all", "Work"), today);
  assert.equal(project.project, "Work");
  assert.equal(moved(project, dest("inbox"), today).project, "");
  assert.equal(moved(project, dest("someday"), today).start, "");
  assert.equal(moved(project, dest("tomorrow"), today).start, "2027-02-03");
  assert.deepEqual(moved(project, { evening:true }, today).steps, task.steps);
  assert.throws(() => moved({ ...task, repeat:"daily" }, dest("inbox"), today), /repeat/);
  assert.throws(() => moved({ ...task, due:today }, dest("tomorrow"), today), /deadline/);
  assert.throws(() => moved(task, dest("trash"), today));
});

test("Upcoming reschedules the date actually displayed", () => {
  const due = { ...task, due:"2027-02-08" };
  const day = "2027-02-05";
  assert.deepEqual(moved(due, {day}, today), { ...due, due:day });
  assert.deepEqual(moved({ ...due, start:"2027-02-03" }, {day}, today), { ...due, start:day });
});

test("source reordering moves adjacent bullets and preserves their comments and block IDs", () => {
  const raw = "# Day\r\n- [ ] A #tag ^block\r\n- [ ] B <!-- keep -->\r\n\r\n## Journal\r\nHello";
  const rows = readSource("Day.md", raw);
  assert.equal(reorder(raw,rows,rows[0],rows[1],true),
    "# Day\r\n- [ ] B <!-- keep -->\r\n- [ ] A #tag ^block\r\n\r\n## Journal\r\nHello");
  assert.throws(() => reorder(raw + "!",rows,rows[0],rows[1],true), /adjacent/);
});

test("reordering refuses to split a nested list, cross a heading, or mix separate files", () => {
  for (const body of ["- [ ] A\n- [ ] B\n  - [ ] Step", "- [ ] A\n## Other\n- [ ] B",
    "- [ ] A\n- [ ] B\n\n    Continuation"]) {
    const rows = readSource("Tasks.md",body).slice(0,2);
    assert.throws(() => reorder(body,rows,rows[0],rows[1],true));
  }
  const a = readSource("A.md","- [ ] First")[0], b = readSource("B.md","- [ ] Second")[0];
  assert.deepEqual(peers([a,b],a),[a]);
  assert.throws(() => reorder(a.raw,[a,b],a,b,true));
});

test("source schedule and project moves preserve the original title, link, comments and ID", () => {
  const path = "Journal/2027-02-02.md";
  const row = text => readSource(path,text,undefined,today)[0];
  let text = "- [ ] [[Notes]] #home <!-- owner --> ^ref";
  const update = move => {
    const entry = row(text);
    text = patchSource(text, entry, {schedule:moved(entry.task,move,today)});
    assert.equal(row(text).task.title,"[[Notes]] #home");
    assert.ok(text.endsWith(" <!-- owner --> ^ref"));
    assert.equal((text.match(/%%to-do-schedule/g) ?? []).length,1);
  };
  update(dest("tomorrow"));
  assert.equal(row(text).task.start,"2027-02-03");
  update(dest("all","Garden 50%"));
  assert.equal(row(text).task.project,"Garden 50%");
  update(dest("inbox"));
  assert.equal(row(text).task.start,"");
  assert.equal(row(text).task.project,"");
});

test("moving to Today removes a redundant override and refuses unknown metadata", () => {
  const raw = '- [ ] Read %%to-do-schedule {"start":"2027-02-03"}%%';
  const row = text => readSource("Day.md",text,undefined,today)[0];
  const patch = {schedule:moved(row(raw).task, dest("today"),today)};
  assert.equal(patchSource(raw,row(raw),patch),"- [ ] Read");
  const future = raw.replace('"start"', '"unknown"');
  assert.throws(() => patchSource(future,row(future),patch), /existing schedule/);
});
