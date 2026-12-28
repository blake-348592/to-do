import { MarkdownView, normalizePath } from "obsidian";
import type { App, TFile } from "obsidian";
import { History, blankNote, change, checkPath, difference, message, readNote, renameTask } from "./notebook.ts";
import { NoteIndex } from "./indexer.ts";
import { inScope } from "./sources.ts";
import type { Scope } from "./sources.ts";
import { moved, reorder } from "./moves.ts";
import type { Move } from "./moves.ts";
import { localDay } from "./dates.ts";
import type { Entry } from "./notebook.ts";
import type { Task } from "./tasks.ts";

export class Store {
  private app: App;
  private getPath: () => string;
  private notify: () => void;
  private pending = Promise.resolve();
  private previous: string | undefined;
  private loadedPath = "";
  private closed = false;
  readonly history = new History();
  private planner: Entry[] = [];
  readonly index: NoteIndex;
  entries: Entry[] = [];
  error = "";

  constructor(app: App, getPath: () => string, scope: () => Scope, notify: () => void) {
    this.app = app;
    this.getPath = getPath;
    this.notify = () => {
      this.entries = this.planner.concat(this.index.entries());
      notify();
    };
    this.index = new NoteIndex(app, path => inScope(path, this.path, scope()), this.notify);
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
    this.history.sync(text);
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

  async openNote(offset?: number, path?: string) {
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
      const pos = editor.offsetToPos(offset);
      editor.setCursor(pos);
      editor.scrollIntoView({ from: pos, to: pos }, true);
    }
  }

  write(expected: Entry | null, tasks: Task[], path = this.path) {
    return this.commit(path, "edit", text => change(text, expected, tasks), !expected);
  }

  async move(entry: Entry, destination: Move) {
    const task = moved(entry.task, destination, localDay());
    await this.write(entry, [task]);
  }

  reorder(group: Entry[], from: Entry, to: Entry, after: boolean) {
    return this.commit(this.path, "edit", text => reorder(text, group, from, to, after), false);
  }

  rename(entry: Entry, title: string, path: string) {
    return this.commit(path, "edit", text => renameTask(text, entry, title), false);
  }

  undo(redo = false) {
    return this.commit(this.path, redo ? "redo" : "undo", text => this.history.target(text, redo), false);
  }

  private commit(path: string, action: "edit" | "undo" | "redo", update: (text: string) => string, canCreate: boolean) {
    return this.queue(async () => {
      if (this.path !== path) throw new Error("The planner note has changed. Reopen the planner.");
      const { vault } = this.app;
      const file = this.file();
      let before = "";
      let after: string;
      if (!file) {
        if (!canCreate) throw new Error("The planner note was moved or deleted.");
        const folder = path.slice(0, path.lastIndexOf("/") + 1);
        if (folder && !vault.getFolderByPath(normalizePath(folder))) {
          throw new Error("Choose an existing folder for the planner note.");
        }
        before = blankNote;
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
      if (this.loadedPath !== path) {
        this.loadedPath = path;
        this.history.sync();
      }
      if (before !== after) this.history.record(before, after, action);
      this.show(path, after);
    }).catch((error: unknown) => {
      void this.refresh();
      throw error;
    });
  }
}
