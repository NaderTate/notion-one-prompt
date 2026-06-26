// The uncontrolled contentEditable that owns its own DOM (R22). It is rendered
// from the model exactly once on mount; thereafter typing never round-trips
// through React. Persistence is debounced. Incoming remote changes are merged
// only when the block is NOT focused, so in-flight input is never clobbered and
// the caret never jumps. Explicit format commands re-render and precisely
// restore the selection.
import { useEffect, useRef } from "react";
import { useStore } from "../../store/store.ts";
import { registerBlock, unregisterBlock } from "../../lib/focusRegistry.ts";
import {
  getSelectionOffsets,
  htmlToLeaves,
  leavesToHtml,
  linkRangeAt,
  plainText,
  sliceLeaves,
  toggleMark,
  setSelectionOffsets,
} from "../../lib/richtext.ts";
import { toggleMarkCmd } from "../../lib/editorCommands.ts";
import type { BlockDTO, BlockType, RichText } from "../../lib/types.ts";

export interface BlockEditingCallbacks {
  onEnter: (tail: RichText) => void;
  onBackspaceAtStart: () => void;
  onIndent: () => void;
  onOutdent: () => void;
  onConvertMarkdown: (type: BlockType, remaining: RichText) => void;
  onCmdK: (el: HTMLElement) => void;
  slashActive: boolean;
  onSlashOpen: (rect: DOMRect) => void;
  onSlashQuery: (query: string) => void;
  onSlashClose: () => void;
  onArrowOut?: (dir: "up" | "down") => void;
}

const MARKDOWN: Array<{ prefix: string; type: BlockType }> = [
  { prefix: "### ", type: "heading3" },
  { prefix: "## ", type: "heading2" },
  { prefix: "# ", type: "heading1" },
  { prefix: "- ", type: "bulleted_list" },
  { prefix: "* ", type: "bulleted_list" },
  { prefix: "1. ", type: "numbered_list" },
  { prefix: "[] ", type: "todo" },
  { prefix: "[ ] ", type: "todo" },
  { prefix: "> ", type: "quote" },
];

export function EditableBlock({
  block,
  placeholder,
  className,
  callbacks,
}: {
  block: BlockDTO;
  placeholder?: string;
  className?: string;
  callbacks: BlockEditingCallbacks;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const modelRef = useRef<RichText>(block.content);
  const focusedRef = useRef(false);
  const baselineRef = useRef<RichText>(block.content);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cb = useRef(callbacks);
  cb.current = callbacks;

  // Mount: render once + register for focus.
  useEffect(() => {
    const el = ref.current!;
    el.innerHTML = leavesToHtml(block.content);
    modelRef.current = block.content;
    registerBlock(block.id, el);
    updatePlaceholder(el, block.content, placeholder);
    return () => unregisterBlock(block.id, el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Merge remote changes only while unfocused.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (focusedRef.current) return;
    if (JSON.stringify(block.content) === JSON.stringify(modelRef.current)) return;
    el.innerHTML = leavesToHtml(block.content);
    modelRef.current = block.content;
    updatePlaceholder(el, block.content, placeholder);
  }, [block.content, placeholder]);

  function scheduleSave() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flushSave, 250);
  }
  function flushSave() {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const el = ref.current;
    if (!el) return;
    const leaves = htmlToLeaves(el);
    modelRef.current = leaves;
    useStore.getState().commitBlock(block.id, { content: leaves });
  }

  function onInput() {
    const el = ref.current!;
    const text = el.textContent ?? "";
    updatePlaceholder(el, htmlToLeaves(el), placeholder);

    // Slash menu: open when "/" begins an (otherwise empty) block.
    if (cb.current.slashActive) {
      if (!text.startsWith("/")) {
        cb.current.onSlashClose();
      } else {
        cb.current.onSlashQuery(text.slice(1));
      }
      return;
    }
    if (text === "/") {
      const rect = caretRect(el);
      if (rect) cb.current.onSlashOpen(rect);
      cb.current.onSlashQuery("");
      return;
    }

    // Markdown shortcuts at the start of the block.
    if (block.type === "paragraph" || block.type === "bulleted_list" || block.type === "numbered_list") {
      if (text === "```") {
        if (saveTimer.current) clearTimeout(saveTimer.current);
        cb.current.onConvertMarkdown("code", []);
        return;
      }
      for (const { prefix, type } of MARKDOWN) {
        if (text.startsWith(prefix)) {
          if (saveTimer.current) clearTimeout(saveTimer.current);
          const leaves = htmlToLeaves(el);
          const remaining = sliceLeaves(leaves, prefix.length);
          cb.current.onConvertMarkdown(type, remaining);
          return;
        }
      }
    }

    scheduleSave();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const el = ref.current!;
    const mod = e.metaKey || e.ctrlKey;

    // Slash menu open: let the menu's own listener handle navigation keys.
    if (cb.current.slashActive && ["ArrowDown", "ArrowUp", "Enter", "Escape", "Tab"].includes(e.key)) {
      return;
    }

    if (mod && !e.shiftKey && (e.key === "b" || e.key === "B")) { e.preventDefault(); toggleMarkCmd(el, block.id, "bold"); return; }
    if (mod && !e.shiftKey && (e.key === "i" || e.key === "I")) { e.preventDefault(); toggleMarkCmd(el, block.id, "italic"); return; }
    if (mod && !e.shiftKey && (e.key === "u" || e.key === "U")) { e.preventDefault(); toggleMarkCmd(el, block.id, "underline"); return; }
    if (mod && !e.shiftKey && (e.key === "e" || e.key === "E")) { e.preventDefault(); toggleMarkCmd(el, block.id, "code"); return; }
    if (mod && (e.key === "k" || e.key === "K")) {
      // Cmd/Cmd+K edits a link when text is selected or the caret is in a link;
      // otherwise let it bubble to the global quick-find (R5 vs R11).
      const offs = getSelectionOffsets(el);
      const hasSel = !!offs && offs.start !== offs.end;
      const inLink = offs ? !!linkRangeAt(htmlToLeaves(el), offs.start) : false;
      if (hasSel || inLink) { e.preventDefault(); e.stopPropagation(); cb.current.onCmdK(el); }
      return;
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const offs = getSelectionOffsets(el);
      const leaves = htmlToLeaves(el);
      const caret = offs ? offs.start : plainText(leaves).length;
      const head = sliceLeaves(leaves, 0, caret);
      const tail = sliceLeaves(leaves, caret);
      // Commit head to this block and reflect it in the DOM.
      if (saveTimer.current) clearTimeout(saveTimer.current);
      el.innerHTML = leavesToHtml(head);
      modelRef.current = head;
      useStore.getState().commitBlock(block.id, { content: head });
      cb.current.onEnter(tail);
      return;
    }

    if (e.key === "Backspace") {
      const offs = getSelectionOffsets(el);
      if (offs && offs.start === 0 && offs.end === 0) {
        e.preventDefault();
        flushSave();
        cb.current.onBackspaceAtStart();
        return;
      }
    }

    if (e.key === "Tab") {
      e.preventDefault();
      flushSave();
      if (e.shiftKey) cb.current.onOutdent();
      else cb.current.onIndent();
      return;
    }

    if (e.key === "ArrowUp" && cb.current.onArrowOut) {
      const offs = getSelectionOffsets(el);
      if (offs && offs.start === 0) { /* allow default; cross-block nav optional */ }
    }
  }

  function onFocus() {
    focusedRef.current = true;
    baselineRef.current = modelRef.current;
  }
  function onBlur() {
    focusedRef.current = false;
    flushSave();
    // Record one undo entry per edit session if content changed.
    if (JSON.stringify(baselineRef.current) !== JSON.stringify(modelRef.current)) {
      useStore.getState().recordBlockEditUndo(block.id, {
        content: baselineRef.current,
        type: block.type,
        props: block.props,
      });
    }
  }

  return (
    <div
      ref={ref}
      data-block-id={block.id}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      data-placeholder={placeholder}
      onInput={onInput}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      className={`rt outline-none ${className ?? ""}`}
    />
  );
}

function updatePlaceholder(el: HTMLElement, content: RichText, placeholder?: string) {
  const empty = plainText(content).length === 0;
  if (empty && placeholder) el.setAttribute("data-empty", "true");
  else el.removeAttribute("data-empty");
}

function caretRect(el: HTMLElement): DOMRect | null {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const r = sel.getRangeAt(0).getBoundingClientRect();
    if (r && (r.top || r.left)) return r;
  }
  return el.getBoundingClientRect();
}

// re-exported for callers that build markdown previews
export { toggleMark, setSelectionOffsets };
