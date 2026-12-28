import test from "node:test";
import assert from "node:assert/strict";
import { NoteIndex } from "../src/indexer.ts";

const cache = { listItems: [{ task:" ", position:{ start:{line:0} } }] };
const tick = () => new Promise(resolve => setTimeout(resolve, 85));

test("discovery skips excluded paths and cached prose, deduplicates updates and forgets folders", async t => {
  globalThis.window = globalThis;
  const files = ["A/Task.md","B/Task.md","A/Prose.md","Hidden/Task.md"].map(path => ({path}));
  const reads = [];
  const app = {
    vault: {
      getMarkdownFiles: () => files,
      cachedRead: async file => { reads.push(file.path); return "- [ ] Read"; }
    },
    metadataCache: {getFileCache: file => file.path.endsWith("Prose.md") ? {} : cache}
  };
  let updates = 0;
  const index = new NoteIndex(app,path => !path.startsWith("Hidden/"),() => "",() => updates++);
  t.after(() => { index.close(); delete globalThis.window; });
  await index.scan();
  assert.deepEqual(reads,["A/Task.md","B/Task.md"]);
  index.update("A/Task.md","- [ ] Revised",cache);
  index.update("A/Task.md","- [ ] Revised",cache);
  assert.deepEqual(index.entries().map(e => e.task.title),["Revised","Read"]);
  await tick();
  assert.equal(updates,1);
  index.forget("B");
  assert.equal(index.entries().length,1);
  index.update("A/Task.md","no tasks",{});
  assert.equal(index.entries().length,0);
  index.close();
  await tick();
  assert.equal(updates,1);
});

test("a late read cannot restore a stale task after editing or replacing the file", async t => {
  globalThis.window = globalThis;
  const file = {path:"Tasks.md"};
  const reads = [];
  const app = {
    vault: {cachedRead: () => new Promise(resolve => reads.push(resolve))},
    metadataCache: {getFileCache: () => cache}
  };
  const index = new NoteIndex(app,() => true,() => "",() => {});
  t.after(() => { index.close(); delete globalThis.window; });
  const a = index.read(file);
  index.update(file.path,"- [ ] New",cache);
  reads.shift()("- [ ] Outdated");
  await a;
  assert.equal(index.entries()[0].task.title,"New");
  const b = index.read(file);
  index.forget(file.path);
  const c = index.read(file);
  reads.pop()("- [ ] Replacement");
  await c;
  reads.pop()("- [ ] Old file");
  await b;
  assert.equal(index.entries()[0].task.title,"Replacement");
});

test("unchanged scans and repeated metadata skip redraws while corrected lines and dates invalidate results", async t => {
  globalThis.window = globalThis;
  const file = {path:"Tasks.md"};
  const text = "- [ ] First\n- [ ] Second";
  const app = {
    vault: {getMarkdownFiles: () => [file], cachedRead: async () => text},
    metadataCache: {getFileCache: () => cache}
  };
  let day = "2026-12-27", updates = 0;
  const index = new NoteIndex(app, () => true, () => day, () => updates++);
  t.after(() => { index.close(); delete globalThis.window; });
  await index.scan();
  index.flush();
  const first = index.entries();
  index.metadata(file, text, structuredClone(cache));
  await index.scan();
  await tick();
  assert.equal(index.entries(), first);
  assert.equal(updates,1);
  const change = {listItems:[{task:" ", position:{start:{line:1}}}]};
  index.metadata(file, text, change);
  index.flush();
  assert.equal(index.entries()[0].task.title,"Second");
  day = "2026-12-28";
  index.metadata(file, text, change);
  index.flush();
  assert.equal(index.entries()[0].task.start, day);
  await tick();
  assert.equal(updates,3);
  index.forget(file.path);
  assert.equal(index.entries().length,0);
});

test("fresh metadata after a move can reuse uncached rows only if every position agrees", t => {
  globalThis.window = globalThis;
  const file = {path:"New/Plan.md"};
  const text = "- [ ] First\n- [ ] Second";
  const index = new NoteIndex({}, () => true, () => "", () => {});
  t.after(() => { index.close(); delete globalThis.window; });
  index.update(file.path, text);
  const first = index.entries();
  index.metadata(file, text, {listItems: [0,1].map(line => ({task:" ",position:{start:{line}}}))});
  assert.equal(index.entries(), first);
  index.metadata(file, text, cache);
  assert.equal(index.entries().length, 1);
  index.update(file.path, text);
  assert.equal(index.entries().length, 2);
});
