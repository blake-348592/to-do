import { addDays, advance, distance, frequencies, parseDate, validDay } from "./dates.ts";
import type { Frequency } from "./dates.ts";

export const lists = {
  inbox: "Inbox", today: "Today", upcoming: "Upcoming", anytime: "Anytime",
  someday: "Someday", logbook: "Logbook", trash: "Trash", tomorrow: "Tomorrow",
  deadlines: "Deadlines", repeating: "Repeating", all: "All open", notes: "From notes"
};
export type List = keyof typeof lists;
export type Lane = "inbox" | "anytime" | "someday";
export interface Step { title: string; done: boolean }

export const defaults = {
  id: "", project: "", heading: "", lane: "inbox" as Lane,
  start: "", time: "", evening: false, due: "", dueTime: "",
  repeat: "none" as Frequency, interval: 1, after: false, anchor: 0, successor: "",
  completed: "", trash: false
};

export interface Task extends Readonly<typeof defaults> {
  title: string;
  sourcePath?: string;
  notes: string;
  steps: Step[];
  done: boolean;
}

// Edits always produce a new record, so a saved snapshot can detect stale edits.
export function draft(list: List, today: string, project = ""): Task {
  const task = { ...defaults, id: crypto.randomUUID(), title: "", notes: "", steps: [],
    done: false, project };
  switch (list) {
    case "today": return { ...task, start: today };
    case "tomorrow":
    case "upcoming": return { ...task, start: addDays(today, 1) };
    case "repeating": return { ...task, start: today, repeat: "weekly" };
    case "deadlines": return { ...task, due: today, lane: "anytime" };
    case "someday": return { ...task, lane: "someday" };
    case "anytime": return { ...task, lane: "anytime" };
    default: return project ? { ...task, lane: "anytime" } : task;
  }
}

export function validate(task: Task): void {
  if (!task.title.trim() || /[\r\n]|%%/.test(task.title)) throw new Error("Use a single title without %% markers.");
  if (task.steps.some(step => !step.title.trim() || /[\r\n]/.test(step.title))) throw new Error("Enter one nonempty step per line.");
  if (/[\r\n]/.test(task.project + task.heading) || (task.heading && !task.project)) throw new Error("Choose a project for this heading.");
  if (!["inbox", "anytime", "someday"].includes(task.lane)) throw new Error("Choose a valid list.");
  for (const day of [task.start, task.due, task.completed]) {
    if (day && !validDay(day)) throw new Error("Check the calendar date.");
  }
  for (const time of [task.time, task.dueTime]) {
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error("Check the time.");
  }
  if (!task.start && (task.time || task.evening || task.repeat !== "none")) {
    throw new Error("Choose a start date for a time, evening or repeat.");
  }
  if (task.dueTime && !task.due) throw new Error("Choose a deadline date for this time.");
  if (task.due && (task.start > task.due ||
    (task.start === task.due && task.dueTime && task.time > task.dueTime))) {
    throw new Error("The deadline must be on or after the start.");
  }
  if (!Object.prototype.hasOwnProperty.call(frequencies, task.repeat) ||
    !Number.isInteger(task.interval) || task.interval < 1 || task.interval > 999 ||
    !Number.isInteger(task.anchor) || task.anchor < 0 || task.anchor > 31) {
    throw new Error("Check the repeat rule and interval.");
  }
}

export function stepLines(value: string): Step[] {
  return value.split(/\r?\n/).map(line => line.trim().replace(/^(?:[-+*]|\d+[.)])\s+/, ""))
    .filter(Boolean).map(line => ({
      done: /^\[[xX]\]\s/.test(line),
      title: line.replace(/^\[[ xX]\]\s+/, "").trim()
    }));
}

export function tags(text: string): string[] {
  const items = text.split(/\s+/).filter(t => /^#[\p{L}\p{M}\d_/-]+$/u.test(t) && !/^#\d+$/.test(t));
  return [...new Set(items)];
}

export function capture(raw: string, base: Task, today: string, interpret = true): Task {
  const task = { ...base, title: raw.trim() };
  if (interpret) {
    const words = task.title.split(/\s+/);
    const trailing: string[] = [];
    while (words.length > 1 && tags(words[words.length - 1] ?? "").length) trailing.unshift(words.pop()!);
    const due = words.map(word => word.toLowerCase()).lastIndexOf("due");
    let parseStart = true;
    if (due > 0) {
      const deadline = parseDate(words.slice(due + 1).join(" "), today);
      if (deadline) {
        task.due = deadline.day;
        task.dueTime = deadline.time;
        words.splice(due);
      } else parseStart = false;
    }
    if (parseStart) {
      for (let i = Math.max(1, words.length - 7); i < words.length; i++) {
        const start = parseDate(words.slice(i).join(" "), today);
        if (!start) continue;
        task.start = start.day;
        task.time = start.time;
        task.evening = start.evening;
        words.splice(i);
        break;
      }
    }
    task.title = words.concat(trailing).join(" ");
  }
  validate(task);
  return task;
}

export function duplicate(task: Task): Task {
  return { ...task, id: crypto.randomUUID(), done: false, completed: "", trash: false, successor: "",
    steps: task.steps.map(step => ({ ...step, done: false })) };
}

// Completion and any successor are committed as a single note edit. A reopened
// occurrence remembers its successor to avoid making the same copy twice.
export function toggle(task: Task, today: string): Task[] {
  if (task.done) return [{ ...task, done: false, completed: "" }];
  const finished = { ...task, done: true, completed: today };
  if (task.repeat === "none" || task.successor) return [finished];
  const origin = task.after ? today : task.start;
  const anchor = (!task.after && task.anchor) || Number(origin.slice(-2));
  const start = advance(origin, task.repeat, task.interval, anchor);
  const due = task.due ? addDays(start, distance(task.start, task.due)) : "";
  const next = { ...duplicate(task), start, due, anchor };
  validate(next);
  return [{ ...finished, successor: next.id }, next];
}

export function nextDay(task: Task, today: string): string {
  return task.start > today ? task.start : task.due > today ? task.due : "";
}

export function belongs(task: Task, list: List, today: string, next?: string): boolean {
  if (task.trash) return list === "trash";
  if (task.done) return list === "logbook";
  const current = (!!task.start && task.start <= today) || (!!task.due && task.due <= today);
  switch (list) {
    case "all": return true;
    case "notes": return !!task.sourcePath;
    case "today": return current;
    case "inbox": return !task.start && !task.project && task.lane === "inbox";
    case "upcoming": return !!nextDay(task, today);
    case "tomorrow": {
      const tomorrow = next ?? addDays(today, 1);
      return task.start === tomorrow || task.due === tomorrow;
    }
    case "deadlines": return !!task.due;
    case "anytime": return current || (!task.start && (task.lane === "anytime" || (!!task.project && task.lane === "inbox")));
    case "someday": return !task.start && task.lane === "someday";
    case "repeating": return task.repeat !== "none" && !task.successor;
    default: return false;
  }
}

// Parse a filter once per list. A task is an immutable snapshot, so cached
// search text expires with it when an edit replaces the record.
const searchText = new WeakMap<Task, string>();

export function taskFilter(query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const labels = words.filter(word => word.startsWith("#"));
  const terms = words.filter(word => !word.startsWith("#"));
  if (!words.length) return () => true;
  return (task: Task) => {
    let content = searchText.get(task);
    if (content === undefined) {
      content = [task.title, task.sourcePath ?? "", task.project, task.heading, task.notes,
        ...task.steps.map(s => s.title)].join(" ").toLowerCase();
      searchText.set(task, content);
    }
    for (const term of terms) if (!content.includes(term)) return false;
    if (!labels.length) return true;
    const found = tags(content);
    return labels.every(label => found.includes(label));
  };
}

export function matches(task: Task, query: string): boolean {
  return taskFilter(query)(task);
}
