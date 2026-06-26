// Version history (R20): list prior versions with author + timestamp, preview
// read-only, restore as a new change.
import { useEffect, useState } from "react";
import { useUI } from "../../store/ui.ts";
import { useStore } from "../../store/store.ts";
import { api } from "../../lib/api.ts";
import { Modal } from "../ui/Modal.tsx";
import { ReadOnlyBlocks } from "../editor/ReadOnlyBlocks.tsx";
import { Clock } from "../ui/icons.tsx";
import { Spinner } from "../ui/Spinner.tsx";
import type { VersionDTO } from "../../lib/types.ts";

export function VersionHistory() {
  const pageId = useUI((s) => s.versionsPageId);
  const close = useUI((s) => s.closeVersions);
  const members = useStore((s) => s.members);
  const restoreVersion = useStore((s) => s.restoreVersion);

  const [versions, setVersions] = useState<VersionDTO[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!pageId) return;
    setLoading(true);
    api.listVersions(pageId).then((res) => {
      setVersions(res.versions);
      setLoading(false);
      if (res.versions[0]) selectVersion(res.versions[0].id);
    });
  }, [pageId]);

  async function selectVersion(id: string) {
    setSelected(id);
    const res = await api.getVersion(id);
    setSnapshot(res.snapshot);
  }

  if (!pageId) return null;

  function memberName(id: string) {
    return members.find((m) => m.id === id)?.name || "Someone";
  }
  function fmt(iso: string) {
    return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  }

  return (
    <Modal onClose={close} width={780}>
      <div className="flex h-[70vh]">
        <div className="w-60 border-r border-line flex flex-col">
          <div className="px-4 py-3 border-b border-line flex items-center gap-2">
            <Clock className="text-faint" />
            <span className="font-medium text-sm">Version history</span>
          </div>
          <div className="flex-1 overflow-auto p-1.5">
            {loading ? (
              <div className="grid place-items-center py-10"><Spinner /></div>
            ) : versions.length === 0 ? (
              <div className="text-center text-sm text-faint py-10 px-3">No versions yet. Edits are snapshotted as you work.</div>
            ) : (
              versions.map((v) => (
                <button
                  key={v.id}
                  onClick={() => selectVersion(v.id)}
                  className={`w-full text-left px-3 py-2 rounded-md ${selected === v.id ? "bg-hover" : "hover:bg-hover"}`}
                >
                  <div className="text-sm">{fmt(v.createdAt)}</div>
                  <div className="text-xs text-faint">{memberName(v.authorId)}</div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="flex-1 flex flex-col">
          <div className="px-5 py-3 border-b border-line flex items-center justify-between">
            <span className="text-sm text-subtle">Preview</span>
            {selected && (
              <button
                className="btn-primary !h-8"
                onClick={async () => { await restoreVersion(selected); close(); }}
              >
                Restore this version
              </button>
            )}
          </div>
          <div className="flex-1 overflow-auto p-6">
            {snapshot ? (
              <div>
                {snapshot.icon && <div className="text-5xl mb-2">{snapshot.icon}</div>}
                <h1 className="text-3xl font-bold mb-4">{snapshot.title || "Untitled"}</h1>
                <ReadOnlyBlocks blocks={(snapshot.blocks || []).map((b: any) => ({ ...b, pageId, parentId: b.parentId ?? null }))} />
              </div>
            ) : (
              <div className="text-faint text-sm">Select a version to preview</div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
