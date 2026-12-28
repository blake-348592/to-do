import { MarkdownView, normalizePath } from "obsidian";
import type { App, TFile } from "obsidian";
import { History, blankNote, change, checkPath, difference, message, readNote, renameTask } from "./notebook.ts";
import { appendDaily } from "./daily.ts";
import { DailyNotes } from "./daily-notes.ts";
import { NoteIndex } from "./indexer.ts";
import { inScope, patchSource } from "./sources.ts";
import type { Scope, SourcePatch } from "./sources.ts";
import { moved, reorder } from "./moves.ts";
import type { Move } from "./moves.ts";
import { localDay } from "./dates.ts";
import type { Entry } from "./notebook.ts";
import type { Task } from "./tasks.ts";

export class Store {
  private app: App;
  private heading: () => string;
  private getPath: () => string;
  private notify: () => void;
  private pending = Promise.resolve();
  private previous: string | undefined;
  private loadedPath = "";
  private closed = false;
  readonly history = new History();
  private planner: Entry[] = [];
  readonly index: NoteIndex;
  readonly daily: DailyNotes;
  entries: Entry[] = [];
  error = "";

  constructor(app: App, getPath: () => string, scope: () => Scope & { todayToDaily: boolean; dailyHeading: string }, notify: () => void) {
    this.app = app;
    this.getPath = getPath;
    this.heading = () => scope().dailyHeading;
    this.notify = () => {
      this.entries = this.planner.concat(this.index.entries());
      notify();
    };
    this.daily = new DailyNotes(app);
    this.index = new NoteIndex(app, path => {
      const settings = scope();
      if (path === this.daily.template) return false;
      return inScope(path, this.path, settings, settings.todayToDaily && !!this.daily.dayFor(path));
    }, path => this.daily.dayFor(path), this.notify);
  }

  close() { this.closed = true; }

  get path(): string {
    return normalizePath(this.getPath());
  }

  private file(): TFile | null {
    const reason = checkPath(this.getPath());
    if (reason) throw new Error(reason);
    const file = this.app.vault.getFileByPath(this.path);
    if (!file && this.app.vault.getAbstractFileByPath(this.path)) throw new Error("The planner path is a folder.");
    return file;
  }

  private editor(file: TFile) {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (view instanceof MarkdownView && view.file === file && view.getMode() === "source") return view.editor;
    }
  }

  refreshSource(file: TFile) {
    if (!this.index.accepts(file.path)) return;
    const editor = this.editor(file);
    if (editor) this.index.update(file.path, editor.getValue());
    else void this.index.read(file);
  }

  private queue(job: () => Promise<void>): Promise<void> {
    const result = this.pending.then(async () => {
      if (this.closed) return;
      await job();
    });
    this.pending = result.catch(() => {});
    return result;
  }

  private show(path: string, text: string | undefined) {
    if (this.closed || path !== this.path) return;
    if (this.loadedPath === path && text === this.previous && !this.error) return;
    if (this.loadedPath !== path) this.history.sync();
    if (text !== undefined) this.history.sync(text, path);
    else if (this.previous !== undefined) this.history.sync();
    this.loadedPath = path;
    this.previous = text;
    this.planner = text === undefined ? [] : readNote(text).entries;
    this.error = "";
    this.notify();
  }

  refresh(): Promise<void> {
    return this.queue(async () => {
      const path = this.path;
      try {
        const file = this.file();
        const text = file ? this.editor(file)?.getValue() ?? await this.app.vault.cachedRead(file) : undefined;
        this.show(path, text);
      } catch (error) {
        this.error = message(error);
        this.planner = [];
        this.history.sync();
        this.notify();
      }
    });
  }

  async rescan() {
    await this.daily.reload();
    if (!this.closed) await this.index.scan();
  }

  private async dailyPath(day: string) {
    if (await this.daily.reload()) await this.index.scan();
    return this.daily.path(day, this.path);
  }

  async addToDaily(task: Task, day: string) {
    const heading = this.heading();
    const path = await this.dailyPath(day);
    if (!this.index.accepts(path)) throw new Error("Check the daily note destination and excluded folders in To Do settings.");
    await this.commit(path, "edit", text => appendDaily(text, task, day, heading), true, true, day);
  }

  async openDaily() {
    const day = localDay();
    const path = await this.dailyPath(day);
    await this.queue(async () => {
      if (!this.app.vault.getFileByPath(path)) await this.app.vault.create(path, await this.daily.seed(day, path));
      await this.openNote(undefined, path);
    });
  }

  async openNote(offset?: number, path?: string, line?: number) {
    const file = path ? this.app.vault.getFileByPath(path) : this.file();
    if (path && !file) throw new Error("This source note has moved or been deleted.");
    if (!file) throw new Error("Add a task first to create the planner note.");
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file);
    if (offset !== undefined && leaf.view instanceof MarkdownView) {
      if (leaf.view.getMode() !== "source") {
        const state = leaf.getViewState();
        await leaf.setViewState({ ...state, state: { ...state.state, mode: "source" } });
      }
      const editor = leaf.view.editor;
      const pos = line === undefined ? editor.offsetToPos(offset) : { line, ch: 0 };
      editor.setCursor(pos);
      editor.scrollIntoView({ from: pos, to: pos }, true);
    }
  }

  write(expected: Entry | null, tasks: Task[], path = this.path) {
    if (expected?.source) throw new Error("Use the source note for this edit.");
    return this.commit(path, "edit", text => change(text, expected, tasks), !expected);
  }

  async move(entry: Entry, destination: Move) {
    const task = moved(entry.task, destination, localDay());
    if (entry.source) await this.commitSource(entry, { schedule: task });
    else await this.write(entry, [task]);
  }

  reorder(group: Entry[], from: Entry, to: Entry, after: boolean) {
    const path = from.task.sourcePath;
    return this.commit(path ?? this.path, "edit", text => reorder(text, group, from, to, after), false, !!path);
  }

  checkSource(entry: Entry, done: boolean) {
    return this.commitSource(entry, { done });
  }

  private commitSource(entry: Entry, patch: SourcePatch) {
    const path = entry.task.sourcePath;
    if (!path) throw new Error("This task has no source.");
    return this.commit(path, "edit", text => patchSource(text, entry, patch), false, true);
  }

  rename(entry: Entry, title: string, path: string) {
    if (entry.source) return this.commitSource(entry, { title });
    return this.commit(path, "edit", text => renameTask(text, entry, title), false);
  }

  undo(redo = false) {
    const path = this.history.nextPath(redo);
    if (!path) return Promise.resolve();
    return this.commit(path, redo ? "redo" : "undo", text => this.history.target(text, redo, path), false, path !== this.path);
  }

  private commit(path: string, action: "edit" | "undo" | "redo", update: (text: string) => string, canCreate: boolean, source = false, day = "") {
    return this.queue(async () => {
      if (source ? !this.index.accepts(path) : this.path !== path) {
        throw new Error("The destination changed. Reopen the task.");
      }
      const { vault } = this.app;
      const file = source ? vault.getFileByPath(path) : this.file();
      let before = "";
      let after: string;
      if (!file) {
        if (!canCreate) throw new Error("The note was moved or deleted.");
        before = day ? await this.daily.seed(day, path) : blankNote;
        const folder = path.slice(0, path.lastIndexOf("/") + 1);
        if (folder && !vault.getFolderByPath(normalizePath(folder))) {
          throw new Error("Choose an existing folder for the planner note.");
        }
        after = update(before);
        await vault.create(path, after);
      } else {
        const editor = this.editor(file);
        if (editor) {
          before = editor.getValue();
          after = update(before);
          const diff = difference(before, after);
          editor.replaceRange(diff.replacement, editor.offsetToPos(diff.start), editor.offsetToPos(diff.end));
        } else {
          after = await vault.process(file, text => {
            before = text;
            return update(text);
          });
        }
      }
      if (!source && this.loadedPath !== path) {
        this.loadedPath = path;
        this.history.sync();
      }
      if (before !== after) this.history.record(before, after, action, path);
      if (source) {
        this.index.update(path, after);
        this.notify();
      } else this.show(path, after);
    }).catch((error: unknown) => {
      if (action !== "edit") this.history.sync();
      if (source) {
        const file = this.app.vault.getFileByPath(path);
        if (file) this.refreshSource(file);
        else this.index.forget(path);
        this.notify();
      } else void this.refresh();
      throw error;
    });
  }
}
