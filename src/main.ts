import { Notice, Plugin, PluginSettingTab, normalizePath } from "obsidian";
import type { SettingDefinitionItem } from "obsidian";
import { localDay } from "./dates.ts";
import { BatchEditor, TaskEditor } from "./editor.ts";
import { checkPath, message } from "./notebook.ts";
import { Store } from "./store.ts";
import { draft, lists } from "./tasks.ts";
import type { List } from "./tasks.ts";
import { PlannerView, VIEW_TYPE } from "./view.ts";

const initial = {
  note: "To Do.md", openList: "today", parseDates: true, groupToday: false, accent: "mint"
};

function readSettings(raw: unknown) {
  const settings = { ...initial };
  if (!raw || typeof raw !== "object") return settings;
  if ("note" in raw && typeof raw.note === "string") settings.note = raw.note;
  if ("openList" in raw && typeof raw.openList === "string" && Object.prototype.hasOwnProperty.call(lists, raw.openList)) {
    settings.openList = raw.openList;
  }
  if ("parseDates" in raw && typeof raw.parseDates === "boolean") settings.parseDates = raw.parseDates;
  if ("groupToday" in raw && typeof raw.groupToday === "boolean") settings.groupToday = raw.groupToday;
  if ("accent" in raw && typeof raw.accent === "string" && ["mint", "blue", "orange", "theme"].includes(raw.accent)) {
    settings.accent = raw.accent;
  }
  return settings;
}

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
      { name: "Opening list", control: { type: "dropdown", key: "openList", options: lists } },
      { name: "Recognize dates in quick entry", desc: "Try tomorrow at 2pm due next Friday.",
        control: { type: "toggle", key: "parseDates" } },
      { name: "Group today by project", control: { type: "toggle", key: "groupToday" } },
      { name: "Accent", control: { type: "dropdown", key: "accent",
        options: { mint: "Mint", blue: "Blue", orange: "Orange", theme: "Use theme" } } }
    ];
  }

  override hide() {
    super.hide();
    this.owner.updateViews();
    void this.owner.store.refresh();
  }
}

export default class ToDoPlugin extends Plugin {
  override settings = { ...initial };
  store!: Store;
  private pending?: number;
  private today = localDay();

  override async onload() {
    this.settings = readSettings(await this.loadData());
    this.store = new Store(this.app, () => this.settings.note, () => this.updateViews());
    this.register(() => {
      this.store.close();
      window.clearTimeout(this.pending);
    });
    this.registerView(VIEW_TYPE, leaf => new PlannerView(leaf, this));
    this.addRibbonIcon("list-checks", "Open task planner", () => this.open());
    this.addCommand({ id: "open", name: "Open planner", callback: () => this.open() });
    this.addCommand({ id: "today", name: "Show today", callback: () => this.open("today") });
    this.addCommand({ id: "inbox", name: "Show inbox", callback: () => this.open("inbox") });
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
    const changed = (path: string) => {
      if (path !== this.store.path) return;
      window.clearTimeout(this.pending);
      this.pending = window.setTimeout(() => { void this.store.refresh(); }, 250);
    };
    this.registerEvent(vault.on("modify", file => changed(file.path)));
    this.registerEvent(vault.on("delete", file => changed(file.path)));
    this.registerEvent(vault.on("rename", (file, old) => {
      const current = this.store.path;
      if (current === old || current.startsWith(old + "/")) {
        const path = normalizePath(file.path + current.slice(old.length));
        if (!checkPath(path)) {
          this.settings.note = path;
          void this.saveData(this.settings).catch(() => new Notice("Could not save the new planner path. Check settings."));
          void this.store.refresh();
          return;
        }
      }
      changed(old);
      changed(file.path);
    }));
    this.registerEvent(workspace.on("editor-change", (_, view) => { if (view.file) changed(view.file.path); }));
    workspace.onLayoutReady(() => {
      this.registerEvent(vault.on("create", file => changed(file.path)));
      void this.store.refresh();
    });
    this.registerInterval(window.setInterval(() => {
      const today = localDay();
      if (today === this.today) return;
      this.today = today;
      this.updateViews();
    }, 30000));
  }

  override onUserEnable() { this.open(); }

  override async onExternalSettingsChange() {
    this.settings = readSettings(await this.loadData());
    await this.store.refresh();
    this.updateViews();
  }

  updateViews() {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
      if (leaf.view instanceof PlannerView) leaf.view.refresh();
    }
  }

  private open(list?: List) {
    void this.activate(list).catch((error: unknown) => new Notice(message(error)));
  }

  private async activate(list?: List) {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE)[0];
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE, active: true });
    }
    await workspace.revealLeaf(leaf);
    if (list && leaf.view instanceof PlannerView) leaf.view.navigate(list);
    await this.store.refresh();
  }
}
