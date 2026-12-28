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
