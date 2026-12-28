# To Do 0.9.0

Private release candidate for Obsidian 1.13.0 and later. The [installation guide](../README.md#try-the-plugin) explains how to try it in a separate vault. Back up the vault before upgrading. Keep your notes and saved plugin settings. Replace only the three installation files.

## Release candidate

The 0.9.0 package includes the 0.5.0 changes below. It releases cached search text when a filter closes and avoids a redundant redraw if the first metadata update after a file move matches the parsed rows. The task format and settings require no migration.

To upgrade, disable To Do in a test vault, copy `main.js`, `manifest.json` and `styles.css` into the existing `to-do` folder, then enable it. Keep the existing `data.json`. For rollback, apply the same steps with the 0.5.0 files. Keep backups of the notes and settings before testing either build.

## Changes in 0.5.0

- Large lists keep up to 144 rows loaded. Scrolling preserves the first visible task. Collapsed sections skip hidden rows and still participate in search.
- The index skips unchanged note events. Filters reuse search text, scheduled lists skip unnecessary sorting and the clock wakes at local midnight or on resume.
- Short windows scroll the quick-entry area with the task list. Narrow panes have undo and redo controls. The task editor offers shortcuts for common start dates and deadlines.
- Each list and project holds its own draft while the tab is open. Today keeps the daily note as the default and allows a single capture to the planner note.

## Checks completed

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

## Before public distribution

Use a disposable vault with backups. Record host, device and plugin versions for each run.

- [ ] Open the plugin in Obsidian 1.13.0 and current Windows and Linux desktop apps. Complete the [smoke test](DEVELOPMENT.md#smoke-test) and compare original notes after undo.
- [ ] Test on a physical iPhone, iPad and Android device. Check screen rotation, the soft keyboard, large type, screen reader navigation, touch and hardware keyboard focus.
- [ ] Run Obsidian Sync on two test devices. Edit the same task and different tasks, go offline, reconnect and verify conflict recovery with both copies. The automated tests simulate competing writers on one vault. They cannot predict remote conflict resolution.
- [ ] Measure cold launch, memory and battery on real mobile hardware with 10,000 or more tasks. Compare against the same vault with the plugin disabled.
- [ ] Enable Tasks, Dataview, Templater and Periodic Notes individually and together. Confirm their own commands, queries, templates and recurring task actions in the shared vault. Avoid duplicate daily note creation.
- [ ] Confirm the distribution license with the owner. Recheck directory name and ID availability, policies and release assets before any public submission.
