# Developing To Do

The plugin ID and installation folder are both `to-do`. The [manifest](../manifest.json) targets Obsidian 1.13.0 because To Do uses [declarative settings](https://docs.obsidian.md/plugins/ui/settings). The runtime imports only the Obsidian API. It uses browser APIs for dates, identifiers and UI.

## Local checks

Use Node.js 22.18+ for built-in TypeScript support in the tests and demo script. Run these commands from the repository root.

```sh
npm ci
npm run check
npm run benchmark
npm run demo
```

- `npm run check` runs [Obsidian's ESLint rules](https://github.com/obsidianmd/eslint-plugin), the Node test suite, TypeScript checks and the production bundle.
- `npm run demo` builds and copies the three installable files to `test-vault/.obsidian/plugins/to-do/`. It creates a dated sample note only if the note is absent. Enable the plugin in this test vault. See [Build a plugin](https://docs.obsidian.md/plugins/build).
- `npm run dev` watches the source files and rebuilds `main.js` with an inline source map. Refresh the plugin in your test vault after copying changes. Distribute only the production build.

### Minimum API and automation

To check the supported API independently of the current SDK, install the minimum types into a separate directory and run the second TypeScript configuration.

```sh
npm install --prefix node_modules/.minimum --ignore-scripts --no-save obsidian@1.13.0
node node_modules/typescript/bin/tsc --noEmit -p tsconfig.minimum.json
```

The GitHub Actions workflow checks the build, tests, synthetic benchmark and minimum API on Linux, macOS and Windows. It retains only the three installable files from the Linux build for seven days. Build and test jobs have read-only access. On a push to `main`, after all platforms pass, a separate job attests the three Linux build files. Only this job can request a signing token and write attestations and artifact metadata. It downloads the tested files without checking out or executing the plugin. The [release report](RELEASE.md) tracks in-app checks.

The development-only `minimatch` override replaces the 9.x dependency used by `eslint-plugin-n`. Recheck the override when upgrading Obsidian’s lint configuration.

## Code map

| File | Responsibility |
| --- | --- |
| [settings.ts](../src/settings.ts) | Reads older preferences, preserves explicit destinations and applies first-run defaults. |
| [main.ts](../src/main.ts) | Registers [commands](https://docs.obsidian.md/plugins/ui/commands), settings, the ribbon, workspace views, file events and day rollover. Uses [component cleanup](https://docs.obsidian.md/plugins/guides/lifecycle-management) and queries the workspace for live views. |
| [view.ts](../src/view.ts) and [editor.ts](../src/editor.ts) | Render the [planner view](https://docs.obsidian.md/plugins/ui/views), menus and task forms. User input goes into text nodes or form values. |
| [navigation.ts](../src/navigation.ts) and [lists.ts](../src/lists.ts) | Validate saved destinations and populate the sidebar and list switcher from the same set of counts. |
| [sidebar.ts](../src/sidebar.ts) | Reveals Task lists in the selected sidebar and preserves the tab's state when switching sides. |
| [controls.ts](../src/controls.ts) and [styles.css](../styles.css) | Provide scoped keyboard controls and use Obsidian's [typography](https://docs.obsidian.md/css/typography) and theme variables. |
| [window.ts](../src/window.ts) | Limits the visible list to three 48-row pages. Empty dates and collapsed sections take one position each. |
| [quick-entry.ts](../src/quick-entry.ts) | Keeps each tab’s drafts, literal wording and one-time capture destinations in memory. |
| [agenda.ts](../src/agenda.ts) and [tasks.ts](../src/tasks.ts) | Select, group and sort tasks. Validate capture, repeat copies, steps and search filters. |
| [dates.ts](../src/dates.ts) | Derives today from the device clock. Performs calendar arithmetic at UTC noon to avoid daylight saving offsets. |
| [notebook.ts](../src/notebook.ts) | Parses only the bounded Markdown section and validates existing data before edits. Compares the original task block with the latest text. |
| [drag.ts](../src/drag.ts) and [moves.ts](../src/moves.ts) | Capture mouse, touch and pen events. Validate moves and reorder Markdown blocks while protecting source boundaries. |
| [indexer.ts](../src/indexer.ts), [sources.ts](../src/sources.ts) and [markdown.ts](../src/markdown.ts) | Use metadata cache positions, folder scope and guarded source snapshots. Yield between batches and ignore outdated reads. |
| [daily-notes.ts](../src/daily-notes.ts), [daily.ts](../src/daily.ts) and [schedule.ts](../src/schedule.ts) | Read the core Daily notes settings under `vault.configDir`, resolve paths with Obsidian's Moment API, render template placeholders and preserve schedule overrides. |
| [store.ts](../src/store.ts) | Queues per-vault reads and writes. Uses the open Markdown editor for a range replacement or [Vault.process](https://docs.obsidian.md/plugins/vault) for an atomic background edit. Updates history after a successful write. |

## Smoke test

1. Enable To Do in the demo vault. Verify Today shows the checklist, two daytime tasks and an evening task. Select the checklist count and toggle a step.
2. Enter `Prepare labels tomorrow 2pm due in 3 days #studio`. Verify the preview, Tomorrow, Upcoming, the deadline and the `#studio` filter. Try an invalid date order and confirm nothing is added.
3. Open **Add multiple tasks** and save two lines. Undo once, then redo. Open a task, change the title and cancel. Check the note for the original text.
4. Finish the daily task in Today. Find the new copy in Tomorrow, reopen the finished item in Logbook and complete it again. Verify one successor. Move the task to Trash and restore it.
5. Select text in another test note and run **Create task from selection**. Confirm the link and original selection. Edit the planner note directly and verify the list refreshes. Save a stale editor after changing the same task in the note and check that it refuses the write.
6. Rename the planner note inside Obsidian. Check the plugin path, then reload the plugin and check that saved tasks are present. Switch to a new path and add the first task to create a separate note.
7. With the planner open, change the interface font, text font, font size and accent in Appearance. Check native tags, checkboxes, buttons, title, task text and date controls in light, dark and a community theme. Check that the status bar clears quick entry.
8. On desktop, check Task lists and navigation.
   - Click **Open task planner** in the ribbon. Check that Task lists opens on the right and the planner stays active. Fold a group, collapse the sidebar and repeat. Switch **Task lists sidebar** to **Left** and run **Open planner**. Check for a single sidebar tab with the same folded group.
   - Turn off **Open task lists automatically**, collapse the sidebar and verify the ribbon leaves it closed. Run **Show task lists** and switch to a project. Check the active row, Back, Forward and the searchable switcher. Confirm that typing a tag filters tasks, Escape clears it and saving a task returns keyboard focus.
   - With automatic opening on, dock the planner beside Task lists in the same tab group. Click the ribbon button and verify both views stay visible. Open a separate Task lists tab in the main workspace and confirm that changing sides leaves it in place.
   - Restore a workspace with Upcoming behind a note and run **Show inbox**. Check that Inbox stays selected after the tab loads. Switch lists quickly and check that the last selection wins.
9. Add more than 160 tasks in a batch. Scroll to the end and edit a task. Check the visible row, scroll position and counts after undo and redo.
10. In [mobile emulation](https://docs.obsidian.md/plugins/mobile), try a 320-pixel and a 390-pixel viewport. Check the navigation bar, date picker, scrolling form and save button. Repeat these checks on physical devices.
11. Rename a task with Enter, cancel with Escape and check an empty title. Drag a task above a sibling, into Tomorrow, then onto a different Upcoming day. Verify the Markdown and undo each edit.
12. Enable discovery with included and excluded folders. Check duplicate task names, code fences, custom statuses, nested tasks, folder renames and source links. Test completion and renaming with the source open and closed. Change a sibling during an edit and confirm the stale write fails.
13. Configure a Daily notes folder, a nested date format and a template with Tasks and Journal sections. Capture a plain task and one with a future date in Today. Check both original lines, schedule, journal content, undo, reload and the alternate planner destination. Repeat with discovery off and verify that unrelated notes stay out.
14. Start from a blank setup. Dismiss the introduction, fold a group in each pane, expand a checklist and reopen the workspace. Verify the stored controls and the destination label for Today, Inbox and the task editor.
15. Use a test copy of the planner. Move it outside the vault, reload and confirm that adding a task will not silently replace it. Restore it and reload again. Change a source line in another editor while renaming a task, then verify that **Select unsaved title** selects the entire draft and the system Copy command works.
16. On a phone, drag the first task down using its grip. Confirm the command palette stays closed, and a swipe elsewhere still scrolls. Test the on-screen keyboard, rotated screen and largest supported text setting.
17. Fill one section with 12,000 tasks. Load six pages, reverse direction and check the top visible task. Confirm at most 144 rows are mounted, then collapse the section and filter for its last task. Clear the filter and verify the section remains folded.
18. Start separate drafts in Today, Inbox and two projects. Save one Today task to the planner. Confirm the next capture returns to the daily note. Try undo and redo in a narrow pane and rotate between portrait and landscape.
19. Open the Start and Deadline calendar shortcuts. Choose Tomorrow and In a week, then clear the deadline. Check that clearing the date also clears its time.

With the [Obsidian CLI](https://obsidian.md/help/cli) enabled and the demo vault open, run

```sh
obsidian vault=test-vault dev:debug on
obsidian vault=test-vault plugin:reload id=to-do
obsidian vault=test-vault command id=to-do:today
obsidian vault=test-vault dev:errors
obsidian vault=test-vault dev:dom selector=".td-rows" text
obsidian vault=test-vault dev:console level=error
obsidian vault=test-vault dev:debug off
```

## Packaging

The repository contains source, the lockfile, tests, documentation and plugin metadata. Build output, local data and the test vault are ignored. For a manual install, copy the production `main.js`, `manifest.json` and `styles.css` together into a folder named `to-do`.

Before release, review the [MIT license](../LICENSE), [developer policies](https://docs.obsidian.md/community-directory/developer-policies), [plugin guidelines](https://docs.obsidian.md/plugins/releasing/guidelines) and [submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins). Keep package and manifest versions aligned. Update [versions.json](../versions.json) for compatibility changes.

Download the `to-do` artifact from a successful `main` build. Compare each file with a clean build from the same commit. Run the following commands from the repository with `files` pointing to the extracted artifact. The [GitHub CLI](https://cli.github.com/manual/gh_attestation_verify) checks the repository, workflow and source commit.

```sh
set -eu
files=dist/to-do
repo=blake-348592/to-do
commit=$(git rev-parse HEAD)
for file in main.js manifest.json styles.css; do
  cmp "$file" "$files/$file"
  gh attestation verify "$files/$file" --repo "$repo" \
    --signer-workflow "$repo/.github/workflows/check.yml" \
    --source-digest "$commit" --deny-self-hosted-runners
done
```

The [submission guide](https://docs.obsidian.md/plugins/releasing/submit-plugin) describes how to publish the three individual assets on a GitHub release tagged with the exact manifest version and submit the plugin for review. No build or test command publishes anything.
