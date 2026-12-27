import assert from "node:assert/strict";
import test from "node:test";
import { agenda } from "../src/agenda.ts";
import { addDays, advance, distance, localDay, parseDate, validDay } from "../src/dates.ts";
import { belongs, capture, draft, duplicate, lists, matches, stepLines, tags, toggle, validate } from "../src/tasks.ts";

const day = "2028-01-31";
const tomorrow = "2028-02-01";
const task = overrides => ({ ...draft("inbox", day), title: "Buy seeds", ...overrides });
const membership = t => Object.keys(lists).filter(list => belongs(t, list, day));
const sections = (tasks, list, query = "", group = false, project = "") =>
  agenda(tasks.map(task => ({ task })), list, day, query, group, project);

test("the device calendar determines today", () => {
  assert.equal(localDay(new Date(2027, 2, 14, 23, 55)), "2027-03-14");
  assert.equal(addDays("2027-03-14", 1), "2027-03-15");
  assert.equal(distance("2027-11-06", "2027-11-08"), 2);
});

test("validates dates, leap days and year boundaries", () => {
  assert.equal(validDay("2027-02-29"), false);
  assert.equal(validDay("2028-02-29"), true);
  assert.equal(validDay("2028-13-01"), false);
  assert.equal(addDays("2028-01-01", -1), "2027-12-31");
  assert.throws(() => addDays("9999-12-31", 1));
});

test("captures start time and an independent timed deadline before tags", () => {
  const item = capture("Send proofs tomorrow 2p due in 3 days at 4pm #studio", task(), day);
  assert.equal(item.title, "Send proofs #studio");
  assert.equal(item.start, tomorrow);
  assert.equal(item.due, "2028-02-03");
  assert.equal(item.time, "14:00");
  assert.equal(item.dueTime, "16:00");
});

test("recognizes weekdays, calendar offsets, clock formats and evening", () => {
  assert.equal(parseDate("next fri", day).day, "2028-02-04");
  assert.equal(parseDate("Monday", day).day, "2028-02-07");
  assert.equal(parseDate("1mo", day).day, "2028-02-29");
  assert.equal(parseDate("in 2 weeks", day).day, "2028-02-14");
  assert.equal(parseDate("tomorrow 12a", day).time, "00:00");
  assert.equal(parseDate("today at 12pm", day).time, "12:00");
  assert.equal(parseDate("2028-05-27 18:30", day).time, "18:30");
  assert.equal(capture("Call home this evening", task(), day).evening, true);
  assert.equal(parseDate("tomorrow 25:06", day), undefined);
});

test("keeps literal titles and ambiguous suffixes", () => {
  for (const text of ["Today", "Send today due soon", "Read this 2pm", "Call Pat due 2p"]) {
    assert.equal(capture(text, task(), day).title, text);
  }
  assert.equal(capture("Plan tomorrow", task(), day, false).title, "Plan tomorrow");
  assert.equal(capture("Read due tomorrow", task(), day).start, "");
});

test("rejects invalid plans before writing", () => {
  assert.throws(() => capture("Meet tomorrow due today", task(), day), /deadline/);
  assert.throws(() => capture("Meet today 2pm due today 1pm", task(), day), /deadline/);
  assert.throws(() => capture("Meet 2028-02-31", task(), day), /calendar/);
  assert.throws(() => validate(task({ heading: "Kitchen" })), /project/);
  assert.throws(() => validate(task({ repeat: "weekly" })), /start/);
  assert.throws(() => validate(task({ title: " " })), /title/);
  assert.throws(() => validate(task({ start: day, interval: 0 })), /interval/);
});

test("an overdue task surfaces today even if deferred", () => {
  const item = task({ due: "2028-01-10", lane: "someday" });
  assert.deepEqual(membership(item), ["today", "anytime", "someday", "deadlines", "all"]);
});

test("smart lists share tasks and hide completed or trashed entries", () => {
  assert.deepEqual(membership(task()), ["inbox", "all"]);
  assert.deepEqual(membership(task({ project: "Garden" })), ["anytime", "all"]);
  assert.deepEqual(membership(task({ start: day, due: tomorrow })), ["today", "upcoming", "anytime", "tomorrow", "deadlines", "all"]);
  assert.deepEqual(membership(task({ start: day, done: true })), ["logbook"]);
  assert.deepEqual(membership(task({ done: true, trash: true })), ["trash"]);
});

test("upcoming includes empty days and only the next relevant start or deadline", () => {
  const item = task({ start: tomorrow, due: "2028-02-03" });
  const later = task({ start: day, due: "2028-03-02" });
  const dates = sections([item, later], "upcoming");
  assert.equal(dates.length, 8);
  assert.equal(dates[0].day, tomorrow);
  assert.equal(dates[0].rows[0].task, item);
  assert.equal(dates[2].rows.length, 0);
  assert.equal(dates[7].day, later.due);
  assert.equal(sections([item], "upcoming", "#unknown").length, 0);
});

test("today sorts times and leaves the evening together when grouping", () => {
  const items = [
    task({ start: day, evening: true, project: "B" }),
    task({ start: day, time: "14:00", project: "A" }),
    task({ start: day, time: "10:00", project: "A" })
  ];
  const groups = sections(items, "today", "", true);
  assert.deepEqual(groups.map(g => g.label), ["A", "This evening"]);
  assert.equal(groups[0].rows[0].task.time, "10:00");
});

test("project headings, logbook order and deadline groups", () => {
  const rows = [task({ project: "Garden", heading: "Seeds", due: tomorrow }), task({ project: "House", due: day })];
  assert.deepEqual(sections(rows, "all", "", false, "Garden").map(g => g.label), ["Seeds"]);
  assert.equal(sections(rows, "deadlines")[0].rows[0].task.due, day);
  const logged = [task({ done: true, completed: day }), task({ done: true, completed: tomorrow })];
  assert.equal(sections(logged, "logbook")[0].rows[0].task.completed, tomorrow);
});

test("search combines exact nested tags and text in notes and steps", () => {
  const item = task({ title: "Buy #Home/Garden #errands", notes: "Nursery", steps: stepLines("1. Pick up mint\n- [X] Basil") });
  assert.equal(matches(item, "nursery #home/garden mint #ERRANDS"), true);
  assert.equal(matches(item, "#home"), false);
  assert.equal(matches(item, "#home/garden #missing"), false);
  assert.deepEqual(tags("#123 #école #one/two #one/two"), ["#école", "#one/two"]);
  assert.deepEqual(item.steps, [{ title: "Pick up mint", done: false }, { title: "Basil", done: true }]);
});

test("monthly copies clamp, recover their anchor and keep the deadline offset", () => {
  const item = task({ start: day, due: tomorrow, repeat: "monthly", steps: stepLines("- [x] Get tools") });
  const [done, next] = toggle(item, day);
  assert.equal(done.completed, day);
  assert.equal(done.successor, next.id);
  assert.equal(next.start, "2028-02-29");
  assert.equal(next.due, "2028-03-01");
  assert.equal(next.steps[0].done, false);
  assert.equal(item.steps[0].done, true);
  assert.equal(toggle(next, next.start)[1].start, "2028-03-31");
});

test("after completion starts from the finish date, scheduled repeats from the start", () => {
  const item = task({ start: day, repeat: "weekly", interval: 2 });
  assert.equal(toggle(item, tomorrow)[1].start, "2028-02-14");
  assert.equal(toggle({ ...item, after: true }, tomorrow)[1].start, "2028-02-15");
  assert.equal(advance("2028-02-04", "weekdays", 1, 4), "2028-02-07");
  assert.equal(advance("2028-02-29", "yearly", 1, 29), "2029-02-28");
});

test("reopening and finishing again never produces a duplicate successor", () => {
  const item = task({ start: day, repeat: "daily" });
  const [done, next] = toggle(item, day);
  const [again] = toggle(done, day);
  assert.equal(toggle(again, day).length, 1);
  assert.equal(again.successor, next.id);
  const copy = duplicate(done);
  assert.notEqual(copy.id, item.id);
  assert.equal(copy.successor, "");
  assert.equal(copy.done, false);
});
