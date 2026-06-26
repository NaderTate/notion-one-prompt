// Database with Table / Board / List views (R7). Properties of 7 types,
// add/rename/reorder/delete; rows are pages; board groups by a select property
// with draggable cards; deleting the board's group-by property recovers
// gracefully (the server resets it and the board falls back to ungrouped).
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useStore } from "../../../store/store.ts";
import { Popover } from "../../ui/Popover.tsx";
import { Cell, pillStyle } from "./cells.tsx";
import { Plus, Dots, Trash, FileIcon } from "../../ui/icons.tsx";
import type { DbPropertyDTO, DbViewDTO, PageDTO, PropertyType } from "../../../lib/types.ts";

const PROP_TYPES: { type: PropertyType; label: string; icon: string }[] = [
  { type: "text", label: "Text", icon: "≡" },
  { type: "number", label: "Number", icon: "#" },
  { type: "select", label: "Select", icon: "◉" },
  { type: "multi_select", label: "Multi-select", icon: "☰" },
  { type: "date", label: "Date", icon: "📅" },
  { type: "checkbox", label: "Checkbox", icon: "☑" },
  { type: "person", label: "Person", icon: "@" },
];

export function DatabaseView({ pageId }: { pageId: string }) {
  const propertiesMap = useStore((s) => s.properties);
  const viewsMap = useStore((s) => s.views);
  const pages = useStore((s) => s.pages);
  const activeViewId = useStore((s) => s.open.activeViewId);
  const setActiveView = useStore((s) => s.setActiveView);
  const addView = useStore((s) => s.addView);
  const addRow = useStore((s) => s.addRow);

  const properties = useMemo(
    () => Object.values(propertiesMap).filter((p) => p.pageId === pageId).sort((a, b) => a.position - b.position),
    [propertiesMap, pageId],
  );
  const views = useMemo(
    () => Object.values(viewsMap).filter((v) => v.pageId === pageId).sort((a, b) => a.position - b.position),
    [viewsMap, pageId],
  );
  const rows = useMemo(
    () => Object.values(pages).filter((p) => p.parentId === pageId && p.kind === "row" && !p.trashed).sort((a, b) => a.position - b.position),
    [pages, pageId],
  );

  const activeView = views.find((v) => v.id === activeViewId) ?? views[0];

  return (
    <div className="mt-3">
      {/* view tabs */}
      <div className="flex items-center gap-1 border-b border-line mb-2">
        {views.map((v) => (
          <button
            key={v.id}
            onClick={() => setActiveView(v.id)}
            className={`px-2.5 py-1.5 text-sm -mb-px border-b-2 ${activeView?.id === v.id ? "border-ink text-ink font-medium" : "border-transparent text-subtle hover:text-ink"}`}
          >
            {v.name}
          </button>
        ))}
        <button
          className="px-2 py-1.5 text-subtle hover:text-ink"
          title="Add view"
          onClick={() => {
            const type = views.length % 3 === 0 ? "table" : views.length % 3 === 1 ? "board" : "list";
            addView(pageId, { name: type[0].toUpperCase() + type.slice(1), type });
          }}
        >
          <Plus size={15} />
        </button>
      </div>

      {activeView?.type === "board" ? (
        <BoardView pageId={pageId} view={activeView} properties={properties} rows={rows} />
      ) : activeView?.type === "list" ? (
        <ListView properties={properties} rows={rows} />
      ) : (
        <TableView pageId={pageId} properties={properties} rows={rows} />
      )}

      <button className="mt-2 flex items-center gap-1.5 text-sm text-subtle hover:text-ink px-1 py-1" onClick={() => addRow(pageId)}>
        <Plus size={15} /> New
      </button>
    </div>
  );
}

// --- shared bits -----------------------------------------------------------

function useRowValue(rowId: string, propertyId: string) {
  const value = useStore((s) => s.rowValues[rowId]?.[propertyId]);
  const setRowValue = useStore((s) => s.setRowValue);
  return [value, (v: unknown) => setRowValue(rowId, propertyId, v)] as const;
}

function RowValueCell({ row, property, compact }: { row: PageDTO; property: DbPropertyDTO; compact?: boolean }) {
  const [value, set] = useRowValue(row.id, property.id);
  return <Cell property={property} value={value} onChange={set} compact={compact} />;
}

function PropertyHeader({ property }: { property: DbPropertyDTO }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const patchProperty = useStore((s) => s.patchProperty);
  const deleteProperty = useStore((s) => s.deleteProperty);
  const [renaming, setRenaming] = useState(false);
  const typeIcon = PROP_TYPES.find((t) => t.type === property.type)?.icon ?? "≡";

  return (
    <>
      {renaming ? (
        <input
          autoFocus
          defaultValue={property.name}
          onBlur={(e) => { patchProperty(property.id, { name: e.target.value || "Untitled" }); setRenaming(false); }}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className="w-full bg-paper border border-accent rounded px-1 text-sm font-medium outline-none"
        />
      ) : (
        <button className="flex items-center gap-1.5 w-full text-left hover:bg-hover rounded px-1 py-0.5" onClick={(e) => setMenu({ x: e.clientX, y: e.clientY })}>
          <span className="text-faint text-xs">{typeIcon}</span>
          <span className="text-subtle text-[13px] font-medium truncate">{property.name}</span>
        </button>
      )}
      {menu && (
        <Popover x={menu.x} y={menu.y} onClose={() => setMenu(null)} width={220}>
          <button className="menu-item w-full" onClick={() => { setRenaming(true); setMenu(null); }}>Rename</button>
          <div className="px-3 py-1 text-[11px] font-semibold text-faint uppercase mt-1">Type</div>
          <div className="max-h-44 overflow-auto">
            {PROP_TYPES.map((t) => (
              <button key={t.type} className={`w-full flex items-center gap-2.5 px-3 py-1 text-sm hover:bg-hover ${property.type === t.type ? "text-accent" : ""}`} onClick={() => { patchProperty(property.id, { type: t.type }); setMenu(null); }}>
                <span className="w-4 text-center text-faint">{t.icon}</span>{t.label}
              </button>
            ))}
          </div>
          <div className="my-1 border-t border-line" />
          <button className="w-full flex items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-hover text-[#e03e3e]" onClick={() => { deleteProperty(property.id); setMenu(null); }}><Trash size={14} />Delete property</button>
        </Popover>
      )}
    </>
  );
}

function AddPropertyButton({ pageId }: { pageId: string }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const addProperty = useStore((s) => s.addProperty);
  return (
    <>
      <button className="px-2 py-1 text-faint hover:text-ink hover:bg-hover rounded" onClick={(e) => setMenu({ x: e.clientX, y: e.clientY })} title="Add property">
        <Plus size={15} />
      </button>
      {menu && (
        <Popover x={menu.x} y={menu.y} onClose={() => setMenu(null)} width={220}>
          <div className="px-3 py-1 text-[11px] font-semibold text-faint uppercase">New property</div>
          {PROP_TYPES.map((t) => (
            <button key={t.type} className="w-full flex items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-hover" onClick={() => { addProperty(pageId, { name: t.label, type: t.type }); setMenu(null); }}>
              <span className="w-4 text-center text-faint">{t.icon}</span>{t.label}
            </button>
          ))}
        </Popover>
      )}
    </>
  );
}

function RowTitle({ row }: { row: PageDTO }) {
  const renamePage = useStore((s) => s.renamePage);
  const [v, setV] = useState(row.title);
  return (
    <input
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== row.title && renamePage(row.id, v)}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
      placeholder="Untitled"
      className="w-full bg-transparent outline-none text-sm px-2 py-1 font-medium"
    />
  );
}

// --- Table -----------------------------------------------------------------

function TableView({ pageId, properties, rows }: { pageId: string; properties: DbPropertyDTO[]; rows: PageDTO[] }) {
  const navigate = useNavigate();
  const deletePagePermanently = useStore((s) => s.deletePagePermanently);

  return (
    <div className="overflow-x-auto border border-line rounded-md">
      <table className="w-full border-collapse text-sm" style={{ minWidth: 480 }}>
        <thead>
          <tr className="border-b border-line">
            <th className="text-left border-r border-line" style={{ width: 260, minWidth: 260 }}><span className="text-subtle text-[13px] font-medium px-2">Name</span></th>
            {properties.map((p) => (
              <th key={p.id} className="text-left border-r border-line" style={{ width: 170, minWidth: 150 }}><PropertyHeader property={p} /></th>
            ))}
            <th className="w-10"><AddPropertyButton pageId={pageId} /></th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={properties.length + 2} className="text-center text-faint text-sm py-6">No rows yet</td></tr>
          ) : (
            rows.map((row) => (
              <tr key={row.id} className="border-b border-line group/row hover:bg-sidebar/60">
                <td className="border-r border-line relative" style={{ width: 260, minWidth: 260 }}>
                  <div className="flex items-center">
                    <div className="flex-1 min-w-0"><RowTitle row={row} /></div>
                    <button className="opacity-0 group-hover/row:opacity-100 text-xs text-subtle hover:bg-hover rounded px-1.5 py-0.5 mr-1" onClick={() => navigate(`/page/${row.id}`)}>Open</button>
                    <button className="opacity-0 group-hover/row:opacity-100 text-[#e03e3e] hover:bg-[#fdebec] rounded p-1 mr-1" onClick={() => deletePagePermanently(row.id)}><Trash size={13} /></button>
                  </div>
                </td>
                {properties.map((p) => (
                  <td key={p.id} className="border-r border-line align-top"><RowValueCell row={row} property={p} /></td>
                ))}
                <td />
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

// --- List ------------------------------------------------------------------

function ListView({ properties, rows }: { properties: DbPropertyDTO[]; rows: PageDTO[] }) {
  const navigate = useNavigate();
  if (rows.length === 0) return <div className="text-faint text-sm py-6 text-center border border-line rounded-md">No rows yet</div>;
  return (
    <div className="border border-line rounded-md divide-y divide-line">
      {rows.map((row) => (
        <button key={row.id} onClick={() => navigate(`/page/${row.id}`)} className="w-full flex items-center gap-3 px-3 py-2 hover:bg-hover text-left">
          <FileIcon size={15} className="text-faint shrink-0" />
          <span className="text-sm font-medium flex-1 truncate">{row.title || "Untitled"}</span>
          <span className="flex items-center gap-1.5 shrink-0">
            {properties.slice(0, 3).map((p) => <InlineValue key={p.id} row={row} property={p} />)}
          </span>
        </button>
      ))}
    </div>
  );
}

function InlineValue({ row, property }: { row: PageDTO; property: DbPropertyDTO }) {
  const value = useStore((s) => s.rowValues[row.id]?.[property.id]);
  const members = useStore((s) => s.members);
  if (value == null || value === "" || (Array.isArray(value) && value.length === 0)) return null;
  if (property.type === "select") {
    const opt = property.options.find((o) => o.id === value);
    return opt ? <span className="text-xs px-2 py-0.5 rounded" style={pillStyle(opt.color)}>{opt.name}</span> : null;
  }
  if (property.type === "multi_select" && Array.isArray(value)) {
    return <>{value.map((id) => { const o = property.options.find((x) => x.id === id); return o ? <span key={id} className="text-xs px-2 py-0.5 rounded" style={pillStyle(o.color)}>{o.name}</span> : null; })}</>;
  }
  if (property.type === "checkbox") return value ? <span className="text-xs text-subtle">✓ Done</span> : null;
  if (property.type === "person") {
    const m = members.find((x) => x.id === value);
    if (!m) return null;
    return (
      <span className="text-xs text-subtle inline-flex items-center gap-1">
        <span className="w-4 h-4 rounded-full grid place-items-center text-[9px] text-white font-semibold" style={{ backgroundColor: m.color }}>{m.name.slice(0, 1).toUpperCase()}</span>
        {m.name}
      </span>
    );
  }
  if (property.type === "date") return <span className="text-xs text-subtle">{String(value)}</span>;
  if (property.type === "number") return <span className="text-xs text-subtle tabular-nums">{String(value)}</span>;
  return <span className="text-xs text-subtle">{String(value)}</span>;
}

// --- Board -----------------------------------------------------------------

function BoardView({ pageId, view, properties, rows }: { pageId: string; view: DbViewDTO; properties: DbPropertyDTO[]; rows: PageDTO[] }) {
  const navigate = useNavigate();
  const patchView = useStore((s) => s.patchView);
  const setRowValue = useStore((s) => s.setRowValue);
  const rowValuesMap = useStore((s) => s.rowValues);
  const [groupMenu, setGroupMenu] = useState<{ x: number; y: number } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<string | null>(null);

  const selectProps = properties.filter((p) => p.type === "select");
  const groupProp = properties.find((p) => p.id === view.groupByPropertyId && p.type === "select") ?? null;

  if (!groupProp) {
    return (
      <div className="border border-line rounded-md p-6 text-center">
        <p className="text-subtle text-sm mb-3">Group this board by a Select property to see columns.</p>
        {selectProps.length > 0 ? (
          <select
            className="border border-line rounded px-2 py-1 text-sm"
            onChange={(e) => e.target.value && patchView(view.id, { groupByPropertyId: e.target.value })}
            defaultValue=""
          >
            <option value="" disabled>Choose a property…</option>
            {selectProps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        ) : (
          <p className="text-faint text-xs">Add a Select property first.</p>
        )}
        {/* Still show ungrouped cards so nothing is lost. */}
        <div className="flex gap-3 mt-4 overflow-x-auto">
          <Column title="All" rows={rows} properties={properties} groupProp={null} onOpen={(id) => navigate(`/page/${id}`)} />
        </div>
      </div>
    );
  }

  const columns = [
    ...groupProp.options.map((o) => ({ id: o.id, name: o.name, color: o.color })),
    { id: "__none__", name: "No " + groupProp.name, color: "#cccccc" },
  ];

  function rowsFor(colId: string): PageDTO[] {
    return rows.filter((r) => {
      const v = rowValuesMap[r.id]?.[groupProp!.id];
      return colId === "__none__" ? !v : v === colId;
    });
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-2 text-sm text-subtle">
        <span>Group by</span>
        <button className="px-2 py-0.5 rounded hover:bg-hover border border-line" onClick={(e) => setGroupMenu({ x: e.clientX, y: e.clientY })}>{groupProp.name} ▾</button>
        {groupMenu && (
          <Popover x={groupMenu.x} y={groupMenu.y} onClose={() => setGroupMenu(null)} width={200}>
            {selectProps.map((p) => (
              <button key={p.id} className="menu-item w-full" onClick={() => { patchView(view.id, { groupByPropertyId: p.id }); setGroupMenu(null); }}>{p.name}</button>
            ))}
          </Popover>
        )}
      </div>
      <div className="flex gap-3 overflow-x-auto pb-2">
        {columns.map((col) => (
          <div
            key={col.id}
            onDragOver={(e) => { if (dragId) { e.preventDefault(); setOverCol(col.id); } }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId) setRowValue(dragId, groupProp.id, col.id === "__none__" ? null : col.id);
              setDragId(null);
              setOverCol(null);
            }}
            className={`w-[260px] shrink-0 rounded-md p-2 ${overCol === col.id ? "bg-hover" : "bg-sidebar/60"}`}
          >
            <div className="flex items-center gap-2 px-1 mb-2">
              <span className="text-xs px-2 py-0.5 rounded" style={pillStyle(col.color)}>{col.name}</span>
              <span className="text-faint text-xs">{rowsFor(col.id).length}</span>
            </div>
            <div className="space-y-2">
              {rowsFor(col.id).map((row) => (
                <div
                  key={row.id}
                  draggable
                  onDragStart={() => setDragId(row.id)}
                  onDragEnd={() => { setDragId(null); setOverCol(null); }}
                  onClick={() => navigate(`/page/${row.id}`)}
                  className="bg-paper border border-line rounded-md p-2.5 cursor-pointer hover:border-faint shadow-sm"
                >
                  <div className="text-sm font-medium mb-1">{row.title || "Untitled"}</div>
                  <div className="flex flex-wrap gap-1">
                    {properties.filter((p) => p.id !== groupProp.id).slice(0, 4).map((p) => <InlineValue key={p.id} row={row} property={p} />)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Column({ title, rows, properties, groupProp, onOpen }: { title: string; rows: PageDTO[]; properties: DbPropertyDTO[]; groupProp: DbPropertyDTO | null; onOpen: (id: string) => void }) {
  return (
    <div className="w-[260px] shrink-0 rounded-md p-2 bg-sidebar/60">
      <div className="text-xs text-subtle px-1 mb-2">{title} · {rows.length}</div>
      <div className="space-y-2">
        {rows.map((row) => (
          <div key={row.id} onClick={() => onOpen(row.id)} className="bg-paper border border-line rounded-md p-2.5 cursor-pointer hover:border-faint">
            <div className="text-sm font-medium">{row.title || "Untitled"}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
