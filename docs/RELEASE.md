# To Do 0.4.0

Private test build for Obsidian 1.13.0 and later. The [installation guide](../README.md#try-the-plugin) explains how to try it in a separate vault. Back up the vault before upgrading. Keep your notes and saved plugin settings. Replace only the three installation files.

## Changes

- Today quick entry uses the daily note by default. Choose a unique heading in settings. Capture stays above child sections and stops if the destination changes while saving.
- The planner skips indented code and template scripts while retaining nested tasks. Renames preserve supported trailing Tasks and Dataview fields.
- Open editors, disk contents and target files are checked before a write. A missing planner prompts recovery. Unavailable files can be rescanned. An interrupted rename offers the unsaved title for copying until the tab closes.
- A first-run introduction and destination labels explain storage. Planner tabs remember collapsed sections and expanded details. Dragging by a handle no longer opens mobile quick actions.
- The benchmark covers large source and planner lists. Date formatting and Tomorrow counts reuse calendar calculations.

## Checks completed for this build

| Area | Evidence |
| --- | --- |
| Automated checks | 78 tests, Obsidian lint rules, production build and type checks with the 1.13.0 and 1.16.0 API definitions. |
| Upgrade | Generated the sample planner from each of 0.1.0, 0.2.0 and 0.3.0. Renamed and restored all eight tasks per file with byte-for-byte comparisons. Checked preference loading from each version. |
| macOS | Obsidian 1.16.2 in an isolated vault. Checked daily capture and undo, nested sections, code examples, changed files, title recovery, a damaged planner, open and closed note edits, reload, keyboard focus, light and dark appearance, and the Minimal theme. |
| Mobile emulation | Checked widths of 320, 390 and 820 pixels, the task editor, touch reordering, undo and swipe behavior. |
| Large vault | A synthetic note brought the test vault to 12,018 tasks. In one warm run the index was available 73 ms after beginning plugin enablement. All open mounted 80 rows initially. Filtering reached the last generated item. This measures plugin reload on one machine. |
| Data processing | One Node benchmark with 12,000 planner and 12,000 source tasks reported 32 ms for source indexing, 26 ms for planner parsing and about 8.3 MiB of additional retained heap. Timing varies by runtime, machine and vault. |
| Other plugins | Markdown fixtures cover Tasks emoji fields, Dataview inline fields, Templater blocks and a nested date format shared with Periodic Notes. To Do reads the core Daily notes configuration. |

## Before public distribution

Use a disposable vault with backups. Record host, device and plugin versions for each run.

- [ ] Open the plugin in Obsidian 1.13.0 and current Windows and Linux desktop apps. Complete the [smoke test](DEVELOPMENT.md#smoke-test) and compare original notes after undo.
- [ ] Test on a physical iPhone, iPad and Android device. Check screen rotation, the soft keyboard, large type, screen reader navigation, touch and hardware keyboard focus.
- [ ] Run Obsidian Sync on two test devices. Edit the same task and different tasks, go offline, reconnect and verify conflict recovery with both copies. The automated tests simulate competing writers on one vault. They cannot predict remote conflict resolution.
- [ ] Measure cold launch, memory and battery on real mobile hardware with 10,000 or more tasks. Compare against the same vault with the plugin disabled.
- [ ] Enable Tasks, Dataview, Templater and Periodic Notes individually and together. Confirm their own commands, queries, templates and recurring task actions in the shared vault. Avoid duplicate daily note creation.
- [ ] Confirm the distribution license with the owner. Recheck directory name and ID availability, policies and release assets before any public submission.
