import test from "node:test";
import assert from "node:assert/strict";
import { entryKey, inScope, patchSource, readSource } from "../src/sources.ts";
import { agenda } from "../src/agenda.ts";
import { change, blankNote, History } from "../src/notebook.ts";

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

test("source patches preserve all other bytes, including IDs, comments, indentation and siblings", () => {
  const raw = source + "\r\n*  [ ]   Check #lab  <!-- keep -->   ^ref  \r\n";
  const rows = readSource(path, raw);
  const entry = rows.at(-1);
  assert.equal(patchSource(raw,entry,{title:"Inspect [[Plan]] #lab"}), raw.replace("Check #lab","Inspect [[Plan]] #lab"));
  assert.equal(patchSource(raw,rows[1],{done:false}),raw.replace("[X]","[ ]"));
  assert.equal(patchSource(raw,rows[3],{done:true}),raw.replace("> + [ ]","> + [x]"));
  assert.equal(patchSource(raw,rows[1],{done:true}),raw);
  const lf = raw.replaceAll("\r\n","\n");
  assert.equal(patchSource(lf,entry,{done:true}),lf.replace("*  [ ]","*  [x]"));
});

test("a shifted duplicate, a changed sibling or an invalid title cannot overwrite source text", () => {
  const row = readSource(path,source)[3];
  for (const text of [source.replace("Sign off","Change"), source.replace("1. [ ] Call","> + [ ] Call")]) {
    assert.throws(() => patchSource(text,row,{done:true}), /source note changed/);
  }
  for (const title of ["", "two\nlines", "text ^other", "text <!-- comment -->", "%%"]) {
    assert.throws(() => patchSource(source,row,{title}));
  }
});

test("undo and redo are chronological across notes and compare both document and path", () => {
  const h = new History();
  h.record("A","B","edit","A.md");
  h.record("B","C","edit","B.md");
  assert.equal(h.nextPath(false),"B.md");
  assert.equal(h.target("C",false,"B.md"),"B");
  h.record("C","B","undo","B.md");
  assert.equal(h.target("B",false,"A.md"),"A");
  h.record("B","A","undo","A.md");
  assert.equal(h.target("A",true,"A.md"),"B");
  h.record("A","B","redo","A.md");
  assert.throws(() => h.target("B",true,"A.md"), /changed/);
  assert.equal(h.canUndo,false);
});

test("indented code stays out of the live editor and cache even if metadata is stale", () => {
  const text = [
    "Examples", "", "    - [ ] Indented", "\t+ [ ] Tab", "    1. [x] Ordered", "    > - [ ] Quoted code",
    ">     - [ ] Inside quoted code", "", "- [ ] Real", "    - [ ] Nested", "\t- [x] Nested tab",
    "          - [ ] Code in a list item", "Unrelated paragraph", "", "    - [ ] Another sample", "- [ ] End"
  ].join("\r\n");
  for (const cache of [undefined, new Set(Array.from({ length: 16 }, (_, i) => i))]) {
    const rows = readSource(path, text, cache);
    assert.deepEqual(rows.map(row => row.task.title),["Real","Nested","Nested tab","End"]);
    assert.equal(patchSource(text,rows[1],{done:true}),text.replace("[ ] Nested","[x] Nested"));
  }
});

test("fenced code inside a list and indented fence examples cannot leak tasks", () => {
  const text = "    ~~~\n\n- [ ] Normal\n- ~~~example\n  - [ ] Code\n  ~~~\n- [ ] Normal again";
  assert.deepEqual(readSource(path, text).map(e=>e.task.title),["Normal","Normal again"]);
});
