import assert from "node:assert/strict";
import test from "node:test";
import { moved, reorder } from "../src/moves.ts";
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
