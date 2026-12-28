import { addDays } from "./dates.ts";
import type { Entry } from "./notebook.ts";
import { belongs, lists } from "./tasks.ts";
import type { List } from "./tasks.ts";

export interface Destination {
  list: List;
  project: string;
}

// Obsidian can finish opening a tab after the next click. Run one change at
// a time and keep only the latest destination requested while it loads.
export function viewRequests<T>(open: (target: T) => Promise<void>, report: (error: unknown) => void) {
  let pending: { target: T } | undefined;
  let running = false;
  async function run() {
    running = true;
    while (pending) {
      const request = pending;
      try { await open(request.target); }
      catch (error) { report(error); }
      if (pending === request) pending = undefined;
    }
    running = false;
  }
  return {
    request(target: T) {
      // A plain Open planner request must not replace an explicit list selection.
      if (pending && (target === undefined || pending.target === target)) return;
      pending = { target };
      if (!running) void run();
    },
    cancel() { pending = undefined; }
  };
}

export interface Choice extends Destination {
  name: string;
  icon: string;
  count: number;
  group: "Lists" | "Planning" | "Projects";
}

export const icons: Record<List, string> = {
  inbox: "inbox", today: "star", upcoming: "calendar-days", anytime: "layers", someday: "archive",
  logbook: "history", trash: "trash-2", tomorrow: "sunrise", deadlines: "flag", repeating: "repeat", all: "list", notes: "files"
};

export function destination(state: unknown, fallback: List): Destination {
  if (state && typeof state === "object" && "list" in state && typeof state.list === "string" &&
      Object.prototype.hasOwnProperty.call(lists, state.list)) {
    const project = state.list === "all" && "project" in state && typeof state.project === "string" ? state.project : "";
    return { list: state.list as List, project };
  }
  return { list: fallback, project: "" };
}

export function same(a: Destination, b: Destination): boolean {
  return a.list === b.list && a.project === b.project;
}

// The dock and the quick switcher share ordering, counts and project names.
export function choices(entries: Entry[], today: string): Choice[] {
  const result: Choice[] = [];
  const tomorrow = addDays(today, 1);
  const projects = new Map<string, number>();
  for (const { task } of entries) {
    if (task.project && !task.done && !task.trash) projects.set(task.project, (projects.get(task.project) ?? 0) + 1);
  }
  for (const list of Object.keys(lists) as List[]) {
    const count = entries.reduce((n, e) => n + Number(belongs(e.task, list, today, tomorrow)), 0);
    const group = ["tomorrow", "deadlines", "repeating", "all", "notes"].includes(list) ? "Planning" : "Lists";
    result.push({ list, project: "", name: lists[list], icon: icons[list], group, count });
  }
  for (const [project, count] of projects) {
    result.push({ list: "all", project, name: project, icon: "folder", group: "Projects", count });
  }
  return result;
}

// Store disclosure state per workspace leaf. Filters and unsaved drafts stay
// in memory. Ignore unexpected values in layouts saved by other versions.
export function disclosures(state: unknown, key: "folded" | "expanded") {
  if (!state || typeof state !== "object" || !(key in state)) return;
  const values: unknown = Reflect.get(state, key);
  if (!Array.isArray(values)) return;
  return new Set(values.slice(-256).filter((v): v is string => typeof v === "string" && v.length <= 1024));
}
