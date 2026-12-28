import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { blankNote, change, readNote } from "../src/notebook.ts";
import { readSource } from "../src/sources.ts";
import { draft } from "../src/tasks.ts";
import { MarkdownView } from "./helpers/obsidian.mjs";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "obsidian") return { shortCircuit: true, url: new URL("./helpers/obsidian.mjs", import.meta.url).href };
    return next(specifier, context);
  }
});
const { Store } = await import("../src/store.ts");
const task = title => ({ ...draft("inbox", "2026-10-01"), title });
const planner = "To Do.md";

function session(t) {
  globalThis.window = globalThis;
  const files = new Map(), local = new Map(), views = [];
  const add = (path, text) => {
    const file = { path, text, extension: "md" };
    files.set(file.path, file);
    return file;
  };
  const note = add(planner, change(blankNote, null, [task("First"), task("Second")]));
  const get = path => files.get(path) ?? null;
  const app = {
    loadLocalStorage: key => local.get(key),
    saveLocalStorage: (key, value) => local.set(key, value),
    workspace: { getLeavesOfType: () => views.map(view => ({ view })) },
    metadataCache: { getFileCache: () => null },
    vault: {
      getFileByPath: get, getAbstractFileByPath: get,
      getRoot: () => ({ children: [...files.values()].filter(file => !file.path.includes("/")) }),
      getFolderByPath: () => null,
      configDir: ".obsidian", adapter: { exists: async () => false },
      read: async file => file.text,
      cachedRead: async file => file.text,
      create: async (path, text) => {
        if (get(path)) throw new Error("File exists");
        return add(path, text);
      },
      process: async (file, update) => { await Promise.resolve(); return file.text = update(file.text); }
    }
  };
  const options = { discover: true, todayToDaily: true, dailyHeading: "Tasks", includeFolders: "", excludeFolders: "" };
  const stores = [];
  const connect = () => {
    const store = new Store(app, () => planner, () => options, () => {});
    stores.push(store);
    return store;
  };
  t.after(() => { stores.forEach(store => store.close()); delete globalThis.window; });
  return { app, note, options, files, views, add, connect, store: connect() };
}

test("two writers retain unrelated edits and reject a stale rename or undo", async t => {
  const { note, store: a, connect } = session(t);
  const b = connect();
  const [first, second] = readNote(note.text).entries;
  await Promise.all([a.rename(first, "One", planner), b.rename(second, "Two", planner)]);
  const saved = note.text;
  assert.deepEqual(readNote(saved).entries.map(e => e.task.title), ["One", "Two"]);
  await assert.rejects(a.undo(), /changed/);
  await assert.rejects(a.rename(second, "Stale", planner), /changed/);
  assert.equal(saved, note.text);
  await b.undo();
  assert.deepEqual(readNote(note.text).entries.map(e => e.task.title), ["One", "Second"]);
});

test("a missing planner stays protected across reload until restored or recreated", async t => {
  const { store, connect, files, note } = session(t);
  await store.refresh();
  files.delete(planner);
  const other = connect();
  await other.refresh();
  assert.match(other.error, /missing/);
  await assert.rejects(other.write(null, [task("Lost")]), /moved/);
  assert.equal(files.has(planner), false);
  files.set(planner, note);
  await assert.rejects(other.createPlanner(), /Refresh/);
  await other.refresh();
  assert.equal(other.entries.length, 2);
  files.delete(planner);
  await other.createPlanner();
  assert.equal(files.get(planner).text, blankNote);
  assert.equal(other.error, "");
});

test("a moved, replaced, opened or excluded source cannot be edited during a queued write", async t => {
  const { app, store, add, files, views, options } = session(t);
  const path = "Work/Plan.md";
  const base = app.vault.process;
  for (const mode of ["rename", "replace", "open", "exclude", "sync"]) {
    views.length = 0;
    options.excludeFolders = "";
    const file = add(path, "- [ ] Same");
    app.vault.process = (file, update) => {
      if (mode === "rename") file.path = "Other.md";
      if (mode === "replace") add(path, "- [ ] Same");
      if (mode === "open") views.push(new MarkdownView(file, file.text));
      if (mode === "exclude") options.excludeFolders = "Work";
      if (mode === "sync") file.text += "\nExternal edit";
      return base(file, update);
    };
    await assert.rejects(store.checkSource(readSource(path, file.text)[0], true), /changed|opened/);
    assert.equal(file.text.includes("[x]"), false);
    assert.equal(files.get(path).text.includes("[x]"), false);
  }
});

test("different editor buffers and a newer disk copy are protected", async t => {
  const { store, views, note } = session(t);
  const [first] = readNote(note.text).entries;
  const editor = new MarkdownView(note, note.text);
  views.push(editor, new MarkdownView(note, "Another draft"));
  await assert.rejects(store.rename(first, "Diverged", planner), /editors disagree/);
  views.pop();
  const previous = note.text;
  note.text += "\nSynced";
  await assert.rejects(store.rename(first, "Stale", planner), /differs from disk/);
  assert.equal(editor.editor.getValue(), previous);
  assert.equal(note.text, previous + "\nSynced");
  note.text = previous.replaceAll("\n", "\r\n");
  await store.rename(first, "Local", planner);
  assert.equal(readNote(editor.editor.getValue()).entries[0].task.title, "Local");
  await store.undo();
  assert.equal(editor.editor.getValue(), previous);
  await store.undo(true);
  assert.equal(readNote(editor.editor.getValue()).entries[0].task.title, "Local");
});

test("unavailable source recovers on rescan and a deleted one is forgotten", async t => {
  const { app, add, store, files } = session(t);
  const file = add("Lost.md", "- [ ] Retry");
  const index = store.index;
  await index.read(file);
  app.vault.cachedRead = async () => { throw new Error("Offline"); };
  await index.scan();
  assert.deepEqual([...index.unavailable], [file.path]);
  assert.deepEqual(index.entries(), []);
  app.vault.cachedRead = app.vault.read;
  await index.scan();
  assert.equal(index.entries()[0].task.title, "Retry");
  assert.equal(index.unavailable.size, 0);
  files.delete(file.path);
  await index.scan();
  assert.deepEqual(index.entries(), []);
});

test("daily quick entry and undo retain a simultaneous unrelated journal edit", async t => {
  const { store, add, app } = session(t);
  const day = "2026-10-01";
  const file = add(day + ".md", "## Tasks\n\n### Completed\n");
  const process = app.vault.process;
  app.vault.process = (f, update) => {
    f.text += "\n## Journal\nUpdated remotely\n";
    app.vault.process = process;
    return process(f, update);
  };
  await store.addToDaily(task("Call"), day);
  assert.match(file.text, /Tasks\n- \[ \] Call.*\n\n### Completed/);
  await store.undo();
  assert.equal(file.text, "## Tasks\n\n### Completed\n\n## Journal\nUpdated remotely\n");
});

test("Today checks the displayed path, heading and capture preference at write time", async t => {
  const { store, app, add, files, options } = session(t);
  const day = "2026-10-01", path = day + ".md";
  app.vault.adapter = { exists: async () => true, read: async () => '{"folder":"New"}' };
  await assert.rejects(store.addToDaily(task("Retain"), day, path), /settings changed/);
  assert.equal(files.has("New/" + path), false);
  app.vault.adapter = { exists: async () => false };
  const file = add(path, "## Tasks\n");
  const original = app.vault.process;
  for (const flip of [() => { options.dailyHeading = "Progress"; }, () => { options.todayToDaily = false; }]) {
    app.vault.process = (f, fn) => { flip(); return original(f, fn); };
    await assert.rejects(store.addToDaily(task("Retain"), day, path), /settings changed/);
    assert.equal(file.text, "## Tasks\n");
  }
});

test("daily-only scans read dates and skip prose, templates and other notes", async t => {
  const { app, store, add, options } = session(t);
  options.discover = false;
  const day = add("2028-02-29.md", "- [ ] Leap day");
  const prose = add("2028-02-28.md", "Journal");
  add("2027-02-29.md", "- [ ] Invalid date");
  add("2028-02-27.md", "- [ ] Template");
  add("Personal.md", "- [ ] Outside scope");
  const reads = [];
  app.vault.adapter = { exists: async () => true, read: async () => '{"template":"2028-02-27"}' };
  app.metadataCache.getFileCache = file => file === prose ? {} : null;
  app.vault.cachedRead = async file => { reads.push(file.path); return file.text; };
  await store.rescan();
  assert.deepEqual(reads, [day.path]);
  assert.deepEqual(store.index.entries().map(e => e.task.title), ["Leap day"]);
  options.todayToDaily = false;
  app.vault.getRoot = () => assert.fail("Planner-only mode must not walk folders");
  await store.rescan();
  assert.deepEqual(store.index.entries(), []);
  assert.deepEqual(reads, [day.path]);
});
