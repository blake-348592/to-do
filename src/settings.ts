import { lists } from "./tasks.ts";
import type { List } from "./tasks.ts";
import type { ListsSide } from "./sidebar.ts";

export const initial = {
  welcomed: false,
  dailyHeading: "Tasks", todayToDaily: true, discover: false, includeFolders: "", excludeFolders: "",
  listsSide: "right" as ListsSide, autoOpenLists: true,
  sortByTime: true, note: "To Do.md", openList: "today" as List, parseDates: true, groupToday: false
};

export function readSettings(raw: unknown) {
  const settings = { ...initial };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return settings;
  // A previous installation already has a planner preference.
  settings.welcomed = "welcomed" in raw && typeof raw.welcomed === "boolean" ? raw.welcomed :
    "note" in raw && typeof raw.note === "string";
  if ("dailyHeading" in raw && typeof raw.dailyHeading === "string") settings.dailyHeading = raw.dailyHeading;
  if ("todayToDaily" in raw && typeof raw.todayToDaily === "boolean") settings.todayToDaily = raw.todayToDaily;
  if ("discover" in raw && typeof raw.discover === "boolean") settings.discover = raw.discover;
  if ("includeFolders" in raw && typeof raw.includeFolders === "string") settings.includeFolders = raw.includeFolders;
  if ("excludeFolders" in raw && typeof raw.excludeFolders === "string") settings.excludeFolders = raw.excludeFolders;
  if ("note" in raw && typeof raw.note === "string") settings.note = raw.note;
  if ("openList" in raw && typeof raw.openList === "string" && Object.prototype.hasOwnProperty.call(lists, raw.openList)) {
    settings.openList = raw.openList as List;
  }
  if ("listsSide" in raw && (raw.listsSide === "left" || raw.listsSide === "right")) settings.listsSide = raw.listsSide;
  if ("autoOpenLists" in raw && typeof raw.autoOpenLists === "boolean") settings.autoOpenLists = raw.autoOpenLists;
  if ("parseDates" in raw && typeof raw.parseDates === "boolean") settings.parseDates = raw.parseDates;
  if ("sortByTime" in raw && typeof raw.sortByTime === "boolean") settings.sortByTime = raw.sortByTime;
  if ("groupToday" in raw && typeof raw.groupToday === "boolean") settings.groupToday = raw.groupToday;
  return settings;
}
