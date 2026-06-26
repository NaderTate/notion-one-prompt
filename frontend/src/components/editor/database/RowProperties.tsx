// Property panel shown at the top of a database row opened as a page (R7).
import { useMemo } from "react";
import { useStore } from "../../../store/store.ts";
import { Cell } from "./cells.tsx";

const TYPE_ICON: Record<string, string> = {
  text: "≡", number: "#", select: "◉", multi_select: "☰", date: "📅", checkbox: "☑", person: "@",
};

export function RowProperties({ rowPageId }: { rowPageId: string }) {
  const row = useStore((s) => s.pages[rowPageId]);
  const propertiesMap = useStore((s) => s.properties);
  const rowValues = useStore((s) => s.rowValues[rowPageId]);
  const setRowValue = useStore((s) => s.setRowValue);

  const dbPageId = row?.parentId ?? null;
  const properties = useMemo(
    () => Object.values(propertiesMap).filter((p) => p.pageId === dbPageId).sort((a, b) => a.position - b.position),
    [propertiesMap, dbPageId],
  );

  if (!dbPageId || properties.length === 0) return null;

  return (
    <div className="mt-3 mb-4 border-b border-line pb-3 space-y-0.5">
      {properties.map((p) => (
        <div key={p.id} className="flex items-start gap-2 min-h-[30px]">
          <div className="w-40 shrink-0 flex items-center gap-2 text-sm text-subtle pt-1.5 px-1">
            <span className="text-faint text-xs">{TYPE_ICON[p.type] ?? "≡"}</span>
            <span className="truncate">{p.name}</span>
          </div>
          <div className="flex-1 min-w-0 rounded hover:bg-hover">
            <Cell property={p} value={rowValues?.[p.id]} onChange={(v) => setRowValue(rowPageId, p.id, v)} />
          </div>
        </div>
      ))}
    </div>
  );
}
