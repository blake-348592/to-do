import type { Entry } from "./notebook.ts";

type Zone = {
  mark: "before" | "after" | "into";
  apply: () => void;
};

type Hit = (entry: Entry, lowerHalf: boolean) => Zone | undefined;

// Pointer capture supports a mouse, touch or pen. Only a grip can start a
// move, so normal text selection, scrolling and dragging files stay local.
export class TaskDrag {
  private targets = new WeakMap<Element, Hit>();
  private cancel?: () => void;

  stop() { this.cancel?.(); }

  target(el: HTMLElement, hit: Hit) {
    this.targets.set(el, hit);
  }

  grip(el: HTMLElement, row: HTMLElement, entry: Entry) {
    // A downward drag from the first row can also trigger mobile quick
    // actions. Keep only touches that start on the grip in this gesture.
    el.setAttr("data-ignore-swipe", "true");
    el.onpointerdown = event => {
      if (!event.isPrimary || event.button !== 0) return;
      this.stop();
      const { pointerId, clientX, clientY } = event;
      const win = el.win;
      let dragging = false;
      let marked: HTMLElement | undefined;
      let drop: Zone | undefined;
      let frame = 0;
      let x = clientX;
      let y = clientY;
      const clear = () => {
        marked?.removeAttribute("data-td-drop");
        marked = undefined;
        drop = undefined;
      };
      const reset = () => {
        this.cancel = undefined;
        clear();
        row.removeClass("td-dragging");
        win.cancelAnimationFrame(frame);
        win.removeEventListener("keydown", escape, true);
        win.removeEventListener("blur", reset);
        el.onlostpointercapture = el.onpointermove = el.onpointercancel = el.onpointerup = null;
        if (el.hasPointerCapture(pointerId)) el.releasePointerCapture(pointerId);
      };
      const escape = (key: KeyboardEvent) => {
        if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); reset(); }
      };
      const locate = () => {
        clear();
        if (!el.isConnected) { reset(); return; }
        const hit = el.doc.elementFromPoint(x, y);
        for (let node = hit; node; node = node.parentElement) {
          const target = this.targets.get(node);
          if (!target) continue;
          const box = node.getBoundingClientRect();
          drop = target(entry, y >= box.top + box.height / 2);
          if (drop) {
            marked = node as HTMLElement;
            marked.setAttr("data-td-drop", drop.mark);
          }
          break;
        }
        const pane = hit?.closest<HTMLElement>(".td-short") ?? hit?.closest<HTMLElement>(".td-scroll, .td-tree");
        if (pane) {
          const box = pane.getBoundingClientRect();
          const before = pane.scrollTop;
          if (y < box.top + 32) pane.scrollTop -= 9;
          else if (y > box.bottom - 32) pane.scrollTop += 9;
          if (before !== pane.scrollTop) frame = win.requestAnimationFrame(locate);
        }
      };
      this.cancel = reset;
      el.setPointerCapture(pointerId);
      win.addEventListener("keydown", escape, true);
      win.addEventListener("blur", reset);
      el.onlostpointercapture = el.onpointercancel = reset;
      el.onpointermove = move => {
        x = move.clientX;
        y = move.clientY;
        if (!dragging && Math.hypot(x - clientX, y - clientY) < 5) return;
        dragging = true;
        row.addClass("td-dragging");
        win.cancelAnimationFrame(frame);
        locate();
      };
      el.onpointerup = () => {
        const action = drop;
        reset();
        action?.apply();
      };
    };
  }
}
