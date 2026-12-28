import { addDays, displayDate, frequencies } from "./dates.ts";
import type { Entry } from "./notebook.ts";
import { belongs, nextDay, taskFilter } from "./tasks.ts";
import type { List, Task } from "./tasks.ts";

export interface Section { label: string; day?: string; rows: Entry[] }

function groupKey(task: Task, list: List, today: string, groupToday: boolean, project: string): string {
  if (project) return task.heading;
  switch (list) {
    case "notes": return task.sourcePath?.replace(/\.md$/i, "") ?? "";
    case "today": return task.evening ? "This evening" : groupToday ? task.project || "No project" : "Priorities";
    case "deadlines": return task.due;
    case "upcoming": return nextDay(task, today);
    case "logbook": return task.completed;
    case "anytime":
    case "someday": return task.project;
    case "repeating": return frequencies[task.repeat];
    default: return "";
  }
}

export function agenda(entries: Entry[], list: List, today: string, query: string, groupToday: boolean,
  project = "", sortByTime = true, searchText?: WeakMap<Task, string>): Section[] {
  const groups = new Map<string, Entry[]>();
  const dated = !project && ["deadlines", "upcoming", "logbook"].includes(list);
  if (!project && list === "upcoming" && !query.trim()) {
    for (let n = 1; n <= 7; n++) groups.set(addDays(today, n), []);
  }
  const matches = taskFilter(query, searchText);
  const tomorrow = list === "tomorrow" ? addDays(today, 1) : undefined;
  for (const entry of entries) {
    const task = entry.task;
    if (!belongs(task, list, today, tomorrow) || (project && task.project !== project) || !matches(task)) continue;
    const key = groupKey(task, list, today, groupToday, project);
    const rows = groups.get(key) ?? [];
    rows.push(entry);
    groups.set(key, rows);
  }
  const keys = Array.from(groups.keys());
  if (dated) {
    keys.sort();
    if (list === "logbook") keys.reverse();
  } else if (list === "today") keys.sort((a, b) => Number(a === "This evening") - Number(b === "This evening"));
  return keys.map(key => {
    const rows = groups.get(key)!;
    if (sortByTime && ["today", "tomorrow", "upcoming", "deadlines"].includes(list)) {
      const time = (task: Task) => list === "deadlines" || (key && key === task.due && key !== task.start)
        ? task.dueTime : task.time;
      if (rows.some(row => time(row.task))) rows.sort((a, b) => {
        const left = time(a.task) || "24";
        const right = time(b.task) || "24";
        return left === right ? 0 : left < right ? -1 : 1;
      });
    }
    if (!dated) return { label: key, rows };
    const label = key ? displayDate(key, today, true) : "Completed in Markdown";
    const day = list === "upcoming" ? key : undefined;
    return { label, day, rows };
  });
}
