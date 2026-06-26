// Block type catalogue used by the slash menu and turn-into menu (R2/R3).
import type { BlockType } from "../../lib/types.ts";

export interface BlockTypeMeta {
  type: BlockType;
  label: string;
  keywords: string;
  icon: string;
  hint: string;
}

export const BLOCK_TYPES: BlockTypeMeta[] = [
  { type: "paragraph", label: "Text", keywords: "text paragraph plain", icon: "¶", hint: "Just start writing with plain text." },
  { type: "heading1", label: "Heading 1", keywords: "h1 heading title big", icon: "H₁", hint: "Big section heading." },
  { type: "heading2", label: "Heading 2", keywords: "h2 heading subtitle", icon: "H₂", hint: "Medium section heading." },
  { type: "heading3", label: "Heading 3", keywords: "h3 heading", icon: "H₃", hint: "Small section heading." },
  { type: "bulleted_list", label: "Bulleted list", keywords: "bullet unordered list ul", icon: "•", hint: "Create a simple bulleted list." },
  { type: "numbered_list", label: "Numbered list", keywords: "numbered ordered list ol", icon: "1.", hint: "Create a numbered list." },
  { type: "todo", label: "To-do list", keywords: "todo task checkbox check", icon: "☑", hint: "Track tasks with a checkbox." },
  { type: "toggle", label: "Toggle list", keywords: "toggle collapse fold", icon: "▸", hint: "Toggles can hide content inside." },
  { type: "quote", label: "Quote", keywords: "quote blockquote", icon: "❝", hint: "Capture a quote." },
  { type: "callout", label: "Callout", keywords: "callout note info box", icon: "💡", hint: "Make writing stand out." },
  { type: "divider", label: "Divider", keywords: "divider line separator hr", icon: "—", hint: "Visually divide blocks." },
  { type: "code", label: "Code", keywords: "code snippet monospace", icon: "</>", hint: "Capture a code snippet." },
  { type: "image", label: "Image", keywords: "image picture photo img", icon: "🖼", hint: "Embed an image by URL or upload." },
];
