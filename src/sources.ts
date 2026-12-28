import type { TAbstractFile, TFile, TFolder, Vault } from "obsidian";
import { markdownLines } from "./markdown.ts";
import { scheduleOf, updateSchedule } from "./schedule.ts";
import type { Task } from "./tasks.ts";
import { defaults } from "./tasks.ts";
import type { Entry } from "./notebook.ts";

// All entries from one note share the same immutable snapshot. No note
// content or index is copied into the plugin's saved settings.
export interface Source {
  text: string;
  day: string;
  line: number;
  status: number;
  titleStart: number;
  fields: string;
}

export interface Scope {
  discover: boolean;
  includeFolders: string;
  excludeFolders: string;
}

function folders(value: string) {
  return value.split(",").map(s => s.trim().replace(/^\/+|\/+$/g, "")).filter(Boolean);
}

function isFolder(entry: TAbstractFile): entry is TFolder {
  return "children" in entry;
}

function isMarkdown(entry: TAbstractFile): entry is TFile {
  return "extension" in entry && /\.md$/i.test(entry.path);
}

interface DailyFolder {
  folder: string;
  levels: Array<(name: string) => boolean>;
}

// Walk explicit discovery roots first. The separate daily pass only needs the
// depth of the configured date pattern. Overlapping folders are visited once.
export function sourceFiles(vault: Vault, scope: Scope, daily?: DailyFolder): TFile[] {
  const excluded = folders(scope.excludeFolders);
  const skip = (path: string) => path.split("/").some(p => p.startsWith(".")) ||
    excluded.some(folder => path === folder || path.startsWith(folder + "/"));
  const visited = new Set<TFolder>();
  const notes: TFile[] = [];
  const walk = (path: string, levels?: DailyFolder["levels"]) => {
    if (skip(path)) return;
    const root = path ? vault.getFolderByPath(path) : vault.getRoot();
    if (!root) return;
    const stack = [{ folder: root, level: 0 }];
    while (stack.length) {
      const current = stack.pop()!;
      if (visited.has(current.folder)) continue;
      visited.add(current.folder);
      for (const child of current.folder.children) {
        if (isFolder(child)) {
          if ((!levels || levels[current.level]?.(child.name)) && !skip(child.path)) {
            stack.push({ folder: child, level: current.level + 1 });
          }
        } else if ((!levels || current.level === levels.length) && isMarkdown(child)) {
          notes.push(child);
        }
      }
    }
  };
  if (scope.discover) {
    const include = folders(scope.includeFolders);
    for (const path of include.length ? include : [""]) walk(path);
  }
  if (daily) walk(daily.folder, daily.levels);
  return notes;
}

export function inScope(path: string, planner: string, scope: Scope, daily = false) {
  if ((!scope.discover && !daily) || path === planner || !/\.md$/i.test(path) || path.split("/").some(p => p.startsWith("."))) return false;
  const within = (folder: string) => path.startsWith(folder + "/");
  const include = folders(scope.includeFolders);
  return (daily || !include.length || include.some(within)) && !folders(scope.excludeFolders).some(within);
}

// Keep external task fields visible, outside the editable title. Treat the
// rest of the line as opaque once a recognized field starts.
const externalField = /[ \t]+(?=(?:📅|🛫|⏳|➕|✅|❌)️?\s*\d{4}-\d\d-\d\d\b|🔁\s*every\b|(?:🔺|⏫|🔼|🔽|⏬|🏁|🆔|⛔)️?(?:\s|$)|\[[^[\]\n:]+::[^\]\n]*\]|\([^()\n:]+::[^)\n]*\))/u;

export function readSource(path: string, text: string, lines?: Set<number>, day = ""): Entry[] {
  const entries: Entry[] = [];
  for (const { raw, from, line } of markdownLines(text)) {
    if (lines && !lines.has(line)) continue;
    // Preserve quote markers, list numbering, whitespace and trailing block IDs.
    const match = /^((?:[ \t]*>[ \t]?)*[ \t]*(?:[-+*]|\d+[.)])[ \t]+\[)([ xX])(\][ \t]+)(.+?)\s*$/.exec(raw);
    if (!match?.[4]) continue;
    const content = match[4].replace(/(?:[ \t]+(?:\^[\w-]+|%%.*?%%|<!--.*?-->))+[ \t]*$/, "").trimEnd();
    if (!content || content.includes("%%") || content.includes("<!--")) continue;
    const field = content.search(externalField);
    const title = field < 0 ? content : content.slice(0, field);
    const fields = content.slice(title.length);
    const status = from + match[1]!.length;
    entries.push({
      from, to: from + raw.length, raw,
      source: { text, day, line, status, fields, titleStart: status + 1 + match[3]!.length },
      task: { ...defaults, ...scheduleOf(raw, day), sourcePath: path, title, done: match[2] !== " ", notes: "", steps: [] }
    });
  }
  return entries;
}

export function entryKey(entry: Entry) {
  return entry.source ? JSON.stringify([entry.task.sourcePath, entry.source.line]) : entry.task.id || String(entry.from);
}

export type SourcePatch = { title: string } | { done: boolean } | { schedule: Task };

export function patchSource(text: string, entry: Entry, patch: SourcePatch) {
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
  if ("schedule" in patch) {
    const start = source.titleStart + shift + entry.task.title.length + source.fields.length;
    const end = entry.to + shift;
    const suffix = updateSchedule(text.slice(start, end), patch.schedule, source.day);
    return text.slice(0, start) + suffix + text.slice(end);
  }
  const title = patch.title.trim();
  if (!title || /[\r\n]|%%|<!--|<%|(?:^|\s)\^[\w-]+$/.test(title)) {
    throw new Error("Use a single title without comments or block IDs. Edit those in the note.");
  }
  const start = source.titleStart + shift;
  return text.slice(0, start) + title + text.slice(start + entry.task.title.length);
}
