import assert from "node:assert/strict";
import test from "node:test";
import moment from "moment";
import { DailyPaths, dailyConfig, appendDaily } from "../src/daily.ts";
import { inScope, patchSource, readSource } from "../src/sources.ts";
import { capture, draft } from "../src/tasks.ts";
import { agenda } from "../src/agenda.ts";

const day = "2028-02-29";
const task = capture("Review #art",draft("today",day),day);
const paths = options => new DailyPaths(moment, dailyConfig(options));

test("the calendar boundary rejects unavailable or incomplete date libraries", () => {
  const partial = Object.assign(() => ({}), { fn: { format() {}, clone() {}, add() {} } });
  for (const value of [undefined, {}, () => null, partial]) {
    assert.throws(() => new DailyPaths(value, dailyConfig({})), /date library/);
  }
  assert.match(paths({}).expand("{{time:HH:mm}}", day), /^\d{2}:\d{2}$/);
});

test("daily paths match specific calendar dates, nested folders and templates", () => {
  const base = paths({});
  assert.equal(base.path(day),"2028-02-29.md");
  for (const path of ["other/2028-02-29.md","2027-02-29.md","2028-02-29.old.md"]) assert.equal(base.date(path),"");
  const custom = paths({ folder:"Journal/",format:"YYYY/MMMM/YYYY-MMM-DD",template:"Templates/Day" });
  assert.equal(custom.path(day),"Journal/2028/February/2028-Feb-29.md");
  assert.equal(custom.date(custom.path(day)),day);
  assert.equal(custom.date("2028/February/2028-Feb-29.md"),"");
  assert.equal(custom.expand("# {{title}}\n{{date:YYYY-MM-DD}}",day),"# 2028-Feb-29\n2028-02-29");
  assert.throws(() => paths({folder:"../outside"}).path(day));
  assert.throws(() => paths({format:"YYYY"}).path(day));
  assert.throws(() => paths({template:day}).path(day));
  assert.throws(() => dailyConfig({format:false}));
});

test("today's quick entry in an empty note is an ordinary Markdown checkbox", () => {
  const note = appendDaily("",task,day);
  assert.equal(note,"## Tasks\n\n- [ ] Review #art\n");
  assert.equal(readSource("Day.md",note,undefined,day)[0].task.start,day);
  const previous = "2028-02-28";
  const rows = readSource("Yesterday.md",note,undefined,previous);
  assert.equal(agenda(rows,"today",day,"",false)[0].rows.length,1);
});

test("append preserves template content, headings, frontmatter, code, trailing whitespace and CRLF", () => {
  const text = "---\r\ntags: daily\r\n---\r\n~~~\r\n## Tasks\r\n~~~\r\n# Day\r\n## Tasks\r\n- [x] Old\r\n\r\n## Journal\r\nNotes  \r\n";
  const actual = appendDaily(text,task,day);
  assert.equal(actual,text.replace("- [x] Old","- [x] Old\r\n- [ ] Review #art"));
  const twice = appendDaily(actual,task,day);
  assert.equal(readSource("Day.md",twice).length,3);
  assert.equal(appendDaily("Journal",task,day),"Journal\n\n## Tasks\n\n- [ ] Review #art\n");
  assert.equal(appendDaily("# Tasks",task,day),"# Tasks\n- [ ] Review #art\n");
  for (const incomplete of ["---\nfield: true", "~~~\nExample", "%%\ncomment", "<!--"]) {
    assert.throws(() => appendDaily(incomplete,task,day), /Close unfinished/);
  }
});

test("a date override survives check-off, reopen, rename and discovery", () => {
  const plan = capture("Send tomorrow 1pm due in 3 days 4pm #studio",draft("today",day),day);
  let text = appendDaily("",plan,day);
  const row = () => readSource("Daily.md",text,undefined,day)[0];
  assert.equal(agenda([row()],"today",day,"",false).length,0);
  assert.equal(agenda([row()],"tomorrow",day,"",false)[0].rows.length,1);
  text = patchSource(text,row(),{done:true});
  assert.equal(row().task.done,true);
  text = patchSource(text,row(),{title:"New title"});
  text = patchSource(text,row(),{done:false});
  assert.equal(row().task.title,"New title");
  for (const key of ["start","time","due","dueTime","evening"]) assert.equal(row().task[key],plan[key]);
});

test("daily-only mode leaves the rest of the vault out and respects explicit exclusions", () => {
  const scope = { discover:false,includeFolders:"Work",excludeFolders:"Private" };
  assert.equal(inScope("Daily/today.md","To Do.md",scope,true),true);
  assert.equal(inScope("Daily/today.md","To Do.md",scope,false),false);
  assert.equal(inScope("Private/day.md","To Do.md",scope,true),false);
  assert.equal(inScope("To Do.md","To Do.md",scope,true),false);
});

test("daily capture stays directly under the configured heading, before every child section", () => {
  const note = "## Tasks\n\n### Open\n- [ ] A\n\n### Completed\n- [x] B\n\n## Journal\nText.";
  assert.equal(appendDaily(note, task, day),note.replace("## Tasks","## Tasks\n- [ ] Review #art"));
  assert.equal(appendDaily(note, task, day,"Open"),note.replace("- [ ] A","- [ ] A\n- [ ] Review #art"));
  const crlf = note.replaceAll("\n","\r\n");
  assert.equal(appendDaily(crlf,task,day,"open"),crlf.replace("- [ ] A","- [ ] A\r\n- [ ] Review #art"));
  assert.equal(appendDaily("", task, day,"My list"),"## My list\n\n- [ ] Review #art\n");
});

test("daily capture understands Setext headings and refuses ambiguous or unsafe headings", () => {
  const note = "    ## Tasks\n\nTasks\n=====\n\nCompleted\n---------\n- [x] Done";
  assert.equal(appendDaily(note, task, day),note.replace("=====","=====\n- [ ] Review #art"));
  assert.throws(() => appendDaily("## Tasks\n### Tasks", task, day), /Multiple matching/);
  for (const heading of ["# Tasks","  ","Tasks\n## Done","%%", "A <!--"]) {
    assert.throws(() => appendDaily(note,task,day,heading), /heading/);
  }
});
