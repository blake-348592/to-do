import { moment, normalizePath } from "obsidian";
import type { App } from "obsidian";
import { DailyPaths, dailyConfig } from "./daily.ts";
import { message } from "./notebook.ts";

// The public Vault API exposes Markdown files. The core plugin's settings
// live in the vault configuration directory, which requires the adapter.
// Only read this single settings file. All note edits use the Vault or Editor.
export class DailyNotes {
  private app: App;
  private config = dailyConfig({});
  private paths = new DailyPaths(moment, this.config);
  private error = "";

  constructor(app: App) { this.app = app; }

  async reload() {
    const { adapter, configDir } = this.app.vault;
    const path = normalizePath(configDir + "/daily-notes.json");
    const before = JSON.stringify([this.config, this.error]);
    try {
      const raw: unknown = await adapter.exists(path) ? JSON.parse(await adapter.read(path)) : {};
      this.config = dailyConfig(raw);
      this.paths = new DailyPaths(moment, this.config);
      this.error = "";
    } catch (error) {
      this.error = "Cannot read Daily notes settings. " + message(error);
    }
    return before !== JSON.stringify([this.config, this.error]);
  }

  get scanFolder() { return this.error ? undefined : this.paths.scanFolder; }

  get template(): string { return this.config.template; }

  dayFor(path: string): string { return this.error ? "" : this.paths.date(path); }

  path(day: string, planner: string): string {
    if (this.error) throw new Error(this.error);
    const path = this.paths.path(day);
    if (path === planner) throw new Error("Choose separate paths for the daily note and the planner note.");
    return path;
  }

  async seed(day: string, path: string) {
    const { vault } = this.app;
    let initial = "";
    if (this.config.template) {
      const file = vault.getFileByPath(this.config.template);
      if (!file) throw new Error("Check the template path in Daily notes settings.");
      initial = this.paths.expand(await vault.cachedRead(file), day);
    }
    const folder = path.slice(0, path.lastIndexOf("/") + 1).replace(/\/$/, "");
    if (folder && !vault.getFolderByPath(folder)) await vault.createFolder(folder);
    return initial;
  }
}
