// Registry mapping block id -> its editable DOM element, so newly-created or
// merged blocks can be focused and have their caret placed precisely.
import { setSelectionOffsets } from "./richtext.ts";

const registry = new Map<string, HTMLElement>();

export function registerBlock(id: string, el: HTMLElement): void {
  registry.set(id, el);
}
export function unregisterBlock(id: string, el: HTMLElement): void {
  if (registry.get(id) === el) registry.delete(id);
}

export function focusBlock(id: string, offset: number | "end" | "start" = "end"): void {
  let attempt = 0;
  const tryFocus = () => {
    const el = registry.get(id);
    if (el) {
      el.focus();
      const len = el.textContent?.length ?? 0;
      const pos = offset === "end" ? len : offset === "start" ? 0 : Math.min(offset, len);
      try {
        setSelectionOffsets(el, pos, pos);
      } catch {
        /* caret placement best-effort */
      }
    } else if (attempt++ < 12) {
      requestAnimationFrame(tryFocus);
    }
  };
  tryFocus();
}

export function getBlockEl(id: string): HTMLElement | undefined {
  return registry.get(id);
}
