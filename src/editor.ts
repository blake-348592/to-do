import { Modal, Notice } from "obsidian";
import type ToDoPlugin from "./main.ts";
import { frequencies, localDay } from "./dates.ts";
import type { Frequency } from "./dates.ts";
import { capture, draft, stepLines, validate } from "./tasks.ts";
import type { Lane, Task } from "./tasks.ts";
import { message } from "./notebook.ts";
import type { Entry } from "./notebook.ts";

function label(parent: HTMLElement, name: string) {
  const field = parent.createEl("label", { cls: "td-field" });
  field.createSpan({ text: name });
  return field;
}

function input(parent: HTMLElement, name: string, value: string, type = "text") {
  const el = label(parent, name).createEl("input", { type });
  el.value = value;
  return el;
}

function select(parent: HTMLElement, name: string, choices: Record<string, string>, value: string) {
  const el = label(parent, name).createEl("select", { cls: "dropdown" });
  for (const [key, text] of Object.entries(choices)) el.createEl("option", { value: key, text });
  el.value = value;
  return el;
}

function check(parent: HTMLElement, name: string, value: boolean) {
  const field = parent.createEl("label", { cls: "td-toggle" });
  const el = field.createEl("input", { type: "checkbox" });
  el.checked = value;
  field.createSpan({ text: name });
  return el;
}

abstract class FormModal extends Modal {
  protected plugin: ToDoPlugin;
  protected path: string;

  constructor(plugin: ToDoPlugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.path = plugin.store.path;
    this.modalEl.addClass("td-modal");
  }

  protected actions(form: HTMLFormElement, text: string, save: () => Promise<void>) {
    const warning = form.createDiv({ cls: "td-warning", attr: { role: "alert" } });
    const buttons = form.createDiv({ cls: "td-actions" });
    buttons.createEl("button", { text: "Cancel", attr: { type: "button" } }).onclick = () => this.close();
    const submit = buttons.createEl("button", { text, cls: "mod-cta", attr: { type: "submit" } });
    form.onsubmit = event => {
      event.preventDefault();
      if (submit.disabled) return;
      submit.disabled = true;
      void save().then(() => this.close()).catch((error: unknown) => {
        warning.setText(message(error));
        submit.disabled = false;
      });
    };
    form.onkeydown = event => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        form.requestSubmit();
      }
    };
  }

  override onClose() { this.contentEl.empty(); }
}

export class TaskEditor extends FormModal {
  private task: Task;
  private entry: Entry | null;

  constructor(plugin: ToDoPlugin, task: Task, entry: Entry | null = null) {
    super(plugin);
    this.task = task;
    this.entry = entry;
  }

  override onOpen() {
    const t = this.task;
    this.setTitle(this.entry ? "Edit task" : "New task");
    const form = this.contentEl.createEl("form", { cls: "td-form" });
    const title = input(form, "Task", t.title);
    title.required = true;
    title.placeholder = "Title and #tags";
    const plan = form.createDiv({ cls: "td-grid" });
    const lane = select(plan, "List", { inbox: "Inbox", anytime: "Anytime", someday: "Someday",
      date: "Scheduled" }, t.start ? "date" : t.lane);
    const evening = check(plan, "Evening", t.evening);
    const start = input(plan, "Start", t.start, "date");
    const time = input(plan, "Start time", t.time, "time");
    const due = input(plan, "Deadline", t.due, "date");
    const dueTime = input(plan, "Deadline time", t.dueTime, "time");
    const repeat = select(plan, "Repeat", frequencies, t.repeat);
    const interval = input(plan, "Interval", String(t.interval), "number");
    interval.min = "1";
    interval.max = "999";
    const after = check(plan, "Count from completion", t.after);

    const schedule = () => {
      if (!start.value) start.value = localDay();
      lane.value = "date";
    };
    const updateRepeat = () => {
      interval.disabled = after.disabled = repeat.value === "none";
      interval.parentElement?.toggleClass("td-hidden", interval.disabled);
      after.parentElement?.toggleClass("td-hidden", after.disabled);
      if (!interval.disabled) schedule();
    };
    repeat.onchange = updateRepeat;
    updateRepeat();
    const updateLane = () => {
      if (lane.value === "date") schedule();
      else {
        start.value = time.value = "";
        evening.checked = false;
        repeat.value = "none";
        updateRepeat();
      }
    };
    lane.onchange = updateLane;
    start.onchange = () => {
      if (start.value) schedule();
      else if (lane.value === "date") {
        lane.value = "anytime";
        updateLane();
      }
    };
    evening.onchange = () => { if (evening.checked) schedule(); };
    time.onchange = () => { if (time.value) schedule(); };
    due.onchange = () => { if (!due.value) dueTime.value = ""; };

    const filing = form.createDiv({ cls: "td-grid" });
    const project = input(filing, "Project", t.project);
    project.placeholder = "Area / Project";
    const suggestions = form.createEl("datalist");
    suggestions.id = "td-project-" + crypto.randomUUID();
    project.setAttr("list", suggestions.id);
    const projects = new Set(this.plugin.store.entries.map(e => e.task.project).filter(Boolean));
    for (const value of projects) suggestions.createEl("option", { value });
    const heading = input(filing, "Heading", t.heading);
    heading.placeholder = "Section in project";
    const notes = label(form, "Notes").createEl("textarea", { attr: { rows: 2 } });
    notes.value = t.notes;
    notes.placeholder = "Details or [[note links]]";
    const steps = label(form, "Checklist").createEl("textarea", { attr: { rows: 2 } });
    steps.placeholder = "One step per line, or paste Markdown checkboxes";
    steps.value = t.steps.map(step => (step.done ? "- [x] " : "- [ ] ") + step.title).join("\n");

    this.actions(form, this.entry ? "Save" : "Add task", async () => {
      const name = project.value.trim();
      const list = lane.value === "date" || (lane.value === "inbox" && name) ? "anytime" : lane.value as Lane;
      const task: Task = {
        ...t, title: title.value.trim(), notes: notes.value.trim(), steps: stepLines(steps.value),
        project: name, heading: heading.value.trim(), lane: list,
        start: start.value, time: time.value, evening: evening.checked,
        due: due.value, dueTime: dueTime.value, repeat: repeat.value as Frequency,
        after: !after.disabled && after.checked, interval: interval.disabled ? 1 : Number(interval.value),
        anchor: start.value !== t.start || repeat.value !== t.repeat || after.checked !== t.after ? 0 : t.anchor
      };
      validate(task);
      await this.plugin.store.write(this.entry, [task], this.path);
      if (!this.entry) new Notice("Task added.");
    });
    title.focus();
  }
}

export class BatchEditor extends FormModal {
  override onOpen() {
    this.setTitle("Add multiple tasks");
    const form = this.contentEl.createEl("form", { cls: "td-form" });
    const area = label(form, "One task per line").createEl("textarea", { attr: { rows: 9 } });
    area.required = true;
    area.placeholder = "Review sketches tomorrow #studio\nBook the meeting room due next Friday";
    const dates = check(form, "Recognize start dates and deadlines", this.plugin.settings.parseDates);
    this.actions(form, "Add tasks", async () => {
      const today = localDay();
      const rows = area.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      if (!rows.length) throw new Error("Enter at least one task.");
      const tasks = rows.map((line, i) => {
        try {
          return capture(line.replace(/^[-*] (?:\[ \] )?/, ""), draft("inbox", today), today, dates.checked);
        } catch (error) {
          throw new Error("Task " + String(i + 1) + ". " + message(error));
        }
      });
      await this.plugin.store.write(null, tasks, this.path);
      new Notice("Added " + String(tasks.length) + " tasks.");
    });
    area.focus();
  }
}
