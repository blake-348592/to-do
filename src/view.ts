import { ItemView, Menu, Notice, setIcon, setTooltip } from "obsidian";
import type { WorkspaceLeaf } from "obsidian";
import { agenda } from "./agenda.ts";
import { addDays, displayDate, localDay } from "./dates.ts";
import { BatchEditor, TaskEditor } from "./editor.ts";
import type ToDoPlugin from "./main.ts";
import { message } from "./notebook.ts";
import type { Entry } from "./notebook.ts";
import { belongs, capture, draft, duplicate, lists, tags, toggle } from "./tasks.ts";
import type { List, Task } from "./tasks.ts";

export const VIEW_TYPE = "to-do-planner";
const icons: Record<List, string> = {
  inbox: "inbox", today: "star", upcoming: "calendar-days", anytime: "layers", someday: "archive",
  logbook: "history", trash: "trash-2", tomorrow: "sunrise", deadlines: "flag", repeating: "repeat", all: "list"
};

function icon(parent: HTMLElement, name: string) {
  const el = parent.createSpan({ cls: "td-icon", attr: { "aria-hidden": "true" } });
  setIcon(el, name);
  return el;
}

function button(parent: HTMLElement, name: string, symbol: string, onClick: (event: MouseEvent) => void, cls = "") {
  const el = parent.createEl("button", { cls: "td-button " + cls, attr: { type: "button", "aria-label": name } });
  if (symbol) icon(el, symbol);
  el.onclick = onClick;
  return el;
}

function tool(parent: HTMLElement, name: string, symbol: string, onClick: (event: MouseEvent) => void) {
  const el = button(parent, name, symbol, onClick, "td-tool");
  setTooltip(el, name);
  return el;
}

function action(menu: Menu, name: string, symbol: string, run: () => void) {
  menu.addItem(item => item.setTitle(name).setIcon(symbol).onClick(run));
}

export class PlannerView extends ItemView {
  private plugin: ToDoPlugin;
  private list: List;
  private project = "";
  private expanded = new Set<string>();
  private root!: HTMLElement;
  private rail!: HTMLElement;
  private title!: HTMLElement;
  private path!: HTMLElement;
  private subtitle!: HTMLElement;
  private rows!: HTMLElement;
  private filter!: HTMLInputElement;
  private prompt!: HTMLInputElement;
  private preview!: HTMLButtonElement;
  private undo!: HTMLButtonElement;
  private redo!: HTMLButtonElement;
  private literal = false;

  constructor(leaf: WorkspaceLeaf, plugin: ToDoPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.list = plugin.settings.openList as List;
    this.icon = "list-checks";
  }

  override getViewType() { return VIEW_TYPE; }
  override getDisplayText() { return "To Do"; }

  override onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("td-host");
    this.root = this.contentEl.createDiv({ cls: "td-root" });
    this.rail = this.root.createEl("nav", { cls: "td-rail", attr: { "aria-label": "Task lists" } });
    const pane = this.root.createDiv({ cls: "td-pane" });
    const bar = pane.createDiv({ cls: "td-toolbar" });
    tool(bar, "Choose list", "panel-left", event => this.listMenu(event)).addClass("td-compact");
    this.path = bar.createSpan({ cls: "td-path" });
    const search = bar.createEl("label", { cls: "td-search" });
    icon(search, "search");
    this.filter = search.createEl("input", { type: "search", placeholder: "Filter", attr: { "aria-label": "Filter this list" } });
    this.filter.oninput = () => this.renderTasks();
    this.undo = tool(bar, "Undo", "undo-2", () => this.run(() => this.plugin.store.undo()));
    this.redo = tool(bar, "Redo", "redo-2", () => this.run(() => this.plugin.store.undo(true)));
    tool(bar, "Planner actions", "more-horizontal", event => this.plannerMenu(event));
    const header = pane.createDiv({ cls: "td-header" });
    const heading = header.createDiv();
    this.title = heading.createEl("h2");
    this.subtitle = heading.createDiv({ cls: "td-subtitle" });
    tool(header, "New task", "plus", () => this.edit(this.base())).addClass("td-new");
    this.rows = pane.createDiv({ cls: "td-rows" });
    this.buildCapture(pane);
    this.refresh();
    return this.plugin.store.refresh();
  }

  override onClose(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.removeClass("td-host");
    return Promise.resolve();
  }

  navigate(list: List, project = "") {
    this.list = list;
    this.project = project;
    if (!this.root) return;
    this.filter.value = "";
    this.rows.scrollTop = 0;
    this.refresh();
  }

  private base() {
    return draft(this.list, localDay(), this.project);
  }

  private edit(task: Task, entry: Entry | null = null) {
    new TaskEditor(this.plugin, task, entry).open();
  }

  private run(work: () => Promise<void>) {
    void this.perform(work);
  }

  private async perform(work: () => Promise<void>) {
    try { await work(); }
    catch (error) {
      new Notice(message(error));
      this.refresh();
    }
  }

  private buildCapture(pane: HTMLElement) {
    const footer = pane.createDiv({ cls: "td-footer" });
    this.preview = button(footer, "Toggle date recognition", "", () => {
      this.literal = !this.literal;
      this.updatePreview();
      this.prompt.focus();
    }, "td-preview");
    const form = footer.createEl("form", { cls: "td-capture" });
    icon(form, "chevron-right");
    this.prompt = form.createEl("input", { type: "text", placeholder: "Add a task…",
      attr: { "aria-label": "Quick entry", autocomplete: "off" } });
    this.prompt.oninput = () => {
      if (!this.prompt.value) this.literal = false;
      this.updatePreview();
    };
    this.prompt.onkeydown = event => {
      if (event.key === "Escape") {
        this.prompt.value = "";
        this.literal = false;
        this.updatePreview();
      }
    };
    const submit = tool(form, "Add task", "corner-down-left", () => this.prompt.focus());
    submit.type = "submit";
    form.onsubmit = event => {
      event.preventDefault();
      if (!this.prompt.value.trim() || submit.disabled) return;
      this.run(async () => {
        const task = this.captureTask();
        const value = this.prompt.value;
        submit.disabled = true;
        try {
          await this.plugin.store.write(null, [task]);
          if (value === this.prompt.value) {
            this.prompt.value = "";
            this.literal = false;
            this.updatePreview();
          }
          if (!belongs(task, this.list, localDay()) || this.filter.value) new Notice("Task added.");
          this.prompt.focus();
        } finally { submit.disabled = false; }
      });
    };
  }

  private captureTask() {
    return capture(this.prompt.value, this.base(), localDay(), this.plugin.settings.parseDates && !this.literal);
  }

  private updatePreview() {
    this.preview.empty();
    if (!this.prompt.value.trim() || !this.plugin.settings.parseDates) return;
    if (this.literal) { this.preview.setText("Keep wording · recognize dates"); return; }
    try {
      const task = this.captureTask();
      if (task.title === this.prompt.value.trim()) return;
      const bits = [];
      if (task.start) bits.push(("Start " + task.start + " " + task.time).trim());
      if (task.evening) bits.push("Evening");
      if (task.due) bits.push(("Due " + task.due + " " + task.dueTime).trim());
      this.preview.setText([...bits, "Keep wording"].join(" · "));
    } catch (error) { this.preview.setText(message(error) + " Keep wording"); }
  }

  private projects(): Map<string, number> {
    const result = new Map<string, number>();
    for (const { task } of this.plugin.store.entries) {
      if (!task.project || task.done || task.trash) continue;
      result.set(task.project, (result.get(task.project) ?? 0) + 1);
    }
    return result;
  }

  private renderNav() {
    this.rail.empty();
    const brand = this.rail.createDiv({ cls: "td-brand" });
    icon(brand, "list-checks");
    brand.createSpan({ text: "To Do" });
    const entries = this.plugin.store.entries;
    const today = localDay();
    const link = (name: string, symbol: string, active: boolean, count: number, onClick: () => void) => {
      const el = button(this.rail, name, symbol, onClick, "td-link");
      if (active) el.setAttr("aria-current", "page");
      const label = el.createSpan({ cls: "td-link-name" });
      if (symbol === "folder" && name.includes(" / ")) {
        const boundary = name.lastIndexOf(" / ");
        label.createSpan({ text: name.slice(0, boundary), cls: "td-area" });
        label.createSpan({ text: name.slice(boundary + 3) });
      } else label.setText(name);
      if (symbol === "folder") setTooltip(el, name);
      if (count) el.createSpan({ cls: "td-count", text: String(count) });
    };
    for (const list of Object.keys(lists) as List[]) {
      if (list === "tomorrow") this.rail.createDiv({ cls: "td-label", text: "Planning" });
      const count = entries.reduce((n, e) => n + Number(belongs(e.task, list, today)), 0);
      link(lists[list], icons[list], this.list === list && !this.project, count, () => this.navigate(list));
    }
    const projects = this.rail.createDiv({ cls: "td-label", text: "Projects" });
    tool(projects, "Add a task to a new project", "plus", () => this.edit(draft("anytime", today)));
    const names = this.projects();
    for (const [project, count] of names) {
      link(project, "folder", project === this.project, count, () => this.navigate("all", project));
    }
    if (!names.size) this.rail.createDiv({ cls: "td-hint", text: "Set a project when editing a task." });
  }

  private listMenu(event: MouseEvent) {
    const menu = new Menu();
    for (const list of Object.keys(lists) as List[]) {
      action(menu, lists[list], icons[list], () => this.navigate(list));
    }
    if (this.projects().size) menu.addSeparator();
    for (const project of this.projects().keys()) action(menu, project, "folder", () => this.navigate("all", project));
    menu.showAtMouseEvent(event);
  }

  private plannerMenu(event: MouseEvent) {
    const menu = new Menu();
    action(menu, "Add multiple tasks", "list-plus", () => new BatchEditor(this.plugin).open());
    action(menu, "Open planner note", "file-text", () => this.run(() => this.plugin.store.openNote()));
    action(menu, "Refresh", "refresh-cw", () => this.run(() => this.plugin.store.refresh()));
    menu.showAtMouseEvent(event);
  }

  refresh() {
    if (!this.root || !this.root.parentElement) return;
    this.root.dataset.accent = this.plugin.settings.accent;
    this.renderNav();
    this.undo.disabled = !this.plugin.store.history.canUndo;
    this.redo.disabled = !this.plugin.store.history.canRedo;
    this.title.setText(this.project || lists[this.list]);
    this.path.setText(this.project ? "~/projects" : "~/plan/" + this.list);
    this.renderTasks();
    this.updatePreview();
  }

  private renderTasks() {
    const { entries, error } = this.plugin.store;
    const today = localDay();
    const query = this.filter.value;
    const sections = agenda(entries, this.list, today, query, this.plugin.settings.groupToday, this.project);
    const n = sections.reduce((total, section) => total + section.rows.length, 0);
    const day = this.list === "tomorrow" ? addDays(today, 1) : today;
    const prefix = ["today", "tomorrow"].includes(this.list) ? displayDate(day, today, true) + " · " : "";
    this.subtitle.setText(prefix + String(n) + (n === 1 ? " task" : " tasks"));
    const scroll = this.rows.scrollTop;
    this.rows.empty();
    if (error) {
      this.rows.createDiv({ cls: "td-warning", text: error });
      return;
    }
    if (sections.length === 0) {
      const empty = this.rows.createDiv({ cls: "td-empty" });
      icon(empty, query ? "search" : icons[this.list]);
      const welcome = !entries.length && !query;
      empty.createDiv({ text: welcome ? "Plan your first task" : query ? "No matching tasks" : "Nothing here yet" });
      if (welcome) {
        empty.createSpan({ text: "Try a start date, a deadline and a tag." });
        const sample = "Plan the garden today due in 3 days #home";
        button(empty, "Try example", "corner-left-down", () => {
          this.prompt.value = sample;
          this.literal = false;
          this.updatePreview();
          this.prompt.focus();
        }, "td-example").createSpan({ text: sample });
      }
    }
    for (const section of sections) {
      const block = this.rows.createDiv({ cls: "td-section" });
      if (section.label) {
        const label = block.createDiv({ cls: "td-label", text: section.label });
        const date = section.day;
        if (date) tool(label, "Add task for " + section.label, "plus", () => this.edit({ ...this.base(), start: date }));
      }
      for (const entry of section.rows) this.renderRow(block, entry, today);
    }
    this.rows.scrollTop = scroll;
  }

  private renderRow(parent: HTMLElement, entry: Entry, today: string) {
    const t = entry.task;
    const key = t.id || entry.raw;
    const row = parent.createDiv({ cls: "td-row" });
    const main = row.createDiv({ cls: "td-line" });
    if (t.done) row.addClass("td-done");
    const update = (task: Task) => this.plugin.store.write(entry, [task]);
    if (t.trash) {
      tool(main, "Restore " + t.title, "rotate-ccw", () => this.run(() => update({ ...t, trash: false })));
    } else {
      const check = main.createEl("input", { type: "checkbox", attr: { "aria-label": (t.done ? "Reopen " : "Complete ") + t.title } });
      check.checked = t.done;
      check.onchange = () => this.run(() => this.plugin.store.write(entry, toggle(t, localDay())));
    }

    const body = main.createDiv({ cls: "td-body" });
    const title = button(body, "Edit " + t.title, "", () => this.edit(t, entry), "td-title");
    title.setAttr("dir", "auto");
    const labels = tags(t.title);
    title.setText(t.title.split(/\s+/).filter(word => !labels.includes(word)).join(" ") || t.title);
    const meta = body.createDiv({ cls: "td-meta" });
    const detail = (symbol: string, text: string) => {
      const el = meta.createSpan({ cls: "td-detail" });
      icon(el, symbol);
      el.createSpan({ text });
      return el;
    };
    if (t.project && !this.project) {
      button(meta, "Open " + t.project, "folder", () => this.navigate("all", t.project))
        .createSpan({ text: t.project + (t.heading ? " / " + t.heading : "") });
    }
    if (t.start && (t.start !== today || this.list !== "today" || t.time)) {
      detail(t.evening ? "moon" : "calendar", [t.start === today ? "Today" : displayDate(t.start, today), t.time].filter(Boolean).join(" "));
    }
    if (t.due) {
      const due = detail("flag", "Due " + (t.due === today ? "today" : displayDate(t.due, today)) + (t.dueTime ? " " + t.dueTime : ""));
      if (!t.done && t.due < today) due.addClass("td-late");
      else if (t.due === today) due.addClass("td-due");
    }
    if (t.repeat !== "none" && !t.successor) detail("repeat", t.repeat);
    for (const tag of labels) {
      button(meta, "Filter by " + tag, "", () => {
        const terms = this.filter.value.trim().split(/\s+/).filter(Boolean);
        this.filter.value = terms.includes(tag) ? terms.filter(term => term !== tag).join(" ") : [...terms, tag].join(" ");
        this.renderTasks();
      }, "td-tag").setText(tag);
    }
    if (t.steps.length || t.notes) {
      const open = this.expanded.has(key);
      const expand = button(meta, (open ? "Hide" : "Show") + " details for " + t.title, open ? "chevron-up" : "chevron-down", () => {
        if (open) this.expanded.delete(key);
        else this.expanded.add(key);
        this.renderTasks();
      }, "td-expand");
      expand.setAttr("aria-expanded", String(open));
      expand.createSpan({ text: t.steps.length ? String(t.steps.filter(s => s.done).length) + "/" + String(t.steps.length) : "Notes" });
      if (open) {
        const details = body.createDiv({ cls: "td-details" });
        if (t.notes) this.renderNotes(details, t.notes);
        t.steps.forEach((step, index) => {
          const field = details.createEl("label", { cls: "td-toggle" });
          const check = field.createEl("input", { type: "checkbox" });
          check.checked = step.done;
          check.onchange = () => this.run(() => update({ ...t,
            steps: t.steps.map((s, i) => i === index ? { ...s, done: check.checked } : s) }));
          field.createSpan({ text: step.title });
        });
      }
    }
    tool(main, "Actions for " + t.title, "more-horizontal", event => this.rowMenu(event, entry));
    row.oncontextmenu = event => {
      event.preventDefault();
      this.rowMenu(event, entry);
    };
  }

  private renderNotes(parent: HTMLElement, notes: string) {
    const el = parent.createDiv({ cls: "td-notes", attr: { dir: "auto" } });
    let offset = 0;
    for (const link of notes.matchAll(/\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g)) {
      const target = link[1]!;
      el.appendText(notes.slice(offset, link.index));
      const open = button(el, "Open " + target, "", () => {
        this.run(() => this.app.workspace.openLinkText(target, this.plugin.store.path, "tab"));
      }, "td-note-link");
      open.setText(link[2] ?? target);
      offset = link.index + link[0].length;
    }
    el.appendText(notes.slice(offset));
  }

  private rowMenu(event: MouseEvent, entry: Entry) {
    const t = entry.task;
    const menu = new Menu();
    const update = (patch: Partial<Task>) => this.run(() => this.plugin.store.write(entry, [{ ...t, ...patch }]));
    action(menu, "Edit task", "pencil", () => this.edit(t, entry));
    action(menu, "Show in note", "file-text", () => this.run(() => this.plugin.store.openNote(entry.from)));
    action(menu, "Duplicate", "copy", () => this.run(() => this.plugin.store.write(null, [duplicate(t)])));
    if (!t.trash && !t.done) {
      menu.addSeparator();
      action(menu, "Today", "star", () => update({ start: localDay(), evening: false, anchor: 0 }));
      action(menu, "This evening", "moon", () => update({ start: localDay(), evening: true, anchor: 0 }));
      action(menu, "Tomorrow", "sunrise", () => update({ start: addDays(localDay(), 1), evening: false, anchor: 0 }));
      if (t.repeat === "none") {
        action(menu, "Anytime", "layers", () => update({ start: "", time: "", evening: false, lane: "anytime" }));
        action(menu, "Someday", "archive", () => update({ start: "", time: "", evening: false, lane: "someday" }));
      }
    }
    menu.addSeparator();
    action(menu, t.trash ? "Restore" : "Move to trash", t.trash ? "rotate-ccw" : "trash-2", () => update({ trash: !t.trash }));
    menu.showAtMouseEvent(event);
  }
}
