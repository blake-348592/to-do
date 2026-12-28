import type { Workspace, WorkspaceLeaf } from "obsidian";

export const LISTS_VIEW = "to-do-lists";
export type ListsSide = "left" | "right";

export async function revealLists(workspace: Workspace, side: ListsSide, planners: WorkspaceLeaf[] = []) {
  const root = side === "right" ? workspace.rightSplit : workspace.leftSplit;
  const opposite = side === "right" ? workspace.leftSplit : workspace.rightSplit;
  const leaves = workspace.getLeavesOfType(LISTS_VIEW);
  const docked = leaves.filter(leaf => leaf.getRoot() === root);
  // Selecting two tabs in one group would hide the planner behind the lists.
  const existing = docked.find(leaf => !planners.some(planner => planner.parent === leaf.parent));

  // A Task lists tab in the main workspace or a pop-out is independent.
  const previous = existing ? undefined : docked[0] ?? leaves.find(leaf => leaf.getRoot() === opposite);
  const previousGroup = previous?.parent;
  const split = planners.some(planner => planner.getRoot() === root);
  const leaf = existing ?? (side === "right" ? workspace.getRightLeaf(split) : workspace.getLeftLeaf(split));
  if (!leaf) throw new Error("Could not open the task lists sidebar.");

  // A tab can be closed, moved or reused for a note while loading.
  const inPlace = (type = LISTS_VIEW) => workspace.getLeavesOfType(type).includes(leaf) && leaf.getRoot() === root;
  try {
    if (!existing) {
      await leaf.setViewState({ ...previous?.getViewState(), type: LISTS_VIEW, active: false });
      if (inPlace("empty")) throw new Error("Could not load task lists.");
      if (!inPlace()) return;
    }
    // Wait for the folded groups to be restored before another move can start.
    if (leaf.isDeferred) {
      await leaf.loadIfDeferred();
      if (!inPlace()) return;
    }
    await workspace.revealLeaf(leaf);
  } catch (error) {
    if (!existing && (inPlace() || inPlace("empty"))) leaf.detach();
    throw error;
  }
  if (previous && inPlace() && previous.parent === previousGroup &&
      workspace.getLeavesOfType(LISTS_VIEW).includes(previous)) previous.detach();
}
