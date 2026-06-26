// Left sidebar: workspace header, search, favorites, the page tree (with
// drag-to-reorder and drag-to-reparent), and trash. (R1, R11, R12, R13)
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useStore } from "../store/store.ts";
import { useUI } from "../store/ui.ts";
import { PageMenu } from "./PageMenu.tsx";
import { Popover } from "./ui/Popover.tsx";
import { ChevronRight, Plus, Dots, Search, Star, Trash as TrashIcon, FileIcon, DatabaseIcon } from "./ui/icons.tsx";
import { dragState, clearDrag } from "../lib/dragState.ts";
import type { PageDTO } from "../lib/types.ts";

type Zone = "before" | "after" | "inside";

export function Sidebar() {
  const workspace = useStore((s) => s.workspace);
  const user = useStore((s) => s.user);
  const pages = useStore((s) => s.pages);
  const favorites = useStore((s) => s.favorites);
  const createPage = useStore((s) => s.createPage);
  const movePage = useStore((s) => s.movePage);
  const moveBlock = useStore((s) => s.moveBlock);
  const toast = useStore((s) => s.toast);
  const logout = useStore((s) => s.logout);
  const openTrash = useUI((s) => s.openTrash);
  const openQuickFind = useUI((s) => s.openQuickFind);
  const openInvite = useUI((s) => s.openInvite);
  const navigate = useNavigate();
  const { id: openId } = useParams();

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; zone: Zone } | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [userMenu, setUserMenu] = useState<{ x: number; y: number } | null>(null);

  const childrenOf = useMemo(() => {
    const map = new Map<string | null, PageDTO[]>();
    for (const p of Object.values(pages)) {
      if (p.trashed || p.kind === "row") continue;
      const arr = map.get(p.parentId) ?? [];
      arr.push(p);
      map.set(p.parentId, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.position - b.position);
    return map;
  }, [pages]);

  // Auto-expand ancestors of the open page.
  useEffect(() => {
    if (!openId || !pages[openId]) return;
    const toExpand: string[] = [];
    let cur = pages[openId];
    let guard = 0;
    while (cur?.parentId && guard++ < 100) {
      toExpand.push(cur.parentId);
      cur = pages[cur.parentId];
    }
    if (toExpand.length) setExpanded((s) => new Set([...s, ...toExpand]));
  }, [openId, pages]);

  function toggle(id: string) {
    setExpanded((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function isDescendant(id: string, ancestorId: string): boolean {
    let cur = pages[id];
    let guard = 0;
    while (cur?.parentId && guard++ < 1000) {
      if (cur.parentId === ancestorId) return true;
      cur = pages[cur.parentId];
    }
    return false;
  }

  function performDrop(targetId: string, zone: Zone) {
    const dragId = draggingId;
    setDraggingId(null);
    setDropTarget(null);
    if (!dragId || dragId === targetId) return;
    if (isDescendant(targetId, dragId)) return; // can't move into own subtree
    const target = pages[targetId];
    if (!target) return;

    let parentId: string | null;
    let position: number;
    if (zone === "inside") {
      parentId = targetId;
      const kids = (childrenOf.get(targetId) ?? []).filter((p) => p.id !== dragId);
      position = Math.max(0, ...kids.map((k) => k.position)) + 1;
      setExpanded((s) => new Set([...s, targetId]));
    } else {
      parentId = target.parentId;
      const sibs = (childrenOf.get(parentId) ?? []).filter((p) => p.id !== dragId);
      const idx = sibs.findIndex((s) => s.id === targetId);
      if (zone === "before") {
        const prev = sibs[idx - 1];
        position = prev ? (prev.position + target.position) / 2 : target.position - 1;
      } else {
        const next = sibs[idx + 1];
        position = next ? (target.position + next.position) / 2 : target.position + 1;
      }
    }
    movePage(dragId, parentId, position);
  }

  // A block dragged from the editor dropped onto a page = move it to that page (R6).
  function onBlockDrop(pageId: string) {
    if (dragState.type === "block" && dragState.id) {
      moveBlock(dragState.id, { pageId, parentId: null, position: Date.now() });
      toast("Block moved");
    }
    clearDrag();
  }

  async function newTopPage() {
    const id = await createPage({ title: "" });
    if (id) navigate(`/page/${id}`);
  }

  const roots = childrenOf.get(null) ?? [];
  const favPages = favorites.map((id) => pages[id]).filter((p): p is PageDTO => !!p && !p.trashed);

  return (
    <aside className="w-[260px] shrink-0 bg-sidebar border-r border-line flex flex-col h-full select-none">
      {/* workspace header */}
      <button
        className="flex items-center gap-2 px-3 h-12 hover:bg-hover transition text-left"
        onClick={(e) => setUserMenu({ x: e.clientX, y: e.clientY })}
      >
        <span className="w-6 h-6 rounded grid place-items-center text-white text-xs font-semibold" style={{ backgroundColor: user?.color || "#6E7CE6" }}>
          {(workspace?.name || "W").slice(0, 1).toUpperCase()}
        </span>
        <span className="flex-1 text-sm font-medium truncate">{workspace?.name}</span>
        <ChevronRight className="text-faint rotate-90" size={14} />
      </button>

      {/* actions */}
      <div className="px-2 pt-1">
        <SideButton icon={<Search size={16} />} label="Search" onClick={openQuickFind} kbd="⌘K" />
        <SideButton icon={<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M19 8v6M22 11h-6" strokeLinecap="round" /></svg>} label="Invite members" onClick={openInvite} />
      </div>

      <div className="flex-1 overflow-y-auto px-2 pt-3 pb-4">
        {favPages.length > 0 && (
          <div className="mb-4">
            <SectionLabel>Favorites</SectionLabel>
            {favPages.map((p) => (
              <SidebarItem
                key={"fav-" + p.id}
                page={p}
                depth={0}
                flat
                expanded={expanded}
                childrenOf={childrenOf}
                openId={openId}
                onToggle={toggle}
                onNavigate={(id) => navigate(`/page/${id}`)}
                onMenu={(id, x, y) => setMenu({ id, x, y })}
                onAddChild={async (parentId) => { const id = await createPage({ parentId }); if (id) { setExpanded((s) => new Set([...s, parentId])); navigate(`/page/${id}`); } }}
                draggingId={draggingId}
                dropTarget={dropTarget}
                setDraggingId={setDraggingId}
                setDropTarget={setDropTarget}
                performDrop={performDrop}
                onBlockDrop={onBlockDrop}
              />
            ))}
          </div>
        )}

        <div className="flex items-center justify-between pr-1">
          <SectionLabel>Pages</SectionLabel>
          <button className="text-faint hover:text-ink p-1 rounded hover:bg-hover" onClick={newTopPage} title="New page">
            <Plus size={15} />
          </button>
        </div>
        {roots.length === 0 ? (
          <button onClick={newTopPage} className="menu-item w-full text-faint">
            <Plus size={15} /> New page
          </button>
        ) : (
          roots.map((p) => (
            <SidebarItem
              key={p.id}
              page={p}
              depth={0}
              expanded={expanded}
              childrenOf={childrenOf}
              openId={openId}
              onToggle={toggle}
              onNavigate={(id) => navigate(`/page/${id}`)}
              onMenu={(id, x, y) => setMenu({ id, x, y })}
              onAddChild={async (parentId) => { const id = await createPage({ parentId }); if (id) { setExpanded((s) => new Set([...s, parentId])); navigate(`/page/${id}`); } }}
              draggingId={draggingId}
              dropTarget={dropTarget}
              setDraggingId={setDraggingId}
              setDropTarget={setDropTarget}
              performDrop={performDrop}
              onBlockDrop={onBlockDrop}
            />
          ))
        )}
      </div>

      <div className="px-2 py-2 border-t border-line">
        <SideButton icon={<TrashIcon size={16} />} label="Trash" onClick={openTrash} />
      </div>

      {menu && <PageMenu pageId={menu.id} x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
      {userMenu && (
        <Popover x={userMenu.x} y={userMenu.y} onClose={() => setUserMenu(null)} width={220}>
          <div className="px-3 py-2 border-b border-line">
            <div className="text-sm font-medium truncate">{user?.name}</div>
            <div className="text-xs text-faint truncate">{user?.email}</div>
          </div>
          <button className="w-full text-left px-3 py-2 text-sm hover:bg-hover text-[#e03e3e]" onClick={() => { setUserMenu(null); logout(); }}>
            Log out
          </button>
        </Popover>
      )}
    </aside>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[11px] font-semibold text-faint uppercase tracking-wide px-2 py-1">{children}</div>;
}

function SideButton({ icon, label, onClick, kbd }: { icon: React.ReactNode; label: string; onClick: () => void; kbd?: string }) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md text-sm text-subtle hover:bg-hover transition">
      <span className="text-faint">{icon}</span>
      <span className="flex-1 text-left">{label}</span>
      {kbd && <span className="text-[11px] text-faint">{kbd}</span>}
    </button>
  );
}

interface ItemProps {
  page: PageDTO;
  depth: number;
  flat?: boolean;
  expanded: Set<string>;
  childrenOf: Map<string | null, PageDTO[]>;
  openId?: string;
  onToggle: (id: string) => void;
  onNavigate: (id: string) => void;
  onMenu: (id: string, x: number, y: number) => void;
  onAddChild: (parentId: string) => void;
  draggingId: string | null;
  dropTarget: { id: string; zone: Zone } | null;
  setDraggingId: (id: string | null) => void;
  setDropTarget: (t: { id: string; zone: Zone } | null) => void;
  performDrop: (targetId: string, zone: Zone) => void;
  onBlockDrop: (pageId: string) => void;
}

function SidebarItem(props: ItemProps) {
  const { page, depth, flat, expanded, childrenOf, openId, onToggle, onNavigate, onMenu, onAddChild } = props;
  const kids = flat ? [] : childrenOf.get(page.id) ?? [];
  const isExpanded = expanded.has(page.id);
  const isOpen = openId === page.id;
  const dt = props.dropTarget;
  const showIndicator = dt?.id === page.id;

  function onDragOver(e: React.DragEvent) {
    if (flat) return;
    // A block dragged from the editor can be dropped onto a page (cross-page move).
    if (dragState.type === "block") {
      e.preventDefault();
      props.setDropTarget({ id: page.id, zone: "inside" });
      return;
    }
    if (!props.draggingId) return;
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = e.clientY - rect.top;
    const zone: Zone = y < rect.height * 0.28 ? "before" : y > rect.height * 0.72 ? "after" : "inside";
    props.setDropTarget({ id: page.id, zone });
  }

  return (
    <div>
      <div
        draggable={!flat}
        onDragStart={(e) => { props.setDraggingId(page.id); e.dataTransfer.effectAllowed = "move"; }}
        onDragEnd={() => { props.setDraggingId(null); props.setDropTarget(null); }}
        onDragOver={onDragOver}
        onDrop={(e) => {
          e.preventDefault();
          if (dragState.type === "block") { props.onBlockDrop(page.id); props.setDropTarget(null); return; }
          if (dt) props.performDrop(page.id, dt.zone);
        }}
        onClick={() => onNavigate(page.id)}
        onContextMenu={(e) => { e.preventDefault(); onMenu(page.id, e.clientX, e.clientY); }}
        className={`group relative flex items-center gap-1 pr-1 h-[28px] rounded-md cursor-pointer ${isOpen ? "bg-hover" : "hover:bg-hover"} ${showIndicator && dt?.zone === "inside" ? "ring-2 ring-accent/40" : ""}`}
        style={{ paddingLeft: 4 + depth * 16 }}
      >
        {showIndicator && dt?.zone === "before" && <div className="drop-indicator absolute -top-px left-2 right-2" />}
        {showIndicator && dt?.zone === "after" && <div className="drop-indicator absolute -bottom-px left-2 right-2" />}

        <button
          className={`w-4 h-4 grid place-items-center text-faint hover:bg-line rounded shrink-0 ${kids.length === 0 ? "invisible" : ""}`}
          onClick={(e) => { e.stopPropagation(); onToggle(page.id); }}
        >
          <ChevronRight size={13} className={`transition-transform ${isExpanded ? "rotate-90" : ""}`} />
        </button>
        <span className="w-[18px] text-center shrink-0 text-[15px] leading-none">
          {page.icon || (page.kind === "database" ? <DatabaseIcon size={15} className="text-faint inline" /> : <FileIcon size={15} className="text-faint inline" />)}
        </span>
        <span className={`flex-1 text-sm truncate ${page.title ? "text-ink" : "text-faint"}`}>{page.title || "Untitled"}</span>

        <button className="opacity-0 group-hover:opacity-100 w-5 h-5 grid place-items-center text-faint hover:bg-line rounded shrink-0" onClick={(e) => { e.stopPropagation(); onMenu(page.id, e.clientX, e.clientY); }}>
          <Dots size={15} />
        </button>
        <button className="opacity-0 group-hover:opacity-100 w-5 h-5 grid place-items-center text-faint hover:bg-line rounded shrink-0" onClick={(e) => { e.stopPropagation(); onAddChild(page.id); }} title="Add a page inside">
          <Plus size={15} />
        </button>
      </div>

      {isExpanded && kids.map((k) => (
        <SidebarItem key={k.id} {...props} page={k} depth={depth + 1} flat={false} />
      ))}
    </div>
  );
}
