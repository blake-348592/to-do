import { ButtonComponent, ItemView, Menu, Notice, SearchComponent, TextComponent, setTooltip } from "obsidian";
import type { ViewStateResult, WorkspaceLeaf } from "obsidian";
import { QuickDrafts } from "./quick-entry.ts";
import { arrange, pageSize, rowWindow } from "./window.ts";
import type { Direction } from "./window.ts";
import { agenda } from "./agenda.ts";
import type { Section } from "./agenda.ts";
import { button, disclose, icon, tool } from "./controls.ts";
import { addDays, displayDate, frequencies, localDay } from "./dates.ts";
import { BatchEditor, TaskEditor } from "./editor.ts";
import { ListPicker } from "./lists.ts";
import type ToDoPlugin from "./main.ts";
import { destination, disclosures, icons, same } from "./navigation.ts";
import type { Destination } from "./navigation.ts";
import { peers } from "./moves.ts";
import type { Move } from "./moves.ts";
import { entryKey } from "./sources.ts";
import { message } from "./notebook.ts";
import type { Entry } from "./notebook.ts";
import { belongs, capture, draft, duplicate, lists, tags, toggle } from "./tasks.ts";
import type { Task } from "./tasks.ts";

export const VIEW_TYPE = "to-do-planner";

function action(menu: Menu, name: string, symbol: string, run: () => void, disabled = false) {
  menu.addItem(item => item.setTitle(name).setIcon(symbol).setDisabled(disabled).onClick(run));
}

interface TitleEdit {
  entry: Entry;
  path: string;
  text: string;
  warning: string;
  pending: boolean;
}

export class PlannerView extends ItemView {
  private plugin: ToDoPlugin;
  target: Destination;
  private edits = new Map<string, TitleEdit>();
  private drafts = new Set<TitleEdit>();
  private expanded = new Set<string>();
  private folded = new Set<string>();
  private filteredFolds = new Set<string>();
  private filterTimer?: number;
  private searchText?: WeakMap<Task, string>;
  private windowRange = { first: 0, end: pageSize };
  private title!: HTMLButtonElement;
  private subtitle!: HTMLElement;
  private location!: HTMLElement;
  private destinationMenu!: HTMLButtonElement;
  private mobileUndo!: HTMLButtonElement;
  private mobileRedo!: HTMLButtonElement;
  private jump!: HTMLButtonElement;
  private submit!: ButtonComponent;
  private quick = new QuickDrafts();
  private displayedDaily = "";
  private welcome!: HTMLElement;
  private scroll!: HTMLElement;
  private rows!: HTMLElement;
  private filter!: SearchComponent;
  private searchBar!: HTMLElement;
  private searchButton!: HTMLButtonElement;
  private prompt!: HTMLInputElement;
  private preview!: HTMLButtonElement;
  private undo!: HTMLButtonElement;
  private redo!: HTMLButtonElement;
  private observer?: IntersectionObserver;
  private sizeObserver?: ResizeObserver;

  constructor(leaf: WorkspaceLeaf, plugin: ToDoPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.target = destination(null, plugin.settings.openList);
    this.icon = "list-checks";
    this.navigation = true;
    this.addAction("list-tree", "Show task lists", () => this.plugin.showLists());
    this.addAction("file-text", "Open planner note", () => this.run(() => this.plugin.store.openNote()));
  }

  override getViewType() { return VIEW_TYPE; }
  override getDisplayText() { return "To Do"; }
  override getState() {
    return { ...this.target, folded: [...this.folded].slice(-256), expanded: [...this.expanded].slice(-256) };
  }

  override async setState(state: unknown, result: ViewStateResult) {
    const next = destination(state, this.plugin.settings.openList);
    const changed = !same(this.target, next);
    this.target = next;
    if (changed && this.prompt) this.prompt.value = this.quick.for(next).text;
    this.folded = disclosures(state, "folded") ?? this.folded;
    this.expanded = disclosures(state, "expanded") ?? this.expanded;
    await super.setState(state, result);
    if (changed && this.rows) {
      result.history = true;
      this.resetList();
    } else if (this.rows) this.refresh();
    this.plugin.select(next);
  }

  async navigate(target: Destination) {
    if (same(this.target, target)) {
      this.resetList();
      return;
    }
    const { list, project } = target;
    await this.leaf.setViewState({ type: VIEW_TYPE, active: true, state: { list, project } });
  }

  private resetList() {
    this.closeFilter();
    this.refresh();
  }

  override onPaneMenu(menu: Menu, source: string) {
    action(menu, "Switch list", "list-checks", () => this.pickList());
    action(menu, "Show task lists", "list-tree", () => this.plugin.showLists());
    action(menu, "Filter current list", "search", () => this.showFilter());
    action(menu, "Add multiple tasks", "list-plus", () => new BatchEditor(this.plugin).open());
    action(menu, "Open today's daily note", "calendar-days", () => this.run(() => this.plugin.store.openDaily()));
    action(menu, "Open planner note", "file-text", () => this.run(() => this.plugin.store.openNote()));
    action(menu, "Refresh", "refresh-cw", () => this.reload());
    menu.addSeparator();
    action(menu, "Undo", "undo-2", () => this.changeHistory(), !this.plugin.store.history.canUndo);
    action(menu, "Redo", "redo-2", () => this.changeHistory(true), !this.plugin.store.history.canRedo);
    super.onPaneMenu(menu, source);
  }

  override onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("td-host");
    this.scroll = this.contentEl.createDiv({ cls: "td-scroll" });
    const page = this.scroll.createDiv({ cls: "td-page" });
    const header = page.createEl("header", { cls: "td-header" });
    const heading = header.createDiv({ cls: "td-heading" });
    const h1 = heading.createEl("h1");
    this.title = button(h1, "Switch list", "td-plain td-switch", () => this.pickList());
    this.title.setAttr("aria-haspopup", "dialog");
    setTooltip(this.title, "Switch list");
    this.subtitle = heading.createDiv({ cls: "td-subtitle", attr: { role: "status" } });
    const tools = header.createDiv({ cls: "td-tools" });
    this.undo = tool(tools, "Undo", "undo-2", () => this.changeHistory());
    this.redo = tool(tools, "Redo", "redo-2", () => this.changeHistory(true));
    this.undo.addClass("td-history");
    this.redo.addClass("td-history");
    this.searchButton = tool(tools, "Filter tasks", "search", () => {
      if (this.searchBar.hidden) this.showFilter();
      else this.dismissFilter();
    });
    const add = new ButtonComponent(tools).setClass("td-new")
      .onClick(() => this.edit(this.base()));
    add.buttonEl.setAttr("aria-label", "New task");
    add.buttonEl.createSpan({ cls: "td-label", text: "New task" });
    icon(add.buttonEl, "plus");
    setTooltip(add.buttonEl, "New task");
    this.searchBar = page.createDiv({ cls: "td-search" });
    this.filter = new SearchComponent(this.searchBar).setPlaceholder("Filter tasks or #tags")
      .onChange(() => {
        this.resetRange();
        if (this.plugin.store.entries.length < 500) this.renderTasks();
        else this.filterTimer = window.setTimeout(() => this.renderTasks(), 90);
      });
    this.filter.inputEl.setAttrs({ "aria-label": "Filter this list", enterkeyhint: "search" });
    new ButtonComponent(this.searchBar).setButtonText("Done").onClick(() => this.dismissFilter());
    this.filter.inputEl.onkeydown = event => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        this.renderTasks();
        this.rows.querySelector<HTMLElement>(".td-title, .td-empty button")?.focus();
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      this.dismissFilter();
    };
    this.closeFilter();
    this.welcome = page.createDiv({ cls: "td-welcome" });
    this.rows = page.createDiv({ cls: "td-rows" });
    this.buildCapture();
    const list = this.scroll;
    this.sizeObserver = new ResizeObserver(([entry]) => {
      if (!entry?.contentRect.height || !this.contentEl.isConnected) return;
      const short = entry.contentRect.height < 270;
      const pane = short ? this.contentEl : list;
      if (this.scroll === pane) return;
      const active = this.contentEl.querySelector<HTMLElement>(":focus");
      this.scroll = pane;
      this.contentEl.toggleClass("td-short", short);
      // Keep the quick-entry field mounted when the keyboard changes the
      // available height. Only the list moves below the capture bar.
      const target = short ? this.contentEl : page;
      target.append(this.welcome, this.rows);
      if (active && this.rows.contains(active)) active.focus({ preventScroll: true });
      this.renderTasks();
      this.contentEl.querySelector(":focus")?.scrollIntoView({ block: "nearest" });
    });
    this.sizeObserver.observe(this.contentEl);
    this.refresh();
    return this.plugin.store.refresh();
  }

  override onClose(): Promise<void> {
    this.plugin.drag.stop();
    this.quick.clear();
    this.searchText = undefined;
    this.sizeObserver?.disconnect();
    this.contentEl.removeClass("td-short", "td-notes-list", "td-show-jump", "td-history-available");
    window.clearTimeout(this.filterTimer);
    this.observer?.disconnect();
    this.contentEl.empty();
    this.contentEl.removeClass("td-host");
    return Promise.resolve();
  }

  private pickList() {
    new ListPicker(this.plugin, target => this.run(() => this.navigate(target))).open();
  }

  focusEntry() {
    this.prompt.focus();
    this.prompt.scrollIntoView({ block: "nearest" });
  }

  changeHistory(redo = false) {
    this.run(() => this.plugin.store.undo(redo));
  }

  showFilter() {
    this.searchBar.hidden = false;
    this.searchButton.addClass("is-active");
    this.searchButton.setAttr("aria-expanded", "true");
    if (this.windowRange.first > 0) this.goToStart();
    this.scroll.scrollTop = 0;
    this.filter.inputEl.focus();
    this.filter.inputEl.scrollIntoView({ block: "nearest" });
    this.filter.inputEl.select();
  }

  private goToStart() {
    this.resetRange();
    this.renderTasks();
    this.title.focus({ preventScroll: true });
  }

  private resetRange() {
    this.observer?.disconnect();
    window.clearTimeout(this.filterTimer);
    this.filteredFolds.clear();
    this.windowRange = { first: 0, end: pageSize };
    this.scroll.scrollTop = 0;
  }

  private closeFilter() {
    this.resetRange();
    this.searchBar.hidden = true;
    this.searchButton.removeClass("is-active");
    this.searchButton.setAttr("aria-expanded", "false");
    this.filter.setValue("");
  }

  private dismissFilter() {
    this.closeFilter();
    this.renderTasks();
    this.searchButton.focus();
  }

  private filterTag(tag: string) {
    this.resetRange();
    const terms = this.filter.getValue().trim().split(/\s+/).filter(Boolean);
    this.filter.setValue((terms.includes(tag) ? terms.filter(term => term !== tag) : [...terms, tag]).join(" "));
    this.showFilter();
    this.renderTasks();
  }

  private base() {
    return draft(this.target.list, localDay(), this.target.project);
  }

  private edit(task: Task, entry: Entry | null = null) {
    const origin = this.contentEl.querySelector<HTMLElement>(":focus");
    const key = origin?.closest<HTMLElement>(".td-row")?.dataset.key;
    const editor = new TaskEditor(this.plugin, task, entry);
    editor.setCloseCallback(() => {
      this.contentEl.win.requestAnimationFrame(() => {
        const doc = this.contentEl.doc;
        if (!this.contentEl.isConnected || doc.activeElement !== doc.body) return;
        const row = key && Array.from(this.rows.querySelectorAll<HTMLElement>(".td-row"))
          .find(el => el.dataset.key === key);
        if (origin?.isConnected) origin.focus({ preventScroll: true });
        else if (row) row.querySelector<HTMLElement>(".td-title")?.focus({ preventScroll: true });
        else this.title.focus({ preventScroll: true });
      });
    });
    editor.open();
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

  private get quickDraft() { return this.quick.for(this.target); }

  private selectDestination(event: MouseEvent) {
    const draft = this.quickDraft;
    const menu = new Menu();
    const choose = (planner: boolean, label: string, symbol: string) => {
      menu.addItem(item => item.setTitle(label).setIcon(symbol).setChecked(draft.planner === planner).onClick(() => {
        if (draft !== this.quickDraft || draft.saving) return;
        draft.planner = planner;
        this.refreshCapture();
        this.focusEntry();
      }));
    };
    choose(false, "Today’s daily note", "calendar-days");
    choose(true, "Planner note for this task", "file-text");
    if (event.clientX || event.clientY) menu.showAtMouseEvent(event);
    else {
      const rect = this.destinationMenu.getBoundingClientRect();
      menu.showAtPosition({ x: rect.left, y: rect.top }, this.contentEl.doc);
    }
  }

  private buildCapture() {
    const footer = this.contentEl.createDiv({ cls: "td-footer" });
    const bar = footer.createDiv({ cls: "td-capture-bar" });
    this.location = bar.createDiv({ cls: "td-location" });
    this.destinationMenu = tool(bar, "Choose where to save this task", "chevron-down", e => this.selectDestination(e));
    this.destinationMenu.setAttr("aria-haspopup", "menu");
    this.destinationMenu.addClass("td-select-destination");
    this.jump = tool(bar, "Back to top", "arrow-up-to-line", () => this.goToStart());
    this.jump.addClass("td-jump");
    this.mobileUndo = tool(bar, "Undo task change", "undo-2", () => this.changeHistory());
    this.mobileRedo = tool(bar, "Redo task change", "redo-2", () => this.changeHistory(true));
    this.mobileUndo.addClass("td-compact-history");
    this.mobileRedo.addClass("td-compact-history");
    this.preview = button(footer, "Toggle date recognition", "td-plain td-preview", () => {
      this.quickDraft.literal = !this.quickDraft.literal;
      this.updatePreview();
      this.prompt.focus();
    });
    const form = footer.createEl("form", { cls: "td-capture" });
    this.prompt = new TextComponent(form).setPlaceholder("Add a task…").inputEl;
    this.prompt.setAttrs({ "aria-label": "Quick entry", autocomplete: "off", enterkeyhint: "done" });
    this.submit = new ButtonComponent(form).setButtonText("Add").setCta().setDisabled(true);
    this.submit.buttonEl.type = "submit";
    let composing = false;
    this.registerDomEvent(this.prompt, "compositionstart", () => { composing = true; });
    this.registerDomEvent(this.prompt, "compositionend", () => {
      composing = false;
      this.quickDraft.text = this.prompt.value;
      this.updatePreview();
    });
    this.prompt.oninput = () => {
      const draft = this.quickDraft;
      draft.text = this.prompt.value;
      if (!draft.text) draft.literal = false;
      this.submit.setDisabled(draft.saving || !draft.text.trim());
      if (!composing) this.updatePreview();
    };
    this.prompt.onkeydown = event => {
      if (!event.isComposing && event.key === "Escape" && !this.quickDraft.saving) {
        event.preventDefault();
        event.stopPropagation();
        this.quick.reset(this.target);
        this.refreshCapture();
      }
    };
    form.onsubmit = event => {
      event.preventDefault();
      if (composing || this.submit.buttonEl.disabled) return;
      const destination = this.target;
      const draft = this.quickDraft;
      if (draft.saving) return;
      this.run(async () => {
        const task = this.captureTask();
        const daily = this.dailyEntry();
        const path = this.displayedDaily;
        draft.saving = true;
        this.refreshCapture();
        try {
          if (daily) await this.plugin.store.addToDaily(task, localDay(), path);
          else await this.plugin.store.write(null, [task]);
          this.quick.reset(destination);
          if (!same(this.target, destination) || !belongs(task, this.target.list, localDay()) || this.filter.getValue()) {
            new Notice("Task added.");
          }
        } finally {
          draft.saving = false;
          if (same(this.target, destination) && this.contentEl.isConnected) {
            this.refreshCapture();
            const active = this.prompt.doc.activeElement;
            if (active === this.submit.buttonEl || active === this.prompt.doc.body) this.focusEntry();
          }
        }
      });
    };
  }

  private canChoose() {
    return this.target.list === "today" && this.plugin.settings.todayToDaily;
  }

  private dailyEntry() {
    return this.canChoose() && !this.quickDraft.planner;
  }

  private refreshCapture() {
    const draft = this.quickDraft;
    if (this.prompt.value !== draft.text) this.prompt.value = draft.text;
    this.prompt.readOnly = draft.saving;
    this.submit.setButtonText(draft.saving ? "Saving…" : "Add").setDisabled(draft.saving || !draft.text.trim());
    this.destinationMenu.hidden = !this.canChoose();
    this.location.toggleClass("td-selectable", !this.destinationMenu.hidden);
    this.destinationMenu.disabled = draft.saving;
    this.preview.disabled = draft.saving;
    this.prompt.placeholder = this.dailyEntry() ? "Add to today’s daily note…" : "Add a task…";
    this.storage();
    this.updatePreview();
  }

  private captureTask() {
    return capture(this.prompt.value, this.base(), localDay(), this.plugin.settings.parseDates && !this.quickDraft.literal);
  }

  private updatePreview() {
    this.preview.empty();
    if (!this.prompt.value.trim() || !this.plugin.settings.parseDates) return;
    if (this.quickDraft.literal) { this.preview.setText("Using exact wording · Recognize dates"); return; }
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

  private storage() {
    const { settings, store } = this.plugin;
    const daily = this.dailyEntry();
    this.displayedDaily = "";
    let path = store.path;
    let label = "Planner note · " + path;
    if (daily) {
      try {
        path = store.daily.path(localDay(), store.path);
        this.displayedDaily = path;
        label = "Daily note · " + path + " › " + settings.dailyHeading.trim();
        if (!store.index.accepts(path)) label = "Excluded daily note · " + path;
      } catch (error) { label = message(error); }
    }
    if (this.location.textContent !== label) {
      this.location.empty();
      icon(this.location, daily ? "calendar-days" : "file-text");
      const target = this.location.createSpan({ cls: "td-destination", attr: { dir: "auto" } });
      const start = label.indexOf(path);
      const folder = path.slice(0, path.lastIndexOf("/") + 1);
      if (start >= 0) {
        target.createSpan({ cls: "td-location-prefix", text: label.slice(0, start) });
        if (folder) target.createSpan({ cls: "td-folder", text: folder });
        target.appendText(path.slice(folder.length, -3));
        target.createSpan({ cls: "td-extension", text: path.slice(-3) });
        target.appendText(label.slice(start + path.length));
      } else target.setText(label);
      this.location.setAttr("title", label);
    }
    this.prompt.setAttr("aria-label", "Quick entry · " + label);
    this.prompt.setAttr("title", label);
    this.welcome.hidden = settings.welcomed;
    if (settings.welcomed) return;
    this.welcome.empty();
    this.welcome.createEl("strong", { text: "Your tasks live in Markdown" });
    const day = settings.todayToDaily ? "Today’s quick entry saves in your daily note. " : "";
    this.welcome.createDiv({ text: day + "New task and other lists save in " + store.path +
      ". You can change these destinations and include other folders in To Do settings." });
    const options = this.welcome.createDiv({ cls: "td-options" });
    new ButtonComponent(options).setButtonText("Got it").onClick(() => this.run(async () => {
      settings.welcomed = true;
      try { await this.plugin.saveData(settings); }
      catch (error) { settings.welcomed = false; throw error; }
      this.plugin.updateViews();
      if (this.target.list === "notes") this.title.focus();
      else this.focusEntry();
    }));
  }

  refresh() {
    if (!this.rows) return;
    this.undo.disabled = this.mobileUndo.disabled = !this.plugin.store.history.canUndo;
    this.redo.disabled = this.mobileRedo.disabled = !this.plugin.store.history.canRedo;
    const notes = this.target.list === "notes";
    this.contentEl.toggleClass("td-notes-list", notes);
    this.contentEl.toggleClass("td-history-available", !this.undo.disabled || !this.redo.disabled);
    this.prompt.form!.hidden = notes;
    this.location.hidden = notes;
    this.contentEl.querySelector<HTMLElement>(".td-new")!.hidden = notes;
    this.refreshCapture();
    const name = this.target.project || lists[this.target.list];
    this.title.empty();
    this.title.createSpan({ text: name, attr: { dir: "auto" } });
    icon(this.title, "chevron-down");
    this.title.setAttr("aria-label", name + ", switch list");
    this.renderTasks();
  }

  private reload() {
    this.run(async () => {
      await this.plugin.store.refresh();
      await this.plugin.store.rescan();
    });
  }

  private recover() {
    const store = this.plugin.store;
    for (const [key, edit] of this.edits) {
      if (edit.pending) continue;
      const current = store.entries.find(row => entryKey(row) === key);
      if (edit.path === store.path && current?.raw === edit.entry.raw && current?.source?.text === edit.entry.source?.text) continue;
      this.edits.delete(key);
      if (edit.text !== edit.entry.task.title && edit.text.trim()) this.drafts.add(edit);
    }
    const unavailable = store.index.unavailable;
    if (!store.error && !unavailable.size && !this.drafts.size) return;
    const panel = this.rows.createDiv({ cls: "td-recovery", attr: { role: "alert" } });
    if (store.error) panel.createDiv({ text: store.error });
    if (unavailable.size) {
      const paths = Array.from(unavailable);
      const rest = paths.length > 3 ? " and " + String(paths.length - 3) + " more" : "";
      panel.createDiv({ text: "Unable to read " + paths.slice(0, 3).join(", ") + rest + ". Check sync or file access." });
    }
    for (const draft of this.drafts) {
      const path = draft.entry.task.sourcePath ?? draft.path;
      panel.createDiv({ text: "The task in " + path + " changed. Select your unsaved title and use Copy on your device before closing this tab." });
      const line = panel.createDiv({ cls: "td-draft" });
      const field = new TextComponent(line).setValue(draft.text).inputEl;
      field.readOnly = true;
      field.setAttr("aria-label", "Unsaved title");
      field.onfocus = () => field.select();
      tool(line, "Select unsaved title", "text-select", () => {
        field.focus();
        field.select();
      });
      tool(line, "Dismiss unsaved title", "x", () => {
        this.drafts.delete(draft);
        this.renderTasks();
        this.title.focus();
      });
    }
    const actions = panel.createDiv({ cls: "td-options" });
    new ButtonComponent(actions).setButtonText("Reload tasks").onClick(() => this.reload());
    if (store.error && store.missingPlanner) {
      new ButtonComponent(actions).setButtonText("Create empty planner").onClick(() => this.run(() => store.createPlanner()));
    } else if (store.error && this.app.vault.getFileByPath(store.path)) {
      new ButtonComponent(actions).setButtonText("Review planner note").onClick(() => this.run(() => store.openNote()));
    }
  }

  private foldKey(section: Section) {
    return JSON.stringify([this.target.list, this.target.project, section.day ?? section.label]);
  }

  private get folds() {
    return this.filter.getValue().trim() ? this.filteredFolds : this.folded;
  }

  private renderTasks(direction?: Direction, manual = false) {
    window.clearTimeout(this.filterTimer);
    const { entries, error } = this.plugin.store;
    const { list, project } = this.target;
    const today = localDay();
    const query = this.filter.getValue();
    if (query.trim()) this.searchText ??= new WeakMap();
    else this.searchText = undefined;
    const sections = agenda(entries, list, today, query, this.plugin.settings.groupToday, project,
      this.plugin.settings.sortByTime, this.searchText);
    const n = sections.reduce((total, section) => total + section.rows.length, 0);
    const day = list === "tomorrow" ? addDays(today, 1) : today;
    const prefix = ["today", "tomorrow"].includes(list) ? displayDate(day, today, true) + " · " : "";
    this.subtitle.setText(prefix + String(n) + (n === 1 ? " task" : " tasks"));
    const scroll = this.scroll.scrollTop;
    const previousRange = this.windowRange;
    const { groups, total } = arrange(sections, section => this.folds.has(this.foldKey(section)));
    this.windowRange = rowWindow(previousRange, total, direction);
    const { first, end } = this.windowRange;
    this.jump.hidden = first === 0;
    this.contentEl.toggleClass("td-show-jump", !this.jump.hidden);
    // Preserve the viewport against variable title heights and expanded details
    // when retiring old rows or prepending the preceding page.
    const top = this.scroll.getBoundingClientRect().top;
    const anchor = direction && !manual ? Array.from(this.rows.querySelectorAll<HTMLElement>("[data-slot]"))
      .find(el => el.getBoundingClientRect().bottom > top) : undefined;
    const anchorTop = anchor?.getBoundingClientRect().top;
    const focus = this.rows.doc.activeElement;
    const oldRow = focus && this.rows.contains(focus) ? focus.closest<HTMLElement>(".td-row") : null;
    const editing = oldRow?.querySelector<HTMLInputElement>(".td-inline input");
    const caret = editing && editing === focus ? [editing.selectionStart, editing.selectionEnd] as const : null;
    const oldKey = oldRow?.dataset.key;
    const index = Number(oldRow?.dataset.index);
    const control = oldRow ? Array.from(oldRow.querySelectorAll("input,button")).findIndex(el => el === focus) : -1;
    this.observer?.disconnect();
    this.rows.empty();
    this.recover();
    if (error && !n) return;
    if (!sections.length) {
      this.renderEmpty(query, !entries.length);
      if (control >= 0) this.title.focus();
      return;
    }

    let replacement: HTMLElement | undefined;
    let adjacent: HTMLElement | undefined;
    const earlier = button(this.rows, "Show earlier tasks", "td-before", () => this.renderTasks("earlier", true));
    earlier.setText("Show earlier tasks");
    if (!first) earlier.remove();
    for (const group of groups) {
      if (group.end <= first) continue;
      if (group.start >= end) break;
      const { section, start } = group;
      const container = this.renderSection(section, start);
      if (group.hidden || !section.rows.length) {
        container.parentElement!.dataset.slot = String(start);
        continue;
      }
      for (let slot = Math.max(start, first); slot < Math.min(group.end, end); slot++) {
        const row = this.renderRow(container, section.rows[slot - start]!, today, section);
        row.dataset.slot = row.dataset.index = String(slot);
        if (oldKey && row.dataset.key === oldKey) replacement = row;
        if (slot === Math.min(index, end - 1)) adjacent = row;
      }
    }
    const more = button(this.rows, "Show more tasks", "td-more", () => this.renderTasks("later", true));
    more.setText("Show more tasks");
    if (end === total) more.remove();
    if (first || end < total) {
      this.observer = new IntersectionObserver(events => {
        for (const event of events) {
          if (!event.isIntersecting || !this.rows.contains(event.target)) continue;
          if (this.rows.querySelector(".td-dragging, .td-inline :focus")) return;
          this.renderTasks(event.target === more ? "later" : "earlier");
          return;
        }
      }, { root: this.scroll, rootMargin: "320px" });
      if (first) this.observer.observe(earlier);
      if (end < total) this.observer.observe(more);
    }
    this.scroll.scrollTop = scroll;
    const bySlot = (slot: number) => this.rows.querySelector<HTMLElement>('[data-slot="' + String(slot) + '"]');
    if (anchorTop !== undefined && anchor) {
      const current = bySlot(Number(anchor.dataset.slot));
      if (current) this.scroll.scrollTop += current.getBoundingClientRect().top - anchorTop;
    }
    if (manual) {
      const target = bySlot(direction === "later" ? previousRange.end : previousRange.first - 1);
      target?.scrollIntoView({ block: "center" });
      target?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
    } else if (control >= 0 && (replacement || adjacent || !direction)) {
      const row = replacement ?? adjacent;
      const controls = row?.querySelectorAll<HTMLElement>("input,button");
      const input = replacement?.querySelector<HTMLInputElement>(".td-inline input");
      if (caret && input) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(...caret);
      } else (controls?.[control] ?? controls?.[0] ?? this.title).focus({ preventScroll: true });
    }
  }

  private renderEmpty(query: string, welcome: boolean) {
    const empty = this.rows.createDiv({ cls: "td-empty" });
    icon(empty, query ? "search" : icons[this.target.list]);
    if (!query && this.target.list === "notes") {
      const { settings } = this.plugin;
      if (settings.discover) {
        empty.createDiv({ text: "No open tasks in the selected notes. Check the folders in To Do settings." });
        new ButtonComponent(empty).setButtonText("Scan again").onClick(() => this.reload());
      } else {
        empty.createDiv({ text: "Show Markdown checkboxes from " + (settings.includeFolders || "all vault folders") +
          ". Exclusions in To Do settings still apply." });
        new ButtonComponent(empty).setButtonText("Enable task discovery").onClick(() => this.run(async () => {
          settings.discover = true;
          try { await this.plugin.saveData(settings); }
          catch (error) { settings.discover = false; throw error; }
          await this.plugin.store.rescan();
          this.plugin.updateViews();
          this.title.focus();
        }));
      }
    } else if (query) {
      empty.createDiv({ text: "No matching tasks" });
      new ButtonComponent(empty).setButtonText("Clear filter").onClick(() => this.dismissFilter());
    } else if (welcome && this.target.list !== "logbook" && this.target.list !== "trash") {
      empty.createDiv({ text: "Add your first task below or try an example." });
      const sample = "Plan the garden today due in 3 days #home";
      new ButtonComponent(empty).setButtonText("Try an example").onClick(() => {
        this.prompt.value = sample;
        this.quickDraft.literal = false;
        this.prompt.dispatchEvent(new Event("input"));
        this.prompt.focus();
      });
    } else {
      const { list } = this.target;
      const history = list === "trash" || list === "logbook";
      empty.createDiv({ text: list === "trash" ? "Trash is empty" : list === "logbook" ? "No completed tasks" : "No tasks in this list" });
      if (history) new ButtonComponent(empty).setButtonText("View open tasks").onClick(() =>
        this.run(() => this.navigate({ list: "all", project: "" })));
      else new ButtonComponent(empty).setButtonText("Add a task").onClick(() => this.focusEntry());
    }
  }

  private renderSection(section: Section, start: number) {
    const block = this.rows.createEl("section", { cls: "td-section" });
    const body = block.createDiv({ cls: "td-items" });
    const { label, day } = section;
    if (label) {
      const heading = block.createDiv({ cls: "td-section-header" });
      block.prepend(heading);
      if (section.rows.length) {
        const key = this.foldKey(section);
        const fold = button(heading, label, "td-plain td-section-name", () => {
          const offset = fold.getBoundingClientRect().top;
          if (this.folds.has(key)) this.folds.delete(key);
          else this.folds.add(key);
          if (start < this.windowRange.first) this.windowRange = { first: start, end: start + pageSize };
          this.renderTasks();
          const restored = Array.from(this.rows.querySelectorAll<HTMLElement>(".td-section-name"))
            .find(el => el.dataset.section === key);
          if (restored) {
            this.scroll.scrollTop += restored.getBoundingClientRect().top - offset;
            restored.focus({ preventScroll: true });
          }
          this.app.workspace.requestSaveLayout();
        });
        fold.dataset.section = key;
        icon(fold, "chevron-down", "td-chevron");
        fold.createSpan({ text: label });
        fold.createSpan({ cls: "tree-item-flair", text: String(section.rows.length), attr: { "aria-hidden": "true" } });
        disclose(fold, body, !this.folds.has(key));
      } else heading.createSpan({ cls: "td-section-name td-free-day", text: label });
      this.plugin.drag.target(heading, entry => this.sectionDrop(entry, section));
      if (day) tool(heading, "Add task for " + label, "plus", () => this.edit({ ...this.base(), start: day }));
    }
    return body;
  }

  private sectionDrop(entry: Entry, section: Section) {
    if (section.rows.includes(entry)) return;
    const first = section.rows[0]?.task;
    const { list, project } = this.target;
    let move: Move | undefined;
    if (section.day) move = { day: section.day };
    else if (project && first) move = { heading: first.heading };
    else if (list === "today" && first && (!this.plugin.settings.groupToday || first.evening)) move = { evening: first.evening };
    else if (first && ["anytime", "someday", "today"].includes(list)) move = { project: first.project, daytime: list === "today" };
    if (!move) return;
    const destination = move;
    return { mark: "into" as const, apply: () => this.run(() => this.plugin.store.move(entry, destination)) };
  }

  private order(section: Section, from: Entry, to: Entry, after: boolean) {
    this.run(async () => {
      const { list } = this.target;
      const rows = peers(section.rows, from);
      if (!rows.includes(from) || !rows.includes(to)) {
        new Notice("Reorder adjacent tasks within one note, or drag to a list or date.");
        return;
      }
      if (rows.indexOf(to) - rows.indexOf(from) === (after ? -1 : 1)) return;
      await this.plugin.store.reorder(rows, from, to, after);
      if (this.plugin.settings.sortByTime && ["today", "tomorrow", "upcoming", "deadlines"].includes(list)) {
        this.plugin.settings.sortByTime = false;
        this.plugin.updateViews();
        await this.plugin.saveData(this.plugin.settings);
        new Notice("Using Markdown order. Enable Sort by time in To Do settings to switch back.");
      }
    });
  }

  private renderTitle(titleRow: HTMLElement, entry: Entry, key: string) {
    const t = entry.task;
    const title = button(titleRow, "Rename " + t.title, "td-plain td-title", () => {
      const edit = { entry, path: this.plugin.store.path, text: t.title, warning: "", pending: false };
      this.edits.set(key, edit);
      titleRow.empty();
      this.renderRename(titleRow, key, edit).select();
    });
    title.setAttr("dir", "auto");
    const labels = tags(t.title);
    title.setText(t.title.split(/\s+/).filter(word => !labels.includes(word)).join(" ") || t.title);
    for (const tag of labels) {
      const el = button(titleRow, "Filter by " + tag, "td-plain td-tag", () => this.filterTag(tag));
      el.setText(tag);
      el.setAttr("aria-pressed", String(this.filter.getValue().split(/\s+/).includes(tag)));
    }
  }

  private renderRename(parent: HTMLElement, key: string, edit: TitleEdit) {
    parent.closest(".td-row")?.addClass("td-renaming");
    const form = parent.createEl("form", { cls: "td-inline" });
    const field = new TextComponent(form).setValue(edit.text).onChange(value => { edit.text = value; }).inputEl;
    field.setAttrs({ "aria-label": "Task title", enterkeyhint: "done", autocomplete: "off", dir: "auto" });
    field.readOnly = edit.pending;
    const save = tool(form, "Save title", "check", () => form.requestSubmit());
    const cancel = tool(form, "Cancel rename", "x", () => finish());
    save.disabled = cancel.disabled = edit.pending;
    if (edit.warning) parent.createDiv({ cls: "td-warning", text: edit.warning, attr: { role: "alert" } });
    const finish = () => {
      if (edit.pending) return;
      this.edits.delete(key);
      this.renderTasks();
      const row = Array.from(this.rows.querySelectorAll<HTMLElement>(".td-row")).find(el => el.dataset.key === key);
      (row?.querySelector<HTMLElement>(".td-title") ?? this.title).focus({ preventScroll: true });
    };
    form.onkeydown = event => {
      if (event.isComposing) return;
      if (event.key === "Escape" || event.key === "Enter" && event.target === field) {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") finish();
        else form.requestSubmit();
      }
    };
    form.onsubmit = event => {
      event.preventDefault();
      if (edit.pending) return;
      edit.text = field.value;
      if (edit.text.trim() === edit.entry.task.title) { finish(); return; }
      edit.pending = field.readOnly = save.disabled = cancel.disabled = true;
      void this.plugin.store.rename(edit.entry, edit.text, edit.path).then(() => {
        edit.pending = false;
        finish();
      }).catch((error: unknown) => {
        edit.pending = false;
        edit.warning = message(error);
        this.renderTasks();
        new Notice(edit.warning);
      });
    };
    return field;
  }

  private renderRow(parent: HTMLElement, entry: Entry, today: string, section: Section) {
    const t = entry.task;
    const key = entryKey(entry);
    const row = parent.createDiv({ cls: "td-row" });
    row.dataset.key = key;
    if (!t.done && !t.trash && !this.edits.has(key)) {
      row.addClass("td-movable");
      const grip = icon(row, "grip-vertical", "td-grip");
      setTooltip(grip, "Drag to move");
      this.plugin.drag.grip(grip, row, entry);
      this.plugin.drag.target(row, (from, after) => {
        if (!section.rows.includes(from)) return this.sectionDrop(from, section);
        if (from === entry) return;
        return { mark: after ? "after" : "before", apply: () => this.order(section, from, entry, after) };
      });
    }
    const main = row.createDiv({ cls: "td-line" });
    if (t.done) row.addClass("td-done");
    const update = (task: Task) => this.plugin.store.write(entry, [task]);
    if (t.trash) {
      tool(main, "Restore " + t.title, "rotate-ccw", () => this.run(() => update({ ...t, trash: false })));
    } else {
      const check = main.createEl("input", { type: "checkbox", cls: "task-list-item-checkbox",
        attr: { "aria-label": (t.done ? "Reopen " : "Complete ") + t.title } });
      check.checked = t.done;
      check.onchange = () => this.run(() => entry.source ? this.plugin.store.checkSource(entry, check.checked) :
        this.plugin.store.write(entry, toggle(t, localDay())));
    }

    const body = main.createDiv({ cls: "td-body" });
    const titleRow = body.createDiv({ cls: "td-title-row" });
    const edit = this.edits.get(key);
    if (edit && edit.path === this.plugin.store.path) this.renderRename(titleRow, key, edit);
    else this.renderTitle(titleRow, entry, key);

    const meta = body.createDiv({ cls: "td-meta" });
    const detail = (symbol: string, text: string) => {
      const el = meta.createSpan({ cls: "td-detail" });
      icon(el, symbol);
      el.createSpan({ text });
      return el;
    };
    if (entry.source && t.sourcePath) {
      const label = t.sourcePath.replace(/\.md$/i, "") + " · " + String(entry.source.line + 1);
      const source = button(meta, "Open " + label, "td-plain td-detail td-source", () =>
        this.run(() => this.plugin.store.openNote(entry.from, t.sourcePath, entry.source?.line)));
      icon(source, "file-text");
      source.createSpan({ text: label.split("/").pop() });
      setTooltip(source, label);
      if (entry.source.fields) meta.createSpan({ cls: "td-fields", text: entry.source.fields.trim() });
    }
    if (t.project && !this.target.project) {
      const project = button(meta, "Open " + t.project, "td-plain td-detail", () =>
        this.run(() => this.navigate({ list: "all", project: t.project })));
      icon(project, "folder");
      project.createSpan({ text: t.project + (t.heading ? " / " + t.heading : "") });
    }
    if (t.start) {
      const inHeading = t.start === section.day || (this.target.list === "today" && t.start === today);
      const date = inHeading ? "" : t.start === today ? "Today" : displayDate(t.start, today);
      const evening = t.evening && this.target.list !== "today" ? "Evening" : "";
      const text = [date, evening, t.time].filter(Boolean).join(" ");
      if (text) detail(t.evening ? "moon" : date ? "calendar" : "clock", text);
    }
    if (t.due) {
      const due = detail("flag", "Due " + (t.due === today ? "today" : displayDate(t.due, today)) + (t.dueTime ? " " + t.dueTime : ""));
      if (!t.done && t.due < today) due.addClass("td-late");
      else if (!t.done && t.due === today) due.addClass("td-due");
    }
    if (t.repeat !== "none" && !t.successor) detail("repeat", frequencies[t.repeat]);
    if (t.steps.length || t.notes) {
      const expand = button(meta, "Task details for " + t.title, "td-plain td-detail td-expand", () => {
        if (this.expanded.has(key)) this.expanded.delete(key);
        else this.expanded.add(key);
        display();
        this.app.workspace.requestSaveLayout();
      });
      icon(expand, t.steps.length ? "list-checks" : "sticky-note");
      expand.createSpan({ text: t.steps.length ? String(t.steps.filter(s => s.done).length) + "/" + String(t.steps.length) : "Notes" });
      icon(expand, "chevron-right", "td-chevron");
      const details = body.createDiv({ cls: "td-details" });
      const display = () => {
        const open = this.expanded.has(key);
        disclose(expand, details, open);
        if (!open || details.childElementCount) return;
        if (t.notes) this.renderNotes(details, t.notes);
        t.steps.forEach((step, index) => {
          const field = details.createEl("label", { cls: "td-step" });
          const check = field.createEl("input", { type: "checkbox", cls: "task-list-item-checkbox" });
          check.checked = step.done;
          check.onchange = () => this.run(() => update({ ...t,
            steps: t.steps.map((s, i) => i === index ? { ...s, done: check.checked } : s) }));
          field.createSpan({ text: step.title, attr: { dir: "auto" } });
        });
      };
      display();
    }
    const actions = tool(main, "Actions for " + t.title, "more-horizontal", event => this.rowMenu(event, entry, actions, section));
    actions.addClass("td-actions-menu");
    row.oncontextmenu = event => {
      event.preventDefault();
      this.rowMenu(event, entry, row, section);
    };
    return row;
  }

  private renderNotes(parent: HTMLElement, notes: string) {
    const el = parent.createDiv({ cls: "td-notes", attr: { dir: "auto" } });
    let offset = 0;
    for (const link of notes.matchAll(/\[\[([^\]\n|]+)(?:\|([^\]\n]+))?\]\]/g)) {
      const target = link[1]!;
      el.appendText(notes.slice(offset, link.index));
      const open = button(el, "Open " + target, "td-plain td-note-link", () => {
        this.run(() => this.app.workspace.openLinkText(target, this.plugin.store.path, "tab"));
      });
      open.setText(link[2] ?? target);
      offset = link.index + link[0].length;
    }
    el.appendText(notes.slice(offset));
  }

  private rowMenu(event: MouseEvent, entry: Entry, anchor: HTMLElement, section: Section) {
    const t = entry.task;
    const menu = new Menu();
    if (entry.source) {
      action(menu, "Rename task", "pencil", () => anchor.closest(".td-row")?.querySelector<HTMLElement>(".td-title")?.click());
    } else action(menu, "Edit task", "pencil", () => this.edit(t, entry));
    action(menu, "Show in note", "file-text", () => this.run(() => this.plugin.store.openNote(entry.from, t.sourcePath, entry.source?.line)));
    if (!entry.source) action(menu, "Duplicate", "copy", () => this.run(() => this.plugin.store.write(null, [duplicate(t)])));
    if (!t.trash && !t.done) {
      menu.addSeparator();
      const rows = peers(section.rows, entry);
      const i = rows.indexOf(entry);
      const up = rows[i - 1];
      const down = rows[i + 1];
      if (up) action(menu, "Move up", "arrow-up", () => this.order(section, entry, up, false));
      if (i >= 0 && down) action(menu, "Move down", "arrow-down", () => this.order(section, entry, down, true));
      const move = (destination: Move) => this.run(() => this.plugin.store.move(entry, destination));
      action(menu, "Move to…", "folder-input", () => new ListPicker(this.plugin,
        destination => move({ destination }), true).open());
      action(menu, "Today", "star", () => move({ evening: false }));
      action(menu, "This evening", "moon", () => move({ evening: true }));
      action(menu, "Tomorrow", "sunrise", () => move({ destination: { list: "tomorrow", project: "" } }));
      if (t.repeat === "none") {
        action(menu, "Anytime", "layers", () => move({ destination: { list: "anytime", project: "" } }));
        action(menu, "Someday", "archive", () => move({ destination: { list: "someday", project: "" } }));
      }
    }
    if (!entry.source) {
      menu.addSeparator();
      action(menu, t.trash ? "Restore" : "Move to trash", t.trash ? "rotate-ccw" : "trash-2", () =>
        this.run(() => this.plugin.store.write(entry, [{ ...t, trash: !t.trash }])));
    }
    if (!event.clientX && !event.clientY) {
      const box = anchor.getBoundingClientRect();
      menu.showAtPosition({ x: box.left, y: box.bottom }, this.contentEl.doc);
    } else menu.showAtMouseEvent(event);
  }
}
