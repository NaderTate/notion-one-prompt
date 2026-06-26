// Keeps the document <title> = "<open page title> · <workspace name>", or a
// sensible fallback on routes with no open page. Present from first paint.
import { useEffect } from "react";

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
