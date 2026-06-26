import { useStore } from "../../store/store.ts";
import { X } from "../ui/icons.tsx";

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismissToast);

  return (
    <div className="fixed bottom-5 left-5 z-[100] flex flex-col gap-2 max-w-[360px]">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast-in flex items-start gap-3 px-3.5 py-2.5 rounded-lg shadow-lg text-sm border ${
            t.kind === "error"
              ? "bg-[#fdebec] border-[#f3c9cb] text-[#b3261e]"
              : t.kind === "success"
                ? "bg-[#edf3ec] border-[#cce5c9] text-[#1c7d3f]"
                : "bg-ink text-white border-transparent"
          }`}
        >
          <span className="flex-1">{t.message}</span>
          <button onClick={() => dismiss(t.id)} className="opacity-60 hover:opacity-100 mt-0.5">
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
