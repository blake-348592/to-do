import { Notice, Platform, Plugin, PluginSettingTab, TFile, normalizePath } from "obsidian";
import type { SettingDefinitionItem } from "obsidian";
import { TaskDrag } from "./drag.ts";
import { checkHeading } from "./daily.ts";
import { localDay, untilTomorrow } from "./dates.ts";
import { BatchEditor, TaskEditor } from "./editor.ts";
import { checkPath, message } from "./notebook.ts";
import { ListPicker, ListsView } from "./lists.ts";
import { destination, viewRequests } from "./navigation.ts";
import type { Destination } from "./navigation.ts";
import { Store } from "./store.ts";
import { draft, lists } from "./tasks.ts";
import { initial, readSettings } from "./settings.ts";
import { LISTS_VIEW, revealLists } from "./sidebar.ts";
import type { ListsSide } from "./sidebar.ts";
import { PlannerView, VIEW_TYPE } from "./view.ts";

function report(error: unknown) { new Notice(message(error)); }

class Preferences extends PluginSettingTab {
  private owner: ToDoPlugin;

  constructor(plugin: ToDoPlugin) {
    super(plugin.app, plugin);
    this.owner = plugin;
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      { name: "Planner note", desc: "Use a new Markdown path in an existing folder. Changing the path leaves the previous note in place.",
        control: { type: "text", key: "note", placeholder: "To Do.md", validate: checkPath } },
      { name: "Send Today quick entry to the daily note", desc: "Add a checkbox in today’s daily note and include daily notes in the planner. Turn off to capture in the planner note.",
        control: { type: "toggle", key: "todayToDaily" } },
      { name: "Daily note heading", desc: "Use a unique heading, such as Open or Tasks. New checkboxes go above its subheadings.",
        control: { type: "text", key: "dailyHeading", validate: checkHeading, placeholder: "Tasks" } },
      { name: "Discover tasks in notes", desc: "Show Markdown checkboxes from other notes in From notes, Inbox, All open and Logbook.",
        control: { type: "toggle", key: "discover" } },
      { name: "Included folders", desc: "Separate vault-relative folders with commas. Leave blank for all folders.",
        control: { type: "text", key: "includeFolders", placeholder: "Projects, Work" } },
      { name: "Excluded folders", desc: "Skip these folders and all subfolders, even if included above.",
        control: { type: "text", key: "excludeFolders", placeholder: "Templates, Archive" } },
      { name: "Opening list", control: { type: "dropdown", key: "openList", options: lists } },
      { name: "Task lists sidebar", desc: "Choose where task lists appear the next time you show them.",
        control: { type: "dropdown", key: "listsSide", options: { right: "Right", left: "Left" } } },
      { name: "Open task lists automatically", desc: "On desktop, show task lists when you use the ribbon button or the Open planner command. Turn off to use Show task lists manually.",
        control: { type: "toggle", key: "autoOpenLists" } },
      { name: "Recognize dates in quick entry", desc: "Try tomorrow at 2pm due next Friday.",
        control: { type: "toggle", key: "parseDates" } },
      { name: "Sort by time", desc: "Sort scheduled lists by time. Reordering a scheduled list switches to Markdown order.",
        control: { type: "toggle", key: "sortByTime" } },
      { name: "Group today by project", control: { type: "toggle", key: "groupToday" } }
    ];
  }

  override hide() {
    super.hide();
    this.owner.updateViews();
    void this.owner.store.refresh();
    void this.owner.store.rescan();
  }
}

export default class ToDoPlugin extends Plugin {
  override settings = { ...initial };
  store!: Store;
  readonly drag = new TaskDrag();
  current: Destination = destination(null, initial.openList);
  private pending?: number;
  private planner = viewRequests<Destination | undefined>(target => this.activate(target), report);
  private sidebar = viewRequests<ListsSide>(side => {
    const { workspace } = this.app;
    return revealLists(workspace, side, Platform.isDesktop ? workspace.getLeavesOfType(VIEW_TYPE) : []);
  }, report);
  private today = localDay();

  override async onload() {
    this.settings = readSettings(await this.loadData());
    this.current = destination(null, this.settings.openList);
    this.store = new Store(this.app, () => this.settings.note, () => this.settings, () => this.updateViews());
    this.register(() => {
      this.planner.cancel();
      this.sidebar.cancel();
      this.drag.stop();
      this.store.close();
      window.clearTimeout(this.pending);
    });
    await this.store.daily.reload();
    this.registerView(VIEW_TYPE, leaf => new PlannerView(leaf, this));
    this.registerView(LISTS_VIEW, leaf => new ListsView(leaf, this));
    const openPlanner = () => {
      this.open();
      if (Platform.isDesktop && this.settings.autoOpenLists) this.showLists();
    };
    this.addRibbonIcon("list-checks", "Open task planner", openPlanner);
    this.addCommand({ id: "open", name: "Open planner", callback: openPlanner });
    this.addCommand({ id: "show-lists", name: "Show task lists", callback: () => this.showLists() });
    this.addCommand({ id: "switch-list", name: "Switch list", callback: () => this.pickList() });
    const plannerCommand = (id: string, name: string, run: (view: PlannerView) => void, enabled = () => true) => {
      this.addCommand({ id, name, checkCallback: checking => {
        const view = this.app.workspace.getActiveViewOfType(PlannerView);
        if (!view || !enabled()) return false;
        if (!checking) run(view);
        return true;
      } });
    };
    plannerCommand("filter", "Filter current list", view => view.showFilter());
    plannerCommand("quick-entry", "Focus quick entry", view => view.focusEntry(),
      () => this.current.list !== "notes");
    plannerCommand("undo", "Undo task change", view => view.changeHistory(), () => this.store.history.canUndo);
    plannerCommand("redo", "Redo task change", view => view.changeHistory(true), () => this.store.history.canRedo);
    this.addCommand({ id: "notes", name: "Show tasks from notes", callback: () => this.open({ list: "notes", project: "" }) });
    this.addCommand({ id: "rescan", name: "Refresh tasks from notes", callback: () => this.store.rescan() });
    this.addCommand({ id: "open-daily", name: "Open today's daily note", callback: () => {
      void this.store.openDaily().catch((error: unknown) => new Notice(message(error)));
    } });
    this.addCommand({ id: "today", name: "Show today", callback: () => this.open({ list: "today", project: "" }) });
    this.addCommand({ id: "inbox", name: "Show inbox", callback: () => this.open({ list: "inbox", project: "" }) });
    this.addCommand({ id: "add-task", name: "Add task", callback: () => {
      new TaskEditor(this, draft("inbox", localDay())).open();
    } });
    this.addCommand({ id: "batch", name: "Add multiple tasks", callback: () => new BatchEditor(this).open() });
    this.addCommand({ id: "open-note", name: "Open planner note", callback: () => {
      void this.store.openNote().catch((error: unknown) => new Notice(message(error)));
    } });
    this.addCommand({ id: "capture-selection", name: "Create task from selection",
      editorCheckCallback: (checking, editor, view) => {
        const selection = editor.getSelection().trim();
        if (!selection || !view.file) return false;
        if (!checking) {
          const [first = "", ...rest] = selection.split(/\r?\n/);
          const link = this.app.fileManager.generateMarkdownLink(view.file, this.store.path);
          const task = { ...draft("inbox", localDay()),
            title: first.replace(/^[-*] (?:\[[ xX]\] )?/, ""),
            notes: [...rest, link].join("\n").trim() };
          new TaskEditor(this, task).open();
        }
        return true;
      }
    });
    this.addSettingTab(new Preferences(this));

    const { workspace, vault } = this.app;
    this.registerEvent(workspace.on("active-leaf-change", leaf => {
      if (leaf?.view instanceof PlannerView) this.select(leaf.view.target);
    }));
    const changed = (path: string) => {
      if (path !== this.store.path) return;
      window.clearTimeout(this.pending);
      this.pending = window.setTimeout(() => { void this.store.refresh(); }, 250);
    };
    this.registerEvent(vault.on("modify", file => changed(file.path)));
    const { index } = this.store;
    this.registerEvent(this.app.metadataCache.on("changed", (file, text, cache) => {
      if (vault.getFileByPath(file.path) === file) index.metadata(file, text, cache);
    }));
    this.registerEvent(vault.on("delete", file => { index.forget(file.path); changed(file.path); }));
    this.registerEvent(vault.on("rename", (file, old) => {
      index.forget(old);
      const current = this.store.path;
      if (current === old || current.startsWith(old + "/")) {
        const path = normalizePath(file.path + current.slice(old.length));
        if (!checkPath(path)) {
          this.settings.note = path;
          void this.saveData(this.settings).catch(() => new Notice("Could not save the new planner path. Check settings."));
          void this.store.refresh();
          void index.scan();
          return;
        }
      }
      if (file instanceof TFile) void index.read(file);
      else void index.scan();
      changed(old);
      changed(file.path);
    }));
    const editing = new Map<TFile, number>();
    this.register(() => { for (const timer of editing.values()) window.clearTimeout(timer); });
    const refreshEditor = (file: TFile | null) => {
      if (!file) return;
      changed(file.path);
      if (!index.accepts(file.path)) return;
      window.clearTimeout(editing.get(file));
      editing.set(file, window.setTimeout(() => {
        editing.delete(file);
        if (vault.getFileByPath(file.path) === file) this.store.refreshSource(file);
      }, 200));
    };
    this.registerEvent(workspace.on("editor-change", (_, view) => refreshEditor(view.file)));
    // A view can briefly expose an empty editor during file load, including
    // while processing metadata from the preceding write.
    this.registerEvent(workspace.on("file-open", refreshEditor));
    workspace.onLayoutReady(() => {
      this.registerEvent(vault.on("create", file => {
        changed(file.path);
        if (file instanceof TFile) void index.read(file);
      }));
      void index.scan();
      void this.store.refresh();
    });
    // Sleep until local midnight. Returning from sleep or a time zone
    // change also corrects the date without polling in the background.
    let midnight: number;
    const rollover = () => {
      window.clearTimeout(midnight);
      const now = new Date();
      midnight = window.setTimeout(rollover, untilTomorrow(now));
      const day = localDay(now);
      if (day === this.today) return;
      this.today = day;
      this.updateViews();
      void this.store.daily.reload().then(changed => {
        if (changed) {
          this.updateViews();
          return index.scan();
        }
      });
    };
    rollover();
    this.registerDomEvent(window, "focus", rollover);
    this.registerDomEvent(activeDocument, "visibilitychange", rollover);
    this.register(() => window.clearTimeout(midnight));
  }

  override onUserEnable() { this.open(); }

  override async onExternalSettingsChange() {
    this.settings = readSettings(await this.loadData());
    await this.store.refresh();
    await this.store.rescan();
    this.updateViews();
  }

  updateViews() {
    for (const type of [VIEW_TYPE, LISTS_VIEW]) {
      for (const { view } of this.app.workspace.getLeavesOfType(type)) {
        if (view instanceof PlannerView || view instanceof ListsView) view.refresh();
      }
    }
  }

  select(target: Destination) {
    this.current = target;
    for (const { view } of this.app.workspace.getLeavesOfType(LISTS_VIEW)) {
      if (view instanceof ListsView) view.highlight();
    }
  }

  showLists() {
    this.sidebar.request(this.settings.listsSide);
  }

  pickList() {
    new ListPicker(this, target => this.open(target)).open();
  }

  open(target?: Destination) {
    this.planner.request(target);
  }

  private async activate(target?: Destination) {
    const { workspace } = this.app;
    const recent = workspace.getMostRecentLeaf();
    let leaf = recent?.view instanceof PlannerView ? recent : workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE, active: true, state: target && { list: target.list, project: target.project } });
    } else if (leaf.isDeferred) await leaf.loadIfDeferred();
    if (!workspace.getLeavesOfType(VIEW_TYPE).includes(leaf)) return;
    await workspace.revealLeaf(leaf);
    const view = leaf.view;
    if (!(view instanceof PlannerView)) return;
    if (target) await view.navigate(target);
    if (leaf.view !== view || !workspace.getLeavesOfType(VIEW_TYPE).includes(leaf)) return;
    if (workspace.getActiveViewOfType(PlannerView) !== view) workspace.setActiveLeaf(leaf, { focus: true });
    this.select(view.target);
    if (Platform.isMobile && leaf.getRoot() === workspace.rootSplit) {
      workspace.leftSplit.collapse();
      workspace.rightSplit.collapse();
    }
    // Both views share this read. Layout restoration and vault events also keep the store current.
    void this.store.refresh().catch(report);
  }
}
