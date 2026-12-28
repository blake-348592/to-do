# To Do 0.9.2

To Do 0.9.2 supports Obsidian 1.13.0 and later. Your notes, existing preferences and Today capture destination stay in place.

## Changes in 0.9.2

- On desktop, click **Open task planner** in the ribbon or run **To Do: Open planner** to show the planner and Task lists together. The lists open in the right sidebar by default.
- In **Settings → To Do**, set **Task lists sidebar** to **Left** or **Right**. The next time you show the lists, the sidebar tab moves with its folded groups. Separate tabs in the main workspace and pop-out windows stay where you put them.
- Turn off **Open task lists automatically** to use the list icon in the planner header or **To Do: Show task lists**. On mobile, the drawers stay closed until you open them.
- The planner keeps keyboard focus when you open it from another pane. Rapid list selections and restored tabs finish on the last list you chose. The planner and sidebar share a single read of the planner note when you open them together.

## Upgrade from 0.9.1

Back up the vault and disable To Do. Download `main.js`, `manifest.json` and `styles.css` from [release 0.9.2](https://github.com/blake-348592/to-do/releases/tag/0.9.2). Replace only those files in the existing `to-do` plugin folder. Leave `data.json` and all notes in place, then re-enable To Do. To roll back, repeat these steps with the [0.9.1 files](https://github.com/blake-348592/to-do/releases/tag/0.9.1). For a new installation, see the [installation guide](../README.md#try-the-plugin).

## Checks for 0.9.2

| Area | Result |
| --- | --- |
| Build | 114 automated tests, Obsidian lint rules, production build, benchmark and type checks against the 1.13.0 and 1.16.0 APIs passed. |
| Desktop | Tested both sides, manual opening, saved preferences, collapsed groups, split panes, interrupted moves, rapid selections and restored workspaces in Obsidian 1.16.2 on macOS. |
| Mobile emulation | Checked that the planner opens with both drawers closed. Opened Task lists manually on each side and selected Upcoming and Inbox. |

During testing, Obsidian's Outline pane logged a null-path error when closing tabs under the pointer. The same error occurred with To Do disabled and only built-in views open.

## Changes in 0.9.1

- Folder scans start in the folders you select and skip excluded subfolders. With discovery off, Today checks just the configured daily folder and date levels. Turn off Today capture to daily notes as well to skip folder scans.
- If a rename conflicts with another edit, **Select unsaved title** highlights the draft. Use your device’s **Copy** command to keep it. The plugin no longer accesses the clipboard.
- Quick entry stays mounted as the pane changes height. Mobile controls, drag handles and inline editing respond directly to the current view state.
- Daily Notes uses explicit date and time types and checks the calendar functions provided by Obsidian.
- To Do now uses the [MIT license](../LICENSE). The [build workflow](../.github/workflows/check.yml) produces GitHub attestations for all three installation files after a successful build on `main`. See [verification instructions](DEVELOPMENT.md#packaging).

## Checks for 0.9.1

| Area | Result |
| --- | --- |
| Build | 97 automated tests, Obsidian lint rules, production build and type checks against the 1.13.0 and 1.16.0 APIs. The dependency audit found no known vulnerabilities. |
| Daily Notes | The date code passed type-aware lint with and without Moment’s transitive declarations. Nested dates, leap days, exclusions and planner-only mode have automated coverage. |
| Desktop | Upgraded a test vault in Obsidian 1.16.2 on macOS. Verified 18 tasks with selected folders, 10 with daily notes only and 8 with both options off. Tested draft recovery and **Back to top** with more than 12,000 tasks. |
| Mobile emulation | Rotated between 320 × 640 and 740 × 325 with a draft selected. Text, selection and focus survived. Today capture and undo restored the daily note byte for byte. |

## Changes in 0.9.0

The 0.9.0 release includes the 0.5.0 changes below. It releases cached search text when a filter closes and avoids a redundant redraw if the first metadata update after a file move matches the parsed rows.

## Changes in 0.5.0

- Large lists keep up to 144 rows loaded. Scrolling preserves the first visible task. Collapsed sections skip hidden rows and still participate in search.
- The index skips unchanged note events. Filters reuse search text, scheduled lists skip unnecessary sorting and the clock wakes at local midnight or on resume.
- Short windows scroll the quick-entry area with the task list. Narrow panes have undo and redo controls. The task editor offers shortcuts for common start dates and deadlines.
- Each list and project holds its own draft while the tab is open. Today keeps the daily note as the default and allows a single capture to the planner note.

## Earlier checks for 0.9.0

| Area | Evidence |
| --- | --- |
| Build | 88 automated tests, Obsidian lint rules, production build and type checks against the 1.13.0 and 1.16.0 API definitions. |
| Upgrade | Preference fixtures for 0.1.0 through 0.5.0. In a live upgrade from 0.5.0, a daily task, expanded details and a collapsed section survived. After removing the test task, both notes and the settings file matched their original bytes. |
| Desktop | Obsidian 1.16.2 on macOS. Checked scrolling in both directions, an inline draft and text selection, folded sections and the last result in a 12,018-task vault. |
| Mobile emulation | Portrait widths of 320, 390 and 820 pixels, a 740 × 325 landscape view, separate drafts, one-time capture destinations, duplicate submissions, date shortcuts, undo and redo. |
| Compatibility | Markdown fixtures for Tasks, Dataview, Templater and Periodic Notes. The plugin uses the core Daily notes configuration. |

### In-app performance sample

A single test vault contained 12,018 tasks. In All open, load six additional batches, refresh the view, then send five identical metadata events for the note containing 12,000 tasks. These figures describe individual runs on the same Mac. The final 0.9.0 run followed a file move. They do not predict performance on another device.

| Measurement | 0.4.0 | 0.5.0 | 0.9.0 |
| --- | ---: | ---: | ---: |
| Rows mounted after six batches | 560 | 144 | 144 |
| Time inside the view refresh | 87 ms | 26 ms | 23 ms |
| Five repeated metadata events | 71 ms | 4 ms | 7 ms |
| Extra view refreshes from those events | 1 | 0 | 0 |

The separate Node benchmark uses 12,000 planner tasks and 12,000 source tasks. In sample runs it retained 9.6 MiB in 0.5.0 and 8.4 MiB after clearing the filter in 0.9.0. These numbers cover synthetic task processing and exclude the Obsidian interface.

## Remaining device and integration checks

Use a disposable vault with backups. Record host, device and plugin versions for each run.

- [ ] Open the plugin in Obsidian 1.13.0 and current Windows and Linux desktop apps. Complete the [smoke test](DEVELOPMENT.md#smoke-test) and compare original notes after undo.
- [ ] Test on a physical iPhone, iPad and Android device. Check screen rotation, the soft keyboard, large type, screen reader navigation, touch and hardware keyboard focus.
- [ ] Run Obsidian Sync on two test devices. Edit the same task and different tasks, go offline, reconnect and verify conflict recovery with both copies. The automated tests simulate competing writers on one vault. They cannot predict remote conflict resolution.
- [ ] Measure cold launch, memory and battery on real mobile hardware with 10,000 or more tasks. Compare against the same vault with the plugin disabled.
- [ ] Enable Tasks, Dataview, Templater and Periodic Notes individually and together. Confirm their own commands, queries, templates and recurring task actions in the shared vault. Avoid duplicate daily note creation.
