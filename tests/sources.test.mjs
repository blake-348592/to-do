import test from "node:test";
import assert from "node:assert/strict";
import { entryKey, inScope, readSource } from "../src/sources.ts";
import { agenda } from "../src/agenda.ts";
import { change, blankNote } from "../src/notebook.ts";

const path = "Work/Notes.md";
const source = [
  "---", "tags:", "- [ ] frontmatter", "---", "## Studio",
  "- [ ] Ship [[Proofs]] #print  ^ship", "\t* [X] Sign off", "1. [ ] Call", "> + [ ] Call",
  "~~~js", "- [ ] code", "~~~", "%%", "- [ ] hidden", "%%",
  "<!--", "- [ ] hidden", "-->", "- [-] Custom", "%% to-do:begin %%", "- [ ] Planner", "%% to-do:end %%"
].join("\r\n");

test("folder selection uses path boundaries, exclusions and an independent opt-in", () => {
  const scope = { discover:true, includeFolders:"Work, /Home/", excludeFolders:"Work/Private, Templates" };
  for (const [p, expected] of [[path,true],["Home/Supper.md",true],["Work/Private/a.md",false],
    ["Work/Privately/a.md",true],["Work/To Do.md",false],["Work/.hidden/a.md",false],["Work/a.canvas",false],
    ["Workshop/Work.md",false],["Other/A.md",false]]) assert.equal(inScope(p, "Work/To Do.md", scope), expected, p);
  assert.equal(inScope(path, "", { ...scope, discover:false }), false);
  assert.equal(inScope("Other/A.md", "", { ...scope, includeFolders:"" }), true);
});

test("standard Markdown tasks retain exact source positions, duplicate titles and nested states", () => {
  const rows = readSource(path, source);
  assert.deepEqual(rows.map(e => [e.task.title,e.task.done,e.source.line]), [
    ["Ship [[Proofs]] #print",false,5],["Sign off",true,6],["Call",false,7],["Call",false,8]
  ]);
  for (const row of rows) {
    assert.equal(source.slice(row.from, row.to), row.raw);
    assert.equal(source.slice(row.source.titleStart, row.source.titleStart + row.task.title.length), row.task.title);
  }
  assert.equal(new Set(rows.map(entryKey)).size,4);
  assert.notEqual(entryKey(rows[0]),entryKey(readSource("Home.md",source)[0]));
  assert.throws(() => change(blankNote,null,[rows[0].task]), /source note/);
});

test("the vault index limits eligible lines, groups by path and supports tag and filename search", () => {
  const rows = readSource(path, source, new Set([2,5,6,10]));
  assert.equal(rows.length,2);
  const notes = agenda(rows,"notes","2028-01-01","Work #print",false);
  assert.equal(notes[0].label,"Work/Notes");
  assert.equal(notes[0].rows.length,1);
  assert.equal(agenda(rows,"logbook","2028-01-01","",false)[0].rows[0].task.title,"Sign off");
});
