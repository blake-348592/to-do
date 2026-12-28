import {
  AbstractInputSuggest, ButtonComponent, DropdownComponent, Menu, Modal, Notice, Setting,
  TextAreaComponent, TextComponent, ToggleComponent
} from "obsidian";
import { tool } from "./controls.ts";
import type ToDoPlugin from "./main.ts";
import { addDays, frequencies, localDay } from "./dates.ts";
import type { Frequency } from "./dates.ts";
import { capture, draft, stepLines, validate } from "./tasks.ts";
import type { Lane, Task } from "./tasks.ts";
import { message } from "./notebook.ts";
import type { Entry } from "./notebook.ts";

function field(parent: HTMLElement, name: string) {
  return new Setting(parent).setName(name);
}

function text(parent: HTMLElement, name: string, value: string, placeholder: string) {
  const row = field(parent, name).setClass("td-field");
  const input = new TextComponent(row.controlEl).setValue(value).setPlaceholder(placeholder).inputEl;
  input.setAttr("aria-label", name);
  return input;
}

function area(parent: HTMLElement, name: string, value: string, placeholder: string, rows = 2) {
  const row = field(parent, name).setClass("td-field");
  const el = new TextAreaComponent(row.controlEl).setPlaceholder(placeholder).setValue(value).inputEl;
  el.rows = rows;
  el.setAttr("aria-label", name);
  return el;
}

function select(parent: HTMLElement, name: string, choices: Record<string, string>, value: string) {
  const el = new DropdownComponent(field(parent, name).controlEl).addOptions(choices).setValue(value);
  el.selectEl.setAttr("aria-label", name);
  return el;
}

function toggle(parent: HTMLElement, name: string, value: boolean) {
  const control = new ToggleComponent(field(parent, name).controlEl).setValue(value);
  control.toggleEl.setAttr("aria-label", name);
  return control;
}

function dateTime(parent: HTMLElement, name: string, day: string, time: string) {
  const row = field(parent, name).setClass("td-date");
  const date = row.controlEl.createEl("input", { type: "date", attr: { "aria-label": name } });
  const clock = row.controlEl.createEl("input", { type: "time", attr: { "aria-label": name + " time" } });
  date.value = day;
  clock.value = time;
  const pick = tool(row.nameEl, "Quick dates for " + name.toLowerCase(), "calendar-days", event => {
    const menu = new Menu();
    const today = localDay();
    const option = (label: string, value: string) => menu.addItem(item => item.setTitle(label)
      .setChecked(date.value === value).onClick(() => {
        date.value = value;
        if (!value) clock.value = "";
        date.dispatchEvent(new Event("change", { bubbles: true }));
      }));
    option("Today", today);
    option("Tomorrow", addDays(today, 1));
    option("In a week", addDays(today, 7));
    menu.addSeparator();
    option("Clear date and time", "");
    if (event.clientX || event.clientY) menu.showAtMouseEvent(event);
    else {
      const rect = pick.getBoundingClientRect();
      menu.showAtPosition({ x: rect.left, y: rect.bottom }, pick.doc);
    }
  });
  pick.setAttr("aria-haspopup", "menu");
  return [date, clock] as const;
}

class ProjectSuggest extends AbstractInputSuggest<string> {
  private names: string[];

  constructor(plugin: ToDoPlugin, input: HTMLInputElement) {
    super(plugin.app, input);
    this.names = [...new Set(plugin.store.entries.map(e => e.task.project).filter(Boolean))];
  }

  protected override getSuggestions(query: string) {
    const term = query.trim().toLowerCase();
    return this.names.filter(name => name !== query && name.toLowerCase().includes(term));
  }

  override renderSuggestion(name: string, el: HTMLElement) { el.setText(name); }

  override selectSuggestion(name: string) {
    this.setValue(name);
    this.close();
  }
}

abstract class FormModal extends Modal {
  protected plugin: ToDoPlugin;
  protected path: string;
  private footer?: HTMLElement;

  constructor(plugin: ToDoPlugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.path = plugin.store.path;
    this.modalEl.addClass("td-editor");
  }

  protected actions(form: HTMLFormElement, label: string, save: () => Promise<void>) {
    // Keep feedback and submit actions in reach while the form scrolls.
    form.id = "td-form-" + crypto.randomUUID();
    this.footer = this.modalEl.createDiv({ cls: "td-dialog-footer" });
    this.footer.createDiv({ cls: "td-location", text: "Planner note · " + this.path });
    const warning = this.footer.createDiv({ cls: "td-warning", attr: { role: "alert" } });
    const buttons = this.footer.createDiv({ cls: "modal-button-container" });
    const cancel = new ButtonComponent(buttons).setButtonText("Cancel").onClick(() => this.close());
    cancel.buttonEl.type = "button";
    const submit = new ButtonComponent(buttons).setButtonText(label).setCta();
    submit.buttonEl.type = "submit";
    submit.buttonEl.setAttr("form", form.id);
    let composing = false;
    form.addEventListener("compositionstart", () => { composing = true; });
    form.addEventListener("compositionend", () => { composing = false; });
    form.onsubmit = event => {
      event.preventDefault();
      if (composing || submit.buttonEl.disabled) return;
      submit.setDisabled(true);
      void save().then(() => this.close()).catch((error: unknown) => {
        warning.setText(message(error));
        submit.setDisabled(false);
      });
    };
    form.onkeydown = event => {
      if (!event.isComposing && (event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        form.requestSubmit();
      }
    };
  }

  override onClose() {
    this.footer?.remove();
    this.contentEl.empty();
  }
}

export class TaskEditor extends FormModal {
  private task: Task;
  private entry: Entry | null;
  private suggestions?: ProjectSuggest;

  constructor(plugin: ToDoPlugin, task: Task, entry: Entry | null = null) {
    super(plugin);
    this.task = task;
    this.entry = entry;
  }

  override onClose() {
    this.suggestions?.close();
    super.onClose();
  }

  override onOpen() {
    const t = this.task;
    this.setTitle(this.entry ? "Edit task" : "New task");
    const form = this.contentEl.createEl("form", { cls: "td-form" });
    const title = text(form, "Task", t.title, "Title and #tags");
    title.required = true;
    title.addClass("td-task-name");
    const lane = select(form, "List", { inbox: "Inbox", anytime: "Anytime", someday: "Someday",
      date: "Scheduled" }, t.start ? "date" : t.lane);
    const [start, time] = dateTime(form, "Start", t.start, t.time);
    const evening = toggle(form, "Evening", t.evening);
    const [due, dueTime] = dateTime(form, "Deadline", t.due, t.dueTime);
    const repeat = select(form, "Repeat", frequencies, t.repeat);
    const options = form.createDiv({ cls: "td-repeat" });
    const interval = field(options, "Interval").controlEl.createEl("input", {
      type: "number", attr: { min: "1", max: "999", "aria-label": "Interval" }
    });
    interval.value = String(t.interval);
    const after = toggle(options, "Count from completion", t.after);
    const schedule = () => {
      if (!start.value) start.value = localDay();
      lane.setValue("date");
    };
    const updateRepeat = () => {
      options.hidden = repeat.getValue() === "none";
      interval.disabled = options.hidden;
      after.setDisabled(options.hidden);
      if (!options.hidden) schedule();
    };
    repeat.onChange(updateRepeat);
    updateRepeat();
    const updateLane = () => {
      if (lane.getValue() === "date") schedule();
      else {
        start.value = time.value = "";
        evening.setValue(false);
        repeat.setValue("none");
        updateRepeat();
      }
    };
    lane.onChange(updateLane);
    start.onchange = () => {
      if (start.value) schedule();
      else if (lane.getValue() === "date") {
        lane.setValue("anytime");
        updateLane();
      }
    };
    evening.onChange(checked => { if (checked) schedule(); });
    time.onchange = () => { if (time.value) schedule(); };
    due.onchange = () => { if (!due.value) dueTime.value = ""; };

    const project = text(form, "Project", t.project, "Area / Project");
    this.suggestions = new ProjectSuggest(this.plugin, project);
    const heading = text(form, "Heading", t.heading, "Section in project");
    const notes = area(form, "Notes", t.notes, "Details or [[note links]]");
    const steps = area(form, "Checklist", t.steps.map(step => (step.done ? "- [x] " : "- [ ] ") + step.title).join("\n"),
      "One step per line, or paste Markdown checkboxes");

    this.actions(form, this.entry ? "Save" : "Add task", async () => {
      const name = project.value.trim();
      const list = lane.getValue();
      const fromCompletion = !options.hidden && after.getValue();
      const task: Task = {
        ...t, title: title.value.trim(), notes: notes.value.trim(), steps: stepLines(steps.value),
        project: name, heading: heading.value.trim(),
        lane: list === "date" || (list === "inbox" && name) ? "anytime" : list as Lane,
        start: start.value, time: time.value, evening: evening.getValue(),
        due: due.value, dueTime: dueTime.value, repeat: repeat.getValue() as Frequency,
        after: fromCompletion, interval: options.hidden ? 1 : Number(interval.value),
        anchor: start.value !== t.start || repeat.getValue() !== t.repeat || fromCompletion !== t.after ? 0 : t.anchor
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
    const form = this.contentEl.createEl("form", { cls: "td-form td-batch" });
    const input = area(form, "One task per line", "",
      "Review sketches tomorrow #studio\nBook the meeting room due next Friday", 9);
    input.required = true;
    const dates = toggle(form, "Recognize start dates and deadlines", this.plugin.settings.parseDates);
    this.actions(form, "Add tasks", async () => {
      const today = localDay();
      const rows = input.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      if (!rows.length) throw new Error("Enter at least one task.");
      const tasks = rows.map((line, i) => {
        try {
          return capture(line.replace(/^[-*] (?:\[ \] )?/, ""), draft("inbox", today), today, dates.getValue());
        } catch (error) {
          throw new Error("Task " + String(i + 1) + ". " + message(error));
        }
      });
      await this.plugin.store.write(null, tasks, this.path);
      new Notice("Added " + String(tasks.length) + " tasks.");
    });
    input.focus();
  }
}
