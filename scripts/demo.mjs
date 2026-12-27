import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { addDays, localDay } from "../src/dates.ts";
import { blankNote, change } from "../src/notebook.ts";
import { draft } from "../src/tasks.ts";

const dir = "test-vault/.obsidian/plugins/to-do";
await mkdir(dir, { recursive: true });
for (const file of ["main.js", "styles.css", "manifest.json"]) {
  await copyFile(file, dir + "/" + file);
}

const today = localDay();
const task = (list, title, extra) => ({ ...draft(list, today), title, ...extra });
const samples = [
  task("today", "Send revised floor plan #studio", { project: "Studio / Exhibition", heading: "Layout",
    time: "10:30", due: today, notes: "Confirm the entrance is clear and send a PDF.",
    steps: [{ title: "Mark the power outlets", done: true }, { title: "Attach final dimensions", done: false }] }),
  task("today", "Order sample prints", { project: "Studio / Exhibition", heading: "Prints", due: addDays(today, 3) }),
  task("today", "Water the seedlings #garden", { evening: true, repeat: "daily", project: "Home / Garden" }),
  task("inbox", "Look up a framing workshop", {}),
  task("tomorrow", "Pick up the proofs", { project: "Studio / Exhibition", time: "13:00" }),
  task("anytime", "Label seed envelopes", { project: "Home / Garden", due: addDays(today, 5) }),
  task("someday", "Build a potting bench #garden", { project: "Home / Garden" }),
  task("today", "Confirm print sizes", { done: true, completed: today, project: "Studio / Exhibition" })
];

try {
  await writeFile("test-vault/To Do.md", change(blankNote, null, samples), { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
console.log("Open test-vault as an Obsidian vault and enable To Do in Community plugins.");
