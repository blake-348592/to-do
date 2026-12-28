import { defaults, validate } from "./tasks.ts";
import type { Source } from "./sources.ts";
import type { Task } from "./tasks.ts";

const begin = "%% to-do:begin %%";
const end = "%% to-do:end %%";
export const blankNote = "# To Do\n\n" + begin + "\n" + end + "\n";
export interface Entry {
  source?: Source;
  task: Task;
  from: number;
  to: number;
  raw: string;
}

export interface Notebook {
  entries: Entry[];
  insert: number;
  eol: string;
}

export function checkPath(path: string): string | undefined {
  if (!path.trim() || !/\.md$/i.test(path) || /[\\:*?"<>|\r\n]/.test(path) ||
    path.split("/").some(part => !part || part.startsWith(".") || part !== part.trim())) {
    return "Use a relative Markdown path, such as Planning/To Do.md.";
  }
}

function metadata(json: string | undefined): typeof defaults {
  if (!json) return { ...defaults };
  const value: unknown = JSON.parse(json);
  if (typeof value !== "object" || !value || Array.isArray(value)) throw new Error("Invalid task data.");
  const data = { ...defaults };
  // Do not silently discard fields written by a newer version.
  for (const [key, field] of Object.entries(value)) {
    if (!Object.prototype.hasOwnProperty.call(defaults, key) ||
        typeof field !== typeof defaults[key as keyof typeof defaults]) {
      throw new Error("Unrecognized task data.");
    }
    Reflect.set(data, key, field);
  }
  return data;
}

function format(task: Task, eol: string): string {
  if (task.sourcePath) throw new Error("Edit this task in its source note.");
  validate(task);
  const data: Record<string, string | number | boolean> = {};
  for (const key of Object.keys(defaults) as (keyof typeof defaults)[]) {
    if (task[key] !== defaults[key]) data[key] = task[key];
  }
  if (!task.id) data.id = crypto.randomUUID();
  const json = JSON.stringify(data).replace(/%/g, "\\u0025");
  const lines = ["- [" + (task.done ? "x" : " ") + "] " + task.title.trim() + " %%to-do " + json + "%%"];
  if (task.notes) for (const line of task.notes.split(/\r?\n/)) lines.push("  > " + line);
  for (const step of task.steps) lines.push("  - [" + (step.done ? "x" : " ") + "] " + step.title.trim());
  return lines.join(eol) + eol;
}

// Keep exact offsets into the original text, including CRLF and any unrelated
// Markdown above and below the planner. Refuse to rewrite unfamiliar structures.
export function readNote(text: string): Notebook {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split("\n").map(line => line.replace(/\r$/, ""));
  const first = lines.indexOf(begin);
  const last = lines.indexOf(end);
  if (first < 0 || last <= first || first !== lines.lastIndexOf(begin) || last !== lines.lastIndexOf(end)) {
    throw new Error("This note has no unique To Do section. Check the markers or choose a new note in settings.");
  }
  const offsets: number[] = [0];
  let cursor = 0;
  for (const line of text.split("\n")) offsets.push(cursor += line.length + 1);
  const entries: Entry[] = [];
  const ids = new Set<string>();
  for (let i = first + 1; i < last;) {
    const line = lines[i] ?? "";
    if (!line.trim()) { i++; continue; }
    const heading = /^- \[([ xX])\] (.+?)(?: %%to-do (\{.*\})%%)?$/.exec(line);
    const start = i;
    try {
      if (!heading?.[2]) throw new Error("Expected a task checkbox.");
      const data = metadata(heading[3]);
      if (data.id && ids.has(data.id)) throw new Error("Duplicate task ID.");
      ids.add(data.id);
      const done = heading[1] !== " ";
      const task: Task = { ...data, title: heading[2], done, steps: [], notes: "",
        completed: done ? data.completed : "" };
      const notes = [];
      i++;
      while (i < last) {
        const child = lines[i] ?? "";
        const step = /^(?: {2,4}|\t)- \[([ xX])\] (.+)$/.exec(child);
        if (step?.[2]) task.steps.push({ title: step[2], done: step[1] !== " " });
        else if (/^ {2}>( |$)/.test(child)) notes.push(child.slice(4));
        else break;
        i++;
      }
      task.notes = notes.join("\n");
      validate(task);
      const from = offsets[start]!;
      const to = offsets[i]!;
      entries.push({ task, from, to, raw: text.slice(from, to) });
    } catch (error) {
      throw new Error("Check line " + String(start + 1) + ". " + message(error));
    }
  }
  return { entries, insert: offsets[last]!, eol };
}

export function currentEntry(entries: Entry[], expected: Entry): Entry {
  const current = entries.find(entry => expected.task.id ?
    entry.task.id === expected.task.id : entry.from === expected.from);
  if (!current || current.raw !== expected.raw) {
    throw new Error("This task changed elsewhere. Reopen it before editing.");
  }
  return current;
}

export function renameTask(text: string, expected: Entry, title: string) {
  const { task, from } = currentEntry(readNote(text).entries, expected);
  const name = title.trim();
  validate({ ...task, title: name });
  const start = from + "- [ ] ".length;
  return text.slice(0, start) + name + text.slice(start + task.title.length);
}

export function change(text: string, expected: Entry | null, tasks: Task[]): string {
  const { entries, insert, eol } = readNote(text);
  const current = expected && currentEntry(entries, expected);
  const from = current?.from ?? insert;
  const to = current?.to ?? insert;
  const block = tasks.map(task => format(task, eol)).join("");
  const result = text.slice(0, from) + block + text.slice(to);
  readNote(result);
  return result;
}

export function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Obsidian's editor can update just the changed range, preserving folds and
// selection elsewhere. A completion plus a repeat is one undoable operation.
export function difference(before: string, after: string) {
  let start = 0;
  let a = before.length;
  let b = after.length;
  while (start < a && start < b && before[start] === after[start]) start++;
  while (a > start && b > start && before[a - 1] === after[b - 1]) { a--; b--; }
  return { start, end: a, replacement: after.slice(start, b) };
}

interface Edit {
  path: string;
  before: string;
  after: string;
}

// One chronological undo stack across notes. Each operation is bound to its
// original path and may only be applied to the exact expected document.
export class History {
  private past: Edit[] = [];
  private future: Edit[] = [];

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  private top(redo: boolean) {
    const stack = redo ? this.future : this.past;
    return stack[stack.length - 1];
  }

  nextPath(redo: boolean) { return this.top(redo)?.path; }

  sync(text?: string, path = "") {
    if (text !== undefined) {
      const after = [...this.past].reverse().find(edit => edit.path === path)?.after;
      const before = [...this.future].reverse().find(edit => edit.path === path)?.before;
      if ((after === undefined || after === text) && (before === undefined || before === text)) return;
    }
    this.past = [];
    this.future = [];
  }

  target(text: string, redo: boolean, path = ""): string {
    const next = this.top(redo);
    if (!next || next.path !== path || text !== (redo ? next.before : next.after)) {
      this.sync();
      throw new Error("The note changed. This edit is no longer available.");
    }
    return redo ? next.after : next.before;
  }

  record(before: string, after: string, action: "edit" | "undo" | "redo", path = "") {
    this.sync(before, path);
    if (action === "undo") {
      this.past.pop();
      this.future.push({ path, before: after, after: before });
    } else {
      if (action === "redo") this.future.pop();
      else this.future = [];
      this.past.push({ path, before, after });
      if (this.past.length > 20) this.past.shift();
    }
  }
}
