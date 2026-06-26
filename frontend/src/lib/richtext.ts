// Rich-text engine: the leaf[] model is the source of truth. Marks (including
// each link's URL and color tokens) are DATA and round-trip through HTML <->
// model <-> save/reload (R5). Editing operates on the model with precise
// caret/selection restoration so explicit format commands never lose the
// cursor; typing itself never round-trips through here (R22).
import type { Mark, MarkType, RichLeaf, RichText } from "./types.ts";

export const TEXT_COLORS: Record<string, string> = {
  default: "inherit",
  gray: "#787774", brown: "#9F6B53", orange: "#D9730D", yellow: "#CB912F",
  green: "#448361", blue: "#337EA9", purple: "#9065B0", pink: "#C14C8A", red: "#D44C47",
};
export const HIGHLIGHT_COLORS: Record<string, string> = {
  default: "transparent",
  gray: "#F1F1EF", brown: "#F4EEEE", orange: "#FAEBDD", yellow: "#FBF3DB",
  green: "#EDF3EC", blue: "#E7F3F8", purple: "#F6F3F9", pink: "#FAF1F5", red: "#FDEBEC",
};

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function plainText(leaves: RichText): string {
  if (!Array.isArray(leaves)) return "";
  return leaves.map((l) => l.text).join("");
}

function findMark(marks: Mark[] | undefined, type: MarkType): Mark | undefined {
  return marks?.find((m) => m.type === type);
}

// --- serialize model -> HTML ----------------------------------------------

export function leavesToHtml(leaves: RichText): string {
  if (!Array.isArray(leaves) || leaves.length === 0) return "";
  let html = "";
  for (const leaf of leaves) {
    if (!leaf.text) continue;
    html += leafToHtml(leaf);
  }
  return html;
}

function leafToHtml(leaf: RichLeaf): string {
  let html = escapeHtml(leaf.text);
  const marks = leaf.marks ?? [];
  if (findMark(marks, "code")) html = `<code data-m="code">${html}</code>`;
  if (findMark(marks, "strike")) html = `<s>${html}</s>`;
  if (findMark(marks, "underline")) html = `<u>${html}</u>`;
  if (findMark(marks, "italic")) html = `<em>${html}</em>`;
  if (findMark(marks, "bold")) html = `<strong>${html}</strong>`;
  const hl = findMark(marks, "highlight");
  if (hl && hl.value && hl.value !== "default") {
    const css = HIGHLIGHT_COLORS[hl.value] || hl.value;
    html = `<span data-bg="${escapeHtml(hl.value)}" style="background-color:${css}">${html}</span>`;
  }
  const col = findMark(marks, "color");
  if (col && col.value && col.value !== "default") {
    const css = TEXT_COLORS[col.value] || col.value;
    html = `<span data-color="${escapeHtml(col.value)}" style="color:${css}">${html}</span>`;
  }
  const link = findMark(marks, "link");
  if (link) {
    const href = link.value || "";
    html = `<a href="${escapeHtml(href)}" data-link="1" class="rt-link" rel="noreferrer">${html}</a>`;
  }
  return html;
}

// --- parse HTML -> model ---------------------------------------------------

export function htmlToLeaves(root: Node): RichText {
  const out: RichText = [];
  walk(root, [], out);
  return normalize(out);
}

function addMark(marks: Mark[], mark: Mark): Mark[] {
  return [...marks.filter((m) => m.type !== mark.type), mark];
}

function walk(node: Node, active: Mark[], out: RichText): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.nodeValue ?? "";
      if (text) out.push({ text, marks: active.length ? active.map((m) => ({ ...m })) : undefined });
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      const tag = el.tagName;
      if (tag === "BR") {
        // single-line blocks ignore <br>; treat as nothing
        continue;
      }
      let marks = active;
      switch (tag) {
        case "STRONG": case "B": marks = addMark(marks, { type: "bold" }); break;
        case "EM": case "I": marks = addMark(marks, { type: "italic" }); break;
        case "U": marks = addMark(marks, { type: "underline" }); break;
        case "S": case "STRIKE": case "DEL": marks = addMark(marks, { type: "strike" }); break;
        case "CODE": marks = addMark(marks, { type: "code" }); break;
        case "A": marks = addMark(marks, { type: "link", value: el.getAttribute("href") || "" }); break;
        case "SPAN": {
          const color = el.getAttribute("data-color");
          const bg = el.getAttribute("data-bg");
          if (color) marks = addMark(marks, { type: "color", value: color });
          if (bg) marks = addMark(marks, { type: "highlight", value: bg });
          if (!color && !bg) {
            // fall back to inline style if a paste produced a styled span
            const sc = el.style?.color;
            const sb = el.style?.backgroundColor;
            if (sc) marks = addMark(marks, { type: "color", value: sc });
            if (sb) marks = addMark(marks, { type: "highlight", value: sb });
          }
          break;
        }
      }
      walk(el, marks, out);
    }
  }
}

function marksEqual(a: Mark[] | undefined, b: Mark[] | undefined): boolean {
  const aa = a ?? [];
  const bb = b ?? [];
  if (aa.length !== bb.length) return false;
  const key = (m: Mark) => `${m.type}:${m.value ?? ""}`;
  const as = aa.map(key).sort();
  const bs = bb.map(key).sort();
  return as.every((k, i) => k === bs[i]);
}

function normalize(leaves: RichText): RichText {
  const out: RichText = [];
  for (const leaf of leaves) {
    if (!leaf.text) continue;
    const last = out[out.length - 1];
    if (last && marksEqual(last.marks, leaf.marks)) last.text += leaf.text;
    else out.push({ text: leaf.text, marks: leaf.marks && leaf.marks.length ? leaf.marks : undefined });
  }
  return out;
}

// --- selection offset <-> DOM ----------------------------------------------

export function getSelectionOffsets(root: HTMLElement): { start: number; end: number } | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const start = charOffset(root, range.startContainer, range.startOffset);
  const end = charOffset(root, range.endContainer, range.endOffset);
  return { start: Math.min(start, end), end: Math.max(start, end) };
}

function charOffset(root: HTMLElement, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(root);
  try {
    r.setEnd(node, offset);
  } catch {
    return 0;
  }
  return r.toString().length;
}

export function setSelectionOffsets(root: HTMLElement, start: number, end: number): void {
  const startPos = findTextPos(root, start);
  const endPos = findTextPos(root, end);
  const sel = window.getSelection();
  if (!sel) return;
  const range = document.createRange();
  range.setStart(startPos.node, startPos.offset);
  range.setEnd(endPos.node, endPos.offset);
  sel.removeAllRanges();
  sel.addRange(range);
}

function findTextPos(root: HTMLElement, target: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  if (!node) return { node: root, offset: 0 };
  let remaining = target;
  let last = node;
  while (node) {
    const len = (node.nodeValue ?? "").length;
    if (remaining <= len) return { node, offset: remaining };
    remaining -= len;
    last = node;
    node = walker.nextNode();
  }
  return { node: last, offset: (last.nodeValue ?? "").length };
}

// --- mark operations on the model (char-level, UTF-16 unit consistent) -----

interface Ch {
  ch: string;
  marks: Mark[];
}

function toChars(leaves: RichText): Ch[] {
  const chars: Ch[] = [];
  for (const leaf of leaves) {
    const marks = leaf.marks ?? [];
    for (let i = 0; i < leaf.text.length; i++) {
      chars.push({ ch: leaf.text[i], marks: marks.map((m) => ({ ...m })) });
    }
  }
  return chars;
}

function fromChars(chars: Ch[]): RichText {
  const out: RichText = [];
  for (const c of chars) {
    const last = out[out.length - 1];
    if (last && marksEqual(last.marks, c.marks)) last.text += c.ch;
    else out.push({ text: c.ch, marks: c.marks.length ? c.marks : undefined });
  }
  return out;
}

function setMarkOn(marks: Mark[], mark: Mark): Mark[] {
  return [...marks.filter((m) => m.type !== mark.type), mark];
}
function removeMarkOn(marks: Mark[], type: MarkType): Mark[] {
  return marks.filter((m) => m.type !== type);
}

/** Returns the sub-range [start,end) of a rich-text model, marks preserved. */
export function sliceLeaves(leaves: RichText, start: number, end?: number): RichText {
  const chars = toChars(leaves);
  const slice = chars.slice(start, end ?? chars.length);
  return fromChars(slice);
}

/** Total character length (UTF-16 code units) of a rich-text model. */
export function leavesLength(leaves: RichText): number {
  let n = 0;
  for (const l of leaves) n += l.text.length;
  return n;
}

export function toggleMark(leaves: RichText, start: number, end: number, type: MarkType): RichText {
  if (start >= end) return leaves;
  const chars = toChars(leaves);
  const slice = chars.slice(start, end);
  const allHave = slice.length > 0 && slice.every((c) => c.marks.some((m) => m.type === type));
  for (let i = start; i < end; i++) {
    chars[i].marks = allHave ? removeMarkOn(chars[i].marks, type) : setMarkOn(chars[i].marks, { type });
  }
  return fromChars(chars);
}

export function setValueMark(
  leaves: RichText,
  start: number,
  end: number,
  type: MarkType,
  value: string,
): RichText {
  if (start >= end) return leaves;
  const chars = toChars(leaves);
  for (let i = start; i < end; i++) {
    chars[i].marks =
      value === "default" || value === ""
        ? removeMarkOn(chars[i].marks, type)
        : setMarkOn(chars[i].marks, { type, value });
  }
  return fromChars(chars);
}

export function removeMark(leaves: RichText, start: number, end: number, type: MarkType): RichText {
  if (start >= end) return leaves;
  const chars = toChars(leaves);
  for (let i = start; i < end; i++) chars[i].marks = removeMarkOn(chars[i].marks, type);
  return fromChars(chars);
}

export interface ActiveFormat {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  code: boolean;
  link: string | null;
  color: string | null;
  highlight: string | null;
}

export function activeFormat(leaves: RichText, start: number, end: number): ActiveFormat {
  const empty: ActiveFormat = {
    bold: false, italic: false, underline: false, strike: false, code: false,
    link: null, color: null, highlight: null,
  };
  if (start >= end) return empty;
  const chars = toChars(leaves).slice(start, end);
  if (chars.length === 0) return empty;
  const all = (type: MarkType) => chars.every((c) => c.marks.some((m) => m.type === type));
  const sharedValue = (type: MarkType): string | null => {
    let v: string | null | undefined;
    for (const c of chars) {
      const m = c.marks.find((x) => x.type === type);
      const val = m ? m.value ?? "" : null;
      if (v === undefined) v = val;
      else if (v !== val) return null;
    }
    return v ?? null;
  };
  return {
    bold: all("bold"),
    italic: all("italic"),
    underline: all("underline"),
    strike: all("strike"),
    code: all("code"),
    link: sharedValue("link"),
    color: sharedValue("color"),
    highlight: sharedValue("highlight"),
  };
}

/** Given a caret position, returns the contiguous link span covering it. */
export function linkRangeAt(
  leaves: RichText,
  pos: number,
): { start: number; end: number; url: string } | null {
  const chars = toChars(leaves);
  const linkAt = (i: number): string | null => {
    const c = chars[i];
    if (!c) return null;
    const m = c.marks.find((x) => x.type === "link");
    return m ? m.value ?? "" : null;
  };
  let center = pos;
  let url = linkAt(pos);
  if (url === null && pos > 0) {
    url = linkAt(pos - 1);
    center = pos - 1;
  }
  if (url === null) return null;
  let s = center;
  let e = center + 1;
  while (s > 0 && linkAt(s - 1) === url) s--;
  while (e < chars.length && linkAt(e) === url) e++;
  return { start: s, end: e, url };
}
