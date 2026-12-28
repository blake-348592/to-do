# Contributing to To Do

## Report a bug or suggest a feature

Use the [bug report](https://github.com/blake-348592/to-do/issues/new?template=bug_report.yml) or [feature request](https://github.com/blake-348592/to-do/issues/new?template=feature_request.yml). Describe what you did, what you expected and what happened in the planner and in Markdown.

For a bug, include the To Do and Obsidian versions, device, operating system, theme and relevant settings. For a capture issue, mention the list, destination and whether the note was open. Reproduce it in a test vault with invented task names. Remove personal paths and note contents from logs and screenshots.

## Run the plugin locally

Fork the repository, clone your fork and create a branch from `main`. Use Node.js 22.18 or later. From the repository root, run

```sh
npm ci --ignore-scripts
npm run check
npm run demo
```

Open the generated `test-vault` in Obsidian and enable **To Do** under **Settings → Community plugins**. Run **To Do: Open planner**. After a change, run `npm run demo` again and reload the plugin. This refreshes the plugin files and keeps the sample note.

## Send a pull request

- Describe the behavior you changed, the test steps and the results. Include a regression test for a bug fix when possible.
- For changes to note editing, compare the Markdown before and after undo. Try an open editor and a closed note.
- For interface changes, check keyboard focus, a narrow pane, and Obsidian’s light and dark themes. Label screenshots from mobile emulation.
- For changes to discovery, filtering or large lists, run `npm run benchmark` and check that excluded notes stay out of the index.
- Keep generated files, test vaults and local settings out of the pull request.

The [development guide](docs/DEVELOPMENT.md) maps the source files and covers the minimum API check and in-app smoke tests. To Do uses the [MIT license](LICENSE).
