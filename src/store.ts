import { MarkdownView, normalizePath } from "obsidian";
import type { App, Editor, TFile } from "obsidian";
import { History, blankNote, change, checkPath, difference, message, readNote, renameTask } from "./notebook.ts";
import { appendDaily } from "./daily.ts";
import { DailyNotes } from "./daily-notes.ts";
import { NoteIndex } from "./indexer.ts";
import { inScope, patchSource, sourceFiles } from "./sources.ts";
import type { Scope, SourcePatch } from "./sources.ts";
import { moved, reorder } from "./moves.ts";
import type { Move } from "./moves.ts";
import { localDay } from "./dates.ts";
import type { Entry } from "./notebook.ts";
import type { Task } from "./tasks.ts";

export class Store {
  private app: App;
  private preferences: () => { todayToDaily: boolean; dailyHeading: string };
  private localEdits = new WeakMap<Editor, { file: TFile; disk: string; value: string }>();
  private knownPlanner = "";
  private readonly knownKey = "to-do:planner-path";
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
    const known: unknown = app.loadLocalStorage(this.knownKey);
    if (typeof known === "string") this.knownPlanner = known;
    this.getPath = getPath;
    this.preferences = scope;
    this.notify = () => {
      this.entries = this.planner.concat(this.index.entries());
      notify();
    };
    this.daily = new DailyNotes(app);
    const files = () => {
      const settings = scope();
      return sourceFiles(app.vault, settings, settings.todayToDaily ? this.daily.scanFolder : undefined);
    };
    this.index = new NoteIndex(app, files, path => {
      const settings = scope();
      if (path === this.daily.template) return false;
      return inScope(path, this.path, settings, settings.todayToDaily && !!this.daily.dayFor(path));
    }, (path): string => this.daily.dayFor(path), this.notify, file => this.editor(file)?.getValue());
  }

  close() {
    this.closed = true;
    this.index.close();
    this.history.sync();
    this.entries = this.planner = [];
    this.previous = undefined;
  }

  get missingPlanner() {
    return this.path === this.knownPlanner && !this.app.vault.getAbstractFileByPath(this.path);
  }

  createPlanner() {
    const path = this.path;
    return this.queue(async () => {
      if (path !== this.path || this.file() || !this.missingPlanner) throw new Error("Refresh the planner and try again.");
      await this.app.vault.create(path, blankNote);
      this.show(path, blankNote);
    });
  }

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
    let active: Editor | undefined;
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const view = leaf.view;
      if (!(view instanceof MarkdownView) || view.file !== file || view.getMode() !== "source") continue;
      if (active && active.getValue() !== view.editor.getValue()) {
        throw new Error("Two editors disagree. Save or close the other copy, then reload tasks.");
      }
      active = view.editor;
    }
    return active;
  }

  refreshSource(file: TFile) {
    if (!this.index.accepts(file.path)) return;
    void this.index.read(file);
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
    if (text !== undefined && this.knownPlanner !== path) {
      this.knownPlanner = path;
      this.app.saveLocalStorage(this.knownKey, path);
    }
    if (text === undefined && this.missingPlanner) {
      throw new Error("The planner is missing. Restore " + path + " or select its new path in settings.");
    }
    if (this.loadedPath === path && text === this.previous && !this.error) return;
    if (this.loadedPath !== path) this.history.sync();
    if (text !== undefined) this.history.sync(text, path);
    else if (this.previous !== undefined) this.history.sync();
    this.loadedPath = path;
    this.planner = text === undefined ? [] : readNote(text).entries;
    this.previous = text;
    this.error = "";
    this.notify();
  }

  refresh(): Promise<void> {
    return this.queue(async () => {
      const path = this.path;
      try {
        const file = this.file();
        const text = file ? this.editor(file)?.getValue() ?? await this.app.vault.read(file) : undefined;
        this.show(path, text);
      } catch (error) {
        if (this.closed || this.path !== path) return;
        this.error = message(error);
        this.planner = [];
        this.history.sync();
        this.notify();
      }
    });
  }

  async rescan() {
    const changed = await this.daily.reload();
    if (this.closed) return;
    await this.index.scan();
    if (changed && !this.closed) this.notify();
  }

  private async dailyPath(day: string) {
    if (await this.daily.reload()) await this.index.scan();
    return this.daily.path(day, this.path);
  }

  async addToDaily(task: Task, day: string, displayedPath?: string) {
    const heading = this.preferences().dailyHeading;
    const path = await this.dailyPath(day);
    const verify = () => {
      const current = this.preferences();
      if ((displayedPath !== undefined && path !== displayedPath) || !current.todayToDaily || heading !== current.dailyHeading) {
        throw new Error("Daily note settings changed. Review the destination and try again.");
      }
    };
    verify();
    if (!this.index.accepts(path)) throw new Error("Check the daily note destination and excluded folders in To Do settings.");
    await this.commit(path, "edit", text => {
      verify();
      return appendDaily(text, task, day, heading);
    }, true, true, day);
  }

  async openDaily() {
    const day = localDay();
    const path = await this.dailyPath(day);
    await this.queue(async () => {
      if (!this.app.vault.getFileByPath(path)) {
        const text = await this.daily.seed(day, path);
        if (this.closed || path !== this.daily.path(day, this.path)) throw new Error("Daily note settings changed. Try again.");
        await this.app.vault.create(path, text);
      }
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
    const { vault } = this.app;
    const original = vault.getFileByPath(path);
    return this.queue(async () => {
      const file = source ? vault.getFileByPath(path) : this.file();
      const verify = () => {
        if (this.closed || (source ? !this.index.accepts(path) : this.path !== path) ||
            (day && this.daily.path(day, this.path) !== path) || (original && file !== original) ||
            vault.getFileByPath(path) !== file || (file && file.path !== path)) {
          throw new Error("The destination changed. Reload tasks and try again.");
        }
      };
      verify();
      let before = "";
      let after: string;
      if (!file) {
        if (!canCreate || (!source && this.missingPlanner)) {
          throw new Error("The note was moved or deleted. Restore it or choose its new location.");
        }
        before = day ? await this.daily.seed(day, path) : blankNote;
        const folder = path.slice(0, path.lastIndexOf("/") + 1);
        if (folder && !vault.getFolderByPath(normalizePath(folder))) {
          throw new Error("Choose an existing folder for the planner note.");
        }
        verify();
        after = update(before);
        await vault.create(path, after);
      } else {
        const editor = this.editor(file);
        if (editor) {
          // Allow Obsidian time to autosave a previous edit. Never overwrite
          // an unsaved buffer or force a save over a newer synced version.
          let disk: string;
          for (let attempt = 0; ; attempt++) {
            disk = await vault.read(file);
            verify();
            if (this.editor(file) !== editor) throw new Error("The editor changed. Reload tasks and try again.");
            before = editor.getValue();
            if (disk === before || disk.replace(/\r\n/g, "\n") === before) break;
            // Immediate undo or another change in the same editor can beat
            // autosave. Both sides must still match our last transaction.
            const pending = this.localEdits.get(editor);
            if (pending?.file === file && pending.disk === disk && pending.value === before) break;
            if (attempt >= 10) throw new Error("The open note differs from disk. Check for unsaved or synced changes, then reload tasks.");
            await new Promise(resolve => window.setTimeout(resolve, 200));
          }
          after = update(before);
          const diff = difference(before, after);
          editor.replaceRange(diff.replacement, editor.offsetToPos(diff.start), editor.offsetToPos(diff.end));
          this.localEdits.set(editor, { file, disk, value: after });
        } else {
          after = await vault.process(file, text => {
            verify();
            if (this.editor(file)) throw new Error("The note just opened. Review it and try again.");
            before = text;
            return update(text);
          });
        }
      }
      if (this.closed || (source ? !this.index.accepts(path) : this.path !== path)) return;
      if (!source && this.loadedPath !== path) {
        this.loadedPath = path;
        this.history.sync();
      }
      if (before !== after) this.history.record(before, after, action, path);
      if (source) {
        this.index.update(path, after);
        this.index.flush();
      } else this.show(path, after);
    }).catch((error: unknown) => {
      if (action !== "edit" && !vault.getFileByPath(path)) this.history.sync();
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
