import type { Destination } from "./navigation.ts";

interface QuickDraft {
  text: string;
  planner: boolean;
  literal: boolean;
  saving: boolean;
}

// Never carry a draft (or a temporary destination) across lists or projects.
// Drafts live only as long as the tab and never enter workspace state.
export class QuickDrafts {
  private drafts = new Map<string, QuickDraft>();

  private key(target: Destination) {
    return JSON.stringify([target.list, target.project]);
  }

  for(target: Destination) {
    const key = this.key(target);
    let draft = this.drafts.get(key);
    if (!draft) {
      draft = { text: "", planner: false, literal: false, saving: false };
      this.drafts.set(key, draft);
    }
    return draft;
  }

  reset(target: Destination) { this.drafts.delete(this.key(target)); }
  clear() { this.drafts.clear(); }
}
