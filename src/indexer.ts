import type { App, CachedMetadata, TFile } from "obsidian";
import type { Entry } from "./notebook.ts";
import { readSource } from "./sources.ts";

function taskLines(cache: CachedMetadata | null) {
  if (!cache) return undefined;
  return new Set(cache.listItems?.filter(item => item.task !== undefined).map(item => item.position.start.line) ?? []);
}

export class NoteIndex {
  private app: App;
  private eligible: (path: string) => boolean;
  private changed: () => void;
  private daily: (path: string) => string;
  private notes = new Map<string, Entry[]>();
  readonly unavailable = new Set<string>();
  private live: (file: TFile) => string | undefined;
  private generation = 0;
  private sequence = 0;
  private revisions = new Map<string, number>();
  private pending?: number;
  private closed = false;

  constructor(app: App, eligible: (path: string) => boolean, daily: (path: string) => string, changed: () => void,
      live: (file: TFile) => string | undefined = () => undefined) {
    this.live = live;
    this.app = app;
    this.eligible = eligible;
    this.changed = changed;
    this.daily = daily;
  }

  accepts(path: string) { return !this.closed && this.eligible(path); }

  entries() {
    return Array.from(this.notes.keys()).sort().flatMap(path => this.notes.get(path)!);
  }

  close() {
    this.closed = true;
    this.generation++;
    this.revisions.clear();
    window.clearTimeout(this.pending);
    this.notes.clear();
    this.unavailable.clear();
  }

  private publish() {
    if (this.closed || this.pending !== undefined) return;
    this.pending = window.setTimeout(() => {
      this.pending = undefined;
      this.changed();
    }, 70);
  }

  forget(path: string) {
    for (const key of this.revisions.keys()) {
      if (key === path || key.startsWith(path + "/")) {
        this.revisions.delete(key);
        if (this.unavailable.delete(key)) this.publish();
        if (this.notes.delete(key)) this.publish();
      }
    }
  }

  update(path: string, text: string, cache?: CachedMetadata) {
    if (this.closed || !this.eligible(path)) return;
    this.revisions.set(path, ++this.sequence);
    if (this.unavailable.delete(path)) this.publish();
    const lines = cache && taskLines(cache);
    const rows = lines?.size === 0 ? [] : readSource(path, text, lines, this.daily(path));
    if (rows.length) {
      this.notes.set(path, rows);
      this.publish();
    } else if (this.notes.delete(path)) this.publish();
  }

  metadata(file: TFile, text: string, cache: CachedMetadata) {
    if (!this.accepts(file.path)) return;
    try {
      const current = this.live(file);
      this.update(file.path, current ?? text, current === undefined || current === text ? cache : undefined);
    } catch {
      void this.read(file);
    }
  }

  async read(file: TFile) {
    const { path } = file;
    if (this.closed || !this.eligible(path)) return;
    const scan = this.generation;
    const version = ++this.sequence;
    this.revisions.set(path, version);
    try {
      const live = this.live(file);
      if (live !== undefined) return this.update(path, live);
      const cache = this.app.metadataCache.getFileCache(file);
      if (cache && !cache.listItems?.some(item => item.task !== undefined)) {
        if (this.unavailable.delete(path)) this.publish();
        if (this.notes.delete(path)) this.publish();
        return;
      }
      const text = await this.app.vault.cachedRead(file);
      if (scan === this.generation && this.revisions.get(path) === version && file.path === path) {
        const current = this.live(file);
        this.update(path, current ?? text, current === undefined ? cache ?? undefined : undefined);
      }
    } catch {
      // The vault may have moved or removed the file while it was queued.
      if (scan !== this.generation || this.revisions.get(path) !== version) return;
      if (file.path !== path || this.app.vault.getFileByPath(path) !== file) return this.forget(path);
      this.notes.delete(path);
      this.unavailable.add(path);
      this.publish();
    }
  }

  async scan() {
    if (this.closed) return;
    const scan = ++this.generation;
    const files = this.app.vault.getMarkdownFiles().filter(file => this.eligible(file.path));
    // Keep unchanged results visible during a rescan, but immediately drop
    // excluded and removed notes. Invalidate outstanding reads as a group.
    const keep = new Set(files.map(file => file.path));
    for (const path of this.revisions.keys()) if (!keep.has(path)) this.revisions.delete(path);
    for (const path of this.notes.keys()) if (!keep.has(path)) this.notes.delete(path);
    for (const path of this.unavailable) if (!keep.has(path)) this.unavailable.delete(path);
    this.publish();
    for (let i = 0; i < files.length && this.generation === scan; i += 24) {
      await Promise.all(files.slice(i, i + 24).map(file => this.read(file)));
      if (i + 24 < files.length) await new Promise(resolve => window.setTimeout(resolve, 0));
    }
  }
}
