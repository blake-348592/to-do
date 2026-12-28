import type { moment } from "obsidian";
import { validDay } from "./dates.ts";
import { markdownLines } from "./markdown.ts";
import { checkPath } from "./notebook.ts";
import { defaults, validate } from "./tasks.ts";
import type { Task } from "./tasks.ts";

export interface DailyConfig {
  folder: string;
  format: string;
  template: string;
}

export function dailyConfig(raw: unknown): DailyConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Check Daily notes settings.");
  const setting = (key: string) => {
    if (!(key in raw)) return "";
    const value: unknown = Reflect.get(raw, key);
    if (typeof value !== "string") throw new Error("Check Daily notes " + key + ".");
    return value.trim();
  };
  const folder = setting("folder").replace(/^\/+|\/+$/g, "");
  const format = setting("format") || "YYYY-MM-DD";
  const template = setting("template").replace(/^\/+/, "").replace(/\.md$/i, "");
  return { folder, format, template: template ? template + ".md" : "" };
}

export class DailyPaths {
  private clock: typeof moment;
  private config: DailyConfig;
  private prefix: string;

  constructor(clock: typeof moment, config: DailyConfig) {
    this.clock = clock;
    this.config = config;
    this.prefix = config.folder ? config.folder + "/" : "";
  }

  date(path: string) {
    if (!path.startsWith(this.prefix) || !path.endsWith(".md") || path === this.config.template) return "";
    const name = path.slice(this.prefix.length, -3);
    const { format } = this.config;
    if (format === "YYYY-MM-DD") return validDay(name) ? name : "";
    if (name.split("/").length !== format.split("/").length) return "";
    const date = this.clock(name, format, true);
    return date.isValid() && date.format(format) === name ? date.format("YYYY-MM-DD") : "";
  }

  path(day: string) {
    const name = this.clock(day, "YYYY-MM-DD", true).format(this.config.format);
    const path = this.prefix + name + ".md";
    if (!validDay(day) || checkPath(path) || this.date(path) !== day) {
      throw new Error("Check the daily note folder and date format. Each day needs its own valid Markdown path.");
    }
    return path;
  }

  expand(template: string, day: string) {
    const date = this.clock(day, "YYYY-MM-DD", true);
    const now = this.clock();
    const name = this.path(day).split("/").pop()!.slice(0, -3);
    return template.replace(/\{\{(date|time|title)(?::([^}]+))?\}\}/gi, (_, type: string, format?: string) => {
      if (type.toLowerCase() === "title") return name;
      if (type.toLowerCase() === "time") return now.format(format || "HH:mm");
      return date.format(format || this.config.format);
    });
  }
}

// Plain daily checkboxes inherit the date of their note. Only store an
// exception when quick entry specifies a different schedule or a deadline.
export function scheduleOf(raw: string, day: string) {
  const base = { start: day, time: "", evening: false, due: "", dueTime: "" };
  const block = / %%to-do-schedule (\{[^%]*\})%%(?:\s+\^[\w-]+)?\s*$/.exec(raw);
  if (!block?.[1]) return base;
  try {
    const value: unknown = JSON.parse(block[1]);
    if (!value || typeof value !== "object") return base;
    const schedule = { ...base };
    for (const [key, item] of Object.entries(value)) {
      if (!Object.prototype.hasOwnProperty.call(base, key) || typeof item !== typeof base[key as keyof typeof base]) return base;
      Reflect.set(schedule, key, item);
    }
    validate({ ...defaults, ...schedule, title: "Task", done: false, notes: "", steps: [] });
    return schedule;
  } catch { return base; }
}

export function appendDaily(text: string, task: Task, day: string) {
  validate(task);
  if (/<!--|(?:^|\s)\^[\w-]+$/.test(task.title)) throw new Error("Add comments and block IDs in the note.");
  const { start, time, evening, due, dueTime } = task;
  const extra = start !== day || time || evening || due ? " %%to-do-schedule " +
    JSON.stringify({ start, time, evening, due, dueTime }) + "%%" : "";
  const checkbox = "- [ ] " + task.title.trim() + extra;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  let level = 0;
  let end = text.length;
  for (const { raw, from } of markdownLines(text, true)) {
    const heading = /^ {0,3}(#{1,6})[ \t]+(.*)$/.exec(raw);
    if (!heading) continue;
    if (level && heading[1]!.length <= level) { end = from; break; }
    if (!level && heading[2]!.trim().replace(/\s+#+$/, "").toLowerCase() === "tasks") level = heading[1]!.length;
  }
  if (!level) {
    const space = !text ? "" : text.endsWith(eol + eol) ? "" : text.endsWith("\n") ? eol : eol + eol;
    return text + space + "## Tasks" + eol + eol + checkbox + eol;
  }
  const prefix = text.slice(0, end);
  const position = prefix.replace(/(?:[ \t]*\r?\n)+$/, "").length;
  return text.slice(0, position) + eol + checkbox + (position === end ? eol : "") + text.slice(position);
}
