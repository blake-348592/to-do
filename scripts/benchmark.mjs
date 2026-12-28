import { strict as assert } from "node:assert";
import { performance } from "node:perf_hooks";
import { agenda } from "../src/agenda.ts";
import { sourceFiles } from "../src/sources.ts";
import { NoteIndex } from "../src/indexer.ts";
import { choices } from "../src/navigation.ts";
import { readNote } from "../src/notebook.ts";
import { addDays } from "../src/dates.ts";

globalThis.window = globalThis;
const day = "2026-10-01";
const files = Array.from({ length: 300 }, (_, i) => ({
  extension: "md",
  path: "Projects/Plan " + i + ".md",
  text: Array.from({length: 40}, (_, j) => "- [ ] Review " + (i * 40 + j) + " #studio").join("\n")
}));
const markers = files[0].text.split("\n").map((_, line) => ({ task: " ", position: { start: { line } } }));
const app = {
  vault: { getFolderByPath: () => ({ children: files }), cachedRead: async file => file.text },
  metadataCache: { getFileCache: () => ({ listItems: markers }) }
};
const scope = { discover: true, includeFolders: "Projects", excludeFolders: "" };
const index = new NoteIndex(app, () => sourceFiles(app.vault, scope), () => true, () => day, () => {});
const planner = ["%% to-do:begin %%", ...Array.from({ length: 12000 }, (_, i) => {
  const data = { id: String(i + 1), start: addDays(day, i % 365), project: "Project " + (i % 15) };
  return "- [ ] Task " + i + " %%to-do " + JSON.stringify(data) + "%%";
}), "%% to-do:end %%"].join("\n");
const samples = {};
function measure(label, fn) {
  const start = performance.now();
  const result = fn();
  samples[label] = +(performance.now() - start).toFixed(1);
  return result;
}

globalThis.gc?.();
const baseline = process.memoryUsage().heapUsed;
const cpu = process.cpuUsage();
const start = performance.now();
await index.scan();
const entries = index.entries();
samples.indexMs = +(performance.now() - start).toFixed(1);
assert.equal(entries.length, 12000);
measure("repeatMetadataMs", () => {
  for (const file of files) index.metadata(file, file.text, app.metadataCache.getFileCache(file));
});
assert.equal(index.entries(), entries, "An unchanged vault should reuse the index");
const plannerEntries = measure("plannerMs", () => readNote(planner).entries);
assert.equal(plannerEntries.length, 12000);
const counts = measure("navigationMs", () => choices(entries, day));
assert.equal(counts.find(c => c.list === "today").count, 12000);
const today = measure("todayMs", () => agenda(entries, "today", day, "", false));
assert.equal(today[0].rows.length, 12000);
let cache = new WeakMap();
const filtered = measure("filterMs", () => agenda(entries, "today", day, "review 11999", false, "", true, cache));
assert.equal(filtered[0].rows.length, 1);
const warm = measure("warmFilterMs", () => agenda(entries, "today", day, "review 11998", false, "", true, cache));
assert.equal(warm[0].rows.length, 1);
cache = undefined;
const upcoming = measure("upcomingMs", () => agenda(plannerEntries, "upcoming", day, "", false));
assert.equal(upcoming.length, 364);
const usage = process.cpuUsage(cpu);
samples.cpuMs = +((usage.user + usage.system) / 1000).toFixed(1);
globalThis.gc?.();
samples.retainedHeapMiB = +((process.memoryUsage().heapUsed - baseline) / 1048576).toFixed(1);
console.log("300 source notes, 12,000 source tasks and 12,000 planner tasks");
console.table(samples);
assert.equal(entries.length + plannerEntries.length, 24000);
index.close();
