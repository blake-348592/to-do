import type { Section } from "./agenda.ts";

export const pageSize = 48;
const capacity = 3 * pageSize;

export interface RowWindow { first: number; end: number }
export type Direction = "earlier" | "later";

export function rowWindow(previous: RowWindow, total: number, direction?: Direction): RowWindow {
  let first = previous.first;
  let end = previous.end;
  if (direction === "later") {
    end = Math.min(end + pageSize, total);
    first = Math.max(first, end - capacity);
  } else if (direction === "earlier") {
    first = Math.max(0, first - pageSize);
    end = Math.min(end, first + capacity);
  }
  // Keep a full page after tasks disappear, including the last partial page.
  end = Math.min(total, Math.max(end, first + pageSize));
  first = Math.min(first, Math.max(0, end - pageSize));
  return { first, end };
}

// A collapsed list and an empty calendar day each occupy a single slot.
// Keep original sections for menu and drag operations across page boundaries.
export function arrange(sections: Section[], folded: (section: Section) => boolean) {
  let total = 0;
  const groups = sections.map(section => {
    const start = total;
    const hidden = !!section.label && folded(section);
    total += hidden ? 1 : Math.max(1, section.rows.length);
    return { section, start, end: total, hidden };
  });
  return { groups, total };
}
