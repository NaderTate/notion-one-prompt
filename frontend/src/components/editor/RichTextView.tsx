// Read-only render of a RichText leaf[] model to HTML. Text is escaped by
// leavesToHtml, so dangerouslySetInnerHTML is XSS-safe here.
import { leavesToHtml } from "../../lib/richtext.ts";
import type { RichText } from "../../lib/types.ts";

export function RichTextView({ content, className }: { content: RichText; className?: string }) {
  const html = leavesToHtml(content);
  return (
    <span
      className={`rt ${className ?? ""}`}
      dangerouslySetInnerHTML={{ __html: html || "" }}
    />
  );
}
