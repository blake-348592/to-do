# To Do

Plan your day in Obsidian. Capture a task in one line, give it a start date and a separate deadline, then check it off from the planner or its Markdown note.

**Version 0.9.2** supports Obsidian 1.13.0 and later. It works offline and stores tasks in your vault.

| Today on desktop | Upcoming in mobile emulation |
| --- | --- |
| <img src="docs/today.png" width="650" alt="Today with an expanded checklist and Task lists in the right sidebar"> | <img src="docs/upcoming.png" width="232" alt="Light theme with Upcoming dates and quick entry above the mobile toolbar"> |

See [what changed in 0.9.2](docs/RELEASE.md) for the upgrade notes, test results and remaining device checks.

## Try the plugin

Start with a separate vault. Download `main.js`, `manifest.json` and `styles.css` from the [0.9.2 release](https://github.com/blake-348592/to-do/releases/tag/0.9.2) and place the three files in a folder named `to-do`.

1. Put the folder in your test vault's plugin directory. The default path is `.obsidian/plugins/to-do/`.
2. Reload Obsidian. In **Settings → Community plugins**, enable community plugins for this vault, then switch on **To Do**.
3. Click **Open task planner** in the ribbon or run **To Do: Open planner** in the command palette. On desktop, [Task lists](#make-it-your-own) opens on the right. Choose a list or project there, or select the current list name in the planner.

To build a sample vault from this repository, use Node.js 22.18 or later. From the repository root, run

```sh
npm ci
npm run demo
```

Open `test-vault` as a vault and enable **To Do** there. The demo adds fictional tasks on the first run. Running it again updates the plugin files and keeps your note.

## Where tasks live

| Action | Destination |
| --- | --- |
| Quick entry in Today | Today's daily note, under `## Tasks` by default |
| Quick entry in other lists | The planner note, initially `To Do.md` |
| New task, Add multiple tasks or Create task from selection | The planner note |
| Edit or complete a task found in a note | The original checkbox in that note |

The label beside quick entry shows where the task will be saved. When daily capture is on, select the arrow beside the label and choose **Planner note for this task** to make a one-time exception. After a successful save or Escape, Today returns to the daily note. Each list and project keeps its own unfinished entry until you close the tab.

On a phone or in a narrow pane, **Undo** and **Redo** appear beside the destination. In short landscape views, quick entry scrolls with the list near the top of the pane.

The task editor shows the planner path beside its actions. The first time you open the planner, **Got it** dismisses the introduction.

**Upgrading from 0.1.0 through 0.5.0** keeps your tasks and preferences in place. Replace only the three plugin files, leave `data.json` and your notes in place, then reload the plugin. Older installations without a Today preference use daily capture. To keep capturing in the planner note, turn off **Send Today quick entry to the daily note** in **Settings → To Do**.

### Daily notes

Type `Review the mockups #design` in Today and press Enter. Run **To Do: Open today's daily note** to see the resulting `- [ ] Review the mockups #design`. A daily checkbox inherits the note's date. Open tasks carry forward into Today without being copied. Capturing `Review tomorrow` puts the checkbox in today's note and shows it in Tomorrow.

To Do reads the [Daily notes](https://help.obsidian.md/plugins/daily-notes) folder, date format and template settings. With no custom settings it uses `YYYY-MM-DD.md` at the vault root. A missing note is created on capture or when you explicitly open it. A configured template is applied on creation with basic title, date and time substitutions. Use a format that identifies a single day. Template scripts are not executed.

Set **Settings → To Do → Daily note heading** to the text of a unique heading such as `Open tasks`. Omit the `#` symbols. To Do places the new checkbox before child headings such as **Completed**. If the heading is missing, To Do adds it at the end. If two headings match, the entry stays in the input so you can choose a unique heading and retry.

### Tasks from other notes

Discovery is off by default. Turn on **Settings → To Do → Discover tasks in notes** to include other Markdown notes. With no included folders specified, discovery searches all visible folders. Limit the search with **Included folders** and **Excluded folders**, using comma-separated paths such as `Work, Home/Projects`. Exclusions also apply to daily notes. The dedicated planner and configured daily template are skipped. Daily notes are included separately when Today capture uses them. With discovery off, To Do looks for daily notes only in the configured folder and at the depth required by its date format. Turn off both options to skip folder scans.

Run **To Do: Show tasks from notes** to see open checkboxes grouped by path. Select the filename beneath a task to jump to its line. Changes in the original note update the planner. Use **Refresh tasks from notes** after changing Daily notes settings or to rebuild the index.

Standard `[ ]`, `[x]` and `[X]` list items are supported, including nested tasks. Custom statuses, indented and fenced code, frontmatter, Templater expressions and commented examples are skipped. Common Tasks emoji fields and Dataview inline fields following the title remain visible and are preserved on rename. Edit these fields directly in the note. Checking a box changes its status only. To Do does not run another plugin’s recurrence or completion actions.

### Recovering an edit

- If another editor changes a note while you rename a task, choose **Select unsaved title**, then use your device’s **Copy** command before closing the tab. To Do has no direct clipboard access. Select **Reload tasks**, check the latest text and reapply the change. Quick entry keeps its text when a save fails.
- If a note is unavailable, restore access or let sync finish, then select **Reload tasks**. For an open note that differs from disk, review both copies before saving. A stale undo cannot overwrite a newer version.
- If the remembered planner disappears, restore the note or select its current path in settings. **Create empty planner** starts a blank note at the missing path. It cannot recover the old tasks. For invalid planner markup, use **Review planner note** and check the reported line or section markers.

## Editing and organizing

- **Rename** by selecting a title. Edit the text and tags together. Enter or the checkmark saves. Escape or the × button cancels.
- **Move** by dragging the grip to a list or project in the Task lists pane. You can also use **Move to…** from a task's menu. Assigning a project or date keeps the task in its original file.
- **Reschedule** by dropping on a day in Upcoming. This changes the start date when that date placed the task there, or the deadline when that is the next event. A move that puts the deadline before the start is rejected.
- **Reorder** by dragging above or below another task in the same section, or choose **Move up** or **Move down**. Reordering a time-sorted list switches the planner to Markdown order. Restore chronological sorting with **Settings → To Do → Sort by time**.
- **Keep Markdown structure intact** by reordering only adjacent top-level bullet tasks in the same source note. Use the note editor for nested, numbered or separated lists. Planner tasks move together with their notes and steps.

## Make it your own

Obsidian remembers the list, collapsed sections and expanded task details in each planner tab. The Task lists pane remembers collapsed groups. Search text and unsaved titles stay in memory.

**Settings → Appearance** controls the planner's theme, accent and fonts. Task titles, steps, notes and quick entry use your text font and size. Menus, list navigation and task details such as dates use the interface font. If you upgraded from 0.1.0, the old plugin accent is ignored. Your planner note needs no conversion.

- **Switch lists** by selecting the list name or running **To Do: Switch list**. Type part of a list or project name and press Enter. Obsidian's Back and Forward actions revisit lists in the same tab.
- **Choose a sidebar** in **Settings → To Do → Task lists sidebar**. On desktop, the ribbon button and **To Do: Open planner** show Task lists on the right by default. Choose **Left** to move the tab the next time you show it. Folded groups stay folded when you switch sides.
- **Open lists manually** by turning off **Open task lists automatically** in **Settings → To Do**. Use the list icon in the planner tab header or run **To Do: Show task lists**. On mobile, task lists always open manually so the planner stays visible.
- **Filter** with the search icon or select a tag. Select the tag again to remove it from the filter. Matches inside collapsed sections appear automatically. Press Enter to focus the first match. Use **Done** or Escape to clear the search and restore folded sections.
- **Browse long lists** by scrolling or using Show earlier tasks and Show more tasks. After scrolling several pages, **Back to top** returns to the start.
- **Set your own shortcuts** in **Settings → Hotkeys**. Search for To Do. The commands for quick entry, filtering, undo and redo apply while the planner is active.

## Plan a week

- **Capture** using quick entry in Today. Try `Send proofs tomorrow 2p due in 3 days at 4p #studio`. The preview shows the two dates. Select **Keep wording** to save the phrase literally. Press Enter to save.
- **Schedule** a planner task from its **… → Edit task** menu. Set a start, deadline, evening flag or repeat. The calendar beside Start or Deadline offers Today, Tomorrow, In a week and Clear date and time. Press ⌘ Enter on macOS or Ctrl Enter on Windows and Linux to save from a multiline field. Dates and times organize the lists. They do not trigger system notifications.
- **Organize** by entering a project, such as `Studio / Exhibition`, and a heading, such as `Prints`. Open projects appear in the sidebar. Add space-separated tags to the title and use the filter to combine exact tags with words from titles, notes, projects, headings or steps.
- **Break down work** with one step per line. Pasted Markdown checkboxes keep their checked state. Select the checklist count on the task to check off individual steps. Use `[[Note]]` links in the notes field to open related material.
- **Finish** with the checkbox. Completed tasks go to Logbook. Uncheck a task there to reopen it. The menu for a planner task can duplicate it, reschedule it, show it in the note or move it to Trash. Restoring a trashed task keeps its previous state.
- **Undo** or redo a planner action from the tab menu or with the curved arrows beside the search button in wide panes. A batch or a completion with a repeat counts as one edit. The last 20 changes are available until the note changes elsewhere, you switch planner notes or the plugin reloads.

### Choosing a list

| List | What appears |
| --- | --- |
| Inbox | Unfiled tasks awaiting a start date or list |
| Today | Open tasks that have started or are due, including overdue work. Evening tasks stay together. |
| Tomorrow | Tasks starting or due tomorrow |
| Upcoming | The next seven days plus later plans. Each task appears on its next future start or deadline. Use **+** beside a date to plan for it. |
| Anytime and Someday | Available work and deferred ideas, grouped by project |
| Deadlines | Open tasks grouped by deadline |
| Repeating | Current repeat rules, grouped by frequency |
| All open | Every active task, including deferred ones |
| From notes | Open checkboxes grouped by their source notes |
| Logbook and Trash | Finished tasks and recoverable planner tasks, respectively |

Quick entry uses the current list or project as a starting point. A typed date can move the new task to another list. English date phrases include `today`, `tonight`, `tomorrow`, `next fri`, `in 3 days`, `2w`, `1mo` and `2028-02-29`. Append `2pm` or `14:00` to a date for a time. Put `due` before a deadline.

### Repeats

Choose daily, weekdays, weekly, monthly or yearly and set the interval. When you complete a task **in the planner**, To Do creates its next copy with fresh checklist steps. The default schedule counts from the previous start. **Count from completion** counts from the day you finish. Deadlines retain their distance from the start. Reopening and finishing an occurrence again keeps the existing successor.

Checking a box directly in Markdown changes its status only. Use the planner for automatic repeat copies and completion dates. The plugin creates one copy per completion and does not run background schedules.

### Command palette

Search for **To Do** to open the planner, show Today or Inbox, add a task, add multiple tasks or open the planner note. **Create task from selection** appears when text is selected in a Markdown editor. It copies the first line to the title and includes the remaining lines and a link to the source in the notes. The original selection stays in place.

## Storage and privacy

The first task saved to the planner creates `To Do.md` in the vault root. **Settings → To Do** lets you choose a different Markdown path in an existing folder, set the opening list, group Today by project and control date recognition. Changing the path switches notes. It leaves the old note in place. Renaming the planner note in Obsidian while the plugin is enabled updates the path.

In the dedicated planner note, only the section between `%% to-do:begin %%` and `%% to-do:end %%` belongs to the planner. A note with missing or duplicate markers is protected from writes. If a different note already uses the default name, choose an unused filename in settings.

You can edit checkbox titles or add plain `- [ ]` tasks between the markers. Keep each `%%to-do …%%` comment with its task. These comments store IDs, dates, project details and repeat rules. Keep free-form Markdown outside the markers. If the planner reports a malformed line, review that line in source mode before editing again.

Other notes keep their original Markdown structure. A title edit replaces just the title, and completion changes the checkbox status. Scheduling or assigning a project can add a hidden `%%to-do-schedule …%%` comment to the original line. Keep this comment if you want to retain those details. The full task editor, checklist builder, repeats and Trash are for dedicated planner tasks.

The in-memory index references the text of notes that contain tasks. Undo checks the original file path and contents before applying a change. Undoing the first capture in a new daily note leaves the file and any template content in place.

Tasks, including Trash, remain readable in the vault after disabling To Do. The plugin stores preferences through Obsidian, remembers the last planner path in vault-specific local storage on this device and keeps undo history in memory. It uses no network services, account, telemetry or paid features. Your own vault sync and backup settings apply.

See [Development and testing](docs/DEVELOPMENT.md) for implementation notes and checks. To Do is distributed under the [MIT license](LICENSE).
