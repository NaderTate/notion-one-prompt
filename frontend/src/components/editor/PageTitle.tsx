// Page title: an uncontrolled plain-text contentEditable so the caret never
// jumps and remote renames merge only while unfocused (same approach as blocks).
import { useEffect, useRef } from "react";
import { useStore } from "../../store/store.ts";

export function PageTitle({
  pageId,
  title,
  onEnter,
  big = true,
}: {
  pageId: string;
  title: string;
  onEnter?: () => void;
  big?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const focusedRef = useRef(false);
  const lastRef = useRef(title);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const el = ref.current!;
    el.textContent = title;
    lastRef.current = title;
    // Auto-focus the title of a brand-new (empty) page so typing lands here and
    // focus leaves the sidebar "+" button (prevents accidental page creation).
    if (!title) {
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId]);

  useEffect(() => {
    const el = ref.current;
    if (!el || focusedRef.current) return;
    if (title !== lastRef.current) {
      el.textContent = title;
      lastRef.current = title;
    }
  }, [title]);

  function onInput() {
    const el = ref.current!;
    const text = el.textContent ?? "";
    lastRef.current = text;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => useStore.getState().renamePage(pageId, text), 200);
  }

  function flush() {
    if (timer.current) clearTimeout(timer.current);
    const el = ref.current;
    if (el) useStore.getState().renamePage(pageId, el.textContent ?? "");
  }

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      data-placeholder="Untitled"
      data-empty={title ? undefined : "true"}
      onInput={onInput}
      onFocus={() => (focusedRef.current = true)}
      onBlur={() => { focusedRef.current = false; flush(); }}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); flush(); onEnter?.(); }
      }}
      className={`outline-none font-bold ${big ? "text-[2.5rem] leading-tight" : "text-2xl"} text-ink`}
    />
  );
}
