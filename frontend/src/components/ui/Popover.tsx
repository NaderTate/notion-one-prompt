import { useEffect, useRef } from "react";

// Lightweight popover positioned at viewport coordinates, closes on outside
// click or Escape. Clamps to stay on-screen.
export function Popover({
  x,
  y,
  onClose,
  children,
  width = 220,
}: {
  x: number;
  y: number;
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    // Defer so the opening click doesn't immediately close it.
    setTimeout(() => document.addEventListener("mousedown", onDown), 0);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const left = Math.min(x, window.innerWidth - width - 12);
  const top = Math.min(y, window.innerHeight - 320);

  return (
    <div
      ref={ref}
      className="fixed z-[60] bg-paper rounded-lg shadow-xl border border-line py-1.5"
      style={{ left: Math.max(8, left), top: Math.max(8, top), width }}
    >
      {children}
    </div>
  );
}
