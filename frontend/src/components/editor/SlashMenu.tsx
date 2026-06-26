// Slash command menu (R3): filterable list of every block type, fully
// keyboard-drivable (arrows / Enter / Escape). The query comes from the text
// the user keeps typing in the block after "/".
import { useEffect, useMemo, useRef, useState } from "react";
import { BLOCK_TYPES } from "./blockTypes.tsx";
import type { BlockType } from "../../lib/types.ts";

const DATABASE_ITEM = {
  type: "database" as BlockType | "database",
  label: "Database",
  keywords: "database table board list grid collection",
  icon: "▦",
  hint: "Add a database as a sub-page with Table/Board/List views.",
};

export function SlashMenu({
  rect,
  query,
  onSelect,
  onClose,
}: {
  rect: DOMRect;
  query: string;
  onSelect: (type: BlockType | "database") => void;
  onClose: () => void;
}) {
  const items = useMemo(() => {
    const all = [...BLOCK_TYPES, DATABASE_ITEM];
    const q = query.trim().toLowerCase();
    if (!q) return all;
    return all.filter((b) => b.label.toLowerCase().includes(q) || b.keywords.includes(q));
  }, [query]);

  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        setActive((a) => Math.min(a + 1, items.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        setActive((a) => Math.max(a - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (items[active]) onSelect(items[active].type);
        else onClose();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        setActive((a) => (a + 1) % Math.max(items.length, 1));
      }
    }
    // Capture phase so the block's own keydown doesn't also act on these keys.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [items, active, onSelect, onClose]);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-i="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (items.length === 0) {
    return (
      <div className="fixed z-[70] bg-paper rounded-lg shadow-xl border border-line px-3 py-2 text-sm text-faint" style={pos(rect)}>
        No matching blocks
      </div>
    );
  }

  return (
    <div ref={listRef} className="fixed z-[70] bg-paper rounded-lg shadow-xl border border-line py-1.5 w-[300px] max-h-[320px] overflow-auto" style={pos(rect)}>
      <div className="px-3 py-1 text-[11px] font-semibold text-faint uppercase">Basic blocks</div>
      {items.map((b, i) => (
        <button
          key={b.type}
          data-i={i}
          onMouseEnter={() => setActive(i)}
          onMouseDown={(e) => { e.preventDefault(); onSelect(b.type); }}
          className={`w-full flex items-center gap-3 px-3 py-1.5 text-left ${i === active ? "bg-hover" : ""}`}
        >
          <span className="w-9 h-9 grid place-items-center border border-line rounded-md text-sm bg-paper shrink-0">{b.icon}</span>
          <span className="min-w-0">
            <span className="block text-sm text-ink">{b.label}</span>
            <span className="block text-xs text-faint truncate">{b.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function pos(rect: DOMRect): React.CSSProperties {
  const left = Math.min(rect.left, window.innerWidth - 312);
  const top = Math.min(rect.bottom + 6, window.innerHeight - 330);
  return { left: Math.max(8, left), top: Math.max(8, top) };
}
