// The page editor: header (cover, icon, title), block tree with full keyboard
// behavior (R2), slash menu (R3), markdown shortcuts (R4), block drag (R6), and
// the top bar (presence, favorite, share, page menu). Routes database/row
// pages to their views.
import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import { useStore } from "../../store/store.ts";
import { useUI } from "../../store/ui.ts";
import { useDocumentTitle } from "../../lib/useTitle.ts";
import { getBlockEl, focusBlock } from "../../lib/focusRegistry.ts";
import { leavesToHtml, plainText } from "../../lib/richtext.ts";
import { dragState, setDrag, clearDrag } from "../../lib/dragState.ts";
import { newId } from "../../lib/id.ts";
import { PageTitle } from "./PageTitle.tsx";
import { BlockView, type BlockApi } from "./BlockView.tsx";
import { SlashMenu } from "./SlashMenu.tsx";
import { SelectionToolbar } from "./SelectionToolbar.tsx";
import { EmojiPicker } from "./EmojiPicker.tsx";
import { PageMenu } from "../PageMenu.tsx";
import { DatabaseView } from "./database/DatabaseView.tsx";
import { RowProperties } from "./database/RowProperties.tsx";
import { Spinner } from "../ui/Spinner.tsx";
import { Star, Share, Dots, ImageIcon } from "../ui/icons.tsx";
import type { BlockDTO, BlockProps, BlockType, PageDTO, RichText } from "../../lib/types.ts";

interface TreeNode {
  block: BlockDTO;
  children: TreeNode[];
}

const LIST_LIKE: BlockType[] = ["bulleted_list", "numbered_list", "todo"];
const VOID_TYPES: BlockType[] = ["divider", "image", "code"];

export function Editor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const openPage = useStore((s) => s.openPage);
  const page = useStore((s) => (id ? s.pages[id] : undefined));
  const open = useStore((s) => s.open);
  const workspace = useStore((s) => s.workspace);

  useEffect(() => {
    if (id) openPage(id);
  }, [id, openPage]);

  // Redirect away if the open page is trashed or deleted (R13).
  useEffect(() => {
    if (!id) return;
    if (open.pageId === id && !open.loading) {
      if (open.notFound || (page && page.trashed)) navigate("/", { replace: true });
    }
  }, [id, open.pageId, open.loading, open.notFound, page?.trashed]); // eslint-disable-line

  const title = page?.title || "Untitled";
  useDocumentTitle(workspace ? `${title} · ${workspace.name}` : title);

  if (!page) {
    if (open.loading || (id && open.pageId !== id)) {
      return <div className="h-full grid place-items-center"><Spinner /></div>;
    }
    return <div className="h-full grid place-items-center text-faint">Page not found</div>;
  }

  return <EditorInner key={page.id} pageId={page.id} />;
}

function EditorInner({ pageId }: { pageId: string }) {
  const navigate = useNavigate();
  const createPage = useStore((s) => s.createPage);
  const page = useStore((s) => s.pages[pageId])!;
  const blocksRecord = useStore((s) => s.open.blocks);
  const loading = useStore((s) => s.open.loading);
  const presence = useStore((s) => s.presence[pageId]);
  const favorites = useStore((s) => s.favorites);
  const me = useStore((s) => s.user);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const setPageIcon = useStore((s) => s.setPageIcon);
  const setPageCover = useStore((s) => s.setPageCover);
  const createBlock = useStore((s) => s.createBlock);
  const commitBlock = useStore((s) => s.commitBlock);
  const deleteBlock = useStore((s) => s.deleteBlock);
  const moveBlock = useStore((s) => s.moveBlock);
  const snapshotOpenPage = useStore((s) => s.snapshotOpenPage);
  const openShare = useUI((s) => s.openShare);

  const [slash, setSlash] = useState<{ blockId: string; rect: DOMRect; query: string } | null>(null);
  const [iconPicker, setIconPicker] = useState<{ x: number; y: number } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [blockDrop, setBlockDrop] = useState<{ id: string; zone: "before" | "after" } | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [insideDrop, setInsideDrop] = useState<string | null>(null);
  const springRef = useRef<{ id: string | null; timer: number | null }>({ id: null, timer: null });

  const isFav = favorites.includes(pageId);
  const blocks = useMemo(() => Object.values(blocksRecord), [blocksRecord]);

  const tree = useMemo(() => buildTree(blocks), [blocks]);
  const flatOrder = useMemo(() => flatten(tree), [tree]);

  // Debounced version snapshot on meaningful edits (R20).
  const snapSig = useMemo(
    () => blocks.map((b) => `${b.id}:${JSON.stringify(b.content)}:${b.type}:${JSON.stringify(b.props)}`).sort().join("|") + "::" + page.title,
    [blocks, page.title],
  );
  const firstSnap = useRef(true);
  useEffect(() => { firstSnap.current = true; }, [pageId]);
  useEffect(() => {
    if (firstSnap.current) { firstSnap.current = false; return; } // skip the initial load signature
    const t = setTimeout(() => snapshotOpenPage(pageId), 2500);
    return () => clearTimeout(t);
  }, [snapSig, pageId, snapshotOpenPage]);

  // --- block helpers -------------------------------------------------------
  function siblingsOf(parentId: string | null): BlockDTO[] {
    return blocks.filter((b) => b.parentId === parentId).sort((a, b) => a.position - b.position);
  }
  function createBlockAfter(refId: string, partial: Partial<BlockDTO>): string {
    const ref = blocksRecord[refId];
    const sibs = siblingsOf(ref.parentId);
    const idx = sibs.findIndex((b) => b.id === refId);
    const next = sibs[idx + 1];
    const position = next ? (ref.position + next.position) / 2 : ref.position + 1;
    // flushSync so the new block mounts synchronously and can be focused
    // immediately — fast follow-up typing then lands in the right block (R22).
    let createdId = "";
    flushSync(() => {
      const created = createBlock({ id: newId(), pageId, parentId: ref.parentId, position, type: "paragraph", content: [], props: {}, ...partial });
      createdId = created.id;
    });
    return createdId;
  }

  function makeApi(block: BlockDTO): BlockApi {
    return {
      enter(tail) {
        const cur = useStore.getState().open.blocks[block.id] ?? block;
        const headEmpty = plainText(cur.content).length === 0;
        const tailEmpty = plainText(tail).length === 0;
        if (LIST_LIKE.includes(cur.type) && headEmpty && tailEmpty) {
          commitBlock(block.id, { type: "paragraph" });
          const el = getBlockEl(block.id);
          if (el) el.innerHTML = "";
          focusBlock(block.id, "start");
          return;
        }
        const newType = LIST_LIKE.includes(cur.type) ? cur.type : "paragraph";
        const props: BlockProps = cur.type === "todo" ? { checked: false } : {};
        const nid = createBlockAfter(block.id, { type: newType, content: tail, props });
        focusBlock(nid, "start");
      },
      backspace() {
        const idx = flatOrder.indexOf(block.id);
        const prevId = idx > 0 ? flatOrder[idx - 1] : null;
        if (!prevId) {
          if (block.type !== "paragraph") commitBlock(block.id, { type: "paragraph", props: {} });
          return;
        }
        const prev = blocksRecord[prevId];
        if (VOID_TYPES.includes(prev.type)) {
          deleteBlock(prevId);
          focusBlock(block.id, "start");
          return;
        }
        // Reparent this block's children up before merging.
        const kids = siblingsOf(block.id);
        for (const k of kids) moveBlock(k.id, { parentId: prev.id, position: k.position });
        const prevLen = plainText(prev.content).length;
        const merged: RichText = [...prev.content, ...block.content];
        commitBlock(prevId, { content: merged });
        const el = getBlockEl(prevId);
        if (el) el.innerHTML = leavesToHtml(merged);
        deleteBlock(block.id);
        focusBlock(prevId, prevLen);
      },
      indent() {
        if (!LIST_LIKE.includes(block.type)) return;
        const sibs = siblingsOf(block.parentId);
        const idx = sibs.findIndex((b) => b.id === block.id);
        const prevSib = sibs[idx - 1];
        if (!prevSib) return;
        const kids = siblingsOf(prevSib.id);
        const position = kids.length ? Math.max(...kids.map((k) => k.position)) + 1 : 1;
        if (prevSib.type === "toggle" && prevSib.props.collapsed) commitBlock(prevSib.id, { props: { ...prevSib.props, collapsed: false } });
        moveBlock(block.id, { parentId: prevSib.id, position });
        focusBlock(block.id, "end");
      },
      outdent() {
        if (!block.parentId) return;
        const parent = blocksRecord[block.parentId];
        if (!parent) return;
        const gpSibs = siblingsOf(parent.parentId);
        const pIdx = gpSibs.findIndex((b) => b.id === parent.id);
        const next = gpSibs[pIdx + 1];
        const position = next ? (parent.position + next.position) / 2 : parent.position + 1;
        moveBlock(block.id, { parentId: parent.parentId, position });
        focusBlock(block.id, "end");
      },
      convertMarkdown(type, remaining) {
        if (type === "code") {
          commitBlock(block.id, { type: "code", content: remaining });
          focusBlock(block.id, "end");
          return;
        }
        if (type === "divider" || type === "image") {
          commitBlock(block.id, { type, content: [] });
          const nid = createBlockAfter(block.id, { type: "paragraph" });
          focusBlock(nid, "start");
          return;
        }
        const props: BlockProps = type === "todo" ? { checked: false } : {};
        commitBlock(block.id, { type, content: remaining, props });
        const el = getBlockEl(block.id);
        if (el) { el.innerHTML = leavesToHtml(remaining); focusBlock(block.id, "start"); }
      },
      addBelow() {
        const nid = createBlockAfter(block.id, { type: "paragraph" });
        focusBlock(nid, "start");
      },
      duplicate() {
        createBlockAfter(block.id, { type: block.type, content: block.content, props: block.props });
      },
      remove() {
        deleteBlock(block.id);
        setTimeout(() => {
          if (Object.keys(useStore.getState().open.blocks).length === 0) {
            createBlock({ id: newId(), pageId, type: "paragraph", content: [], props: {}, position: 1 });
          }
        }, 0);
      },
      turnInto(type) {
        const patch: { type: BlockType; content?: RichText; props?: BlockProps } = { type };
        if (VOID_TYPES.includes(type) && type !== "code") patch.content = [];
        if (type === "todo") patch.props = { checked: false };
        commitBlock(block.id, patch);
      },
      setProps(props) {
        commitBlock(block.id, { props });
      },
    };
  }

  // --- block drag ----------------------------------------------------------
  // True when `nodeId` lives anywhere under `ancestorId` — used to forbid
  // dropping a block into its own subtree (which would orphan a cycle).
  function isDescendantOf(nodeId: string, ancestorId: string): boolean {
    let cur: BlockDTO | undefined = blocksRecord[nodeId];
    while (cur && cur.parentId) {
      if (cur.parentId === ancestorId) return true;
      cur = blocksRecord[cur.parentId];
    }
    return false;
  }

  // Spring-load: pausing a drag over a collapsed toggle opens it after a beat
  // so the dragged block can be dropped inside.
  function clearSpring() {
    if (springRef.current.timer != null) clearTimeout(springRef.current.timer);
    springRef.current = { id: null, timer: null };
  }
  function scheduleSpring(id: string) {
    if (springRef.current.id === id) return; // already counting down for this toggle
    clearSpring();
    springRef.current.id = id;
    springRef.current.timer = window.setTimeout(() => {
      const b = useStore.getState().open.blocks[id];
      if (b && b.type === "toggle" && b.props.collapsed) {
        commitBlock(id, { props: { ...b.props, collapsed: false } });
      }
      springRef.current = { id: null, timer: null };
    }, 500);
  }
  useEffect(() => clearSpring, []); // cancel any pending timer on unmount

  function endDrag() {
    setBlockDrop(null);
    setInsideDrop(null);
    setDragActive(false);
    clearSpring();
    clearDrag();
  }

  function nestInto(targetId: string, dragId: string) {
    const kids = siblingsOf(targetId);
    const position = kids.length ? Math.min(...kids.map((k) => k.position)) - 1 : 1;
    moveBlock(dragId, { parentId: targetId, position });
  }

  function blockDragControl(target: BlockDTO) {
    return {
      indicator: (blockDrop?.id === target.id ? blockDrop.zone : null) as "before" | "after" | null,
      insideActive: insideDrop === target.id,
      dragActive,
      onDragStart: (e: React.DragEvent) => {
        // Do NOT call setState here: a re-render during `dragstart` makes Chrome
        // abort the native drag. `dragActive` is flipped on the first dragover.
        setDrag("block", target.id);
        e.dataTransfer.effectAllowed = "move";
      },
      onDragEnd: endDrag,
      onDragOver: (e: React.DragEvent) => {
        if (dragState.type !== "block") return;
        if (!dragActive) setDragActive(true);
        if (dragState.id === target.id) return;
        e.preventDefault();
        e.stopPropagation(); // nested rows must not also fire the ancestor's handler
        if (target.type === "toggle" && target.props.collapsed) scheduleSpring(target.id);
        else clearSpring();
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const zone = e.clientY - rect.top < rect.height / 2 ? "before" : "after";
        setBlockDrop({ id: target.id, zone });
        setInsideDrop(null);
      },
      onDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        // Capture drag info BEFORE clearing it.
        const dragId = dragState.id;
        const dragType = dragState.type;
        const zone = blockDrop?.zone ?? "after";
        endDrag();
        if (dragType !== "block" || !dragId || dragId === target.id) return;
        if (isDescendantOf(target.id, dragId)) return;
        const sibs = siblingsOf(target.parentId).filter((b) => b.id !== dragId);
        const idx = sibs.findIndex((b) => b.id === target.id);
        let position: number;
        if (zone === "before") {
          const prev = sibs[idx - 1];
          position = prev ? (prev.position + target.position) / 2 : target.position - 1;
        } else {
          const next = sibs[idx + 1];
          position = next ? (target.position + next.position) / 2 : target.position + 1;
        }
        moveBlock(dragId, { parentId: target.parentId, position });
      },
      // Empty-toggle drop zone: nests the dragged block as the toggle's child.
      onInsideOver: (e: React.DragEvent) => {
        const dragId = dragState.id;
        if (dragState.type !== "block" || !dragId || dragId === target.id) return;
        if (isDescendantOf(target.id, dragId)) return;
        e.preventDefault();
        e.stopPropagation();
        clearSpring();
        setInsideDrop(target.id);
        setBlockDrop(null);
      },
      onInsideDrop: (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        const dragId = dragState.id;
        const dragType = dragState.type;
        endDrag();
        if (dragType !== "block" || !dragId || dragId === target.id) return;
        if (isDescendantOf(target.id, dragId)) return;
        nestInto(target.id, dragId);
      },
    };
  }

  function renderNodes(nodes: TreeNode[]): React.ReactNode {
    // Compute numbered-list ordinals among contiguous siblings.
    let counter = 0;
    return nodes.map((node, i) => {
      if (node.block.type === "numbered_list") counter += 1;
      else counter = 0;
      const childrenEl = node.children.length ? <div>{renderNodes(node.children)}</div> : null;
      return (
        <BlockView
          key={node.block.id}
          block={node.block}
          api={makeApi(node.block)}
          listIndex={node.block.type === "numbered_list" ? counter : undefined}
          slash={{
            active: slash?.blockId === node.block.id,
            open: (rect) => setSlash({ blockId: node.block.id, rect, query: "" }),
            query: (q) => setSlash((s) => (s ? { ...s, query: q } : s)),
            close: () => setSlash(null),
          }}
          drag={blockDragControl(node.block)}
          childrenEl={childrenEl}
        />
      );
    });
  }

  function onSlashSelect(type: BlockType | "database") {
    if (!slash) return;
    const blockId = slash.blockId;
    setSlash(null);
    const el = getBlockEl(blockId);
    // Clear the "/query" text first.
    if (el) el.innerHTML = "";
    commitBlock(blockId, { content: [] });
    if (type === "database") {
      // Create a database as a sub-page and open it.
      createPage({ parentId: pageId, kind: "database", title: "Untitled Database" }).then((id) => {
        if (id) navigate(`/page/${id}`);
      });
      return;
    }
    const api = makeApi(blocksRecord[blockId]);
    if (type === "image" || type === "divider") {
      commitBlock(blockId, { type, content: [] });
      const nid = createBlockAfter(blockId, { type: "paragraph" });
      focusBlock(nid, "start");
    } else {
      api.turnInto(type);
      focusBlock(blockId, "start");
    }
  }

  function addBlockAtEnd() {
    const last = [...flatOrder].reverse().find((bid) => blocksRecord[bid]?.parentId === null);
    if (last) {
      const nid = createBlockAfter(last, { type: "paragraph" });
      focusBlock(nid, "start");
    } else {
      const created = createBlock({ id: newId(), pageId, type: "paragraph", content: [], props: {}, position: 1 });
      focusBlock(created.id, "start");
    }
  }

  const presenceList = (presence ?? []).filter((p) => p.userId !== me?.id || (presence ?? []).length > 1);

  return (
    <div className="h-full overflow-y-auto">
      <SelectionToolbar />

      {/* top bar */}
      <div className="sticky top-0 z-20 bg-paper/90 backdrop-blur flex items-center justify-between px-4 h-11 border-b border-line/60">
        <div className="flex items-center gap-1.5 text-sm text-subtle min-w-0">
          <Breadcrumb pageId={pageId} />
        </div>
        <div className="flex items-center gap-1">
          <PresenceAvatars list={presenceList} />
          <button className="btn-ghost" onClick={() => openShare(pageId)}><Share size={15} /> Share</button>
          <button className="w-8 h-8 grid place-items-center rounded hover:bg-hover text-subtle" onClick={() => toggleFavorite(pageId)}>
            <Star size={17} filled={isFav} className={isFav ? "text-[#f5a623]" : ""} />
          </button>
          <button className="w-8 h-8 grid place-items-center rounded hover:bg-hover text-subtle" onClick={(e) => setMenu({ x: e.clientX - 180, y: e.clientY })}>
            <Dots size={18} />
          </button>
        </div>
      </div>

      {/* cover */}
      {page.cover && (
        <div className="relative group/cover">
          <img src={page.cover} alt="" className="w-full h-[200px] object-cover" />
          <div className="absolute bottom-2 right-3 opacity-0 group-hover/cover:opacity-100 flex gap-1.5">
            <button className="text-xs bg-black/50 text-white px-2 py-1 rounded" onClick={() => { const url = prompt("Cover image URL:", page.cover || ""); if (url !== null) setPageCover(pageId, url || null); }}>Change</button>
            <button className="text-xs bg-black/50 text-white px-2 py-1 rounded" onClick={() => setPageCover(pageId, null)}>Remove</button>
          </div>
        </div>
      )}

      <div className="max-w-[820px] mx-auto px-14 pb-40">
        {/* icon */}
        <div className={page.cover ? "-mt-12" : "pt-16"}>
          {page.icon ? (
            <button className="text-[68px] leading-none hover:bg-hover rounded-lg px-1" onClick={(e) => setIconPicker({ x: e.clientX, y: e.clientY })}>
              {page.icon}
            </button>
          ) : null}
        </div>

        {/* add icon / cover affordances */}
        <div className="flex gap-2 mt-2 mb-1 opacity-0 hover:opacity-100 focus-within:opacity-100 transition h-7 group/afford">
          {!page.icon && (
            <button className="btn-ghost text-xs" onClick={(e) => setIconPicker({ x: e.clientX, y: e.clientY })}>😀 Add icon</button>
          )}
          {!page.cover && (
            <button className="btn-ghost text-xs" onClick={() => { const url = prompt("Cover image URL:"); if (url) setPageCover(pageId, url); }}><ImageIcon size={14} /> Add cover</button>
          )}
        </div>

        {/* title */}
        <div className="mb-1">
          <PageTitle pageId={pageId} title={page.title} onEnter={addBlockAtEnd} />
        </div>

        {/* body */}
        {page.kind === "row" && <RowProperties rowPageId={pageId} />}

        {page.kind === "database" ? (
          <DatabaseView pageId={pageId} />
        ) : loading ? (
          <div className="py-8"><Spinner /></div>
        ) : (
          <div className="mt-2 pl-12">
            {renderNodes(tree)}
            <div className="h-24 cursor-text" onClick={addBlockAtEnd} />
          </div>
        )}
      </div>

      {slash && (
        <SlashMenu rect={slash.rect} query={slash.query} onSelect={onSlashSelect} onClose={() => setSlash(null)} />
      )}
      {iconPicker && (
        <EmojiPicker
          x={iconPicker.x}
          y={iconPicker.y}
          onPick={(e) => setPageIcon(pageId, e)}
          onRemove={() => setPageIcon(pageId, null)}
          onClose={() => setIconPicker(null)}
        />
      )}
      {menu && <PageMenu pageId={pageId} x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
    </div>
  );
}

function PresenceAvatars({ list }: { list: { userId: string; name: string; color: string }[] }) {
  if (!list || list.length === 0) return null;
  return (
    <div className="flex items-center -space-x-1.5 mr-1">
      {list.slice(0, 5).map((p, i) => (
        <span
          key={i}
          title={p.name}
          className="w-6 h-6 rounded-full grid place-items-center text-[10px] text-white font-semibold ring-2 ring-paper"
          style={{ backgroundColor: p.color }}
        >
          {p.name.slice(0, 1).toUpperCase()}
        </span>
      ))}
    </div>
  );
}

function Breadcrumb({ pageId }: { pageId: string }) {
  const pages = useStore((s) => s.pages);
  const navigate = useNavigate();
  const chain: { id: string; title: string; icon: string | null }[] = [];
  let cur: PageDTO | undefined = pages[pageId];
  let guard = 0;
  while (cur && guard++ < 50) {
    chain.unshift({ id: cur.id, title: cur.title || "Untitled", icon: cur.icon });
    cur = cur.parentId ? pages[cur.parentId] : undefined;
  }
  return (
    <div className="flex items-center gap-1 min-w-0">
      {chain.map((c, i) => (
        <span key={c.id} className="flex items-center gap-1 min-w-0">
          {i > 0 && <span className="text-faint">/</span>}
          <button className="px-1.5 py-0.5 rounded hover:bg-hover truncate max-w-[200px] flex items-center gap-1" onClick={() => navigate(`/page/${c.id}`)}>
            {c.icon && <span>{c.icon}</span>}
            <span className="truncate">{c.title}</span>
          </button>
        </span>
      ))}
    </div>
  );
}

// --- tree helpers ----------------------------------------------------------
function buildTree(blocks: BlockDTO[]): TreeNode[] {
  const byParent = new Map<string | null, BlockDTO[]>();
  for (const b of blocks) {
    const arr = byParent.get(b.parentId) ?? [];
    arr.push(b);
    byParent.set(b.parentId, arr);
  }
  const level = (parentId: string | null): TreeNode[] =>
    (byParent.get(parentId) ?? [])
      .sort((a, b) => a.position - b.position)
      .map((block) => ({ block, children: level(block.id) }));
  return level(null);
}
function flatten(nodes: TreeNode[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    out.push(n.block.id);
    out.push(...flatten(n.children));
  }
  return out;
}
