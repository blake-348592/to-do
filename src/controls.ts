import { setIcon, setTooltip } from "obsidian";

export function icon(parent: HTMLElement, name: string, cls = "") {
  const el = parent.createSpan({ cls: "td-icon " + cls, attr: { "aria-hidden": "true" } });
  setIcon(el, name);
  return el;
}

export function button(parent: HTMLElement, name: string, cls: string, click: (event: MouseEvent) => void) {
  const el = parent.createEl("button", { cls, attr: { type: "button", "aria-label": name } });
  el.onclick = click;
  return el;
}

export function tool(parent: HTMLElement, name: string, symbol: string, click: (event: MouseEvent) => void) {
  const el = button(parent, name, "clickable-icon", click);
  setIcon(el, symbol);
  setTooltip(el, name);
  return el;
}

export function disclose(toggle: HTMLButtonElement, content: HTMLElement, open: boolean) {
  toggle.setAttr("aria-expanded", String(open));
  content.hidden = !open;
  const marker = toggle.querySelector<HTMLElement>(".td-chevron");
  if (marker) setIcon(marker, open ? "chevron-down" : "chevron-right");
}
