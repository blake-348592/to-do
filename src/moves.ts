import { addDays } from "./dates.ts";
import type { Destination } from "./navigation.ts";
import { readNote } from "./notebook.ts";
import type { Entry } from "./notebook.ts";
import { nextDay, validate } from "./tasks.ts";
import type { Task } from "./tasks.ts";

export type Move = { destination: Destination } | { day: string } | { evening: boolean } |
  { heading: string } | { project: string; daytime?: boolean };

export function movable(target: Destination) {
  return !!target.project || ["inbox", "today", "tomorrow", "upcoming", "anytime", "someday"].includes(target.list);
}

export function moved(t: Task, move: Move, today: string): Task {
  if (t.done || t.trash) throw new Error("Only open tasks can be moved.");
  let task = t;
  if ("day" in move) {
    // Upcoming groups by the next start or deadline. Move that specific date.
    const dueOnly = t.start <= today && nextDay(t, today) === t.due && t.due > today;
    task = dueOnly ? { ...t, due: move.day } : { ...t, start: move.day, anchor: 0 };
  } else if ("evening" in move) task = { ...t, evening: move.evening, start: today, anchor: 0 };
  else if ("project" in move) task = { ...t, project: move.project, heading: "", evening: move.daytime ? false : t.evening };
  else if ("heading" in move) task = { ...t, heading: move.heading };
  else {
    const { list, project } = move.destination;
    if (project) task = { ...t, project, heading: project === t.project ? t.heading : "" };
    else if (list === "today" || list === "tomorrow" || list === "upcoming") {
      task = { ...t, start: list === "today" ? today : addDays(today, 1), evening: false, anchor: 0 };
    } else if (list === "inbox" || list === "anytime" || list === "someday") {
      if (t.repeat !== "none") throw new Error("Turn off the repeat before clearing the schedule.");
      task = { ...t, lane: list, start: "", time: "", evening: false, anchor: 0,
        project: list === "inbox" ? "" : t.project, heading: list === "inbox" ? "" : t.heading };
    } else throw new Error("Choose a list or project that accepts tasks.");
  }
  validate(task);
  return task;
}

// Permute whole task blocks in the displayed slots. Filtered-out rows, blank
// lines, and everything outside the planner stay exactly where they were.
export function reorder(text: string, group: Entry[], source: Entry, target: Entry, after: boolean) {

  const from = group.indexOf(source);
  if (from < 0 || !group.includes(target) || source.task.done || source.task.trash) throw new Error("Choose an open task in this section.");
  if (target === source) return text;
  const order = source.source ? sourceGroup(text, group, source) : plannerGroup(text, group);
  const slots = [...order].sort((a, b) => a.from - b.from);
  const movedEntry = order[from]!;
  const anchor = order[group.indexOf(target)]!;
  order.splice(from, 1);
  order.splice(order.indexOf(anchor) + Number(after), 0, movedEntry);
  if (order.indexOf(movedEntry) === from) return text;
  let cursor = 0;
  const pieces: string[] = [];
  for (const [i, slot] of slots.entries()) {
    const entry = order[i]!;
    pieces.push(text.slice(cursor, slot.from), entry.raw);
    cursor = slot.to;
  }
  const result = pieces.join("") + text.slice(cursor);
  if (!source.source) readNote(result);
  return result;
}

function plannerGroup(text: string, group: Entry[]) {
  const byId = new Map(readNote(text).entries.map(entry => [entry.task.id || entry.from, entry]));
  return group.map(entry => {
    const current = byId.get(entry.task.id || entry.from);
    if (!current || current.raw !== entry.raw || current.from !== entry.from) throw new Error("The order changed. Try moving the task again.");
    return current;
  });
}

// Only contiguous top-level bullets are safe to reorder in a general note.
// Never separate a parent from a continuation, or move text across notes.
export function peers(rows: Entry[], entry: Entry) {
  if (!entry.source) return rows.filter(row => !row.source);
  const source = entry.source;
  const items = rows.filter(row => row.task.sourcePath === entry.task.sourcePath && /^[-+*] /.test(row.raw));
  const lines = new Set(items.map(row => row.source!.line));
  let start = source.line;
  let end = start;
  while (lines.has(start - 1)) start--;
  while (lines.has(end + 1)) end++;
  return items.filter(row => row.source!.line >= start && row.source!.line <= end);
}

function sourceGroup(text: string, group: Entry[], source: Entry) {
  if (peers(group, source).length !== group.length || group.some(e => e.source?.text !== text)) {
    throw new Error("Choose adjacent checkboxes in one note, or edit the note directly.");
  }
  const last = group.reduce((a, b) => a.to > b.to ? a : b);
  const following = text.slice(last.to).replace(/^(?:[ \t]*\r?\n)+/, "");
  if (following && !/^(?:\r?\n|#{1,6} |[-+*] )/.test(following)) {
    throw new Error("Move this list in the note to keep its nested content together.");
  }
  return [...group];
}
