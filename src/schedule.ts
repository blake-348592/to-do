import { defaults, validate } from "./tasks.ts";
import type { Task } from "./tasks.ts";

function baseSchedule(day: string) {
  return { start: day, time: "", evening: false, due: "", dueTime: "", lane: defaults.lane, project: "", heading: "" };
}

const annotation = / %%to-do-schedule (\{[^%]*\})%%/;

// Only fields that differ from an ordinary checkbox need storage.
export function scheduleComment(task: Task, day: string) {
  const base = baseSchedule(day);
  const values: Record<string, unknown> = {};
  for (const key of Object.keys(base) as (keyof typeof base)[]) {
    if (task[key] !== base[key]) values[key] = task[key];
  }
  if (!Object.keys(values).length) return "";
  return " %%to-do-schedule " + JSON.stringify(values).replace(/%/g, "\\u0025") + "%%";
}

export function scheduleOf(raw: string, day: string) {
  const base = baseSchedule(day);
  const block = annotation.exec(raw);
  if (!block?.[1]) return base;
  try {
    const value: unknown = JSON.parse(block[1]);
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const schedule = { ...base };
    for (const [key, item] of Object.entries(value)) {
      if (!Object.prototype.hasOwnProperty.call(base, key) || typeof item !== typeof base[key as keyof typeof base]) return;
      Reflect.set(schedule, key, item);
    }
    validate({ ...defaults, ...schedule, title: "Task", done: false, notes: "", steps: [] });
    return schedule;
  } catch { return; }
}

export function updateSchedule(suffix: string, task: Task, day: string) {
  const match = annotation.exec(suffix);
  if (suffix.includes("%%to-do-schedule") &&
      (!match || match.index !== 0 || !scheduleOf(suffix, day) || suffix.slice(match[0].length).includes("%%to-do-schedule"))) {
    throw new Error("Check the existing schedule in the source note before moving this task.");
  }
  return scheduleComment(task, day) + suffix.slice(match?.[0].length ?? 0);
}
