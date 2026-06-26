// Cell editors for the 7 property types (R7). Used by Table cells and the
// row-as-page property panel. Each editor calls onChange with the new value;
// the store persists + broadcasts it.
import { useEffect, useRef, useState } from "react";
import { useStore } from "../../../store/store.ts";
import { Popover } from "../../ui/Popover.tsx";
import { newId } from "../../../lib/id.ts";
import type { DbPropertyDTO, SelectOption } from "../../../lib/types.ts";

export const SELECT_PALETTE = [
  "#EB5757", "#F2994A", "#F2C94C", "#27AE60", "#2F80ED", "#9B51E0", "#BB6BD9", "#787774",
];

export function pillStyle(color: string): React.CSSProperties {
  return { backgroundColor: color + "2e", color: "#37352f" };
}

export function Cell({
  property,
  value,
  onChange,
  compact,
}: {
  property: DbPropertyDTO;
  value: unknown;
  onChange: (v: unknown) => void;
  compact?: boolean;
}) {
  switch (property.type) {
    case "text": return <TextCell value={value} onChange={onChange} />;
    case "number": return <NumberCell value={value} onChange={onChange} />;
    case "checkbox": return <CheckboxCell value={value} onChange={onChange} />;
    case "date": return <DateCell value={value} onChange={onChange} />;
    case "select": return <SelectCell property={property} value={value} onChange={onChange} multi={false} compact={compact} />;
    case "multi_select": return <SelectCell property={property} value={value} onChange={onChange} multi compact={compact} />;
    case "person": return <PersonCell value={value} onChange={onChange} compact={compact} />;
    default: return null;
  }
}

function TextCell({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const [v, setV] = useState(String(value ?? ""));
  useEffect(() => setV(String(value ?? "")), [value]);
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== String(value ?? "") && onChange(v)}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className="w-full bg-transparent outline-none text-sm px-2 py-1"
      placeholder="Empty"
    />
  );
}

function NumberCell({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const [v, setV] = useState(value == null ? "" : String(value));
  useEffect(() => setV(value == null ? "" : String(value)), [value]);
  return (
    <input
      type="number"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => { const n = v === "" ? null : Number(v); if (n !== value) onChange(n); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      className="w-full bg-transparent outline-none text-sm px-2 py-1 tabular-nums"
      placeholder="Empty"
    />
  );
}

function CheckboxCell({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  return (
    <div className="px-2 py-1">
      <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} className="cursor-pointer accent-accent" />
    </div>
  );
}

function DateCell({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const str = typeof value === "string" ? value.slice(0, 10) : "";
  return (
    <input
      type="date"
      value={str}
      onChange={(e) => onChange(e.target.value || null)}
      className="w-full bg-transparent outline-none text-sm px-2 py-1 text-subtle"
    />
  );
}

function SelectCell({
  property,
  value,
  onChange,
  multi,
  compact,
}: {
  property: DbPropertyDTO;
  value: unknown;
  onChange: (v: unknown) => void;
  multi: boolean;
  compact?: boolean;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [query, setQuery] = useState("");
  const patchProperty = useStore((s) => s.patchProperty);
  const options = property.options;
  const selectedIds: string[] = multi ? (Array.isArray(value) ? value as string[] : []) : value ? [value as string] : [];
  const selected = selectedIds.map((id) => options.find((o) => o.id === id)).filter(Boolean) as SelectOption[];

  function toggle(optId: string) {
    if (multi) {
      const next = selectedIds.includes(optId) ? selectedIds.filter((i) => i !== optId) : [...selectedIds, optId];
      onChange(next);
    } else {
      onChange(selectedIds.includes(optId) ? null : optId);
      setMenu(null);
    }
  }

  function createOption() {
    const name = query.trim();
    if (!name) return;
    const opt: SelectOption = { id: newId(), name, color: SELECT_PALETTE[options.length % SELECT_PALETTE.length] };
    patchProperty(property.id, { options: [...options, opt] });
    setQuery("");
    toggle(opt.id);
  }

  const filtered = options.filter((o) => o.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      <button className="w-full text-left px-2 py-1 min-h-[28px] flex flex-wrap gap-1 items-center" onClick={(e) => setMenu({ x: e.clientX, y: e.clientY })}>
        {selected.length === 0 ? (
          <span className="text-faint text-sm">Empty</span>
        ) : (
          selected.map((o) => (
            <span key={o.id} className="text-xs px-2 py-0.5 rounded" style={pillStyle(o.color)}>{o.name}</span>
          ))
        )}
      </button>
      {menu && (
        <Popover x={menu.x} y={menu.y} onClose={() => setMenu(null)} width={240}>
          <div className="px-2 pt-2 pb-1">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && filtered.length === 0) createOption(); }}
              placeholder="Search or create…"
              className="w-full h-7 px-2 text-sm border border-line rounded outline-none"
            />
          </div>
          <div className="max-h-60 overflow-auto py-1">
            {filtered.map((o) => (
              <button key={o.id} className="w-full flex items-center gap-2 px-2.5 py-1 text-sm hover:bg-hover" onClick={() => toggle(o.id)}>
                <span className="text-xs px-2 py-0.5 rounded flex-1 text-left" style={pillStyle(o.color)}>{o.name}</span>
                {selectedIds.includes(o.id) && <span className="text-accent">✓</span>}
              </button>
            ))}
            {query.trim() && !options.some((o) => o.name.toLowerCase() === query.trim().toLowerCase()) && (
              <button className="w-full flex items-center gap-2 px-2.5 py-1 text-sm hover:bg-hover text-subtle" onClick={createOption}>
                Create <span className="text-xs px-2 py-0.5 rounded" style={pillStyle(SELECT_PALETTE[options.length % SELECT_PALETTE.length])}>{query.trim()}</span>
              </button>
            )}
          </div>
        </Popover>
      )}
    </>
  );
}

function PersonCell({ value, onChange, compact }: { value: unknown; onChange: (v: unknown) => void; compact?: boolean }) {
  const members = useStore((s) => s.members);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const member = members.find((m) => m.id === value);

  return (
    <>
      <button className="w-full text-left px-2 py-1 min-h-[28px] flex items-center gap-1.5" onClick={(e) => setMenu({ x: e.clientX, y: e.clientY })}>
        {member ? (
          <>
            <span className="w-5 h-5 rounded-full grid place-items-center text-[10px] text-white font-semibold" style={{ backgroundColor: member.color }}>
              {member.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="text-sm">{member.name}</span>
          </>
        ) : (
          <span className="text-faint text-sm">Empty</span>
        )}
      </button>
      {menu && (
        <Popover x={menu.x} y={menu.y} onClose={() => setMenu(null)} width={220}>
          <div className="py-1 max-h-60 overflow-auto">
            <button className="w-full text-left px-3 py-1.5 text-sm hover:bg-hover text-faint" onClick={() => { onChange(null); setMenu(null); }}>Clear</button>
            {members.map((m) => (
              <button key={m.id} className="w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-hover" onClick={() => { onChange(m.id); setMenu(null); }}>
                <span className="w-5 h-5 rounded-full grid place-items-center text-[10px] text-white font-semibold" style={{ backgroundColor: m.color }}>{m.name.slice(0, 1).toUpperCase()}</span>
                {m.name}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}
