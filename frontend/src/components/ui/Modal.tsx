import { useEffect } from "react";

export function Modal({
  onClose,
  children,
  width = 480,
  align = "center",
}: {
  onClose: () => void;
  children: React.ReactNode;
  width?: number;
  align?: "center" | "top";
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className={`fixed inset-0 z-50 bg-black/30 flex justify-center ${align === "top" ? "items-start pt-[12vh]" : "items-center"} px-4`}
      onMouseDown={onClose}
    >
      <div
        className="bg-paper rounded-xl shadow-2xl w-full overflow-hidden"
        style={{ maxWidth: width }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}
