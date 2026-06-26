// Quick find (R11): Ctrl/Cmd+K. Searches page titles and block text live,
// keyboard-drivable, navigates to a result on select.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useUI } from "../../store/ui.ts";
import { api } from "../../lib/api.ts";
import { Modal } from "../ui/Modal.tsx";
import { Search, FileIcon } from "../ui/icons.tsx";

interface Result {
  pageId: string;
  title: string;
  icon: string | null;
  snippet: string;
}

export function QuickFind() {
  const open = useUI((s) => s.quickFind);
  const close = useUI((s) => s.closeQuickFind);
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setResults([]);
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(async () => {
      if (!q.trim()) {
        setResults([]);
        return;
      }
      try {
        const res = await api.search(q.trim());
        setResults(res.results);
        setActive(0);
      } catch {
        /* ignore */
      }
    }, 140);
    return () => clearTimeout(t);
  }, [q, open]);

  if (!open) return null;

  function choose(r: Result) {
    navigate(`/page/${r.pageId}`);
    close();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (results[active]) choose(results[active]);
    }
  }

  return (
    <Modal onClose={close} width={560} align="top">
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-line">
        <Search className="text-faint" />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search pages and text…"
          className="flex-1 outline-none text-[15px] bg-transparent"
        />
        <kbd className="text-[11px] text-faint border border-line rounded px-1.5 py-0.5">Esc</kbd>
      </div>
      <div className="max-h-[50vh] overflow-auto py-1.5">
        {results.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-faint">
            {q.trim() ? "No results" : "Type to search across your workspace"}
          </div>
        ) : (
          results.map((r, i) => (
            <button
              key={r.pageId}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(r)}
              className={`w-full flex items-center gap-3 px-4 py-2 text-left ${i === active ? "bg-hover" : ""}`}
            >
              <span className="w-5 text-center">{r.icon || <FileIcon className="text-faint inline" />}</span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm text-ink truncate">{r.title}</span>
                {r.snippet && <span className="block text-xs text-faint truncate">…{r.snippet}…</span>}
              </span>
            </button>
          ))
        )}
      </div>
    </Modal>
  );
}
