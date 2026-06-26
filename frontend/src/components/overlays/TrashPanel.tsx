// Trash (R13): lists deleted top-level pages with Restore and Delete forever.
import { useNavigate } from "react-router-dom";
import { useUI } from "../../store/ui.ts";
import { useStore } from "../../store/store.ts";
import { Modal } from "../ui/Modal.tsx";
import { Trash as TrashIcon, FileIcon } from "../ui/icons.tsx";

export function TrashPanel() {
  const open = useUI((s) => s.trash);
  const close = useUI((s) => s.closeTrash);
  const pages = useStore((s) => s.pages);
  const restorePage = useStore((s) => s.restorePage);
  const deletePagePermanently = useStore((s) => s.deletePagePermanently);
  const openPageId = useStore((s) => s.open.pageId);
  const navigate = useNavigate();

  if (!open) return null;

  // Trash roots: trashed pages whose parent is not trashed (or absent), excluding rows.
  const roots = Object.values(pages)
    .filter((p) => p.trashed && p.kind !== "row")
    .filter((p) => !p.parentId || !pages[p.parentId] || !pages[p.parentId].trashed)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <Modal onClose={close} width={520} align="top">
      <div className="px-4 py-3 border-b border-line flex items-center gap-2">
        <TrashIcon className="text-faint" />
        <span className="font-medium text-sm">Trash</span>
      </div>
      <div className="max-h-[55vh] overflow-auto p-2">
        {roots.length === 0 ? (
          <div className="px-4 py-10 text-center text-sm text-faint">Trash is empty</div>
        ) : (
          roots.map((p) => (
            <div key={p.id} className="group flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-hover">
              <span className="w-5 text-center">{p.icon || <FileIcon className="text-faint inline" />}</span>
              <span className="flex-1 text-sm truncate">{p.title || "Untitled"}</span>
              <button
                className="opacity-0 group-hover:opacity-100 text-xs px-2 py-1 rounded hover:bg-line text-subtle"
                onClick={() => restorePage(p.id)}
              >
                Restore
              </button>
              <button
                className="opacity-0 group-hover:opacity-100 text-xs px-2 py-1 rounded hover:bg-[#fdebec] text-[#e03e3e]"
                onClick={() => {
                  deletePagePermanently(p.id);
                  if (openPageId === p.id) navigate("/", { replace: true });
                }}
              >
                Delete forever
              </button>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
