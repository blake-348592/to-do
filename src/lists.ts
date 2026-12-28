import { FuzzySuggestModal, ItemView, Notice, renderMatches, setTooltip } from "obsidian";
import type { FuzzyMatch, ViewStateResult, WorkspaceLeaf } from "obsidian";
import { button, disclose, icon, tool } from "./controls.ts";
import { localDay } from "./dates.ts";
import { BatchEditor, TaskEditor } from "./editor.ts";
import { movable } from "./moves.ts";
import { message } from "./notebook.ts";
import type ToDoPlugin from "./main.ts";
import { choices, disclosures, same } from "./navigation.ts";
import type { Choice, Destination } from "./navigation.ts";
import { LISTS_VIEW } from "./sidebar.ts";
import { draft } from "./tasks.ts";

export class ListPicker extends FuzzySuggestModal<Choice> {
  private items: Choice[];
  private choose: (target: Destination) => void;

  constructor(plugin: ToDoPlugin, choose: (target: Destination) => void, moving = false) {
    super(plugin.app);
    this.items = choices(plugin.store.entries, localDay());
    if (moving) this.items = this.items.filter(movable);
    this.choose = choose;
    this.setPlaceholder(moving ? "Move to a list or project…" : "Find a list or project…");
    this.emptyStateText = "No matching lists or projects";
  }

  override getItems() { return this.items; }
  override getItemText(item: Choice) { return item.name; }
  override onChooseItem(item: Choice) { this.choose(item); }

  override renderSuggestion(match: FuzzyMatch<Choice>, el: HTMLElement) {
    const { item } = match;
    el.addClass("mod-complex", "td-suggestion");
    icon(el, item.icon);
    const name = el.createDiv({ cls: "suggestion-content" });
    renderMatches(name, item.name, match.match.matches);
    if (item.count) el.createDiv({ cls: "suggestion-aux", text: String(item.count) });
  }
}

export class ListsView extends ItemView {
  private plugin: ToDoPlugin;
  private tree!: HTMLElement;
  private folded = new Set<string>();
  private links = new Map<HTMLButtonElement, Destination>();

  constructor(leaf: WorkspaceLeaf, plugin: ToDoPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.icon = "list-tree";
  }

  override getViewType() { return LISTS_VIEW; }
  override getDisplayText() { return "Task lists"; }

  override getState() { return { folded: [...this.folded] }; }

  override async setState(state: unknown, result: ViewStateResult) {
    this.folded = disclosures(state, "folded") ?? new Set();
    await super.setState(state, result);
    this.refresh();
  }

  override onOpen() {
    this.contentEl.empty();
    this.contentEl.addClass("td-lists");
    const header = this.contentEl.createDiv({ cls: "nav-header" });
    const actions = header.createDiv({ cls: "nav-buttons-container" });
    tool(actions, "New task", "plus", () => {
      const { list, project } = this.plugin.current;
      new TaskEditor(this.plugin, draft(list, localDay(), project)).open();
    });
    tool(actions, "Add multiple tasks", "list-plus", () => new BatchEditor(this.plugin).open());
    tool(actions, "Switch list", "search", () => this.plugin.pickList());
    this.tree = this.contentEl.createEl("nav", { cls: "td-tree", attr: { "aria-label": "Task lists" } });
    this.refresh();
    return Promise.resolve();
  }

  highlight() {
    for (const [el, target] of this.links) {
      const selected = same(target, this.plugin.current);
      el.toggleClass("is-active", selected);
      if (selected) el.setAttr("aria-current", "page");
      else el.removeAttribute("aria-current");
    }
  }

  refresh() {
    if (!this.tree) return;
    const items = choices(this.plugin.store.entries, localDay());
    const scroll = this.tree.scrollTop;
    const focus = this.tree.doc.activeElement;
    const focused = Array.from(this.links).find(([el]) => el === focus)?.[1];
    const groupFocus = this.tree.contains(focus) ? focus?.closest(".td-group")?.getAttribute("aria-label") : null;
    this.tree.empty();
    this.links.clear();
    for (const name of ["Lists", "Planning", "Projects"]) {
      const children = items.filter(item => item.group === name);
      if (!children.length) continue;
      const group = this.tree.createDiv({ cls: "tree-item" });
      const toggle = button(group, name, "td-plain td-group", () => {
        if (this.folded.has(name)) this.folded.delete(name);
        else this.folded.add(name);
        disclose(toggle, body, !this.folded.has(name));
        this.app.workspace.requestSaveLayout();
      });
      icon(toggle, "chevron-down", "td-chevron");
      toggle.createSpan({ text: name });
      if (groupFocus === name) toggle.focus({ preventScroll: true });
      const body = group.createDiv({ cls: "td-children" });
      disclose(toggle, body, !this.folded.has(name));
      for (const item of children) {
        const el = button(body, item.name, "td-plain tree-item-self is-clickable td-list", () => this.plugin.open(item));
        icon(el, item.icon, "tree-item-icon");
        el.createSpan({ cls: "tree-item-inner", text: item.name });
        if (item.project) setTooltip(el, item.project);
        if (item.count) el.createSpan({ cls: "tree-item-flair", text: String(item.count) });
        if (movable(item)) this.plugin.drag.target(el, entry => ({
          mark: "into", apply: () => {
            void this.plugin.store.move(entry, { destination: item }).catch((error: unknown) => new Notice(message(error)));
          }
        }));
        this.links.set(el, item);
        if (focused && same(focused, item)) el.focus({ preventScroll: true });
      }
    }
    this.tree.scrollTop = scroll;
    this.highlight();
  }
}
