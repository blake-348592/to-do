import assert from "node:assert/strict";
import test from "node:test";
import { QuickDrafts } from "../src/quick-entry.ts";
import { initial } from "../src/settings.ts";

const today = {list:"today",project:""};
const inbox = {list:"inbox",project:""};

test("list and project drafts stay independent until the tab closes", () => {
  const drafts = new QuickDrafts();
  const first = {list:"all",project:"Shop"};
  const second = {list:"all",project:"Shop / Order"};
  drafts.for(first).text = "Order prints";
  drafts.for(second).text = "Compare prices";
  drafts.for(today).literal = true;
  assert.equal(drafts.for(inbox).literal,false);
  assert.equal(drafts.for({...first}).text,"Order prints");
  assert.equal(drafts.for(second).text,"Compare prices");
  drafts.clear();
  assert.equal(drafts.for(first).text,"");
  assert.equal(drafts.for(second).text,"");
});

test("successful capture resets only its draft and restores the Today default", () => {
  assert.equal(initial.todayToDaily,true);
  const drafts = new QuickDrafts();
  const pending = drafts.for(today);
  Object.assign(pending,{text:"Plan trip",planner:true,literal:true,saving:true});
  drafts.for(inbox).text = "New task";
  assert.equal(drafts.for({...today}).saving,true);
  drafts.reset(today);
  pending.saving = false;
  assert.deepEqual(drafts.for(today),{text:"",planner:false,literal:false,saving:false});
  assert.equal(drafts.for(inbox).text,"New task");
});
