// Renders a single block with its hover chrome (add button, drag handle, block
// menu) and type-specific UI, embedding the EditableBlock / CodeBlock content.
import { useRef, useState } from "react";
import type { BlockDTO, BlockProps, BlockType, RichText } from "../../lib/types.ts";
import { EditableBlock, type BlockEditingCallbacks } from "./EditableBlock.tsx";
import { CodeBlock } from "./CodeBlock.tsx";
import { EmojiPicker } from "./EmojiPicker.tsx";
import { LinkEditor } from "./LinkEditor.tsx";
import { setLinkCmd } from "../../lib/editorCommands.ts";
import { getSelectionOffsets, htmlToLeaves, linkRangeAt } from "../../lib/richtext.ts";
import { Popover } from "../ui/Popover.tsx";
import { Plus, GripVertical, Trash, Copy, ImageIcon } from "../ui/icons.tsx";
import { BLOCK_TYPES } from "./blockTypes.tsx";

export interface BlockApi {
  enter: (tail: RichText) => void;
  backspace: () => void;
  indent: () => void;
  outdent: () => void;
  convertMarkdown: (type: BlockType, remaining: RichText) => void;
  addBelow: () => void;
  duplicate: () => void;
  remove: () => void;
  turnInto: (type: BlockType) => void;
  setProps: (props: BlockProps) => void;
}

interface SlashControl {
  active: boolean;
  open: (rect: DOMRect) => void;
  query: (q: string) => void;
  close: () => void;
}

interface DragControl {
  indicator: "before" | "after" | null;
  insideActive: boolean;
  dragActive: boolean;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onInsideOver: (e: React.DragEvent) => void;
  onInsideDrop: (e: React.DragEvent) => void;
}

const PLACEHOLDERS: Partial<Record<BlockType, string>> = {
  paragraph: "Write something, or press '/' for commands…",
  heading1: "Heading 1",
  heading2: "Heading 2",
  heading3: "Heading 3",
  bulleted_list: "List",
  numbered_list: "List",
  todo: "To-do",
  toggle: "Toggle",
  quote: "Empty quote",
  callout: "Callout",
};

export function BlockView({
  block,
  api,
  slash,
  drag,
  childrenEl,
  listIndex,
}: {
  block: BlockDTO;
  api: BlockApi;
  slash: SlashControl;
  drag: DragControl;
  childrenEl?: React.ReactNode;
  listIndex?: number;
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [emoji, setEmoji] = useState<{ x: number; y: number } | null>(null);
  const [link, setLink] = useState<{ rect: DOMRect; start: number; end: number; url: string; el: HTMLElement } | null>(null);

  const callbacks: BlockEditingCallbacks = {
    onEnter: api.enter,
    onBackspaceAtStart: api.backspace,
    onIndent: api.indent,
    onOutdent: api.outdent,
    onConvertMarkdown: api.convertMarkdown,
    slashActive: slash.active,
    onSlashOpen: slash.open,
    onSlashQuery: slash.query,
    onSlashClose: slash.close,
    onCmdK: (el) => {
      const offs = getSelectionOffsets(el);
      if (!offs) return;
      const leaves = htmlToLeaves(el);
      let start = offs.start;
      let end = offs.end;
      let url = "";
      if (start === end) {
        const lr = linkRangeAt(leaves, start);
        if (lr) { start = lr.start; end = lr.end; url = lr.url; } else return;
      } else {
        const lr = linkRangeAt(leaves, start);
        if (lr) url = lr.url;
      }
      const rect = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0).getBoundingClientRect() : el.getBoundingClientRect();
      setLink({ rect, start, end, url, el });
    },
  };

  function content() {
    // Non-text blocks use their own components.
    if (block.type === "divider") return <div className="py-2.5"><hr className="border-line" /></div>;
    if (block.type === "code") return <CodeBlock block={block} />;
    if (block.type === "image") return <ImageBlock block={block} setProps={api.setProps} />;

    // All text block types share ONE structure: <wrapper> <deco?/> <EditableBlock/> </wrapper>
    // so React preserves the EditableBlock instance across type changes (markdown
    // shortcuts / turn-into keep focus and never drop the caret).
    let wrapperClass = "flex gap-2";
    let textClass = "leading-6";
    let deco: React.ReactNode = null;
    switch (block.type) {
      case "heading1": wrapperClass = "flex"; textClass = "text-[1.875rem] font-bold leading-tight py-0.5"; break;
      case "heading2": wrapperClass = "flex"; textClass = "text-2xl font-semibold leading-tight py-0.5"; break;
      case "heading3": wrapperClass = "flex"; textClass = "text-xl font-semibold leading-snug py-0.5"; break;
      case "bulleted_list":
        deco = <span className="select-none mt-[3px] text-ink leading-6 w-4 text-center shrink-0">•</span>;
        break;
      case "numbered_list":
        deco = <span className="select-none mt-[1px] text-ink leading-6 tabular-nums min-w-[20px] text-right shrink-0">{listIndex ?? 1}.</span>;
        break;
      case "todo":
        deco = (
          <input
            type="checkbox"
            checked={!!block.props.checked}
            onChange={(e) => api.setProps({ ...block.props, checked: e.target.checked })}
            className="mt-[5px] cursor-pointer accent-accent shrink-0"
          />
        );
        textClass = block.props.checked ? "leading-6 line-through text-faint" : "leading-6";
        break;
      case "toggle":
        deco = (
          <button
            className="mt-[3px] text-faint hover:bg-hover rounded w-4 h-4 grid place-items-center shrink-0"
            onClick={() => api.setProps({ ...block.props, collapsed: !block.props.collapsed })}
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" className={`transition-transform ${block.props.collapsed ? "" : "rotate-90"}`}><path d="M8 5l8 7-8 7z" /></svg>
          </button>
        );
        break;
      case "quote":
        wrapperClass = "flex border-l-[3px] border-ink pl-3.5";
        break;
      case "callout":
        wrapperClass = "flex gap-2.5 bg-sidebar rounded-md px-3.5 py-3";
        deco = (
          <button className="text-lg leading-6 hover:bg-hover rounded shrink-0 self-start" onClick={(e) => setEmoji({ x: e.clientX, y: e.clientY })}>
            {block.props.emoji || "💡"}
          </button>
        );
        break;
    }
    return (
      <div className={wrapperClass}>
        {deco}
        <EditableBlock block={block} placeholder={PLACEHOLDERS[block.type]} className={`flex-1 min-w-0 ${textClass}`} callbacks={callbacks} />
      </div>
    );
  }

  return (
    <div
      className="group relative flex items-start gap-1 -ml-12 pl-12"
      onDragOver={drag.onDragOver}
      onDrop={drag.onDrop}
      data-block-row={block.id}
    >
      {drag.indicator === "before" && <div className="drop-indicator absolute -top-px left-12 right-2" />}
      {drag.indicator === "after" && <div className="drop-indicator absolute -bottom-px left-12 right-2" />}

      <div className="absolute left-0 top-0.5 flex items-center opacity-0 group-hover:opacity-100 transition">
        <button className="w-5 h-6 grid place-items-center text-faint hover:bg-hover rounded" onClick={api.addBelow} title="Add block below">
          <Plus size={16} />
        </button>
        <button
          className="w-5 h-6 grid place-items-center text-faint hover:bg-hover rounded cursor-grab active:cursor-grabbing"
          draggable
          onDragStart={drag.onDragStart}
          onDragEnd={drag.onDragEnd}
          onClick={(e) => setMenu({ x: e.clientX, y: e.clientY })}
          title="Drag to move · click for options"
        >
          <GripVertical size={15} />
        </button>
      </div>

      <div className="flex-1 min-w-0 py-px">
        {content()}
        {block.type === "toggle" && !block.props.collapsed && childrenEl && <div className="ml-6">{childrenEl}</div>}
        {block.type === "toggle" && !block.props.collapsed && !childrenEl && drag.dragActive && (
          <div
            className={`ml-6 relative flex items-center h-7 rounded text-faint text-sm select-none ${drag.insideActive ? "bg-hover" : ""}`}
            onDragOver={drag.onInsideOver}
            onDrop={drag.onInsideDrop}
          >
            <span className="pl-1 pointer-events-none">Drop here to nest</span>
            {drag.insideActive && <div className="drop-indicator absolute bottom-0 left-1 right-2" />}
          </div>
        )}
        {block.type !== "toggle" && childrenEl && <div className="ml-6">{childrenEl}</div>}
      </div>

      {menu && (
        <Popover x={menu.x} y={menu.y} onClose={() => setMenu(null)} width={200}>
          <div className="px-3 py-1 text-[11px] font-semibold text-faint uppercase">Turn into</div>
          <div className="max-h-44 overflow-auto">
            {BLOCK_TYPES.map((t) => (
              <button key={t.type} className="w-full flex items-center gap-2.5 px-3 py-1 text-sm hover:bg-hover" onClick={() => { api.turnInto(t.type); setMenu(null); }}>
                <span className="w-5 text-center">{t.icon}</span>{t.label}
              </button>
            ))}
          </div>
          <div className="my-1 border-t border-line" />
          <button className="w-full flex items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-hover" onClick={() => { api.duplicate(); setMenu(null); }}><Copy size={15} className="text-faint" />Duplicate</button>
          <button className="w-full flex items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-hover text-[#e03e3e]" onClick={() => { api.remove(); setMenu(null); }}><Trash size={15} />Delete</button>
        </Popover>
      )}

      {emoji && (
        <EmojiPicker
          x={emoji.x}
          y={emoji.y}
          onPick={(e) => api.setProps({ ...block.props, emoji: e })}
          onClose={() => setEmoji(null)}
        />
      )}

      {link && (
        <LinkEditor
          rect={link.rect}
          initialUrl={link.url}
          onSubmit={(url) => { setLinkCmd(link.el, block.id, link.start, link.end, url); setLink(null); }}
          onRemove={() => { setLinkCmd(link.el, block.id, link.start, link.end, ""); setLink(null); }}
          onClose={() => setLink(null)}
        />
      )}
    </div>
  );
}

function ImageBlock({ block, setProps }: { block: BlockDTO; setProps: (p: BlockProps) => void }) {
  const [editing, setEditing] = useState(!block.props.url);
  const [url, setUrl] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setProps({ ...block.props, url: String(reader.result) });
      setEditing(false);
    };
    reader.readAsDataURL(file);
  }

  if (block.props.url && !editing) {
    return (
      <figure className="my-1 group/img relative">
        <img src={block.props.url} alt={block.props.caption || ""} className="max-w-full rounded-md" />
        <button className="absolute top-2 right-2 opacity-0 group-hover/img:opacity-100 text-xs bg-black/60 text-white px-2 py-1 rounded" onClick={() => setEditing(true)}>
          Replace
        </button>
        <input
          className="block w-full mt-1 text-sm text-faint outline-none bg-transparent placeholder:text-faint"
          placeholder="Write a caption…"
          defaultValue={block.props.caption || ""}
          onBlur={(e) => setProps({ ...block.props, caption: e.target.value })}
        />
      </figure>
    );
  }

  return (
    <div className="my-1 border border-line rounded-md p-4 bg-sidebar">
      <div className="flex items-center gap-2 text-subtle text-sm mb-2.5">
        <ImageIcon size={16} /> Add an image
      </div>
      <div className="flex gap-2">
        <input
          className="flex-1 h-8 px-2.5 rounded border border-line text-sm bg-paper outline-none"
          placeholder="Paste an image URL…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && url.trim()) { setProps({ ...block.props, url: url.trim() }); setEditing(false); } }}
        />
        <button className="btn-primary !h-8" onClick={() => { if (url.trim()) { setProps({ ...block.props, url: url.trim() }); setEditing(false); } }}>Embed</button>
        <button className="btn-ghost !h-8 border border-line" onClick={() => fileRef.current?.click()}>Upload</button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
      </div>
    </div>
  );
}
