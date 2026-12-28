// Calendar arithmetic uses noon UTC. Only the wall clock decides which day is today.
function pad(n: number): string { return String(n).padStart(2, "0"); }

export function localDay(now = new Date()): string {
  return [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join("-");
}

export function untilTomorrow(now: Date) {
  const next = new Date(now);
  next.setHours(24, 0, 0, 0);
  return Math.max(1, next.getTime() - now.getTime());
}

function noon(day: string): Date {
  return new Date(day + "T12:00:00Z");
}

function iso(date: Date): string {
  const year = date.getUTCFullYear();
  if (!(year >= 1 && year <= 9999)) throw new Error("Choose a date between years 1 and 9999.");
  return date.toISOString().slice(0, 10);
}

export function validDay(day: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/.test(day)) return false;
  const date = noon(day);
  return date.getUTCFullYear() > 0 && date.toISOString().slice(0, 10) === day;
}

export function addDays(day: string, days: number): string {
  const date = noon(day);
  date.setUTCDate(date.getUTCDate() + days);
  return iso(date);
}

export function distance(from: string, to: string): number {
  return (noon(to).getTime() - noon(from).getTime()) / 86400000;
}

function addMonths(day: string, months: number, anchor: number): string {
  const date = noon(day);
  date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
  date.setUTCDate(Math.min(anchor, date.getUTCDate()));
  return iso(date);
}

export const frequencies = {
  none: "Never", daily: "Daily", weekdays: "Weekdays", weekly: "Weekly",
  monthly: "Monthly", yearly: "Yearly"
};
export type Frequency = keyof typeof frequencies;

export function advance(day: string, frequency: Frequency, interval: number, anchor: number): string {
  switch (frequency) {
    case "daily": return addDays(day, interval);
    case "weekly": return addDays(day, interval * 7);
    case "monthly": return addMonths(day, interval, anchor);
    case "yearly": return addMonths(day, interval * 12, anchor);
    case "weekdays": {
      let next = day;
      for (let count = 0; count < interval;) {
        next = addDays(next, 1);
        const weekday = noon(next).getUTCDay();
        if (weekday !== 0 && weekday !== 6) count++;
      }
      return next;
    }
    case "none": return day;
  }
}

// Four possible formats, shared by the agenda and its visible rows.
const formats = new Map<number, Intl.DateTimeFormat>();
export function displayDate(day: string, today: string, weekday = false): string {
  const year = day.slice(0, 4) !== today.slice(0, 4);
  const key = Number(weekday) + Number(year) * 2;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(undefined, {
      timeZone: "UTC", weekday: weekday ? "short" : undefined, month: "short", day: "numeric",
      year: year ? "numeric" : undefined
    });
    formats.set(key, format);
  }
  return format.format(noon(day));
}

export interface MomentSpec { day: string; time: string; evening: boolean }

function dayFor(phrase: string, today: string): string | undefined {
  if (["today", "tonight", "this evening"].includes(phrase)) return today;
  if (phrase === "tomorrow") return addDays(today, 1);
  if (validDay(phrase)) return phrase;
  if (/^\d{4}-\d\d-\d\d$/.test(phrase)) throw new Error("Check the calendar date.");
  const relative = /^(?:in )?(\d{1,4}) *(d|days?|w|weeks?|mo|months?|y|years?)$/.exec(phrase);
  if (relative) {
    const n = Number(relative[1]);
    const unit = relative[2]?.[0];
    if (unit === "d" || unit === "w") return addDays(today, n * (unit === "w" ? 7 : 1));
    return addMonths(today, n * (unit === "y" ? 12 : 1), Number(today.slice(-2)));
  }
  const weekday = /^(?:next )?(sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)$/.exec(phrase);
  if (weekday?.[1]) {
    const index = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(weekday[1].slice(0, 3));
    return addDays(today, (index + 7 - noon(today).getUTCDay()) % 7 || 7);
  }
}

export function parseDate(input: string, today: string): MomentSpec | undefined {
  let phrase = input.toLowerCase().trim().replace(/\s+/g, " ");
  let time = "";
  const clock = / (?:at )?(\d{1,2})(?::(\d\d))?\s*([ap]m?)?$/.exec(phrase);
  if (clock && (clock[2] || clock[3])) {
    const hour = Number(clock[1]);
    const minute = Number(clock[2] ?? "0");
    if (minute > 59 || (clock[3] ? hour < 1 || hour > 12 : hour > 23)) return;
    const h = clock[3] ? hour % 12 + (clock[3].startsWith("p") ? 12 : 0) : hour;
    time = pad(h) + ":" + pad(minute);
    phrase = phrase.slice(0, clock.index);
  }
  const day = dayFor(phrase, today);
  if (day) return { day, time, evening: phrase === "tonight" || phrase === "this evening" };
}
