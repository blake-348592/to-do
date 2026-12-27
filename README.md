# To Do

Plan your day in Obsidian. Capture a task in one line, give it a start date and a separate deadline, then check it off from the planner or its Markdown note.

**Version 0.2.0** is a private test build for Obsidian 1.13.0 and later. It works offline and stores tasks in your vault.

| Today on desktop | Upcoming in mobile emulation |
| --- | --- |
| <img src="docs/today.png" width="650" alt="Dark theme with the Task lists sidebar, Today, and an expanded checklist"> | <img src="docs/upcoming.png" width="232" alt="Light theme with Upcoming dates and quick entry above the mobile toolbar"> |

## Try the plugin

Start with a separate vault. A prebuilt installation consists of a folder named `to-do` containing `main.js`, `manifest.json` and `styles.css`.

1. Put the folder in your test vault's plugin directory. The default path is `.obsidian/plugins/to-do/`.
2. Reload Obsidian. In **Settings → Community plugins**, enable community plugins for this vault, then switch on **To Do**.
3. Click the checklist in the ribbon or run **To Do: Open planner** in the command palette. Select the current list name to switch lists or projects.

To build a sample vault from this repository, use Node.js 22.18 or later. From the repository root, run

```sh
npm ci
npm run demo
```

Open `test-vault` as a vault and enable **To Do** there. The demo adds fictional tasks on the first run. Running it again updates the plugin files and keeps your note.

## Make it your own

**Settings → Appearance** controls the planner's theme, accent and fonts. Task titles, steps, notes and quick entry use your text font and size. Menus, list navigation and task details such as dates use the interface font. If you upgraded from 0.1.0, the old plugin accent is ignored. Your planner note needs no conversion.

- **Switch lists** by selecting the list name or running **To Do: Switch list**. Type part of a list or project name and press Enter. Obsidian's Back and Forward actions revisit lists in the same tab.
- **Dock the lists** with the list icon in the tab header or **To Do: Show task lists**. Drag the Task lists tab to either sidebar. Select a section name to fold or expand it.
- **Filter** with the search icon or select a tag. Select the tag again to remove it from the filter. Press Escape in the search field to clear and close it.
- **Set your own shortcuts** in **Settings → Hotkeys**. Search for To Do. The commands for quick entry, filtering, undo and redo apply while the planner is active.

## Plan a week

- **Capture** in the bottom field of Today. Try `Send proofs tomorrow 2p due in 3 days at 4p #studio`. The preview shows the two dates. Select **Keep wording** to save the phrase literally. Press Enter to save.
- **Schedule** by opening the task title. Set a start, deadline, evening flag or repeat. Press ⌘ Enter on macOS or Ctrl Enter on Windows and Linux to save from a multiline field. Dates and times organize the lists. They do not trigger system notifications.
- **Organize** by entering a project, such as `Studio / Exhibition`, and a heading, such as `Prints`. Open projects appear in the sidebar. Add space-separated tags to the title and use the filter to combine exact tags with words from titles, notes, projects, headings or steps.
- **Break down work** with one step per line. Pasted Markdown checkboxes keep their checked state. Select the checklist count on the task to check off individual steps. Use `[[Note]]` links in the notes field to open related material.
- **Finish** with the checkbox. Completed tasks go to Logbook. Uncheck a task there to reopen it. The task menu can duplicate a task, reschedule it, show it in the note or move it to Trash. Restoring a trashed task keeps its previous state.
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

Quick entry uses the current list or project as a starting point. A typed date can move the new task to another list. English date phrases include `today`, `tonight`, `tomorrow`, `next fri`, `in 3 days`, `2w`, `1mo` and `2028-02-29`. Append `2pm` or `14:00` to a date for a time. Put `due` before a deadline.

### Repeats

Choose daily, weekdays, weekly, monthly or yearly and set the interval. When you complete a task **in the planner**, To Do creates its next copy with fresh checklist steps. The default schedule counts from the previous start. **Count from completion** counts from the day you finish. Deadlines retain their distance from the start. Reopening and finishing an occurrence again keeps the existing successor.

Checking a box directly in Markdown changes its status only. Use the planner for automatic repeat copies and completion dates. The plugin creates one copy per completion and does not run background schedules.

### Command palette

Search for **To Do** to open the planner, show Today or Inbox, add a task, add multiple tasks or open the planner note. **Create task from selection** appears when text is selected in a Markdown editor. It copies the first line to the title and includes the remaining lines and a link to the source in the notes. The original selection stays in place.

## Storage and privacy

The first saved task creates `To Do.md` in the vault root. **Settings → To Do** lets you choose a different Markdown path in an existing folder, set the opening list, group Today by project and control date recognition. Changing the path switches notes. It leaves the old note in place. Renaming the planner note in Obsidian while the plugin is enabled updates the path.

Only the section between `%% to-do:begin %%` and `%% to-do:end %%` belongs to the planner. A note with missing or duplicate markers is protected from writes. If a different note already uses the default name, choose an unused filename in settings. The plugin does not scan other notes for checkboxes.

You can edit checkbox titles or add plain `- [ ]` tasks between the markers. Keep each `%%to-do …%%` comment with its task. These comments store IDs, dates, project details and repeat rules. Keep free-form Markdown outside the markers. If the planner reports a malformed line, review that line in source mode before editing again.

Tasks, including Trash, remain readable in the vault after disabling To Do. The plugin stores preferences through Obsidian and keeps undo history in memory. It uses no network services, account, telemetry, paid features or files outside the vault. Your own vault sync and backup settings apply.

See [Development and testing](docs/DEVELOPMENT.md) for implementation notes and checks. The [license](LICENSE) reserves all rights for this private test build.
