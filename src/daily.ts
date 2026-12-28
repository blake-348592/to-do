import { validDay } from "./dates.ts";
import { headings } from "./markdown.ts";
import { checkPath } from "./notebook.ts";
import { scheduleComment } from "./schedule.ts";
import { validate } from "./tasks.ts";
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

// Only the calendar operations used by Daily Notes cross the host API boundary.
interface CalendarDate {
  isValid(): boolean;
  format(pattern: string): string;
  clone(): CalendarDate;
  add(count: number, unit: "day" | "month" | "year"): CalendarDate;
}

interface DailyClock {
  (): CalendarDate;
  (value: string, pattern: string, strict: true): CalendarDate;
}

// Some review environments load Obsidian's declarations without Moment's
// transitive types. Check the public Moment prototype at the API boundary.
function isDailyClock(value: unknown): value is DailyClock {
  if (typeof value !== "function" || !("fn" in value)) return false;
  const fn = value.fn;
  return !!fn && typeof fn === "object" &&
    "isValid" in fn && typeof fn.isValid === "function" &&
    "format" in fn && typeof fn.format === "function" &&
    "clone" in fn && typeof fn.clone === "function" &&
    "add" in fn && typeof fn.add === "function";
}

export class DailyPaths {
  private clock: DailyClock;
  private config: DailyConfig;
  private prefix: string;

  constructor(clock: unknown, config: DailyConfig) {
    if (!isDailyClock(clock)) throw new Error("Obsidian’s date library is unavailable.");
    this.clock = clock;
    this.config = config;
    this.prefix = config.folder ? config.folder + "/" : "";
  }

  get scanFolder() {
    const levels = this.config.format.split("/").slice(0, -1).map(pattern => {
      // Only prune by tokens that can be parsed on their own. Localized names,
      // literals and other combinations are checked against the complete path.
      const numeric = /^(?:YYYY|YY|MM|YYYY-MM)$/.test(pattern);
      return (name: string) => !numeric || this.clock(name, pattern, true).isValid();
    });
    return { folder: this.config.folder, levels };
  }

  date(path: string): string {
    if (!path.startsWith(this.prefix) || !path.endsWith(".md") || path === this.config.template) return "";
    const name = path.slice(this.prefix.length, -3);
    const { format } = this.config;
    if (format === "YYYY-MM-DD") return validDay(name) ? name : "";
    if (name.split("/").length !== format.split("/").length) return "";
    const date = this.clock(name, format, true);
    return date.isValid() && date.format(format) === name ? date.format("YYYY-MM-DD") : "";
  }

  path(day: string): string {
    const date = this.clock(day, "YYYY-MM-DD", true);
    const name = date.format(this.config.format);
    const path = this.prefix + name + ".md";
    const ambiguous = (["year", "month", "day"] as const).some(unit =>
      date.clone().add(1, unit).format(this.config.format) === name);
    if (ambiguous || !validDay(day) || checkPath(path) || this.date(path) !== day) {
      throw new Error("Check the daily note folder and date format. Each day needs its own valid Markdown path.");
    }
    return path;
  }

  expand(template: string, day: string): string {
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

export function checkHeading(value: string) {
  if (!value.trim() || /[\r\n]|^\s*#|%%|<!--|<%|\s#+\s*$/.test(value)) {
    return "Enter the heading text on one line, without heading markers or comments.";
  }
}

export function appendDaily(text: string, task: Task, day: string, heading = "Tasks") {
  const reason = checkHeading(heading);
  if (reason) throw new Error(reason);
  validate(task);
  if (/<!--|<%|(?:^|\s)\^[\w-]+$/.test(task.title)) throw new Error("Add comments and block IDs in the note.");
  const checkbox = "- [ ] " + task.title.trim() + scheduleComment(task, day);
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const name = heading.trim();
  const sections = Array.from(headings(text));
  const matches = sections.filter(item => item.name.toLowerCase() === name.toLowerCase());
  if (matches.length > 1) throw new Error("Multiple matching daily headings. Choose a unique heading in To Do settings.");
  if (!matches[0]) {
    const space = !text ? "" : text.endsWith(eol + eol) ? "" : text.endsWith("\n") ? eol : eol + eol;
    return text + space + "## " + name + eol + eol + checkbox + eol;
  }
  // Stop at the next heading of any level, including a child such as Completed.
  const end = sections[sections.indexOf(matches[0]) + 1]?.from ?? text.length;
  const prefix = text.slice(0, end);
  const position = prefix.replace(/(?:[ \t]*\r?\n)+$/, "").length;
  return text.slice(0, position) + eol + checkbox + (position === end ? eol : "") + text.slice(position);
}
