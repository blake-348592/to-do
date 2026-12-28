import { markdownLines } from "./markdown.ts";
import { scheduleOf } from "./daily.ts";
import { defaults } from "./tasks.ts";
import type { Entry } from "./notebook.ts";

// All entries from one note share the same immutable snapshot. No note
// content or index is copied into the plugin's saved settings.
export interface Source {
  text: string;
  line: number;
  status: number;
  titleStart: number;
}

export interface Scope {
  discover: boolean;
  includeFolders: string;
  excludeFolders: string;
}

export function inScope(path: string, planner: string, scope: Scope, daily = false) {
  if ((!scope.discover && !daily) || path === planner || !/\.md$/i.test(path) || path.split("/").some(p => p.startsWith("."))) return false;
  const folders = (value: string) => value.split(",").map(s => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean);
  const within = (folder: string) => path.startsWith(folder + "/");
  const include = folders(scope.includeFolders);
  return (daily || !include.length || include.some(within)) && !folders(scope.excludeFolders).some(within);
}

export function readSource(path: string, text: string, lines?: Set<number>, day = ""): Entry[] {
  const entries: Entry[] = [];
  for (const { raw, from, line } of markdownLines(text)) {
    if (lines && !lines.has(line)) continue;
    // Preserve quote markers, list numbering, whitespace and trailing block IDs.
    const match = /^((?:[ \t]*>[ \t]?)*[ \t]*(?:[-+*]|\d+[.)])[ \t]+\[)([ xX])(\][ \t]+)(.+?)\s*$/.exec(raw);
    if (!match?.[4]) continue;
    const title = match[4].replace(/(?:[ \t]+(?:\^[\w-]+|%%.*?%%|<!--.*?-->))+[ \t]*$/, "").trimEnd();
    if (!title || title.includes("%%") || title.includes("<!--")) continue;
    const status = from + match[1]!.length;
    entries.push({
      from, to: from + raw.length, raw,
      source: { text, line, status, titleStart: status + 1 + match[3]!.length },
      task: { ...defaults, ...scheduleOf(raw, day), sourcePath: path, title, done: match[2] !== " ", notes: "", steps: [] }
    });
  }
  return entries;
}

export function entryKey(entry: Entry) {
  return entry.source ? JSON.stringify([entry.task.sourcePath, entry.source.line]) : entry.task.id || String(entry.from);
}

export function patchSource(text: string, entry: Entry, patch: { title: string } | { done: boolean }) {
  const stale = () => new Error("The source note changed. Reopen the task before editing.");
  const source = entry.source;
  if (!source || !entry.task.sourcePath) throw stale();
  let shift = 0;
  if (source.text !== text) {
    // A live editor may have normalized CRLF on opening the file.
    if (source.text.replace(/\r\n/g, "\n") !== text.replace(/\r\n/g, "\n")) throw stale();
    const actual = text.split("\n", source.line).reduce((n, line) => n + line.length + 1, 0);
    shift = actual - entry.from;
  }
  if (text.slice(entry.from + shift, entry.to + shift) !== entry.raw) throw stale();
  if ("done" in patch) {
    if (patch.done === entry.task.done) return text;
    const start = source.status + shift;
    return text.slice(0, start) + (patch.done ? "x" : " ") + text.slice(start + 1);
  }
  const title = patch.title.trim();
  if (!title || /[\r\n]|%%|<!--|(?:^|\s)\^[\w-]+$/.test(title)) {
    throw new Error("Use a single title without comments or block IDs. Edit those in the note.");
  }
  const start = source.titleStart + shift;
  return text.slice(0, start) + title + text.slice(start + entry.task.title.length);
}
