// Floating selection toolbar (R5): appears when text is selected inside a
// block. Offers bold/italic/underline/strike/inline-code, link, text color and
// highlight. Commands operate on the model and restore the selection.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getActiveFormatForEl,
  setColorCmd,
  setLinkCmd,
  toggleMarkCmd,
} from "../../lib/editorCommands.ts";
import {
  getSelectionOffsets,
  htmlToLeaves,
  linkRangeAt,
  setSelectionOffsets,
  TEXT_COLORS,
  HIGHLIGHT_COLORS,
  type ActiveFormat,
} from "../../lib/richtext.ts";
import { LinkEditor } from "./LinkEditor.tsx";
import { Bold, Italic, Underline, Strike, CodeIcon, LinkIcon } from "../ui/icons.tsx";

interface ToolbarState {
  el: HTMLElement;
  blockId: string;
  rect: DOMRect;
  fmt: ActiveFormat;
}

export function SelectionToolbar() {
  const [state, setState] = useState<ToolbarState | null>(null);
  const [showColor, setShowColor] = useState(false);
  const [linkOpen, setLinkOpen] = useState<{ rect: DOMRect; start: number; end: number; url: string } | null>(null);
  const lockRef = useRef(false); // true while a popover (link/color) is open

  const refresh = () => {
    if (lockRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setState(null);
      setShowColor(false);
      return;
    }
    const range = sel.getRangeAt(0);
    let node: Node | null = range.commonAncestorContainer;
    let el: HTMLElement | null = null;
    while (node) {
      if (node instanceof HTMLElement && node.hasAttribute("data-block-id")) {
        el = node;
        break;
      }
      node = node.parentNode;
    }
    if (!el) {
      setState(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    const fmt = getActiveFormatForEl(el);
    if (!fmt) {
      setState(null);
      return;
    }
    setState({ el, blockId: el.getAttribute("data-block-id")!, rect, fmt });
  };

  useEffect(() => {
    let raf = 0;
    const onChange = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(refresh);
    };
    document.addEventListener("selectionchange", onChange);
    document.addEventListener("mouseup", onChange);
    document.addEventListener("keyup", onChange);
    return () => {
      document.removeEventListener("selectionchange", onChange);
      document.removeEventListener("mouseup", onChange);
      document.removeEventListener("keyup", onChange);
      cancelAnimationFrame(raf);
    };
  }, []);

  function run(fn: () => void) {
    fn();
    // Re-evaluate active states + position after the model re-render.
    requestAnimationFrame(() => {
      if (!state) return;
      const fmt = getActiveFormatForEl(state.el);
      const sel = window.getSelection();
      const rect = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : state.rect;
      if (fmt) setState({ ...state, fmt, rect });
    });
  }

  function openLink() {
    if (!state) return;
    const offs = getSelectionOffsets(state.el);
    if (!offs) return;
    const leaves = htmlToLeaves(state.el);
    let start = offs.start;
    let end = offs.end;
    let url = "";
    if (start === end) {
      const lr = linkRangeAt(leaves, start);
      if (lr) { start = lr.start; end = lr.end; url = lr.url; }
    } else {
      url = state.fmt.link ?? "";
    }
    lockRef.current = true;
    setLinkOpen({ rect: state.rect, start, end, url });
  }

  if (!state && !linkOpen) return null;

  return (
    <>
      {state && !linkOpen && (
        <div
          className="fixed z-[75] bg-ink text-white rounded-lg shadow-xl flex items-center px-1 py-1 gap-0.5"
          style={toolbarPos(state.rect)}
          onMouseDown={(e) => e.preventDefault()}
        >
          <TBtn active={state.fmt.bold} onClick={() => run(() => toggleMarkCmd(state.el, state.blockId, "bold"))}><Bold size={15} /></TBtn>
          <TBtn active={state.fmt.italic} onClick={() => run(() => toggleMarkCmd(state.el, state.blockId, "italic"))}><Italic size={15} /></TBtn>
          <TBtn active={state.fmt.underline} onClick={() => run(() => toggleMarkCmd(state.el, state.blockId, "underline"))}><Underline size={15} /></TBtn>
          <TBtn active={state.fmt.strike} onClick={() => run(() => toggleMarkCmd(state.el, state.blockId, "strike"))}><Strike size={15} /></TBtn>
          <TBtn active={state.fmt.code} onClick={() => run(() => toggleMarkCmd(state.el, state.blockId, "code"))}><CodeIcon size={15} /></TBtn>
          <TBtn active={!!state.fmt.link} onClick={openLink}><LinkIcon size={15} /></TBtn>
          <div className="w-px h-5 bg-white/20 mx-0.5" />
          <button
            className="px-2 h-7 rounded text-sm hover:bg-white/15 flex items-center gap-1"
            onMouseDown={(e) => { e.preventDefault(); setShowColor((v) => !v); }}
          >
            <span className="font-medium" style={{ color: state.fmt.color && TEXT_COLORS[state.fmt.color] ? TEXT_COLORS[state.fmt.color] : "#fff" }}>A</span>
            <span className="text-[10px]">▾</span>
          </button>

          {showColor && (
            <ColorMenu
              onPick={(kind, token) => run(() => { setColorCmd(state.el, state.blockId, kind, token); setShowColor(false); })}
            />
          )}
        </div>
      )}

      {linkOpen && state && (
        <LinkEditor
          rect={linkOpen.rect}
          initialUrl={linkOpen.url}
          onSubmit={(url) => {
            setLinkCmd(state.el, state.blockId, linkOpen.start, linkOpen.end, url);
            closeLink();
          }}
          onRemove={() => {
            setLinkCmd(state.el, state.blockId, linkOpen.start, linkOpen.end, "");
            closeLink();
          }}
          onClose={closeLink}
        />
      )}
    </>
  );

  function closeLink() {
    setLinkOpen(null);
    lockRef.current = false;
    setState(null);
  }
}

function TBtn({ active, onClick, children }: { active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      className={`w-7 h-7 grid place-items-center rounded hover:bg-white/15 ${active ? "text-accent" : "text-white"}`}
    >
      {children}
    </button>
  );
}

function ColorMenu({ onPick }: { onPick: (kind: "color" | "highlight", token: string) => void }) {
  const tokens = ["default", "gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"];
  return (
    <div className="absolute top-9 right-0 bg-paper text-ink rounded-lg shadow-xl border border-line py-1.5 w-44 max-h-72 overflow-auto" onMouseDown={(e) => e.preventDefault()}>
      <div className="px-3 py-1 text-[11px] font-semibold text-faint uppercase">Text color</div>
      {tokens.map((t) => (
        <button key={"c" + t} className="w-full flex items-center gap-2.5 px-3 py-1 text-sm hover:bg-hover" onMouseDown={(e) => { e.preventDefault(); onPick("color", t); }}>
          <span className="w-5 h-5 grid place-items-center border border-line rounded text-xs" style={{ color: TEXT_COLORS[t] }}>A</span>
          <span className="capitalize">{t}</span>
        </button>
      ))}
      <div className="px-3 py-1 text-[11px] font-semibold text-faint uppercase mt-1">Highlight</div>
      {tokens.map((t) => (
        <button key={"h" + t} className="w-full flex items-center gap-2.5 px-3 py-1 text-sm hover:bg-hover" onMouseDown={(e) => { e.preventDefault(); onPick("highlight", t); }}>
          <span className="w-5 h-5 grid place-items-center border border-line rounded text-xs" style={{ backgroundColor: HIGHLIGHT_COLORS[t] }}>A</span>
          <span className="capitalize">{t}</span>
        </button>
      ))}
    </div>
  );
}

function toolbarPos(rect: DOMRect): React.CSSProperties {
  const width = 280;
  const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8);
  let top = rect.top - 44;
  if (top < 8) top = rect.bottom + 8;
  return { left, top };
}
