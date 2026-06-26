// Link editor popover (R5). Opens with the existing URL pre-filled so it can be
// edited or removed; on confirm the URL is written into the model.
import { useEffect, useRef, useState } from "react";

export function LinkEditor({
  rect,
  initialUrl,
  onSubmit,
  onRemove,
  onClose,
}: {
  rect: DOMRect;
  initialUrl: string;
  onSubmit: (url: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 10);
  }, []);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) onClose();
    }
    setTimeout(() => document.addEventListener("mousedown", onDown), 0);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = url.trim();
    if (!v) onRemove();
    else onSubmit(normalizeUrl(v));
  }

  const left = Math.min(rect.left, window.innerWidth - 340);
  const top = Math.min(rect.bottom + 6, window.innerHeight - 100);

  return (
    <div
      ref={wrapRef}
      className="fixed z-[80] bg-paper rounded-lg shadow-xl border border-line p-1.5 flex items-center gap-1.5"
      style={{ left: Math.max(8, left), top: Math.max(8, top), width: 320 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <form onSubmit={submit} className="flex items-center gap-1.5 flex-1">
        <input
          ref={inputRef}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Paste a link…"
          className="flex-1 h-8 px-2.5 text-sm outline-none bg-transparent"
          onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
        />
        <button type="submit" className="btn-primary !h-8 !px-3">{initialUrl ? "Update" : "Link"}</button>
      </form>
      {initialUrl && (
        <button onClick={onRemove} className="h-8 px-2.5 text-sm text-[#e03e3e] rounded-md hover:bg-[#fdebec]">Remove</button>
      )}
    </div>
  );
}

export function normalizeUrl(v: string): string {
  if (/^(https?:|mailto:|\/|#)/i.test(v)) return v;
  return "https://" + v;
}
