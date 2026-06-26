// Shared rich-text format commands that operate on a block's contentEditable
// element and commit the resulting model. Used by both the keyboard shortcuts
// in EditableBlock and the floating SelectionToolbar so they stay consistent.
import {
  activeFormat,
  getSelectionOffsets,
  htmlToLeaves,
  leavesToHtml,
  setSelectionOffsets,
  setValueMark,
  toggleMark,
  type ActiveFormat,
} from "./richtext.ts";
import { useStore } from "../store/store.ts";
import type { MarkType, RichText } from "./types.ts";

function commit(blockId: string, leaves: RichText): void {
  useStore.getState().commitBlock(blockId, { content: leaves });
}

export function readLeaves(el: HTMLElement): RichText {
  return htmlToLeaves(el);
}

export function renderInto(el: HTMLElement, leaves: RichText): void {
  el.innerHTML = leavesToHtml(leaves);
}

/** Toggle a valueless mark (bold/italic/underline/strike/code) over selection. */
export function toggleMarkCmd(el: HTMLElement, blockId: string, type: MarkType): void {
  const offs = getSelectionOffsets(el);
  if (!offs || offs.start === offs.end) return;
  const leaves = htmlToLeaves(el);
  const next = toggleMark(leaves, offs.start, offs.end, type);
  renderInto(el, next);
  setSelectionOffsets(el, offs.start, offs.end);
  commit(blockId, next);
}

/** Set a color/highlight token over selection ("default" clears it). */
export function setColorCmd(
  el: HTMLElement,
  blockId: string,
  type: "color" | "highlight",
  token: string,
): void {
  const offs = getSelectionOffsets(el);
  if (!offs || offs.start === offs.end) return;
  const leaves = htmlToLeaves(el);
  const next = setValueMark(leaves, offs.start, offs.end, type, token);
  renderInto(el, next);
  setSelectionOffsets(el, offs.start, offs.end);
  commit(blockId, next);
}

/** Set or clear a link over a specific [start,end] range. */
export function setLinkCmd(
  el: HTMLElement,
  blockId: string,
  start: number,
  end: number,
  url: string,
): void {
  if (start === end) return;
  const leaves = htmlToLeaves(el);
  const next = setValueMark(leaves, start, end, "link", url || "default");
  renderInto(el, next);
  setSelectionOffsets(el, start, end);
  commit(blockId, next);
}

export function getActiveFormatForEl(el: HTMLElement): ActiveFormat | null {
  const offs = getSelectionOffsets(el);
  if (!offs) return null;
  const leaves = htmlToLeaves(el);
  return activeFormat(leaves, offs.start, offs.end);
}
