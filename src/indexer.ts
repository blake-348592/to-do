import type { App, CachedMetadata, TFile } from "obsidian";
import type { Entry } from "./notebook.ts";
import { readSource } from "./sources.ts";

interface IndexedNote {
  rows: Entry[];
  lines?: number[];
}

// Metadata can arrive more than once for a single editor operation. A text
// match is insufficient when the cache has corrected its task positions.
function sameLines(note: IndexedNote, cache?: CachedMetadata) {
  if (!cache) return !note.lines;
  // On rename the file can be readable before Obsidian has rebuilt its
  // metadata. Compare the first cache event directly with the parsed rows.
  let index = 0;
  for (const item of cache.listItems ?? []) {
    if (item.task === undefined) continue;
    const expected = note.lines ? note.lines[index] : note.rows[index]?.source?.line;
    if (expected !== item.position.start.line) return false;
    index++;
  }
  return index === (note.lines?.length ?? note.rows.length);
}

export class NoteIndex {
  private app: App;
  private files: () => TFile[];
  private eligible: (path: string) => boolean;
  private changed: () => void;
  private daily: (path: string) => string;
  private notes = new Map<string, IndexedNote>();
  private combined?: Entry[];
  readonly unavailable = new Set<string>();
  private live: (file: TFile) => string | undefined;
  private generation = 0;
  private sequence = 0;
  private revisions = new Map<string, number>();
  private pending?: number;
  private closed = false;

  constructor(app: App, files: () => TFile[], eligible: (path: string) => boolean, daily: (path: string) => string, changed: () => void,
      live: (file: TFile) => string | undefined = () => undefined) {
    this.files = files;
    this.live = live;
    this.app = app;
    this.eligible = eligible;
    this.changed = changed;
    this.daily = daily;
  }

  accepts(path: string) { return !this.closed && this.eligible(path); }

  entries() {
    this.combined ??= Array.from(this.notes.keys()).sort().flatMap(path => this.notes.get(path)!.rows);
    return this.combined;
  }

  close() {
    this.closed = true;
    this.generation++;
    this.revisions.clear();
    window.clearTimeout(this.pending);
    this.notes.clear();
    this.combined = undefined;
    this.unavailable.clear();
  }

  flush() {
    if (this.closed || this.pending === undefined) return;
    window.clearTimeout(this.pending);
    this.pending = undefined;
    this.changed();
  }

  private publish() {
    this.combined = undefined;
    if (this.closed || this.pending !== undefined) return;
    this.pending = window.setTimeout(() => this.flush(), 70);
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
    const day = this.daily(path);
    const previous = this.notes.get(path);
    const snapshot = previous?.rows[0]?.source;
    if (previous && snapshot?.text === text && snapshot.day === day && sameLines(previous, cache)) return;
    const lines = cache ? (cache.listItems ?? []).filter(item => item.task !== undefined)
      .map(item => item.position.start.line) : undefined;
    const rows = lines?.length === 0 ? [] : readSource(path, text, lines && new Set(lines), day);
    if (rows.length) {
      this.notes.set(path, { rows, lines });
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
    const files = this.files().filter(file => this.eligible(file.path));
    // Keep unchanged results visible during a rescan, but immediately drop
    // excluded and removed notes. Invalidate outstanding reads as a group.
    const keep = new Set(files.map(file => file.path));
    for (const path of this.revisions.keys()) if (!keep.has(path)) this.revisions.delete(path);
    for (const path of this.notes.keys()) if (!keep.has(path)) {
      this.notes.delete(path);
      this.publish();
    }
    for (const path of this.unavailable) if (!keep.has(path)) {
      this.unavailable.delete(path);
      this.publish();
    }
    for (let i = 0; i < files.length && this.generation === scan; i += 24) {
      await Promise.all(files.slice(i, i + 24).map(file => this.read(file)));
      if (i + 24 < files.length) await new Promise(resolve => window.setTimeout(resolve, 0));
    }
  }
}
