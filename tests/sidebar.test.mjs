import assert from "node:assert/strict";
import test from "node:test";
import { LISTS_VIEW, revealLists } from "../src/sidebar.ts";

function workspace() {
  const leaves = new Set();
  const add = (root, split) => {
    const leaf = {
      parent: split ? {} : root.tabs,
      viewState: { type: "empty" },
      getRoot: () => root,
      getViewState: () => leaf.viewState,
      async setViewState(state) { leaf.viewState = state; },
      detach: () => leaves.delete(leaf)
    };
    leaves.add(leaf);
    return leaf;
  };
  return {
    leftSplit: { tabs: {} }, rightSplit: { tabs: {} }, rootSplit: { tabs: {} },
    getLeftLeaf(split) { return add(this.leftSplit, split); },
    getRightLeaf(split) { return add(this.rightSplit, split); },
    getLeaf() { return add(this.rootSplit); },
    getLeavesOfType: type => [...leaves].filter(leaf => leaf.viewState?.type === type),
    async revealLeaf(leaf) { this.visible = leaf; }
  };
}

test("reopening task lists reveals the same tab without taking focus from the planner", async () => {
  const app = workspace();
  await revealLists(app, "right");
  const tab = app.visible;
  assert.equal(tab.getRoot(), app.rightSplit);
  assert.equal(tab.viewState.active, false);
  app.visible = null;
  await revealLists(app, "right");
  assert.equal(app.visible, tab);
  assert.deepEqual(app.getLeavesOfType(LISTS_VIEW), [tab]);
});

test("moving an existing task lists tab preserves folded groups and other sidebar tabs", async () => {
  const app = workspace();
  const files = app.getLeftLeaf();
  await files.setViewState({ type: "file-explorer" });
  await revealLists(app, "left");
  const state = { folded: ["Planning", "Projects"] };
  await app.visible.setViewState({ type: LISTS_VIEW, state });
  for (const side of ["right", "left"]) {
    await revealLists(app, side);
    assert.equal(app.visible.getRoot(), side === "right" ? app.rightSplit : app.leftSplit);
    assert.deepEqual(app.visible.viewState.state, state);
    assert.deepEqual(app.getLeavesOfType(LISTS_VIEW), [app.visible]);
    assert.deepEqual(app.getLeavesOfType("file-explorer"), [files]);
  }
});

test("a failed move leaves the original task lists tab in place", async () => {
  const app = workspace();
  await revealLists(app, "left");
  const original = app.visible;
  app.revealLeaf = async () => { throw new Error("Unavailable"); };
  await assert.rejects(revealLists(app, "right"), /Unavailable/);
  assert.deepEqual(app.getLeavesOfType(LISTS_VIEW), [original]);
});

test("a deferred tab restores its groups before the next move can read them", async () => {
  const app = workspace();
  const tab = app.getLeftLeaf(false);
  await tab.setViewState({ type: LISTS_VIEW });
  tab.isDeferred = true;
  tab.loadIfDeferred = async () => {
    await Promise.resolve();
    tab.viewState.state = { folded: ["Planning"] };
    tab.isDeferred = false;
  };
  await revealLists(app, "left");
  await revealLists(app, "right");
  assert.deepEqual(app.visible.viewState.state, { folded: ["Planning"] });
});

test("a failed view initialization removes only the new empty tab", async () => {
  const app = workspace();
  await revealLists(app, "left");
  const original = app.visible;
  const blank = app.getRightLeaf(false);
  blank.setViewState = async () => {};
  app.getRightLeaf = () => blank;
  await assert.rejects(revealLists(app, "right"), /load task lists/);
  assert.deepEqual(app.getLeavesOfType("empty"), []);
  assert.deepEqual(app.getLeavesOfType(LISTS_VIEW), [original]);
});

test("moving task lists leaves a tab alone if it changed views during the move", async () => {
  const app = workspace();
  await revealLists(app, "left");
  const original = app.visible;
  app.revealLeaf = () => original.setViewState({ type: "markdown" });
  await revealLists(app, "right");
  assert.deepEqual(app.getLeavesOfType("markdown"), [original]);
  assert.equal(app.getLeavesOfType(LISTS_VIEW)[0].getRoot(), app.rightSplit);
});

test("moving sidebar lists leaves independent tabs alone and copies the sidebar's folds", async () => {
  const app = workspace();
  const main = app.getLeaf();
  await main.setViewState({ type: LISTS_VIEW, state: { folded: ["Lists"] } });
  const left = app.getLeftLeaf(false);
  const state = { folded: ["Planning"] };
  await left.setViewState({ type: LISTS_VIEW, state });
  await revealLists(app, "right");
  assert.deepEqual(app.getLeavesOfType(LISTS_VIEW), [main, app.visible]);
  assert.deepEqual(app.visible.viewState.state, state);
  assert.equal(app.visible.getRoot(), app.rightSplit);
});

for (const side of ["left", "right"]) {
  test("task lists keep a planner docked on the " + side + " visible in its own tab group", async () => {
    const app = workspace();
    const planner = side === "left" ? app.getLeftLeaf(false) : app.getRightLeaf(false);
    await planner.setViewState({ type: "to-do-planner" });
    // An older layout can put lists and the planner in the same tab group.
    await revealLists(app, side);
    assert.equal(planner.parent, app.visible.parent);
    await revealLists(app, side, [planner]);
    const tab = app.visible;
    assert.equal(tab.getRoot(), planner.getRoot());
    assert.notEqual(tab.parent, planner.parent);
    await revealLists(app, side, [planner]);
    assert.equal(app.visible, tab);
    assert.deepEqual(app.getLeavesOfType(LISTS_VIEW), [tab]);
  });
}

test("canceling the destination while it opens preserves the original sidebar", async () => {
  const app = workspace();
  await revealLists(app, "left");
  const original = app.visible;
  app.revealLeaf = async leaf => leaf.detach();
  await revealLists(app, "right");
  assert.deepEqual(app.getLeavesOfType(LISTS_VIEW), [original]);
});

for (const failed of [false, true]) {
  test("a note opened in the destination survives " + (failed ? "a failed" : "an interrupted") + " move", async () => {
    const app = workspace();
    await revealLists(app, "left");
    const original = app.visible;
    app.revealLeaf = async leaf => {
      await leaf.setViewState({ type: "markdown" });
      if (failed) throw new Error("Unavailable");
    };
    const move = revealLists(app, "right");
    if (failed) await assert.rejects(move, /Unavailable/);
    else await move;
    assert.deepEqual(app.getLeavesOfType(LISTS_VIEW), [original]);
    assert.equal(app.getLeavesOfType("markdown").length, 1);
  });
}
