// Code block: a textarea (robust newline + caret handling) with a language
// label. Stored as a single plain-text leaf. Remote updates merge only while
// unfocused (R22).
import { useEffect, useRef } from "react";
import { useStore } from "../../store/store.ts";
import { registerBlock, unregisterBlock } from "../../lib/focusRegistry.ts";
import type { BlockDTO } from "../../lib/types.ts";

const LANGS = ["plain text", "javascript", "typescript", "python", "json", "html", "css", "bash", "sql", "go", "rust", "java", "c++", "markdown"];

export function CodeBlock({ block }: { block: BlockDTO }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const focusedRef = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRef = useRef<string>("");

  const text = (block.content ?? []).map((l) => l.text).join("");

  useEffect(() => {
    const el = ref.current!;
    el.value = text;
    lastRef.current = text;
    autosize(el);
    registerBlock(block.id, el as unknown as HTMLElement);
    return () => unregisterBlock(block.id, el as unknown as HTMLElement);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || focusedRef.current) return;
    if (text !== lastRef.current) {
      el.value = text;
      lastRef.current = text;
      autosize(el);
    }
  }, [text]);

  function onInput() {
    const el = ref.current!;
    autosize(el);
    lastRef.current = el.value;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      useStore.getState().commitBlock(block.id, { content: [{ text: el.value }] });
    }, 250);
  }

  function setLang(language: string) {
    useStore.getState().commitBlock(block.id, { props: { ...block.props, language } });
  }

  return (
    <div className="rounded-md bg-sidebar border border-line my-1.5 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-line">
        <select
          value={block.props.language || "plain text"}
          onChange={(e) => setLang(e.target.value)}
          className="text-xs text-subtle bg-transparent outline-none cursor-pointer hover:text-ink"
        >
          {LANGS.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
      </div>
      <textarea
        ref={ref}
        onInput={onInput}
        onFocus={() => (focusedRef.current = true)}
        onBlur={() => {
          focusedRef.current = false;
          if (saveTimer.current) clearTimeout(saveTimer.current);
          const el = ref.current;
          if (el) useStore.getState().commitBlock(block.id, { content: [{ text: el.value }] });
        }}
        spellCheck={false}
        className="w-full resize-none outline-none bg-transparent px-4 py-3 font-mono text-[13px] leading-relaxed text-ink"
        rows={1}
        placeholder="Write code…"
      />
    </div>
  );
}

function autosize(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = el.scrollHeight + "px";
}
